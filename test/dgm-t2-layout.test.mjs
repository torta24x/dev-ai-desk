// DGM-T2 [sev:high] Dev Desk T-0252 Docs tab, Diagrams: where every box, line and label stands (public/docs-graphs-layout.js).
// Owner words (2026-12-25, verbatim): "Alsot the Graph that we made to follow the process og developmet tot test and deployim is not visblae here , it hsould be" and "and more such loop , harness , groag need to bvisble there"
// DGM-T2 s1 the three diagrams at a stage of 1146 (window 1366) and 1649 px (window 1920): no fault of the contract, no label left out where a box is passed.
// DGM-T2 s2 at 1649 px all three stand whole; at 1146 px a box is never under 148 px, and only at that floor may the stage be wider than the window.
// DGM-T2 s3 three hundred made-up diagrams from a fixed seed, at the two widths by turns: no fault of the contract.
// DGM-T2 s4 the same input gives the same picture and is not changed. s5 small and odd diagrams: one box, no line, a row cut off, a band "New".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOX, heightOf, rowY } from './fixtures/docsgraphs/box-stand-in.mjs';
import { checkPlaced, SHAPES, shape } from './fixtures/docsgraphs/contract.mjs';

const lib = await import('../public/docs-graphs-layout.js').catch((e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; });
const kit = { BOX, heightOf, rowY }, SMALL = 1146, BIG = 1649;
const place = (graph, w) => { assert.equal(typeof lib.layoutGraph, 'function', 'layoutGraph is not there'); return lib.layoutGraph(graph, { w, ...kit }); };
const faults = (graph, w) => checkPlaced(place(graph, w), { graph, ...kit });
const none = (list, why) => assert.deepEqual(list.slice(0, 6), [], `${why}: ${list.length}`);
const freeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };

for (const [name, graph] of Object.entries(SHAPES)) for (const w of [SMALL, BIG]) test(`DGM-T2 s1 ${name} at ${w} px: nothing over anything, every label in its place`, () => {
  none(faults(graph, w), name); for (const b of place(graph, w).boxes) assert.equal(b.h, heightOf(b, name === 'harness' ? 8 : 5), `${b.id} is as high as its rows`);
  const lost = place(graph, w).edges.filter((e) => e.label && !e.labelAt).map((e) => `${e.from}>${e.to}`); assert.deepEqual(lost.filter((l) => l !== 'checks>redlogs'), [], 'labels left out'); // that one goes up in one gap and passes no box: its word stands in the tooltip
});

test('DGM-T2 s2 whole at 1649 px, never under 148 px at 1146 px', () => {
  // the widths of the probe that the plan was checked with: never smaller boxes, never a wider stage
  for (const [name, wide, small] of [['process', 183, 1437], ['loops', 220, 1216], ['harness', 246, 1157]]) {
    const big = place(SHAPES[name], BIG), low = place(SHAPES[name], SMALL);
    assert.ok(big.w <= BIG, `${name} is ${big.w} wide at ${BIG}`); assert.ok(big.boxes[0].w >= wide, `${name}: boxes of ${big.boxes[0].w}, not ${wide} or more`);
    assert.ok(low.boxes[0].w === 148 || (low.boxes[0].w > 148 && low.w <= SMALL), `${name}: the floor`); assert.ok(low.w <= small + 1, `${name} is ${low.w} wide at ${SMALL}, not ${small} or less`);
  }
  assert.ok(place(SHAPES.process, BIG).h <= 1080 - 162, 'the process stands whole under the top 15% of 1080');
});

// A made-up diagram: 1 to 3 bands, 2 to 6 columns, 1 to 4 boxes in a stack. A box takes no more lines at a side than it has room for.
const LABELS = ['ok', 'red', 'green', 'ready', 'need-context', 'after rework', 'fourteen chars'];
function madeUp(seed) {
  let s = seed * 2654435761 >>> 0; const rnd = (n) => { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return ((s ^ (s >>> 13)) >>> 0) % n; };
  const kind = ['process', 'loops', 'harness'][rnd(3)], cols = 2 + rnd(5), rows = {}, marks = {}; let n = 0;
  const bands = Array.from({ length: 1 + rnd(3) }, (_, b) => Array.from({ length: b ? 1 + rnd(cols) : cols }, () => Array.from({ length: 1 + rnd(b ? 2 : 4) }, () => { const id = `n${++n}`; rows[id] = rnd(3) ? rnd(10) : 0; if (!rnd(4)) marks[id] = 'planned'; return id; })));
  const ids = bands.flat(2), out = {}, into = {}, room = (id) => Math.min(4, 1 + Math.floor((rows[id] + 1) / 2)), seen = new Set(), lines = [];
  for (let i = 0; i < n * 2 && ids.length > 1; i++) {
    const a = ids[rnd(ids.length)], b = ids[rnd(ids.length)]; if (a === b || seen.has(`${a}>${b}`) || (out[a] ?? 0) >= room(a) || (into[b] ?? 0) >= room(b)) continue;
    seen.add(`${a}>${b}`); out[a] = (out[a] ?? 0) + 1; into[b] = (into[b] ?? 0) + 1;
    lines.push(`${rnd(5) ? '' : '<'}${a}>${b}${rnd(2) ? ` ${LABELS[rnd(LABELS.length)]}` : ''}`);
  }
  for (const id of ids) if (rows[id] > 1 && !out[id] && rows[id] <= 5 && !rnd(2)) lines.push(`${id}.r${rows[id]}>${id}.r1`);
  return shape(kind, { heads: rnd(2) ? bands[0].map((_, c) => `Head ${c + 1}`) : [], place: bands, rows, marks, lines });
}
test('DGM-T2 s3 three hundred made-up diagrams', () => {
  const bad = []; let lines = 0, labels = 0;
  for (let i = 1; i <= 300; i++) { const g = madeUp(i); lines += g.edges.length; labels += g.edges.filter((e) => e.label).length; const w = i % 2 ? SMALL : BIG; bad.push(...faults(g, w).map((f) => `seed ${i} at ${w}: ${f}`)); }
  assert.ok(lines > 2000 && labels > 1000, `the shapes hold ${lines} lines and ${labels} labels`); // else the test says nothing
  none(bad, `${new Set(bad.map((b) => b.split(' at ')[0])).size} of 300 diagrams have a fault`);
});

test('DGM-T2 s4 the same input gives the same picture and is not changed', () => {
  for (const graph of Object.values(SHAPES)) { const mine = freeze(structuredClone(graph)); assert.deepEqual(place(mine, BIG), place(structuredClone(graph), BIG)); assert.deepEqual(mine, graph); }
});

test('DGM-T2 s5 small and odd diagrams', () => {
  const none2 = (g, why) => { for (const w of [SMALL, BIG]) none(faults(g, w), why); };
  none2(shape('loops', { place: [[['a']]], lines: [] }), 'one box'); none2(shape('process', { place: [[['a', 'b']]], lines: ['a>b go'] }), 'one stack with a label');
  const cut = shape('process', { place: [[['a'], ['b']]], rows: { a: 9, b: 9 }, lines: ['a.r8>b go', 'a.r1>b.r9 on'] }); none2(cut, 'rows cut off');
  const p = place(cut, BIG), y = p.boxes[0].y + 32 + 19 * 5.5; assert.equal(p.edges[0].points[0][1], y, 'a line of a cut row leaves the "n more" row');
  const more = structuredClone(SHAPES.process); more.place.push([['extra']]); more.bands = [null, null, null, 'New']; more.boxes.push({ ...more.boxes[0], id: 'extra' }); more.edges.push({ from: 'run', fromRow: null, to: 'extra', toRow: null, label: 'new', back: false, mark: null }); none2(more, 'a new box in a last band');
});
