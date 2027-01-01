// Fixture for T-0437 (FGT-T1 to T14): one scratch desk with the reset link, its listeners on 127.0.0.1, a clock the test moves and a made-up
// spawn that the test ends. Every name is made up; nothing of the live desk is read (no DESK_HOME, no DESK_CONFIG, no real port or address).
// Modules under test are imported at call time, so a missing src/signin-reset.mjs fails the test that needs it, not the whole file.
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PASS, ROOT, signInConfig, wire, sessionOf } from './signin-doors.mjs';

export { PASS, ROOT, wire, sessionOf };
export const T0 = Date.UTC(2027, 0, 1, 12, 0, 0);
export const MIN = 60_000;
export const SITE = 'https://desk.example';
export const COMMAND = '/opt/made-up/send-reset';
export const NEW_PASS = 'a brand new made up passcode';
export const ASKED_OK = { ok: true, message: 'If the name is known, a reset link was sent.' };
export const BAD_LINK = { error: 'bad_link', message: 'This link is not good any more. Ask for a new one.' };
export const sha = (s) => createHash('sha256').update(s).digest('hex');
export const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;
export const wrongToken = (i = 0) => `w${String(i).padStart(2, '0')}`.padEnd(43, 'Z');
export const flush = async (n = 3) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
// What must be the same between two answers: all but the date.
export const look = (r) => { const { date, ...headers } = r.headers; return JSON.stringify({ status: r.status, headers, text: r.text }); };

// A made-up spawn. Each call is one job: file, argv, options, the stdin text, and the ways for the test to end it.
export function madeUpSpawn() {
  const jobs = [], waiters = [];
  const spawn = (file, argv, options) => {
    const child = new EventEmitter(), stdin = new EventEmitter(); child.stdin = stdin; child.pid = 40000 + jobs.length;
    let text = '', done; const written = new Promise((r) => { done = r; });
    stdin.write = (c) => { text += String(c); return true; };
    stdin.end = (c) => { if (c !== undefined && c !== null) text += String(c); done(); return stdin; };
    stdin.destroy = () => stdin;
    child.kill = (sig) => { job.killedWith = sig ?? 'SIGTERM'; return true; };
    const end = (...a) => { job.ended = true; child.emit('exit', ...a); child.emit('close', ...a); };
    const job = { file, argv, options, child, written, ended: false, killedWith: null,
      get stdin() { return text; }, get token() { return JSON.parse(text).link.split('#reset=')[1]; },
      exit: (code = 0) => end(code, null), kill9: () => end(null, 'SIGKILL'),
      fail: (code = 'ENOENT') => { job.ended = true; child.emit('error', Object.assign(new Error(`spawn ${file} ${code}`), { code, errno: -2, syscall: `spawn ${file}` })); },
      epipe: () => stdin.emit('error', Object.assign(new Error('write EPIPE'), { code: 'EPIPE' })) };
    jobs.push(job); for (const w of waiters.splice(0)) w(); return child;
  };
  spawn.jobs = jobs;
  spawn.until = async (n) => { while (jobs.length < n) await new Promise((r) => waiters.push(r)); return jobs[n - 1]; };
  return spawn;
}

export const deskConfig = ({ signInOn = false, block = {}, url = SITE, edit = null } = {}) => {
  const c = signInConfig({ users: ['owner1', 'owner2', 'viewer1', 'viewer2', 'agent1', 'agent2'], emails: { 'owner1@example.test': 'owner1', 'viewer1@example.test': 'viewer1' } });
  if (!signInOn) delete c.signIn;
  c.public = { ...(url === null ? {} : { url }), ...(block === null ? {} : { reset: { command: COMMAND, ...block } }) };
  return edit ? edit(c) ?? c : c;
};

// o: signInOn; block (null = no public.reset; an object, or dir => object); url (public.url); spawn (null = the real one); clock; access (true = a made-up
// Access gate: the header cf-access-jwt-assertion "jwt:<name>" is that person); dir (a kept folder: a restart); people (who gets a passcode);
// resetToLocal (hand the reset to the local listener too); edit (config => config).
export async function resetDesk(t, o = {}) {
  const { signInOn = false, block = {}, url = SITE, spawn = madeUpSpawn(), clock = { t: T0 }, access = false, dir = null, resetToLocal = false, people = ['owner1', 'viewer1', 'viewer2', 'agent1'], edit = null } = o;
  const { createDeskServer } = await import('../../src/server.mjs'); const { openStore, withTransitions } = await import('../../src/store.mjs');
  const { openPasscodes } = await import('../../src/auth.mjs'); const { signInParts } = await import('../../src/signin.mjs');
  const { openReset } = await import('../../src/signin-reset.mjs');
  const folder = dir ?? mkdtempSync(join(tmpdir(), 'fgt-')); if (!dir) t.after(() => rmSync(folder, { recursive: true, force: true }));
  const files = { db: join(folder, 'desk.sqlite'), passcodes: join(folder, 'passcodes.json'), links: join(folder, 'reset-links.json'), tokens: join(folder, 'agent-tokens.json'), sessions: join(folder, 'sessions.json') };
  const example = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8'));
  const config = withTransitions(deskConfig({ signInOn, block: typeof block === 'function' ? block(folder) : block, url, edit }), example.transitions ?? []);
  const store = openStore(files.db, config); const lines = [];
  const real = openPasscodes(files.passcodes); if (!dir) for (const who of people) real.set(who, PASS(who));
  const box = { fail: null };
  const passcodes = { check: (u, p) => real.check(u, p), has: (u) => real.has(u), stamp: (u) => real.stamp(u), set: (u, p) => { if (box.fail) throw box.fail; return real.set(u, p); } };
  const say = (...a) => lines.push(a.map(String).join(' '));
  const parts = signInOn ? signInParts(config, { dataDir: folder, passcodes, env: {}, log: say, alive: () => store.list() }) : null;
  if (signInOn && !parts) throw new Error('signInParts answered null for a config with signIn.enabled true');
  const reset = openReset({ config, dataDir: folder, dbFile: files.db, passcodes, signInOn, now: () => clock.t, ...(spawn ? { spawn } : {}), log: say });
  const gate = access ? { verify: async (h) => { const m = /^jwt:(\S+)$/.exec(String(h ?? '')); return m ? { ok: true, user: m[1] } : { ok: false, reason: 'missing' }; } } : null;
  const servers = { local: createDeskServer(store, { passcodes, ...(parts ? { signIn: parts.signIn(false) } : {}), ...(resetToLocal ? { reset } : {}) }),
    public: createDeskServer(store, { passcodes, publicMode: true, reset, ...(gate ? { access: gate } : {}), ...(parts ? { signIn: parts.signIn(true) } : {}) }) };
  const port = {}; for (const d of ['local', 'public']) { await new Promise((r) => servers[d].listen(0, '127.0.0.1', r)); port[d] = servers[d].address().port; }
  let closed = false;
  const close = () => { if (closed) return; closed = true; for (const s of Object.values(servers)) { s.closeAllConnections(); s.close(); } try { store.close?.(); } catch { /* closed */ } };
  t.after(close);

  // What the desk's own page sends with a change: JSON, its own address as Origin and Host, the tunnel's report of the visitor in cf-connecting-ip.
  const call = (door, method, path, { cookie = null, ip = null, jwt = null, own = true, headers = {}, body = {} } = {}) => wire(port[door], method, path,
    { host: `127.0.0.1:${port[door]}`, ...(own ? { origin: `http://127.0.0.1:${port[door]}`, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' } : {}),
      ...(ip ? { 'cf-connecting-ip': ip } : {}), ...(jwt ? { 'cf-access-jwt-assertion': `jwt:${jwt}` } : {}), ...(cookie ? { cookie } : {}), ...headers }, body);
  const login = async (door, user, passcode = PASS(user), o2 = {}) => { const r = await call(door, 'POST', '/login', { ...o2, body: { user, passcode } }); return { ...r, cookie: sessionOf(r) }; };
  const ask = (user, { ip = '198.51.100.7', ...more } = {}) => call('public', 'POST', '/login/forgot', { ip, body: { user }, ...more });
  const use = (token, passcode = NEW_PASS, again = passcode, { ip = '198.51.100.8', ...more } = {}) => call('public', 'POST', '/login/reset', { ip, body: { token, passcode, again }, ...more });
  // One full send: ask, wait for the command, end it (exit 0 unless said), wait for the queue. -> { r, job, token }
  // A use queues a "changed" note; a test that does not care ends it, or the queue holds for ever.
  const endNotes = async () => { await flush(); for (const j of spawn.jobs) if (!j.ended && /"kind":"changed"/.test(j.stdin)) j.exit(0); await flush(); };
  const send = async (user, { exit = 0, ...more } = {}) => { await endNotes(); const n = spawn.jobs.length; const r = await ask(user, more); const job = await spawn.until(n + 1); await job.written; const token = job.token;
    if (exit === 'wait') return { r, job, token }; job.exit(exit); await reset.idle(); return { r, job, token }; };
  // An ask that starts no command: wait for its queue job to end.
  const asked = async (user, more = {}) => { await endNotes(); const r = await ask(user, more); await flush(); await reset.idle(); return r; };
  const tick = (ms) => { clock.t += ms; };
  const table = () => { if (!existsSync(files.db)) return false; const db = new DatabaseSync(files.db, { readOnly: true }); try { return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'reset_audit'").get()); } finally { db.close(); } };
  const rows = () => { if (!table()) return []; const db = new DatabaseSync(files.db, { readOnly: true }); try { return db.prepare('SELECT ms, at, name, net, action, reason FROM reset_audit ORDER BY rowid').all().map((r) => ({ ...r })); } finally { db.close(); } };
  // Rows put there by the test: the table of contract C5, so a flood can be made without a thousand calls.
  const seed = (n, { action = 'asked', reason = null, name = 'unknown', ago = MIN } = {}) => { const db = new DatabaseSync(files.db);
    try { db.exec('CREATE TABLE IF NOT EXISTS reset_audit (ms INTEGER NOT NULL, at TEXT NOT NULL, name TEXT NOT NULL, net TEXT NOT NULL, action TEXT NOT NULL, reason TEXT)');
      const ins = db.prepare('INSERT INTO reset_audit (ms, at, name, net, action, reason) VALUES (?, ?, ?, ?, ?, ?)');
      db.exec('BEGIN'); for (let i = 0; i < n; i++) ins.run(clock.t - ago, new Date(clock.t - ago).toISOString(), name, `203.0.113.${i % 250}`, action, reason); db.exec('COMMIT'); } finally { db.close(); } };
  const links = () => (existsSync(files.links) ? JSON.parse(readFileSync(files.links, 'utf8')) : null);
  const liveLinks = (user) => Object.values(links()?.links ?? {}).filter((l) => !user || l.user === user).length;
  return { dir: folder, files, config, store, passcodes: real, box, reset, spawn, clock, lines, port, call, login, ask, use, send, asked, tick, rows, table, seed, links, liveLinks, close, parts };
}

// Every file under a folder, as bytes. The sqlite files are in it too.
export const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [{ file: join(dir, e.name), bytes: readFileSync(join(dir, e.name)) }]));
export const modeOf = (file) => statSync(file).mode & 0o777;
export const BOTH = [false, true];
export { writeFileSync, existsSync, readFileSync };
