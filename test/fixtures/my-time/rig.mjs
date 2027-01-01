// T-0429 (MYT): a made-up desk side of My time: scratch folders, openMyTime with a moving clock, a caller for route(), transcript makers.
// Invented names only. Never a real transcript, home folder or tmux server.
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openMyTime } from '../../../src/time-api.mjs';
import { HTTP_NEW } from '../../../src/time-contract.mjs';

export const SECRET = 'zebra-secret-17';
export const CONFIG = (myTime = {}) => ({ users: ['owner1', 'owner2', 'viewer1', 'bot1'], owners: ['owner1', 'owner2'], agents: ['bot1'], host: '127.0.0.1', branches: { dayZone: 'UTC' }, myTime: { enabled: true, ...myTime } });
export const kindOfConfig = (c) => (w) => (c.agents.includes(w) ? 'agent' : !c.users.includes(w) ? null : c.owners.includes(w) ? 'admin' : 'view');
const STATUS = { owner_only: 403, not_found: 404, bad_origin: 403, rate_limited: 429, stale_rev: 409, too_big: 413, ...HTTP_NEW };
export { line, uuid } from './lines.mjs';

export async function rig(t, { clock = Date.parse('2026-12-30T09:00:00Z'), myTime = {}, relay = false, warn = false, tickets = [{ key: 'T-0001', repo: 'beta' }], top = null, io = {}, home } = {}) {
  const root = top ?? mkdtempSync(join(tmpdir(), 'myt-')); if (!top) t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const dirs = { data: join(root, 'data'), inbox: join(root, 'inbox'), projects: join(root, 'projects'), sessions: join(root, 'sessions') }; dirs.alpha = join(dirs.projects, '-work-alpha');
  for (const d of [dirs.data, dirs.inbox, dirs.alpha, dirs.sessions]) mkdirSync(d, { recursive: true });
  const files = { relayLog: relay ? join(root, 'relay.log') : null, warnFile: warn ? join(root, 'warn.txt') : null };
  const config = CONFIG({ relayLog: files.relayLog, warnFile: files.warnFile, tickMs: 20000, readBytes: 4194304, expect: [], ...myTime });
  const r = { root, dirs, files, config, clock: { t: clock }, tickets, svc: null };
  const open = () => openMyTime({ config, dataDir: dirs.data, inboxDir: dirs.inbox, projectsDirs: [dirs.projects], sessionsDir: dirs.sessions, tickets: () => r.tickets, kindOf: kindOfConfig(config), now: () => r.clock.t, io, home });
  r.open = () => { r.svc = open(); return r.svc; }; r.open();
  t.after(() => { try { r.svc?.close(); } catch { /* closed */ } });
  r.reopen = () => { r.svc.close(); return r.open(); };
  r.call = async (method, path, { who = 'owner1', body, query = '', local = true, headers = {} } = {}) => {
    try { const a = await r.svc.route({ method, path, query: new URLSearchParams(query), who, local, headers: { 'content-type': 'application/json', host: '127.0.0.1:4780', ...headers }, readBody: async () => body }); return { code: null, ...a }; }
    catch (e) { if (!e?.code) throw e; return { status: e.status ?? STATUS[e.code] ?? 500, code: e.code, body: { error: e.code, message: e.message } }; }
  };
  r.get = (path, o) => r.call('GET', path, o); r.post = (path, body, o = {}) => r.call('POST', path, { ...o, body });
  r.view = async (o = {}) => { const a = await r.get('/api/my-time', o); if (a.status !== 200) throw new Error(`GET /api/my-time gave ${a.status} ${JSON.stringify(a.body)}`); return a.body; };
  r.tick = async () => { await r.svc.tick(); };
  r.ticks = async (n = 1) => { for (let i = 0; i < n; i++) await r.tick(); };
  // the groups and settings of a test, through the route; -> { view, ids: { name: id } }
  r.setup = async (groups, set = {}) => { const v0 = await r.view(); const a = await r.post('/api/my-time/groups', { rev: v0.rev, groups, settings: { zone: 'UTC', ...set } }); if (a.status !== 200) throw new Error(`setup refused: ${a.status} ${JSON.stringify(a.body)}`); r.ids = Object.fromEntries(a.body.groups.map((g) => [g.name, g.id])); return a.body; };
  r.addMin = (name, min) => r.post('/api/my-time/timer', { do: 'add', group: r.ids[name], min });
  // transcripts and sessions
  r.write = (name, lines, dir = dirs.alpha) => writeFileSync(join(dir, `${name}.jsonl`), lines.map((l) => `${l}\n`).join(''));
  r.append = (name, lines, dir = dirs.alpha) => appendFileSync(join(dir, `${name}.jsonl`), lines.map((l) => `${l}\n`).join(''));
  r.session = (id, tmux, cwd = '/work/alpha') => writeFileSync(join(dirs.sessions, `${id}.json`), JSON.stringify({ sessionId: id, ...(tmux ? { tmux } : {}), cwd }));
  r.count = (v) => [...v.groups, v.other].reduce((s, g) => s + g.parts.reduce((k, p) => k + p.n, 0), 0);
  return r;
}

// the words a test may leave nowhere: capture console and process output while fn runs
export async function quiet(fn) {
  const out = []; const keep = {}; for (const k of ['log', 'info', 'warn', 'error', 'debug']) { keep[k] = console[k]; console[k] = (...a) => out.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); }
  try { const v = await fn(); return { out: out.join('\n'), value: v }; } finally { Object.assign(console, keep); }
}
