// Prompts from the desk page: threads of messages between an owner and the manager agent.
// The owner's text lives only in this table and is read by the agent over the local API; the tmux pane only ever gets
// one fixed line built from a server-minted id. Audit rows hold no text; nothing here logs text, titles or bodies.
// Δ 2026-12-13 (T-0128): new.
import { DatabaseSync } from 'node:sqlite';
import { DeskError } from './store.mjs';
import { kindOf as kindToday } from './signin.mjs';
import { paneState, typeLine } from './sessions.mjs';

const TARGET = /^[A-Za-z0-9_][A-Za-z0-9_.:-]{0,63}$/;
const ID = /^P-\d{4,}$/;
const len = (s) => [...s].length;
const HELD = 'An account handover is open. It is sent when the handover has ended.';

// 2027-01-01 (T-0425): the check of the prompt block, asked by the Test of the module too. -> its targets; a bad value throws and names its key.
export function promptTargets(pc) {
  const targets = pc.targets && typeof pc.targets === 'object' && !Array.isArray(pc.targets) ? pc.targets : {};
  for (const v of Object.values(targets)) if (typeof v !== 'string' || !TARGET.test(v)) throw new Error('prompt config: targets');
  if (typeof pc.inputLine !== 'string') throw new Error('prompt config: inputLine');
  try { new RegExp(pc.inputLine); } catch { throw new Error('prompt config: inputLine'); }
  return targets;
}

// passcodes: openPasscodes(...) from src/auth.mjs; every owner send must carry the sender's own passcode (owner 12-16 Q4 b).
// Delta 2026-12-22 (T-0210): the desk chat keeps its prompts in these two tables too (target "chat:<session>", state "chat"). They
// are no thread of this page: not listed, not found by id, never nudged, never failed here.
// takesKeys(pane): asked right before typing. A key into a pane in copy mode ends the whole tmux server when no client is attached
// (tmux 3.0a), so the server always passes it and any answer but true means nothing is typed.
// Δ 2026-12-25 (T-0247): held() -> the handover run that holds the sessions, or null. While it holds, nothing is typed and no waiting time runs out.
const NOT_CHAT = "target NOT LIKE 'chat:%'";
export function openPrompts({ file, config, store, exec, passcodes = null, now = Date.now, takesKeys = null, held = () => null, kindOf = kindToday(config) }) { // Δ 2026-12-25 (T-0269): kindOf, as in layout-api.mjs
  const pc = config.prompt ?? {}; const access = config.access ?? { enabled: false };
  const targets = promptTargets(pc);
  const maxChars = Number(pc.maxChars) > 0 ? Number(pc.maxChars) : 8000;
  const maxReplyChars = Number(pc.maxReplyChars) > 0 ? Number(pc.maxReplyChars) : 20000;
  const perMinute = Number(pc.perMinute) > 0 ? Number(pc.perMinute) : 6;
  const pollMs = Number(pc.pollMs) > 0 ? Number(pc.pollMs) : 10000;
  const queueMs = (Number(pc.queueMinutes) > 0 ? Number(pc.queueMinutes) : 60) * 60000;
  const origins = Array.isArray(config.public?.origins) ? config.public.origins.map((o) => String(o).toLowerCase()) : [];
  if (pc.publicOn === true && access.enabled !== true) console.warn('prompts stay off on the public listener: access is not enabled');
  // Δ 2026-12-16 (T-0128, owner Q4 b "local only ... with passcode ... Access later by config"): off unless prompt.enabled is true;
  // the public listener needs, on top, prompt.publicOn and access.enabled (Cloudflare Access, later).
  const enabled = pc.enabled === true;
  const publicAllowed = enabled && pc.publicOn === true && access.enabled === true;
  let shut = false; // 2027-01-01 (T-0425): off for good; the module opens a new one when it goes on again
  const on = (publicMode) => !shut && (publicMode ? publicAllowed : enabled);

  const db = new DatabaseSync(file, { timeout: 5000 });
  db.exec(`PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS prompt_threads (id TEXT PRIMARY KEY, target TEXT NOT NULL, ticket TEXT, title TEXT NOT NULL, created_at TEXT NOT NULL, by TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS prompt_messages (thread TEXT NOT NULL, n INTEGER NOT NULL, at TEXT NOT NULL, who TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL, state TEXT NOT NULL, PRIMARY KEY (thread, n));
    CREATE TABLE IF NOT EXISTS prompt_audit (at TEXT NOT NULL, who TEXT, action TEXT NOT NULL, target TEXT, thread TEXT, chars INTEGER, delivered INTEGER NOT NULL DEFAULT 0, reason TEXT);`);
  const iso = () => new Date(now()).toISOString();
  const audit = (who, action, o = {}) => db.prepare('INSERT INTO prompt_audit (at, who, action, target, thread, chars, delivered, reason) VALUES (?,?,?,?,?,?,?,?)')
    .run(iso(), who ?? null, action, o.target ?? null, o.thread ?? null, o.chars ?? null, o.delivered ? 1 : 0, o.reason ?? null);

  const sent = new Map(); // who -> accepted send times (ms), in memory
  const recent = (who) => { const t = now(); const l = (sent.get(who) ?? []).filter((x) => t - x < 60000); sent.set(who, l); return l; };

  const threadRow = (id) => db.prepare(`SELECT * FROM prompt_threads WHERE id=? AND ${NOT_CHAT}`).get(id);
  const messages = (id) => db.prepare('SELECT n, at, who, role, text, state FROM prompt_messages WHERE thread=? ORDER BY n').all(id).map((m) => ({ ...m, ...(m.state === 'queued' && held() ? { why: HELD } : {}) }));
  const summary = (t) => {
    const ms = db.prepare('SELECT at, role FROM prompt_messages WHERE thread=? ORDER BY n').all(t.id);
    const last = ms[ms.length - 1];
    return { id: t.id, target: t.target, ticket: t.ticket, title: t.title, lastAt: last?.at ?? t.created_at, count: ms.length, waiting: last?.role === 'owner' };
  };
  const addMsg = (thread, who, role, text, state) => {
    const n = (db.prepare('SELECT MAX(n) m FROM prompt_messages WHERE thread=?').get(thread).m ?? 0) + 1; const at = iso();
    db.prepare('INSERT INTO prompt_messages (thread, n, at, who, role, text, state) VALUES (?,?,?,?,?,?,?)').run(thread, n, at, who, role, text, state);
    return { n, at, who, role, text, state };
  };
  const nextId = () => {
    const max = db.prepare('SELECT id FROM prompt_threads').all().reduce((m, r) => Math.max(m, Number(r.id.slice(2)) || 0), 0);
    return 'P-' + String(max + 1).padStart(4, '0');
  };
  const titleOf = (text) => [...(text.split('\n').map((l) => l.trim()).find(Boolean) ?? '')].slice(0, 80).join('');
  const hostOf = (h) => { try { return new URL('http://' + h).host.toLowerCase(); } catch { return null; } };

  async function route({ method, path, who, publicMode, headers = {}, body }) {
    if (path !== '/api/prompts' && !path.startsWith('/api/prompts/')) return null;
    if (!on(publicMode)) throw new DeskError('prompt_off', 'prompts are off here');
    const m = /^\/api\/prompts\/(P-\d{4,})(?:\/(messages|reply))?$/.exec(path);
    if (path !== '/api/prompts' && !m) throw new DeskError('not_found', 'no such prompt route');
    const id = m?.[1]; const verb = m?.[2];
    if (verb === 'reply' && publicMode) throw new DeskError('not_found', 'no such prompt route');
    const isPost = method === 'POST';
    if (!isPost && method !== 'GET') throw new DeskError('not_found', 'no such prompt route');
    if (isPost && publicMode) {
      const ct = String(headers['content-type'] ?? '').toLowerCase(); const origin = headers.origin;
      let ok = ct.startsWith('application/json');
      if (ok && origin !== undefined) {
        const oh = hostOf(String(origin).replace(/^[a-z]+:\/\//i, '')); const hh = hostOf(String(headers.host ?? ''));
        ok = Boolean(oh) && (oh === hh || origins.includes(oh));
      }
      if (!ok) { audit(who, 'refused', { reason: 'bad_origin' }); throw new DeskError('bad_origin', 'refused'); }
    }
    const owner = (config.owners ?? []).includes(who);
    const agent = !publicMode && kindOf(who) === 'agent'; // an owner who signed in is no agent, also when the name stands in agents too
    if (!isPost) { if (!owner && !agent) throw new DeskError('owner_only', 'only an owner or the manager reads prompts'); }
    else if (verb === 'reply') { if (!agent) throw new DeskError('agent_only', 'only the manager replies'); }
    else if (!owner) { audit(who, 'refused', { reason: 'owner_only' }); throw new DeskError('owner_only', 'only an owner sends prompts'); }

    if (!isPost) {
      if (!id) {
        const threads = db.prepare(`SELECT * FROM prompt_threads WHERE ${NOT_CHAT}`).all().map(summary).sort((a, b) => (a.lastAt < b.lastAt ? 1 : a.lastAt > b.lastAt ? -1 : b.id.localeCompare(a.id)));
        return { status: 200, body: { on: true, targets: Object.keys(targets), limits: { maxChars, perMinute }, pollMs, threads } };
      }
      const t = threadRow(id); if (!t) throw new DeskError('not_found', 'no such thread');
      if (agent) {
        const r = db.prepare("UPDATE prompt_messages SET state='delivered' WHERE thread=? AND state='queued'").run(id);
        if (Number(r.changes)) audit(who, 'read', { thread: id, target: t.target, delivered: true });
      }
      return { status: 200, body: { id: t.id, target: t.target, ticket: t.ticket, title: t.title, messages: messages(id) } };
    }

    const b = body !== null && typeof body === 'object' ? body : {};
    const fresh = !id; const text = b.text; const limit = verb === 'reply' ? maxReplyChars : maxChars;
    const action = verb === 'reply' ? 'reply' : fresh ? 'sent' : 'followup';
    if (fresh && (typeof b.target !== 'string' || !Object.hasOwn(targets, b.target))) throw new DeskError('bad_target', 'unknown target');
    if (typeof text !== 'string' || !text.trim()) throw new DeskError('bad_text', 'text is empty');
    const chars = len(text);
    if (chars > limit) { audit(who, action, { chars, thread: id, target: fresh ? b.target : null, reason: 'too_long' }); throw new DeskError('too_long', 'text is too long'); }
    if (verb !== 'reply' && recent(who).length >= perMinute) { audit(who, action, { chars, thread: id, target: fresh ? b.target : null, reason: 'rate_limited' }); throw new DeskError('rate_limited', 'wait a minute'); }
    // Δ 2026-12-16 (T-0128): the owner's passcode on every send; a wrong one counts toward the per-minute limit above.
    if (verb !== 'reply') {
      const right = Boolean(passcodes) && typeof b.passcode === 'string' && passcodes.check(who, b.passcode);
      if (!right) { recent(who).push(now()); audit(who, action, { chars, thread: id, target: fresh ? b.target : null, reason: 'bad_passcode' }); throw new DeskError('bad_passcode', 'wrong passcode'); }
    }
    if (id && !threadRow(id)) throw new DeskError('not_found', 'no such thread');

    if (verb === 'reply') {
      const msg = addMsg(id, who, 'agent', text, 'reply'); audit(who, 'reply', { thread: id, chars });
      return { status: 201, body: { thread: id, ...msg } };
    }
    if (fresh) {
      // The thread goes in first (its own commit), then the ticket: the store is a second connection to this file, so one transaction cannot span both.
      const tid = nextId();
      db.prepare('INSERT INTO prompt_threads (id, target, ticket, title, created_at, by) VALUES (?,?,?,?,?,?)').run(tid, b.target, null, titleOf(text), iso(), who);
      let ticket;
      try { ticket = store.createTicket({ ownerWords: text, receivedVia: 'desk page' }, who); } catch (e) { db.prepare('DELETE FROM prompt_threads WHERE id=?').run(tid); throw e; }
      db.prepare('UPDATE prompt_threads SET ticket=? WHERE id=?').run(ticket.key, tid);
      addMsg(tid, who, 'owner', text, 'queued'); recent(who).push(now()); audit(who, 'sent', { thread: tid, target: b.target, chars });
      return { status: 201, body: { ...summary(threadRow(tid)), messages: messages(tid) } };
    }
    const msg = addMsg(id, who, 'owner', text, 'queued'); recent(who).push(now()); audit(who, 'followup', { thread: id, chars });
    return { status: 201, body: { thread: id, ...msg } };
  }

  let busy = false, heldAt = -Infinity, going = null, closed = false;
  // 2027-01-01 (T-0425): the round under way is kept, so that a stop can wait for it.
  const deliver = () => { if (shut || busy) return Promise.resolve(); going = round().finally(() => { going = null; }); return going; };
  async function round() {
    if (busy) return; busy = true;
    try {
      if (held()) { heldAt = now(); return; }
      const cutoff = now() - queueMs;
      for (const r of db.prepare(`SELECT thread, n, at FROM prompt_messages WHERE state='queued' AND thread IN (SELECT id FROM prompt_threads WHERE ${NOT_CHAT})`).all()) {
        if (Math.max(Date.parse(r.at), heldAt) < cutoff) {
          db.prepare("UPDATE prompt_messages SET state='failed' WHERE thread=? AND n=?").run(r.thread, r.n);
          audit(null, 'failed', { thread: r.thread, reason: 'pane_not_ready' });
        }
      }
      const first = db.prepare(`SELECT thread FROM prompt_messages WHERE state='queued' AND thread IN (SELECT id FROM prompt_threads WHERE ${NOT_CHAT}) ORDER BY at, rowid LIMIT 1`).get();
      if (!first) return;
      const t = threadRow(first.thread); const pane = t && targets[t.target];
      if (t && !pane) { // the target left the config: fail it so it cannot block the threads behind it
        db.prepare("UPDATE prompt_messages SET state='failed' WHERE thread=? AND state='queued'").run(t.id);
        audit(null, 'failed', { thread: t.id, target: t.target, reason: 'target_gone' }); busy = false; return await round();
      }
      if (!pane || !ID.test(t.id)) return;
      if ((await paneState(exec, pane, pc.inputLine)) !== 'idle') return;
      // second capture right before typing, on purpose (draft race, check-r1 #1)
      if ((await paneState(exec, pane, pc.inputLine)) !== 'idle') return;
      if (takesKeys && (await takesKeys(pane)) !== true) return;
      if (held()) return;
      if (!(await typeLine(exec, pane, `Desk prompt ${t.id}: run "desk prompt ${t.id}", answer with "desk reply ${t.id}"`))) return; // Δ 2026-12-31 (T-0212): a pane in a mode got no Enter; stays queued
      db.prepare("UPDATE prompt_messages SET state='delivered' WHERE thread=? AND state='queued'").run(t.id);
      audit(null, 'delivered', { thread: t.id, target: t.target, delivered: true });
    } catch { /* a failed nudge stays queued; the pull fallback and the next tick cover it */ }
    finally { busy = false; }
  }

  // shut: nothing begins any more. idle: the round under way has ended. close: shut, and the store is let go.
  return { route, deliver, on, shut: () => { shut = true; }, idle: () => going ?? Promise.resolve(), close: () => { shut = true; if (!closed) { closed = true; db.close(); } } };
}
