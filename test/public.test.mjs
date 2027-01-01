// Seam: the public listener. Everything on it needs a signed-in person; the x-desk-user header the
// private listener trusts is ignored here, so nobody can claim to be someone else from outside.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { request } from 'node:http';
import { openPasscodes } from '../src/auth.mjs';
import * as configMod from '../src/config.mjs'; // T-0193: checkEmails, read as a namespace so a missing export fails one test, not the file
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
// T-0193: config, more passcodes (name -> passcode) and more server options are parameters; the defaults are the old desk.
async function publicDesk(t, config = CONFIG, more = {}, opts = {}) {
  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'desk-pass-')), 'passcodes.json'));
  passcodes.set('owner', 'correct horse battery');
  for (const [name, code] of Object.entries(more)) passcodes.set(name, code);
  const server = createDeskServer(openStore(':memory:', config), { publicMode: true, passcodes, ...opts });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const go = (path, opts = {}) => fetch(base + path, { redirect: 'manual', ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
  const login = (user, passcode) => go('/login', { method: 'POST', body: JSON.stringify({ user, passcode }) });
  return { go, login, server, port: server.address().port };
}

test('without signing in, the public board shows only the sign-in page and its data is refused', async (t) => {
  const d = await publicDesk(t);
  assert.equal((await d.go('/api/board')).status, 401);
  assert.equal((await d.go('/api/board', { headers: { 'x-desk-user': 'owner' } })).status, 401);
  const page = await d.go('/'); assert.equal(page.status, 302); assert.equal(page.headers.get('location'), '/login');
  assert.match(await (await d.go('/login')).text(), /<form/);
});

test('a wrong passcode is refused, and five wrong tries lock the address out for a while', async (t) => {
  const d = await publicDesk(t);
  assert.equal((await d.login('owner', 'nope')).status, 401);
  assert.equal((await d.login('manager', 'anything')).status, 401);
  for (let i = 0; i < 3; i++) await d.login('owner', 'nope');
  assert.equal((await d.login('owner', 'correct horse battery')).status, 429);
});

test('through the tunnel every visitor arrives from this machine, so the lockout follows the address the tunnel reports', async (t) => {
  const d = await publicDesk(t);
  const from = (ip) => ({ method: 'POST', headers: { 'cf-connecting-ip': ip }, body: JSON.stringify({ user: 'owner', passcode: 'nope' }) });
  for (let i = 0; i < 5; i++) await d.go('/login', from('198.51.100.7'));
  assert.equal((await d.go('/login', from('198.51.100.7'))).status, 429);
  const other = await d.go('/login', { method: 'POST', headers: { 'cf-connecting-ip': '203.0.113.9' }, body: JSON.stringify({ user: 'owner', passcode: 'correct horse battery' }) });
  assert.equal(other.status, 200);
});

test('the sign-in page names the board and logs out', async (t) => {
  const d = await publicDesk(t);
  const html = await (await d.go('/login')).text();
  assert.match(html, /<title>Dev-orch - sign in/); // T-0425 (plan 4b, public/login.html): the page names no house; config.title is its name
  const ok = await d.login('owner', 'correct horse battery'); const cookie = ok.headers.get('set-cookie').split(';')[0];
  const out = await d.go('/logout', { method: 'POST', headers: { cookie } });
  assert.equal(out.status, 200);
  assert.equal((await d.go('/api/board', { headers: { cookie } })).status, 401);
});

test('the right passcode gives a session cookie that opens the board as that person', async (t) => {
  const d = await publicDesk(t);
  const ok = await d.login('owner', 'correct horse battery');
  assert.equal(ok.status, 200);
  const cookie = ok.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Strict/);
  const board = await d.go('/api/board', { headers: { cookie: cookie.split(';')[0], 'x-desk-user': 'manager' } });
  assert.equal(board.status, 200); assert.equal((await board.json()).me, 'owner');
  const made = await d.go('/api/tickets', { method: 'POST', headers: { cookie: cookie.split(';')[0], 'x-desk-user': 'manager' },
    body: JSON.stringify({ version: 'V', category: 'C', feature: 'F', name: 'From the phone' }) });
  assert.equal((await made.json()).createdBy, 'owner');
  assert.equal((await d.go('/', { headers: { cookie: cookie.split(';')[0] } })).status, 200);
});

test('each board shows its own name on the sign-in page, made safe for the page', async (t) => {
  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'desk-pass-')), 'passcodes.json'));
  const server = createDeskServer(openStore(':memory:', { ...CONFIG, title: 'Personal <Desk>' }), { publicMode: true, passcodes });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const html = await (await fetch(`http://127.0.0.1:${server.address().port}/login`)).text();
  assert.match(html, /<title>Personal &lt;Desk&gt; - sign in/); assert.match(html, /<h1>Personal &lt;Desk&gt;<\/h1>/);
});

test('wrong tries sent all at once are still counted, so the lockout holds', async (t) => {
  const d = await publicDesk(t); let arrived = 0; d.server.on('request', () => arrived++);
  // Every try's headers reach the desk before any body does, the way a scripted attacker would send them.
  const body = JSON.stringify({ user: 'owner', passcode: 'nope-nope' });
  const tries = Array.from({ length: 20 }, () => {
    const req = request({ host: '127.0.0.1', port: d.port, method: 'POST', path: '/login', headers: { 'content-type': 'application/json', 'content-length': body.length } });
    const done = new Promise((resolve, reject) => { req.on('response', (res) => { res.resume(); resolve(res.statusCode); }); req.on('error', reject); });
    req.flushHeaders(); return { req, done };
  });
  while (arrived < 20) await new Promise((r) => setTimeout(r, 5));
  for (const { req } of tries) req.end(body);
  const locked = (await Promise.all(tries.map((x) => x.done))).filter((s) => s === 429).length;
  assert.equal(locked, 15, `${locked} of 20 were locked out; five wrong tries are allowed`);
});

test('an unknown name costs the same passcode work as a known one', async (t) => {
  const checked = [];
  const passcodes = { check: (user) => { checked.push(user); return false; }, has: () => false };
  const server = createDeskServer(openStore(':memory:', CONFIG), { publicMode: true, passcodes });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const res = await fetch(`http://127.0.0.1:${server.address().port}/login`, { method: 'POST', body: JSON.stringify({ user: 'nobody', passcode: 'x' }) });
  assert.equal(res.status, 401);
  assert.deepEqual(checked, ['nobody']);
});

test('a session ends when its person is taken off the user list or their passcode is changed', async (t) => {
  const config = { ...CONFIG, users: [...CONFIG.users, 'asha'] };
  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'desk-pass-')), 'passcodes.json'));
  passcodes.set('owner', 'correct horse battery'); passcodes.set('asha', 'another long passcode');
  const server = createDeskServer(openStore(':memory:', config), { publicMode: true, passcodes });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const cookieOf = async (user, passcode) => (await fetch(base + '/login', { method: 'POST', body: JSON.stringify({ user, passcode }) })).headers.get('set-cookie').split(';')[0];
  const board = async (cookie) => (await fetch(base + '/api/board', { headers: { cookie } })).status;
  const asha = await cookieOf('asha', 'another long passcode'); const owner = await cookieOf('owner', 'correct horse battery');
  assert.deepEqual([await board(asha), await board(owner)], [200, 200]);
  config.users.splice(config.users.indexOf('asha'), 1);
  assert.equal(await board(asha), 401);
  passcodes.set('owner', 'a brand new passcode');
  assert.equal(await board(owner), 401);
});

test('a sign-in body that is not an object is refused, not a crash', async (t) => {
  const d = await publicDesk(t);
  for (const body of ['null', '7', '"x"']) assert.equal((await d.go('/login', { method: 'POST', body })).status, 401, body);
});

test('a name that is a property of every object signs nobody in and breaks nothing', async (t) => {
  const d = await publicDesk(t);
  for (const user of ['__proto__', 'constructor', 'toString']) assert.equal((await d.login(user, 'x')).status, 401, user);
});

test('T-0033 adversarial: on the public listener a forged x-desk-user: manager cannot autofill or forge auto marks', async (t) => {
  const d = await publicDesk(t);
  const cookie = (await d.login('owner', 'correct horse battery')).headers.get('set-cookie').split(';')[0];
  const as = (path, method, body) => d.go(path, { method, body: JSON.stringify(body), headers: { cookie, 'x-desk-user': 'manager' } });
  const made = await (await as('/api/tickets', 'POST', { ownerWords: 'Simpler form', repo: 'dev-desk', fields: { auto: ['repo'] } })).json();
  assert.equal(made.createdBy, 'owner'); assert.deepEqual(made.fields.auto, ['name']);   // the header is ignored, the forged mark dropped
  const fill = await as(`/api/tickets/${made.key}/autofill`, 'POST', { repo: 'qserver' });
  assert.equal(fill.status, 403); assert.equal((await fill.json()).error, 'agent_only');
  const mark = await as(`/api/tickets/${made.key}`, 'PATCH', { fields: { auto: ['repo'] } });
  assert.equal(mark.status, 409);
  assert.equal((await (await as(`/api/tickets/${made.key}`, 'GET')).json()).repo, 'dev-desk');
});

// Δ 2026-12-12 (owner: public URL, grill Q6 "7 days"): the sign-in lasts as long as config public.sessionHours says.
test('the session length comes from sessionHours (owner 12-12: 7 days); 12 hours when unset', async (t) => {
  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'desk-pass-')), 'passcodes.json'));
  passcodes.set('owner', 'correct horse battery');
  const age = async (opts) => {
    const server = createDeskServer(openStore(':memory:', CONFIG), { publicMode: true, passcodes, ...opts });
    await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
    const res = await fetch(`http://127.0.0.1:${server.address().port}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: 'owner', passcode: 'correct horse battery' }) });
    return Number(/Max-Age=(\d+)/.exec(res.headers.get('set-cookie'))?.[1]);
  };
  assert.equal(await age({ sessionHours: 168 }), 168 * 3600);
  assert.equal(await age({}), 12 * 3600);
  assert.equal(await age({ sessionHours: 'x' }), 12 * 3600, 'a bad value falls back to 12 hours');
});

// EML-T1..T12 [sev:critical] Dev Desk T-0193: the public sign-in takes a person's email in the Name box.
// Owner words (2026-12-21, verbatim): "desk email login"; before: "<owner email> ... make it such that what I type becomes my password"
// Seam: POST /login on the public listener, the board payload, the config check and the server start.
// §1 T1-T3 the email signs in as the mapped name; §2 T4-T6 passcode work, non-persons, inherited keys;
// §3 T7-T8 lockout and Access follow the mapped name; §4 T9-T10 the config check, also at start;
// §5 T11-T12 the map stays off the board payload, the page says "Name or email".
const PASS = 'correct horse battery';
const EMAILS = { 'owner@example.com': 'owner' };
const ECONFIG = { ...CONFIG, emails: EMAILS };
const cookieOf = (res) => (res.headers.get('set-cookie') ?? '').split(';')[0];
async function fakeDesk(t, config, right = () => false) {
  const checked = [];
  const passcodes = { check: (user) => { checked.push(user); return right(user); }, has: () => false, stamp: () => 's' };
  const server = createDeskServer(openStore(':memory:', config), { publicMode: true, passcodes });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const login = (user) => fetch(`http://127.0.0.1:${server.address().port}/login`, { method: 'POST', body: JSON.stringify({ user, passcode: 'x' }) });
  return { checked, login };
}

test('EML-T1 an email with the right passcode signs in as the mapped person, with that person\'s rights', async (t) => {
  const config = { ...ECONFIG, users: [...CONFIG.users, 'asha'] };
  const d = await publicDesk(t, config, { asha: 'another long passcode' });
  const ok = await d.login('owner@example.com', PASS);
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('set-cookie'), /HttpOnly/);
  assert.deepEqual(await ok.json(), { user: 'owner' });
  const cookie = cookieOf(ok);
  const board = await d.go('/api/board', { headers: { cookie } });
  assert.equal(board.status, 200); assert.equal((await board.json()).me, 'owner');
  const made = await (await d.go('/api/tickets', { method: 'POST', headers: { cookie }, body: JSON.stringify({ version: 'V', category: 'C', feature: 'F', name: 'By email' }) })).json();
  assert.equal(made.createdBy, 'owner');
  // The owner-only call (the final branch is the owner's record): refused for a non-owner, passed for the email sign-in.
  const patch = (c) => d.go(`/api/tickets/${made.key}`, { method: 'PATCH', headers: { cookie: c }, body: JSON.stringify({ finalBranch: 'feature/by-email' }) });
  const no = await patch(cookieOf(await d.login('asha', 'another long passcode')));
  // Delta 2026-12-26 (T-0256): lead ruling, shown to the owner with question S1: a guest's change on a ticket he cannot see (no project) answers 404 like an unknown one. The owner_only refusal on a ticket he sees: GVW-T7 s4.
  assert.equal(no.status, 404); assert.equal((await no.json()).error, 'not_found');
  const yes = await patch(cookie);
  assert.equal(yes.status, 200); assert.equal((await yes.json()).finalBranch, 'feature/by-email');
});

test('EML-T2 an email is matched trimmed and in lower case; a plain name stays exact', async (t) => {
  const d = await publicDesk(t, ECONFIG);
  const ok = await d.login(' Owner@Example.COM ', PASS);
  assert.equal(ok.status, 200); assert.deepEqual(await ok.json(), { user: 'owner' });
  const spaced = await d.login('  owner@example.com', PASS);
  assert.equal(spaced.status, 200); assert.deepEqual(await spaced.json(), { user: 'owner' });
  const upper = await d.login('OWNER@EXAMPLE.COM', PASS);
  assert.equal(upper.status, 200); assert.deepEqual(await upper.json(), { user: 'owner' });
  assert.equal((await d.login('Owner', PASS)).status, 401);
  assert.equal((await d.login(' owner ', PASS)).status, 401);
});

test('EML-T3 an email with a wrong passcode gets the same refusal as a wrong name', async (t) => {
  const d = await publicDesk(t, ECONFIG);
  const res = await d.login('owner@example.com', 'nope');
  assert.equal(res.status, 401); assert.equal(res.headers.get('set-cookie'), null);
  assert.deepEqual(await res.json(), { error: 'bad_login', message: 'wrong name or passcode' });
});

test('EML-T4 one passcode check for each try: an unknown email as typed, a known email as its person', async (t) => {
  const unknown = await fakeDesk(t, ECONFIG);
  assert.equal((await unknown.login('Nobody@Example.com')).status, 401);
  assert.deepEqual(unknown.checked, ['Nobody@Example.com']);
  const known = await fakeDesk(t, ECONFIG);
  assert.equal((await known.login('owner@example.com')).status, 401);
  assert.deepEqual(known.checked, ['owner']);
});

test('EML-T5 an email that points at an agent or at a name off the user list signs nobody in', async (t) => {
  const config = { ...CONFIG, emails: { 'bot@example.com': 'manager', 'gone@example.com': 'asha' } };
  const d = await publicDesk(t, config, { manager: 'the manager passcode 1', asha: 'another long passcode' });
  for (const [email, code] of [['bot@example.com', 'the manager passcode 1'], ['gone@example.com', 'another long passcode']]) {
    const res = await d.login(email, code);
    assert.equal(res.status, 401, email); assert.equal(res.headers.get('set-cookie'), null, email);
  }
});

test('EML-T6 only the map\'s own keys count: __proto__, constructor and an inherited email map to nobody', async (t) => {
  const plain = await fakeDesk(t, ECONFIG);
  assert.equal((await plain.login('__proto__')).status, 401);
  assert.equal((await plain.login('constructor')).status, 401);
  assert.deepEqual(plain.checked, ['__proto__', 'constructor']);
  // An email that sits only on the map's prototype is not in the map (the case that needs hasOwn).
  const ghost = await fakeDesk(t, { ...CONFIG, emails: Object.create({ 'ghost@example.com': 'owner' }) }, (user) => user === 'owner');
  const res = await ghost.login('ghost@example.com');
  assert.equal(res.status, 401); assert.equal(res.headers.get('set-cookie'), null);
  assert.deepEqual(ghost.checked, ['ghost@example.com']);
});

test('EML-T7 five wrong tries by email lock the address out, alone or mixed with the name', async (t) => {
  const a = await publicDesk(t, ECONFIG);
  for (let i = 0; i < 5; i++) assert.equal((await a.login('owner@example.com', 'nope')).status, 401);
  assert.equal((await a.login('owner@example.com', PASS)).status, 429);
  const b = await publicDesk(t, ECONFIG);
  for (const user of ['owner', 'owner@example.com', 'owner', 'owner@example.com', 'owner']) assert.equal((await b.login(user, 'nope')).status, 401);
  assert.equal((await b.login('owner@example.com', PASS)).status, 429);
  assert.equal((await b.login('owner', PASS)).status, 429);
});

test('EML-T8 with Access on, the email sign-in must be the person the Access token names', async (t) => {
  const config = { ...ECONFIG, users: [...CONFIG.users, 'asha'] };
  const as = (user) => publicDesk(t, config, {}, { access: { verify: async () => ({ ok: true, user }) } });
  const same = await (await as('owner')).login('owner@example.com', PASS);
  assert.equal(same.status, 200); assert.deepEqual(await same.json(), { user: 'owner' });
  const other = await (await as('asha')).login('owner@example.com', PASS);
  assert.equal(other.status, 401); assert.equal(other.headers.get('set-cookie'), null);
});

test('EML-T9 checkEmails passes a good map and names the emails key for each bad one', () => {
  const base = { users: ['owner', 'asha', 'manager'], owners: ['owner'], agents: ['manager'] };
  const run = (emails, over = {}) => configMod.checkEmails({ ...base, ...over, ...(emails === undefined ? {} : { emails }) });
  run(undefined); run({}); run({ 'owner@example.com': 'owner', 'asha@example.org': 'asha' });
  configMod.checkEmails({ users: ['owner'], emails: { 'owner@example.com': 'owner' } }); // no agents key is fine
  const bad = { code: 'bad_config', message: /^config key emails must / };
  assert.throws(() => run(['owner@example.com']), bad, 'a list');
  assert.throws(() => run(null), bad, 'null');
  assert.throws(() => run('owner@example.com'), bad, 'text');
  assert.throws(() => run({ 'Owner@example.com': 'owner' }), bad, 'mixed-case key');
  assert.throws(() => run({ ' owner@example.com': 'owner' }), bad, 'outer-space key');
  assert.throws(() => run({ 'owner.example.com': 'owner' }), bad, 'key without @');
  assert.throws(() => run({ 'a@b': 'owner' }, { users: ['owner', 'a@b'] }), bad, 'key that is also a user name');
  assert.throws(() => run({ 'owner@example.com': 7 }, { users: ['owner', 7] }), bad, 'non-string value');
  assert.throws(() => run({ 'owner@example.com': 'nobody' }), bad, 'value not in users');
  assert.throws(() => run({ 'bot@example.com': 'manager' }), bad, 'value that is an agent');
  assert.throws(() => configMod.checkEmails({ emails: { 'owner@example.com': 'owner' } }), bad, 'no users list');
  assert.throws(() => run({ 'owner@example.com': 'owner' }, { users: 'owner' }), bad, 'users not a list');
  assert.throws(() => run({ 'owner@example.com': 'owner' }, { agents: 'manager' }), bad, 'agents not a list');
  // validateConfig runs the same check
  const full = configMod.applyDefaults({ ...base, emails: { 'Owner@example.com': 'owner' } });
  assert.throws(() => configMod.validateConfig(full), bad);
});

test('EML-T10 the server refuses to start on a bad emails map', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-eml-')); const file = join(dir, 'config.json');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(file, JSON.stringify({ ...CONFIG, emails: { 'Owner@Example.com': 'owner' } }));
  const serverFile = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'src', 'server.mjs');
  // Only these five names: a spread process.env could carry DESK_DB or DESK_USAGE_ENV into the child.
  const env = { PATH: process.env.PATH, HOME: dir, DESK_HOME: join(dir, 'board'), DESK_CONFIG: file, DESK_PORT: '0' };
  const run = spawnSync(process.execPath, ['--no-warnings', serverFile], { env, timeout: 30000, encoding: 'utf8' });
  assert.equal(run.status, 1, `status ${run.status}, signal ${run.signal}: ${run.stderr}`);
  assert.equal(run.signal, null);
  assert.match(run.stderr, /config key emails/);
  // the check runs before any folder: the board folder (DESK_HOME, made by the pause-folder mkdir) is not there
  assert.equal(existsSync(join(dir, 'board')), false);
});

test('EML-T11 the board payload carries no emails map; the sign-in still reads it', async (t) => {
  const d = await publicDesk(t, { ...ECONFIG, title: 'Email Desk' });
  const cookie = cookieOf(await d.login('owner@example.com', PASS));
  const body = await (await d.go('/api/board', { headers: { cookie } })).json();
  assert.equal('emails' in body.config, false);
  assert.equal(JSON.stringify(body).includes('owner@example.com'), false);
  assert.equal(body.config.title, 'Email Desk'); assert.deepEqual(body.config.owners, ['owner']);
  assert.deepEqual(body.config.users, ['owner', 'manager']);
  assert.equal((await d.login('owner@example.com', PASS)).status, 200);
});

test('EML-T12 the sign-in page asks for a name or an email', async (t) => {
  const d = await publicDesk(t);
  const html = await (await d.go('/login')).text();
  assert.match(html, /<label for="u">Name or email<\/label>/);
  assert.match(html, /Enter your name or email and passcode\./);
  assert.match(html, /<input id="u" autocomplete="username"/);
  assert.doesNotMatch(html, /type="email"/);
});
