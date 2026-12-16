// SHIP-T04 [sev:high] Dev Desk ship 12-16: Export image (T-0040) draws the graph as the screen shows it (T-0132 groups).
// Owner words (12-16): "Compplete all pending task for dev desk from the baord , quick , mass agents , ci and deploy".
// §1 exportSvg re-ran T-0132 grouping on the layout the page hands it: it folded cards the screen shows open (an opened
//    group, or "Show past as active") and wrote the folded geometry back into the page's own layout object.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as X from '../public/flowexport.js';
import * as F from '../public/flow.js';
import { makeDocument } from './fake-dom.mjs';

const NS = 'http://www.w3.org/2000/svg';
const T = 'T-0009';
const graph = { nodes: [{ id: `ask:${T}`, kind: 'ask', ticket: T, label: 'ask' }, { id: `ticket:${T}`, kind: 'ticket', ticket: T, label: T },
  ...[1, 2, 3, 4].map((i) => ({ id: `H${i}`, kind: 'helper', ticket: T, label: `helper ${i}`, colour: 'blue', model: 'claude-sonnet-5', state: 'ended', loop: { role: 'build' } }))],
edges: [[`ask:${T}`, `ticket:${T}`], ...[1, 2, 3, 4].map((i) => [`ticket:${T}`, `H${i}`])].map(([from, to]) => ({ from, to })) };
const style = () => ({ getPropertyValue: (p) => ({ fill: 'rgb(1, 1, 1)', stroke: 'rgb(2, 2, 2)', 'font-size': '13px', filter: 'none', opacity: '1' })[p] ?? '' });

test('SHIP-T04 §1 the screen shows every card (groups off): the export keeps every card and leaves the page layout as it was', () => {
  const doc = makeDocument(); const act = doc.createElement('div'); act.className = 'act'; doc.body.append(act);
  const layout = F.layoutFlow(graph, { width: 1400 });
  const screen = doc.createElementNS(NS, 'svg'); screen.setAttribute('class', 'fgraph');
  F.drawFlow(screen, layout, { document: doc, groups: false });
  const before = JSON.stringify({ nodes: layout.nodes, groups: layout.groups ?? null, w: layout.width, h: layout.height });
  const shown = layout.nodes.length;
  const out = X.exportSvg({ doc, layout, host: act, getStyle: style, title: 't', time: 'now', legend: [], look: { stage: act, title: act, small: act } });
  assert.equal(JSON.stringify({ nodes: layout.nodes, groups: layout.groups ?? null, w: layout.width, h: layout.height }), before, 'page layout untouched');
  for (let i = 1; i <= 4; i++) assert.ok(out.xml.includes(`helper ${i}`), `card helper ${i} in the image (${shown} cards on screen)`);
});
