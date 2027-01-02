// GVW-T9 [sev:critical] Dev Desk T-0256, the ratchet: no answer of the desk leaves for a guest without a decision written down.
// Lead (not owner words): "a guest gets nothing of private projects and no folder path, command or machine address, in any answer."
// GVW-T9 s1 each statement of server.mjs that answers after knownUser is listed here; one that does not go through send, sendFlow or sendBoard names the test of its own guard.
// GVW-T9 s2 the door stands where it must: made right after knownUser, before the ETag in send, before the kept tag in sendFlow; closed changes are stopped first.
// GVW-T9 s3 each address in src has a row in GUEST_ROUTES or stands on CLOSED below, reads and changes; and a guest who asks gets what that says.
// GVW-T9 s4 a new route in a copy of the server (GET, POST, a RegExp, a new file, an answer past send): red here, and closed to a guest over the wire.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROUTES, noComments, readCode, readRoutes } from './sgn-t2-routes.mjs';
import { ROOT, found, guestDesk } from './fixtures/guest-desk.mjs';

const { GUEST_ROUTES, routeOf } = await import('../src/guest-view.mjs');
const HOW = 'Add a row to GUEST_ROUTES in src/guest-view.mjs, or name its own guard here.';
const code = () => { const all = readCode(); return Object.fromEntries(Object.entries(all).filter(([f]) => !/^(signin|handover|guest-|ag-reporter|mac-reporter|inbox-api)/.test(f))); }; // the sign-in and the handover have their own lists; the reporters call another desk

// ---- s1: what answers after knownUser -----------------------------------------------------------------------------
const ANSWERS = /(?<![\w.])(send|sendFlow|sendBoard|sendSignIn|writeCi|writeBranches|writeAnswer|writeAnswerLater|docs\.write|res\.end|res\.writeHead|res\.write)\(/g;
function statements(server) {
  const from = server.indexOf('knownUser(who);'), to = server.indexOf('\nconst flowTicket = '); assert.ok(from > 0 && to > from, 'the reader finds the routes of server.mjs');
  return server.slice(from, to).split('\n').flatMap((line) => [...line.matchAll(ANSWERS)].map((m) => ({ call: m[1], line: line.trim() })));
}
// call | words of its line. Every one through send or sendFlow, so through the door.
const THROUGH = [['send', 'modules?.gate(req.method, path)'], ['send', 'return send(res, r.status, r.body);'], ['send', 'return send(res, r.status, r.body);'], /* 2027-01-01 (T-0425): the gate, /api/modules and /api/m/ */ ['send', 'return send(res, r.status, r.body);'], ['send', 'viewProjects.list()'], ['send', 'viewProjects.list()'], ['send', 'viewProjects.set('], ['send', 'viewProjects.set('], ['send', "'/api/reports/switch'"], ['send', 'deskSee.closed(req.method, path)|see.closed(req.method, path)'], ['send', 'return r ? send(res, r.status, r.body)'], ['send', ": send(res, 404, { error: 'not_found' });"], ['send', "path === '/api/limits' && !limits"], ['send', "path === '/api/limits' && !limits"], ['send', "send(res, r.status, r.body);|chat"], ['send', "path === '/api/docs') return send"], ['send', 'send(res, r.status, r.body);|handover'], ['send', 'send(res, r.status, r.body);|layout'], ['send', 'myTime.route('], ['send', 'keepersRoute('], /* T-0432 NH */
  ['sendBoard', 'return await sendBoard(res, { tickets'], ['send', "'/api/activity'"], ['send', "mode: 'off'"], ['send', "'/api/gh-sync'"], ['send', "'/api/reports'"], ['send', "'/api/pipeline'"], ['send', "'/api/flow/later'"], /* T-0447 */ ['sendFlow', 'flow.cache, body'], ['send', 'flow.cache, body'], ['send', "'/api/system/refresh') return send"], ['send', "path === '/api/usage' "], ['send', "'/api/usage/refresh'"], ['send', 'store.similar('],
  ['send', "'/api/chainflow'"], ['send', 'store.createTicket('], ['send', 'if (r) return send(res, r.status, r.body)'], ['send', 'accounts.list()'], ['send', 'accounts.startLogin('], ['send', "return send(res, 404, { error: 'not_found' });"], ['send', 'store.get(key)'], ['send', 'store.update('], ['send', 'store.movesFor('], ['send', 'store.move('],
  ['send', 'store.autofill('], ['send', 'store.claim('], ['send', "return send(res, 404, { error: 'not_found' });"], ['send', 'HTTP_FOR[e.code]'], ['send', "'server_error'"]];
// call | words of its line | why it may go past the door | the test that holds its guard
const NOT_THROUGH_SEND = [['docs.write', 'docs.route(', 'the docs are open to an owner on this machine only', 'doc-t3-privacy'],
  ['writeCi', 'enabled: false, runs: []', 'a fixed answer: CI is off', 'ci-api'], ['writeCi', 'ciRoute(ci, req, url', 'filtered in ciapi.mjs before its counts and tag are made (K5)', 'gvw-t8-guest-etag-and-ci'],
  ['writeBranches', 'branchEventsRoute(', 'forViewer: open projects only', 'brn-t28-hidden-and-guests'], ['writeBranches', 'branchRunRoute(', 'as events', 'brn-t69-run-route'], ['writeBranches', 'branchesRoute(', 'as events; no screenshot for a guest', 'brn-t4-branches-api'],
  ['writeBranches', 'ticketShot(', 'a guest gets 403 before the ticket is read', 'crd-t6-ticket-shot-route']]; // Delta 2026-12-29 (T-0324)
function unlisted(server) {
  const left = [...THROUGH, ...NOT_THROUGH_SEND].map(([call, words]) => ({ call, words: words.split('|') })), out = [];
  for (const s of statements(server)) { const i = left.findIndex((l) => l.call === s.call && l.words.some((w) => s.line.includes(w))); if (i < 0) out.push(`${s.call}: ${s.line.slice(0, 200)}`); else left.splice(i, 1); }
  return { out, gone: left.map((l) => `${l.call}: ${l.words.join(' or ')}`) };
}

test('GVW-T9 s1 each statement that answers after knownUser is listed', () => {
  const { out, gone } = unlisted(readCode()['server.mjs']); assert.equal(out.length, 0, `${HOW}\n${out.join('\n')}`); assert.deepEqual(gone, [], 'on the list, not in the code (or not there yet)');
  for (const [, words, why, proof] of NOT_THROUGH_SEND) { assert.ok(why, words); assert.ok(existsSync(join(ROOT, 'test', `${proof}.test.mjs`)), `${words}: test/${proof}.test.mjs is there`); }
});

// ---- s2: where the door stands ------------------------------------------------------------------------------------
function doorFaults(server) {
  const out = []; const say = (ok, words) => { if (!ok) out.push(words); }; const part = (from, to) => { const a = server.indexOf(from); return a < 0 ? '' : server.slice(a, server.indexOf(to, a)); };
  const first = (text, words, ...others) => { const at = text.search(words); return at >= 0 && others.every((o) => { const x = text.search(o); return x < 0 || at < x; }); };
  const send = part('const send = ', '\n  });'), flow = part('const sendFlow = ', '\n  };'), board = part('const sendBoard = ', '\n  };');
  say(first(board, /\.answer\(/, /tagOf\(/, /unchanged\(/, /writeAnswerLater\(/, /writeHead\(/, /JSON\.stringify\(/), 'sendBoard: the door is not before the ETag'); // Delta 2026-12-29 (T-0237)
  say(first(send, /\.answer\(/, /etagFor\(/, /unchanged\(/, /writeAnswer\(/, /JSON\.stringify\(/, /writeHead\(/), 'send: the door is not before the ETag'); say(/etagFor\(/.test(send), 'send makes an ETag');
  say(first(flow, /\.(?:answer|pass)\(/, /cache\.tag\(/, /etagFor\(/, /unchanged\(/, /writeAnswerLater\(/, /writeHead\(/, /JSON\.stringify\(/), 'sendFlow: the door is not before the kept tag'); say(/\.scrub\(|\.answer\(/.test(flow), 'sendFlow: no scrub');
  const after = part('knownUser(who); ', 'const shut = modules?.gate(') || part('knownUser(who);', 'const shut = modules?.gate('); say(after, 'the gate of the modules (T-0425) does not stand right behind the door'); const lines = after.split('\n').map((l) => l.trim()).filter(Boolean);
  say(/guestSee\(/.test(after) && /res\.deskSee = /.test(after) && lines.findIndex((l) => /guestSee\(/.test(l)) <= 1, 'the door is not made right after knownUser'); say(/guestSee\([^;]*\bkind\b/.test(after), 'the door is not told the kind of the caller (T-0269)'); say(/guestSee\([^;]*\bpublicMode\b/.test(after), 'the door is not told the listener');
  say(first(after, /\.closed\(/) && !/readBody\(/.test(after), 'closed changes are not stopped before the first route'); 
  const ticket = part("const [, key, verb] = m;", 'return send(res, 200, store.get(key))'); say(/not_found/.test(ticket) && !/readBody\(/.test(ticket), 'a hidden ticket is not stopped before its verbs');
  say(/ciRoute\([^;]*\bsee\b/.test(server), 'the CI route is not given the door'); return out;
}
test('GVW-T9 s2 the door stands before the tags and before the first route', () => { assert.deepEqual(doorFaults(readCode()['server.mjs']), []); });

// ---- s3: each address ---------------------------------------------------------------------------------------------
// Closed to a guest on purpose, with no row: the answer is 404 (or the refusal of the route).
const CLOSED = [['GET', '/api/connectors'], ['GET', '/api/connectors/prompt'], ['POST', '/api/connectors'], ['POST', '/api/connectors/test'], ['POST', '/api/connectors/remove'], ['POST', '/api/connectors/secret'], ['POST', '/api/connectors/import'], /* 2027-01-01 (T-0425) */ ['GET', '/api/view-projects'], ['POST', '/api/view-projects'], ['POST', '/api/limits/save'], ['POST', '/api/limits/switch'], ['POST', '/api/reports/switch'], /* 2027-01-02 (T-0432 NH): the keepers, for an owner only */ ['GET', '/api/keepers'], ['POST', '/api/keepers/switch'], ['POST', '/api/limits/resume'], ['GET', '/api/gh-sync'], ['GET', '/api/docs/names'], ['POST', '/api/docs/names'], ['POST', '/api/docs/save'], ['GET', '/api/docs/graphs'], ['GET', '/api/docs/graph'], ['GET', '/api/ci'], ['POST', '/api/accounts/login'], ['POST', '/api/accounts/x/use'], ['POST', '/api/accounts/a/use'], ['POST', `/api/accounts/login/${'0'.repeat(36)}/code`], ['POST', '/api/accounts/restart-sessions'], ['GET', '/api/my-time'], ['GET', '/api/my-time/bar'], ['POST', '/api/my-time/groups'], ['POST', '/api/my-time/timer'], ['POST', '/api/my-time/beat'], ['POST', '/api/my-time/dismiss'], ['POST', '/api/my-time/delete'], ['POST', '/api/my-time/moment'], ['POST', '/api/my-time/slots']];
const closed = (method, path) => CLOSED.some(([a, b]) => a === method && b === path);
const FAMILIES = ['/api/']; // "is it an API call?" of server.mjs; any other prefix must be the start of a listed route
// A line with a method that is not GET whose address stands elsewhere: how many, by file. SGN-T2 s1 says which routes each opens.
const ELSEWHERE = { 'modules/api.mjs': 1, 'modules/contract.mjs': 2, /* T-0425 */ 'connector-tests.mjs': 1, /* the webhook: a call out of the desk */ 'limits-api.mjs': 1, 'chainflow-api.mjs': 1, 'chat-api.mjs': 3, 'prompts.mjs': 1, 'server.mjs': 3 };
function missing(files) {
  const { paths, prefixes, changes, unread } = readRoutes(files); const out = [], reads = new Set(changes.map((c) => c.path)), count = {};
  const own = (path) => path === '/api/inbox/x' || path === '/api/health' || path.startsWith('/api/handover'); // the first two answer before any person is known; local only, 404 on the public door, with a gate of its own (HND-T20)
  for (const { file, line, path } of paths) if (path.startsWith('/api/') && !own(path) && !routeOf('GET', path) && !closed('GET', path) && !(reads.has(path) || ['POST', 'PATCH'].some((x) => routeOf(x, path) || closed(x, path)))) out.push(`${file}:${line}: ${path}`);
  for (const { file, line, method, path } of changes) if (path.startsWith('/api/') && !own(path) && !routeOf(method, path) && !closed(method, path)) out.push(`${file}:${line}: ${method} ${path}`);
  for (const { file, line, path } of prefixes) if (!FAMILIES.includes(path) && !own(path) && path !== '/api/handover/' && !ROUTES.some((r) => r.path.startsWith(path))) out.push(`${file}:${line}: no listed route starts with ${path}`);
  for (const l of unread) { const f = l.slice(0, l.indexOf(':')); count[f] = (count[f] ?? 0) + 1; } for (const [f, n] of Object.entries(count)) if (n !== (ELSEWHERE[f] ?? 0)) out.push(`${f}: ${n} lines with a change whose address the reader cannot tell, ${ELSEWHERE[f] ?? 0} known`);
  return out;
}
test('GVW-T9 s3 each address in the code has a row or stands on CLOSED; a row with its own guard names a test', () => {
  const files = code(); assert.ok(readRoutes(files).paths.length > 80, 'the reader finds the routes'); const out = missing(files); assert.equal(out.length, 0, `${HOW}\n${out.join('\n')}`);
  for (const r of ROUTES.filter((x) => x.path.startsWith('/api/') && !x.own && !x.path.startsWith('/api/handover'))) assert.ok(routeOf(r.method, r.path) || closed(r.method, r.path), `${r.method} ${r.path}: ${HOW}`);
  for (const r of GUEST_ROUTES.filter((x) => x.how === 'own')) assert.ok(r.proof && existsSync(join(ROOT, r.proof)), `${r.method} ${r.path}: its proof ${r.proof}`);
  for (const [method, path] of CLOSED) assert.equal(routeOf(method, path), null, `${method} ${path} has a row: take it off CLOSED`);
});
for (const signIn of [false, true]) test(`GVW-T9 s3 a guest asks each address of the code, reads and changes, sign-in ${signIn ? 'on' : 'off'}`, async (t) => {
  const d = await guestDesk(t, { signIn }), { paths, changes } = readRoutes(code()), wrong = []; const each = (list) => [...new Set(list)].filter((p) => p.startsWith('/api/'));
  const reads = each([...paths.map((p) => p.path), ...ROUTES.map((r) => r.path)]).filter((p) => p !== '/api/health'); assert.ok(reads.length > 50, `${reads.length} reads`);
  for (const who of d.guests) for (const path of reads) { const r = await d.callers[who]('GET', path); if (![401, 403, 404].includes(r.status) && !routeOf('GET', path)) wrong.push(`${who} GET ${path}: ${r.status}, no row`); if (r.status >= 500) wrong.push(`${who} GET ${path}: ${r.status}`); const hits = found(r.text); if (hits.length) wrong.push(`${who} GET ${path}: ${hits.slice(0, 5)}`); }
  const acts = [...new Set([...changes, ...ROUTES.filter((r) => r.method !== 'GET' && r.path.startsWith('/api/') && !r.own)].map((c) => `${c.method} ${c.path}`).filter((c) => c.includes(' /api/')))]; assert.ok(acts.length > 20, `${acts.length} changes`); const before = d.state();
  for (const who of d.guests) for (const act of [...acts, 'PUT /api/board', 'DELETE /api/tickets/T-0001', 'POST /api/zz-nowhere']) {
    const [method, path] = act.split(' '); const row = routeOf(method, path); const r = await d.callers[who](method, path, { body: act === 'POST /api/tickets' ? {} : { zz: 1 } });
    if ((!row || row.how === 'refuse') && ![403, 404].includes(r.status)) wrong.push(`${who} ${act}: ${r.status}, ${row ? 'refused' : 'no row'}`); if (!signIn && (!row || row.how === 'refuse') && JSON.stringify(r.json) !== '{"error":"not_found"}') wrong.push(`${who} ${act}: ${r.text.slice(0, 120)}`); if (r.status >= 500) wrong.push(`${who} ${act}: ${r.status}`); const hits = found(r.text); if (hits.length) wrong.push(`${who} ${act}: ${hits.slice(0, 5)}`);
  }
  assert.equal(wrong.length, 0, `${HOW}\n${wrong.join('\n')}`); assert.equal(d.state(), before, 'no empty or unknown change wrote a row'); assert.deepEqual(d.calls, { usage: 0, login: 0 });
});

// ---- s4: a new route ----------------------------------------------------------------------------------------------
test('GVW-T9 s4 a new route that nobody listed is red: a read, a change, a RegExp, a verb, a new file, an answer past the door', () => {
  const files = code(), base = missing(files); const red = (line, words, file = 'server.mjs') => { const fresh = missing({ ...files, [file]: `${files[file] ?? ''}\n${noComments(line)}\n` }).filter((x) => !base.includes(x)); assert.match(fresh.join('\n'), words, line); };
  red("if (req.method === 'GET' && path === '/api/zz-list') return send(res, 200, store.list());", /\/api\/zz-list/); red("if (path === '/api/zz-list') return send(res, 200, store.list());", /\/api\/zz-list/);
  red("if (req.method === 'POST' && path === '/api/zz-make') return send(res, 201, store.createTicket({}, who));", /POST \/api\/zz-make/); red("if (req.method === 'POST' && path === '/api/reports') return send(res, 200, {});", /POST \/api\/reports/);
  red("if (req.method === 'DELETE' && path === '/api/tickets') return send(res, 200, {});", /DELETE \/api\/tickets/); red("if (req.method === 'POST' && verb === 'moves') store.undo(key);", /POST \/api\/tickets\/T-1\/moves/);
  red("const zz = /^\\/api\\/tickets\\/(T-\\d+)\\/(burn)$/.exec(path); if (zz) store.burn(zz[1]);", /\/api\/tickets\/T-1\/burn/); red("export const PATHS = ['/api/zz-new'];", /zz-new\.mjs:\d+: \/api\/zz-new/, 'zz-new.mjs');
  red("if (req.method === 'POST' && other(path)) return other.run();", /cannot tell/); red("if (path.startsWith('/api/zz-new/')) return made.route(req);", /no listed route starts with/); red("if (path === '/api/docs/made-up') return send(res, 200, {});", /\/api\/docs\/made-up/);
  const server = readCode()['server.mjs'], at = "const m = /^\\/api\\/tickets"; assert.ok(server.includes(at)); const known = unlisted(server).out; const past = (line) => unlisted(server.replace(at, () => `${line}\n      ${at}`)).out.filter((x) => !known.includes(x));
  for (const line of ["if (path === '/api/zz') return res.end('x');", "if (path === '/api/zz') { res.writeHead(200); }", "if (path === '/api/zz') return writeAnswer(req, res, 200, {}, 'x');", "if (path === '/api/zz') return writeCi(req, res, zz());", "if (path === '/api/zz') return writeBranches(res, zz());", "if (path === '/api/zz') return send(res, 200, store.list());"]) assert.equal(past(line).length, 1, line);
});
test('GVW-T9 s4 over the wire: a guest gets 404 from a new GET and a new POST, and the POST does not run; an owner reaches both', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-gvw9-')); t.after(() => rmSync(dir, { recursive: true, force: true })); for (const d of ['src', 'public']) cpSync(join(ROOT, d), join(dir, d), { recursive: true }); for (const f of ['config.example.json', 'package.json']) cpSync(join(ROOT, f), join(dir, f));
  const file = join(dir, 'src', 'server.mjs'), text = readFileSync(file, 'utf8'), at = "      if (req.method === 'GET' && path === '/api/pipeline')"; assert.equal(text.split(at).length, 2, 'the place for the new routes');
  writeFileSync(file, text.replace(at, () => `      if (req.method === 'GET' && path === '/api/zz-list') return send(res, 200, store.list());\n      if (req.method === 'POST' && path === '/api/zz-make') return send(res, 201, store.createTicket({ name: 'made by a new route' }, who));\n${at}`));
  const d = await guestDesk(t, { root: dir }), before = d.state(), guest = d.callers['public guest'];
  for (const [method, path] of [['GET', '/api/zz-list'], ['POST', '/api/zz-make']]) { const r = await guest(method, path); assert.deepEqual([r.status, r.json], [404, { error: 'not_found' }], `${method} ${path}: ${r.text.slice(0, 120)}`); } assert.equal(d.state(), before, 'the change did not run');
  for (const who of ['public owner', 'local agent']) { const n = d.store.list().length, r = await d.callers[who]('GET', '/api/zz-list'); assert.equal(r.json.length, n, who); assert.equal((await d.callers[who]('POST', '/api/zz-make')).status, 201, who); assert.equal(d.store.list().length, n + 1, who); }
});
