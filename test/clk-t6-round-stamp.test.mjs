// CLK-T6 [sev:high] Dev Desk T-0328: each answer about agents says of which collector round it is, so the page can tell two rounds apart.
// Owner words (29 Dec, verbatim): "the values on the board number, the activity number, the machine has to reflect what is happening underneath at the same time"
// §1 one round: board, graph and both lists carry one number · §2 a new list: a new, larger number in all; a list that lands during a build: the old number goes with the old agents
// §3 a round that is being written: settled false · §4 without stamp=1, and for a guest: the plain list of before · §5 two pages in one round: one build, and a known tag costs no hash
// §6 before the first list and after a failed read: null; a desk with no collector has no such key · §7 a clock that is set back never gives a number twice
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flowRoute, openFlowCache } from '../src/flowapi.mjs';
import { openDesk } from './helpers/clk-page.mjs';
import { FLOW_CONFIG, openDb, putAgent } from './fixtures/pse/flow-rows.mjs';

const LISTS = ['/api/flow/agents?state=all&stamp=1', '/api/flow/tasks?stamp=1'];
const failed = async (db, cache) => { const own = db.prepare; db.prepare = () => { throw new Error('made-up disk fault'); }; try { await assert.rejects(cache.refresh(), /made-up disk fault/); } finally { db.prepare = own; } };
const stamps = async (desk) => ({ board: (await desk.get('/api/board')).activity.round, flow: (await desk.get('/api/flow')).round, agents: (await desk.get(LISTS[0])).round, tasks: (await desk.get(LISTS[1])).round });
test('CLK-T6 §1 one round, one number in four answers, and the agents belong to it', async (t) => {
  const desk = openDesk(t); await desk.round(4); const s = await stamps(desk); assert.equal(typeof s.board, 'number'); assert.ok(Math.abs(s.board - Date.now()) < 60_000, 'a time'); assert.deepEqual(new Set(Object.values(s)).size, 1, JSON.stringify(s)); assert.equal(s.flow, desk.cache.round());
  const list = await desk.get(LISTS[0]); assert.equal(list.settled, true); assert.equal(list.rows.length, 4); assert.deepEqual((await desk.get(LISTS[1])).rows, []);
});
test('CLK-T6 §2 a new list has a new, larger number, also within one millisecond; an answer in the making keeps its own', async (t) => {
  const desk = openDesk(t); await desk.round(4); const a = await stamps(desk); await desk.round(4); const b = await stamps(desk); assert.equal(new Set(Object.values(b)).size, 1); assert.ok(b.flow > a.flow);
  await desk.round(6); const flow = { db: desk.db, config: FLOW_CONFIG(), now: () => Date.now(), tickets: () => [], status: () => ({}), cache: desk.cache }; const old = desk.cache.round(); let turns = 0;
  const body = await flowRoute(flow, '/api/flow', new URLSearchParams({ window: '24h' }), { stamp: true, turn: async () => { if (turns++ === 0) await desk.round(2); } }); assert.ok(turns > 0); assert.ok(desk.cache.round() > old);
  assert.equal(body.summary.active, 6, 'the agents of the moment it was asked'); assert.equal(body.round, old, 'and the number of that moment');
});
test('CLK-T6 §3 while a round writes, the lists are not settled and the graph is of the kept list', async (t) => {
  const desk = openDesk(t); await desk.round(5); const before = await desk.get('/api/flow'); desk.state.running = true; desk.write(2); // half way: the tables are new, the kept list is not
  for (const p of LISTS) { const l = await desk.get(p); assert.equal(l.settled, false, p); assert.equal(l.round, before.round); } const now = await desk.get('/api/flow'); assert.equal(now.summary.active, 5); assert.equal(now.round, before.round);
  await desk.cache.refresh(); desk.state.running = false; const l = await desk.get(LISTS[0]); assert.equal(l.settled, true); assert.equal(l.rows.length, 2); assert.ok(l.round > before.round);
});
test('CLK-T6 §4 without stamp=1 the lists are as before; a guest gets no round and no wrapper', async (t) => {
  const desk = openDesk(t); await desk.round(3); for (const p of ['/api/flow/agents?state=all', '/api/flow/tasks', '/api/flow/agents?state=all&stamp=0']) assert.ok(Array.isArray(await desk.get(p)), p);
  const { guestDesk } = await import('./fixtures/guest-desk.mjs'); const shot = `data:image/png;base64,${'QUJD'.repeat(400)}`; const g = await guestDesk(t, { cache: true, over: { clock: { rateMs: 15_000, note: 'zz-not-for-pages' } } }); g.store.update('T-0001', { fields: { screenshots: [shot] } }, 'owner1'); const ask = (p, who = 'public guest') => g.callers[who]('GET', p); assert.equal(typeof (await ask('/api/flow', 'local owner')).json.round, 'number', 'the desk has a round to tell');
  for (const p of LISTS) { const r = await ask(p); assert.equal(r.status, 200); assert.ok(Array.isArray(r.json), `${p}: a plain list`); } for (const p of ['/api/board', '/api/flow']) { const r = await ask(p); assert.equal(r.status, 200); assert.ok(!('round' in (p === '/api/board' ? r.json.activity : r.json)), p); }
  const b = await ask('/api/board'); assert.deepEqual(b.json.config.clock, { rateMs: 15_000 }, 'the beat is the same for a guest'); assert.ok(b.json.tickets.some((x) => x.key === 'T-0001')); assert.doesNotMatch(b.text, /data:image/); assert.doesNotMatch((await ask('/api/board', 'local owner')).text, /data:image/);
});
test('CLK-T6 §5 two pages in one round: one build; each later beat costs no build and no hash', async (t) => {
  const desk = openDesk(t); await desk.round(5); await desk.get('/api/board'); const s0 = desk.cache.stats(); await Promise.all([stamps(desk), stamps(desk)]); const s1 = desk.cache.stats(); assert.ok(s1.builds - s0.builds <= 1, `${s1.builds - s0.builds} builds`);
  for (let i = 0; i < 3; i++) await stamps(desk); const s2 = desk.cache.stats(); assert.equal(s2.builds, s1.builds); assert.equal(s2.tagHashes, s1.tagHashes, 'risk row of the plan: no hash per beat');
  await desk.round(5); await Promise.all([desk.get('/api/board'), desk.get('/api/board'), desk.get('/api/flow'), desk.get('/api/flow')]); assert.equal(desk.cache.stats().builds, s2.builds + 1, 'a new round: one build for all');
});
test('CLK-T6 §6 no list, no number', async (t) => {
  const none = openDesk(t); assert.equal((await none.get('/api/board')).activity.round, null, 'before the first round'); const bare = openDesk(t, { collector: false }); assert.ok(!('round' in (await bare.get('/api/board')).activity), 'no collector: no key'); const desk = openDesk(t); await desk.round(3); const db = openDb(); putAgent(db, { id: 'zz-1', state: 'active', last: Date.now() }); const cache = openFlowCache({ db, config: FLOW_CONFIG() }); await cache.refresh(); assert.equal(typeof cache.round(), 'number');
  await failed(db, cache); assert.equal(cache.round(), null);
});
test('CLK-T6 §7 the number only grows, also after a failed read and with a clock set back', async () => {
  const db = openDb(); let now = 5000; const cache = openFlowCache({ db, config: FLOW_CONFIG(), now: () => now }); const seen = []; for (const at of [5000, 5000, 1000, 9000, 9000]) { now = at; await cache.refresh(); seen.push(cache.round()); } assert.deepEqual(seen, [...new Set(seen)].sort((a, b) => a - b)); assert.equal(seen[3], 9000);
  await failed(db, cache); now = 1000; await cache.refresh(); assert.ok(cache.round() > seen.at(-1), 'a number of before never comes back');
});
