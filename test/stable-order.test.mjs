// ORD-T1..ORD-T6 [sev:high] Dev Desk T-0065: active chains on top, order frozen until reload
// T-0447 (Activity grid): the boxes are read as [data-row] ids and the lead mark; the no-shuffle rule of T-0065 is the same, unchanged
// Owner words (T-0065): "Also the dev dash, we need to keep the active task chain on top and dont shuffel untill reload, other wise it wiuld become jittery"
// ORD-T1: first order puts chains with a running agent first, the rest in server order
// ORD-T2: later calls keep the kept order; new chain last, gone chain dropped, input not mutated
// ORD-T3: empty graph keeps a null order; an order with no survivor orders afresh
// ORD-T4: a refresh moves nothing; boxes change state in place
// ORD-T5: a fresh card orders again; cards do not share an order
// ORD-T6: switching Active/All never reorders the chains
// ORD-T8: a chain that leaves the view and returns takes its old slot (memory keeps gone ids)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import * as A from '../public/activity.js';
import { all, dat } from './helpers/grid.mjs';

const lead = (g, state) => ({ id: `L-${g}`, agentId: `L-${g}`, kind: 'lead', label: `${g} lead`, model: 'claude-opus-5-5', colour: 'green', state });
const chain = (g, state) => ({ nodes: [{ id: `ask:${g}`, kind: 'ask', label: `asked ${g}` }, lead(g, state), { id: `next:${g}`, kind: 'next', label: state === 'active' ? 'running' : 'ended' }],
  edges: [{ from: `ask:${g}`, to: `L-${g}` }, { from: `L-${g}`, to: `next:${g}` }] });
const flowOf = (...cs) => ({ nodes: cs.flatMap((c) => c.nodes), edges: cs.flatMap((c) => c.edges), summary: {} });
const asks = (g) => g.nodes.filter((n) => n.kind === 'ask').map((n) => n.id.slice(4));

test('ORD-T1 first order: running chains on top, the rest in server order', () => {
  const { graph, order } = A.keepChainOrder(flowOf(chain('A', 'ended'), chain('B', 'active'), chain('C', 'ended'), chain('D', 'active')), null);
  assert.deepEqual(asks(graph), ['B', 'D', 'A', 'C']);
  assert.deepEqual(order, ['ask:B', 'ask:D', 'ask:A', 'ask:C']);
});

test('ORD-T2 kept order: stopped chain keeps its slot, new chain last, gone chain dropped', () => {
  const first = A.keepChainOrder(flowOf(chain('A', 'ended'), chain('B', 'active'), chain('C', 'ended')), null);
  assert.deepEqual(first.order, ['ask:B', 'ask:A', 'ask:C']);
  const g2 = flowOf(chain('E', 'active'), chain('B', 'ended'), chain('A', 'active'));
  const before = g2.nodes.map((n) => n.id);
  const next = A.keepChainOrder(g2, first.order);
  assert.deepEqual(asks(next.graph), ['B', 'A', 'E']);
  assert.deepEqual(next.order, ['ask:B', 'ask:A', 'ask:E']);
  assert.deepEqual(next.graph.nodes.map((n) => n.id), ['ask:B', 'L-B', 'next:B', 'ask:A', 'L-A', 'next:A', 'ask:E', 'L-E', 'next:E']);
  assert.equal(next.graph.edges, g2.edges);
  assert.deepEqual(g2.nodes.map((n) => n.id), before);
});

test('ORD-T3 empty graph keeps null order; no survivor orders afresh', () => {
  const empty = A.keepChainOrder({ nodes: [], edges: [], summary: {} }, null);
  assert.equal(empty.order, null);
  const after = A.keepChainOrder(flowOf(chain('A', 'ended'), chain('B', 'active')), empty.order);
  assert.deepEqual(asks(after.graph), ['B', 'A']);
  const none = A.keepChainOrder(flowOf(chain('X', 'ended'), chain('Y', 'active')), ['ask:A', 'ask:B']);
  assert.deepEqual(asks(none.graph), ['Y', 'X']);
});

function card(ref) {
  const doc = makeDocument();
  const leads = () => ref.flow.nodes.filter((n) => n.kind === 'lead');
  const api = async (path) => {
    if (path === '/api/flow' || path.startsWith('/api/flow?')) return ref.flow;
    if (path.startsWith('/api/flow/agents')) return leads().map((n) => ({ id: n.agentId, kind: 'lead', name: n.label, model: n.model, colour: n.colour, state: n.state }));
    if (path.startsWith('/api/flow/tasks')) return [];
    if (path.startsWith('/api/flow/usage')) return { byModel: {}, bySource: {}, total: 0, cacheRead: 0, agents: 0, sessions: 0 };
    throw new Error(`unexpected ${path}`);
  };
  const a = A.createActivity({ document: doc, api, openPanel: () => true, now: () => 0, schedule: () => () => {}, overlay: null });
  const el = doc.createElement('div'); doc.body.append(el);
  // T-0447: All chains is a grid. The order of the chains is the order of the [data-row] ids (the ask ids, the same T-0065 rule); a lead with no stage
  // is a .gleadbox; its class says active or ended, as the class of its box did
  const rowEls = () => all(el, (n) => n.tagName === 'g' && dat(n, 'row') !== null);
  const y = (n) => { const v = Number(all(n, (x) => x.classList.contains('ghit'))[0].getAttribute('y')); assert.ok(Number.isFinite(v)); return v; };
  const bands = () => rowEls().sort((p, q) => y(p) - y(q)).map((n) => dat(n, 'row').slice(4));
  const cls = (id) => all(el, (n) => n.classList.contains('gleadbox') && dat(n, 'agent') === id)[0]?.getAttribute('class') ?? '';
  const show = (v) => doc.fire(doc.querySelectorAll('[data-show]').find((b) => b.dataset.show === v), 'click');
  return { a, el, bands, cls, show, ready: a.render(el) };
}

test('ORD-T4 a refresh moves nothing; boxes change in place', async () => {
  const ref = { flow: flowOf(chain('A', 'ended'), chain('B', 'active'), chain('C', 'ended')) };
  const c = card(ref); await c.ready;
  await c.show('all');
  assert.deepEqual(c.bands(), ['B', 'A', 'C']);
  ref.flow = flowOf(chain('C', 'active'), chain('A', 'active'), chain('B', 'ended'), chain('E', 'active'));
  await c.a.refresh();
  assert.deepEqual(c.bands(), ['B', 'A', 'C', 'E']);
  assert.match(c.cls('L-A'), /\bactive\b/);
  assert.match(c.cls('L-B'), /\bended\b/);
  ref.flow = flowOf(chain('E', 'active'), chain('B', 'ended'));
  await c.a.refresh();
  assert.deepEqual(c.bands(), ['B', 'E']);
  c.a.destroy();
});

test('ORD-T5 a fresh card orders again; cards do not share an order', async () => {
  const ref = { flow: flowOf(chain('A', 'ended'), chain('B', 'active'), chain('C', 'ended')) };
  const c1 = card(ref); await c1.ready; await c1.show('all');
  ref.flow = flowOf(chain('C', 'active'), chain('A', 'active'), chain('B', 'ended'), chain('E', 'active'));
  await c1.a.refresh();
  assert.deepEqual(c1.bands(), ['B', 'A', 'C', 'E']);
  const c2 = card(ref); await c2.ready; await c2.show('all');
  assert.deepEqual(c2.bands(), ['C', 'A', 'E', 'B']);
  await c1.a.refresh();
  assert.deepEqual(c1.bands(), ['B', 'A', 'C', 'E']);
  c1.a.destroy(); c2.a.destroy();
});

test('ORD-T6 Active/All never reorder', async () => {
  const ref = { flow: flowOf(chain('A', 'ended'), chain('B', 'active'), chain('C', 'ended'), chain('D', 'active')) };
  const c = card(ref); await c.ready;
  assert.deepEqual(c.bands(), ['B', 'D']);
  await c.show('all');
  assert.deepEqual(c.bands(), ['B', 'D', 'A', 'C']);
  ref.flow = flowOf(chain('A', 'active'), chain('B', 'ended'), chain('C', 'active'), chain('D', 'ended'));
  await c.a.refresh();
  assert.deepEqual(c.bands(), ['B', 'D', 'A', 'C']);
  await c.show('active');
  assert.deepEqual(c.bands(), ['A', 'C']);
  await c.show('all');
  assert.deepEqual(c.bands(), ['B', 'D', 'A', 'C']);
  c.a.destroy();
});

test('ORD-T8 a chain that leaves the view returns to its old slot', () => {
  const s1 = A.keepChainOrder(flowOf(chain('A', 'ended'), chain('B', 'active'), chain('C', 'ended'), chain('D', 'active')), null);
  assert.deepEqual(asks(s1.graph), ['B', 'D', 'A', 'C']);
  const s2 = A.keepChainOrder(flowOf(chain('A', 'ended'), chain('D', 'ended')), s1.memory);
  assert.deepEqual(asks(s2.graph), ['D', 'A']);
  const s3 = A.keepChainOrder(flowOf(chain('A', 'ended'), chain('B', 'ended'), chain('C', 'ended'), chain('D', 'ended')), s2.memory);
  assert.deepEqual(asks(s3.graph), ['B', 'D', 'A', 'C']);
});
