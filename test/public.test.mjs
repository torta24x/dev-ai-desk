// Seam: the public listener. Everything on it needs a signed-in person; the x-desk-user header the
// private listener trusts is ignored here, so nobody can claim to be someone else from outside.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { request } from 'node:http';
import { openPasscodes } from '../src/auth.mjs';

const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
async function publicDesk(t) {
  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'desk-pass-')), 'passcodes.json'));
  passcodes.set('owner', 'correct horse battery');
  const server = createDeskServer(openStore(':memory:', CONFIG), { publicMode: true, passcodes });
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
  assert.match(html, /<title>Maple Dev Desk/);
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
  const tries = Array.from({ length: 20 }, () => {
    const req = request({ host: '127.0.0.1', port: d.port, method: 'POST', path: '/login', headers: { 'content-type': 'application/json', 'content-length': 40 } });
    const done = new Promise((resolve, reject) => { req.on('response', (res) => { res.resume(); resolve(res.statusCode); }); req.on('error', reject); });
    req.flushHeaders(); return { req, done };
  });
  while (arrived < 20) await new Promise((r) => setTimeout(r, 5));
  for (const { req } of tries) req.end(JSON.stringify({ user: 'owner', passcode: 'nope-nope' }));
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
