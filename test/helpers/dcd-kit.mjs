// Helpers of DCD-T1 to DCD-T10 (T-0450, a ticket that waits on the owner carries its decision page). No test in here. Everything is made up.
// Owner words (2027-01-02, verbatim): "when the ticket says it's blocked, it should have its artifact page inside the ticket itself so that I can click on the ticket go to the artifact page and make the required decision done that, and also waiting should be on that."
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// Every test starts with the same line as `env -u DESK_CONFIG -u DESK_HOME -u DESK_PIPELINE`: the live desk is never read.
export const clean = () => { for (const k of ['DESK_CONFIG', 'DESK_HOME', 'DESK_PIPELINE']) delete process.env[k]; };
export const cleanEnv = (extra = {}) => { const e = { ...process.env }; for (const k of ['DESK_CONFIG', 'DESK_HOME', 'DESK_PIPELINE']) delete e[k]; return { ...e, ...extra }; };
clean();

export const json = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
export const HOSTS = ['claude.ai'];
// Made-up addresses are built at run time from parts.
export const addr = (id = 'p1', host = 'claude.ai') => ['https:', '', host, 'artifact', id].join('/');
export const href = (id = 'p1', host = 'claude.ai') => new URL(addr(id, host)).href;
export const T0 = '2027-01-01T10:00:00.000Z', BEFORE = '2027-01-01T09:00:00.000Z', AFTER = '2027-01-01T11:00:00.000Z';

// A module of src/ by dynamic import: a missing file or export is one clear red line in the test that needs it.
export async function load(file, ...names) {
  let m;
  try { m = await import(pathToFileURL(join(ROOT, 'src', file)).href); } catch (e) { assert.fail(`module not found: src/${file} (${e.code ?? e.message})`); }
  for (const n of names) assert.ok(m[n] !== undefined, `export not found: ${n} of src/${file}`);
  return m;
}
export const rule = () => load('decide-rule.mjs', 'okUrl', 'decideError', 'waitsOnOwner', 'decisionsFor');
export const reader = () => load('decisions.mjs', 'pagesReader');

// ---- the rule ----
export const ENTRY_KEYS = ['waits', 'state', 'url', 'count', 'question'];
export function wellFormed(e, what = 'entry') {
  assert.ok(e && typeof e === 'object' && !Array.isArray(e), `${what}: an object`);
  for (const k of Object.keys(e)) assert.ok(ENTRY_KEYS.includes(k), `${what}: no other key, found ${k}`);
  assert.ok(['page', 'status', 'blocker'].includes(e.waits), `${what}: waits ${e.waits}`); assert.ok(['link', 'missing', 'answered', 'desk'].includes(e.state), `${what}: state ${e.state}`);
  assert.equal('url' in e, e.state === 'link', `${what}: url only with state link`);
  if ('count' in e) assert.ok(Number.isInteger(e.count) && e.count >= 1, `${what}: count is a whole number of 1 or more`);
  if ('question' in e) assert.ok(typeof e.question === 'string' && e.question.length <= 160 && !/[\u0000-\u001f\u007f]/.test(e.question), `${what}: question is one line, at most 160`);
  return e;
}
export const tk = (over = {}, fields = {}) => ({ key: 'T-0001', status: 'waiting_owner', category: 'Rooms', fields, ...over });
export const row = (over = {}) => ({ url: addr('r1'), title: 'Made-up page', archived: false, archivedAt: null, notice: false, open: null, tickets: [{ key: 'T-0001' }], answered: [], ...over });
export const keyRows = (...k) => k.map((key) => ({ key }));
export const many = (n) => Array.from({ length: n }, (_, i) => ({ key: `T-${String(i + 1).padStart(4, '0')}` }));
export const wait = async (ticket, rows = [], extra = {}) => (await rule()).waitsOnOwner(ticket, rows, { hosts: HOSTS, ...extra });
export const entryOf = async (ticket, rows = [], extra = {}) => { const e = await wait(ticket, rows, extra); return e === null ? null : wellFormed(json(e)); };

// ---- a made-up fs for the reader: counts every call ----
export function fakeFs() {
  const st = { content: '', mtimeMs: 1000, size: null, missing: true, statError: null, stats: 0, reads: 0 };
  const gone = () => Object.assign(new Error(`ENOENT: no such file or directory, stat '${FILE}'`), { code: 'ENOENT' });
  const fs = {
    statSync() { st.stats++; if (st.statError) throw st.statError; if (st.missing) throw gone(); return { mtimeMs: st.mtimeMs, size: st.size ?? Buffer.byteLength(st.content), isFile: () => true }; },
    readFileSync() { st.reads++; if (st.missing) throw gone(); return st.content; },
  };
  // put(text): the size follows the text; mtimeMs stays unless given (a test changes the SIZE, it never waits for a time stamp)
  const put = (content, { mtimeMs, size = null } = {}) => { st.missing = false; st.content = content; st.size = size; if (mtimeMs !== undefined) st.mtimeMs = mtimeMs; };
  return { fs, st, put };
}
export const FILE = '/made-up/zzpathmark/pages-register.json';
export function lineLog() { const lines = []; return { lines, log: (...a) => { lines.push(a.map((x) => (x instanceof Error ? `${x.message}` : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); } }; }
// The private keys of a register row: none of them may come out.
export const PRIVATE = { slug: 'zzslugmark', owner_session: 'zzownersessionmark', session: 'zzsessionmark', note: 'zznotemark', answers: 'zzanswersmark', done_doc: 'zzdonedocmark', copy_of: 'zzcopyofmark', copied_to: 'zzcopiedtomark', made: 'zzmademark', round: 'zzroundmark', blocks: 'zzblocksmark' };
export const ROW_KEYS = ['url', 'title', 'archived', 'archivedAt', 'notice', 'open', 'tickets', 'answered'];
export const rawRow = (over = {}) => ({ ...PRIVATE, url: addr('pg1'), title: 'Made-up page', archived: false, kind: 'question', open: 5, tickets: ['T-0001', 'T-0007'], ...over });

// ---- a desk over the wire, with a register file of our own (made-up rows only) ----
// signIn false: 'local owner', 'local agent', 'public guest'. signIn true: 'admin, local door', 'agent with its token', 'view user, local door'.
export async function registerDesk(t, { rows, signIn = false, hosts = HOSTS, withFile = true, over = {} } = {}) {
  clean();
  const dir = mkdtempSync(join(tmpdir(), 'dcd-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'pages-register.json'); if (rows !== undefined) writeFileSync(file, JSON.stringify(rows));
  const { guestDesk } = await import('../fixtures/guest-desk.mjs');
  const d = await guestDesk(t, { signIn, over: { decisions: { ...(withFile ? { pagesFile: file } : {}), hosts }, ...over } });
  let pad = 0;
  // Each write has another SIZE (trailing spaces), so the reader sees it without a new time stamp.
  return Object.assign(d, { regDir: dir, regFile: file, setRows: (r) => writeFileSync(file, JSON.stringify(r) + ' '.repeat(++pad)) });
}
export const ownerName = (d) => (d.owners.includes('local owner') ? 'local owner' : 'admin, local door');
export const agentName = (d) => (d.others.includes('local agent') ? 'local agent' : 'agent with its token');
export const asker = (d, who) => async (path = '/api/board', headers = {}) => d.callers[who]('GET', path, { headers });

// ---- the command ----
export const CLI = join(ROOT, 'src', 'cli.mjs');
export const desk = (args, env = {}) => new Promise((resolve) => {
  const child = spawn(process.execPath, ['--no-warnings', CLI, ...args], { env: cleanEnv(env) });
  let out = '', err = ''; child.stdout.on('data', (c) => (out += c)); child.stderr.on('data', (c) => (err += c));
  child.on('exit', (status) => resolve({ status, out, err }));
});
// A desk that only writes down what it is sent. -> { url, seen: [{ method, path, body }] }
export async function tapDesk(t, answer = {}) {
  const seen = [];
  const server = createServer((req, res) => { const parts = []; req.on('data', (c) => parts.push(c)); req.on('end', () => { const text = Buffer.concat(parts).toString('utf8'); let body = null; try { body = text ? JSON.parse(text) : null; } catch { body = text; } seen.push({ method: req.method, path: req.url, body }); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(answer)); }); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  return { url: `http://127.0.0.1:${server.address().port}`, seen };
}
