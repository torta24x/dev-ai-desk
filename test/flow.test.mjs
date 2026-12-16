// Seam: public/flow.js, the Flow card's pure helpers (layout, colours, chips and filters, camera) and its SVG drawing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import * as F from '../public/flow.js';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');

// Two chains: T-0042 with a lead and two helpers (one hands off to a third), and a session with no ticket.
const GRAPH = {
  nodes: [
    { id: 'ask:T-0042', kind: 'ask', label: 'show me the flow' }, { id: 'ticket:T-0042', kind: 'ticket', label: 'T-0042 Flow' },
    { id: 'L', kind: 'lead', label: 'manager', colour: 'green', model: 'claude-opus-5-5', state: 'active' },
    { id: 'H1', kind: 'helper', label: 'builder', colour: 'orange', model: 'claude-fable-1', state: 'active', blocked: true },
    { id: 'H2', kind: 'helper', label: 'checker', colour: 'blue', model: 'claude-sonnet-5-5', state: 'ended' },
    { id: 'H3', kind: 'helper', label: 'reviewer', colour: 'blue', model: 'claude-haiku-4-5', state: 'ended' },
    { id: 'next:T-0042', kind: 'next', label: 'running' },
    { id: 'ask:session:s1', kind: 'ask', label: 'tidy up' }, { id: 'S', kind: 'lead', label: 'solo', colour: 'green', state: 'ended' }, { id: 'next:session:s1', kind: 'next', label: 'ended' },
  ],
  edges: [['ask:T-0042', 'ticket:T-0042'], ['ticket:T-0042', 'L'], ['L', 'H1'], ['L', 'H2'], ['H2', 'H3'], ['H1', 'next:T-0042'], ['H3', 'next:T-0042'],
    ['ask:session:s1', 'S'], ['S', 'next:session:s1']].map(([from, to]) => ({ from, to })),
};

test('layout puts each kind in its column: asked, ticket, lead, helpers, hands off to, next', () => {
  const L = F.layoutFlow(GRAPH);
  const col = (id) => L.nodes.find((n) => n.id === id).col;
  assert.deepEqual(['ask:T-0042', 'ticket:T-0042', 'L', 'H1', 'H2', 'H3', 'next:T-0042'].map(col), [0, 1, 2, 3, 3, 4, 5]);
  assert.deepEqual(['ask:session:s1', 'S', 'next:session:s1'].map(col), [0, 2, 5]);
  const x = (id) => L.nodes.find((n) => n.id === id).x;
  assert.ok(x('ask:T-0042') < x('ticket:T-0042') && x('ticket:T-0042') < x('L') && x('L') < x('H1') && x('H1') < x('H3') && x('H3') < x('next:T-0042'));
});

test('layout gives every chain its own band, helpers stacked without overlap, and one path per edge', () => {
  const L = F.layoutFlow(GRAPH);
  assert.equal(L.bands.length, 2);
  const [a, b] = L.bands; assert.ok(a.y + a.h <= b.y, 'bands do not overlap');
  const boxes = L.nodes;
  for (const p of boxes) for (const q of boxes) if (p !== q) {
    const apart = p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y;
    assert.ok(apart, `${p.id} overlaps ${q.id}`);
  }
  assert.equal(L.edges.length, GRAPH.edges.length);
  assert.ok(L.edges.every((e) => /^M[\d.]+ [\d.]+ C/.test(e.d)));
  assert.ok(L.width >= Math.max(...boxes.map((n) => n.x + n.w)) && L.height >= Math.max(...boxes.map((n) => n.y + n.h)));
});

test('an empty graph lays out to nothing, and a cycle in the data never hangs the layout', () => {
  assert.deepEqual(F.layoutFlow({ nodes: [], edges: [] }).nodes, []);
  const loop = { nodes: [{ id: 'a', kind: 'helper' }, { id: 'b', kind: 'helper' }], edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }] };
  assert.equal(F.layoutFlow(loop).nodes.length, 2);
});

test('model colours map to page classes only: orange is Fable, green is Opus, every other is blue', () => {
  assert.equal(F.colourClass('orange'), 'm-fable'); assert.equal(F.colourClass('green'), 'm-opus');
  assert.equal(F.colourClass('blue'), 'm-other'); assert.equal(F.colourClass(undefined), 'm-other');
  assert.equal(F.modelLabel('claude-opus-5-5'), 'Opus 5.5'); assert.equal(F.modelLabel('claude-haiku-4-5-20251001'), 'Haiku 4.5');
  assert.equal(F.modelLabel('claude-fable-1'), 'Fable 1'); assert.equal(F.modelLabel(null), 'unknown'); assert.equal(F.modelLabel('gpt-x'), 'gpt-x');
});

const AGENTS = [{ id: 'a', state: 'active' }, { id: 'b', state: 'ended' }, { id: 'c', state: 'ended' }];
test('agent chips: Active, Ended, All with counts, and the filter they pick', () => {
  assert.deepEqual(F.agentChips(AGENTS).map((c) => [c.value, c.label, c.count]), [['active', 'Active', 1], ['ended', 'Ended', 2], ['all', 'All', 3]]);
  assert.deepEqual(F.filterAgents(AGENTS, 'active').map((a) => a.id), ['a']);
  assert.deepEqual(F.filterAgents(AGENTS, 'ended').map((a) => a.id), ['b', 'c']);
  assert.deepEqual(F.filterAgents(AGENTS, 'all').map((a) => a.id), ['a', 'b', 'c']);
});

const TASKS = [
  { id: '1', ticket: 'T-0042', model: 'claude-opus-5-5', finished: 30, colour: 'green' },
  { id: '2', ticket: 'T-0007', model: 'claude-sonnet-5-5', finished: 50, colour: 'blue' },
  { id: '3', ticket: 'T-0042', model: 'claude-sonnet-5-5', finished: 10, colour: 'blue' },
  { id: '4', ticket: null, model: 'claude-opus-5-5', finished: 40, colour: 'green' },
];
test('done-task chips by ticket and by model carry counts, and the filters combine, newest first', () => {
  const c = F.taskChips(TASKS);
  assert.deepEqual(c.tickets.map((x) => [x.value, x.label, x.count]), [[null, 'All', 4], ['T-0007', 'T-0007', 1], ['T-0042', 'T-0042', 2], ['', 'No ticket', 1]]);
  assert.deepEqual(c.models.map((x) => [x.value, x.count, x.colour]), [[null, 4, null], ['Opus 5.5', 2, 'green'], ['Sonnet 5.5', 2, 'blue']]);
  assert.deepEqual(F.filterTasks(TASKS, {}).map((t) => t.id), ['2', '4', '1', '3']);
  assert.deepEqual(F.filterTasks(TASKS, { ticket: 'T-0042' }).map((t) => t.id), ['1', '3']);
  assert.deepEqual(F.filterTasks(TASKS, { model: 'Sonnet 5.5' }).map((t) => t.id), ['2', '3']);
  assert.deepEqual(F.filterTasks(TASKS, { ticket: 'T-0042', model: 'Opus 5.5' }).map((t) => t.id), ['1']);
  assert.deepEqual(F.filterTasks(TASKS, { ticket: '' }).map((t) => t.id), ['4']);
});

test('camera: wheel zoom keeps the point under the pointer still, within limits; focus centres a node', () => {
  const v = F.zoomAt({ x: 0, y: 0, k: 1 }, 2, 100, 50);
  assert.deepEqual(v, { x: -100, y: -50, k: 2 }); // world point (100, 50) stays at screen (100, 50)
  assert.equal(F.zoomAt({ x: 0, y: 0, k: 1 }, 100, 0, 0).k, F.ZOOM.max);
  assert.equal(F.zoomAt({ x: 0, y: 0, k: 1 }, 0.001, 0, 0).k, F.ZOOM.min);
  const f = F.focusOn({ x: 100, y: 100, w: 200, h: 60 }, { w: 1000, h: 600 }, 2);
  assert.deepEqual(f, { x: 500 - 200 * 2, y: 300 - 130 * 2, k: 2 });
});

test('one summary row (owner 12-04): chains by outcome, agents running, one count per model, tasks done, tokens, need you', () => {
  const ws = { chains: { total: 3, started: 2, done: 1, failed: 1, running: 1 }, models: [{ model: 'claude-opus-5-5', colour: 'green', count: 2 }], tasksDone: 4, failures: [] };
  const p = F.windowPoints(ws, { active: 3, tokens: 1520000, needYou: 4 });
  assert.deepEqual(p.map((x) => [x.k, x.v]), [['chains started', '2'], ['done', '1'], ['failed', '1'], ['running', '1'], ['agents running', '3'], ['Opus 5.5', '2'], ['tasks done', '4'], ['tokens used', '1.5M'], ['need you', '4']]);
  assert.equal(p.find((x) => x.k === 'Opus 5.5').colour, 'green'); assert.equal(p.find((x) => x.k === 'failed').warn, true); assert.equal(p.find((x) => x.k === 'need you').warn, true);
  assert.equal(F.windowPoints({ ...ws, chains: { ...ws.chains, failed: 0 } }, {}).find((x) => x.k === 'failed').warn, false);
  assert.deepEqual(F.windowPoints(null, {}), []);
});

test('the SVG graph draws boxes with a filled model badge, model border classes, a non-colour blocked cue and drawn arrowheads', () => {
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  F.drawFlow(svg, F.layoutFlow(GRAPH), { document: doc });
  const nodes = svg.querySelectorAll('[data-node]');
  assert.equal(nodes.length, GRAPH.nodes.length);
  const g = (id) => nodes.find((n) => n.dataset.node === id);
  assert.match(g('H1').getAttribute('class'), /m-fable/); assert.match(g('L').getAttribute('class'), /m-opus/); assert.match(g('H2').getAttribute('class'), /m-other/);
  assert.match(g('H1').getAttribute('class'), /blocked/);
  assert.ok(g('H1').querySelectorAll('text').some((t) => t.textContent === 'BLOCKED'), 'blocked says so in words');
  assert.ok(g('L').querySelectorAll('rect').some((r) => /badge/.test(r.getAttribute('class') ?? '')), 'a filled badge');
  assert.ok(svg.querySelectorAll('marker').length >= 1, 'arrowheads are drawn');
  assert.equal(svg.querySelectorAll('[data-edge]').length, GRAPH.edges.length);
  assert.match(g('L').getAttribute('class'), /active/);
});

test('redrawing keeps the same node elements, so a state change animates instead of flashing', () => {
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  F.drawFlow(svg, F.layoutFlow(GRAPH), { document: doc });
  const before = svg.querySelectorAll('[data-node]').find((n) => n.dataset.node === 'H2');
  const changed = { ...GRAPH, nodes: GRAPH.nodes.map((n) => (n.id === 'H2' ? { ...n, state: 'active' } : n)) };
  F.drawFlow(svg, F.layoutFlow(changed), { document: doc });
  const after = svg.querySelectorAll('[data-node]').find((n) => n.dataset.node === 'H2');
  assert.equal(after, before); assert.match(after.getAttribute('class'), /active/);
  const box = after.querySelectorAll('rect')[0];
  F.drawFlow(svg, F.layoutFlow(changed), { document: doc, focus: 'H2' });
  assert.equal(after.querySelectorAll('rect')[0], box, 'a focus change keeps the shapes under the pointer');
  assert.match(after.getAttribute('class'), /focus/);
  const fewer = { nodes: GRAPH.nodes.filter((n) => n.id !== 'H3'), edges: GRAPH.edges.filter((e) => e.to !== 'H3' && e.from !== 'H3') };
  F.drawFlow(svg, F.layoutFlow(fewer), { document: doc });
  assert.equal(svg.querySelectorAll('[data-node]').length, GRAPH.nodes.length - 1);
});

test('every text size in the Flow files is driven by --fs-bump, no arrow or dot is typed as a label, and motion respects reduced motion', () => {
  for (const f of ['flow.js', 'flow.css', 'activity.js', 'cards.js', 'flowexport.js']) {
    const src = readFileSync(join(PUBLIC, f), 'utf8');
    const raw = [...src.matchAll(/font(?:-size)?\s*:\s*([^;}'"]+)/g)].map((m) => m[1].trim()).filter((v) => /^[\d.]+(px|em|rem)\b/.test(v));
    assert.deepEqual(raw, [], `${f} has a text size not driven by --fs-bump`);
    assert.doesNotMatch(src, /[←-⇿▲-◅‹›«»•·●○◉]|\\2[15][0-9A-F]{2}|\\u2[0-9a-f]{3}/i, `${f} types an arrow or dot symbol`);
    assert.doesNotMatch(src, /font-size="\d/, `${f} sets an SVG text size in raw units`);
  }
  assert.match(readFileSync(join(PUBLIC, 'flow.css'), 'utf8'), /@media \(prefers-reduced-motion:reduce\)/);
});

test('fitting the graph keeps text readable: width only, never above full size', () => {
  const L = { width: 1500, height: 900 };
  assert.deepEqual(F.fitView(L, { w: 3000, h: 300 }), { x: 750, y: 0, k: 1 });
  // Δ 2026-12-05 (T-0092 "bigger cards"): the fit never shrinks below FIT_MIN
  assert.deepEqual(F.fitView(L, { w: 750, h: 300 }), { x: 0, y: 0, k: 0.85 });
});

test('page rules in CSS (owner 12-04): the stage fills the window height, the options bar is sticky, past agents are grey unless shown as active', () => {
  const css = readFileSync(join(PUBLIC, 'flow.css'), 'utf8');
  const rule = (sel) => { const i = css.indexOf(sel + '{'); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };
  assert.match(rule('.fstage'), /height:[^;]*100vh/); assert.doesNotMatch(rule('.fstage'), /--stage-h/);
  assert.match(rule('.ftoolbar'), /position:sticky/); assert.match(rule('.ftoolbar'), /top:0/); assert.match(rule('.ftoolbar'), /background/);
  assert.match(rule('.act:not(.pastlive) .fnode.ended'), /grayscale/);
  assert.match(rule('.act:not(.pastlive) .frow.ended .mdot'), /background/);
});

test('a step no chain uses takes no room: without hand-offs the next column moves up', () => {
  const flat = { nodes: GRAPH.nodes.filter((n) => n.id !== 'H3'), edges: GRAPH.edges.filter((e) => e.to !== 'H3' && e.from !== 'H3') };
  const L = F.layoutFlow(flat); const full = F.layoutFlow(GRAPH);
  assert.deepEqual(L.columns.map((c) => c.label), ['OWNER ASKED', 'TICKET', 'LEAD AGENT', 'HELPER AGENTS (ONE TASK EACH)', 'NEXT']);
  assert.ok(L.width < full.width);
  const x = (lay, id) => lay.nodes.find((n) => n.id === id).x;
  assert.equal(x(L, 'next:T-0042'), x(full, 'H3'));
});

// Dev Desk round 4 (owner 2026-12-04): "the timer has been shifted to left" and "So the scroll is becoming infinite"
test('DDR4-T2 CSS: the time section is pushed to the right end (margin-left:auto) of a toolbar line that never wraps it under', () => {
  const css = readFileSync(join(PUBLIC, 'flow.css'), 'utf8');
  const rule = (sel) => { const i = css.indexOf(sel + '{'); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };
  assert.match(rule('.ftsec.fts-time'), /margin-left:auto/);
  assert.match(rule('.ftline'), /flex-wrap:wrap/); // Δ 2026-12-13 (T-0122 r2 R1): line 1 wraps at 1280 instead of cutting WINDOW off
});

test('DDR4-T1 camera clamp: a pan never leaves the graph more than a margin away from the stage edges', () => {
  const L = { width: 800, height: 400 }; const size = { w: 1000, h: 600 };
  assert.deepEqual(F.clampView({ x: 100, y: -16000, k: 1 }, L, size), { x: 100, y: -48, k: 1 });
  assert.deepEqual(F.clampView({ x: 100, y: 16000, k: 1 }, L, size), { x: 100, y: 248, k: 1 });
  assert.equal(F.clampView({ x: 0, y: -16000, k: 1 }, { width: 800, height: 2000 }, size).y, -1448);
  assert.deepEqual(F.clampView({ x: 3, y: 5, k: 1 }, L, size), { x: 3, y: 5, k: 1 }, 'a view inside the bounds is kept');
});
