// SGN-T13 [sev:critical] Dev Desk T-0269, phase 2: the owner is never locked out; health needs no person; a real start with the sign-in ON.
// Owner words (25 Dec, verbatim): "the public one, and the private one both need to have a login detail"
// §1 GET /api/health on the local door: 200 { ok: true } for nobody, no cookie, nothing of the board; 500 when the store cannot be read; the public door has no such route
// §2 a deploy (a new desk on the same folder): the old cookie of each door and the token still sign in
// §3 start() itself (node src/server.mjs, key true), first sign-in: no passcode yet = the note on /login, every API 401, health and a token work;
//    the owner sets a passcode with the real command and signs in with NO restart; then both doors, the forged header, the files
// §4 the same desk, the passcode file broken: pages go to /login, APIs 401, sign-in 503 with the fix words, health and tokens go on; file good again = session good again
// §5 wrong passcodes never close the local door; the public door locks its address and the local one still signs in
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startDesk } from './sgn-t9-kept.mjs';
import { PASS, doorsDesk, sessionOf, wire } from './fixtures/signin-doors.mjs';

const said = (r) => `${r.status} ${r.json?.error ?? r.text.slice(0, 80)}`;

test('SGN-T13 §1 health on the local door needs no person and says nothing of the board', async (t) => {
  const desk = await doorsDesk(t);
  for (const headers of [{}, { 'x-desk-user': 'owner1' }, { cookie: `desk_local=${'a'.repeat(64)}` }, { authorization: `Bearer dsk_${'z'.repeat(43)}` }, { 'x-forwarded-for': '192.0.2.7' }]) {
    const r = await desk.call('local', 'GET', '/api/health', { headers });
    assert.equal(r.status, 200, said(r)); assert.deepEqual(r.json, { ok: true }); assert.deepEqual(r.cookies, []);
    assert.equal(r.headers['www-authenticate'], undefined);
  }
  assert.equal((await desk.call('local', 'GET', '/api/health?user=owner1')).text, '{"ok":true}');
  for (const method of ['POST', 'PUT', 'DELETE']) assert.ok((await desk.call('local', method, '/api/health')).status >= 400, `${method} is no health look`);
  // The public door has no such route: nobody learns nothing, a person gets 404.
  assert.deepEqual([(await desk.call('public', 'GET', '/api/health')).status, (await desk.call('public', 'GET', '/api/health', { cookie: await desk.cookieOf('public', 'owner1') })).status], [401, 404]);
  // Other paths that look like it are not it.
  for (const p of ['/api/health/', '/api/healthz', '/api/health/x', '/API/health']) assert.equal((await desk.call('local', 'GET', p)).status, p.startsWith('/api/') ? 401 : 302, p);
});

test('SGN-T13 §1 health is 500 when the store cannot be read, with no word of why', async (t) => {
  const desk = await doorsDesk(t, { alive: () => { throw new Error('made up fault: the disk at /made/up/place is gone'); } });
  const errors = []; t.mock.method(console, 'error', (...a) => errors.push(a));
  const r = await desk.call('local', 'GET', '/api/health');
  assert.equal(r.status, 500, said(r)); assert.doesNotMatch(r.text, /made up|place|ok/);
});

test('SGN-T13 §2 after a deploy the old cookies and the token still sign in', { timeout: 60000 }, async (t) => {
  const one = await doorsDesk(t); const token = one.token('agent1');
  const local = await one.cookieOf('local', 'owner1'), open = await one.cookieOf('public', 'owner1'), view = await one.cookieOf('local', 'viewer1');
  assert.equal(statSync(one.files.sessions).mode & 0o777, 0o600); assert.equal(statSync(one.files.tokens).mode & 0o777, 0o600);
  one.close();
  const two = await doorsDesk(t, { dir: one.dir });
  assert.deepEqual([(await two.call('local', 'GET', '/api/board', { cookie: local })).json?.viewer, (await two.call('public', 'GET', '/api/board', { cookie: open })).json?.viewer?.kind,
    (await two.call('local', 'GET', '/api/board', { cookie: view })).json?.viewer?.kind, (await two.call('local', 'GET', '/api/board', { token })).json?.viewer?.kind], [{ name: 'owner1', kind: 'admin', guest: false }, 'admin', 'view', 'agent']);
  assert.equal((await two.call('local', 'GET', '/api/health')).status, 200);
  // A session ends when its person's passcode changes; the owner signs in again with the new one.
  two.passcodes.set('owner1', 'a new made up passcode');
  assert.deepEqual([(await two.call('local', 'GET', '/api/board', { cookie: local })).status, (await two.call('public', 'GET', '/api/board', { cookie: open })).status, (await two.login('local', 'owner1', 'a new made up passcode')).status], [401, 401, 200]);
  // A lost or broken session file: everybody signs in again, nobody is shut out.
  two.close(); writeFileSync(one.files.sessions, '{ half a file');
  const three = await doorsDesk(t, { dir: one.dir });
  assert.deepEqual([(await three.call('local', 'GET', '/api/board', { cookie: view })).status, (await three.login('local', 'owner1', 'a new made up passcode')).status, (await three.login('public', 'viewer1')).status], [401, 200, 200]);
});

test('SGN-T13 §3 §4 a real start with the sign-in on: first sign-in with no restart, both doors, a broken passcode file', { timeout: 180000 }, async (t) => {
  const desk = await startDesk({ signIn: { enabled: true }, people: [] }); t.after(() => desk.stop());
  const { L, P } = desk; const J = (port) => ({ host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' });
  const get = (port, path, headers = {}) => wire(port, 'GET', path, { host: `127.0.0.1:${port}`, ...headers });
  const login = async (port, user, passcode = PASS(user)) => { const r = await wire(port, 'POST', '/login', J(port), { user, passcode }); return { ...r, cookie: sessionOf(r) }; };
  assert.doesNotMatch(desk.out(), /OFF by DESK_SIGNIN/);

  // ---- §3 nobody has a passcode yet ----
  const page = await get(L, '/login');
  assert.equal(page.status, 200); assert.match(page.text, /<title>[^<]*Dev Desk[^<]*<\/title>/, 'a desk with a title of its own keeps it: the phone tunnel checks it');
  assert.match(page.text, /No admin passcode is set[^<]*node src\/passcode\.mjs/); assert.doesNotMatch(page.text, /owner1|owner2|viewer1/, 'the note names no person');
  assert.deepEqual([(await get(L, '/')).status, (await get(L, '/')).headers.location, (await get(P, '/')).headers.location], [302, '/login', '/login']);
  for (const port of [L, P]) for (const [path, headers] of [['/api/board', {}], ['/api/board', { 'x-desk-user': 'owner1' }], ['/api/board?user=owner1', {}], ['/api/people', { 'x-desk-user': 'owner1' }], ['/api/tickets/T-1', { 'x-desk-user': 'owner1' }]]) {
    const r = await get(port, path, headers); assert.deepEqual([r.status, r.json?.error], [401, 'not_signed_in'], `${port === L ? 'local' : 'public'} ${path}`);
  }
  const made = await wire(L, 'POST', '/api/tickets', { ...J(L), 'x-desk-user': 'owner1' }, { name: 'forged' }); assert.equal(made.status, 401, 'a forged name makes no ticket');
  assert.equal((await login(L, 'owner1')).status, 401, 'no passcode is set: nothing falls open');
  assert.deepEqual((await get(L, '/api/health')).json, { ok: true });
  // An agent gets its token from the real command and works at once.
  const tok = await desk.run('bin/desk-signin.mjs', ['token', 'agent1']); assert.equal(tok.status, 0, tok.out);
  const tokenFile = join(desk.dir, '.config', 'dev-desk', 'tokens', 'agent1'); const token = readFileSync(tokenFile, 'utf8').trim();
  assert.match(token, /^dsk_[A-Za-z0-9_-]{43}$/); assert.ok(!tok.out.includes(token), 'the command prints no token'); assert.equal(statSync(tokenFile).mode & 0o777, 0o600);
  const asAgent = await wire(L, 'POST', '/api/tickets', { host: `127.0.0.1:${L}`, authorization: `Bearer ${token}`, 'content-type': 'application/json', 'x-desk-user': 'owner1' }, { name: 'made by the agent' });
  assert.deepEqual([asAgent.status, asAgent.json?.receivedFrom], [201, 'agent1'], said(asAgent));
  assert.equal((await get(P, '/api/board', { authorization: `Bearer ${token}` })).status, 401, 'a token is for the local door only');
  // The desk command itself, with the token file of its DESK_USER.
  const cli = await desk.run('src/cli.mjs', ['board'], '', { DESK_URL: `http://127.0.0.1:${L}`, DESK_USER: 'agent1' });
  assert.equal(cli.status, 0, cli.out); assert.match(cli.out, /made by the agent/);

  // ---- the owner sets a passcode in the server shell; no restart ----
  await desk.passcode('owner1'); await desk.passcode('viewer1');
  assert.doesNotMatch((await get(L, '/login')).text, /No admin passcode is set/, 'the note goes without a restart');
  assert.equal((await login(L, 'owner1', 'not the made up words')).status, 401);
  const local = await login(L, 'owner1'); assert.equal(local.status, 200, said(local)); assert.match(local.cookie, new RegExp(`^desk_local_${L}=[0-9a-f]{64}$`), 'the cookie of the local door carries its port');
  assert.ok(local.cookies.some((c) => /^desk_local_\d+=[0-9a-f]{64}; /.test(c) && /HttpOnly/.test(c) && /SameSite=Strict/.test(c) && /Path=\/(;|$)/.test(c) && /Max-Age=604800/.test(c)), local.cookies.join(' | '));
  const board = await get(L, '/api/board', { cookie: local.cookie, 'x-desk-user': 'viewer1' });
  assert.deepEqual([board.status, board.json.viewer, board.json.me], [200, { name: 'owner1', kind: 'admin', guest: false }, 'owner1']);
  const home = await get(L, '/', { cookie: local.cookie }); assert.equal(home.status, 200); assert.match(home.text, /<html/i);
  assert.equal((await get(L, '/viewer.js', { cookie: local.cookie })).status, 200);
  assert.equal((await wire(L, 'POST', '/api/tickets', { ...J(L), cookie: local.cookie }, { name: 'made by the owner' })).json?.receivedFrom, 'owner1');
  // By e-mail and without the right letter case, as on the public door.
  for (const typed of ['owner1@example.test', ' Owner1@Example.Test ', 'OWNER1']) { const r = await wire(L, 'POST', '/login', J(L), { user: typed, passcode: PASS('owner1') }); assert.equal(r.json?.user, 'owner1', `${typed}: ${said(r)}`); }
  // The public door: its own cookie; each door refuses the other's.
  const open = await login(P, 'owner1'); assert.equal(open.status, 200, said(open)); assert.match(open.cookie, /^desk_session=[0-9a-f]{64}$/);
  assert.deepEqual([(await get(P, '/api/board', { cookie: open.cookie })).json?.viewer?.kind, (await get(P, '/api/board', { cookie: local.cookie })).status, (await get(L, '/api/board', { cookie: open.cookie })).status], ['admin', 401, 401]);
  const viewer = await login(L, 'viewer1'); const vb = await get(L, '/api/board', { cookie: viewer.cookie }); assert.deepEqual(vb.json.viewer, { name: 'viewer1', kind: 'view', guest: true });
  assert.deepEqual([(await wire(L, 'POST', '/api/tickets', { ...J(L), cookie: viewer.cookie }, { name: 'zz' })).json?.error, (await get(L, '/api/layout', { cookie: viewer.cookie })).status, (await get(L, '/api/prompts', { cookie: viewer.cookie })).json?.error], ['view_only', 200, 'view_only']);
  // The files of the sign-in: closed to others, and no secret in them.
  const files = readdirSync(desk.board); assert.ok(files.includes('sessions.json') && files.includes('agent-tokens.json'), files.join(' '));
  for (const f of ['sessions.json', 'agent-tokens.json', 'passcodes.json']) assert.equal(statSync(join(desk.board, f)).mode & 0o777, 0o600, f);

  // ---- §4 the passcode file is broken ----
  const file = join(desk.board, 'passcodes.json'); const good = readFileSync(file, 'utf8');
  for (const [name, text] of [['half a file', good.slice(0, Math.floor(good.length / 2))], ['empty', '']]) { // a file that is JSON and no object ([1, 2]) is not in this list: see the report of GATE, the sign-in then says bad_login
    writeFileSync(file, text);
    const pageL = await get(L, '/', { cookie: local.cookie }), pageP = await get(P, '/', { cookie: open.cookie });
    assert.deepEqual([pageL.status, pageL.headers.location, pageP.status, pageP.headers.location], [302, '/login', 302, '/login'], `${name}: a page goes to the sign-in, never a 500`);
    assert.deepEqual([(await get(L, '/api/board', { cookie: local.cookie })).status, (await get(P, '/api/board', { cookie: open.cookie })).status], [401, 401], name);
    assert.deepEqual([(await get(L, '/login')).status, (await get(P, '/login')).status], [200, 200], `${name}: the sign-in page still comes`);
    for (const port of [L, P]) { const r = await login(port, 'owner1'); assert.deepEqual([r.status, r.json?.error], [503, 'passcodes_unreadable'], `${name} ${port === L ? 'local' : 'public'}: ${said(r)}`); assert.match(r.json.message, /node src\/passcode\.mjs/); assert.ok(!r.text.includes(good.slice(20, 60)) && r.cookies.length === 0); }
    assert.deepEqual([(await get(L, '/api/health')).status, (await get(L, '/api/board', { authorization: `Bearer ${token}` })).status], [200, 200], `${name}: health and the agents go on`);
    writeFileSync(file, good);
    assert.deepEqual([(await get(L, '/api/board', { cookie: local.cookie })).status, (await get(P, '/api/board', { cookie: open.cookie })).status], [200, 200], `${name}: the file is good again, so are the sessions`);
  }
  // The way out that the words name: the real command sets the broken file aside and the owner signs in, no restart.
  writeFileSync(file, '{ half');
  const set = await desk.passcode('owner1', 'the words after the mishap'); assert.match(set.out, /set aside/);
  assert.deepEqual([(await login(L, 'owner1', 'the words after the mishap')).status, (await login(P, 'owner1', 'the words after the mishap')).status], [200, 200]);
  assert.ok(existsSync(file));
  assert.doesNotMatch(desk.out(), /Error:|SyntaxError|at file:/, `the desk logged a fault:\n${desk.out()}`);
});

test('SGN-T13 §5 wrong passcodes: the local door never closes; the public one locks its address and the local one still signs in', { timeout: 120000 }, async (t) => {
  const desk = await doorsDesk(t); const hits = [];
  // Twelve wrong tries at once on the local door (each is held a second, none refuses the next), then the right passcode.
  const wrongs = await Promise.all(Array.from({ length: 12 }, () => desk.login('local', 'owner1', 'a wrong made up passcode')));
  assert.deepEqual([...new Set(wrongs.map((r) => `${r.status} ${r.json?.error}`))], ['401 bad_login']);
  const right = await desk.login('local', 'owner1'); assert.equal(right.status, 200, `the owner is locked out of the local door: ${said(right)}`);
  for (let i = 0; i < 7; i++) hits.push((await desk.login('public', 'owner1', 'a wrong made up passcode')).status);
  assert.ok(hits.includes(429), `the public door did not lock: ${hits}`);
  assert.deepEqual([(await desk.login('public', 'owner1')).status, (await desk.login('local', 'owner1')).status, (await desk.call('local', 'GET', '/api/board', { cookie: right.cookie })).status], [429, 200, 200]);
});
