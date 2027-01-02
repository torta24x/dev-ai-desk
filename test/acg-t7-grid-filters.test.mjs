// ACG-T7 [sev:high] Dev Desk T-0447: Active now, a repo chip and a colour chip change the rows, the cell numbers and the repo count of the grid.
// Owner words (2026-01-02, verbatim): "let's make the stages ... more columnar kind of a setup. Where the first is the repo and the second is the first ... if there is no agent or have worked on it, then it will pass on directly to the next one."
// a2 started after a1 (fixture order), so it is the newest of the cell and comes first.
// §1 Active now: only the running agents and their chains; a hidden agent is in no data-ids. Mutant: chainRows fed with the unnarrowed flow.
// §2 a repo chip: the other repo's box goes; the count follows. Mutant: the repo box count from the whole flow.
// §3 a colour chip: rows without that colour go, numbers follow. Mutant: colour ignored in the grid.
// §4 a filter that hides the ask and the lead of a chain keeps its row, repo, ticket and prompt; the open chain has its ask too. Mutant: putAsksBack gives the narrowed graph back.
// §5 no filter: a chain with no ask that ended stays a row of its own beside a running chain. Mutant: the lone boxes left where the order put them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chains, withEdges, answer, agent, gridPage, openChain, byClass, byTest, byData, dat, textOf } from './helpers/grid.mjs';

// no ticket on the agents: "Active now" keeps a whole loop of a ticket (flow.js activeOnly), which this test is not about
const flow = () => answer(withEdges(chains([
  { id: 'C1', ask: { repo: 'X', ticket: 'T-1', label: 'first' }, agents: [['a1', 'build', { state: 'active', colour: 'green', last: 500 }], ['a2', 'build', { colour: 'green', last: 300 }]] },
  { id: 'C2', ask: { repo: 'Y', ticket: 'T-2', label: 'second' }, agents: [['y1', 'plan', { colour: 'orange', last: 900 }]] },
  { id: 'C3', ask: { repo: 'X', ticket: 'T-3', label: 'third' }, agents: [['x3', 'plan', { state: 'active', colour: 'orange', last: 600 }], ['x4', 'check', { colour: 'blue', last: 100 }]] }])));
const ids = (p) => p.cells().map((c) => `${dat(c, 'cell')}=${p.idsOf(c).join('+')}`);
const count = (p, repo) => { const b = p.repoBoxes().find((x) => dat(x, 'repo') === repo); return b ? textOf(byTest(b, 'grid-repo-count')[0]) : null; };
const press = async (p, el) => { assert.ok(el, 'the control is on the page'); await p.press(el); await p.refresh(); };

test('ACG-T7 §1 all, then Active now: rows, numbers and the repo count follow; a hidden agent is in no data-ids', async () => {
  const p = gridPage({ flow: flow() }); await p.ready;
  // brief "First order of repos: newest activity, then fixed until reload"; plan 2: later calls keep repoOrder, new repos after it. The page first drew Active (X only), so X stays above Y.
  assert.deepEqual(p.rowIds(), ['C1', 'C3', 'C2'], 'the first drawn order is kept');
  assert.deepEqual(ids(p), ['C1|build=a2+a1', 'C3|plan=x3', 'C3|check=x4', 'C2|plan=y1']);
  assert.deepEqual([count(p, 'Y'), count(p, 'X')], ['1', '2']);
  await press(p, byData(p.el, 'show', 'active')[0]);
  assert.deepEqual(p.rowIds(), ['C1', 'C3']);
  assert.deepEqual(ids(p), ['C1|build=a1', 'C3|plan=x3']);
  assert.equal(count(p, 'Y'), null, 'no chain of Y is shown: no box'); assert.equal(count(p, 'X'), '2');
  assert.equal(String(dat(p.cell('C1|build'), 'n')), '1');
  assert.ok(!p.cells().some((c) => p.idsOf(c).includes('a2') || p.idsOf(c).includes('x4')));
  p.a.destroy();
});

test('ACG-T7 §2 a repo chip keeps one repo', async () => {
  const p = gridPage({ flow: flow() }); await p.ready;
  await press(p, byData(p.el, 'repo-chip', 'Y')[0]);
  assert.deepEqual(p.rowIds(), ['C2']); assert.equal(count(p, 'X'), null); assert.equal(count(p, 'Y'), '1');
  await press(p, byData(p.el, 'repo-chip', 'X')[0]);
  assert.deepEqual(p.rowIds(), ['C1', 'C3']); assert.equal(count(p, 'X'), '2'); assert.deepEqual(ids(p), ['C1|build=a2+a1', 'C3|plan=x3', 'C3|check=x4']);
  p.a.destroy();
});

test('ACG-T7 §3 a colour chip keeps the agents of that colour; a chain without one goes', async () => {
  const p = gridPage({ flow: flow() }); await p.ready;
  const orange = byData(p.el, 'legend').find((e) => /^model:orange$/.test(dat(e, 'legend')));
  await press(p, orange);
  assert.deepEqual(p.rowIds(), ['C3', 'C2']);
  assert.deepEqual(ids(p), ['C3|plan=x3', 'C2|plan=y1']);
  assert.equal(count(p, 'X'), '1'); assert.equal(count(p, 'Y'), '1');
  p.a.destroy();
});

// chains as the server sends them: ask, ticket, agents, next, with the edges between them
const served = (k, repo, ags, edges) => ({ nodes: [{ id: `ask:${k}`, kind: 'ask', ticket: k, label: `prompt ${k}`, repo }, { id: `ticket:${k}`, kind: 'ticket', ticket: k, label: k, repo }, ...ags, { id: `next:${k}`, kind: 'next', ticket: k, label: 'running', repo }],
  edges: [[`ask:${k}`, `ticket:${k}`], ...edges].map(([from, to]) => ({ from, to })) });
const ag = (id, kind, state, repo, ticket, colour = 'green') => agent(id, null, { kind, state, repo, ticket, colour });
const join = (...l) => answer({ nodes: l.flatMap((x) => x.nodes), edges: l.flatMap((x) => x.edges) });
const A = () => served('T-1', 'north', [ag('L1', 'lead', 'active', 'north', 'T-1')], [['ticket:T-1', 'L1'], ['L1', 'next:T-1']]);
const B = () => served('T-2', 'south', [ag('L2', 'lead', 'ended', 'south', 'T-2'), ag('H2', 'helper', 'active', 'south', 'T-2')], [['ticket:T-2', 'L2'], ['L2', 'H2'], ['H2', 'next:T-2']]);
const C = () => served('T-3', 'south', [ag('L3', 'lead', 'active', 'south', 'T-3', 'orange'), ag('H3', 'helper', 'ended', 'south', 'T-3'), ag('H4', 'helper', 'active', 'south', 'T-3')], [['ticket:T-3', 'L3'], ['L3', 'H3'], ['H3', 'H4'], ['H4', 'next:T-3']]);
// each row: id, prompt label, and its pressable items
const table = (p) => p.rowIds().map((id) => { const r = byData(p.el, 'row', id)[0]; return [id, textOf(byClass(r, 'gp1')[0]), textOf(byClass(r, 'gp2')[0]), ...byClass(r, 'gleadbox').map((x) => dat(x, 'agent')), ...byClass(r, 'gextrabox').map((x) => textOf(byClass(x, 'gextra')[0]))]; });
const drawn = (p) => byData(p.svg(), 'node').map((n) => dat(n, 'node')).sort();
const lines = (p) => byData(p.svg(), 'edge').map((n) => dat(n, 'edge')).sort();

test('ACG-T7 §4 Active now: a helper that runs under an ended lead stays in its own row, repo and ticket', async () => {
  const p = gridPage({ flow: join(A(), B()) }, { show: 'active' }); await p.ready;
  assert.deepEqual(table(p), [['ask:T-1', 'prompt T-1', 'T-1', 'L1'], ['ask:T-2', 'prompt T-2', 'T-2', '+ 1 helper']]);
  assert.deepEqual([count(p, 'north'), count(p, 'south')], ['1', '1']);
  await openChain(p, 'ask:T-2');
  assert.deepEqual(drawn(p), ['H2', 'ask:T-2', 'next:T-2'], 'the ended lead stays hidden'); assert.deepEqual(lines(p), ['H2>next:T-2', 'ask:T-2>H2']);
  p.a.destroy();
});

test('ACG-T7 §4 a colour pick over Active now: the same', async () => {
  const p = gridPage({ flow: join(A(), C()) }, { show: 'active' }); await p.ready;
  await press(p, byData(p.el, 'legend', 'model:green')[0]);
  assert.deepEqual(table(p), [['ask:T-1', 'prompt T-1', 'T-1', 'L1'], ['ask:T-3', 'prompt T-3', 'T-3', '+ 1 helper']]);
  assert.equal(count(p, 'south'), '1');
  p.a.destroy();
});

test('ACG-T7 §4 the first chain of the page too', async () => {
  const p = gridPage({ flow: join(B(), A()) }, { show: 'active' }); await p.ready;
  assert.deepEqual(table(p), [['ask:T-2', 'prompt T-2', 'T-2', '+ 1 helper'], ['ask:T-1', 'prompt T-1', 'T-1', 'L1']]);
  p.a.destroy();
});

test('ACG-T7 §5 no filter: the boxes before the first ask keep a row of their own when they ended and the next chain runs', async () => {
  const lone = { nodes: [ag('L0', 'lead', 'ended', 'north'), { id: 'next:0', kind: 'next', label: 'ended' }], edges: [{ from: 'L0', to: 'next:0' }] };
  const p = gridPage({ flow: join(lone, A()) }); await p.ready;
  assert.deepEqual(table(p), [['lone:L0', 'no prompt found', 'no ticket', 'L0'], ['ask:T-1', 'prompt T-1', 'T-1', 'L1']]);
  await openChain(p, 'lone:L0'); assert.deepEqual(drawn(p), ['L0', 'next:0']);
  p.a.destroy();
});
