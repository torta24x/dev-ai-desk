// NAM-T5 [sev:high] Dev Desk T-0389 (D13): the answers of the Flow routes carry `who` (the agent's name) on the rows of a named agent, and on no other row.
// Owner words (12-29, verbatim): "In the whole graph system where we're doing the agents definition, let's have them named. So a reviewer will
// have its own name, right? But have an initial. So R is for review, D for development, T is for testing, something of that sort,
// and have a generic name to them, agent, so that it is very clearly understandable."
// Real collect() over made-up chat files, then the real flowRoute. An answer with `who` taken out equals the answer of the frozen route (cbcd13b).
// NAM-T5 s1 /api/flow nodes and failures · s2 the lists: agents, one agent, done tasks · s3 an unnamed row has no `who` key at all
// NAM-T5 s4 no name anywhere: the answers are today's, byte for byte · s5 Find by name: D10, Dev agent, shortclose, D1 · s6 the kept list gives the fresh answer
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tree, needNames, namesOf, NOW } from './helpers/nam-kit.mjs';
import { world } from './helpers/pse-fixture.mjs';
import { flowRoute, openFlowCache } from '../src/flowapi.mjs';
import { flowRoute as oldRoute } from './fixtures/pse/flowapi-cbcd13b.mjs';
import { FLOW_CONFIG } from './fixtures/pse/flow-rows.mjs';
import { plant, EXPECT, NO_NAME, ROWS, TICKET_OF } from './fixtures/nam/tree.mjs';

const WINDOW = 'window=6h';
const flowOf = (w, more = {}) => ({ db: w.dbs[1], config: FLOW_CONFIG(), now: () => NOW, tickets: () => w.tickets, ...more });
const get = (flow, path, query = '') => JSON.parse(JSON.stringify(flowRoute(flow, path, new URLSearchParams(query))));
const strip = (v) => JSON.parse(JSON.stringify(v, (k, x) => (k === 'who' ? undefined : x)));
const bare = (b) => { if (b && !Array.isArray(b)) delete b.at; return b; };
const idOf = (id) => ROWS.find((r) => r[0] === id);

test('NAM-T5 s1 /api/flow: a named agent\'s box has who (id, name, long, row), an unnamed box has none, a failure carries it', async (t) => {
  const w = await tree(t); needNames(w); w.dbs[1].prepare("UPDATE flow_agent SET blocked = 'made-up stop' WHERE id = 'zv1'").run();
  const body = get(flowOf(w), '/api/flow', WINDOW); const boxes = body.nodes.filter((n) => n.agentId);
  for (const n of boxes) {
    if (EXPECT[n.agentId]) {
      assert.ok(n.who, `${n.agentId} has who`); assert.equal(n.who.id, EXPECT[n.agentId], n.agentId); assert.equal(n.who.ticket, TICKET_OF(n.agentId));
      assert.ok(n.who.long.startsWith(`${n.who.id} `) && n.who.long.includes(' agent'), n.who.long); assert.ok(n.who.row.startsWith(n.who.long), n.who.row);
      assert.ok(Array.isArray(n.who.fit) && n.who.fit.length >= 2, 'fit words for the card');
    } else assert.equal(Object.hasOwn(n, 'who'), false, `${n.agentId} (${idOf(n.agentId)?.[1] ?? 'lead'}) has no who key`);
  }
  assert.ok(boxes.filter((n) => n.who).length >= 20, 'most of the fixture is named');
  assert.equal(boxes.find((n) => n.agentId === 'zw1').who.row, 'D10 Dev agent T-0108 r1: shortclose 403 bound PO');
  assert.equal(boxes.find((n) => n.agentId === 'zb5').who.row, 'D2 Dev agent T-0108: part W2 amend');
  for (const n of body.nodes.filter((x) => !x.agentId)) assert.equal(Object.hasOwn(n, 'who'), false, `${n.id}: ask, ticket, stage and next boxes have no who`);
  const fail = (body.windowSummary.failures ?? []).find((f) => f.id === 'zv1'); assert.ok(fail, 'the blocked review is in the failures'); assert.equal(fail.who?.id, 'R3', 'a failure of a named agent says who');
  for (const f of body.windowSummary.failures.filter((x) => !EXPECT[x.id])) assert.equal(Object.hasOwn(f, 'who'), false);
});

test('NAM-T5 s2 the lists: agents, one agent and done tasks carry who', async (t) => {
  const w = await tree(t); needNames(w); const flow = flowOf(w);
  const list = get(flow, '/api/flow/agents', 'state=all&limit=1000'); assert.ok(list.length >= 36);
  for (const a of list) { if (EXPECT[a.id]) assert.equal(a.who?.id, EXPECT[a.id], a.id); else assert.equal(Object.hasOwn(a, 'who'), false, a.id); }
  const one = get(flow, '/api/flow/agents/zw1'); assert.equal(one.who.id, 'D10'); assert.equal(one.who.long, 'D10 Dev agent'); assert.equal(one.description, 'rework T-0108 r1: shortclose 403 bound PO', 'the raw description stays');
  assert.equal(Object.hasOwn(get(flow, '/api/flow/agents/zo1'), 'who'), false, 'an ops helper');
  const tasks = get(flow, '/api/flow/tasks'); assert.ok(tasks.length > 10, `${tasks.length} done tasks`);
  for (const k of tasks) { if (EXPECT[k.id]) assert.equal(k.who?.id, EXPECT[k.id], `task ${k.id}`); else assert.equal(Object.hasOwn(k, 'who'), false, `task ${k.id}`); }
  assert.ok(tasks.some((k) => k.who), 'some done task is named');
});

test('NAM-T5 s3 nobody gets who: null or an empty word; a row with no name has no key', async (t) => {
  const w = await tree(t); needNames(w); const flow = flowOf(w);
  const all = JSON.stringify([get(flow, '/api/flow', WINDOW), get(flow, '/api/flow/agents', 'state=all&limit=1000'), get(flow, '/api/flow/tasks')]);
  assert.equal(all.includes('"who":null'), false); assert.equal(all.includes('"who":""'), false); assert.equal(all.includes('"who":{}'), false);
  for (const id of NO_NAME) { const a = get(flow, `/api/flow/agents/${id}`); assert.equal(Object.hasOwn(a, 'who'), false, id); }
  const body = get(flow, '/api/flow', WINDOW); for (const id of NO_NAME) { const n = body.nodes.find((x) => x.agentId === id); if (n) assert.equal(Object.hasOwn(n, 'who'), false, id); }
  const text = JSON.stringify(body.nodes.filter((n) => NO_NAME.includes(n.agentId)));
  assert.doesNotMatch(text, /undefined|"who"/);
});

test('NAM-T5 s4 with no name stored, every answer is the answer of before, byte for byte', async (t) => {
  const w = await world(t, { empty: true }); plant(w); await w.collectNew(); needNames(w); w.dbs[1].exec('DELETE FROM flow_name'); // the test may empty the table; the desk never does
  const flow = flowOf(w);
  for (const [path, q] of [['/api/flow', WINDOW], ['/api/flow', `${WINDOW}&q=build`], ['/api/flow/agents', 'state=all&limit=1000'], ['/api/flow/agents/zw1', ''], ['/api/flow/tasks', '']]) {
    assert.deepEqual(bare(get(flow, path, q)), bare(JSON.parse(JSON.stringify(oldRoute(flow, path, new URLSearchParams(q))))), `${path}?${q} with no name`);
  }
});

test('NAM-T5 s4b with names stored, an answer without its who equals the frozen route', async (t) => {
  const w = await tree(t); needNames(w); const flow = flowOf(w);
  for (const [path, q] of [['/api/flow', WINDOW], ['/api/flow', `${WINDOW}&q=build`], ['/api/flow/agents', 'state=all&limit=1000'], ['/api/flow/agents/zw1', ''], ['/api/flow/tasks', '']]) {
    const now = get(flow, path, q); assert.ok(JSON.stringify(now).includes('"who"'), `${path}: there is a who to take out`);
    assert.deepEqual(strip(bare(now)), bare(JSON.parse(JSON.stringify(oldRoute(flow, path, new URLSearchParams(q))))), `${path}?${q}: only who is new`);
  }
});

test('NAM-T5 s5 Find: D10, Dev agent, shortclose each hit the rework card; D1 hits D1 (a count of 1)', async (t) => {
  const w = await tree(t); needNames(w); const flow = flowOf(w); const hits = (q) => new Set(get(flow, '/api/flow', `${WINDOW}&q=${encodeURIComponent(q)}`).matches);
  for (const q of ['D10', 'Dev agent', 'shortclose', 'd10 dev agent', 'D10 Dev']) assert.ok(hits(q).has('zw1'), `Find "${q}" has the rework card`);
  assert.equal(hits('D10').has('zb9'), false, 'D10 is not D1'); assert.equal(hits('D10').has('zb5'), false);
  assert.ok(hits('D1').has('zb9'), 'Find D1 has the first dev agent of T-0108'); assert.ok(hits('D1').has('zq3'), 'and the first of T-0326');
  assert.ok(hits('Dev agent').has('zb9') && hits('Dev agent').has('zd4'), 'Dev agent hits every dev card'); assert.equal(hits('Dev agent').has('zv1'), false, 'and no review card');
  assert.ok(hits('Test agent, runner').has('zu1') && !hits('Test agent, runner').has('zt7'), 'runner is the run card');
  assert.ok(hits('R4 Review').has('zf1'));
  assert.equal(hits('Dev agent T-0999').size, 0, 'nobody');
  const none = flowOf(w); w.dbs[1].exec('DELETE FROM flow_name'); assert.equal(new Set(get(none, '/api/flow', `${WINDOW}&q=${encodeURIComponent('Dev agent')}`).matches).size, 0, 'with no name stored, Dev agent matches nothing (before)');
});

test('NAM-T5 s6 the kept list answers what a fresh read answers', async (t) => {
  const w = await tree(t); needNames(w); const cache = openFlowCache({ db: w.dbs[1], config: FLOW_CONFIG(), now: () => NOW }); await cache.refresh();
  assert.equal(typeof cache.names, 'function', 'the cache keeps the names with the list');
  const fresh = flowOf(w), kept = flowOf(w, { cache });
  for (const [path, q] of [['/api/flow', WINDOW], ['/api/flow', `${WINDOW}&q=D10`], ['/api/flow/agents/zw1', '']]) assert.deepEqual(bare(get(kept, path, q)), bare(get(fresh, path, q)), `${path}?${q}`);
  assert.equal(get(kept, '/api/flow', WINDOW).nodes.find((n) => n.agentId === 'zw1').who.id, 'D10');
});

test('NAM-T5 s7 a card drawn outside its own chain keeps its ticket in the name (the group is always passed)', async (t) => {
  // Review of T-0389, 12-29: whoOf(name, a, group) with group null drops `away`, and the card would read D1 Dev agent with no ticket in a chain of another ticket.
  const w = await tree(t); needNames(w); w.dbs[1].prepare("UPDATE flow_agent SET ticket = 'T-0108' WHERE id = 'zq3'").run(); // its words say T-0326: it is drawn in the chain of T-0108
  const body = get(flowOf(w), '/api/flow', WINDOW); const away = body.nodes.find((n) => n.agentId === 'zq3'), home = body.nodes.find((n) => n.agentId === 'zb9');
  assert.equal(away?.ticket, 'T-0108', 'the card stands in the chain of T-0108'); assert.equal(away.who?.id, 'D1'); assert.equal(away.who.ticket, 'T-0326');
  assert.equal(away.who.away, true, 'away'); assert.deepEqual(away.who.fit, ['D1 Dev agent T-0326', 'D1 Dev T-0326', 'D1 Dev']);
  assert.ok(!home.who.away && home.who.fit[0] === 'D1 Dev agent', 'a card in its own chain says no ticket');
});
