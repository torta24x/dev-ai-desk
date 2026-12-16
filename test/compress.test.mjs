// DDI-T7 [sev:high] Dev Desk T-0099 (W2 wire): answers go gzipped, and a repeat GET with nothing changed is a 304 with no body.
// Owner words (2026-12-06, verbatim): "that's going to be getting slower."
// Seam: createDeskServer over real HTTP (node:http, so the test sets accept-encoding itself), both listeners.
// §1 gzip when asked, plain when not, no-store kept, vary names accept-encoding
// §2 the ETag leaves out at and collector, so two unchanged /api/flow answers carry the same one; if-none-match gives 304, empty
// §3 a changed board gives 200 and a new ETag; another user gets a 304 only when the body is the same
// §4 the public listener does the same; a refusal never carries an ETag
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { gunzipSync } from 'node:zlib';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';

const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const ASK = (n) => ({ version: 'Release 2026-12', category: 'Dev Desk', feature: 'Wire', name: `Ticket ${n}`, ownerWords: `words for ticket ${n}` });

const raw = (port, method, path, headers = {}, body) => new Promise((resolve, reject) => {
  const req = request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
    const chunks = []; res.on('data', (c) => chunks.push(c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, buf: Buffer.concat(chunks) }));
  });
  req.on('error', reject); if (body) req.write(body); req.end();
});
const json = (r) => JSON.parse((r.headers['content-encoding'] === 'gzip' ? gunzipSync(r.buf) : r.buf).toString('utf8'));

async function localDesk(t, tickets = 12) {
  const store = openStore(':memory:', CONFIG);
  for (let i = 1; i <= tickets; i++) store.createTicket(ASK(i), 'owner');
  let runs = 0; // the collector's status moves on every answer, as the live one does
  const server = createDeskServer(store, { flow: { status: () => ({ runs: ++runs, lastRunAt: Date.now() }) } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const port = server.address().port;
  return { store, port, get: (path, user = 'manager', headers = {}) => raw(port, 'GET', path, { 'x-desk-user': user, ...headers }) };
}

test('DDI-T7 §1 a JSON answer is gzipped when the request accepts it, plain when not, and stays no-store', async (t) => {
  const d = await localDesk(t);
  const zipped = await d.get('/api/board', 'manager', { 'accept-encoding': 'gzip, deflate, br' });
  const plain = await d.get('/api/board');
  assert.equal(zipped.status, 200); assert.equal(plain.status, 200);
  assert.equal(zipped.headers['content-encoding'], 'gzip');
  assert.equal(plain.headers['content-encoding'], undefined);
  assert.deepEqual(json(zipped), json(plain));
  assert.ok(zipped.buf.length < plain.buf.length / 2, `gzip ${zipped.buf.length} of ${plain.buf.length} bytes`);
  for (const r of [zipped, plain]) { assert.equal(r.headers['cache-control'], 'no-store'); assert.match(r.headers.vary ?? '', /accept-encoding/i); }
  const js = await raw(d.port, 'GET', '/flow.js', { 'accept-encoding': 'gzip' });
  assert.equal(js.status, 200); assert.equal(js.headers['content-encoding'], 'gzip'); assert.match(gunzipSync(js.buf).toString('utf8'), /function/);
  const page = await raw(d.port, 'GET', '/', { 'accept-encoding': 'gzip' });
  assert.equal(page.headers['content-encoding'], 'gzip'); assert.match(gunzipSync(page.buf).toString('utf8'), /<html/);
  const small = await d.get('/api/people', 'manager', { 'accept-encoding': 'gzip' }); // under 1 KB: not worth a gzip
  assert.equal(small.headers['content-encoding'], undefined); assert.deepEqual(json(small).users, ['owner']);
});

test('DDI-T7 §2 two unchanged /api/flow answers carry one ETag (at and collector left out); if-none-match gives 304 and no body', async (t) => {
  const d = await localDesk(t);
  const a = await d.get('/api/flow'); await new Promise((r) => setTimeout(r, 1000)); const b = await d.get('/api/flow');
  assert.notEqual(json(a).at, json(b).at); assert.notDeepEqual(json(a).collector, json(b).collector);
  assert.ok(a.headers.etag, 'no ETag on /api/flow'); assert.equal(a.headers.etag, b.headers.etag);
  const again = await d.get('/api/flow', 'manager', { 'if-none-match': a.headers.etag, 'accept-encoding': 'gzip' });
  assert.equal(again.status, 304); assert.equal(again.buf.length, 0); assert.equal(again.headers.etag, a.headers.etag);
  assert.equal(again.headers['cache-control'], 'no-store');
  for (const path of ['/api/board', '/api/flow/agents?state=all&window=2h', '/api/flow/tasks', '/api/flow/usage']) {
    const one = await d.get(path); const two = await d.get(path, 'manager', { 'if-none-match': one.headers.etag });
    assert.ok(one.headers.etag, `no ETag on ${path}`); assert.equal(two.status, 304, path);
  }
  const unrelated = await d.get('/api/activity'); assert.equal(unrelated.headers.etag, undefined, 'only the polled reads carry an ETag');
  assert.equal((await d.get('/api/flow', 'manager', { 'if-none-match': 'W/"something-else"' })).status, 200);
});

test('DDI-T7 §3 a changed board gives 200 and a new ETag; another user gets a 304 only when the body is the same', async (t) => {
  const d = await localDesk(t);
  const first = await d.get('/api/board');
  d.store.createTicket(ASK(99), 'owner');
  const changed = await d.get('/api/board', 'manager', { 'if-none-match': first.headers.etag });
  assert.equal(changed.status, 200); assert.notEqual(changed.headers.etag, first.headers.etag);
  assert.ok(json(changed).tickets.some((x) => x.name === 'Ticket 99'));
  const other = await d.get('/api/board', 'owner', { 'if-none-match': changed.headers.etag }); // same body for every local user
  assert.equal(other.status, 304);
});

test('DDI-T7 §4 the public listener gzips and answers 304 too; a refusal never carries an ETag', async (t) => {
  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'desk-wire-')), 'passcodes.json'));
  passcodes.set('owner', 'correct horse battery');
  const store = openStore(':memory:', CONFIG); for (let i = 1; i <= 12; i++) store.createTicket(ASK(i), 'owner');
  const server = createDeskServer(store, { publicMode: true, passcodes });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const port = server.address().port;
  const login = await raw(port, 'POST', '/login', { 'content-type': 'application/json' }, JSON.stringify({ user: 'owner', passcode: 'correct horse battery' }));
  const cookie = login.headers['set-cookie'][0].split(';')[0];
  const a = await raw(port, 'GET', '/api/board', { cookie, 'accept-encoding': 'gzip' });
  assert.equal(a.status, 200); assert.equal(a.headers['content-encoding'], 'gzip'); assert.equal(json(a).me, 'owner'); assert.ok(a.headers.etag);
  const b = await raw(port, 'GET', '/api/board', { cookie, 'if-none-match': a.headers.etag });
  assert.equal(b.status, 304); assert.equal(b.buf.length, 0);
  const out = await raw(port, 'GET', '/api/board', {}); assert.equal(out.status, 401); assert.equal(out.headers.etag, undefined);
  const d = await localDesk(t);
  const refused = await d.get('/api/board', 'stranger'); assert.equal(refused.status, 403); assert.equal(refused.headers.etag, undefined);
  const missing = await d.get('/api/flow/agents/nobody'); assert.equal(missing.status, 404); assert.equal(missing.headers.etag, undefined);
});
