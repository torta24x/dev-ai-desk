// SGN-T2 [sev:critical] Dev Desk T-0269: every route of the desk has a rule that says who may call it (src/signin-roles.mjs RULES).
// Owner words: "One is a view user who cannot make any change, gather with the admin, the admin can make the changes of prompt and view change their."
// SGN-T2 s1 the code: each address in src/ and each change it can make has a row. s2 the reader finds a route that nobody listed.
// SGN-T2 s3 the shape of the rows. s4 who may call what, on both doors. s5 no rule, wrong door, unknown kind, HEAD. s6 other spellings.
// SGN-T2 s7 only two files read the name in x-desk-user (the ratchet). s8 every call of the desk command is open to an agent.
// SGN-T2 s9 a read that starts to change something: the calls that the route files make outside a line that asks for POST or PATCH, by name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROUTES, SRC, assetsOf, noComments, readCode, readRoutes, samples } from './sgn-t2-routes.mjs';

const load = () => import('../src/signin-roles.mjs'); // in each case, so a missing file fails it by name
const KINDS = ['admin', 'view', 'agent'];
const HOW = 'Add a row to RULES in src/signin-roles.mjs and the route to ROUTES in test/sgn-t2-routes.mjs.';
// The rules themselves are no route; the reader would find each address in them.
// Changed 26 Dec (T-0256, lead ruling, shown to the owner with S1): guest-view.mjs is left out too, by name: GUEST_ROUTES opens no route, it filters the answers
// of routes that are here already, and GVW-T9 holds that list against the code.
const code = () => { const { 'signin-roles.mjs': _rules, 'guest-view.mjs': _guest, ...rest } = readCode(); return rest; };
// "is it this family?" tests of server.mjs, no routes of their own: the sub-router says which addresses are there.
const FAMILY = ['/api/ci', '/api/chat'];
// 2027-01-01 (T-0425): the addresses of new modules are one family on purpose: what stands behind /api/m/<kind>/ is for an admin, whatever the module adds.
const WIDE = '/api/m/';
// Lines with a method that is not GET whose address stands elsewhere. A new such line is refused: say here which routes it opens, and
// see that each has a row. file, words of the line, its routes (none = it opens nothing).
const ELSEWHERE = [
  ['chainflow-api.mjs', "if (method === 'POST') {", ['/api/chainflow']],
  ['chat-api.mjs', "if (method === 'POST') {", ['/api/chat/send', '/api/chat/stop', '/api/chat/pick', '/api/chat/switch', '/api/chat/cancel']],
  ['chat-api.mjs', "const rowId = method === 'POST' ? b.row : ", []], ['chat-api.mjs', "const ref = method === 'POST' ? b.session : ", []],
  ['inbox-api.mjs', "if (req.method !== 'POST' || !MACHINE.test(machine)", ['/api/inbox/x']],
  ['prompts.mjs', "const isPost = method === 'POST';", ['/api/prompts', '/api/prompts/P-1111/messages', '/api/prompts/P-1111/reply']],
  ['server.mjs', 'const r = prompts && await prompts.route({ method: req.method, ', []], // the next three read the body for the sub-router
  ['server.mjs', "if (path === '/api/system' || path === '/api/system/usage' || path === '/api/system/refresh') return send(", []],
  ['server.mjs', "if (path === '/api/chainflow') return send(", []],
  ['limits-api.mjs', "if (method !== 'POST') return answer(404, 'not_found');", ['/api/limits/save', '/api/limits/switch', '/api/limits/resume']],
  ['connector-tests.mjs', "const r = await fetch(url, { method: 'POST', redirect: 'manual', ", []], // T-0425: the webhook of Notify, a call out of the desk
  ['modules/api.mjs', "!MODULES_PATH.test(path) || method !== (verb ? 'POST' : 'GET')", ['connect', 'disconnect', 'test', 'secret', 'delete-data'].map((v) => `/api/modules/a/${v}`)], // T-0425
  ...[1, 2].map(() => ['modules/contract.mjs', "!['GET', 'POST', 'PATCH'].includes(r.method)", []]), // T-0425: it looks at the list of a module, and opens nothing
  ['ag-reporter.mjs', "await fetchImpl(target, { method: 'POST', ", ['/api/inbox/x']], // a caller on another machine
  ['handover-api.mjs', "const order = method === 'POST' ? ORDER.exec(path) : null;", ROUTES.filter((r) => /handover\/H-.*\//.test(r.path)).map((r) => r.path)],
];

// Everything in the code that has no row, as lines to read. rules = the module, files = readCode().
function missing({ ruleFor }, files) {
  const { paths, prefixes, changes, unread } = readRoutes(files); const out = [], left = [...unread];
  const change = (method, path, where) => { const r = ruleFor(method, path); if (!r) out.push(`${where}: ${method} ${path} has no rule`); else if (r.change !== true) out.push(`${where}: ${method} ${path} is not marked as a change`); };
  for (const { file, line, path } of paths) if (!FAMILY.includes(path) && !['GET', 'POST', 'PATCH'].some((m) => ruleFor(m, path))) out.push(`${file}:${line}: ${path} has no rule`);
  for (const { file, line, path } of prefixes) if (!ROUTES.some((r) => r.path.startsWith(path))) out.push(`${file}:${line}: no known route starts with ${path}`);
  for (const { file, line, method, path } of changes) change(method, path, `${file}:${line}`);
  for (const [file, words, routes] of ELSEWHERE) { const i = left.findIndex((l) => l.startsWith(`${file}: `) && l.includes(words)); if (i < 0) continue; left.splice(i, 1); for (const p of routes) change('POST', p, file); }
  return [...out, ...left.map((l) => `not known which route this opens: ${l.slice(0, 160)}`)];
}

test('SGN-T2 s1 each address in the code has a rule, and each change is marked as one', async () => {
  const rules = await load(), files = code(); const { paths, changes } = readRoutes(files);
  assert.ok(files['server.mjs'] && paths.length > 80 && changes.length > 15, 'the routes are found');
  assert.deepEqual(missing(rules, files), [], HOW);
  const assets = assetsOf(files['server.mjs']); assert.ok(assets.length > 80 && assets.includes('/filters.js') && assets.includes('/flowpick.js'), 'the page files are found');
  assert.deepEqual(assets.filter((p) => !(['admin', 'view'].every((kind) => rules.decide({ kind, method: 'GET', path: p, publicMode: false }).ok && rules.decide({ kind, method: 'GET', path: p, publicMode: true }).ok))), [], 'a page file that a person cannot open');
  // and no route of the table is gone from the code (the handover ones come with T-0247, whose orders are put together at run time)
  const there = new Set(paths.map((p) => p.path)), late = (p) => p.startsWith('/api/handover') || (p === '/api/health' && !there.has(p));
  assert.deepEqual(ROUTES.map((r) => r.path).filter((p) => p.startsWith('/api/') && !late(p) && !there.has(p)), [], 'in the table, not in the code');
  const orders = files['handover-api.mjs'] && [...files['handover-api.mjs'].matchAll(/^ {2}'?([a-z-]+)'?: \(h, id, b, by\) =>/gm)].map((m) => m[1]).sort();
  if (orders) assert.deepEqual(orders, ROUTES.filter((r) => /handover\/H-.*\//.test(r.path)).map((r) => r.path.split('/').at(-1)).sort(), HOW);
});

test('SGN-T2 s2 the reader finds a route that nobody listed', async () => {
  const rules = await load(), files = code();
  const with1 = (line, file = 'server.mjs') => missing(rules, { ...files, [file]: `${files[file] ?? ''}\n${noComments(line)}\n` }).join('\n');
  assert.match(with1("if (req.method === 'POST' && path === '/api/made-up') return send(res, 200, {});"), /POST \/api\/made-up has no rule/);
  assert.match(with1("if (path === '/api/made-up') return send(res, 200, store.wipe());"), /\/api\/made-up has no rule/, 'a route that asks for no method');
  assert.match(with1("if (path === '/api/reports' && req.method === 'POST') return send(res, 200, {});"), /POST \/api\/reports has no rule/, 'a change on the address of a read');
  assert.match(with1("if (req.method === 'DELETE' && path === '/api/tickets') return send(res, 200, {});"), /DELETE \/api\/tickets has no rule/);
  assert.match(with1("const zz = /^\\/api\\/tickets\\/(T-\\d+)\\/(burn)$/.exec(path); if (zz) store.burn(zz[1]);"), /\/api\/tickets\/T-1\/burn has no rule/, 'a RegExp');
  assert.match(with1("const zz = /^\\/api\\/ci\\/runs\\/([^/]+)$/.exec(path);\nif (req.method === 'POST' && zz) ci.start(zz[1]);"), /POST \/api\/ci\/runs\/x has no rule/, 'a RegExp and its method on two lines');
  assert.match(with1("if (req.method === 'POST' && verb === 'moves') store.undo(key);"), /POST \/api\/tickets\/T-1\/moves has no rule/, 'a new verb');
  assert.match(with1("if (req.method === 'POST' && other(path)) return other.run();"), /not known which route this opens: server/, 'an address the reader cannot tell');
  assert.match(with1("if (path.startsWith('/api/made-up/')) return made.route(req);"), /no known route starts with \/api\/made-up\//);
  assert.match(with1("export const PATHS = ['/api/made-up'];", 'made-up-api.mjs'), /made-up-api\.mjs:\d+: \/api\/made-up has no rule/, 'a new file');
  assert.match(with1("export const PATHS = ['/api/made-up'];", 'guest-made-up.mjs'), /guest-made-up\.mjs:\d+: \/api\/made-up has no rule/, 'only guest-view.mjs is left out, no other guest file');
  assert.equal(with1("// if (req.method === 'POST' && path === '/api/made-up') a comment opens nothing"), '');
  assert.deepEqual(samples('^\\/a\\/([0-9a-f-]{3})(?:\\/(b|c))?$'), ['/a/000', '/a/000/b', '/a/000/c']);
});

test('SGN-T2 s3 the rows: anchored, narrow, frozen, each for a real route, each change marked', async () => {
  const { RULES, ruleFor } = await load(); const hit = new Set(ROUTES.map((r) => ruleFor(r.method, r.path)).concat(ruleFor('GET', '/board.css')));
  assert.ok(Object.isFrozen(RULES) && RULES.length > 40); assert.equal(new Set(RULES.map((r) => r.id)).size, RULES.length, 'an id twice');
  for (const r of RULES) {
    const at = `row ${r.id}`; assert.ok(Object.isFrozen(r) && Object.isFrozen(r.allow), at); assert.ok(r.path instanceof RegExp && /^\^/.test(r.path.source) && /[^\\]\$$/.test(r.path.source), `${at}: ^ and $`); assert.equal(r.path.flags, '', at);
    assert.ok(['GET', 'POST', 'PATCH'].includes(r.method) && ['both', 'local', 'public'].includes(r.doors) && r.allow.every((k) => KINDS.includes(k)), at);
    assert.equal(typeof r.change, 'boolean', at); if (r.method !== 'GET') assert.equal(r.change, true, `${at}: a change`); if (r.own !== undefined) assert.equal(r.own, true, at);
    assert.ok(hit.has(r), `${at}: no route of the desk is answered by it. ${HOW}`);
  }
  for (const { method, path } of ROUTES) for (const p of [`/zz${path}`, `${path}/zz`, `${path}zz/zz`]) {
    const r = ruleFor(method, path), wide = ruleFor(method, p); if (p.startsWith(WIDE)) { assert.deepEqual([...wide.allow], ['admin'], p); continue; } assert.ok(!r || r !== wide, `row ${r?.id} also takes ${JSON.stringify(p)}`);
  }
});

test('SGN-T2 s4 who may call what, on both doors', async () => {
  const { decide, ruleFor } = await load(); const wrong = [];
  const say = (r, door, kind, got, want) => { const g = got.ok ? 'ok' : `${got.status} ${got.code}`; if (g !== want) wrong.push(`${r.method} ${r.path} ${door} ${kind}: ${g}, want ${want}`); };
  for (const r of ROUTES) {
    const rule = ruleFor(r.method, r.path); if (!rule) { wrong.push(`${r.method} ${r.path}: no rule`); continue; }
    if (rule.change !== r.change) wrong.push(`${r.method} ${r.path}: change ${rule.change}`);
    for (const door of ['local', 'public']) {
      const ask = (kind) => decide({ kind, method: r.method, path: r.path, publicMode: door === 'public' });
      const here = r.doors === 'both' || r.doors === 'any' || r.doors === door;
      if (r.own && here) { for (const kind of [null, ...KINDS]) { const got = ask(kind); say(r, door, kind, got, 'ok'); if (got.ok) assert.equal(got.rule, rule); } continue; }
      say(r, door, 'nobody', ask(null), '401 not_signed_in');
      for (const kind of KINDS) {
        const got = ask(kind); if (r.doors === 'any' && door === 'public' && !got.ok && got.status === 404) continue; // the route itself says 404 there today
        if (r.loose && !r.kinds.includes(kind) && here) continue;
        say(r, door, kind, got, !here ? '404 not_found' : r.kinds.includes(kind) ? 'ok' : kind === 'view' ? '403 view_only' : '403 agent_scope');
        if (got.ok) assert.equal(got.rule, rule);
      }
    }
  }
  assert.deepEqual(wrong, []);
  assert.deepEqual(ROUTES.filter((r) => r.change && !r.own && r.kinds.includes('view')), [], 'the table itself gives a view user no change');
});

test('SGN-T2 s5 no rule, unknown kind, other methods', async () => {
  const { decide, ruleFor } = await load(); const said = (kind, method, path, publicMode = false) => { const d = decide({ kind, method, path, publicMode }); return d.ok ? 'ok' : `${d.status} ${d.code}`; };
  for (const door of [false, true]) {
    for (const kind of KINDS) for (const method of ['POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS', 'TRACE', 'MADEUP', 'post', 'patch', '', undefined]) assert.equal(said(kind, method, '/api/made-up', door), '403 no_rule', `${kind} ${method}`);
    for (const kind of KINDS) for (const method of ['PUT', 'DELETE', 'OPTIONS']) for (const { path } of ROUTES.filter((r) => !r.own)) assert.equal(said(kind, method, path, door), '403 no_rule', `${kind} ${method} ${path}`);
    for (const method of ['GET', 'HEAD']) assert.deepEqual(['admin', 'view', 'agent', null].map((k) => said(k, method, '/api/made-up', door)), ['ok', '403 view_only', '403 agent_scope', '401 not_signed_in'], method);
    assert.equal(said(null, 'POST', '/api/made-up', door), '401 not_signed_in');
    for (const kind of [undefined, '', 'root', 'owner', 'Admin', 'constructor', true, ['admin']]) for (const [method, path] of [['GET', '/api/board'], ['POST', '/api/tickets'], ['GET', '/api/made-up'], ['POST', '/api/made-up']]) assert.notEqual(said(kind, method, path, door), 'ok', `${JSON.stringify(kind)} ${path}`);
  }
  assert.equal(ruleFor('POST', '/api/made-up'), null); assert.equal(ruleFor('HEAD', '/api/board'), ruleFor('GET', '/api/board'), 'HEAD is looked up as GET');
  assert.equal(said('view', 'HEAD', '/api/board'), 'ok'); assert.equal(said('view', 'HEAD', '/api/prompts/P-1111'), '403 view_only');
});

test('SGN-T2 s6 another spelling of a change never passes for a view user or for nobody', async () => {
  const { decide } = await load(); const got = [];
  for (const { path } of ROUTES.filter((r) => r.change && !r.own)) for (const p of [`/${path}`, `${path}/`, path.toUpperCase(), path.replace('/api', '/API'), path.replaceAll('/', '%2F'), path.replace(/\/([^/]*)$/, '%2F$1'), `${path}?x=1`, `${path}\n`, `${path};x`, `${path}%00`, `/.${path}`])
    for (const method of ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE']) for (const publicMode of [false, true]) for (const kind of ['view', null]) if (decide({ kind, method, path: p, publicMode }).ok) got.push(`${kind} ${method} ${JSON.stringify(p)}`);
  assert.deepEqual(got, []);
});

test('SGN-T2 s7 only the server and the desk command read or send the name in x-desk-user', () => {
  const bin = join(SRC, '..', 'bin'); const files = { ...readCode(), ...Object.fromEntries(readdirSync(bin).map((f) => [`bin/${f}`, readFileSync(join(bin, f), 'utf8')])) };
  const got = Object.entries(files).filter(([, text]) => text.split('\n').some((l) => !/^\s*(\/\/|#)/.test(l) && /x-desk-user/i.test(l.replace(/\s\/\/\s.*$/, '')))).map(([f]) => f);
  assert.deepEqual(got, ['cli.mjs', 'server.mjs'], 'the name in a header is what sign-in replaces: take the caller from src/signin.mjs');
});

test('SGN-T2 s8 every call of the desk command is open to an agent on the local door', async () => {
  const { decide } = await load(); const calls = [...code()['cli.mjs'].matchAll(/(?:call|ask)\('([A-Z]+)', ['`](\/api\/[^'`]*)/g)].map(([, method, p]) => ({ method, path: p.replace(/\?.*$/, '').replace(/\$\{[^}]*\}/, p.startsWith('/api/prompts') ? 'P-1111' : 'T-1') }));
  assert.ok(calls.length >= 10, 'the calls are found');
  const OWNERS = ['/api/my-time']; // T-0429: "desk time" with no word shows the owner his own day; no agent reads it
  assert.deepEqual(calls.filter((c) => !OWNERS.includes(c.path) && !decide({ kind: 'agent', ...c, publicMode: false }).ok), []);
});

// Read from the text, pinned by name. READS change no record. CHANGES = file, call, how many times: in a POST branch of several lines, or in the
// one read that writes. Not seen: a write inside a function of another file that stands here as a read, and a write whose object has a new name.
const READS = new Set(`store.get store.levels store.list store.kept store.movesFor store.similar accounts.list accounts.liveNow accounts.loginIsLive restarter.scan autoMove.report autoMove.status
  branches.eventSource branches.runSource branches.shotSource branches.view branches.watch branches.windowed chainFlow.current chainFlow.flowAt chainFlow.log chainFlow.mac chat.board chat.route inbox.handle layouts.route
  prompts.on prompts.route log.audit log.search log.sends log.close sender.close sender.idle sender.proof sender.sendOn sender.whyOf sessions.byRef sessions.forRow sessions.user sessions.locked sessions.cookies system.view system.watch
  claudeUsage.watch usage.view usage.map handover.card handover.choices handover.history handover.view
  store.cursor store.days store.fired store.kv store.momentsBetween store.names store.running store.session store.setup store.spanNames store.spansBetween store.timers`.split(/\s+/));
// sessions.cookies (T-0269, phase 2): the Set-Cookie texts of the public sign-in and sign-out, made from a token it is given; it writes nothing.
// time-api.mjs (T-0429) is the service as well: its changes are made by its own tick and by its POST routes, which lie in functions of several lines. Counted here, so that a new one is looked at.
const LOCAL_SET = 'flowapi.mjs sessions.add'; // a Set made in the function, not the sign-in sessions
const CHANGES = `prompts.mjs UPDATE.prompt_messages 4 | prompts.mjs UPDATE.prompt_threads 1 | prompts.mjs INSERT.prompt_threads 1 | prompts.mjs DELETE.prompt_threads 1 | prompts.mjs INSERT.prompt_messages 1
  | prompts.mjs INSERT.prompt_audit 1 | prompts.mjs store.createTicket 1 | server.mjs sessions.failed 1 | server.mjs sessions.start 1 | chainflow-api.mjs chainFlow.set 1 | accounts-api.mjs restarter.restart 1
  | layout-api.mjs INSERT.layouts 1 | inbox-api.mjs writeFileSync 1 | inbox-api.mjs renameSync 1 | inbox-api.mjs unlinkSync 1 | system-api.mjs writeFileSync 2 | system-api.mjs renameSync 1 | chat-api.mjs sender.submit 1
  | chat-api.mjs sender.stop 1 | chat-api.mjs sender.setSwitch 1 | chat-api.mjs sender.cancel 1 | chat-api.mjs sessions.pick 1 | chat-api.mjs log.note 1 | limits-api.mjs accounts.useVerified 1 | modules/api.mjs INSERT.module_audit 1
  | time-api.mjs appendFileSync 1 | time-api.mjs store.addMinutes 1 | time-api.mjs store.addMoments 3 | time-api.mjs store.addWithCursor 1 | time-api.mjs store.clean 1 | time-api.mjs store.close 1 | time-api.mjs store.dismiss 1 | time-api.mjs store.keeper 1 | time-api.mjs store.fire 1 | time-api.mjs store.putDay 1 | time-api.mjs store.saveSetup 1 | time-api.mjs store.setCursors 1 | time-api.mjs store.setKv 2 | time-api.mjs store.replaceSpans 1 | time-api.mjs store.putSlots 1 | time-api.mjs store.setSession 1 | time-api.mjs store.startTimer 1 | time-api.mjs store.stopTimer 2 | time-api.mjs store.wipe 1`; // UPDATE.prompt_messages: 1 is GET /api/prompts/P-n (an agent's read marks delivered), 3 are deliver(), a timer
const T0247 = ` | accounts-api.mjs accounts.useVerified 1 | accounts-api.mjs accounts.finishLogin 1 | handover-api.mjs handover.begin 2 | handover-api.mjs handover.launch 2`; // before it, these stand on a line that asks for POST
const CALL = /\b(store|prompts|accounts|restarter|chat|sender|sessions|log|layouts|usage|system|claudeUsage|handover|chainFlow|autoMove|branches|inbox)\??\.(\w+)\(|\b(INSERT|UPDATE|DELETE)(?: INTO| FROM)? (?!SET\b)(\w+)|\b((?:write|append|copy)File(?:Sync)?|(?:rename|unlink|rm|mkdir)Sync)\(/g;
function newCalls(files) {
  const may = Object.fromEntries((CHANGES + (files['handover-api.mjs'] ? T0247 : '')).split('|').map((x) => x.trim().split(' ')).map(([f, c, n]) => [`${f} ${c}`, Number(n)])), seen = {};
  for (const [f, text] of Object.entries(files)) if (/^(server|prompts|ciapi|flowapi|branch-events|modules\/api|.*-api)\.mjs$/.test(f)) {
    const routes = f === 'server.mjs' ? text.slice(text.indexOf('return createServer('), text.indexOf('const flowTicket')) : text; // what runs at the start is no route
    for (const l of routes.replace(/\)\n +(?=return )/g, ') ').split('\n')) if (!/^(?!.*await \w+[rR]oute\().*[mM]ethod === '(?:POST|PATCH|PUT|DELETE)' *(?:&&|\))/.test(l))
      for (const m of l.matchAll(CALL)) { const c = m[5] ?? (m[3] ? `${m[3]}.${m[4]}` : `${m[1]}.${m[2]}`); if (!READS.has(c) && `${f} ${c}` !== LOCAL_SET) seen[`${f} ${c}`] = (seen[`${f} ${c}`] ?? 0) + 1; }
  }
  return Object.entries(seen).filter(([c, n]) => n > (may[c] ?? 0)).map(([c, n]) => `${c}: ${n}, known ${may[c] ?? 0}`);
}

test('SGN-T2 s9 no read starts to change something', () => {
  const files = code(), plant = (f, at, line) => { assert.ok(files[f].includes(at), at); return newCalls({ ...files, [f]: files[f].replace(at, () => `${line}\n${at}`) }); };
  assert.deepEqual(newCalls(files), [], 'A new call outside a line that asks for POST or PATCH. It changes nothing: add it to READS. It changes something in a POST branch: add it to CHANGES. In a GET: mark the row of that route change: true in RULES first.');
  const at = "if (req.method === 'GET' && path === '/api/pipeline')";
  assert.deepEqual(plant('server.mjs', at, "if (req.method === 'GET' && path === '/api/pipeline') store.update('T-1', {}, who);"), ['server.mjs store.update: 1, known 0']);
  assert.deepEqual(plant('server.mjs', at, "if (req.method === 'GET' && path === '/api/pipeline') writeFileSync(pipelineFile, '');"), ['server.mjs writeFileSync: 1, known 0']);
  assert.deepEqual(plant('prompts.mjs', 'const t = threadRow(id); if (!t)', "db.prepare('UPDATE prompt_messages SET state=1').run();"), ['prompts.mjs UPDATE.prompt_messages: 5, known 4'], 'a second write of a kind that is known');
});
