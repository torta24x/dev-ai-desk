// PRM-T3 [sev:critical] Dev Desk T-0128: the public listener with access on: nothing is answered without a valid Access token.
// Owner words (2026-12-13, verbatim): "deploy dev dash onto public URL ... We should be able to give prompt for this particular window from there."
// §1 no / bad-signature / wrong-aud / expired / wrong-email token: 403 access_required, the same body, never a 302, on every path.
// §2 a request that did not come from this machine's loopback is refused first.
// §3 a valid token with no session keeps today's flow; token + passcode opens the board.
// §4 the session is bound to the token's person (login as another person, session with another person's token).
// §5 refusal reasons reach the console as codes only, at most one line per reason per 60 s.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';
import { NOW, claims, sign, countingFetch, jwks } from './fixtures/fake-access.mjs';
import { send, makeAccess, emailOf, PASS } from './fixtures/prompt-desk.mjs';

const CONFIG = { users: ['owner', 'amrit', 'manager'], owners: ['owner', 'amrit'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const SEC = Math.floor(NOW / 1000);
const HDR = 'cf-access-jwt-assertion';

async function desk(t) {
  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'desk-gate-')), 'passcodes.json'));
  passcodes.set('owner', PASS('owner')); passcodes.set('amrit', PASS('amrit'));
  const { access, fetchJson } = await makeAccess({ fetchJson: countingFetch(() => jwks('k1')) });
  const server = createDeskServer(openStore(':memory:', CONFIG), { publicMode: true, passcodes, access });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const port = server.address().port;
  const jwt = (u, over = {}) => sign(claims({ email: emailOf(u), ...over }));
  const go = (method, path, { token, cookie, body } = {}) => send(port, { method, path, body, headers: { 'content-type': 'application/json', ...(token ? { [HDR]: token } : {}), ...(cookie ? { cookie } : {}) } });
  const login = async (user, token = jwt(user), passcode = PASS(user)) => go('POST', '/login', { token, body: { user, passcode } });
  const cookieOf = (r) => (r.headers['set-cookie'] ?? [''])[0].split(';')[0];
  return { server, port, jwt, go, login, cookieOf, fetchJson };
}

const PATHS = [['GET', '/'], ['GET', '/login'], ['POST', '/login'], ['POST', '/logout'], ['GET', '/api/board'], ['GET', '/tabs.js'], ['GET', '/api/prompts']];

test('PRM-T3 §1 without a valid token every path answers 403 access_required with one identical body, never a redirect', async (t) => {
  const d = await desk(t);
  const bad = {
    'no token': undefined,
    'junk token': 'not-a-token',
    'bad signature': sign(claims({ email: emailOf('owner') }), { key: 'other' }),
    'wrong aud': d.jwt('owner', { aud: ['someone-else'] }),
    'expired': d.jwt('owner', { exp: SEC - 30 }),
    'wrong email': d.jwt('owner', { email: 'stranger@example.test' }),
    'wrong alg': sign(claims({ email: emailOf('owner') }), { alg: 'HS256' }),
  };
  const bodies = new Set();
  for (const [name, token] of Object.entries(bad)) {
    for (const [method, path] of PATHS) {
      const r = await d.go(method, path, { token, body: method === 'POST' ? { user: 'owner', passcode: PASS('owner') } : undefined });
      assert.equal(r.status, 403, `${name} ${method} ${path}`); assert.deepEqual(r.json, { error: 'access_required' }, `${name} ${method} ${path}`);
      assert.equal(r.headers.location, undefined, `${name} ${method} ${path}: never a redirect`); bodies.add(r.text);
    }
  }
  assert.equal(bodies.size, 1, 'one identical body for every reason and path');
});

test('PRM-T3 §1 a good passcode and a good cookie do not help without the token', async (t) => {
  const d = await desk(t);
  const ok = await d.login('owner'); assert.equal(ok.status, 200); const cookie = d.cookieOf(ok);
  assert.equal((await d.go('GET', '/api/board', { cookie })).status, 403);
  assert.equal((await d.go('GET', '/api/board', { cookie, token: d.jwt('owner') })).status, 200);
});

test('PRM-T3 §1 the x-desk-user header still opens nothing, with or without a token', async (t) => {
  const d = await desk(t);
  const r = await send(d.port, { path: '/api/board', headers: { 'x-desk-user': 'owner', [HDR]: d.jwt('owner') } });
  assert.equal(r.status, 401);
});

test('PRM-T3 §3 a valid token and no session: GET / goes to /login, GET /login is the login page', async (t) => {
  const d = await desk(t); const token = d.jwt('owner');
  const home = await d.go('GET', '/', { token }); assert.equal(home.status, 302); assert.equal(home.headers.location, '/login');
  const page = await d.go('GET', '/login', { token }); assert.equal(page.status, 200); assert.match(page.text, /<form/);
  assert.equal((await d.go('GET', '/api/board', { token })).status, 401);
});

test('PRM-T3 §3 token + passcode opens the board as that person', async (t) => {
  const d = await desk(t); const token = d.jwt('owner');
  const ok = await d.login('owner', token); assert.equal(ok.status, 200);
  const board = await d.go('GET', '/api/board', { token, cookie: d.cookieOf(ok) });
  assert.equal(board.status, 200); assert.equal(board.json.me, 'owner');
  assert.equal((await d.go('GET', '/', { token, cookie: d.cookieOf(ok) })).status, 200);
  assert.equal((await d.go('GET', '/tabs.js', { token, cookie: d.cookieOf(ok) })).status, 200);
});

test('PRM-T3 §4 POST /login as another person than the token names is 401 bad_login, even with the right passcode', async (t) => {
  const d = await desk(t);
  const r = await d.login('amrit', d.jwt('owner'), PASS('amrit'));
  assert.equal(r.status, 401); assert.equal(r.json.error, 'bad_login'); assert.equal(r.headers['set-cookie'], undefined);
});

test('PRM-T3 §4 the mismatch counts toward the lockout as a wrong passcode does', async (t) => {
  const d = await desk(t);
  for (let i = 0; i < 5; i++) await d.login('amrit', d.jwt('owner'), PASS('amrit'));
  assert.equal((await d.login('owner')).status, 429);
});

test('PRM-T3 §4 a session of person A used with the token of person B is signed out: 401 on /api, 302 on pages', async (t) => {
  const d = await desk(t);
  const a = await d.login('owner'); const cookie = d.cookieOf(a); assert.equal(a.status, 200);
  const b = d.jwt('amrit');
  assert.equal((await d.go('GET', '/api/board', { token: b, cookie })).status, 401);
  const page = await d.go('GET', '/', { token: b, cookie }); assert.equal(page.status, 302); assert.equal(page.headers.location, '/login');
  assert.equal((await d.go('GET', '/api/board', { token: d.jwt('owner'), cookie })).status, 200, 'the same cookie with its own person is fine');
});

// A request that did not arrive from this machine's loopback, with a perfectly valid token and a valid session cookie.
function fake(remoteAddress, headers, method = 'GET', url = '/') {
  const req = Object.assign(new EventEmitter(), { method, url, headers, socket: { remoteAddress }, connection: { remoteAddress } });
  req[Symbol.asyncIterator] = async function* () { /* no body */ };
  const done = new Promise((resolve) => {
    const res = Object.assign(new EventEmitter(), { statusCode: 200, headers: {}, body: '', headersSent: false,
      setHeader(k, v) { res.headers[k.toLowerCase()] = v; }, getHeader(k) { return res.headers[k.toLowerCase()]; }, removeHeader() {},
      writeHead(code, h = {}) { res.statusCode = code; for (const [k, v] of Object.entries(h)) res.headers[k.toLowerCase()] = v; res.headersSent = true; return res; },
      write(c) { res.body += c; return true; }, end(c) { if (c) res.body += c; resolve(res); return res; } });
    req.res = res;
  });
  return { req, res: req.res, done };
}

test('PRM-T3 §2 a request from a non-loopback address is 403 access_required first, even with a valid token; loopback forms pass', async (t) => {
  const d = await desk(t); const token = d.jwt('owner');
  const outside = fake('192.0.2.10', { [HDR]: token, host: 'desk.example.test' });
  d.server.emit('request', outside.req, outside.res); const res = await outside.done;
  assert.equal(res.statusCode, 403); assert.deepEqual(JSON.parse(res.body), { error: 'access_required' }); assert.equal(res.headers.location, undefined);
  for (const addr of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
    const inside = fake(addr, { [HDR]: token, host: 'desk.example.test' });
    d.server.emit('request', inside.req, inside.res); const ok = await inside.done;
    assert.equal(ok.statusCode, 302, addr); assert.equal(ok.headers.location, '/login', addr);
  }
});

test('PRM-T3 §2 non-loopback is refused for every path, including the ones that need no session', async (t) => {
  const d = await desk(t); const token = d.jwt('owner');
  for (const [method, path] of PATHS) {
    const x = fake('198.51.100.5', { [HDR]: token, host: 'desk.example.test', 'content-type': 'application/json' }, method, path);
    d.server.emit('request', x.req, x.res); const res = await x.done;
    assert.equal(res.statusCode, 403, `${method} ${path}`); assert.deepEqual(JSON.parse(res.body), { error: 'access_required' });
  }
});

test('PRM-T3 §5 a refusal logs its reason as a code, never the token, and at most one line per reason per 60 s', async (t) => {
  const lines = []; for (const m of ['log', 'warn', 'error', 'info', 'debug']) t.mock.method(console, m, (...a) => lines.push(a.join(' ')));
  const d = await desk(t); const secretish = sign(claims({ email: 'stranger@example.test' }));
  for (let i = 0; i < 6; i++) await d.go('GET', '/', { token: secretish });
  for (let i = 0; i < 6; i++) await d.go('GET', '/');
  const text = lines.join('\n');
  assert.ok(!text.includes(secretish) && !text.includes(secretish.split('.')[1]), 'no token text in any console line');
  assert.ok(lines.filter((l) => l.includes('bad_email')).length <= 1, 'bad_email at most once');
  assert.ok(lines.filter((l) => l.includes('no_token')).length <= 1, 'no_token at most once');
});
