// APP-T3 [sev:critical] who gets the 5 addresses, and who does not (T-0446)
// Owner words (voice, 2 January 2027): "like an internal app that can open? Prefer to have an internal app rather than having a dedicated page, but anything works fine in public and private URL both."
// §1 (as before, green today) signed out: `/`, `/board.css`, `/apple-touch-icon.png` go 302 to /login on the public door and on the local door with sign-in on; /api/board is 401.
// §2 (as before, green today) never 200: /app-64.png, /app-192.png/, /app.webmanifest.bak, POST and HEAD of a list path.
// §3 the 5 addresses are 200 signed out on the local door (sign-in off and on) and on the public door (sign-in off and on).
// §4 Access on: no assertion = 403 access_required on all 5 and no title in the body; a good assertion and no session = 200.
// §5 (as before, green today; it turns red only if the new line sits above the Host check) local door, Host other.example.test: 403 bad_host on all 5.
// §6 APP_PATHS, has() of openApp.
// §7 decide() of src/signin-roles.mjs: nobody is ok for the 5 on both doors; /app-64.png is 401.
// Mutants: the public line above the Access block; the local line above the Host check; the icon rule widened to app-.*; has true for HEAD.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fourDesks, KINDS, PATHS, PUB } from './helpers/app-kit.mjs';
import { decide } from '../src/signin-roles.mjs';

const SECRET_TITLE = 'Zed Quux Harbour';
const CLOSED = ['public-off', 'public-on', 'local-on'];

test('APP-T3 s1 as before: signed out, the page files go to /login', async (t) => {
  const d = await fourDesks(t, { title: SECRET_TITLE });
  for (const kind of CLOSED) for (const path of ['/', '/board.css', '/apple-touch-icon.png']) {
    const r = await d[kind].get(path);
    assert.equal(r.status, 302, `${kind} ${path}: status`); assert.match(r.headers.location ?? '', /^\/login/, `${kind} ${path}: location`);
  }
  for (const kind of CLOSED) assert.equal((await d[kind].get('/api/board')).status, 401, `${kind}: /api/board`);
});

test('APP-T3 s2 as before: never 200', async (t) => {
  const d = await fourDesks(t, { title: SECRET_TITLE });
  for (const kind of KINDS) {
    for (const path of ['/app-64.png', '/app-192.png/', '/app.webmanifest.bak']) assert.notEqual((await d[kind].get(path)).status, 200, `${kind} GET ${path}`);
    for (const path of PATHS) {
      assert.notEqual((await d[kind].ask('POST', path)).status, 200, `${kind} POST ${path}`);
      assert.notEqual((await d[kind].ask('HEAD', path)).status, 200, `${kind} HEAD ${path}`);
    }
  }
});

test('APP-T3 s3 the 5 addresses answer 200 to anybody who passes the door', async (t) => {
  const d = await fourDesks(t, { title: SECRET_TITLE });
  for (const kind of KINDS) for (const path of PATHS) {
    const r = await d[kind].get(path);
    assert.equal(r.status, 200, `${kind} ${path}`);
    assert.match(r.headers['content-type'], path.endsWith('.png') ? /^image\/png$/ : /^application\/manifest\+json/, `${kind} ${path}: type`);
  }
});

test('APP-T3 s4 Access on: no assertion is 403 and says no title; a good assertion is 200', async (t) => {
  const refuse = { verify: async () => { return { ok: false, reason: 'no_assertion' }; } };
  const closed = await fourDesks(t, { title: SECRET_TITLE, access: refuse });
  for (const kind of ['public-off', 'public-on']) for (const path of PATHS) {
    const r = await closed[kind].get(path);
    assert.equal(r.status, 403, `${kind} ${path}: status`); assert.deepEqual(JSON.parse(r.text), { error: 'access_required' }, `${kind} ${path}: body`);
    assert.ok(!r.text.includes(SECRET_TITLE) && !r.text.includes('Zed'), `${kind} ${path}: no title in the body`);
  }
  const open = await fourDesks(t, { title: SECRET_TITLE, access: { verify: async () => ({ ok: true, user: 'person@example.test' }) } });
  for (const kind of ['public-off', 'public-on']) for (const path of PATHS) assert.equal((await open[kind].get(path, { 'cf-access-jwt-assertion': 'made-up' })).status, 200, `${kind} ${path}: good assertion, no session`);
});

test('APP-T3 s5 the local door answers only its own Host', async (t) => {
  const d = await fourDesks(t, { title: SECRET_TITLE });
  for (const kind of ['local-off', 'local-on']) for (const path of PATHS) {
    const r = await d[kind].get(path, { host: 'other.example.test' });
    assert.equal(r.status, 403, `${kind} ${path}: wrong Host`); assert.ok(!r.text.includes('Zed'), `${kind} ${path}: no title`);
    assert.equal(JSON.parse(r.text).error, 'bad_host', `${kind} ${path}: bad_host`);
  }
});

test('APP-T3 s6 APP_PATHS and has()', async () => {
  const M = await import('../src/app-install.mjs');
  assert.deepEqual(M.APP_PATHS, PATHS); assert.ok(Object.isFrozen(M.APP_PATHS), 'APP_PATHS is frozen');
  const app = M.openApp({ config: { title: SECRET_TITLE }, publicDir: PUB });
  for (const p of PATHS) {
    assert.equal(app.has('GET', p), true, `GET ${p}`);
    for (const m of ['HEAD', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'get']) assert.equal(app.has(m, p), false, `${m} ${p}`);
    assert.equal(app.has('GET', `${p}?x=1`), false, `query is part of the path: ${p}`); assert.equal(app.has('GET', `${p}/`), false, `${p}/`);
  }
  for (const p of ['/app-64.png', '/app.webmanifest.bak', '/app-192.pngx', '/x/app-192.png', '/', '']) assert.equal(app.has('GET', p), false, `GET ${p}`);
});

test('APP-T3 s7 the rules of the sign-in: the 5 are own, both doors', () => {
  for (const publicMode of [false, true]) {
    for (const path of PATHS) { const r = decide({ kind: null, method: 'GET', path, publicMode }); assert.equal(r.ok, true, `nobody ${path} publicMode ${publicMode}`); }
    for (const path of ['/app-64.png', '/app-192.png/', '/app.webmanifest.bak']) {
      const r = decide({ kind: null, method: 'GET', path, publicMode }); assert.equal(r.ok, false, `nobody ${path}`); assert.equal(r.status, 401, `${path}: 401`);
    }
    for (const path of PATHS) assert.equal(decide({ kind: null, method: 'POST', path, publicMode }).ok, false, `nobody POST ${path}`);
  }
});
