// The 7 routes of the connectors (T-0425). Every call goes the same way and stops at the first no: place, owner, origin, body, passcode, act.
// A refusal is a fixed word. Nothing thrown in here reaches the server's own catch, so no error text with a value can be logged or sent.
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { childEnv, findGh, makeRun } from './branch-read.mjs';
import { testConnector } from './connector-tests.mjs';
import { KINDS, KIND_IDS, LATER, LIMITS, VERSION, looksSecret } from './connectors-contract.mjs';
import { openConnectorAudit } from './connectors.mjs';
import { openDoor } from './handover-door.mjs';
import { ownPage } from './signin-origin.mjs';
import { originCheck } from './layout-api.mjs';
import { RELAYED } from './signin.mjs';
import { DeskError } from './store.mjs';

const BODY = LIMITS.fileBytes, SECRET_BODY = 64_000, PROMPT_BYTES = 40_000, GAP_MS = 5000, MINUTE = 60_000;
export const STATUS = Object.freeze({ not_found: 404, owner_only: 403, bad_origin: 403, no_passcode: 409, bad_passcode: 401, locked: 429, tries_unknown: 409, passcodes_unreadable: 503, bad_connector: 400, secret_here: 400, bad_secret: 400, bad_request: 400, bad_json: 400, too_big: 413,
  no_connector: 404, no_field: 400, connectors_broken: 409, key_unsafe: 409, key_place: 409, busy: 429, not_saved: 500, failed: 500 });
const SAY = { owner_only: ['only an owner changes a connector', 'choose an owner of this desk'], bad_passcode: ['wrong passcode', 'type it again; after 5 wrong ones the door is closed for 15 minutes'], locked: ['too many wrong passcodes: wait 15 minutes', 'wait 15 minutes, then try again'],
  tries_unknown: ['the file with the wrong tries cannot be used', 'make connector-tries.log in the data folder of the desk a plain file that you can write'] };
const POSTS = new Set([ // one a line: the lists of SGN-T2 and GVW-T9 read them here
  'POST /api/connectors',
  'POST /api/connectors/test',
  'POST /api/connectors/remove',
  'POST /api/connectors/secret',
  'POST /api/connectors/import',
]);
const isRoute = (method, path) => (method === 'GET' ? path === '/api/connectors' || path === '/api/connectors/prompt' : POSTS.has(`${method} ${path}`));
export const CONNECTORS_PAGE = '/settings/connectors';
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v), no = (code, message, reason) => { throw new DeskError(code, message, reason); };

// This machine, by its own name and with no relay in between; or the public listener behind a proxy of this machine that says https.
const LOOP = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']), NAMES = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/i;
export function connectorsHere(config, { publicMode = false } = {}) {
  return (req) => {
    if (!LOOP.has(req.socket?.remoteAddress)) return false;
    if (publicMode) return config.public?.secureCookie === true && req.headers['x-forwarded-proto'] === 'https';
    return LOOP.has(req.socket.server?.address()?.address) && !RELAYED.some((h) => h in req.headers) && NAMES.test(String(req.headers.host ?? ''));
  };
}

// One for both listeners. connectors = openConnectors(...); config = the live config; fileConfig() = config.json as it was read.
export function openConnectorsDoor({ connectors, config, fileConfig = () => config, passcodes, dbFile, dataDir, root, home = process.env.HOME ?? '', env = process.env, run = makeRun(), fetch = globalThis.fetch, now = Date.now, deskPort = null, reposOn = () => undefined, onChange = async () => {}, log = console.error, gh = () => findGh('gh', { env: childEnv(env, home), home }),
  audit = openConnectorAudit({ file: dbFile, now }), door = openDoor({ passcodes, owners: config.owners ?? [], file: join(dataDir, 'connector-tries.log'), now, say: SAY }) }) {
  const testing = new Map(), refusedAt = new Map(); // testing: id -> when its last test began, and whether it runs
  const has = (who) => { try { return passcodes?.has(who) === true; } catch { return no('passcodes_unreadable', 'the passcode file cannot be read', 'In a terminal, in the folder of the desk: node src/passcode.mjs <name>'); } };
  const answer = (who) => {
    const v = connectors.view(fileConfig(), { reposOn: reposOn() }), kinds = new Set(v.connectors.filter((c) => !c.unused).map((c) => c.kind)); let passcode = false, rows = []; try { passcode = has(who); } catch { /* said at the first change */ } try { rows = audit.last(20); } catch { /* the list stays empty */ }
    return { on: true, version: VERSION, kinds: KINDS, ...v, checklist: [{ id: 'passcode', done: passcode }, ...KIND_IDS.filter((k) => !KINDS[k].optional).map((kind) => ({ kind, done: kinds.has(kind) }))], audit: rows, passcode };
  };
  const prompt = () => { const file = join(root, 'INSTALL-PROMPT.md'); try { if (statSync(file).size <= PROMPT_BYTES) return { text: readFileSync(file, 'utf8') }; } catch { /* not there */ } return no('not_found', 'the install prompt is not there'); };
  const write = (row) => { try { audit.add(row); } catch { log('connectors: a row of the list of changes is not written'); } };
  // A refused try has a row too, at most one a minute for each person and word: a program of this machine must not fill the database.
  function refused(who, row, code) { const key = `${who}|${code}`, t = now(); if (t - (refusedAt.get(key) ?? -Infinity) < MINUTE) return; if (refusedAt.size > 500) refusedAt.clear(); refusedAt.set(key, t); write({ ...row, ok: false, reason: code }); }

  // -> { action, field, act() } of a change. Here, before the passcode: what came in, by itself. What the store has to say comes after the passcode, in act().
  function change(path, b) {
    if (path === '/api/connectors') {
      if (!isObj(b.connector)) no('bad_connector', 'send one connector'); const { id, ...given } = b.connector; const there = id ?? null; connectors.lookAt(given); return { action: there ? 'change' : 'add', id: there, act: () => (there ? connectors.change(there, given) : connectors.add(given)) };
    }
    if (path === '/api/connectors/remove') { if (b.setAside === true) return { action: 'set_aside', act: () => connectors.setAside() }; connectors.notBroken(); return { action: 'remove', id: b.id, act: () => connectors.remove(b.id) }; }
    if (path === '/api/connectors/import') { if (!isObj(b.file)) no('bad_connector', 'send the file'); connectors.lookAtFile(b.file); return { action: 'import', act: () => connectors.importFile(b.file) }; }
    const { id, field, value } = b; connectors.notBroken(); // "set later" is the word of the file, never a value
    if (b.remove === true) return { action: 'secret_removed', id, field, state: 'not set', act: () => { connectors.secretField(id, field); return connectors.removeSecret(id, field); } };
    if (typeof value !== 'string' || !value || value === LATER) no('bad_secret', 'the value is empty'); delete b.value;
    return { action: 'secret_set', id, field, state: 'set', act: () => { connectors.secretField(id, field); return connectors.setSecret(id, field, value); } };
  }
  const stray = (b, allowed) => Object.entries(b).some(([k, v]) => !allowed.includes(k) || (k !== 'passcode' && k !== 'value' && looksSecret(v)));
  const KEYS = { '/api/connectors': ['connector', 'passcode'], '/api/connectors/test': ['id'], '/api/connectors/remove': ['id', 'passcode', 'setAside'], '/api/connectors/secret': ['id', 'field', 'value', 'remove', 'passcode'], '/api/connectors/import': ['file', 'dryRun', 'passcode'] };

  const word = (v, re) => (typeof v === 'string' && re.test(v) ? v : null); // a row of the list takes no free text
  async function test(id) {
    const c = connectors.get(id), last = testing.get(id), t = now(); if (last && (last.runs || t - last.at < GAP_MS)) no('busy', 'this connector was tested just now', 'Wait 5 seconds, then press Test again');
    const mine = { at: t, runs: true }, changedAt = connectors.changedAt(id); testing.set(id, mine);
    try { const r = await testConnector(c, { run, fetch, secrets: connectors.secrets, home, env, gh: gh(), now, config: fileConfig(), deskPort }); connectors.noteTest(id, r, { changedAt }); return { id, test: { at: new Date(now()).toISOString(), ok: r.ok, why: r.why, fix: r.fix ?? null, ms: r.ms } }; } finally { mine.runs = false; }
  }

  async function steps({ method, path, who, isOwner, req, publicMode, here, readBody }) {
    if (!here(req) || !isRoute(method, path)) no('not_found', 'no such route');
    if (!isOwner) no('owner_only', ...SAY.owner_only);
    if (method === 'GET') return path === '/api/connectors' ? answer(who) : prompt();
    if (!(path === '/api/connectors/secret' ? ownPage(config, { publicMode })(req) : originCheck(config)(req.headers))) no('bad_origin', 'refused');
    const b = await readBody(path === '/api/connectors/secret' ? SECRET_BODY : BODY); if (!isObj(b)) no('bad_request', 'the body is one object');
    if (stray(b, KEYS[path])) no(path === '/api/connectors/secret' ? 'bad_request' : Object.keys(b).every((k) => KEYS[path].includes(k)) ? 'secret_here' : 'bad_request', 'the body holds something that does not belong here');
    if (path === '/api/connectors/test') return test(String(b.id ?? ''));
    if (path === '/api/connectors/import' && b.dryRun === true) { if (!isObj(b.file)) no('bad_connector', 'send the file'); return connectors.importFile(b.file, { dryRun: true }).answer; }
    const todo = change(path, b), row = { who, door: publicMode ? 'public' : 'local', action: todo.action, connector: word(todo.id, /^(?:c_[0-9a-f]{12}|bad_\d{1,3})$/), field: word(todo.field, /^(?:token|url)$/) };
    try {
      if (!has(who)) no('no_passcode', 'you have no desk passcode yet', `In a terminal, in the folder of the desk: node src/passcode.mjs ${/^[A-Za-z0-9._-]+$/.test(who) ? who : '<name>'}`);
      try { door.pass(who, b.passcode); } catch (e) { if (e instanceof DeskError) throw e; no('passcodes_unreadable', 'the passcode file cannot be read'); } finally { delete b.passcode; }
    } catch (e) { refused(who, row, e.code); throw e; }
    try { audit.ready(); } catch { no('not_saved', 'the list of changes cannot be written, so nothing is changed', 'Look at the disk and the rights of the data folder'); }
    let done; try { done = todo.act(); } catch (e) { write({ ...row, ok: false, reason: e instanceof DeskError ? e.code : 'failed' }); throw e; }
    for (const ev of done.events) write({ who, door: row.door, ...ev, ok: true });
    const kinds = done.kinds ?? (done.kind ? [done.kind] : []); if (done.events.length) for (const kind of kinds) try { await onChange(kind); } catch { log('connectors: a change is saved, but the desk did not take it in: start the desk again'); }
    return todo.state ? { id: todo.id, field: todo.field, state: connectors.secrets.state(todo.id, todo.field) } : done.answer ?? answer(who);
  }
  // -> { status, body }, always. isOwner and here are asked by the server; readBody(max) is called only after the first three checks.
  async function route(call) {
    try { return { status: 200, body: await steps(call) }; } catch (e) {
      const known = e instanceof DeskError && Object.hasOwn(STATUS, e.code); // any other error is dropped here, with its text
      return known ? { status: STATUS[e.code], body: { error: e.code, message: e.message, reason: e.reason, fix: e.reason, ...(e.faults ? { faults: e.faults } : {}) } } : { status: 500, body: { error: 'failed', message: 'the desk could not do this', reason: 'Nothing of the error is kept' } };
    }
  }
  return { route, connectors, audit, here: (req, publicMode) => connectorsHere(config, { publicMode })(req) };
}
