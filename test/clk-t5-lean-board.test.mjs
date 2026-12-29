// CLK-T5 [sev:high] Dev Desk T-0328: the board answer has no picture text, and nothing is lost by it.
// Owner words: T-0099 "it is getting slower"; 29 Dec "the whole dashboard need to refresh at a specific rate". The board is read at each beat; 4 of its 5 MB were pictures that no board shows.
// §1 8 MB of pictures: the answer is under 200 KB and holds none · §2 no stretch over 100 ms on the desk's own thread, also for ?pictures=1 (least of 3, as PSE-T10)
// §3 each picture is in GET /api/tickets/<key>; a link and a short text stay on the board · §4 ?pictures=1 is the answer of before, with its own tag · §5 `desk board` prints the same · §6 one ticket list per answer
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { request } from 'node:http';
import { join } from 'node:path';
import { createDeskServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';
import { ROOT } from './helpers/clk-page.mjs';
import { CONFIG } from './fixtures/pse/flow-rows.mjs';

const MAX = 100, TICKETS = 43; const picture = (n = 150_000) => `data:image/png;base64,${randomBytes(n).toString('base64')}`;
let server, store, get, lists = 0; const keys = []; const ME = { 'x-desk-user': 'manager' };
before(async () => {
  store = openStore(':memory:', { ...CONFIG, maxBuilding: 999, similarAt: 1 });
  for (let i = 0; i < TICKETS; i++) { const { key } = store.createTicket({ version: 'zz', category: 'zz', feature: `zz-${i}`, name: `Made-up ticket ${i}`, ownerWords: `words ${i}` }, 'manager'); keys.push(key); store.update(key, { fields: { screenshots: [picture()] } }, 'manager'); }
  store.update(keys[0], { fields: { designOptions: [{ name: 'A', shots: [picture(400)] }], note: 'data: a word that starts so', blocker: { what: 'made-up blocker' }, taskType: 'chore' } }, 'manager'); // a picture deep in a value; a text that is none
  store.update(keys[1], { fields: { screenshots: ['https://example.test/shot.png'], icon: 'data:image/png;base64,AAAA' } }, 'manager'); // a link and a short text are no picture text
  const kept = store.kept; store.kept = (...a) => { lists++; return kept.apply(store, a); };
  server = createDeskServer(store); await new Promise((r) => server.listen(0, '127.0.0.1', r));
  get = (path = '/api/board', headers = {}) => new Promise((ok, bad) => { const q = request({ host: '127.0.0.1', port: server.address().port, path, agent: false, headers: { ...ME, ...headers } }, (a) => { const parts = []; a.on('data', (c) => parts.push(c)); a.on('end', () => ok({ status: a.statusCode, tag: a.headers.etag, size: Buffer.concat(parts).length, text: () => Buffer.concat(parts).toString('utf8') })); a.on('error', bad); }); q.on('error', bad); q.end(); });
});
after(() => { server?.closeAllConnections(); server?.close(); });
const fieldsOf = (text, key) => JSON.parse(text).tickets.find((t) => t.key === key).fields;

test('CLK-T5 §1 under 200 KB, no picture text, every ticket there', async () => {
  const a = await get(); const text = a.text(); assert.equal(a.status, 200); assert.ok(a.size < 200_000, `${a.size} bytes`); assert.doesNotMatch(text, /data:image[^"]{200}/); assert.deepEqual(JSON.parse(text).tickets.map((t) => t.key).sort(), [...keys].sort());
});
async function longestCpu(fn) {
  const cpu = () => { const u = process.threadCpuUsage(); return (u.user + u.system) / 1000; }; let max = 0, over = false, last = cpu(); const beat = () => { const t = cpu(); if (t - last > max) max = t - last; last = t; if (!over) setImmediate(beat); }; setImmediate(beat);
  try { await fn(); await new Promise((r) => setImmediate(r)); } finally { over = true; } const t = cpu(); return Math.max(max, t - last);
}
const cost = async (fn) => { let least = Infinity; for (let i = 0; i < 3 || (least > MAX && i < 10); i++) least = Math.min(least, await longestCpu(fn)); return least; };
test('CLK-T5 §2 no stretch over 100 ms: full, 304, and the answer with 8 MB of pictures', async (t) => {
  const zip = { 'accept-encoding': 'gzip' }; await get('/api/board', zip); const { tag } = await get('/api/board', zip); assert.ok(tag);
  const got = { full: await cost(() => get('/api/board', zip)), 'no change': await cost(() => get('/api/board', { ...zip, 'if-none-match': tag })), pictures: await cost(() => get('/api/board?pictures=1', zip)) };
  for (const [k, v] of Object.entries(got)) t.diagnostic(`${k}: ${v.toFixed(1)} ms`); assert.deepEqual(Object.entries(got).filter(([, v]) => v > MAX), []);
});
test('CLK-T5 §3 nothing is lost: what the board leaves out is in the ticket, only the picture values are cut (FXR rework: a key keeps its other parts)', async () => {
  const text = (await get()).text();
  for (const key of keys) { const whole = JSON.parse((await get(`/api/tickets/${key}`)).text()).fields, lean = fieldsOf(text, key); for (const [k, v] of Object.entries(lean)) { if (k !== 'designOptions') assert.deepEqual(v, whole[k], `${key} ${k}: whole or not there`); }
    const gone = Object.keys(whole).filter((k) => !(k in lean)).sort(); assert.deepEqual(gone, key === keys[0] ? ['screenshots'] : key === keys[1] ? [] : ['screenshots'], key); }
  assert.deepEqual(fieldsOf(text, keys[0]).designOptions, [{ name: 'A' }]); const one = fieldsOf(text, keys[0]), two = fieldsOf(text, keys[1]); assert.equal(one.note, 'data: a word that starts so'); assert.equal(one.blocker.what, 'made-up blocker'); assert.deepEqual(two.screenshots, ['https://example.test/shot.png']); assert.equal(two.icon, 'data:image/png;base64,AAAA');
});
test('CLK-T5 §4 ?pictures=1 is the answer of before, and each answer has a tag of its own', async () => {
  const lean = await get(), full = await get('/api/board?pictures=1'); assert.ok(full.size > 8_000_000); const body = JSON.parse(full.text());
  for (const t of body.tickets) { const { tokensSpent, running, ...rest } = t; assert.deepEqual(rest, JSON.parse(JSON.stringify(store.list().find((x) => x.key === t.key)))); assert.equal(running, 0); assert.ok(tokensSpent !== undefined); }
  assert.notEqual(lean.tag, full.tag); for (const [path, tag] of [['/api/board', lean.tag], ['/api/board?pictures=1', full.tag]]) { const s = await get(path, { 'if-none-match': tag }); assert.equal(s.status, 304); assert.equal(s.size, 0); }
  assert.equal((await get('/api/board', { 'if-none-match': full.tag })).status, 200); const a = JSON.parse(lean.text()); for (const b of [a, body]) { for (const x of b.tickets) x.fields = null; delete b.activity.round; } assert.deepEqual(a, body, 'and nothing else is different');
});
test('CLK-T5 §5 desk board prints the lines it can print from the full answer', async () => {
  const out = await new Promise((ok, bad) => execFile(process.execPath, ['--no-warnings', join(ROOT, 'src', 'cli.mjs'), 'board'], { env: { PATH: process.env.PATH, HOME: '/nonexistent', DESK_URL: `http://127.0.0.1:${server.address().port}`, DESK_USER: 'manager' }, maxBuffer: 1 << 26 }, (e, so) => (e ? bad(new Error(`${e.message} ${so}`)) : ok(JSON.parse(so)))));
  const want = JSON.parse((await get('/api/board?pictures=1')).text()).tickets.map((t) => JSON.parse(JSON.stringify({ key: t.key, status: t.status, name: t.name, feature: t.feature, agent: t.agent, blocker: t.fields.blocker?.what }))); assert.deepEqual(out, want); assert.equal(out.find((x) => x.key === keys[0]).blocker, 'made-up blocker');
});
test('CLK-T5 §6 the ticket list is read once for one answer', async (t) => {
  lists = 0; await get(); assert.equal(lists, 1);
  const { openDesk } = await import('./helpers/clk-page.mjs'); const desk = openDesk(t); await desk.round(4); let n = 0; const kept = desk.store.kept; desk.store.kept = (...a) => { n++; return kept.apply(desk.store, a); }; await desk.get('/api/board'); assert.equal(n, 1, 'with a collector too: the figure and the tickets are of one list');
});
