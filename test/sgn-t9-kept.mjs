// The kept answers of "sign-in off" (T-0269, SGN-T9, check C5): one scratch desk, both listeners, a fixed list of calls by an owner,
// another person, an agent, an unknown name and nobody; and a second, short list against a real start (node src/server.mjs).
// No test in here. Recorded once on the code BEFORE the wiring (test/fixtures/sgn-t9-kept-off.json); SGN-T9 asks the same calls again
// and wants the same answers. What changes by itself is masked: times, session tokens, ports, the scratch folder, etags.
// A page file is kept by its name, not its text: "off" must serve the file as it lies on the disk, whatever the page writers put in it.
import { request, createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { ROUTES } from './sgn-t2-routes.mjs';
import { PASS } from './fixtures/signin-desk.mjs';
import { fakeExec, SCREENS } from './fixtures/fake-pane.mjs';
import { fakeEngine } from './fixtures/handover-desk.mjs';
import assert from 'node:assert/strict'; import { PINS, PINNED_SITE } from './fixtures/pins.mjs'; import { namedPage } from '../src/signin.mjs'; // T-0425

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, '..');
export const KEPT_FILE = join(HERE, 'fixtures', 'sgn-t9-kept-off.json');
export const PUBLIC_DIR = join(ROOT, 'public');
// The people of the scratch desk. No signIn key: each variant of SGN-T9 adds its own.
const OUR_GRAPH = join(ROOT, 'test', 'fixtures', 'prt-t4-graph.json');
export const offConfig = (over = {}) => ({ users: ['owner1', 'owner2', 'viewer1', 'agent1', 'agent2'], owners: ['owner1', 'owner2'], agents: ['agent1', 'agent2'],
  emails: { 'owner1@example.test': 'owner1' }, maxBuilding: 8, similarAt: 0.5, models: {}, ...PINS, pipelineGraphFile: OUR_GRAPH, // the old words of our own graph (PRT-T4)
  prompt: { enabled: true, publicOn: false, maxChars: 8000, maxReplyChars: 20000, perMinute: 6, deliverMs: 5000, queueMinutes: 60, pollMs: 10000, targets: { manager: 'desk-pane-1' }, inputLine: '^\\s*[\\u2502|]?\\s*>\\s?(.*?)\\s*[\\u2502|]?\\s*$' }, ...over });
export const CALLERS = ['owner', 'person', 'agent', 'unknown', 'nobody'];
const NAME = { owner: 'owner1', person: 'viewer1', agent: 'agent1', unknown: 'zz' };

// ---- one call, and its answer with the changing parts masked ----
export const call = (port, method, path, { headers = {}, body = null } = {}) => new Promise((ok, no) => {
  const data = body === null || method === 'GET' || method === 'HEAD' ? null : (typeof body === 'string' ? body : JSON.stringify(body));
  const q = request({ agent: false, host: '127.0.0.1', port, method, path, headers: { host: `127.0.0.1:${port}`, ...(data !== null ? { 'content-length': Buffer.byteLength(data) } : {}), ...headers } }, (r) => {
    const parts = []; r.on('data', (d) => parts.push(d)); r.on('end', () => ok({ status: r.statusCode, headers: r.headers, buf: Buffer.concat(parts) })); });
  q.on('error', (e) => no(new Error(`${method} ${path}: ${e.message}`))); q.end(data ?? undefined);
});
const KEEP = ['content-type', 'cache-control', 'location', 'set-cookie', 'x-content-type-options', 'vary', 'content-encoding', 'etag', 'content-security-policy', 'www-authenticate'];
const TIME = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z/g;
export function masker({ ports = [], dirs = [], names = {} } = {}) {
  const text = (s) => { let t = s.replace(TIME, '<time>').replace(/\b[0-9a-f]{64}\b/g, '<token>');
    for (const d of dirs) t = t.split(d).join('<dir>'); for (const [n, word] of Object.entries(names)) t = t.split(n).join(word); for (const p of ports) t = t.replace(new RegExp(`\\b${p}\\b`, 'g'), '<port>'); return t; };
  const deep = (v) => (typeof v === 'string' ? text(v) : typeof v === 'number' && v >= 1e12 ? '<ms>' : Array.isArray(v) ? v.map(deep)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [text(k), k === 'collectorMs' && typeof x === 'number' ? '<ms>' : deep(x)])) : v); // collectorMs: how long the last round took
  return { text, deep };
}
const pageFiles = () => Object.fromEntries(readdirSync(PUBLIC_DIR).filter((f) => /\.\w+$/.test(f)).map((f) => [f, ['login.html', 'index.html'].includes(f) ? Buffer.from(namedPage(readFileSync(join(PUBLIC_DIR, f), 'utf8'), offConfig())) : readFileSync(join(PUBLIC_DIR, f))]));
export function shape(r, mask, files = pageFiles()) {
  const headers = {}; for (const h of KEEP) if (r.headers[h] !== undefined) headers[h] = h === 'etag' ? '<etag>' : mask.deep(r.headers[h]);
  let body; const type = String(r.headers['content-type'] ?? '');
  const file = r.buf.length ? Object.keys(files).find((f) => files[f].equals(r.buf)) : null;
  if (file) body = `<file ${file}>`;
  else if (!r.buf.length) body = '';
  else if (type.startsWith('application/json')) { try { body = mask.deep(JSON.parse(r.buf.toString('utf8'))); } catch { body = `<not JSON> ${mask.text(r.buf.toString('utf8')).slice(0, 300)}`; } }
  else body = r.buf.length > 600 ? `<${r.buf.length} bytes sha256 ${createHash('sha256').update(r.buf).digest('hex').slice(0, 16)}>` : mask.text(r.buf.toString('utf8'));
  if (body?.config?.site) { const { site, title, ...rest } = body.config; if (site.machine) assert.deepEqual(site, PINNED_SITE); assert.equal(title, PINS.title); body = { ...body, config: rest }; } // T-0425: the one new key, and the title that the pin says
  return { status: r.status, headers, body };
}

// ---- the list of calls ----
// Every route of the desk (ROUTES of SGN-T2) with a request that is safe: a change is sent with an empty body from the desk's own page,
// so the route answers with its own first refusal or its smallest act. Then the odd ones.
const EXTRA = [['HEAD', '/'], ['GET', '/board.css'], ['GET', '/panes.js'], ['GET', '/no-such-file.js'], ['GET', '/../config.json'], ['GET', '/api/zz'], ['GET', '/api/board?user=owner1'],
  ['GET', '/api/ci/runs?user=owner1'], ['PUT', '/api/tickets'], ['DELETE', '/api/tickets/T-1'], ['POST', '/api/zz'], ['POST', '//api/tickets'], ['GET', '/api/tickets/T-999'], ['OPTIONS', '/api/board']];
// Delta 2026-12-29 (T-0326): the page addresses (/board, /board/T-1) did not exist when the answers were kept; they are
// proved by NAV-T2 (each door, also with the sign-in off) and SGN-T2 (who may ask), so they are left out here. All that was kept is asked as before.
// Delta 2027-01-01 (T-0437, owner "Forgot the password , please add forgot password option on the page"): /login/forgot and /login/reset did not exist when the
// answers were kept; with no public.reset they answer as an unknown address, which FGT-T1 holds byte for byte. No kept answer is recorded again.
// Delta 2027-01-02 (T-0446, owner "Prefer to have an internal app"): the five addresses of the app are new; APP-T3 holds them on each door. No kept answer is recorded again.
const SINCE = ['/board', '/board/T-1', '/login/forgot', '/login/reset', '/app.webmanifest', '/app-180.png', '/app-192.png', '/app-512.png', '/app-maskable-512.png', '/api/flow/later' /* T-0447: a route of after the record; OWM-T6 holds its answers */];
export const callList = () => [...ROUTES.filter((r) => !SINCE.includes(r.path) && !(r.method === 'POST' && (r.path === '/login' || r.path === '/logout'))).map((r) => [r.method, r.path]), ...EXTRA];

// What the caller sends on each door, while the sign-in is off: local = the x-desk-user header; public = the session cookie of a person
// (an agent and an unknown name cannot sign in there: they send the header, which that door does not read).
function headersOf(door, port, who, cookies, method) {
  const own = method === 'GET' || method === 'HEAD' ? {} : { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` };
  if (who === 'nobody') return own;
  if (door === 'public' && cookies[who]) return { ...own, cookie: cookies[who] };
  return { ...own, 'x-desk-user': NAME[who] };
}

// ---- part 1: createDeskServer on both doors ----
// signIn: undefined = the key is not in the config; else its value. env: of signInParts. -> { parts, answers }
export async function recordDesk({ signIn = undefined, env = {}, withParts = true } = {}) {
  const { createDeskServer } = await import('../src/server.mjs'); const { openStore, withTransitions } = await import('../src/store.mjs');
  const { openPasscodes } = await import('../src/auth.mjs'); const { openLayouts } = await import('../src/layout-api.mjs'); const { openPrompts } = await import('../src/prompts.mjs');
  const { signInParts } = await import('../src/signin.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'desk-sgn9-')); const logs = []; const closers = [];
  // An environment of its own, the same on every machine: a made-up HOME, DESK_HOME and DESK_CONFIG (the words of the handover name them), no other
  // DESK_ key. The shell of an agent can hold those of the live desk. Put back after.
  const envWas = Object.fromEntries(['HOME', ...Object.keys(process.env).filter((k) => k.startsWith('DESK_'))].map((k) => [k, process.env[k]]));
  for (const k of Object.keys(envWas)) if (k !== 'HOME') delete process.env[k];
  Object.assign(process.env, { HOME: dir, DESK_HOME: join(dir, 'board'), DESK_CONFIG: join(dir, 'config.json') });
  closers.push(() => { delete process.env.DESK_HOME; delete process.env.DESK_CONFIG; for (const [k, v] of Object.entries(envWas)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  try {
    const example = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8'));
    const config = withTransitions(offConfig(signIn === undefined ? {} : { signIn }), example.transitions ?? []);
    const dbFile = join(dir, 'desk.sqlite'); const store = openStore(dbFile, config); closers.push(() => store.close?.());
    const passcodes = openPasscodes(join(dir, 'passcodes.json')); for (const w of ['owner1', 'viewer1']) passcodes.set(w, PASS(w));
    store.createTicket({ name: 'made up ticket' }, 'owner1');
    const layouts = openLayouts({ file: join(dir, 'layout.sqlite'), config }); closers.push(() => layouts?.close());
    const prompts = openPrompts({ file: dbFile, config, store, exec: fakeExec({ 'desk-pane-1': SCREENS.idle }), passcodes }); closers.push(() => prompts.close?.());
    // The start hands the listeners what signInParts gives: null while off. SGN-T9 holds that it IS null for each "off" setting.
    const parts = withParts ? signInParts(config, { dataDir: dir, passcodes, env, log: (...a) => logs.push(a.join(' ')) }) : null;
    const common = { passcodes, layouts, prompts, pipelineFile: join(dir, 'no-pipeline.json'), reportsFile: join(dir, 'no-reports.json') };
    const servers = { local: createDeskServer(store, { ...common, handover: fakeEngine(), signIn: parts ? parts.signIn(false) : null }),
      public: createDeskServer(store, { ...common, publicMode: true, signIn: parts ? parts.signIn(true) : null }) };
    const port = {}; for (const d of ['local', 'public']) { await new Promise((r) => servers[d].listen(0, '127.0.0.1', r)); port[d] = servers[d].address().port; closers.push(() => { servers[d].closeAllConnections(); servers[d].close(); }); }
    const mask = masker({ ports: Object.values(port), dirs: [dir], names: { [ROOT]: '<root>', [process.execPath]: '<node>' } }); const files = pageFiles(); const answers = {};
    // The deploy graph is fixed text of src/pipeline.mjs with the names of a real site and machine: kept by its hash, so the fixture names none.
    const keep = async (key, p, method, path, o) => { const a = shape(await call(p, method, path, o), mask, files);
      if (path === '/api/pipeline' && a.status === 200) a.body = `<json sha256 ${createHash('sha256').update(JSON.stringify(a.body)).digest('hex').slice(0, 32)}>`;
      answers[key] = a; return a; };

    // The public sign-in: the wrong ones first (a right one clears the count of the address), then the two people.
    const J = { 'content-type': 'application/json' }; const cookies = {};
    await keep('public sign-in agent', port.public, 'POST', '/login', { headers: J, body: { user: 'agent1', passcode: PASS('agent1') } });
    await keep('public sign-in unknown', port.public, 'POST', '/login', { headers: J, body: { user: 'zz', passcode: PASS('zz') } });
    await keep('public sign-in owner wrong', port.public, 'POST', '/login', { headers: J, body: { user: 'owner1', passcode: 'not the made up words' } });
    for (const [who, typed] of [['owner', 'owner1@example.test'], ['person', 'viewer1']]) {
      const r = await call(port.public, 'POST', '/login', { headers: J, body: { user: typed, passcode: PASS(NAME[who]) } });
      answers[`public sign-in ${who}`] = shape(r, mask, files); cookies[who] = String([].concat(r.headers['set-cookie'] ?? [])[0] ?? '').split(';')[0];
    }
    await keep('local sign-in owner', port.local, 'POST', '/login', { headers: { ...J, origin: `http://127.0.0.1:${port.local}` }, body: { user: 'owner1', passcode: PASS('owner1') } });

    for (const door of ['local', 'public']) for (const who of CALLERS) for (const [method, path] of callList())
      await keep(`${door} ${who} ${method} ${path}`, port[door], method, path, { headers: headersOf(door, port[door], who, cookies, method), body: {} });
    // Headers that the sign-in will read: today they change nothing.
    await keep('local owner + bearer GET /api/board', port.local, 'GET', '/api/board', { headers: { 'x-desk-user': 'owner1', authorization: `Bearer dsk_${'a'.repeat(43)}` } });
    await keep('local nobody + bearer GET /api/board', port.local, 'GET', '/api/board', { headers: { authorization: `Bearer dsk_${'a'.repeat(43)}` } });
    await keep('local owner + cookie of public GET /api/board', port.local, 'GET', '/api/board', { headers: { 'x-desk-user': 'owner1', cookie: cookies.owner } });
    await keep('local nobody + cookie of public GET /api/board', port.local, 'GET', '/api/board', { headers: { cookie: cookies.owner } });
    await keep('local owner, other host GET /api/board', port.local, 'GET', '/api/board', { headers: { 'x-desk-user': 'owner1', host: 'elsewhere.example.test' } });
    await keep('local owner, page of another site POST /api/tickets', port.local, 'POST', '/api/tickets', { headers: { 'x-desk-user': 'owner1', ...J, origin: 'http://elsewhere.example.test' }, body: {} });
    await keep('public owner + forged header GET /api/board', port.public, 'GET', '/api/board', { headers: { cookie: cookies.person, 'x-desk-user': 'owner1' } });
    // Sign-out last: it ends the session.
    for (const who of ['nobody', 'person', 'owner']) await keep(`public ${who} POST /logout`, port.public, 'POST', '/logout', { headers: headersOf('public', port.public, who, cookies, 'POST'), body: {} });
    await keep('public owner after sign-out GET /api/board', port.public, 'GET', '/api/board', { headers: { cookie: cookies.owner } });
    for (const who of ['nobody', 'owner']) await keep(`local ${who} POST /logout`, port.local, 'POST', '/logout', { headers: headersOf('local', port.local, who, cookies, 'POST'), body: {} });

    answers['the store after all calls'] = mask.deep(store.list());
    answers['the files of the data folder'] = readdirSync(dir).filter((f) => !/-(wal|shm|journal)$/.test(f)).sort();
    return { parts, logs, answers };
  } finally { for (const c of closers.reverse()) try { c(); } catch { /* closed */ } rmSync(dir, { recursive: true, force: true }); }
}

// ---- part 2: a real start ----
const freePort = () => new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const START_CALLS = (L, P) => [
  ...['owner1', 'viewer1', 'agent1', 'zz', null].map((w) => [`local ${w ?? 'nobody'} GET /api/board`, L, 'GET', '/api/board', w ? { 'x-desk-user': w } : {}, 'keys']),
  ['local owner1 GET /', L, 'GET', '/', { 'x-desk-user': 'owner1' }], ['local nobody GET /', L, 'GET', '/', {}], ['local nobody GET /login', L, 'GET', '/login', {}],
  ['local nobody GET /api/health', L, 'GET', '/api/health', {}], ['local owner1 GET /api/health', L, 'GET', '/api/health', { 'x-desk-user': 'owner1' }],
  ['local nobody GET /api/people', L, 'GET', '/api/people', {}], ['local owner1 GET /api/tickets/T-1', L, 'GET', '/api/tickets/T-1', { 'x-desk-user': 'owner1' }],
  ['local owner1 POST /api/tickets', L, 'POST', '/api/tickets', { 'x-desk-user': 'owner1', 'content-type': 'application/json' }],
  ['local viewer1 POST /api/tickets', L, 'POST', '/api/tickets', { 'x-desk-user': 'viewer1', 'content-type': 'application/json' }],
  ['local nobody POST /api/tickets', L, 'POST', '/api/tickets', { 'content-type': 'application/json' }],
  ['local nobody POST /login', L, 'POST', '/login', { 'content-type': 'application/json' }], ['local owner1 POST /logout', L, 'POST', '/logout', { 'x-desk-user': 'owner1', 'content-type': 'application/json' }],
  ...['/api/layout', '/api/docs', '/api/handover', '/api/chat/sessions', '/api/prompts', '/api/accounts', '/api/auto-move', '/api/chainflow', '/api/usage'].map((p) => [`local owner1 GET ${p}`, L, 'GET', p, { 'x-desk-user': 'owner1' }]),
  ['local agent1 GET /api/layout', L, 'GET', '/api/layout', { 'x-desk-user': 'agent1' }], ['local viewer1 GET /api/auto-move', L, 'GET', '/api/auto-move', { 'x-desk-user': 'viewer1' }],
  ['public nobody GET /', P, 'GET', '/', {}], ['public nobody GET /login', P, 'GET', '/login', {}], ['public nobody GET /api/board', P, 'GET', '/api/board', {}], ['public nobody GET /api/health', P, 'GET', '/api/health', {}],
  ['public forged header GET /api/board', P, 'GET', '/api/board', { 'x-desk-user': 'owner1' }], ['public nobody GET /api/people', P, 'GET', '/api/people', {}],
  ['public nobody POST /api/tickets', P, 'POST', '/api/tickets', { 'content-type': 'application/json' }], ['public nobody POST /logout', P, 'POST', '/logout', { 'content-type': 'application/json' }],
];
// A real start: node src/server.mjs on a scratch home, both listeners on 127.0.0.1. signIn: undefined = no key. env: more environment (DESK_SIGNIN).
// people: who gets a passcode by the real command before the start. -> { L, P, dir, board, env, out(), passcode(name), run(file, args, input), stop() }
// root: another version of the desk, unpacked (the left half of a before and after picture).
// T-0432 NH (final r1 item 11): a free port is free only when it is asked; under a full npm test another desk can take it before this one binds.
// The desk then says "public listener is off" and goes on, and the test talks to the other desk (401, or no answer when that one ends).
// So the start counts only when both listeners say they are on at our ports; else this start ends and another one runs on new ports (4 at most).
// pick: the port picker (tests of this helper).
export async function startDesk({ signIn = undefined, env = {}, people = ['owner1'], config: more = {}, root = ROOT, pick = freePort, tries = 4 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'desk-sgn9s-')); const board = join(dir, 'board'); mkdirSync(board, { mode: 0o700 });
  const config = join(dir, 'config.json');
  let L = 0, P = 0;
  const write = () => writeFileSync(config, JSON.stringify({ ...offConfig(signIn === undefined ? {} : { signIn }), prompt: undefined, public: { port: P, host: '127.0.0.1' }, ...more, ...(more.public ? { public: { port: P, host: '127.0.0.1', ...more.public } } : {}) }));
  // No DESK_ key of the shell goes to the child: only the made-up ones here and those the test names.
  const envAll = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DESK_') && !['TMUX', 'TMUX_PANE'].includes(k))), TMUX_TMPDIR: dir, HOME: dir, DESK_CONFIG: config, DESK_HOME: board, DESK_PORT: '0', ...env };
  const run = (file, args = [], input = '', more = {}) => new Promise((ok) => { const c = spawn(process.execPath, ['--no-warnings', join(root, file), ...args], { env: { ...envAll, ...more } }); let out = ''; c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d)); c.on('exit', (status) => ok({ status, out })); c.stdin.end(input); });
  // A passcode, set by the real command.
  const passcode = async (name, words = PASS(name)) => { const set = await run('src/passcode.mjs', [name], `${words}\n${words}\n`); if (set.status !== 0) throw new Error(`desk-passcode: ${set.out}`); return set; };
  let child = null, out = '';
  const end = async () => { if (child) { const c = child; c.kill(); await new Promise((ok) => { if (c.exitCode !== null || c.signalCode) ok(); else { c.on('exit', ok); setTimeout(ok, 3000); } }); } };
  const stop = async () => { await end(); rmSync(dir, { recursive: true, force: true }); };
  // -> 'up' | 'port' (a port was taken: try again) | 'no' (any other end)
  const once = () => new Promise((ok) => {
    const timer = setTimeout(() => ok('no'), 20000);
    const look = () => {
      if (/public listener is off|cannot start: port/.test(out)) { clearTimeout(timer); ok('port'); return; }
      if (new RegExp(`Dev-orch on http://[^\\s]+:${L}\\b`).test(out) && new RegExp(`public listener on [^\\s]+:${P}\\b`).test(out)) { clearTimeout(timer); ok('up'); }
    };
    child.stdout.on('data', look); child.stderr.on('data', look); child.on('exit', () => { clearTimeout(timer); ok(/cannot start: port/.test(out) ? 'port' : 'no'); });
  });
  try {
    const ports = async () => { L = await pick(); P = await pick(); if (L === P) P = await pick(); write(); envAll.DESK_PORT = String(L); };
    await ports(); for (const name of people) await passcode(name); // the command reads the config
    for (let i = 1; ; i++) {
      if (i > 1) await ports(); out = '';
      child = spawn(process.execPath, ['--no-warnings', join(root, 'src', 'server.mjs')], { env: envAll });
      child.stdout.on('data', (c) => (out += c)); child.stderr.on('data', (c) => (out += c));
      const how = await once();
      if (how === 'up') break;
      if (how === 'port' && i < tries) { await end(); child = null; continue; }
      throw new Error(`the desk did not start (try ${i} of ${tries}, ports ${L} ${P}): ${out}`);
    }
  } catch (e) { await stop(); throw e; }
  return { L, P, dir, board, env: envAll, out: () => out, passcode, run, stop };
}
// -> { answers, lines, files }
export async function recordStart({ signIn = undefined, env = {} } = {}) {
  const desk = await startDesk({ signIn, env }); const { L, P, dir, board } = desk;
  try {
    const mask = masker({ ports: [L, P], dirs: [dir], names: { [ROOT]: '<root>', [process.execPath]: '<node>' } }); const files = pageFiles(); const answers = {};
    const one = async (key, port, method, path, headers, how) => { const a = shape(await call(port, method, path, { headers, body: {} }), mask, files);
      // The board answer of a real start holds what the collector and the reader have found so far: only its keys and the still parts are kept.
      if (how === 'keys' && a.status === 200 && a.body && typeof a.body === 'object') a.body = { keys: Object.keys(a.body).sort(), me: a.body.me, prompt: a.body.prompt, chat: a.body.chat, tickets: a.body.tickets?.length };
      answers[key] = a; };
    await one('local owner1 POST /api/tickets (first ticket)', L, 'POST', '/api/tickets', { 'x-desk-user': 'owner1', 'content-type': 'application/json' }, null);
    for (const [key, port, method, path, headers, how] of START_CALLS(L, P)) await one(key, port, method, path, headers, how);
    const J = { 'content-type': 'application/json' };
    answers['public sign-in wrong'] = shape(await call(P, 'POST', '/login', { headers: J, body: { user: 'owner1', passcode: 'not the made up words' } }), mask, files);
    const r = await call(P, 'POST', '/login', { headers: J, body: { user: 'owner1', passcode: PASS('owner1') } }); answers['public sign-in owner1'] = shape(r, mask, files);
    const cookie = String([].concat(r.headers['set-cookie'] ?? [])[0] ?? '').split(';')[0];
    await one('public owner1 GET /api/board', P, 'GET', '/api/board', { cookie }, 'keys'); await one('public owner1 GET /', P, 'GET', '/', { cookie });
    await one('public owner1 POST /api/tickets', P, 'POST', '/api/tickets', { cookie, ...J }); await one('local, cookie of public GET /api/board', L, 'GET', '/api/board', { cookie }, 'keys');
    await one('public owner1 POST /logout', P, 'POST', '/logout', { cookie, ...J }); await one('public owner1 after sign-out GET /api/board', P, 'GET', '/api/board', { cookie }, 'keys');
    // The lines of the start that say something about sign-in or a listener; the rest (collector, reader) comes and goes.
    const out = desk.out(); const lines = mask.text(out).split('\n').filter((l) => /sign-in|sign in|Dev-orch on|public listener/i.test(l)).map((l) => l.replace(/^Dev-orch /, 'Dev Desk ')).sort(); // 2027-01-01 (T-0425): the start lines got the new name; the kept file holds them as they were
    const data = readdirSync(board).filter((f) => !/-(wal|shm|journal)$/.test(f) && !/^activity-last/.test(f)).sort();
    return { answers, lines, files: data, out };
  } finally { await desk.stop(); }
}

// ---- the kept file: each answer once, and which call gave it ----
export function pack(answers) {
  const texts = [], calls = {}; for (const [key, a] of Object.entries(answers)) { const t = JSON.stringify(a); let i = texts.indexOf(t); if (i < 0) i = texts.push(t) - 1; calls[key] = i; }
  return { answers: texts.map((t) => JSON.parse(t)), calls };
}
export const unpack = ({ answers, calls }) => Object.fromEntries(Object.entries(calls).map(([k, i]) => [k, answers[i]]));
export const readKept = () => (existsSync(KEPT_FILE) ? JSON.parse(readFileSync(KEPT_FILE, 'utf8')) : null);
