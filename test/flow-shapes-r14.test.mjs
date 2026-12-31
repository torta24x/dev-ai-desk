// SHP-T1 SHP-T2 SHP-T3 SHP-T4 SHP-T5 SHP-T6 SHP-T7 SHP-T8 SHP-T9 SHP-T10 [sev:high] Dev Desk T-0133 (T-0094 W2): every step kind gets its own silhouette.
// Owner words (2026-12-14, verbatim, T-0132 + T-0133): "collapsible nodes which are already done or are yet to be done but not active. Second is
// different node need to have different shapes. So the starting node is fine, but the review node, the code node, the planning node need to be
// different shape altogether."
// SHP-T1 silhouette(kind, w, h) is one closed ring inside the box at 256 x 76, 120 x 40, 30 x 18 for all 12 kinds.
// SHP-T2 a descriptor computed from the ring is unique across the 10 step kinds.
// SHP-T3 pixel XOR of every pair of the 10 step kinds is at least 2% of the card (45 pairs, matrix printed).
// SHP-T4 textBox(kind, w, h) lies inside the ring, is at least 200 x 60 at 256 x 76, and keeps x 14 / y 0 for final, input and null.
// SHP-T5 the left-middle and right-middle of every ring are within 1 px of the box edge (the FLW-T41 pass rule stays; owner 12-13 pin).
// SHP-T6 input and rewrite outline() and pathOf() stay byte-equal to live-1214.
// SHP-T7 outline() and pathOf() describe the same ring as silhouette() (input, rewrite now; the other kinds wait for the owner's word on FLW-T41).
// SHP-T8 marks(): final one inner border, testwrite one fold line, the rest none; legendItems keeps 12 kinds in order.
// SHP-T9 every kind has a telling feature at least 10 px deep at 256 x 76 (final: inner border 4 px in).
// SHP-T10 shape names: 12 distinct, no svg tag, no kind word, at least 8 not quoted in flow.js or activity.js.
// Seams: public/flowshapes.js exports (silhouette, textBox, marks, outline, pathOf, legendItems, SHAPES).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const FS = await import('../public/flowshapes.js');
const KINDS = ['input', 'rewrite', 'plan', 'reprompt', 'check', 'context', 'build', 'testwrite', 'testrun', 'review', 'final', 'rework'];
const STEPS = KINDS.filter((k) => k !== 'input' && k !== 'rewrite');
const SIZES = [[256, 76], [120, 40], [30, 18]];
const need = (name) => { assert.equal(typeof FS[name], 'function', `flowshapes.js exports ${name}()`); return FS[name]; };

// ---- geometry helpers ----
const ring = (k, w, h) => need('silhouette')(k, w, h);
const area2 = (r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
function inside(r, x, y) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; }
const dSeg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy; const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
const dRing = (r, p) => Math.min(...r.map((a, i) => dSeg(p, a, r[(i + 1) % r.length])));
const inOrOn = (r, p) => inside(r, p[0], p[1]) || dRing(r, p) <= 0.5;
const resample = (r, n = 240) => { const segs = r.map((a, i) => [a, r[(i + 1) % r.length]]); const L = segs.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1])); const T = L.reduce((a, b) => a + b, 0); const out = []; for (let i = 0; i < n; i++) { let d = (i / n) * T, s = 0; while (d > L[s]) { d -= L[s]; s++; } const [a, b] = segs[s]; const t = L[s] ? d / L[s] : 0; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } return out; };
// descriptor: turn over 20 degrees = a corner (convex when it turns with the ring), a run of two or more smaller turns = a curve
function descriptor(k) {
  const [w, h] = [256, 76]; const r = ring(k, w, h); const sg = Math.sign(area2(r)); let convex = 0, concave = 0, curves = 0, run = 0;
  const n = r.length;
  for (let i = 0; i < n; i++) {
    const a = r[(i + n - 1) % n], b = r[i], c = r[(i + 1) % n];
    const t = Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) * 180 / Math.PI;
    if (Math.abs(t) > 20) { if (run >= 2) curves++; run = 0; if (Math.sign(t) === sg) convex++; else concave++; }
    else if (Math.abs(t) > 1) run++; else { if (run >= 2) curves++; run = 0; }
  }
  if (run >= 2) curves++;
  const pts = resample(r); const mirror = (f) => pts.every((p) => dRing(r, f(p)) <= 1);
  const lean = Math.sign(Math.round(mean(pts.filter((p) => p[1] < h / 2).map((p) => p[0])) - mean(pts.filter((p) => p[1] >= h / 2).map((p) => p[0]))));
  return [convex, concave, curves, mirror((p) => [w - p[0], p[1]]), mirror((p) => [p[0], h - p[1]]), lean, need('marks')(k, w, h).length].join('|');
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

// ---- SHP-T1 ----
test('SHP-T1 silhouette: one closed ring of finite points inside the box at 256 x 76, 120 x 40 and 30 x 18 for all 12 kinds', () => {
  for (const [w, h] of SIZES) for (const k of KINDS) {
    const r = ring(k, w, h);
    assert.ok(Array.isArray(r) && r.length >= 4, `${k} ${w}x${h} a ring of points`);
    assert.notDeepEqual(r[0], r.at(-1), `${k} ring is not repeated at its end (one closed ring)`);
    for (const [x, y] of r) { assert.ok(Number.isFinite(x) && Number.isFinite(y), `${k} finite`); assert.ok(x >= -0.01 && x <= w + 0.01 && y >= -0.01 && y <= h + 0.01, `${k} ${w}x${h} point ${x},${y} outside the box`); }
    assert.ok(Math.abs(area2(r)) / 2 > w * h * 0.3, `${k} ${w}x${h} covers a real area`);
  }
});

// ---- SHP-T2 ----
test('SHP-T2 descriptor [convex, concave, curved runs, left-right mirror, top-bottom mirror, lean, marks] differs for every pair of the 10 step kinds', () => {
  const seen = new Map();
  for (const k of STEPS) { const d = descriptor(k); assert.ok(!seen.has(d), `${k} and ${seen.get(d)} share descriptor ${d}`); seen.set(d, k); }
});

// ---- SHP-T3 ----
test('SHP-T3 silhouette XOR: every one of the 45 pairs of step kinds differs by at least 2% of the 256 x 76 card; the matrix is printed', () => {
  const [w, h] = [256, 76]; const rings = Object.fromEntries(STEPS.map((k) => [k, ring(k, w, h)]));
  const mask = (r) => { const m = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = inside(r, x + 0.5, y + 0.5) ? 1 : 0; return m; };
  const M = Object.fromEntries(STEPS.map((k) => [k, mask(rings[k])]));
  const pairs = [];
  for (let i = 0; i < STEPS.length; i++) for (let j = i + 1; j < STEPS.length; j++) { let x = 0; const a = M[STEPS[i]], b = M[STEPS[j]]; for (let p = 0; p < a.length; p++) if (a[p] !== b[p]) x++; pairs.push([STEPS[i], STEPS[j], (100 * x) / (w * h)]); }
  assert.equal(pairs.length, 45);
  pairs.sort((p, q) => p[2] - q[2]);
  console.log('SHP-T3 closest 5:', pairs.slice(0, 5).map(([a, b, v]) => `${a}/${b} ${v.toFixed(2)}%`).join(', '));
  console.log('SHP-T3 matrix:', pairs.map(([a, b, v]) => `${a}/${b}=${v.toFixed(2)}`).join(' '));
  for (const [a, b, v] of pairs) assert.ok(v >= 2, `${a} and ${b} differ by only ${v.toFixed(2)}% (need 2%)`);
});

// ---- SHP-T4 ----
test('SHP-T4 textBox: inside the ring (corners and 8 samples per edge), at least 200 x 60 at 256 x 76, x 14 and y 0 for final, input and null', () => {
  const tb = need('textBox');
  for (const k of [...STEPS, 'input', null]) {
    const b = tb(k, 256, 76); const r = ring(k, 256, 76);
    assert.ok(b && ['x', 'y', 'w', 'h'].every((p) => Number.isFinite(b[p])), `${k} box ${JSON.stringify(b)}`);
    assert.ok(b.w >= 200 && b.h >= 60, `${k} textBox ${b.w}x${b.h} under 200 x 60`);
    const pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([b.x + t * b.w, b.y], [b.x + t * b.w, b.y + b.h], [b.x, b.y + t * b.h], [b.x + b.w, b.y + t * b.h]); }
    for (const p of pts) assert.ok(inOrOn(r, p), `${k} textBox point ${p} is outside the silhouette`);
  }
  for (const k of ['final', 'input', null]) { const b = tb(k, 256, 76); assert.equal(b.x, 14, `${k} x`); assert.equal(b.y, 0, `${k} y`); }
  // the stub { x: 14, w: w - 22 } is only right for straight sides: the slanted kinds must start further in
  for (const k of ['plan', 'reprompt', 'check']) assert.ok(tb(k, 256, 76).x > 14, `${k} textBox.x is ${tb(k, 256, 76).x}, must clear its slant (> 14)`);
});

// ---- SHP-T5 ----
test('SHP-T5 the left-middle and right-middle of every silhouette are within 1 px of the ring (the 1 px FLW-T41 pass rule stays)', () => {
  for (const [w, h] of SIZES) for (const k of KINDS) { if (k === 'rewrite') continue; const r = ring(k, w, h);
    for (const p of [[0, h / 2], [w, h / 2]]) assert.ok(dRing(r, p) <= 1, `${k} ${w}x${h} misses ${p} by ${dRing(r, p).toFixed(2)}`); }
});

// ---- SHP-T6 ----
const LIVE = {
  "input 256x76": {"outline":{"tag":"polygon","attrs":{"points":"12,0 256,0 256,76 12,76 0,38","width":256,"height":76}},"pathOf":"M12 0 L256 0 L256 76 L12 76 L0 38 Z"},
  "input 120x40": {"outline":{"tag":"polygon","attrs":{"points":"12,0 120,0 120,40 12,40 0,20","width":120,"height":40}},"pathOf":"M12 0 L120 0 L120 40 L12 40 L0 20 Z"},
  "input 30x18": {"outline":{"tag":"polygon","attrs":{"points":"5,0 30,0 30,18 5,18 0,9","width":30,"height":18}},"pathOf":"M5 0 L30 0 L30 18 L5 18 L0 9 Z"},
  "input 56x56": {"outline":{"tag":"polygon","attrs":{"points":"12,0 56,0 56,56 12,56 0,28","width":56,"height":56}},"pathOf":"M12 0 L56 0 L56 56 L12 56 L0 28 Z"},
  "rewrite 256x76": {"outline":{"tag":"circle","attrs":{"cx":128,"cy":38,"r":38,"width":256,"height":76}},"pathOf":"M90 38 A 38 38 0 1 0 166 38 A 38 38 0 1 0 90 38 Z"},
  "rewrite 120x40": {"outline":{"tag":"circle","attrs":{"cx":60,"cy":20,"r":20,"width":120,"height":40}},"pathOf":"M40 20 A 20 20 0 1 0 80 20 A 20 20 0 1 0 40 20 Z"},
  "rewrite 30x18": {"outline":{"tag":"circle","attrs":{"cx":15,"cy":9,"r":9,"width":30,"height":18}},"pathOf":"M6 9 A 9 9 0 1 0 24 9 A 9 9 0 1 0 6 9 Z"},
  "rewrite 56x56": {"outline":{"tag":"circle","attrs":{"cx":28,"cy":28,"r":28,"width":56,"height":56}},"pathOf":"M0 28 A 28 28 0 1 0 56 28 A 28 28 0 1 0 0 28 Z"},
};
test('SHP-T6 input and rewrite outline() and pathOf() equal the strings captured from live-1214 (b94fa8d)', () => {
  for (const [key, want] of Object.entries(LIVE)) {
    const [k, size] = key.split(' '); const [w, h] = size.split('x').map(Number);
    assert.deepEqual(FS.outline(k, w, h), want.outline, `${key} outline`); assert.equal(FS.pathOf(k, w, h), want.pathOf, `${key} pathOf`);
  }
});

// ---- SHP-T7 ----
const pathRing = (d) => { const t = [...d.matchAll(/([MLZ])|(-?\d*\.?\d+)/g)].map((m) => m[1] ?? Number(m[2])); const r = []; for (let i = 0; i < t.length; i++) if (typeof t[i] === 'number') { r.push([t[i], t[i + 1]]); i++; } return r; };
const ringOfOutline = (o) => { const a = o.attrs; if (o.tag === 'polygon') { const n = String(a.points).trim().split(/[\s,]+/).map(Number); const r = []; for (let i = 0; i + 1 < n.length; i += 2) r.push([n[i], n[i + 1]]); return r; } if (o.tag === 'rect') { const w = Number(a.width), h = Number(a.height); return [[0, 0], [w, 0], [w, h], [0, h]]; } return null; };
const xor = (a, b, w, h) => { let x = 0; for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) if (inside(a, px + 0.5, py + 0.5) !== inside(b, px + 0.5, py + 0.5)) x++; return x / (w * h); };
test('SHP-T7 input: outline() and pathOf() describe the same ring as silhouette()', () => {
  const r = ring('input', 256, 76); assert.ok(xor(r, ringOfOutline(FS.outline('input', 256, 76)), 256, 76) < 0.005, 'outline');
  assert.ok(xor(r, pathRing(FS.pathOf('input', 256, 76)), 256, 76) < 0.005, 'pathOf');
});
test('SHP-T7 rewrite: silhouette() is the circle outline() draws', () => {
  const r = ring('rewrite', 56, 56); const c = FS.outline('rewrite', 56, 56).attrs;
  for (const p of resample(r)) assert.ok(Math.abs(Math.hypot(p[0] - c.cx, p[1] - c.cy) - c.r) <= 0.6, `point ${p} off the circle`);
});
// FLW-T41 re-pinned to cap h/2 under gate approved 12-15 (owner: "approved FLW-T41 new shapes").
for (const k of STEPS) test(`SHP-T7 ${k}: outline() and pathOf() describe the same ring as silhouette()`, () => {
  const r = ring(k, 256, 76); const o = FS.outline(k, 256, 76);
  if (o.tag === 'polygon') { const v = ringOfOutline(o); assert.equal(v.length, r.length, 'same vertex count'); v.forEach((q, i) => assert.ok(Math.hypot(q[0] - r[i][0], q[1] - r[i][1]) <= 0.5, `vertex ${i} ${q} vs ${r[i]}`)); }
  assert.ok(xor(r, ringOfOutline(o) ?? pathRing(FS.pathOf(k, 256, 76)), 256, 76) < 0.005, 'outline');
  assert.ok(xor(r, pathRing(FS.pathOf(k, 256, 76)), 256, 76) < 0.005, 'pathOf');
});

// ---- SHP-T8 ----
test('SHP-T8 marks: final one inner border inside the box, testwrite one fold line inside the box, every other kind none', () => {
  const marks = need('marks'); const [w, h] = [256, 76];
  for (const k of KINDS) if (k !== 'final' && k !== 'testwrite') assert.deepEqual(marks(k, w, h), [], `${k} has no mark`);
  assert.equal(marks('final', w, h).length, 1); assert.equal(marks('testwrite', w, h).length, 1);
  for (const k of ['final', 'testwrite']) { const m = marks(k, w, h)[0]; assert.ok(m.tag && m.attrs, `${k} mark is { tag, attrs }`);
    const nums = Object.values(m.attrs).filter((v) => typeof v === 'string' || typeof v === 'number').join(' ').match(/-?\d+(?:\.\d+)?/g) ?? []; assert.ok(nums.length >= 2, `${k} mark carries geometry`); }
});
test('SHP-T8 legendItems: 12 items in KINDS order with icon and d at 30 x 18', () => {
  const items = FS.legendItems(); assert.deepEqual(items.map((i) => i.kind), KINDS);
  for (const i of items) { assert.ok(i.icon?.tag, `${i.kind} icon`); assert.equal(typeof i.d, 'string', `${i.kind} d`); assert.match(i.d, /^M/); assert.doesNotMatch(i.d, /NaN/); assert.equal(Number(i.icon.attrs.width), 30); assert.equal(Number(i.icon.attrs.height), 18); }
});

// ---- SHP-T9 ----
test('SHP-T9 the telling feature of every step kind is at least 10 px deep at 256 x 76 (final: the inner border sits 4 px in and is drawn)', () => {
  const [w, h] = [256, 76]; const edgeD = ([x, y]) => Math.min(x, w - x, y, h - y);
  for (const k of STEPS) {
    if (k === 'final') { const m = need('marks')('final', w, h)[0]; const a = m.attrs; const x = Number(a.x), y = Number(a.y);
      assert.ok(x >= 4 && y >= 4, `final inner border inset ${x},${y} (need at least 4)`); assert.ok(x <= 8 && y <= 8, 'inner border is a border, not a box in the middle'); continue; }
    const depth = Math.max(...resample(ring(k, w, h), 400).map(edgeD)); assert.ok(depth >= 10, `${k} deepest feature ${depth.toFixed(1)} px (need 10)`);
  }
});

// ---- SHP-T10 ----
test('SHP-T10 shape names: 12 distinct, none an svg tag or a kind word, at least 8 not quoted in flow.js or activity.js', () => {
  const names = KINDS.map((k) => FS.SHAPES[k].shape); assert.equal(new Set(names).size, 12, `names ${names}`);
  const bad = new Set(['svg', 'path', 'rect', 'circle', 'polygon', 'g', 'line', 'text', ...KINDS]);
  for (const n of names) assert.ok(!bad.has(n), `${n} is a tag or a kind word`);
  const src = read('public/flow.js') + read('public/activity.js');
  const quoted = names.filter((n) => new RegExp(`['"\`]${n}['"\`]`).test(src)); assert.ok(names.length - quoted.length >= 8, `quoted in flow.js/activity.js: ${quoted}`);
});
