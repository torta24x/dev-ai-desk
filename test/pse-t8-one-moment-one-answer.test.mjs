// PSE-T8 [sev:high] Dev Desk T-0237: all parts of one Flow answer are of one moment, also when the desk takes turns while it sends it.
// Owner words: none (a session finding, second round: the build, the hash, the text and the gzip of one answer were one long block).
// §1 one build reads each chain flow file once, and a word written by hand still shows in the next answer
// §2 the kept flow table says what openChainFlow's flowAt says: each edge of the log, a retired fable stretch, a pin
// §3 over HTTP the build and the hash are apart, gzip is off the main thread, and an edit made in between is in the next answer
// §4 a quiet window takes its newest session from the kept list, not from the half-written table
// §5 a ticket edit that comes in at any turn of a build is not in this answer, and is in the next · §6 so for a new round; the old round's answer is not kept
// §7 pages that ask during one build share it
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import zlib from 'node:zlib';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { flowRoute, openFlowCache } from '../src/flowapi.mjs';
import { newestSession } from '../src/collector.mjs';
import { openChainFlow } from '../src/chain-flow.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';
import { flowRoute as oldRoute } from './fixtures/pse/flowapi-cbcd13b.mjs';
import { CONFIG, FLOW_CONFIG, H, MIN, openDb, putAgent, putTask } from './fixtures/pse/flow-rows.mjs';

const NOW = Date.parse('2026-12-24T09:00:00Z'); const made = [];
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
async function rig({ n = 60, last = (i) => NOW - i * MIN } = {}) {
  const dir = fs.mkdtempSync(join(tmpdir(), 'desk-pse8-')); made.push(dir); const inboxDir = join(dir, 'inbox'); fs.mkdirSync(inboxDir); const word = join(dir, 'chain-flow'); fs.writeFileSync(word, 'advanced\n'); fs.utimesSync(word, new Date(NOW - 99 * H), new Date(NOW - 99 * H));
  const db = openDb(), now = () => NOW, config = FLOW_CONFIG(); db.exec('BEGIN'); // helpers with no start: their expected model is the word of now
  for (let i = 0; i < n; i++) putAgent(db, { id: `zz-${i}`, session: `zz-${i - (i % 5)}`, parent: i % 5 ? `zz-${i - (i % 5)}` : null, kind: i % 5 ? 'helper' : 'lead', ticket: 'T-0301', state: i < 3 ? 'active' : 'ended', last: last(i), name: i % 5 ? `build T-0301: W1 part ${i}` : `zz-${i}`, description: i % 5 ? `build T-0301: W1 part ${i}` : null, model: 'claude-sonnet-zz' });
  db.exec('COMMIT'); const chainFlow = openChainFlow({ file: word, logFile: join(dir, 'log.jsonl'), outboxFile: join(inboxDir, 'chain-flow'), inboxDir, now }); chainFlow.current();
  const cache = openFlowCache({ db, config, maxAgeMs: 30_000, now }); await cache.refresh(); const plain = { db, config, chainFlow, inboxDir, now, tickets: () => [{ key: 'T-0301', name: 'Cards', status: 'building' }] }, flow = { ...plain, cache };
  const ask = (route, f, w) => JSON.parse(JSON.stringify(route(f, '/api/flow', new URLSearchParams({ window: w })), (k, v) => (k === 'at' ? undefined : v)));
  return { dir, word, db, config, chainFlow, cache, flow, get: (w = '48h') => ask(flowRoute, flow, w), old: (w = '48h') => ask(oldRoute, plain, w) };
}

test('PSE-T8 §1 one build reads each chain flow file once, and a word written by hand is in the next answer', async () => {
  const r = await rig(); r.get('5m'); const b = r.cache.stats().builds; const real = fs.readFileSync, seen = {};
  fs.readFileSync = (p, ...a) => { const k = String(p); if (k.startsWith(r.dir)) { const n = k.slice(r.dir.length + 1); seen[n] = (seen[n] ?? 0) + 1; } return real(p, ...a); }; syncBuiltinESMExports();
  let one; try { one = r.get(); } finally { fs.readFileSync = real; syncBuiltinESMExports(); }
  assert.equal(r.cache.stats().builds, b + 1); assert.deepEqual(seen, { 'chain-flow': 1, 'inbox/chain-flow': 1 }); assert.deepEqual(one, r.old());
  fs.writeFileSync(r.word, 'medium\n'); const next = r.get(); assert.equal(next.chainFlow.flow, 'medium'); assert.notDeepEqual(next.nodes, one.nodes); assert.deepEqual(next, r.old());
});

test('PSE-T8 §2 the flow table says what flowAt says, at each edge of the log', async () => {
  const r = await rig({ n: 1 }); const log = [[1000, 'medium'], [5000, 'fable', 7], [9000, 'advanced2'], [9000, 'medium'], [12000, 'fable'], [15000, 'advanced']].map(([at, flow, until]) => JSON.stringify({ at, flow, until })).join('\n'); const said = new Set();
  for (const pinned of [null, 'medium']) for (const before of ['advanced', 'medium']) {
    const logFile = join(r.dir, `log-${pinned}-${before}.jsonl`); fs.writeFileSync(logFile, log); const cf = openChainFlow({ file: r.word, logFile, pinned, before }); const table = r.cache.flowTable(cf);
    for (const ms of [-1, 0, 999, 1000, 4999, 5000, 6999, 7000, 8999, 9000, 11999, 12000, 14999, 15000, NOW, NaN, null, undefined, Infinity]) { const want = cf.flowAt(ms); said.add(want); assert.equal(table.flowAt(ms), want, `pin ${pinned}, before ${before}, at ${ms}`); }
  }
  assert.ok(said.size >= 3, 'the log has different words');
});

test('PSE-T8 §3 an edit made while an answer is on its way is in the next answer, and is not a 304', async (t) => {
  const r = await rig({ n: 600, last: (i) => NOW - i * 1000 }); const store = openStore(':memory:', CONFIG); const key = store.createTicket({ version: 'zz', category: 'zz', feature: 'zz', name: 'zz first name', ownerWords: 'zz' }, 'manager').key;
  r.db.prepare('UPDATE flow_agent SET ticket = ?').run(key); await r.cache.refresh(); const server = createDeskServer(store, { flow: r.flow }); await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); t.after(() => { server.closeAllConnections(); server.close(); });
  const get = (tag) => new Promise((ok, bad) => http.get({ host: '127.0.0.1', port: server.address().port, path: '/api/flow?window=48h', headers: { 'x-desk-user': 'manager', 'accept-encoding': 'gzip', ...(tag ? { 'if-none-match': tag } : {}) } }, (a) => { const parts = []; a.on('data', (c) => parts.push(c)); a.on('end', () => { const buf = Buffer.concat(parts); ok({ status: a.statusCode, tag: a.headers.etag, enc: a.headers['content-encoding'], text: buf.length ? zlib.gunzipSync(buf).toString() : '' }); }); }).on('error', bad));
  let onMain = 0; const real = zlib.gzipSync; zlib.gzipSync = (...a) => { onMain++; return real(...a); }; syncBuiltinESMExports(); t.after(() => { zlib.gzipSync = real; syncBuiltinESMExports(); });
  const s0 = r.cache.stats(); let hashesThen = null, over = false; const beat = () => { const s = r.cache.stats(); if (hashesThen === null && s.builds > s0.builds) { hashesThen = s.tagHashes; store.update(key, { name: 'zz second name' }, 'manager'); } if (!over) setImmediate(beat); }; setImmediate(beat);
  const a = await get(); over = true; assert.equal(hashesThen, s0.tagHashes, 'a turn of the loop between build and hash'); assert.equal(a.enc, 'gzip'); assert.match(a.text, /zz first name/); assert.doesNotMatch(a.text, /zz second name/, 'one answer, one moment');
  const b = await get(a.tag); assert.equal(b.status, 200); assert.match(b.text, /zz second name/); assert.doesNotMatch(b.text, /zz first name/);
  const c = await get(b.tag); assert.equal(c.status, 304); assert.equal(c.text, ''); assert.equal(onMain, 0, 'gzip is not on the main thread');
});

test('PSE-T8 §4 a quiet window takes its newest session from the kept list', async () => {
  const r = await rig({ n: 40, last: (i) => NOW - 500 * H - (i % 7) * MIN }); r.db.exec("UPDATE flow_agent SET state = 'ended'"); await r.cache.refresh(); // six sessions share the newest time
  assert.deepEqual(newestSession(r.db, r.config, r.cache.rows()), newestSession(r.db, r.config)); assert.equal(newestSession(r.db, r.config, []), null);
  const before = r.old('5m'); assert.ok(before.newest); r.db.exec("UPDATE flow_agent SET name = 'zz-half', last = last + 5 WHERE rowid > 20"); // a round is half written
  assert.deepEqual(r.get('5m'), before); await r.cache.refresh(); const next = r.get('5m'); assert.deepEqual(next, r.old('5m')); assert.notDeepEqual(next, before);
});

// One answer built with a turn of the loop between its parts; `during` runs in the k-th turn. Then k = 0, 1, ... until a build has no k-th turn.
async function atEachTurn(edit, extra = () => {}) {
  let k = 0;
  for (; ; k++) {
    const r = await rig(); const t = { list: [{ key: 'T-0301', name: 'Cards', status: 'building', repo: 'zz-alpha', blocker: false }], lastAt: NOW - 1000, runs: 1 };
    const plain = { db: r.db, config: r.config, chainFlow: r.chainFlow, inboxDir: r.flow.inboxDir, now: r.flow.now, tickets: () => t.list.map((x) => ({ ...x })), status: () => ({ lastAt: t.lastAt, runs: t.runs }) }, flow = { ...plain, cache: r.cache };
    const wire = (x) => JSON.parse(JSON.stringify({ ...x, at: 0 })), q = () => new URLSearchParams({ window: '48h' }), old = () => wire(oldRoute(plain, '/api/flow', q())); const before = old(); let turns = 0;
    const got = wire(await flowRoute(flow, '/api/flow', q(), { turn: async () => { if (turns++ === k) await edit(r, t); } }));
    if (turns <= k) { assert.deepEqual(got, before); break; }
    assert.deepEqual(got, before, `turn ${k}: the answer is of the moment it was asked`); const after_ = old(); assert.notDeepEqual(after_, before, 'the edit shows');
    assert.deepEqual(wire(await flowRoute(flow, '/api/flow', q(), { turn: async () => {} })), after_, `turn ${k}: the next answer`); assert.deepEqual(wire(flowRoute(flow, '/api/flow', q())), after_); extra(r, k);
  }
  assert.ok(k >= 3, `turns between the parts of a build: ${k}`);
}
test('PSE-T8 §5 a ticket edit at each turn of a build', () => atEachTurn((r, t) => { t.list[0].name = 'Better cards'; t.list[0].status = 'waiting_owner'; t.list[0].repo = 'zz-beta'; }));

test('PSE-T8 §6 a new round at each turn of a build', () => atEachTurn(async (r, t) => {
  r.db.exec("UPDATE flow_agent SET name = 'zz-new-' || id, state = 'ended', result = '3 passed, 4 failed', blocked = 'zz stop'"); putAgent(r.db, { id: 'zz-late', state: 'active', last: NOW, ticket: null }); putTask(r.db, { id: 'zz-1', finished: NOW - 1000 }); await r.cache.refresh(); t.lastAt = NOW; t.runs++; }));

test('PSE-T8 §7 pages that ask while an answer is built get that one, and one after a new round does not', async () => {
  const r = await rig(); const b = r.cache.stats().builds; const ask = (turn = () => new Promise((ok) => setImmediate(ok))) => flowRoute(r.flow, '/api/flow', new URLSearchParams({ window: '48h' }), { turn });
  const all = await Promise.all([ask(), ask(), ask()]); assert.equal(r.cache.stats().builds, b + 1); assert.deepEqual(all[1].nodes, all[0].nodes);
  await r.cache.refresh(); let second = null; const first = await ask(async () => { if (second) return; r.db.exec("UPDATE flow_agent SET name = 'zz-new'"); await r.cache.refresh(); second = ask(); });
  assert.ok(!JSON.stringify(first.nodes).includes('zz-new')); assert.ok(JSON.stringify((await second).nodes).includes('zz-new')); assert.deepEqual(r.get(), r.old());
});
