// PSE-T10 [sev:high] Dev Desk T-0237: a board whose tickets hold pictures as text does not hold the desk over 100 ms.
// Owner words: none (a session finding: since 28 Dec tickets keep 4 MB of pictures in their fields, and each GET /api/board held the desk 155 to 190 ms).
// §1 CPU time of the desk's own thread: the longest stretch without a yield is 100 ms or less, for a full answer and for a 304
// §2 the answer is the same as before: the same tag as etagFor gives, packed and plain hold the same text, the tag brings a 304
// §3 a round of the collector lets the loop turn between the ticket list and its sweep
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startText } from './helpers/start-text.mjs'; // 2027-01-01 (T-0425): the start lies in server.mjs and in the modules
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { gunzipSync } from 'node:zlib';
import { etagFor } from '../src/compress.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';
import { CONFIG } from './fixtures/pse/flow-rows.mjs';

const MAX = 100, TICKETS = 40, PICTURE = 150_000; // 40 x 200,000 letters = 8 MB of base64
let server, get;
before(async () => {
  const store = openStore(':memory:', { ...CONFIG, maxBuilding: 999, similarAt: 1 });
  for (let i = 0; i < TICKETS; i++) { const t = store.createTicket({ version: 'zz', category: 'zz', feature: `zz-${i}`, name: `Made-up ticket ${i}`, ownerWords: `words ${i}` }, 'manager');
    store.update(t.key, { fields: { screenshots: [`data:image/png;base64,${randomBytes(PICTURE).toString('base64')}`] } }, 'manager'); }
  server = createDeskServer(store); await new Promise((r) => server.listen(0, '127.0.0.1', r));
  get = (headers = {}) => new Promise((ok, bad) => { const q = request({ host: '127.0.0.1', port: server.address().port, path: '/api/board', agent: false, headers: { 'x-desk-user': 'manager', ...headers } }, (a) => { const parts = []; a.on('data', (c) => parts.push(c)); a.on('end', () => ok({ status: a.statusCode, headers: a.headers, parts })); a.on('error', bad); }); q.on('error', bad); q.end(); });
});
after(() => { server?.closeAllConnections(); server?.close(); });

async function longestCpu(fn) {
  const cpu = () => { const u = process.threadCpuUsage(); return (u.user + u.system) / 1000; };
  let max = 0, over = false, last = cpu(); const beat = () => { const t = cpu(); if (t - last > max) max = t - last; last = t; if (!over) setImmediate(beat); }; setImmediate(beat);
  try { await fn(); await new Promise((r) => setImmediate(r)); } finally { over = true; } const t = cpu(); return Math.max(max, t - last);
}
const cost = async (fn) => { let least = Infinity; for (let i = 0; i < 3 || (least > MAX && i < 10); i++) least = Math.min(least, await longestCpu(fn)); return least; }; // the least is what the work costs, as in PSE-T7

test('PSE-T10 §1 no stretch over 100 ms with 8 MB of pictures', async (t) => {
  const zip = { 'accept-encoding': 'gzip' }; await get(zip); const tag = (await get(zip)).headers.etag; assert.ok(tag);
  const got = { full: await cost(() => get(zip)), 'no change': await cost(() => get({ ...zip, 'if-none-match': tag })) };
  for (const [k, v] of Object.entries(got)) t.diagnostic(`${k}: ${v.toFixed(1)} ms`);
  assert.deepEqual(Object.entries(got).filter(([, v]) => v > MAX).map(([k, v]) => `${k}: ${Math.round(v)} ms`), []);
});
test('PSE-T10 §2 the same answer and tag as before', async () => {
  const plain = await get(), packed = await get({ 'accept-encoding': 'gzip' }), text = Buffer.concat(plain.parts).toString('utf8');
  assert.equal(plain.status, 200); assert.equal(packed.headers['content-encoding'], 'gzip'); assert.equal(gunzipSync(Buffer.concat(packed.parts)).toString('utf8'), text); assert.equal(JSON.parse(text).tickets.length, TICKETS);
  for (const a of [plain, packed]) { assert.equal(a.headers['content-type'], 'application/json; charset=utf-8'); assert.equal(a.headers['cache-control'], 'no-store'); assert.equal(a.headers.vary, 'accept-encoding'); assert.equal(a.headers.etag, etagFor({ method: 'GET', url: '/api/board' }, 200, JSON.parse(text))); }
  const same = await get({ 'if-none-match': plain.headers.etag }); assert.equal(same.status, 304); assert.equal(same.parts.length, 0); assert.equal(same.headers.etag, plain.headers.etag);
});
test('PSE-T10 §3 the ticket list and the sweep of a round are two turns', () => {
  const src = startText();
  assert.match(src, /const boardTickets = step\('ticket list', [^\n]*\); await new Promise\(\(r\) => setImmediate\(r\)\);[^\n]*\n?[^\n]*await collect\(\{[^\n]*\bboardTickets\b/);
});
