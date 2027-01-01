// Shared helper of the T-0425 connector tests (writer T1): a REAL desk (node src/server.mjs) on a scratch folder, with made-up people,
// a passcode for each, its own HOME, DESK_HOME, DESK_CONFIG, DESK_KEY_DIR and ports, and fake `gh` and `ssh` programs first on its PATH.
// Nothing here reads or writes the real home, the live desk, a real token or the network. The repo is public: made-up names only.
// A marker secret is zzmark- and 32 random letters: no shape of a real service.
import { request } from 'node:http';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, '..', '..');
export const PASS = (who) => `made up words of ${who}`;
export const LATER = 'set later';
export const PEOPLE = { users: ['owner1', 'owner2', 'viewer1', 'agent1'], owners: ['owner1', 'owner2'], agents: ['agent1'] };
export const JSON_TYPE = { 'content-type': 'application/json' };

// ---- markers and where they may hide ----
export const marker = () => `zzmark-${[...randomBytes(32)].map((b) => String.fromCharCode(97 + (b % 26))).join('')}`;
// A marker of an exact byte length (for the "no length" tests): the prefix, then letters.
export const markerOf = (n) => { const m = marker(); return n <= m.length ? m.slice(0, n) : m + 'q'.repeat(n - m.length); };
// Every spelling a lazy build could leave: plain, base64 at each of the 3 alignments, base64url, hex lower and upper, reversed.
export function spellings(m) {
  const out = new Set([m, [...m].reverse().join('')]);
  for (const pad of ['', 'x', 'xx']) { // a marker that sits behind 0, 1 or 2 bytes of other text encodes differently: the middle is the same for any text before
    const b = Buffer.from(pad + m); out.add(b.toString('base64').slice(4, -4)); out.add(b.toString('base64url').slice(4, -4));
  }
  out.add(Buffer.from(m).toString('base64')); out.add(Buffer.from(m).toString('base64url'));
  out.add(Buffer.from(m).toString('hex')); out.add(Buffer.from(m).toString('hex').toUpperCase());
  return [...out].filter((s) => s.length >= 8);
}
export const holds = (data, m) => { const text = Buffer.isBuffer(data) ? data.toString('latin1') : String(data); return spellings(m).some((s) => text.includes(s) || text.includes(Buffer.from(s).toString('latin1'))); };
export const leaksIn = (data, m) => spellings(m).filter((s) => (Buffer.isBuffer(data) ? data.toString('latin1') : String(data)).includes(s));

// ---- files ----
// Every file under the folders: { relative path: bytes }. A link is recorded by its target. Used for "the bytes are equal" and for marker walks.
export function tree(...dirs) {
  const out = {};
  const walk = (root, dir) => {
    let names = []; try { names = readdirSync(dir); } catch { return; }
    for (const n of names.sort()) {
      const p = join(dir, n); let st; try { st = lstatSync(p); } catch { continue; }
      if (st.isDirectory()) walk(root, p); else out[`${root}:${relative(root, p)}`] = st.isSymbolicLink() ? Buffer.from('link') : readFileSync(p);
    }
  };
  for (const d of dirs) walk(d, d);
  return out;
}
export const sameTree = (a, b) => JSON.stringify(Object.entries(a).map(([k, v]) => [k, v.toString('base64')])) === JSON.stringify(Object.entries(b).map(([k, v]) => [k, v.toString('base64')]));
// The tables of every sqlite file under a folder, as text (for the marker walk). Needs no desk to run.
export async function sqliteText(...dirs) {
  const { DatabaseSync } = await import('node:sqlite'); let all = '';
  for (const [k] of Object.entries(tree(...dirs))) {
    if (!/\.sqlite$/.test(k)) continue;
    const file = join(k.split(':')[0], k.split(':').slice(1).join(':')); let db;
    try { db = new DatabaseSync(file, { readOnly: true }); } catch { continue; }
    try { for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()) all += `${name}\n${JSON.stringify(db.prepare(`SELECT * FROM "${name}"`).all())}\n`; } catch { /* a table that cannot be read */ } finally { db.close(); }
  }
  return all;
}
export const auditRows = async (dir) => {
  const { DatabaseSync } = await import('node:sqlite'); const file = join(dir, 'desk.sqlite'); if (!existsSync(file)) return null;
  const db = new DatabaseSync(file, { readOnly: true });
  try { if (!db.prepare("SELECT name FROM sqlite_master WHERE name='connector_audit'").get()) return null; return db.prepare('SELECT * FROM connector_audit ORDER BY rowid').all().map((r) => ({ ...r })); } finally { db.close(); }
};

// ---- ports ----
// Different ones for sure: all are held open at the same time. One after the other can give the same number twice.
export async function freePorts(n) {
  const held = await Promise.all(Array.from({ length: n }, () => new Promise((ok, no) => { const s = createServer(); s.on('error', no); s.listen(0, '127.0.0.1', () => ok(s)); })));
  const ports = held.map((s) => s.address().port); await Promise.all(held.map((s) => new Promise((ok) => { s.close(ok); }))); return ports;
}
export const freePort = () => new Promise((ok, no) => { const s = createServer(); s.on('error', no); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

// ---- the fake programs ----
// gh and ssh, first on the PATH of the desk. Each call is recorded (arguments, environment, folder) in <fake>/calls.jsonl.
// The mode of a tool is the text of <fake>/<tool>.mode, read at each call, so a test changes it with no restart.
const FAKE = `#!NODE
const fs = require('fs'), path = require('path');
const dir = __dirname, tool = path.basename(__filename), args = process.argv.slice(2);
let mode = 'ok'; try { mode = fs.readFileSync(path.join(dir, tool + '.mode'), 'utf8').trim(); } catch {}
let login = 'someone'; try { login = fs.readFileSync(path.join(dir, 'gh.login'), 'utf8').trim(); } catch {}
fs.appendFileSync(path.join(dir, 'calls.jsonl'), JSON.stringify({ tool, args, env: process.env, cwd: process.cwd() }) + '\\n');
const tok = process.env.GH_TOKEN || '';
const out = (s) => process.stdout.write(s + '\\n'), err = (s, c) => { process.stderr.write(s + '\\n'); process.exit(c); };
if (mode === 'hang') { setTimeout(() => {}, 1e9); }
else if (tool === 'gh') {
  if (mode === 'echo-out') { out('token is ' + tok); }
  else if (mode === 'echo-b64') { out(Buffer.from(tok).toString('base64')); }
  else if (mode === 'echo-hex') { out(Buffer.from(tok).toString('hex')); }
  else if (mode === 'echo-err') { err('bad credentials ' + tok, 1); }
  else if (mode === 'print-env') { out(JSON.stringify(process.env)); }
  else if (mode === 'signedout') { if (tok || process.env.GH_CONFIG_DIR) out(login); else err('You are not logged into any GitHub hosts', 1); }
  else if (args[0] === 'api' && args.includes('user')) { out(login); }
  else out('[]');
} else if (tool === 'ssh') {
  if (mode === 'denied') err('Permission denied (publickey).', 255);
  else if (mode === 'hostkey') err('Host key verification failed.', 255);
  else if (args.includes('cat')) out('0123456789abcdef0123456789abcdef01234567');
}
`;
export function fakeTools(dir) {
  mkdirSync(dir, { recursive: true });
  for (const tool of ['gh', 'ssh']) { writeFileSync(join(dir, tool), FAKE.replace('#!NODE', `#!${process.execPath}`)); chmodSync(join(dir, tool), 0o755); }
  const mode = (tool, m) => writeFileSync(join(dir, `${tool}.mode`), m);
  const calls = () => (existsSync(join(dir, 'calls.jsonl')) ? readFileSync(join(dir, 'calls.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  return { dir, mode, calls, login: (v) => writeFileSync(join(dir, 'gh.login'), v) };
}

// ---- one call ----
export const call = (port, method, path, { headers = {}, body = null, host = `127.0.0.1:${port}` } = {}) => new Promise((ok, no) => {
  const data = body === null || method === 'GET' || method === 'HEAD' ? null : (typeof body === 'string' ? body : JSON.stringify(body));
  const q = request({ agent: false, host: '127.0.0.1', port, method, path, headers: { host, ...(data !== null ? { 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (r) => {
    const parts = []; r.on('data', (d) => parts.push(d));
    r.on('end', () => { const buf = Buffer.concat(parts), text = buf.toString('utf8'); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ } ok({ status: r.statusCode, headers: r.headers, buf, text, json }); });
  });
  q.on('error', (e) => no(new Error(`${method} ${path}: ${e.message}`))); q.end(data ?? undefined);
});

// ---- a desk ----
// opts: signIn (true = sign-in on), people (who gets a passcode, default the owners and the view user), config (more keys), env (more variables),
//   fakes (true = fake gh and ssh first on PATH), configFileText (a hand-made connectors.json written before the start), keep (do not remove on stop).
export async function startConnectorDesk({ signIn = false, people = ['owner1', 'owner2', 'viewer1'], config: more = {}, env = {}, fakes = true, connectorsFile = null, withPublic = true, startIt = true } = {}) {
  const dir = realTmp(); const board = join(dir, 'board'), home = join(dir, 'home'), keyDir = join(dir, 'keys'), fakeDir = join(dir, 'fake');
  mkdirSync(board, { mode: 0o700 }); mkdirSync(home, { mode: 0o700 });
  const [L, P] = await freePorts(2); const configFile = join(dir, 'config.json');
  // 2027-01-01 (T-0425): a tmux folder of its own: no desk of a test sees, or types into, a window of this machine.
  const tmuxDir = join(dir, 'tmux'); mkdirSync(tmuxDir, { mode: 0o700 });
  const fake = fakes ? fakeTools(fakeDir) : null;
  const cfg = { ...PEOPLE, emails: {}, maxBuilding: 8, similarAt: 0.5, models: {}, ...(signIn ? { signIn: { enabled: true } } : {}), ...(withPublic ? { public: { port: P, host: '127.0.0.1' } } : {}), ...more };
  writeFileSync(configFile, JSON.stringify(cfg));
  if (connectorsFile !== null) writeFileSync(join(board, 'connectors.json'), typeof connectorsFile === 'string' ? connectorsFile : JSON.stringify(connectorsFile), { mode: 0o600 });
  const envAll = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DESK_') && !['TMUX', 'TMUX_PANE'].includes(k))), TMUX_TMPDIR: tmuxDir, HOME: home, DESK_CONFIG: configFile, DESK_HOME: board,
    DESK_PORT: String(L), DESK_KEY_DIR: keyDir, ...(fake ? { PATH: `${fakeDir}:${process.env.PATH}` } : {}), ...env };
  const sh = (file, args = [], input = '') => new Promise((ok) => { const c = spawn(process.execPath, ['--no-warnings', join(ROOT, file), ...args], { env: envAll }); let out = ''; c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d)); c.on('exit', (status) => ok({ status, out })); c.stdin.end(input); });
  for (const name of people) { const r = await sh('src/passcode.mjs', [name], `${PASS(name)}\n${PASS(name)}\n`); if (r.status !== 0) throw new Error(`passcode ${name}: ${r.out}`); }
  const d = { L, P, dir, board, home, keyDir, fake, env: envAll, config: cfg, configFile, child: null, log: '' };
  d.out = () => d.log;
  d.start = async () => {
    d.log = ''; const child = spawn(process.execPath, ['--no-warnings', join(ROOT, 'src', 'server.mjs')], { env: envAll }); d.child = child;
    child.stdout.on('data', (c) => (d.log += c)); child.stderr.on('data', (c) => (d.log += c));
    const up = await new Promise((ok) => { const timer = setTimeout(() => ok(false), 20000); const look = () => { if (/Dev-orch on http/.test(d.log) && (!withPublic || /public listener/.test(d.log))) { clearTimeout(timer); ok(true); } };
      child.stdout.on('data', look); child.on('exit', () => { clearTimeout(timer); ok(false); }); });
    if (!up) { await d.halt(); throw new Error(`the desk did not start: ${d.log}`); }
    return d;
  };
  d.halt = async () => { const c = d.child; d.child = null; if (c) { c.kill(); await new Promise((ok) => { if (c.exitCode !== null || c.signalCode) ok(); else { c.on('exit', ok); setTimeout(ok, 3000); } }); } };
  d.stop = async () => { await d.halt(); rmSync(dir, { recursive: true, force: true }); };
  d.restart = async () => { await d.halt(); return d.start(); };
  d.run = sh; d.passcode = (name, words = PASS(name)) => sh('src/passcode.mjs', [name], `${words}\n${words}\n`);
  // A call as a person from the desk's own page. who: the name on the local door (sign-in off), or a cookie/bearer through `headers`.
  d.ownHeaders = (port = L, who = 'owner1') => ({ ...JSON_TYPE, host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, 'sec-fetch-site': 'same-origin', ...(who ? { 'x-desk-user': who } : {}) });
  d.get = (path, { who = 'owner1', headers = {}, host } = {}) => call(L, 'GET', path, { host, headers: { ...(who ? { 'x-desk-user': who } : {}), ...headers } });
  d.post = (path, body, { who = 'owner1', headers = {}, port = L, host, own = true } = {}) => call(port, 'POST', path, { host, body, headers: { ...(own ? d.ownHeaders(port, who) : JSON_TYPE), ...headers } });
  // the routes, with the owner's own passcode unless another is given
  d.add = (connector, { who = 'owner1', passcode = PASS(who), ...o } = {}) => d.post('/api/connectors', { connector, passcode }, { who, ...o });
  d.change = (id, connector, o = {}) => d.add({ id, ...connector }, o);
  d.remove = (id, { who = 'owner1', passcode = PASS(who), ...o } = {}) => d.post('/api/connectors/remove', { id, passcode }, { who, ...o });
  d.secret = (id, field, value, { who = 'owner1', passcode = PASS(who), ...o } = {}) => d.post('/api/connectors/secret', { id, field, value, passcode }, { who, ...o });
  d.unsecret = (id, field, { who = 'owner1', passcode = PASS(who), ...o } = {}) => d.post('/api/connectors/secret', { id, field, remove: true, passcode }, { who, ...o });
  d.test = (id, o = {}) => d.post('/api/connectors/test', { id }, o);
  d.import = (file, { dryRun = false, who = 'owner1', passcode = PASS(who), ...o } = {}) => d.post('/api/connectors/import', { file, dryRun, passcode }, { who, ...o });
  d.list = (o = {}) => d.get('/api/connectors', o);
  d.files = () => tree(board, keyDir);
  d.kept = () => Object.fromEntries(Object.entries(tree(board, keyDir)).filter(([k]) => !/:(?:desk\.sqlite.*|chain-flow-log\.jsonl|activity-last\.json|connector-tries\.log)$/.test(k))); // what the desk itself writes in its first rounds is no change of a connector
  d.connectorFile = () => { try { return readFileSync(join(board, 'connectors.json'), 'utf8'); } catch { return null; } };
  // The sign-in cookie of a person (sign-in on, local door).
  d.cookie = async (name) => { const r = await call(L, 'POST', '/login', { headers: d.ownHeaders(L, null), body: { user: name, passcode: PASS(name) } }); const c = [].concat(r.headers['set-cookie'] ?? []).map((x) => x.split(';')[0]).join('; '); if (r.status !== 200 || !c) throw new Error(`${name} could not sign in: ${r.status} ${r.text}`); return c; };
  if (startIt) { try { await d.start(); } catch (e) { rmSync(dir, { recursive: true, force: true }); throw e; } }
  return d;
}
// A folder under TMPDIR (own-tmp.mjs points it into the run's own folder).
function realTmp() { return mkdtempSync(join(tmpdir(), 'desk-con-')); }
export const scratch = realTmp;

// The seven routes of plan 2c, each as a request that is valid for an owner with the passcode (for the refusal tests).
export function sevenCalls(id = 'c_000000000000') {
  return [['GET', '/api/connectors', null], ['GET', '/api/connectors/prompt', null],
    ['POST', '/api/connectors', { connector: { kind: 'repo', name: 'my-app', path: '/tmp/zz-none' } }], ['POST', '/api/connectors/test', { id }],
    ['POST', '/api/connectors/remove', { id }], ['POST', '/api/connectors/secret', { id, field: 'token', value: 'x'.repeat(8) }],
    ['POST', '/api/connectors/import', { file: { version: 1, connectors: [] }, dryRun: true }]];
}
// A scratch git folder with one commit and the branch names given (for the Repo kind). Made with the real git in a folder of the test.
export function gitFolder(dir, { branches = ['feature/one'] } = {}) {
  mkdirSync(dir, { recursive: true });
  const git = (...a) => new Promise((ok, no) => { const c = spawn('git', a, { cwd: dir, env: { PATH: process.env.PATH, HOME: dir, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_AUTHOR_NAME: 'someone', GIT_AUTHOR_EMAIL: 'someone@example.test', GIT_COMMITTER_NAME: 'someone', GIT_COMMITTER_EMAIL: 'someone@example.test' } }); let s = ''; c.stderr.on('data', (d) => (s += d)); c.on('exit', (x) => (x === 0 ? ok() : no(new Error(`git ${a.join(' ')}: ${s}`)))); });
  return (async () => { await git('init', '-q'); await git('symbolic-ref', 'HEAD', 'refs/heads/main'); writeFileSync(join(dir, 'a.txt'), 'a\n'); await git('add', 'a.txt'); await git('commit', '-q', '-m', 'first'); for (const b of branches) { await git('checkout', '-q', '-b', b); await git('commit', '-q', '--allow-empty', '-m', `work on ${b}`); await git('checkout', '-q', 'main'); } return dir; })();
}
