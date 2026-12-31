// Frozen for PSE-T1 (T-0237): src/collector.mjs as it was at c1e6cff, the answers the new collector must equal. Only the import paths differ. Never edit.
// Flow collector: who is working, on what, with which model, how much memory, read every 30 s with no model tokens.
// Sources: Claude transcripts (~/.claude/projects/<project>/<session>.jsonl and <session>/subagents/agent-*.jsonl
// with .meta.json), /proc for memory per process tree, git for the branch, the board for tickets.
// Paths found inside transcripts are data: shown, never opened.
import { createReadStream, readdirSync, readFileSync, readlinkSync, statSync, unlinkSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join, basename, sep } from 'node:path';
import { execFile } from 'node:child_process';
import { ticketFlow, modelMismatch } from '../../../src/chain-flow.mjs'; // Δ 2026-12-12 (T-0119): flow per ticket
import { loopRole, chainEdges, chainStages, finalReviews, modelColour, DEFAULT_COLOURS } from '../../../src/flow-chain.mjs';
import { repoName, repoOfCwd } from '../../../src/repos.mjs';

export { loopRole, modelColour, DEFAULT_COLOURS }; // Δ 2026-12-05 (T-0094): the colour map moved beside the chain's stage models

const MB = 1024 * 1024;
const DOING_MAX = 160, RESULT_MAX = 2000;
export const PROMPT_MAX = 20000; // Δ 2026-12-06 (T-0105): one cap, the Mac reporter reads it too
const ASK_MAX = 160; // a graph card's prompt line
const FILE_TOOLS = new Set(['Read', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

// Claude writes and deletes these files while we read them: a folder or file that cannot be read is skipped.
const names = (d) => { try { return readdirSync(d); } catch { return []; } };
const statOf = (p) => { try { return statSync(p); } catch { return null; } };
const cut = (s, n) => (s && s.length > n ? s.slice(0, n) : s);
// Cut first (a little over, so a secret on the edge is still seen whole), mask, then cut to size: a huge text costs no more than a short one.
const clean = (s, n) => cut(redact(cut(s, n + 256)), n);

// Secrets never reach the database: keys, tokens, passwords and emails are masked in every text kept.
const SECRET = [
  /\b(sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+)/g,
  /\b(bearer)\s+[A-Za-z0-9._~+/=-]{12,}/gi,
  /\b([A-Za-z_]{0,40}?(?:password|passwd|passcode|secret|token|api[_-]?key))(["']?\s*[:=]\s*["']?)[^\s"']+/gi, // also accessToken=, "refreshToken": "..."
  /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}/g, // bounded, so a long run of letters is scanned in linear time
];
export function redact(s) {
  if (!s) return s;
  return s.replace(SECRET[0], '[secret]').replace(SECRET[1], '$1 [secret]').replace(SECRET[2], '$1$2[secret]').replace(SECRET[3], '[email]');
}
// Δ 2026-12-06 (T-0105): home folders become ~ (the user name is not sent or kept); the Mac reporter and readInbox share it.
// Δ 2026-12-19 (T-0143): Windows home folders too (C:\\Users\\<name>, any case, either slash). A Windows user name may hold
// spaces, so the name runs to the next slash or the end of the line: more is masked, never less.
const WIN_HOME = /\b[A-Za-z]:[\\/]Users[\\/][^\\/\r\n"'<>|]+/gi;
export const homeless = (s) => (typeof s === 'string' ? s.replace(WIN_HOME, '~').replace(/\/(?:Users|home)\/[^/\s]+(\/|\b)/g, '~$1') : s);

const textOf = (content) => (typeof content === 'string' ? content
  : Array.isArray(content) ? content.filter((c) => c?.type === 'text' && typeof c.text === 'string').map((c) => c.text).join('\n') : '');
const firstLine = (s) => String(s ?? '').split('\n')[0];
function toolDoing(c) {
  const i = c.input ?? {};
  const arg = i.file_path ?? i.notebook_path ?? i.command ?? i.pattern ?? i.description ?? i.url ?? i.query ?? '';
  return `${c.name}${arg ? ' ' + firstLine(arg) : ''}`;
}

// One transcript file into one agent's facts. Lines that fail to parse are skipped.
// ranges: [[start, end], ...] byte ranges to read (an oversized file: its head and tail); null reads the whole file.
async function readTranscript(file, ranges = null) {
  const a = { replies: new Map(), lastReply: null, files: [], prompt: null, doing: null, result: null, first: null, last: null,
    cwd: null, branch: null, title: null, lastKind: null, blocked: null };
  const seenFiles = new Set();
  // A range that starts mid-line gives one broken first line: it fails to parse and is skipped like any garbage line.
  for (const [start, end] of ranges ?? [[0, Infinity]]) {
  const rl = createInterface({ input: createReadStream(file, { encoding: 'utf8', start, end: end === Infinity ? undefined : end }), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line || line.startsWith('{"type":"api-request')) continue;
    // Speed (most bytes are tool output): a tool result only says "the agent moved on" and when, so it is not parsed
    // in full once the prompt is known; request dumps and attachments carry nothing used here.
    const head = line.slice(0, 400);
    if (head.includes(',"attachment":{')) continue;
    if (a.prompt && head.includes('"type":"user"') && head.includes('"tool_result"')) {
      const i = line.indexOf('"timestamp":"'); const t = i < 0 ? NaN : Date.parse(line.slice(i + 13, i + 50).split('"')[0]);
      if (Number.isFinite(t)) { a.first = Math.min(a.first ?? t, t); a.last = Math.max(a.last ?? t, t); }
      a.lastKind = 'user'; a.blocked = null;
      continue;
    }
    let d; try { d = JSON.parse(line); } catch { continue; }
    if (!d || typeof d !== 'object') continue;
    if (d.type === 'custom-title' && d.customTitle) { a.title = d.customTitle; continue; }
    if (d.type === 'agent-name' && d.agentName) { a.title ??= d.agentName; continue; }
    if (d.type === 'ai-title' && d.aiTitle) { a.aiTitle = d.aiTitle; continue; }
    if (d.type !== 'user' && d.type !== 'assistant' && d.type !== 'system') continue;
    const t = Date.parse(d.timestamp);
    if (Number.isFinite(t)) { a.first = Math.min(a.first ?? t, t); a.last = Math.max(a.last ?? t, t); }
    if (d.cwd) a.cwd = d.cwd;
    if (d.gitBranch && d.gitBranch !== 'HEAD') a.branch = d.gitBranch;
    const m = d.message;
    if (d.type === 'system') {
      if (d.subtype === 'api_error' || d.level === 'error') { a.lastKind = 'error'; a.blocked = cut(d.error?.formatted ?? d.error?.message ?? 'API error', DOING_MAX); }
      continue;
    }
    if (d.type === 'user') {
      // Δ 2026-12-06 (T-0105, owner: "prompts in dev desk nodes are not visibale"): a helper started by a skill or a
      // workflow gets its prompt as an isMeta record of its own; it counts while no prompt is known. Wrapped text
      // (<system-reminder>, command tags) never does, and a lead's isMeta records stay skipped.
      if (d.isMeta) {
        const meta = !a.prompt && (d.isSidechain === true || typeof d.agentId === 'string') ? textOf(m?.content).trim() : '';
        if (meta && !meta.startsWith('<')) a.prompt = meta;
        continue;
      }
      const text = textOf(m?.content);
      if (!a.prompt && text) a.prompt = text;
      a.lastKind = 'user'; a.blocked = null;
      continue;
    }
    // assistant
    if (d.isApiErrorMessage || d.error) { a.lastKind = 'error'; a.blocked = cut(textOf(m?.content) || String(d.error ?? 'API error'), DOING_MAX); continue; }
    a.lastKind = 'assistant'; a.blocked = null;
    const u = m?.usage;
    if (u && m.model && m.id && m.model !== '<synthetic>') {
      const r = { model: m.model, input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 };
      a.replies.set(m.id, r); a.lastReply = r;
    }
    for (const c of Array.isArray(m?.content) ? m.content : []) {
      if (c?.type === 'tool_use' && typeof c.name === 'string') {
        a.doing = toolDoing(c);
        const p = FILE_TOOLS.has(c.name) && (c.input?.file_path ?? c.input?.notebook_path);
        if (typeof p === 'string' && !seenFiles.has(p)) { seenFiles.add(p); a.files.push(p); }
      } else if (c?.type === 'text' && typeof c.text === 'string' && c.text.trim()) {
        a.doing = firstLine(c.text.trim()); a.result = c.text.trim();
      }
    }
  }
  }
  return a;
}

const cache = new Map(); // transcript file -> { key: size:mtime, t } so an unchanged file is not read again
const EMPTY = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
function sum(replies) {
  const tokens = EMPTY(), byModel = {};
  for (const r of replies.values()) for (const into of [tokens, (byModel[r.model] ??= EMPTY())])
    for (const k of Object.keys(tokens)) into[k] += r[k];
  return { tokens, byModel };
}
const readMeta = (file) => { try { const m = JSON.parse(readFileSync(file, 'utf8')); return m && typeof m === 'object' ? m : {}; } catch { return {}; } };

// Every agent in every transcript under projectsDir. A file over maxFileBytes is read at its first and last edgeBytes only,
// with a warning (owner 12-04: long manager and Mac lead sessions were missing): prompt and title from the head, model,
// state, last record and doing now from the tail; its tokens count only what was read.
// since: files last written before it are left out (the Mac reporter sends only the last day).
export async function parse(projectsDir, now = Date.now(), { activeMs = 90_000, maxFileBytes = 50 * MB, edgeBytes = 8 * MB, since = null } = {}) {
  const agents = [], warnings = [], seen = new Set();
  const one = async (file, base) => {
    let st; try { st = statSync(file); } catch (e) { if (e.code !== 'ENOENT') warnings.push(`skipped ${file}: ${e.code ?? e.message}`); return null; }
    if (!st.isFile() || (since != null && st.mtimeMs < since)) return null;
    const big = st.size > maxFileBytes && st.size > 2 * edgeBytes; // head and tail would overlap: read it whole
    if (big) warnings.push(`partly read ${file}: ${Math.round(st.size / MB)} MB is over the ${Math.round(maxFileBytes / MB)} MB limit, head and tail only`);
    const key = `${st.size}:${st.mtimeMs}`; let t = cache.get(file)?.key === key ? cache.get(file).t : null;
    if (!t) {
      try { t = await readTranscript(file, big ? [[0, edgeBytes - 1], [Math.max(edgeBytes, st.size - edgeBytes), st.size - 1]] : null); } catch (e) { cache.delete(file); if (e.code !== 'ENOENT') warnings.push(`skipped ${file}: ${e.code ?? e.message}`); return null; }
      cache.set(file, { key, t });
    }
    seen.add(file);
    const { tokens, byModel } = sum(t.replies);
    const lr = t.lastReply;
    const agent = { ...base, file, mtime: st.mtimeMs, prompt: clean(t.prompt, PROMPT_MAX) ?? null, model: lr?.model ?? null, tokens, byModel,
      context: lr ? lr.input + lr.cacheRead + lr.cacheWrite : 0, files: t.files, doing: clean(t.doing, DOING_MAX) ?? null,
      result: clean(t.result, RESULT_MAX) ?? null, started: t.first, last: t.last, cwd: t.cwd, branch: t.branch,
      blocked: t.lastKind === 'error' ? clean(t.blocked, DOING_MAX) : null };
    agent.state = now - st.mtimeMs <= activeMs ? 'active' : 'ended';
    return { agent, t };
  };
  for (const project of names(projectsDir)) {
    const pdir = join(projectsDir, project);
    if (!statOf(pdir)?.isDirectory()) continue;
    for (const f of names(pdir).filter((x) => x.endsWith('.jsonl'))) {
      const session = f.slice(0, -6);
      const lead = await one(join(pdir, f), { id: session, session, project, parent: null, kind: 'lead' });
      if (lead) { lead.agent.name = clean(lead.t.title ?? lead.t.aiTitle ?? session.slice(0, 8), DOING_MAX); agents.push(lead.agent); }
      const sub = join(pdir, session, 'subagents'), wf = join(sub, 'workflows');
      const helpers = [sub, ...names(wf).map((w) => join(wf, w))].flatMap((sdir) =>
        names(sdir).filter((x) => x.startsWith('agent-') && x.endsWith('.jsonl')).map((g) => [sdir, g]));
      for (const [sdir, g] of helpers) {
        const id = g.slice(6, -6); const meta = readMeta(join(sdir, `agent-${id}.meta.json`));
        const h = await one(join(sdir, g), { id, session, project, parent: typeof meta.parentAgentId === 'string' ? meta.parentAgentId : session, kind: 'helper' });
        if (!h) continue;
        h.agent.name = clean(meta.name ?? meta.description ?? id, DOING_MAX);
        h.agent.description = clean(meta.description ?? null, DOING_MAX);
        h.agent.finished = meta.finished === true;
        h.agent.cwd ??= lead?.agent.cwd ?? null;
        agents.push(h.agent);
      }
    }
  }
  for (const f of cache.keys()) if (f.startsWith(join(projectsDir, sep)) && !seen.has(f)) cache.delete(f);
  return { agents, warnings };
}

// ---- memory: one Claude process tree per session, from /proc (procRoot so tests use a fake tree) ----
function readProcs(procRoot) {
  const procs = new Map();
  for (const n of names(procRoot)) {
    if (!/^\d+$/.test(n)) continue;
    const d = join(procRoot, n);
    let status, cmd, comm = '';
    try { status = readFileSync(join(d, 'status'), 'utf8'); cmd = readFileSync(join(d, 'cmdline'), 'utf8'); } catch { continue; }
    try { comm = readFileSync(join(d, 'comm'), 'utf8').trim(); } catch { /* optional */ }
    let cwd = null; try { cwd = readlinkSync(join(d, 'cwd')); } catch { /* another user's process, or gone */ }
    procs.set(Number(n), { pid: Number(n), ppid: Number(/^PPid:\s*(\d+)/m.exec(status)?.[1] ?? 0), rssKb: Number(/^VmRSS:\s*(\d+)/m.exec(status)?.[1] ?? 0),
      comm, argv: cmd.split('\0').filter(Boolean), cwd });
  }
  return procs;
}
const isClaude = (p) => p.comm === 'claude' || p.argv.slice(0, 2).some((x) => basename(x) === 'claude');

// session id -> RSS kB of its Claude process tree (a nested Claude process counts for its own session only)
export function sessionMemory(procRoot, leads) {
  const procs = readProcs(procRoot), kids = new Map();
  for (const p of procs.values()) { if (!kids.has(p.ppid)) kids.set(p.ppid, []); kids.get(p.ppid).push(p); }
  const tree = (root) => { let kb = 0; const stack = [root]; while (stack.length) { const p = stack.pop(); kb += p.rssKb;
    for (const c of kids.get(p.pid) ?? []) if (!isClaude(c)) stack.push(c); } return kb; };
  // One process per session: the session id on the command line first; a process without one takes the newest
  // live session in its folder that no process has claimed yet.
  const ids = new Set(leads.map((l) => l.id)), out = new Map(), unmatched = [];
  const tops = [...procs.values()].filter(isClaude).sort((a, b) => a.pid - b.pid);
  for (const p of tops) { const sid = p.argv.find((x) => ids.has(x)); if (sid && !out.has(sid)) out.set(sid, tree(p)); else if (!sid) unmatched.push(p); }
  for (const p of unmatched) {
    const l = p.cwd && leads.filter((x) => x.state === 'active' && x.cwd === p.cwd && !out.has(x.id)).sort((a, b) => b.mtime - a.mtime)[0];
    if (l) out.set(l.id, tree(p));
  }
  return out;
}

// ---- git and tickets ----
export const defaultRunGit = (cwd) => new Promise((resolve) => {
  execFile('git', ['-C', cwd, 'rev-parse', '--abbrev-ref', 'HEAD'], { timeout: 3000, windowsHide: true }, (err, out) => resolve(err ? null : String(out).trim() || null)); // 'HEAD' (detached) is dropped by the caller
});
const KEY = /\bT-(\d{4,})\b/i;
// T-0043 item 1: a default branch every repo has links no agent to a ticket (T-0001 on main took every agent on main, in any repo).
const SHARED_BRANCH = /^(main|master|dev|develop|trunk|HEAD)$/;
const ownBranch = (t, a) => Boolean(t.branch && t.branch === a.branch && !SHARED_BRANCH.test(t.branch));
// The ticket an earlier run gave, kept while it could still be right. A ticket on a shared branch links an agent only by
// its name or key (ticketFor, which found neither here). Such an old link came by the branch, or by a name the ticket
// had before it was handed to another agent: it is kept until the ticket's agent now holds the ticket (held), then dropped.
function keptTicket(a, key, tickets, held) {
  const t = key && (tickets ?? []).find((x) => x.key === key);
  return t && t.branch && SHARED_BRANCH.test(t.branch) && t.agent !== a.name && held(t) ? null : key ?? null;
}
// prompt: false (another machine's agents, T-0094 review): a key its ask line only mentions is not its ticket.
function ticketFor(a, tickets, { prompt = true } = {}) {
  const known = new Map((tickets ?? []).map((t) => [String(t.key).toUpperCase(), t]));
  const ok = (k) => (k && (!known.size || known.has(k)) ? k : null);
  for (const s of [a.name, a.branch, a.description, ...(prompt ? [a.prompt] : [])]) { // its own name or branch before a ticket its prompt mentions
    const m = KEY.exec(s ?? ''); const k = ok(m && `T-${m[1]}`); if (k) return k;
  }
  return (tickets ?? []).find((t) => (t.agent && t.agent === a.name) || ownBranch(t, a))?.key ?? null;
}

// ---- store ----
function ensureTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS flow_agent (id TEXT PRIMARY KEY, session TEXT, parent TEXT, kind TEXT, name TEXT, description TEXT,
      ticket TEXT, model TEXT, state TEXT, blocked TEXT, doing TEXT, prompt TEXT, result TEXT, cwd TEXT, branch TEXT,
      files TEXT, tokens TEXT, by_model TEXT, context INTEGER, mem_kb INTEGER, peak_mem_kb INTEGER, started INTEGER, last INTEGER, seen_at INTEGER, repo TEXT);
    CREATE TABLE IF NOT EXISTS flow_snapshot (n INTEGER PRIMARY KEY AUTOINCREMENT, agent_id TEXT NOT NULL, at INTEGER NOT NULL, state TEXT,
      blocked TEXT, doing TEXT, model TEXT, mem_kb INTEGER, tokens TEXT, context INTEGER);
    CREATE INDEX IF NOT EXISTS flow_snapshot_agent ON flow_snapshot (agent_id, n);
    CREATE TABLE IF NOT EXISTS flow_task (id TEXT PRIMARY KEY, ticket TEXT, title TEXT, agent TEXT, model TEXT, started INTEGER, finished INTEGER,
      took_ms INTEGER, tokens TEXT, peak_mem_kb INTEGER, result TEXT, prompt TEXT, saved_at INTEGER);
    CREATE INDEX IF NOT EXISTS flow_task_finished ON flow_task (finished);`);
  // machine: null is this machine (QServer); another machine's rows come from its snapshot in the inbox.
  const cols = new Set(db.prepare('PRAGMA table_info(flow_agent)').all().map((c) => c.name));
  if (!cols.has('machine')) db.exec('ALTER TABLE flow_agent ADD COLUMN machine TEXT');
  // Δ 2026-12-14 (T-0105 r14): prompt_full 1 = a whole prompt was sent; NULL = not known whole (old rows are never rewritten).
  if (!cols.has('prompt_full')) db.exec('ALTER TABLE flow_agent ADD COLUMN prompt_full INTEGER');
  if (!cols.has('repo')) db.exec('ALTER TABLE flow_agent ADD COLUMN repo TEXT'); // T-0043: the folder's repo, kept once found (src/repos.mjs)
}
// ---- other machines (owner 2026-12-03: "also even show the agents running on mac on the dev desk") ----
// Each machine pushes <machine>.json ({machine, at, agents}) into the inbox (src/mac-reporter.mjs). When the file
// last arrived, by this machine's clock, decides freshness: older than staleMs and every agent in it shows as ended.
export const REMOTE_STALE_MS = 3 * 60_000;
const MACHINE = /^[a-z0-9-]{1,20}$/, BATCH = /^([a-z0-9-]{1,20})\.bf-\d{1,15}-\d{1,4}\.json$/, RID = /^[A-Za-z0-9_-]{1,60}$/, TITLE_MAX = 100;
const num = (v) => (Number.isFinite(v) ? v : null);
// Δ 2026-12-22 (T-0205): inbox files that are not a machine's snapshot. reports.json is the list for the Reports tab (src/reports.mjs).
export const NOT_MACHINES = new Set(['reports']);
export function readInbox(inboxDir, now = Date.now(), { staleMs = REMOTE_STALE_MS } = {}) {
  const agents = [], warnings = [], consumed = [];
  // Δ 2026-12-14 (T-0105 r14): <machine>.bf-<run>-<n>.json are backfill batches: read first (sorted), always 'ended', removed by collect after COMMIT.
  const all = names(inboxDir).filter((x) => x.endsWith('.json')).sort();
  const files = [...all.filter((x) => BATCH.test(x)), ...all.filter((x) => !BATCH.test(x))];
  for (const f of files) {
    const bm = BATCH.exec(f); const machine = bm ? bm[1] : f.slice(0, -5); const file = join(inboxDir, f);
    if (!bm && NOT_MACHINES.has(machine)) continue;
    if (!MACHINE.test(machine) || machine === 'qserver' || NOT_MACHINES.has(machine)) { warnings.push(`skipped ${file}: not a machine name`); continue; }
    let st, snap; try { st = statSync(file); snap = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { warnings.push(`skipped ${file}: ${e.code ?? 'not JSON'}`); continue; }
    if (!Array.isArray(snap?.agents)) { warnings.push(`skipped ${file}: no agents`); continue; }
    if (bm) consumed.push(file);
    const fresh = !bm && now - st.mtimeMs <= staleMs; const id = (x) => (typeof x === 'string' && RID.test(x) ? `${machine}-${x}` : null);
    for (const a of snap.agents.slice(0, 2000)) {
      if (!a || !id(a.id) || !id(a.session)) continue;
      const project = typeof a.project === 'string' ? clean(a.project.replace(/[/\\]/g, ''), 60) : null;
      agents.push({ id: id(a.id), session: id(a.session), parent: id(a.parent), kind: a.kind === 'helper' ? 'helper' : 'lead', machine,
        name: clean(typeof a.title === 'string' ? firstLine(a.title) : null, TITLE_MAX) || a.id.slice(0, 8),
        // Δ 2026-12-06 (T-0105): the whole prompt when sent (masked and home-folded again here: the board never trusts the
        // sender); an old reporter's ask line otherwise. full: false never replaces a longer stored prompt.
        ...(typeof a.prompt === 'string'
          ? { prompt: clean(homeless(a.prompt), PROMPT_MAX) || null, full: true }
          : { prompt: clean(typeof a.ask === 'string' ? homeless(firstLine(a.ask)) : null, TITLE_MAX) ?? null, full: false }),
        model: typeof a.model === 'string' ? cut(a.model, 60) : null, state: fresh && a.state === 'active' ? 'active' : 'ended',
        started: num(a.started), last: num(a.last), cwd: project ? `${machine}/${project}` : machine });
    }
  }
  return { agents, warnings, consumed };
}

// Δ 2026-12-19 (T-0143): one row per reporting machine, with when its file last arrived (this machine's clock), for the
// Activity chip's "last seen". The same names readInbox takes; backfill batches and half-written files are not machines.
export function inboxMachines(inboxDir, now = Date.now(), { staleMs = REMOTE_STALE_MS } = {}) {
  const out = [];
  for (const f of names(inboxDir).filter((x) => x.endsWith('.json') && !BATCH.test(x)).sort()) {
    const machine = f.slice(0, -5); if (!MACHINE.test(machine) || machine === 'qserver' || NOT_MACHINES.has(machine)) continue;
    const st = statOf(join(inboxDir, f)); if (!st) continue;
    out.push({ name: machine, seenAt: Math.round(st.mtimeMs), stale: now - st.mtimeMs > staleMs });
  }
  return out;
}

const SNAPSHOTS_KEPT = 200;
const warned = new Set();
const QUIET_DONE_MS = 30 * 60_000; // a helper with no finished mark may be waiting on a long tool or a retry until then

// One collection: read, enrich, store. Returns counts; never throws on a bad transcript or a gone process.
export async function collect({ db, claudeProjectsDir, now = Date.now(), config = {}, procRoot = '/proc', runGit = defaultRunGit, boardTickets = [],
  activeMs = config.flow?.activeMs ?? 90_000, maxFileBytes, repos = null, inboxDir = null, remoteStaleMs = REMOTE_STALE_MS } = {}) {
  const t0 = Date.now();
  ensureTables(db);
  const parsed = await parse(claudeProjectsDir, now, { activeMs, maxFileBytes }); const { warnings } = parsed;
  // repos: the folders this board may see, as the activity view (a company's board never keeps another company's agents)
  const mine = (cwd) => !repos || Boolean(cwd && repos.some((r) => { const root = String(r).replace(/\/+$/, ''); return cwd === root || cwd.startsWith(root + '/'); }));
  const agents = parsed.agents.filter((a) => mine(a.cwd));
  const leads = agents.filter((a) => a.kind === 'lead');
  let mem = new Map(); try { mem = sessionMemory(procRoot, leads); } catch (e) { warnings.push(`memory not read: ${e.code ?? e.message}`); }
  const branches = new Map();
  for (const a of agents) if (a.state === 'active' && a.cwd && !branches.has(a.cwd)) branches.set(a.cwd, null);
  await Promise.all([...branches.keys()].map(async (cwd) => { try { branches.set(cwd, await runGit(cwd)); } catch { /* no branch */ } }));

  const prev = db.prepare('SELECT state, peak_mem_kb FROM flow_agent WHERE id = ?');
  const upsert = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, blocked, doing, prompt, result, cwd, branch,
      files, tokens, by_model, context, mem_kb, peak_mem_kb, started, last, seen_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET session=excluded.session, parent=excluded.parent, kind=excluded.kind, name=excluded.name, description=excluded.description,
      ticket=excluded.ticket, model=excluded.model, state=excluded.state, blocked=excluded.blocked, doing=excluded.doing, prompt=excluded.prompt,
      result=excluded.result, cwd=excluded.cwd, branch=excluded.branch, files=excluded.files, tokens=excluded.tokens, by_model=excluded.by_model,
      context=excluded.context, mem_kb=excluded.mem_kb, peak_mem_kb=excluded.peak_mem_kb, started=excluded.started, last=excluded.last, seen_at=excluded.seen_at`);
  const snap = db.prepare('INSERT INTO flow_snapshot (agent_id, at, state, blocked, doing, model, mem_kb, tokens, context) VALUES (?,?,?,?,?,?,?,?,?)');
  const trim = db.prepare(`DELETE FROM flow_snapshot WHERE agent_id = ? AND n <= (SELECT n FROM flow_snapshot WHERE agent_id = ? ORDER BY n DESC LIMIT 1 OFFSET ${SNAPSHOTS_KEPT})`);
  const task = db.prepare(`INSERT OR IGNORE INTO flow_task (id, ticket, title, agent, model, started, finished, took_ms, tokens, peak_mem_kb, result, prompt, saved_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const a of agents) if (a.state === 'active') { const b = branches.get(a.cwd); if (b && b !== 'HEAD') a.branch = b; }
  // ticket: its own key, else the one found on an earlier collection (a live branch is gone once it ends), else its parent's
  const prevTicket = db.prepare('SELECT ticket FROM flow_agent WHERE id = ?');
  const own = new Map(agents.map((a) => [a.id, ticketFor(a, boardTickets)]));
  const holds = db.prepare('SELECT 1 FROM flow_agent WHERE name = ? AND ticket = ? LIMIT 1');
  // Δ 2026-12-22 (T-0216): asked once per ticket. The same whole-table search for each agent blocked the desk for 2 s in every round.
  const heldBy = new Map();
  const held = (t) => { if (!heldBy.has(t.key)) heldBy.set(t.key, Boolean(t.agent) && (agents.some((a) => a.name === t.agent && own.get(a.id) === t.key) || Boolean(holds.get(t.agent, t.key)))); return heldBy.get(t.key); };
  for (const a of agents) a.ticket = own.get(a.id) ?? keptTicket(a, prevTicket.get(a.id)?.ticket, boardTickets, held);
  const byId = new Map(agents.map((a) => [a.id, a]));
  const inherit = (a, depth = 0) => a.ticket ?? (depth < 20 && byId.has(a.parent) ? inherit(byId.get(a.parent), depth + 1) : null);
  for (const a of agents) a.ticket = inherit(a);
  const remote = inboxDir ? readInbox(inboxDir, now, { staleMs: remoteStaleMs }) : { agents: [], warnings: [], consumed: [] };
  warnings.push(...remote.warnings);
  // Δ 2026-12-05 (T-0094): another machine's agent joins its ticket the same way (its name is the helper's description there)
  for (const a of remote.agents) a.ticket = ticketFor(a, boardTickets, { prompt: false }); // by name only; a stored ticket is kept by the upsert
  const remoteById = new Map(remote.agents.map((a) => [a.id, a]));
  const inheritRemote = (a, depth = 0) => a.ticket ?? (depth < 20 && remoteById.has(a.parent) ? inheritRemote(remoteById.get(a.parent), depth + 1) : null);
  for (const a of remote.agents) a.ticket = inheritRemote(a);
  let saved = 0, active = 0;
  db.exec('BEGIN');
  try {
    for (const a of agents) {
      if (a.state === 'active') active++;
      a.memKb = a.kind === 'lead' ? mem.get(a.session) ?? null : null; // helpers share the lead's process: read through getAgent
      const p = prev.get(a.id);
      const peak = Math.max(p?.peak_mem_kb ?? 0, a.memKb ?? 0) || null;
      const tokens = JSON.stringify(a.tokens);
      upsert.run(a.id, a.session, a.parent, a.kind, a.name, a.description ?? null, a.ticket, a.model, a.state, a.blocked, a.doing, a.prompt, a.result,
        a.cwd, a.branch, JSON.stringify(a.files), tokens, JSON.stringify(a.byModel), a.context, a.memKb, peak, a.started, a.last, now);
      if (a.state === 'active' || p?.state !== a.state) {
        snap.run(a.id, now, a.state, a.blocked, a.doing, a.model, a.memKb, tokens, a.context);
        trim.run(a.id, a.id);
      }
      // A done task is one helper's one job: saved when its meta says finished, or when it has been quiet so long it
      // must have died. A lead session is a conversation, not a task: it stays in the agents list only.
      const done = a.kind === 'helper' && a.state === 'ended' && (a.finished || now - a.mtime > QUIET_DONE_MS);
      if (done) {
        const took = a.started != null && a.last != null ? a.last - a.started : null;
        const sessionPeak = prev.get(a.session)?.peak_mem_kb ?? null; // the helper ran inside its session's process
        saved += Number(task.run(a.id, a.ticket, a.description ?? a.name, a.name, a.model, a.started, a.last, took, tokens, sessionPeak, a.result, a.prompt, now).changes);
      }
    }
    // Other machines' agents: as their snapshot says, no memory, tokens or done tasks (only the short facts are sent).
    const remoteUpsert = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, model, state, prompt, cwd, files, tokens, by_model, context, started, last, seen_at, machine, ticket, prompt_full)
      VALUES (?,?,?,?,?,?,?,?,?,'[]',?,'{}',0,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET session=excluded.session, parent=excluded.parent, kind=excluded.kind,
      name=excluded.name, model=excluded.model, state=excluded.state, cwd=excluded.cwd, started=excluded.started, last=excluded.last,
      seen_at=excluded.seen_at, machine=excluded.machine, ticket=coalesce(excluded.ticket, flow_agent.ticket),
      prompt=CASE WHEN ? OR length(coalesce(flow_agent.prompt, '')) <= length(coalesce(excluded.prompt, '')) THEN excluded.prompt ELSE flow_agent.prompt END,
      prompt_full=CASE WHEN ? THEN 1 ELSE coalesce(flow_agent.prompt_full, 0) END`);
    for (const a of remote.agents) {
      if (a.state === 'active') active++;
      const p = prev.get(a.id);
      // Δ 2026-12-06 (T-0105): an ask-only row (old reporter, or a prompt dropped for size) never shrinks a stored prompt
      remoteUpsert.run(a.id, a.session, a.parent, a.kind, a.name, a.model, a.state, a.prompt, a.cwd, JSON.stringify(EMPTY()), a.started, a.last, now, a.machine, a.ticket ?? null, a.full ? 1 : 0, a.full ? 1 : 0, a.full ? 1 : 0);
      if (a.state === 'active' || p?.state !== a.state) { snap.run(a.id, now, a.state, null, null, a.model, null, JSON.stringify(EMPTY()), 0); trim.run(a.id, a.id); }
    }
    // Backfill (T-0094): another machine's rows stored before they carried a ticket, from their stored name and prompt.
    const setTicket = db.prepare('UPDATE flow_agent SET ticket = ? WHERE id = ? AND ticket IS NULL');
    for (const r of db.prepare('SELECT id, name, description, prompt, branch FROM flow_agent WHERE machine IS NOT NULL AND ticket IS NULL').all()) {
      const k = ticketFor(r, boardTickets, { prompt: false }); if (k) setTicket.run(k, r.id);
    }
    // Clean-up (T-0094 review, idempotent): a ticket on another machine's row that neither its name nor any parent's name
    // earns was linked from an ask line before: cleared.
    const remoteRows = new Map(db.prepare('SELECT id, parent, name, description, branch, ticket FROM flow_agent WHERE machine IS NOT NULL').all().map((r) => [r.id, r]));
    const earned = (r, depth = 0) => Boolean(ticketFor(r, boardTickets, { prompt: false })) || (depth < 20 && remoteRows.has(r.parent) && r.parent !== r.id && earned(remoteRows.get(r.parent), depth + 1));
    const clearTicket = db.prepare('UPDATE flow_agent SET ticket = NULL WHERE id = ?');
    for (const r of remoteRows.values()) if (r.ticket != null && !earned(r)) clearTicket.run(r.id);
    // T-0043: a row's repo is its folder's checkout, written once found, so a removed worktree keeps it. Another machine's
    // row (cwd "machine/project") is named by its project folder. A folder found nowhere stays null and is asked again.
    const setRepo = db.prepare('UPDATE flow_agent SET repo = ? WHERE id = ?');
    for (const r of db.prepare('SELECT id, cwd, machine FROM flow_agent WHERE repo IS NULL').all()) {
      const name = r.machine != null ? (String(r.cwd ?? '').includes('/') ? repoName(r.cwd.slice(r.cwd.indexOf('/') + 1)) : null) : repoOfCwd(r.cwd, { now });
      if (name) setRepo.run(name, r.id);
    }
    // An agent not seen this run (file gone, too big, or now outside repos) is not running any more.
    db.prepare("UPDATE flow_agent SET state = 'ended' WHERE state = 'active' AND seen_at < ?").run(now);
    // Rows from folders this board may no longer see go, with their tasks and snapshots.
    if (repos) for (const r of db.prepare('SELECT id, cwd FROM flow_agent WHERE machine IS NULL').all()) if (!mine(r.cwd)) {
      for (const sql of ['DELETE FROM flow_agent WHERE id = ?', 'DELETE FROM flow_task WHERE id = ?', 'DELETE FROM flow_snapshot WHERE agent_id = ?']) db.prepare(sql).run(r.id);
    }
    db.exec('COMMIT');
    for (const f of remote.consumed ?? []) { try { unlinkSync(f); } catch (e) { warnings.push(`could not remove ${f}: ${e.code ?? 'error'}`); } }
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  for (const w of warnings) { const k = w.split(': ')[0]; if (!warned.has(k)) { warned.add(k); console.warn(`flow collector: ${w}`); } } // once per file
  return { agents: agents.length + remote.agents.length, active, saved, warnings, ms: Date.now() - t0 };
}

// ---- queries for the page ----
const json = (s, d) => { try { return s == null ? d : JSON.parse(s); } catch { return d; } };
function contextWindow(model, config) {
  const f = config?.flow ?? {};
  for (const [pat, n] of Object.entries(f.windows ?? {})) if (model && model.toLowerCase().includes(pat.toLowerCase())) return n;
  return f.contextWindow ?? 200_000;
}
function agentRow(r, config) {
  return { id: r.id, session: r.session, parent: r.parent, kind: r.kind, name: r.name, description: r.description, ticket: r.ticket,
    model: r.model, colour: modelColour(r.model, config), state: r.state, blocked: r.blocked, doing: r.doing, prompt: r.prompt,
    ...(typeof r.prompt === 'string' && r.prompt.length >= PROMPT_MAX ? { promptCut: true } : {}),
    ...(r.machine != null && typeof r.prompt === 'string' && r.prompt.length > 0 && r.prompt_full !== 1 && r.prompt.length <= TITLE_MAX ? { promptPartial: true } : {}), result: r.result,
    machine: r.machine ?? 'qserver', cwd: r.cwd, repo: r.repo ?? null, branch: r.branch, files: json(r.files, []), tokens: json(r.tokens, EMPTY()), byModel: json(r.by_model, {}),
    context: { tokens: r.context ?? 0, window: contextWindow(r.model, config) }, memKb: r.mem_kb, peakMemKb: r.peak_mem_kb, started: r.started, last: r.last };
}
export function getAgent(db, id, { config = {} } = {}) {
  ensureTables(db);
  const r = db.prepare('SELECT * FROM flow_agent WHERE id = ?').get(id);
  if (!r) return null;
  const a = agentRow(r, config);
  if (a.kind === 'lead') return { ...a, memScope: 'process' };
  const lead = db.prepare('SELECT mem_kb, peak_mem_kb FROM flow_agent WHERE id = ?').get(r.session);
  return { ...a, memKb: lead?.mem_kb ?? null, peakMemKb: lead?.peak_mem_kb ?? null, memScope: 'session' };
}
export function listAgents(db, { state = 'all', ticket = null, model = null, machine = null, since = null, config = {} } = {}) {
  ensureTables(db);
  const where = [], args = [];
  if (state === 'active' || state === 'ended') { where.push('state = ?'); args.push(state); }
  if (ticket) { where.push('ticket = ?'); args.push(ticket); }
  if (model) { where.push("lower(model) LIKE '%' || lower(?) || '%'"); args.push(model); }
  if (machine === 'qserver') where.push('machine IS NULL'); else if (machine) { where.push('machine = ?'); args.push(machine); }
  if (since != null) { where.push("(state = 'active' OR coalesce(last, started, 0) >= ?)"); args.push(since); } // inWindow, in SQL
  const rows = db.prepare(`SELECT * FROM flow_agent ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY last DESC`).all(...args);
  return rows.map((r) => agentRow(r, config));
}
// Agents' ticket, stored repo and folder (T-0043), without the heavy columns, for a done task's repo. ids: these agents only.
// repo: the agents that can be in that repo (stored there, on one of keys, the tickets of that repo, or not stored yet);
// repo '': the agents with no stored repo. The caller decides each with its own rule.
export function agentRepoRows(db, { ids = null, repo = null, keys = [] } = {}) {
  ensureTables(db);
  if (ids) return db.prepare('SELECT id, ticket, repo, cwd FROM flow_agent WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(ids));
  if (repo === '') return db.prepare('SELECT id, ticket, repo, cwd FROM flow_agent WHERE repo IS NULL').all();
  return db.prepare('SELECT id, ticket, repo, cwd FROM flow_agent WHERE repo = ? OR repo IS NULL OR ticket IN (SELECT value FROM json_each(?))').all(repo, JSON.stringify(keys));
}
// The session with the newest record, every agent in it marked newest: what a quiet window shows.
export function newestSession(db, config = {}) {
  ensureTables(db);
  const top = db.prepare('SELECT session, last FROM flow_agent ORDER BY last DESC LIMIT 1').get();
  if (!top) return null;
  const agents = db.prepare('SELECT * FROM flow_agent WHERE session = ? ORDER BY last DESC').all(top.session).map((r) => ({ ...agentRow(r, config), newest: true }));
  return { last: top.last, agents };
}
// pick (T-0043, one repo's done tasks, chosen in SQL before the limit): { ids, nullIds, keys, none }. ids: agents in the
// repo; nullIds: agents in no repo; keys: tickets in the repo (none: tickets in any repo). A task is in the repo by its
// agent, else (agent in no repo, or its row gone) by its ticket.
export function listTasks(db, { ticket = null, model = null, since = null, limit = 500, config = {}, pick = null } = {}) {
  ensureTables(db);
  const where = [], args = [];
  if (pick) {
    const inList = (col) => `${col} IN (SELECT value FROM json_each(?))`;
    const loose = `(${inList('id')} OR NOT EXISTS (SELECT 1 FROM flow_agent a WHERE a.id = flow_task.id))`; // its agent names no repo
    if (pick.none) { where.push(`${loose} AND (ticket IS NULL OR NOT ${inList('ticket')})`); args.push(JSON.stringify(pick.nullIds), JSON.stringify(pick.keys)); }
    else { where.push(`(${inList('id')} OR (${inList('ticket')} AND ${loose}))`); args.push(JSON.stringify(pick.ids), JSON.stringify(pick.keys), JSON.stringify(pick.nullIds)); }
  }
  if (ticket) { where.push('ticket = ?'); args.push(ticket); }
  if (model) { where.push("lower(model) LIKE '%' || lower(?) || '%'"); args.push(model); }
  if (since != null) { where.push('finished >= ?'); args.push(since); }
  args.push(limit);
  return db.prepare(`SELECT * FROM flow_task ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY finished DESC LIMIT ?`).all(...args)
    .map((r) => ({ ...r, tokens: json(r.tokens, EMPTY()), colour: modelColour(r.model, config) }));
}

// ---- model colours: modelColour and DEFAULT_COLOURS live in src/flow-chain.mjs (re-exported above) ----

// ---- time windows (owner 2026-12-04: "past activities or past chains shown in slots ... a drop down") ----
// The one list of windows: the page builds its dropdown from what /api/flow sends.
export const FLOW_WINDOWS = [['5m', 'Last 5 min', 5], ['30m', 'Last 30 min', 30], ['2h', 'Last 2 h', 120], ['6h', 'Last 6 h', 360],
  ['12h', 'Last 12 h', 720], ['24h', 'Last 24 h', 1440], ['48h', 'Last 48 h', 2880]].map(([key, label, min]) => ({ key, label, ms: min * 60_000 }));
export const DEFAULT_WINDOW = '2h';
export const windowMs = (key) => FLOW_WINDOWS.find((w) => w.key === key)?.ms ?? null;
// In the window: running now, or its last record (an agent that started before the window and ended inside counts) is at or after from.
export const inWindow = (a, from) => a.state === 'active' || (a.last ?? a.started ?? 0) >= from;

// ---- graph search: one text against what a person knows a node by ----
const squash = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
function nodeText(n, a) {
  if (!a) return [n.label, n.ticket];
  return [a.name, a.description, firstLine(a.prompt ?? ''), a.branch, a.ticket, a.model, a.machine];
}
export function searchNodes(nodes, byId, q) {
  const want = String(q ?? '').trim().toLowerCase(); const wantSquash = squash(want);
  if (!want) return [];
  const hit = (s) => { const t = String(s ?? '').toLowerCase(); return Boolean(t) && (t.includes(want) || (wantSquash.length > 1 && squash(t).includes(wantSquash))); };
  return nodes.filter((n) => n.kind !== 'next' && nodeText(n, byId.get(n.agentId ?? '')).some(hit)).map((n) => n.id);
}

// ---- flow graph: owner ask -> ticket -> lead agent -> helper agents (under their parent) -> next ----
// Agents in the window (from; or the last endedWithinMs when no from is given). An agent with no ticket takes its parent's; with none at all it
// is grouped by its session. tickets: [{key, name, ownerWords}] from the board, for the ask and ticket labels.
// Δ 2026-12-05 (T-0094): a ticket with a chain-role agent, or created on or after config.flow.chainSince (no default in
// code: absent, no date rule), shows every chain step: a step with no agent is a placeholder (src/flow-chain.mjs chainStages).
const HANDED_OFF = new Set(['review', 'waiting_owner', 'done']);
const timeOf = (v) => (typeof v === 'number' ? v : Date.parse(String(v ?? '')));
const roleOf = (a) => loopRole(a.description) ?? loopRole(a.name);
// repoOf(agent) (T-0043, given by /api/flow): the repo an agent works in; then every box carries one (a chain's boxes: its ticket's repo, else its first agent's).
export function buildFlow(db, { config = {}, now = Date.now(), endedWithinMs = 3_600_000, from = null, tickets = [], q = '', chainFlow = null, repoOf = null } = {}) { // Δ 2026-12-12 (T-0119): chain flow object
  const since = from ?? now - endedWithinMs;
  const every = listAgents(db, { config });
  const chainSince = config?.flow?.chainSince != null ? timeOf(config.flow.chainSince) : NaN;
  const moduleSince = config?.flow?.moduleSince != null ? timeOf(config.flow.moduleSince) : NaN;
  const reviews = finalReviews(config);
  let all = every.filter((a) => (from == null ? (a.last ?? 0) >= since : inWindow(a, since))); // by time, so a stopped collector shows nothing stale
  // owner 12-04: a quiet window still shows the newest chain, marked newest, so "Last 5 min" is never a blank page
  let newest = null;
  if (from != null && !all.length) { const n = newestSession(db, config); if (n) { all = n.agents; newest = { outside: true, last: n.last }; } }
  const byId = new Map(all.map((a) => [a.id, a]));
  const groupOf = (a, seen = new Set()) => {
    if (a.ticket) return a.ticket;
    const p = byId.get(a.parent);
    if (p && !seen.has(p.id)) { seen.add(a.id); return groupOf(p, seen); }
    return `session:${a.session}`;
  };
  const groups = new Map();
  for (const a of [...all].sort((x, y) => (x.started ?? 0) - (y.started ?? 0))) {
    const g = groupOf(a); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(a);
  }
  const info = new Map(tickets.map((t) => [t.key, t]));
  const nodes = [], edges = [], chains = [];
  const searchById = new Map(byId);
  const roleByTicket = new Map(); // the ticket's chain-role agents, indexed once for the pull-in
  for (const a of every) { const k = roleOf(a)?.ticket; if (k) { if (!roleByTicket.has(k)) roleByTicket.set(k, []); roleByTicket.get(k).push(a); } }
  const edge = (from, to, extra = {}) => edges.push({ from, to, ...extra });
  const reworkIds = new Set(); // Δ 2026-12-06 (T-0097 rework r1): every edge into or out of a rework card is loop 'rework'
  // Δ 2026-12-06 (T-0097 rework r2, final review 2 fix 3): ... when its other end is in the chain (chainIds), never a helper
  const chainIds = new Set(); // chain-role cards, stage and Done placeholders, next cards
  for (const [g, inWin] of groups) {
    const isTicket = !g.startsWith('session:'); const first = nodes.length;
    // chain pull-in: the ticket's chain-role agents outside the window are drawn (ended), not counted in the window
    let members = inWin;
    if (isTicket) {
      const pulled = (roleByTicket.get(g) ?? []).filter((a) => !byId.has(a.id));
      if (pulled.length) { members = [...inWin, ...pulled].sort((x, y) => (x.started ?? 0) - (y.started ?? 0)); for (const a of pulled) searchById.set(a.id, a); }
    }
    const inGroup = new Set(members.map((a) => a.id));
    const roots = members.filter((a) => !inGroup.has(a.parent));
    const kids = (id) => members.filter((a) => a.parent === id);
    const t = info.get(g);
    const anyBlocked = inWin.some((a) => a.blocked);
    nodes.push({ id: `ask:${g}`, kind: 'ask', ticket: isTicket ? g : null, blocked: false, colour: null,
      label: t?.ownerWords ?? t?.name ?? (isTicket ? g : firstLine(roots[0]?.prompt ?? '').slice(0, 120)) });
    let head = `ask:${g}`;
    if (isTicket) { nodes.push({ id: `ticket:${g}`, kind: 'ticket', ticket: g, label: t?.name ? `${g} ${t.name}` : g, blocked: anyBlocked, colour: null }); edge(head, `ticket:${g}`); head = `ticket:${g}`; }
    const next = `next:${g}`;
    // Δ 2026-12-04 (Dev Desk prompt loop): agents named by the fable-chain contract are linked by the chain's steps
    // (src/flow-chain.mjs), not by who started them; a chain with none of them is drawn as before.
    const roles = new Map();
    if (isTicket) for (const a of members) { const r = loopRole(a.description) ?? loopRole(a.name); if (r && r.ticket === g) roles.set(a.id, { role: r.role, round: r.round, ...(r.module ? { module: r.module } : {}) }); }
    for (const [id, r] of roles) if (r.role === 'rework') reworkIds.add(id);
    const roleAgents = members.filter((a) => roles.has(a.id)).map((a) => ({ id: a.id, started: a.started, ...roles.get(a.id) }));
    const linked = roles.size ? chainEdges(roleAgents, t?.promptLoop) : [];
    const seq = isTicket && (roles.size > 0 || timeOf(t?.createdAt) >= chainSince); // NaN (no chainSince, no createdAt) is never >=
    // Δ 2026-12-12 (T-0119): the ticket's flow, from when its plan r1 started
    const cf = seq && chainFlow ? ticketFlow({ fieldFlow: t?.chainFlow, agents: roleAgents, createdAt: t?.createdAt, flowAt: chainFlow.flowAt, now }) : null;
    if (cf) nodes.find((n) => n.id === `ticket:${g}`).flow = cf;
    // Δ 2026-12-05 (T-0097): per-module test and run placeholders only for a ticket created on or after config.flow.moduleSince
    const perModule = timeOf(t?.createdAt) >= moduleSince;
    const st = seq ? chainStages(roleAgents, linked, { ticket: g, status: t?.status, skips: t?.chainSkips, steps: t?.promptLoop, config, perModule, flow: cf, createdAt: t?.createdAt }) : { nodes: [], edges: [], accepted: [] };
    const chainLinks = [...linked, ...st.edges];
    for (const id of [...roles.keys(), ...st.nodes.map((n) => n.id), next]) chainIds.add(id);
    const hasIn = new Set(chainLinks.map((e) => e.to)), hasOut = new Set(chainLinks.map((e) => e.from));
    const accepted = new Set(st.accepted);
    // the first card of the chain keeps its edge from the ticket card or its parent, whatever arrives at it
    const firstCard = roleAgents.filter((a) => a.role === 'rewrite').sort((x, y) => (x.started ?? 0) - (y.started ?? 0))[0]?.id // Δ 2026-12-13 (T-0121)
      ?? st.nodes.find((n) => n.loop.role === 'rewrite')?.id
      ?? roleAgents.filter((a) => a.role === 'plan').sort((x, y) => (x.started ?? 0) - (y.started ?? 0))[0]?.id
      ?? st.nodes.find((n) => n.loop.role === 'plan')?.id ?? null;
    // a chain-role agent with no chain edge out goes to the final slot (the first final after it, else the final placeholder)
    const finalPh = st.nodes.filter((n) => n.loop?.role === 'final').at(-1)?.id ?? null;
    const finalSlot = (a) => roleAgents.filter((x) => x.role === 'final' && (x.started ?? 0) > (a.started ?? 0) && x.id !== a.id)
      .sort((x, y) => (x.started ?? 0) - (y.started ?? 0))[0]?.id ?? finalPh ?? `done:${g}`;
    const visit = (a, kind) => {
      // Δ 2026-12-06 (T-0105): the card says a prompt is there (ask: its first line, promptChars: its size); the whole text stays in
      // /api/flow/agents/<id>. No prompt: neither field (absent reads as 0), so a node without one is the payload it was (DDN-T12 pin).
      const ask = String(a.prompt ?? '').split('\n').map((l) => l.trim()).find(Boolean)?.slice(0, ASK_MAX) ?? null;
      const mm = cf && roles.has(a.id) ? modelMismatch({ flow: chainFlow.flowAt(a.started) ?? cf, role: roles.get(a.id).role, round: roles.get(a.id).round, model: a.model, ticket: g }) : null; // Δ 2026-12-12 (T-0119): wrong model flag
      nodes.push({ id: a.id, kind, ticket: isTicket ? g : null, agentId: a.id, label: a.name, doing: a.doing, model: a.model, colour: a.colour,
        ...(a.prompt ? { ask, promptChars: a.prompt.length } : {}),
        blocked: Boolean(a.blocked), state: a.state, ...(a.newest ? { newest: true } : {}), ...(roles.has(a.id) ? { loop: roles.get(a.id) } : {}),
        ...(roles.get(a.id)?.role === 'final' && reviews ? { reviews: [...reviews] } : {}),
        ...(accepted.has(a.id) ? { stage: { state: 'accepted' }, ...(a.state !== 'active' ? { doing: 'accepted as is' } : {}) } : {}),
        ...(mm ? { mismatch: mm } : {}) });
      const c = kids(a.id);
      for (const k of c) { if (!hasIn.has(k.id) || k.id === firstCard) edge(a.id, k.id, roles.has(k.id) ? { loop: 'forward' } : {}); visit(k, 'helper'); }
      if (!c.length && !hasOut.has(a.id) && roles.get(a.id)?.role !== 'rewrite') edge(a.id, seq && roles.has(a.id) ? finalSlot(a) : next); // Δ 2026-12-13 (T-0121 r1): a late rewrite draws no long edge to final
    };
    for (const r of roots) {
      const role = roles.has(r.id);
      // a chain agent reached by a chain edge hangs off that edge, not the ticket card; a helper with no role stays a helper
      if (!(seq && role && hasIn.has(r.id) && r.id !== firstCard)) edge(head, r.id);
      visit(r, seq && !role && r.kind === 'helper' ? 'helper' : 'lead');
    }
    nodes.push(...st.nodes);
    if (st.nodes.some((n) => n.id === firstCard)) edge(head, firstCard);
    if (st.nodes.some((n) => n.id === `done:${g}`)) edge(`done:${g}`, next); // Done is the one way into NEXT
    edges.push(...chainLinks);
    const live = inWin.some((a) => a.state === 'active');
    chains.push({ id: g, started: Math.min(...inWin.map((a) => a.started ?? Infinity)), state: anyBlocked ? 'failed' : live ? 'running' : 'done' });
    nodes.push({ id: next, kind: 'next', ticket: isTicket ? g : null, blocked: anyBlocked, colour: null,
      label: anyBlocked ? 'blocked: needs a look' : live ? 'running' : 'ended: owner review',
      ...(seq ? { stage: { role: 'handoff', state: HANDED_OFF.has(t?.status) ? 'done' : 'pending' } } : {}) });
    const chainRepo = repoOf && ((isTicket && repoOf({ ticket: g })) || (members[0] ? repoOf(roots[0] ?? members[0]) : null) || null);
    if (repoOf) for (const n of nodes.slice(first)) n.repo = n.agentId && searchById.has(n.agentId) ? repoOf(searchById.get(n.agentId)) : chainRepo;
  }
  const reworkEdge = (e) => (reworkIds.has(e.from) && chainIds.has(e.to)) || (reworkIds.has(e.to) && chainIds.has(e.from));
  for (const e of edges) if (reworkEdge(e)) e.loop = 'rework'; // the fallback edges too
  return { nodes, edges, chains: newest ? [] : chains, agents: newest ? [] : all, newest, matches: searchNodes(nodes, searchById, q) }; // a newest chain shown is not counted in the window
}
