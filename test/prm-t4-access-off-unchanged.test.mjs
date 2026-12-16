// PRM-T4 [sev:high] Dev Desk T-0128: access off (null) leaves both listeners exactly as today; the local listener never reads the token.
// Owner words (2026-12-13, verbatim): "deploy dev dash onto public URL ... We should be able to give prompt for this particular window from there."
// §1 access null, public: a junk cf-access-jwt-assertion header changes nothing (sign-in page, 401, login, session).
// §2 local listener: no token needed and the header is ignored, with access null and with an access object handed in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';
import { send, makeAccess } from './fixtures/prompt-desk.mjs';

const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const JUNK = { 'cf-access-jwt-assertion': 'junk.junk.junk', 'content-type': 'application/json' };
async function start(t, opts) {
  const server = createDeskServer(openStore(':memory:', CONFIG), opts);
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  return server.address().port;
}
const passcodes = () => { const p = openPasscodes(join(mkdtempSync(join(tmpdir(), 'desk-pass-')), 'passcodes.json')); p.set('owner', 'correct horse battery'); return p; };

test('PRM-T4 §1 access null: the public listener answers as today with a junk token header', async (t) => {
  const port = await start(t, { publicMode: true, passcodes: passcodes(), access: null });
  const page = await send(port, { path: '/', headers: JUNK }); assert.equal(page.status, 302); assert.equal(page.headers.location, '/login');
  assert.equal((await send(port, { path: '/login', headers: JUNK })).status, 200);
  assert.equal((await send(port, { path: '/api/board', headers: JUNK })).status, 401);
  assert.equal((await send(port, { method: 'POST', path: '/login', headers: JUNK, body: { user: 'owner', passcode: 'nope' } })).status, 401);
  const ok = await send(port, { method: 'POST', path: '/login', headers: JUNK, body: { user: 'owner', passcode: 'correct horse battery' } });
  assert.equal(ok.status, 200);
  const board = await send(port, { path: '/api/board', headers: { ...JUNK, cookie: ok.headers['set-cookie'][0].split(';')[0] } });
  assert.equal(board.status, 200); assert.equal(board.json.me, 'owner');
});

test('PRM-T4 §1 access omitted: same as null, and a login as anyone with the right passcode still works (no binding to a token)', async (t) => {
  const port = await start(t, { publicMode: true, passcodes: passcodes() });
  const ok = await send(port, { method: 'POST', path: '/login', headers: {}, body: { user: 'owner', passcode: 'correct horse battery' } });
  assert.equal(ok.status, 200);
});

test('PRM-T4 §2 the local listener needs no token and ignores the header', async (t) => {
  const port = await start(t, {});
  const r = await send(port, { path: '/api/board', headers: { 'x-desk-user': 'manager', ...JUNK } }); assert.equal(r.status, 200);
  assert.equal((await send(port, { path: '/api/board', headers: { 'x-desk-user': 'manager' } })).status, 200);
});

test('PRM-T4 §2 the local listener ignores an access object too: no token, a junk token, still 200', async (t) => {
  const { access, fetchJson } = await makeAccess();
  const port = await start(t, { access });
  assert.equal((await send(port, { path: '/api/board', headers: { 'x-desk-user': 'manager' } })).status, 200);
  assert.equal((await send(port, { path: '/api/board', headers: { 'x-desk-user': 'manager', ...JUNK } })).status, 200);
  assert.equal(fetchJson.calls.length, 0, 'the local listener never fetches certs');
});
