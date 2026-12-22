// Delta 2026-12-22 (T-0210): which Claude session belongs to a row of the Branches page. Reads the session files, /proc,
// the collector's lead rows and the heads of the helper files; never runs tmux or any other program. A viewer gets a
// session only through a row he may see, and the page gets forRow()'s keys only: byRef() is for the server alone.
//
// A session is tied to a row by itself (its ticket, folder or branch) or by a helper it started in the last 7 days (the
// ticket in the helper's description, or the helper's folder). Order: running first, then the newest helper on the row.
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import { basename, dirname, join, sep } from 'node:path';
import { forViewer } from './branches-api.mjs';
import { maskText } from './chat-read.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PANE = /^[\w.-]{1,64}:@\d+\.(%\d+)$/;
const TICKET = /\bT-(\d{4,})\b/gi;
const KEEP_MS = 2000, SCAN_MS = 30_000, LOOK_BACK_MS = 7 * 24 * 3600_000, HEAD = 4096, HEAD_MAX = 16_384, MAX_ENDED = 5;
export const refOf = (sessionId) => createHash('sha256').update(`chat\0${sessionId}`).digest('hex').slice(0, 16);

// Field 22 of /proc/<pid>/stat: a session file left by a dead process does not match a reused pid.
function procStart(pid) {
  try { const s = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'); return s.slice(s.lastIndexOf(')') + 1).trim().split(/\s+/)[19] ?? null; } catch { return null; }
}
const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
const inside = (dir, root) => dir === root || dir.startsWith(root.endsWith(sep) ? root : root + sep);
// idle and shell take a prompt; a word the desk does not know counts as busy.
const stateOf = (s) => (s.status === 'ended' ? 'ended' : s.waiting || s.status === 'waiting' ? 'waiting' : ['idle', 'shell'].includes(s.status) ? 'idle' : 'busy');

// What each session's helpers worked on: Map session -> [{ tickets, cwd, at }]. File names, times and heads only: a helper's
// description (its .meta.json, about 300 bytes) and first folder do not change, so each is read once.
function openHelpers({ projectsDir, now, io }) {
  const names = (d) => { try { return io.readdirSync(d); } catch { return []; } };
  function head(file, from, size) {
    let fd; try { fd = io.openSync(file, 'r'); const b = Buffer.alloc(size); return b.subarray(0, io.readSync(fd, b, 0, size, from)); }
    catch { return Buffer.alloc(0); } finally { if (fd !== undefined) io.closeSync(fd); }
  }
  function folderOf(file) {
    let buf = Buffer.alloc(0);
    while (buf.length < HEAD_MAX) { const more = head(file, buf.length, HEAD); buf = Buffer.concat([buf, more]); const m = /"cwd":("(?:[^"\\]|\\.)*")/.exec(buf.toString('utf8')); if (m) { try { return real(JSON.parse(m[1])); } catch { return null; } } if (more.length < HEAD) break; }
    return null;
  }
  const read = new Map(); let kept = { at: -Infinity, helpers: new Map(), leads: new Map(), stamps: new Map() };
  // When a folder of helper files last got a new file.
  const timeOf = (d) => { try { return io.statSync(d).mtimeMs; } catch { return null; } };
  const stampOf = (sub) => `${timeOf(sub)} ${timeOf(join(sub, 'workflows'))}`;
  function scan() {
    if (now() - kept.at < SCAN_MS) return kept;
    const helpers = new Map(), leads = new Map(), stamps = new Map(), since = now() - LOOK_BACK_MS, seen = new Set();
    for (const project of names(projectsDir)) for (const x of names(join(projectsDir, project))) {
      const dir = join(projectsDir, project, x);
      if (x.endsWith('.jsonl')) { if (UUID.test(x.slice(0, -6))) leads.set(x.slice(0, -6), dir); continue; }
      if (!UUID.test(x)) continue;
      const sub = join(dir, 'subagents'); stamps.set(x, stampOf(sub)); const files = names(sub), flows = files.includes('workflows') ? names(join(sub, 'workflows')).map((w) => join(sub, 'workflows', w)) : [];
      for (const [d, list] of [[sub, files], ...flows.map((w) => [w, names(w)])]) for (const f of list) {
        if (!f.startsWith('agent-') || !f.endsWith('.jsonl')) continue;
        const file = join(d, f); let at; try { at = io.statSync(file).mtimeMs; } catch { continue; }
        if (at < since) continue;
        let h = read.get(file);
        if (!h) {
          let about = {}; try { about = JSON.parse(head(file.replace(/\.jsonl$/, '.meta.json'), 0, HEAD).toString('utf8')) ?? {}; } catch { /* not written yet */ }
          h = { tickets: new Set([...`${about.name ?? ''} ${about.description ?? ''}`.matchAll(TICKET)].map((m) => `T-${m[1]}`)), cwd: folderOf(file) };
          if (about.description && h.cwd) read.set(file, h);
        }
        seen.add(file); helpers.set(x, [...(helpers.get(x) ?? []), { ...h, at: Math.round(at) }]);
      }
    }
    for (const f of read.keys()) if (!seen.has(f)) read.delete(f);
    return (kept = { at: now(), helpers, leads, stamps });
  }
  // For the question "may he see it": a helper that started after the last scan counts too.
  function latest(id) {
    const file = scan().leads.get(id), stale = file ? stampOf(join(file.slice(0, -6), 'subagents')) !== (kept.stamps.get(id) ?? 'null null') : now() - kept.at >= KEEP_MS;
    if (stale) kept.at = -Infinity;
    return scan().helpers.get(id) ?? [];
  }
  return { latest, of: (id) => scan().helpers.get(id) ?? [], ids: () => [...scan().helpers.keys()], transcript: (id) => scan().leads.get(id) ?? null, folderOf };
}

// projects: [{ name, dir }] of the Branches config. log: openChatLog(), which keeps the picks. io: node:fs, for tests.
export function openChatSessions({ sessionsDir, projectsDir = join(dirname(sessionsDir), 'projects'), flowDb, branches, log, projects = [], denyFolders = [], now = Date.now, startOf = procStart, io = fs }) {
  const roots = projects.map((p) => ({ name: p.name, dir: real(p.dir) })), denied = denyFolders.flatMap((d) => [d, real(d)]);
  const helpers = openHelpers({ projectsDir, now, io });
  let kept = { at: -Infinity, list: [] };

  const rowsOf = (sql, ...args) => { try { return flowDb.prepare(sql).all(...args); } catch { return []; } }; // the collector has not made its table yet
  const leadsOf = (ids) => new Map((ids.length ? rowsOf(`SELECT * FROM flow_agent WHERE kind = 'lead' AND machine IS NULL AND session IN (${ids.map(() => '?').join(',')})`, ...ids) : []).map((r) => [r.session, r]));
  // The collector names a session by its title, or by the start of its id when it has none.
  const titleOf = (lead) => (lead?.name && !lead.session.startsWith(lead.name) ? maskText(lead.name).slice(0, 80) : null);
  function live() {
    if (now() - kept.at < KEEP_MS) return kept.list;
    const found = new Map(); let files = []; try { files = io.readdirSync(sessionsDir); } catch { /* no folder */ }
    for (const f of files.filter((x) => /^\d+\.json$/.test(x))) {
      let j; try { j = JSON.parse(io.readFileSync(join(sessionsDir, f), 'utf8')); } catch { continue; }
      const pane = PANE.exec(j?.tmux ?? '')?.[1];
      if (!pane || `${j.pid}.json` !== f || !UUID.test(j.sessionId ?? '') || typeof j.cwd !== 'string') continue;
      if (j.procStart == null || String(j.procStart) !== startOf(j.pid)) continue;
      const s = { ref: refOf(j.sessionId), sessionId: j.sessionId, name: j.tmux.split(':')[0], pane, tmux: j.tmux, pid: j.pid, procStart: String(j.procStart),
        status: String(j.status ?? ''), waiting: j.waitingFor ? String(j.waitingFor) : null, statusAt: Number(j.statusUpdatedAt) || null, version: String(j.version ?? ''), cwd: real(j.cwd) };
      const had = found.get(s.sessionId); if (!had || (s.statusAt ?? 0) > (had.statusAt ?? 0)) found.set(s.sessionId, s);
    }
    const leads = leadsOf([...found.keys()]);
    kept = { at: now(), list: [...found.values()].map((s) => ({ ...s, lead: leads.get(s.sessionId) ?? null, title: titleOf(leads.get(s.sessionId)) })) };
    return kept.list;
  }
  // A session that does not run any more: its chat can be read when its folder is known.
  function ended(sessionId, lead = leadsOf([sessionId]).get(sessionId)) {
    const file = helpers.transcript(sessionId), cwd = lead?.cwd ? real(lead.cwd) : file && helpers.folderOf(file);
    return { ref: refOf(sessionId), sessionId, name: titleOf(lead) ?? 'Ended session', title: titleOf(lead), pane: null, tmux: null, pid: null, procStart: null, status: 'ended', waiting: null, statusAt: lead?.last ?? null, version: '', cwd, lead };
  }

  // The page's own list first, then the rows behind "show all"; the viewer rule is the one of the Branches page.
  function rowFor(id, viewer) {
    if (typeof id !== 'string' || !/^[0-9a-f]{16}$/.test(id)) return null;
    const pick = (view) => { const repos = view.repos.map((r) => ({ ...r, rows: r.rows.filter((x) => x.id === id) })).filter((r) => r.rows.length); return repos.length ? { ...view, repos } : null; };
    const base = branches.view(); let hit = pick(base);
    for (const r of hit ? [] : base.repos) if ((hit = pick(branches.view({ repo: r.name, all: true })))) break;
    if (!hit || !forViewer(hit, viewer).repos.length) return null;
    const [repo] = hit.repos, [row] = repo.rows;
    return { id, repo: repo.name, branch: row.branch, ticket: row.ticket?.key ?? null };
  }
  const worktree = (id) => { const dir = branches.shotSource(id)?.dir; return dir ? real(dir) : null; };
  // The project a folder is in: a worktree of any row (old ones too), else the project folder; the deepest one counts.
  let folders = { at: -Infinity, list: [] };
  function publicFolder(cwd) {
    if (now() - folders.at >= KEEP_MS) {
      const list = [...roots], view = branches.view();
      for (const r of view.repos) for (const x of branches.view({ repo: r.name, all: true }).repos.find((y) => y.name === r.name)?.rows ?? []) { const dir = worktree(x.id); if (dir) list.push({ name: r.name, dir }); }
      const open = new Set(view.repos.filter((r) => r.private === false).map((r) => r.name));
      folders = { at: now(), list: list.map((f) => ({ dir: f.dir, open: open.has(f.name) })).sort((a, b) => b.dir.length - a.dir.length) };
    }
    return folders.list.find((f) => inside(cwd, f.dir))?.open === true;
  }
  // A session is public when its own folder and the folder of every helper of the last 7 days are in public projects: a
  // lead quotes what its helpers report. A folder that is not known is not public.
  const isPublic = (s) => [s.cwd, ...helpers.latest(s.sessionId).map((h) => h.cwd)].every((d) => Boolean(d) && publicFolder(d));
  const isGuest = (viewer) => viewer?.publicMode === true && viewer?.isOwner !== true;
  function allowed(cwd, viewer) {
    const guest = isGuest(viewer);
    if (!cwd) return !guest && !denied.length; // a folder nobody knows cannot be cleared
    return !denied.some((d) => inside(cwd, d)) && (!guest || publicFolder(cwd));
  }
  // Why a session belongs to a row: { at: newest helper work on it or null, ticket: true = by the row's ticket }, or null.
  // A helper in a folder this viewer may not see ties nothing.
  function tieOf(s, row, viewer) {
    const dir = worktree(row.id), mine = helpers.of(s.sessionId).filter((h) => ((row.ticket && h.tickets.has(row.ticket)) || (dir && h.cwd && inside(h.cwd, dir))) && allowed(h.cwd ?? s.cwd, viewer));
    const own = Boolean(row.ticket) && s.lead?.ticket === row.ticket, ticket = own || Boolean(row.ticket) && mine.some((h) => h.tickets.has(row.ticket));
    if (mine.length) return { at: Math.max(...mine.map((h) => h.at)), ticket };
    if (own || (dir && s.cwd && inside(s.cwd, dir))) return { at: null, ticket };
    // A branch name such as "dev" is in many projects: the collector's project must be this one.
    const root = roots.find((p) => p.name === row.repo);
    return s.lead?.branch === row.branch && Boolean(s.lead.repo) && [row.repo, root && basename(root.dir)].includes(s.lead.repo) ? { at: null, ticket } : null;
  }
  const lastTicket = (s) => { const h = helpers.of(s.sessionId).filter((x) => x.tickets.size).sort((a, b) => b.at - a.at)[0]; return h ? [...h.tickets][0] : s.lead?.ticket ?? null; };
  // One session as this viewer gets it. Its ticket: the row's when that ties it, else the one it worked on last (owners).
  function seen(s, row, viewer) {
    if (!allowed(s.cwd, viewer) || (isGuest(viewer) && !isPublic(s))) return null;
    const tie = tieOf(s, row, viewer);
    return { ...s, tied: Boolean(tie), picked: false, at: Math.max(tie?.at ?? 0, s.statusAt ?? 0) || null, workedAt: tie?.at ?? 0, ticket: tie?.ticket ? row.ticket : viewer?.isOwner === true ? lastTicket(s) : null };
  }
  const newest = (a, b) => b.workedAt - a.workedAt || (b.statusAt ?? 0) - (a.statusAt ?? 0);
  // The sessions that worked on the row and do not run now, the last one first.
  function endedOn(row, viewer) {
    const running = new Set(live().map((s) => s.sessionId)), leads = new Map(rowsOf("SELECT * FROM flow_agent WHERE kind = 'lead' AND machine IS NULL AND last >= ?", now() - LOOK_BACK_MS).map((r) => [r.session, r]));
    return [...new Set([...helpers.ids(), ...leads.keys()])].filter((id) => !running.has(id) && (leads.has(id) || helpers.transcript(id))) // the collector read its transcript, or it is there now
      .map((id) => { const s = { sessionId: id, cwd: leads.get(id)?.cwd ? real(leads.get(id).cwd) : null, lead: leads.get(id) ?? null }, tie = tieOf(s, row, viewer); return tie && { id, at: tie.at ?? s.lead?.last ?? 0 }; })
      .filter(Boolean).sort((a, b) => b.at - a.at).map((x) => seen(ended(x.id), row, viewer)).filter(Boolean).slice(0, MAX_ENDED);
  }
  const keyOf = (row) => row.ticket ?? `row:${row.id}`;
  // The list: running first, then ended, the best match first in each. mode pick = several run and none is picked yet.
  // others = the other running sessions of this machine, for owners only.
  function look(rowId, viewer) {
    const row = rowFor(rowId, viewer); if (!row) return null;
    const owner = viewer?.isOwner === true, all = live().map((s) => seen(s, row, viewer)).filter(Boolean).sort(newest), id = log.pickOf(keyOf(row));
    const list = all.filter((s) => s.tied); let others = owner ? all.filter((s) => !s.tied) : [], picked = null;
    if (id) {
      picked = [...list, ...others].find((s) => s.sessionId === id) ?? null;
      if (!picked && !live().some((s) => s.sessionId === id)) { const s = seen(ended(id), row, viewer); if (s && (s.tied || owner)) picked = s; }
      if (picked) { picked.picked = true; if (!list.includes(picked)) list.push(picked); others = others.filter((s) => s !== picked); }
    }
    list.push(...endedOn(row, viewer).filter((s) => s.sessionId !== picked?.sessionId));
    const running = list.filter((s) => s.status !== 'ended').length;
    return { row, mode: picked ? (picked.status === 'ended' ? 'ended' : 'one') : running > 1 ? 'pick' : running ? 'one' : list.length ? 'ended' : 'none', list, others };
  }
  const forPage = (s) => ({ ref: s.ref, name: s.name, ticket: s.ticket, state: stateOf(s), at: s.at, tied: s.tied, picked: s.picked });
  const shown = (v) => v && { row: v.row, mode: v.mode, sessions: v.list.map(forPage), others: v.others.map(forPage) };
  const find = (v, ref) => v && [...v.list, ...v.others].find((x) => x.ref === ref);

  return {
    // For the page: { row, mode: one | pick | ended | none, sessions, others }; null = no such row for this viewer.
    forRow: (rowId, viewer) => shown(look(rowId, viewer)),
    // For the server: the session behind a ref of this row, with its pane and folder; null = not for this viewer.
    // private true = not public now (isPublic above); a prompt sent to it is history for owners only.
    byRef(ref, viewer, rowId) {
      const s = find(look(rowId, viewer), ref); if (!s) return null;
      const { lead, tied: _t, picked: _p, workedAt: _w, at: _a, ticket: _k, ...session } = s; return { ...session, state: stateOf(s), private: !isPublic(s) };
    },
    pick(rowId, ref, who, viewer) {
      const v = look(rowId, viewer), s = find(v, ref); if (!s) return null;
      log.setPick(keyOf(v.row), s.sessionId, who); return shown(look(rowId, viewer));
    },
  };
}
