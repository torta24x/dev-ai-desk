// DFM-T3 [sev:high] Dev Desk T-0251 (and T-0252): where the box drawer puts rows, lines and heads (public/docs-box.js).
// Owner words (2026-12-24, verbatim): "even improvis ethe doc with better view to undersntad relation better use AC ERP uml diagram stup"
// DFM-T3 s1 BOX and heightOf: rows, the row for the rest, the foot line for a foot text or a mark of the box.
// DFM-T3 s2 rowY: the title, a row, an unknown row, a row behind "n more". s3 a box stands where it is placed, and its css rows are as high as the numbers say.
// Delta 2026-12-25 (T-0251): s4 takes runs of 95 px or more, s5 the small bow between columns 28 px apart (check of the plan, section 3).
// DFM-T3 s4 own curves, five pairs with the numbers of fieldPath, loopPath and underLanePath of the AC ERP System Map. s5 columns 28 px apart, same column, two widths, self.
// DFM-T3 s6 back lines pass 44 under the lowest box. s7 rows on either end, unknown row, row behind the rest. s8 given points are drawn exactly, self too.
// DFM-T3 s10 a line that goes through given gaps (via).
// DFM-T3 s9 the head lies at the end of the line, about 9 px, on the side the line comes from.
// The numbers of s4 to s6 are worked out by hand from the formulas in the System Map, typed here; nothing of the drawer is asked for them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathPoints } from './doc-geo.mjs';
import { box, curve, draw, edge, ends, near, need, nums, placed, row, rowsOf } from './fixtures/docs/box.mjs';
import { makeSheets, pageSheets } from './fixtures/docs/css.mjs';

const b = (rows, more = {}) => ({ id: 'a', title: 'A', kind: 'step', mark: null, rows: rowsOf(rows), file: null, ...more });
const mark = { code: 'gone', text: 'file is gone' };

test('DFM-T3 s1 the height of a box', () => {
  assert.deepEqual({ ...need('BOX') }, { head: 32, row: 19, foot: 1 }); const h = need('heightOf');
  const got = { none: h(b(0), 5), three: h(b(3), 5), five: h(b(5), 5), eight: h(b(8), 5), foot: h(b(0, { foot: '3 files' }), 5), mark: h(b(2, { mark }), 5), both: h(b(2, { mark, foot: '3 files' }), 5), rest: h(b(8, { mark }), 5), more: h(b(2, { more: 4 }), 5), rowMark: h({ ...b(0), rows: [row('x', { mark })] }, 5) };
  assert.deepEqual(got, { none: 33, three: 90, five: 128, eight: 147, foot: 51, mark: 89, both: 89, rest: 165, more: 90, rowMark: 52 });
});

test('DFM-T3 s2 the middle of a row', () => {
  const y = need('rowY'); const eight = b(8);
  assert.deepEqual([null, undefined, 'nobody', 'r0', 'r1', 'r4', 'r5', 'r7'].map((id) => y(eight, id, 5)), [16, 16, 16, 41.5, 60.5, 117.5, 136.5, 136.5]);
  assert.equal(y(b(5), 'r4', 5), 117.5, 'the last row that fits is itself');
});

test('DFM-T3 s3 a box stands where it is placed and its css is as high as the numbers say', () => {
  const p = draw(placed([box('a', 40, 60, 90, { rows: rowsOf(3) })])); const el = p.box('a'); const px = (k) => parseFloat(el.style[k] || el.style.getPropertyValue(k));
  assert.deepEqual([px('left'), px('top'), px('width'), px('height')], [40, 60, 220, 90]);
  const css = makeSheets(pageSheets()); const top = parseFloat(css.get(el, 'border-top-width')); assert.equal(top, 1); assert.equal(css.get(el, 'box-sizing'), 'border-box'); assert.equal(css.get(el, 'position'), 'absolute');
  const [head] = p.all('uml-head', el); assert.equal(top + parseFloat(css.get(head, 'height')), 32, 'border and title row are 32'); const rows = p.all('uml-row', el); assert.equal(rows.length, 3); for (const r of rows) assert.equal(css.get(r, 'height'), '19px');
});

// a: right edge 230, rows at 61.5, 80.5, 99.5, title 36, middle of the side 65. c: left edge 400, row 241.5, title 216, middle 226.
const a = () => box('a', 10, 20, 90, { rows: rowsOf(3) }), c = () => box('c', 400, 200, 52, { rows: rowsOf(1) });
test('DFM-T3 s4 five worked pairs', () => {
  const near1 = box('n', 330, 20, 33); const under = box('u', 10, 300, 52, { rows: rowsOf(1) });
  curve(draw(placed([a(), c()], [edge('a', 'c', { fromRow: 'r1' })])).d('a', 'c'), [230, 80.5, 294.6, 80.5, 335.4, 226, 400, 226], 'a row to the side of a box, 38% of the run');
  curve(draw(placed([a(), c()], [edge('c', 'a', { toRow: 'r0' })])).d('c', 'a'), [400, 216, 335.4, 216, 294.6, 61.5, 230, 61.5], 'to the left, title to a row');
  curve(draw(placed([a(), near1], [edge('a', 'n')])).d('a', 'n'), [230, 36, 268, 36, 292, 36.5, 330, 36.5], 'to the side, title to a title-only box');
  curve(draw(placed([a(), under], [edge('a', 'u')])).d('a', 'u'), [230, 36, 384, 36, 384, 326, 230, 326], 'the same column: round the right side, 34 + 120 at most');
  curve(draw(placed([a(), c(), box('low', 700, 300, 100)], [edge('a', 'c', { back: true })])).d('a', 'c'), [120, 110, 120, 531.667, 510, 531.667, 510, 252], 'back: foot to foot, under the lowest box');
});

test('DFM-T3 s5 columns close to each other: the bow never passes the middle, so the line has no kink', () => {
  for (const [x, bow] of [[258, 14], [290, 30], [320, 36], [240, 14]]) curve(draw(placed([a(), box('n', x, 120, 33)], [edge('a', 'n')])).d('a', 'n'), [230, 36, 230 + bow, 36, x - bow, 136.5, x, 136.5], `${x - 230} px apart`);
});
test('DFM-T3 s5 boxes over each other in x, of two widths, and a box with itself', () => {
  curve(draw(placed([a()], [edge('a', 'a', { fromRow: 'r0', toRow: 'r2' })])).d('a', 'a'), [230, 61.5, 286.8, 61.5, 286.8, 99.5, 230, 99.5], 'itself');
  const wide = box('w', 100, 300, 52, { rows: rowsOf(1), w: 300 }); const d = draw(placed([a(), wide], [edge('a', 'w', { toRow: 'r0' })])).d('a', 'w'); near(ends(d), [230, 36, 400, 341.5], 'each end on the right side of its own box');
  const xs = pathPoints(d).slice(1, -1).map(([x]) => x); assert.ok(Math.max(...xs) > 430, `it goes round the outer box: ${xs}`);
  const wrong = pathPoints(d).filter(([x, y]) => x > 101 && x < 399 && y > 301 && y < 351); assert.deepEqual(wrong, [], 'not through the wide box');
});

test('DFM-T3 s6 a back line passes 44 under the lowest box, whatever its two ends', () => {
  for (const [name, e] of [['title', {}], ['rows', { fromRow: 'r1', toRow: 'r0' }]]) {
    const d = draw(placed([a(), c(), box('low', 700, 300, 100)], [edge('c', 'a', { back: true, ...e })])).d('c', 'a'); const [, y0, , c1, , c2, , y3] = nums(d);
    assert.ok(Math.abs((y0 + 3 * c1 + 3 * c2 + y3) / 8 - 444) < 0.1, `${name}: lowest point ${(y0 + 3 * c1 + 3 * c2 + y3) / 8}`); near(ends(d), [510, 252, 120, 110], `${name}: from foot to foot`);
  }
});

test('DFM-T3 s7 rows at both ends, a row nobody knows, a row behind the rest', () => {
  const at = (e, maxRows = 12) => { const d = draw(placed([box('a', 10, 20, 90, { rows: rowsOf(3) }), box('m', 400, 100, 109, { rows: rowsOf(6) })], [edge('a', 'm', e)]), { maxRows }).d('a', 'm'); return ends(d); };
  near(at({ fromRow: 'r2', toRow: 'r1' }), [230, 99.5, 400, 160.5], 'row to row'); near(at({ fromRow: 'zz', toRow: 'r1' }), [230, 36, 400, 160.5], 'unknown row = the title'); near(at({ fromRow: 'r0', toRow: 'r5' }, 3), [230, 61.5, 400, 198.5], 'the row "n more"');
});

test('DFM-T3 s8 given points are drawn exactly, for a line to itself and a back line too', () => {
  const points = [[230, 80.5], [251.5, 80.5], [251.5, 14], [380, 14], [380, 226], [400, 226]]; const round = [[230, 98], [244, 98], [244, 61.5], [230, 61.5]];
  const p = draw(placed([a(), c()], [edge('a', 'c', { points }), edge('a', 'a', { points: round, back: true }), edge('c', 'a', { points: [...points].reverse(), back: true })]));
  const flat = (from, to) => pathPoints(p.d(from, to)).flat(); assert.deepEqual(flat('a', 'c'), points.flat()); assert.deepEqual(flat('a', 'a'), round.flat()); assert.deepEqual(flat('c', 'a'), [...points].reverse().flat());
});

test('DFM-T3 s9 the head lies at the end of the line, on the side it comes from', () => {
  const tip = (p, from, to) => { const g = p.group(from, to); const pts = p.paths(g, 'uml-tip').flatMap((n) => pathPoints(n.getAttribute('d'))); assert.ok(pts.length >= 3, 'a head is drawn'); return { pts, xs: pts.map(([x]) => x), ys: pts.map(([, y]) => y) }; };
  const has = (pts, x, y) => pts.some((q) => Math.hypot(q[0] - x, q[1] - y) < 0.6); const span = (v) => Math.max(...v) - Math.min(...v);
  const p = draw(placed([a(), c()], [edge('a', 'c', { points: [[230, 80.5], [300, 80.5], [300, 226], [400, 226]] }), edge('c', 'a', { toRow: 'r0' }), edge('a', 'c', { points: [[120, 110], [120, 150], [510, 150], [510, 200]] }), edge('a', 'c', { back: true })]));
  const right = tip(p, 'a', 'c'); assert.ok(has(right.pts, 400, 226)); assert.ok(Math.max(...right.xs) <= 400.6, 'not inside the box'); assert.ok(span(right.xs) >= 6 && span(right.xs) <= 10, `about 9 px long: ${span(right.xs)}`);
  const left = tip(p, 'c', 'a'); assert.ok(has(left.pts, 230, 61.5)); assert.ok(Math.min(...left.xs) >= 229.4, 'to the left: not inside the box');
  const nth = (i) => { const g = p.group('a', 'c', i); return p.paths(g, 'uml-tip').flatMap((n) => pathPoints(n.getAttribute('d'))); };
  const down = nth(1); assert.ok(has(down, 510, 200)); assert.ok(Math.max(...down.map(([, y]) => y)) <= 200.6, 'from above'); const up = nth(2); assert.ok(has(up, 510, 252)); assert.ok(Math.min(...up.map(([, y]) => y)) >= 251.4, 'from below');
});

test('DFM-T3 s10 via: a straight run between each two points, a curve with flat ends before, between and after them', () => {
  const via = [[300, 150], [340, 150], [360, 160], [380, 160]]; const p = draw(placed([a(), c()], [edge('a', 'c', { fromRow: 'r1', via }), edge('c', 'a', { toRow: 'r0', via: [...via].reverse() })]));
  const d = p.d('a', 'c'); assert.equal(d.replace(/[^A-Za-z]/g, ''), 'MCLCLC'); near(nums(d), [230, 80.5, 265, 80.5, 265, 150, 300, 150, 340, 150, 354, 150, 346, 160, 360, 160, 380, 160, 394, 160, 386, 226, 400, 226], 'there'); near(ends(d), [230, 80.5, 400, 226], 'there');
  near(ends(p.d('c', 'a')), [400, 216, 230, 61.5], 'and back'); const pts = pathPoints(d); assert.ok(pts.every(([x, y], i) => !i || (x >= pts[i - 1][0] - 0.01 && y >= pts[i - 1][1] - 0.01)), 'never back'); const tip = p.paths(p.group('a', 'c'), 'uml-tip').flatMap((n) => pathPoints(n.getAttribute('d'))); assert.ok(tip.every(([x]) => x >= 389 && x <= 400.6), 'the head lies at the box');
});
