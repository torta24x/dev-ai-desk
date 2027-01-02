// ACG-T9 [sev:high] Dev Desk T-0447 (brief 13): a press on a first prompt opens ONE chain as today's graph; the crumb "All chains" brings the grid back.
// Owner words (2026-01-02, verbatim): "take best guess by the context and work uninterrupted"
// §1 the [data-node] boxes are the same ids as drawFlow(layoutFlow) of { ...graph, nodes, edges } of that chain (R7). Mutant: the whole graph drawn.
// §2 the crumb "All chains" brings the grid back at the same view y. Mutant: the view reset to the top.
// §3 nothing in the chain view carries a grid item. Mutant: grid and graph both drawn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../public/flow.js';
import { makeDocument } from './fake-dom.mjs';
import { chains, withEdges, answer, gridPage, openChain, byClass, byData, byTest, dat, textOf, camY, settle } from './helpers/grid.mjs';

const graph = () => withEdges(chains(Array.from({ length: 24 }, (_, i) => ({ id: `m${i}`, ask: { repo: i % 2 ? 'odd' : 'even', ticket: `T-${100 + i}`, label: `prompt ${i}` }, agents: [[`g${i}`, 'plan'], [`h${i}`, 'build', { state: i === 5 ? 'active' : 'ended' }]] }))));
const nodeIds = (root) => byData(root, 'node').map((e) => dat(e, 'node')).sort();
const expected = (g, id) => {
  const at = g.nodes.findIndex((n) => n.id === id); let end = g.nodes.findIndex((n, i) => i > at && n.kind === 'ask'); if (end < 0) end = g.nodes.length;
  const nodes = g.nodes.slice(at, end); const has = new Set(nodes.map((n) => n.id));
  const sub = { ...g, nodes, edges: g.edges.filter((e) => has.has(e.from) && has.has(e.to)) };
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg'); svg.setAttribute('class', 'fgraph');
  F.drawFlow(svg, F.layoutFlow(sub), { document: doc }); return nodeIds(svg);
};

test('ACG-T9 §1 a press on a prompt draws only that chain, as the one-ticket graph of today', async () => {
  const g = graph(); const p = gridPage({ flow: answer(g) }); await p.ready;
  assert.equal(byData(p.el, 'node').length, 0, 'the grid has no data-node');
  await openChain(p, 'm7');
  const got = nodeIds(p.svg());
  assert.ok(got.length > 2); assert.deepEqual(got, expected(g, 'm7'));
  assert.ok(!got.some((id) => /m8|g8|h8|g6|h6/.test(id)), 'no other chain');
  assert.equal(byTest(p.el, 'grid-cell').length, 0); assert.equal(byClass(p.svg(), 'gheads').length, 0, 'no grid item in the chain view');
  p.a.destroy();
});

test('ACG-T9 §2 the crumb All chains brings the grid back at the same view', async () => {
  const g = graph(); const p = gridPage({ flow: answer(g) }); await p.ready;
  await p.doc.fire(p.svg(), 'wheel', { deltaY: 200 }); await settle();
  const y = camY(p.svg()); assert.ok(y < 0, `scrolled (y ${y})`);
  const rows = p.rowIds();
  await openChain(p, 'm20');
  const crumb = byClass(p.el, 'crumb').find((c) => textOf(c) === 'All chains'); assert.ok(crumb, 'the crumb All chains');
  await p.press(crumb);
  assert.deepEqual(p.rowIds(), rows); assert.equal(byData(p.el, 'node').length, 0);
  assert.equal(camY(p.svg()), y);
  p.a.destroy();
});
