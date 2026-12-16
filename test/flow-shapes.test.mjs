// FLW-T41 FLW-T42 FLW-T43 FLW-T44 [sev:high] Dev Desk T-0121: one catalog of step shapes, the rewrite disk, the layout around it, the shapes legend (page side).
// Owner words (2026-12-13, verbatim): "build the prompt rewrite step first with opus medium ... one of the nodes before the planning ... visible in the graph ... a smaller circular disk with rewrite kind of a remark ... different shapes for different kind of operations. So reviewing ... building ... testing ... test cases ... planning ... input ... reprompting will be separate ... a set of catalog for these, and then represent that in dev desk accordingly."
// FLW-T41 catalog public/flowshapes.js: 12 kinds in order, labels, 12 distinct shapes and outlines, kindOf table, outline geometry (touches left and right middle, inside the box, bevel <= 12), no imports and no DOM.
// FLW-T42 drawing: sh-<kind> class and data-shape, .fbox tag from the catalog, rewrite circle with REWRITE, model/blocked/mismatch classes, final card box 256 x 76, redraw keeps or rebuilds elements, no shape name literal in flow.js / activity.js.
// FLW-T41 (r2) pathOf: one closed path d per kind, inside the box, same vertices as the polygon, two A 7 7 arcs for the disk, null kind a rounded rect, 12 distinct at 22 x 14.
// FLW-T42 (r2) strip guard: .fstrip drawn for a loop-less agent only, never for the 12 shaped kinds.
// FLW-T43 layout: no-rewrite graph deep-equals the fixture captured from base 5380dab; with a rewrite node the disk sits before plan r1, centred on its row, edges meet its left and right middle, REWRITE column head; loopHeads key 2.1; (r2) head words do not overlap their next head (9.2 px per char).
// FLW-T44 legend: .fshapekey with the 12 labels in catalog order, (r2) aria-hidden span icons cut by --shape, no svg in the key, one svg (the graph) in the card; the model legend is untouched.
// Seams: public/flowshapes.js exports (KINDS, SHAPES, kindOf, outline, legendItems), layoutFlow / drawFlow in public/flow.js, loopHeads in public/chainflow.js, the legend built by public/activity.js through wireCards.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import * as F from '../public/flow.js';
import * as CF from '../public/chainflow.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
// flowshapes.js does not exist until W3 lands: load it softly so each test goes red on its own, not the whole file at import.
let FS = null;
try { FS = await import('../public/flowshapes.js'); } catch { /* red until W3 */ }
const fs = () => { assert.ok(FS, 'public/flowshapes.js exists'); return FS; };

const KINDS = ['input', 'rewrite', 'plan', 'reprompt', 'check', 'context', 'build', 'testwrite', 'testrun', 'review', 'final', 'rework'];
const LABELS = ['Input', 'Rewrite', 'Plan', 'Re-prompt', 'Check', 'Context', 'Build', 'Test cases', 'Test run', 'Review', 'Final', 'Rework'];
const TAGS = new Set(['path', 'circle', 'rect', 'polygon']);

// ---- geometry: sample an outline into points ----
function pathPoints(d) {
  const toks = [...d.matchAll(/([MmLlHhVvCcSsQqTtAaZz])|(-?\d*\.?\d+(?:e-?\d+)?)/g)].map((m) => (m[1] ?? Number(m[2])));
  const pts = []; let i = 0, cmd = null, x = 0, y = 0, sx = 0, sy = 0;
  const num = () => toks[i++]; const add = (px, py) => { pts.push([px, py]); };
  const bez = (p0, c, p3) => { for (let t = 0; t <= 1.0001; t += 0.05) { let q = p0; if (c.length === 2) q = [(1 - t) ** 3 * p0[0] + 3 * (1 - t) ** 2 * t * c[0][0] + 3 * (1 - t) * t * t * c[1][0] + t ** 3 * p3[0], (1 - t) ** 3 * p0[1] + 3 * (1 - t) ** 2 * t * c[0][1] + 3 * (1 - t) * t * t * c[1][1] + t ** 3 * p3[1]];
    else q = [(1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0][0] + t * t * p3[0], (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[0][1] + t * t * p3[1]]; add(q[0], q[1]); } };
  while (i < toks.length) {
    if (typeof toks[i] === 'string') cmd = toks[i++];
    const rel = cmd === cmd.toLowerCase(); const C = cmd.toUpperCase();
    const px = (v) => (rel ? x + v : v), py = (v) => (rel ? y + v : v);
    if (C === 'Z') { add(sx, sy); x = sx; y = sy; continue; }
    if (C === 'M') { x = px(num()); y = py(num()); sx = x; sy = y; add(x, y); cmd = rel ? 'l' : 'L'; }
    else if (C === 'L') { x = px(num()); y = py(num()); add(x, y); }
    else if (C === 'H') { x = rel ? x + num() : num(); add(x, y); }
    else if (C === 'V') { y = rel ? y + num() : num(); add(x, y); }
    else if (C === 'C') { const c1 = [px(num()), py(num())], c2 = [px(num()), py(num())], e = [px(num()), py(num())]; bez([x, y], [c1, c2], e); [x, y] = e; }
    else if (C === 'Q') { const c1 = [px(num()), py(num())], e = [px(num()), py(num())]; bez([x, y], [c1], e); [x, y] = e; }
    else if (C === 'A') { i += 5; x = px(num()); y = py(num()); add(x, y); } // arcs: end point only
    else if (C === 'S' || C === 'T') { const c = C === 'S' ? 4 : 2; const v = []; for (let k = 0; k < c; k++) v.push(num()); x = px(v[c - 2]); y = py(v[c - 1]); add(x, y); }
    else throw new Error(`path command ${cmd}`);
  }
  return pts;
}
function polyline(o) {
  const a = o.attrs;
  if (o.tag === 'path') return { pts: pathPoints(a.d) };
  if (o.tag === 'polygon') { const n = String(a.points).trim().split(/[\s,]+/).map(Number); const pts = []; for (let k = 0; k + 1 < n.length; k += 2) pts.push([n[k], n[k + 1]]); pts.push(pts[0]); return { pts }; }
  if (o.tag === 'rect') { const x = Number(a.x ?? 0), y = Number(a.y ?? 0), w = Number(a.width), h = Number(a.height); return { pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]] }; }
  if (o.tag === 'circle') return { circle: { cx: Number(a.cx), cy: Number(a.cy), r: Number(a.r) } };
  throw new Error(`tag ${o.tag}`);
}
const distSeg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1]; const L = dx * dx + dy * dy; const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)); };
const near = (shape, p) => (shape.circle ? Math.abs(Math.hypot(p[0] - shape.circle.cx, p[1] - shape.circle.cy) - shape.circle.r) : Math.min(...shape.pts.slice(1).map((q, k) => distSeg(p, shape.pts[k], q))));

// ---- FLW-T41 ----
test('FLW-T41 the catalog: 12 kinds in order, their labels, 12 distinct shape names, 12 distinct outlines, rewrite is a smaller disk', () => {
  const S = fs();
  assert.deepEqual(S.KINDS, KINDS);
  assert.deepEqual(KINDS.map((k) => S.SHAPES[k]?.label), LABELS);
  const names = KINDS.map((k) => S.SHAPES[k]?.shape); assert.ok(names.every((n) => typeof n === 'string' && n), `shape names ${names}`);
  assert.equal(new Set(names).size, 12, `12 distinct shape names (${names})`);
  assert.equal(new Set(KINDS.map((k) => JSON.stringify(S.outline(k, 256, 76)))).size, 12, '12 distinct outlines at 256 x 76');
  assert.equal(S.SHAPES.rewrite.shape, 'disk'); assert.ok(S.SHAPES.rewrite.size > 0 && S.SHAPES.rewrite.size < 76, `size ${S.SHAPES.rewrite.size}`);
});

test('FLW-T41 kindOf: every role to its kind, plan r1 / no round to plan, plan r2+ to reprompt, placeholders by role, the rest null', () => {
  const S = fs();
  const a = (loop, extra = {}) => ({ kind: 'helper', loop, ...extra }); const st = (loop) => ({ kind: 'stage', loop, stage: { state: 'pending' } });
  assert.equal(S.kindOf({ kind: 'ask' }), 'input');
  const roles = { rewrite: 'rewrite', check: 'check', context: 'context', build: 'build', review: 'review', final: 'final', rework: 'rework', test: 'testwrite', run: 'testrun' };
  for (const [role, kind] of Object.entries(roles)) { assert.equal(S.kindOf(a({ role, round: role === 'run' ? 1 : null })), kind, `agent ${role}`); assert.equal(S.kindOf(st({ role, round: null })), kind, `placeholder ${role}`); }
  assert.equal(S.kindOf(a({ role: 'plan', round: 1 })), 'plan'); assert.equal(S.kindOf(a({ role: 'plan', round: null })), 'plan');
  assert.equal(S.kindOf(a({ role: 'plan', round: 2 })), 'reprompt'); assert.equal(S.kindOf(a({ role: 'plan', round: 5 })), 'reprompt');
  assert.equal(S.kindOf(st({ role: 'plan', round: null })), 'plan'); assert.equal(S.kindOf(st({ role: 'plan', round: 3 })), 'reprompt');
  for (const n of [{ kind: 'ticket' }, { kind: 'lead' }, { kind: 'helper' }, { kind: 'fold', loop: { role: 'plan', round: 1 } }, { kind: 'next' }, st({ role: 'done', round: null })]) assert.equal(S.kindOf(n), null, `null for ${JSON.stringify(n)}`);
  assert.equal(S.kindOf({ kind: 'helper', loop: { role: 'done', round: null } }), null);
});

test('FLW-T41 outline geometry at 256 x 76 and 120 x 40: touches the left and right middle, stays in the box, bevel at most h/2, width and height attributes', () => {
  const S = fs();
  for (const [w, h] of [[256, 76], [120, 40]]) for (const k of KINDS) {
    if (k === 'rewrite') continue; // the disk is its own size, below
    const o = S.outline(k, w, h); assert.ok(TAGS.has(o.tag), `${k} tag ${o.tag}`);
    assert.equal(Number(o.attrs.width), w, `${k} attrs.width`); assert.equal(Number(o.attrs.height), h, `${k} attrs.height`);
    const sh = polyline(o);
    for (const p of [[0, h / 2], [w, h / 2]]) assert.ok(near(sh, p) <= 1, `${k} ${w}x${h} passes through ${p} (off by ${near(sh, p).toFixed(2)})`);
    if (sh.circle) { const { cx, cy, r } = sh.circle; assert.ok(cx - r >= -0.5 && cx + r <= w + 0.5 && cy - r >= -0.5 && cy + r <= h + 0.5, `${k} circle inside`); continue; }
    for (const [x, y] of sh.pts) assert.ok(x >= -0.5 && x <= w + 0.5 && y >= -0.5 && y <= h + 0.5, `${k} ${w}x${h} point ${x},${y} inside the box`);
    for (const [edge, onEdge] of [['top', (y) => y <= 1], ['bottom', (y) => y >= h - 1]]) {
      const xs = sh.pts.filter(([, y]) => onEdge(y)).map(([x]) => x); assert.ok(xs.length, `${k} has a ${edge} edge`);
      assert.ok(Math.min(...xs) <= h / 2 + 0.5 && Math.max(...xs) >= w - h / 2 - 0.5, `${k} ${edge} edge runs ${Math.min(...xs)}..${Math.max(...xs)}: bevel deeper than h/2`); // Δ 2026-12-15 (T-0133 re-pin, owner 12-14: "the review node, the code node, the planning node need to be different shape altogether"; gate approved: owner 2026-12-15 "approved FLW-T41 new shapes"): was bevel cap 12 (<= 12.5, >= w - 12.5)
    }
  }
});

test('FLW-T41 pathOf: a closed path per kind inside the box, polygon vertices in order, disk is two A 7 7 arcs, null kind a rounded rect, 12 distinct at 22 x 14', () => {
  const S = fs(); assert.equal(typeof S.pathOf, 'function', 'pathOf is exported');
  const nums = (d) => { const n = [...String(d).matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0])); return n; };
  for (const [w, h] of [[256, 76], [30, 18]]) for (const k of KINDS) {
    const d = S.pathOf(k, w, h); assert.equal(typeof d, 'string', `${k} d`); assert.match(d, /^M/, `${k} starts with M`); assert.match(d.trim(), /Z$/, `${k} ends with Z`); assert.doesNotMatch(d, /NaN/);
    const o = S.outline(k, w, h);
    if (o.tag === 'polygon') {
      const want = String(o.attrs.points).trim().split(/[\s,]+/).map(Number); const got = nums(d);
      assert.deepEqual(got, want, `${k} ${w}x${h} vertices equal outline points in order`);
    }
    if (o.tag !== 'circle') { const n = nums(d.replace(/A\s*[-\d.]+\s+[-\d.]+\s+[-\d.]+\s+[-\d.]+\s+[-\d.]+/g, 'A')); for (let i = 0; i + 1 < n.length; i += 2) assert.ok(n[i] >= -0.01 && n[i] <= w + 0.01 && n[i + 1] >= -0.01 && n[i + 1] <= h + 0.01, `${k} ${w}x${h} pair ${n[i]},${n[i + 1]} inside`); }
    else { const [x0, y0] = nums(d); assert.ok(x0 >= -0.01 && y0 >= -0.01 && x0 <= w + 0.01 && y0 <= h + 0.01, `${k} start inside`); }
  }
  const disk = S.pathOf('rewrite', 30, 18); assert.equal((disk.match(/A 9 9/g) || []).length, 2, `disk ${disk}`);
  const nul = S.pathOf(null, 256, 76); assert.match(nul, /^M10 0|^M 10 0/, `null kind ${nul}`); assert.match(nul, /[QA]/);
  assert.equal(new Set(KINDS.map((k) => S.pathOf(k, 30, 18))).size, 12, '12 distinct strings at 30 x 18');
});

test('FLW-T41 the disk: a circle centred in the box, r = min(w, h) / 2, width and height kept; a null kind is today\'s rounded rect; legendItems follow KINDS', () => {
  const S = fs();
  const d = S.outline('rewrite', 56, 56); assert.equal(d.tag, 'circle'); assert.equal(Number(d.attrs.r), 28); assert.equal(Number(d.attrs.cx), 28); assert.equal(Number(d.attrs.cy), 28);
  assert.equal(Number(d.attrs.width), 56); assert.equal(Number(d.attrs.height), 56);
  const d2 = S.outline('rewrite', 40, 24); assert.equal(Number(d2.attrs.r), 12); assert.equal(Number(d2.attrs.cx), 20); assert.equal(Number(d2.attrs.cy), 12);
  assert.deepEqual(S.outline(null, 256, 76), { tag: 'rect', attrs: { width: 256, height: 76, rx: 10 } });
  const items = S.legendItems(); assert.deepEqual(items.map((i) => i.kind), KINDS); assert.deepEqual(items.map((i) => i.label), LABELS);
  assert.deepEqual(items.map((i) => i.icon), KINDS.map((k) => S.outline(k, 30, 18)));
  assert.equal(items.find((i) => i.kind === 'rewrite').icon.tag, 'circle'); assert.equal(Number(items.find((i) => i.kind === 'rewrite').icon.attrs.r), 9);
});

test('FLW-T41 public/flowshapes.js is data and geometry only: no import, no document', () => {
  fs(); const src = read('public/flowshapes.js');
  assert.doesNotMatch(src, /^\s*import\b/m, 'no import'); assert.doesNotMatch(src, /\bimport\s*\(/, 'no dynamic import'); assert.doesNotMatch(src, /\bdocument\b/, 'no document');
});

// ---- FLW-T42 ----
const T = 'T-9302';
const MODEL = { orange: 'claude-fable-5-2', green: 'claude-opus-5-5', blue: 'claude-sonnet-5-5', purple: 'claude-haiku-4-5' };
const agent = (id, role, round, colour, extra = {}) => ({ id, kind: 'helper', ticket: T, agentId: id, loop: { role, round }, colour, model: MODEL[colour], state: 'ended', blocked: false,
  label: `${role} ${T}${round != null ? ' r' + round : ''}: ${role} work`, doing: 'ended', ...extra });
const E = (from, to, loop) => ({ from, to, ...(loop ? { loop } : {}) });
const tk = { id: 'ticket', kind: 'ticket', ticket: T, label: `${T} a ticket`, flow: 'medium' };
function allKinds(patch = {}) {
  const n = [{ id: 'ask', kind: 'ask', ticket: T, label: 'an ask' }, tk, agent('rw', 'rewrite', null, 'green'), agent('p1', 'plan', 1, 'orange'), agent('c1', 'check', 1, 'green'), agent('p2', 'plan', 2, 'green'),
    agent('x2', 'context', 2, 'blue'), agent('b', 'build', null, 'blue', { loop: { role: 'build', round: null, module: 'W1' } }), agent('t', 'test', null, 'blue', { loop: { role: 'test', round: null, module: 'W1' } }),
    agent('r', 'run', 1, 'purple', { loop: { role: 'run', round: 1, module: 'W1' } }), agent('rv', 'review', null, 'green'), agent('f', 'final', 1, 'green'), agent('w', 'rework', 1, 'blue')];
  const nodes = n.map((x) => ({ ...x, ...(patch[x.id] ?? {}) }));
  const edges = [E('ask', 'ticket'), E('ticket', 'rw'), E('rw', 'p1', 'forward'), E('p1', 'c1', 'forward'), E('c1', 'p2', 'forward'), E('p2', 'x2', 'forward'), E('x2', 'b', 'ready'), E('x2', 't', 'ready'),
    E('b', 't', 'forward'), E('t', 'r', 'forward'), E('r', 'rv', 'forward'), E('rv', 'f', 'forward'), E('f', 'w', 'rework')];
  return { nodes, edges };
}
function draw(g, doc = makeDocument(), svg = doc.createElementNS(F.SVG, 'svg')) {
  const layout = F.layoutFlow(g); F.drawFlow(svg, layout, { document: doc });
  const group = (id) => svg.querySelectorAll('[data-node]').find((x) => x.dataset.node === id);
  return { doc, svg, layout, group, cls: (id) => group(id).getAttribute('class').split(/\s+/), box: (id) => group(id).querySelector('.fbox'), texts: (id) => group(id).querySelectorAll('text').map((x) => x.textContent), node: (id) => layout.nodes.find((x) => x.id === id) };
}
const KIND_OF_NODE = { ask: 'input', rw: 'rewrite', p1: 'plan', c1: 'check', p2: 'reprompt', x2: 'context', b: 'build', t: 'testwrite', r: 'testrun', rv: 'review', f: 'final', w: 'rework' };

test('FLW-T42 every kind draws with sh-<kind>, data-shape and the .fbox tag the catalog names; ticket stays a plain rounded rect', () => {
  const S = fs(); const d = draw(allKinds());
  for (const [id, kind] of Object.entries(KIND_OF_NODE)) {
    assert.ok(d.cls(id).includes(`sh-${kind}`), `${id} class ${d.cls(id)} lacks sh-${kind}`); assert.equal(d.group(id).dataset.shape, kind, `${id} data-shape`);
    assert.equal(d.box(id).tagName.toLowerCase(), S.outline(kind, d.node(id).w, d.node(id).h).tag, `${id} .fbox tag`);
  }
  assert.equal(new Set(Object.keys(KIND_OF_NODE).map((id) => d.group(id).dataset.shape)).size, 12, '12 distinct data-shape values');
  assert.ok(!d.cls('ticket').some((c) => c.startsWith('sh-'))); assert.equal(d.group('ticket').dataset.shape, undefined); assert.equal(d.box('ticket').tagName.toLowerCase(), 'rect');
});

test('FLW-T42 the rewrite disk: a circle smaller than a card, the word REWRITE, a hover title with label, doing and model, still a button', () => {
  const S = fs(); const d = draw(allKinds({ rw: { label: `rewrite ${T}: brief`, doing: 'tightening the ask' } }));
  const n = d.node('rw'); assert.equal(d.box('rw').tagName.toLowerCase(), 'circle');
  assert.equal(n.w, S.SHAPES.rewrite.size); assert.equal(n.h, S.SHAPES.rewrite.size); assert.ok(n.w < 256, `w ${n.w}`);
  assert.ok(d.texts('rw').includes('REWRITE'), `texts ${d.texts('rw')}`);
  const t = d.group('rw').querySelectorAll('title').map((x) => x.textContent).join('\n'); assert.ok(t.includes('tightening the ask') && t.includes(' | '), `title ${t}`);
  assert.equal(d.group('rw').getAttribute('role'), 'button'); assert.equal(d.group('rw').getAttribute('tabindex'), '0');
});

test('FLW-T42 a rewrite placeholder (hop, no agent) is the same disk with REWRITE and its pending class', () => {
  fs(); const g = allKinds(); g.nodes = g.nodes.map((x) => (x.id === 'rw' ? { id: 'rw', kind: 'stage', ticket: T, loop: { role: 'rewrite', round: null }, stage: { state: 'pending' }, label: 'rewrite: pending', colour: null, model: null, blocked: false } : x));
  const d = draw(g); assert.equal(d.box('rw').tagName.toLowerCase(), 'circle'); assert.ok(d.texts('rw').includes('REWRITE')); assert.ok(d.cls('rw').includes('s-pending'), `class ${d.cls('rw')}`); assert.ok(d.cls('rw').includes('sh-rewrite'));
});

test('FLW-T42 model classes land as today on shaped cards; blocked and mismatch classes land on a shaped card; the final card box stays 256 x 76', () => {
  fs(); const d = draw(allKinds({ b: { blocked: true, blockedWhy: 'x' }, c1: { mismatch: { expected: 'fable', got: 'opus' } } }));
  assert.ok(d.cls('p1').includes('m-fable')); assert.ok(d.cls('rw').includes('m-opus')); assert.ok(d.cls('x2').includes('m-other')); assert.ok(d.cls('r').includes('m-haiku'));
  assert.ok(d.cls('b').includes('blocked') && d.cls('b').includes('sh-build'), `class ${d.cls('b')}`); assert.ok(d.texts('b').includes('BLOCKED'));
  assert.ok(d.cls('c1').includes('mismatch') && d.cls('c1').includes('sh-check'), `class ${d.cls('c1')}`);
  assert.equal(d.box('f').getAttribute('width'), '256'); assert.equal(d.box('f').getAttribute('height'), '76');
  assert.equal(d.box('p1').getAttribute('width'), '256');
});

test('FLW-T42 a redraw with no change keeps the <g> and its .fbox; a plan r1 to r2 change rebuilds the box and the shape class', () => {
  fs(); const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  const d = draw(allKinds(), doc, svg); const g1 = d.group('p1'), box1 = d.box('p1');
  const same = draw(allKinds(), doc, svg); assert.equal(same.group('p1'), g1); assert.equal(same.box('p1'), box1, 'unchanged: the same .fbox');
  const g = allKinds({ p1: { loop: { role: 'plan', round: 2 } } }); const d2 = draw(g, doc, svg);
  assert.equal(d2.group('p1'), g1, 'same <g>'); assert.notEqual(d2.box('p1'), box1, 'box rebuilt'); assert.ok(d2.cls('p1').includes('sh-reprompt'), `class ${d2.cls('p1')}`); assert.equal(d2.group('p1').dataset.shape, 'reprompt');
});

test('FLW-T42 the strip: a loop-less agent draws one .fstrip, each of the 12 shaped kinds draws none', () => {
  fs(); const g = allKinds(); const L = { id: 'L', kind: 'lead', ticket: T, agentId: 'L', colour: 'green', model: MODEL.green, state: 'ended', blocked: false, label: 'lead', doing: 'ended' };
  g.nodes.push(L); g.edges.push(E('ticket', 'L'));
  const d = draw(g); assert.ok(d.group('L'), 'lead placed');
  assert.equal(d.group('L').querySelectorAll('.fstrip').length, 1, 'null-kind node keeps its strip');
  for (const id of Object.keys(KIND_OF_NODE)) assert.equal(d.group(id).querySelectorAll('.fstrip').length, 0, `${id} (${KIND_OF_NODE[id]}) has no strip`);
});

test('FLW-T42 flow.js and activity.js hold no shape name as a string literal (the catalog is the only list)', () => {
  const S = fs(); const skip = new Set(['path', 'circle', 'rect', 'polygon', 'text', 'g', 'title', 'line', 'ellipse', ...KINDS]);
  const names = [...new Set(KINDS.map((k) => S.SHAPES[k].shape))]; const tested = names.filter((n) => !skip.has(n) || n === 'disk');
  assert.ok(tested.includes('disk')); assert.ok(tested.length >= 8, `only ${tested.length} shape names testable (${names}); pick names that are not svg tags or kind words`);
  for (const f of ['public/flow.js', 'public/activity.js']) { const src = read(f);
    for (const n of tested) assert.ok(!new RegExp(`['"\`]${n}['"\`]`).test(src), `${f} has the literal '${n}'`); }
  assert.match(read('public/flow.js'), /from '\.\/flowshapes\.js'/, 'flow.js imports the catalog');
});

// ---- FLW-T43 ----
const FIX = JSON.parse(read('test/fixtures/t0121-layout-before.json'));
const plain = (o) => JSON.parse(JSON.stringify(o));

test('FLW-T43 a ticket with no rewrite lays out exactly as base 5380dab did (nodes, edges, columns, bands, size)', () => {
  assert.deepEqual(plain(F.layoutFlow(plain(FIX.graph))), FIX.layout);
});

function withRewrite(extra = {}) {
  const nodes = [{ id: 'ask', kind: 'ask', ticket: T, label: 'an ask' }, tk, agent('rw', 'rewrite', null, 'green', extra), agent('p1', 'plan', 1, 'orange'), agent('c1', 'check', 1, 'green'), agent('p2', 'plan', 2, 'green')];
  return { nodes, edges: [E('ask', 'ticket'), E('ticket', 'rw'), E('rw', 'p1', 'forward'), E('p1', 'c1', 'forward'), E('c1', 'p2', 'forward')] };
}
const ends = (d) => { const n = [...String(d).matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0])); return { x1: n[0], y1: n[1], x2: n.at(-2), y2: n.at(-1) }; };

test('FLW-T43 a rewrite disk sits in its own column between the ticket and plan r1, centred on plan r1\'s row, 60 px before plan', () => {
  const S = fs(); const L = F.layoutFlow(withRewrite()); const at = (id) => L.nodes.find((n) => n.id === id);
  const rw = at('rw'), p1 = at('p1'), t = at('ticket'), p2 = at('p2');
  assert.equal(rw.w, S.SHAPES.rewrite.size); assert.equal(rw.h, S.SHAPES.rewrite.size);
  assert.equal(rw.x, t.x + t.w + 60, 'disk 60 px after the ticket card'); assert.equal(p1.x, rw.x + rw.w + 60, 'plan 60 px after the disk');
  assert.ok(Math.abs(rw.y + rw.h / 2 - (p1.y + p1.h / 2)) <= 0.5, `centres ${rw.y + rw.h / 2} vs ${p1.y + p1.h / 2}`);
  assert.ok(p2.y > p1.y, 'plan r2 is on a later row'); assert.equal(p2.x, p1.x);
  for (const n of L.nodes) assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y), `${n.id} placed`);
  assert.ok(L.columns.some((c) => c.label === 'REWRITE'), `columns ${L.columns.map((c) => c.label)}`);
  assert.equal(L.columns.find((c) => c.label === 'REWRITE').x, rw.x);
});

test('FLW-T43 the edges meet the disk\'s left and right middle (within the 7 px arrow gap)', () => {
  fs(); const L = F.layoutFlow(withRewrite()); const rw = L.nodes.find((n) => n.id === 'rw'); const cy = rw.y + rw.h / 2;
  const into = ends(L.edges.find((e) => e.from === 'ticket' && e.to === 'rw').d), out = ends(L.edges.find((e) => e.from === 'rw' && e.to === 'p1').d);
  assert.ok(Math.abs(into.x2 - rw.x) <= 7 && Math.abs(into.y2 - cy) <= 1, `in ${JSON.stringify(into)} disk ${rw.x},${cy}`);
  assert.ok(Math.abs(out.x1 - (rw.x + rw.w)) <= 7 && Math.abs(out.y1 - cy) <= 1, `out ${JSON.stringify(out)} disk ${rw.x + rw.w},${cy}`);
});

test('FLW-T43 loopHeads carries key 2.1 for medium, advanced and both', () => {
  const g = (flows) => ({ nodes: flows.map((f, i) => ({ id: `t${i}`, kind: 'ticket', flow: f })), edges: [] });
  assert.equal(CF.loopHeads(g(['medium']))[2.1], 'REWRITE'); assert.equal(CF.loopHeads(g(['advanced']))[2.1], 'REWRITE'); assert.equal(CF.loopHeads(g(['medium', 'advanced']))[2.1], 'REWRITE');
});

test('FLW-T43 column heads do not overlap: REWRITE clears the next head in every flow, and every adjacent pair for advanced and both (9.2 px per char)', () => {
  fs();
  for (const flow of ['advanced', 'medium', 'both']) {
    const g = withRewrite(); const gt = g.nodes.find((n) => n.kind === 'ticket');
    if (flow === 'both') g.nodes.push({ id: 'ticket2', kind: 'ticket', ticket: 'T-9303', label: 'T-9303 b', flow: 'advanced' });
    gt.flow = flow === 'both' ? 'medium' : flow;
    const cols = [...F.layoutFlow(g).columns].sort((a, b) => a.x - b.x);
    const i = cols.findIndex((c) => c.label === 'REWRITE'); assert.ok(i >= 0 && i + 1 < cols.length, `${flow} columns ${cols.map((c) => c.label)}`);
    const fits = (a, b) => a.label.length * 9.2 + 2 <= b.x - a.x;
    assert.ok(fits(cols[i], cols[i + 1]), `${flow}: "${cols[i].label}" (${(cols[i].label.length * 9.2 + 2).toFixed(1)} px) runs into "${cols[i + 1].label}" ${cols[i + 1].x - cols[i].x} px away`);
    if (flow !== 'medium') for (let k = 0; k + 1 < cols.length; k++) assert.ok(fits(cols[k], cols[k + 1]), `${flow}: "${cols[k].label}" runs into "${cols[k + 1].label}" (${cols[k + 1].x - cols[k].x} px)`);
  }
});

// ---- FLW-T44 ----
globalThis.document = makeDocument(); const doc44 = globalThis.document;
const { wireCards } = await import('../public/cards.js');
const settle = () => new Promise((r) => setTimeout(r, 20));
async function mount() {
  const FLOW = { nodes: [{ id: 'ask:T', kind: 'ask', label: 'x', ticket: 'T-1' }, { id: 'ticket:T', kind: 'ticket', label: 'T-1 x', ticket: 'T-1' }], edges: [E('ask:T', 'ticket:T')], summary: { active: 0, chains: 1, blocked: 0, tokens: 0, models: [], needYou: 0 } };
  const root = doc44.createElement('div'); doc44.body.append(root);
  const filters = doc44.createElement('section'); filters.className = 'filters'; const main = doc44.createElement('main'); doc44.body.append(filters, main);
  const api = async (path) => { if (path === '/api/flow' || path.startsWith('/api/flow?')) return FLOW; if (path.startsWith('/api/flow/agents')) return []; if (path.startsWith('/api/flow/tasks')) return [];
    if (path === '/api/flow/usage') return { byModel: {}, bySource: {}, total: 0 }; throw new Error('no ' + path); };
  const board = { config: () => ({ dual: { focused: 0.8 } }), tickets: () => [], cols: [['inbox', 'Inbox']], viewer: () => 'owner1', busy: () => false, parts: [filters, main], render: () => {} };
  const cards = wireCards({ document: doc44, root, board, api, storage: null, now: () => Date.parse('2026-12-13T12:00:00Z'), schedule: () => () => {} });
  return { root, cards, done: () => { cards.destroy(); root.remove(); } };
}

test('FLW-T44 the Colours section lists the 12 step shapes in catalog order with their labels; each icon is an aria-hidden span cut to its catalog shape, no svg', async () => {
  const S = fs(); const p = await mount();
  try {
    await p.cards.dual.focus('activity'); await settle();
    const key = p.root.querySelectorAll('.fshapekey')[0]; assert.ok(key, '.fshapekey exists');
    assert.equal(key.getAttribute('aria-label'), 'Step shapes'); assert.equal(key.getAttribute('title'), 'Step shapes');
    assert.equal(key.tagName.toLowerCase(), 'details'); assert.ok(!key.hasAttribute('open'), 'closed by default'); assert.equal(key.children[0].tagName.toLowerCase(), 'summary'); assert.equal(key.children[0].textContent, 'Shapes');
    const items = [...key.children].slice(1); assert.deepEqual(items.map((x) => x.textContent), LABELS);
    assert.deepEqual(items.map((x) => x.querySelectorAll('[data-kind]')[0]?.dataset.kind), KINDS);
    const legend = S.legendItems();
    items.forEach((x, i) => { const ic = x.querySelectorAll('[data-kind]')[0]; assert.equal(ic.tagName.toLowerCase(), 'span', `${KINDS[i]} icon tag`); assert.ok(ic.className.split(/\s+/).includes('fshapeicon'), `${KINDS[i]} class`);
      assert.equal(ic.getAttribute('aria-hidden'), 'true'); assert.equal(ic.style.getPropertyValue('--shape'), `path("${legend[i].d}")`, `${KINDS[i]} --shape`); });
    assert.equal(key.querySelectorAll('svg').length, 0, 'no svg in the key');
    assert.deepEqual(items.map((x) => x.textContent), legend.map((l) => l.label), 'the labels come from legendItems, the only source');
    const rw = items[1].querySelectorAll('[data-kind]')[0]; assert.equal(rw.style.getPropertyValue('--shape'), `path("${S.pathOf('rewrite', 30, 18)}")`); assert.ok(legend[1].d.includes('A 9 9'), `rewrite d ${legend[1].d}`);
  } finally { p.done(); }
});

test('FLW-T44 the model legend is untouched: four models first, ends with Blocked; the shapes key sits in the same Colours section', async () => {
  fs(); const p = await mount();
  try {
    await p.cards.dual.focus('activity'); await settle();
    const leg = p.root.querySelectorAll('.flegend')[0]; const words = [...leg.children].map((x) => x.textContent);
    assert.deepEqual(words.slice(0, 4), ['Fable', 'Opus', 'Sonnet', 'Haiku']); assert.equal(words.at(-1), 'Blocked'); assert.ok(words.includes('Wrong model for flow'));
    assert.ok(!leg.querySelectorAll('.fshapekey').length, 'shapes key is not inside .flegend');
    const key = p.root.querySelectorAll('.fshapekey')[0]; assert.ok(key); assert.equal(key.parentNode, leg.parentNode, 'same section as the model legend');
    assert.equal(p.root.querySelectorAll('svg').length, 1, 'the graph is the only svg in the card (mirrors cards.test.mjs:74)');
  } finally { p.done(); }
});

// ---- FLW-T44 / FLW-T42 rework r1 ----
test('FLW-T44 (rework M1) the shapes key is a details "Shapes", closed by default, inside the Colours section: zero added height', async () => {
  fs(); const p = await mount();
  try {
    await p.cards.dual.focus('activity'); await settle();
    const key = p.root.querySelectorAll('.fshapekey')[0]; assert.ok(key);
    assert.equal(key.tagName.toLowerCase(), 'details'); assert.equal(key.hasAttribute('open'), false);
    assert.equal(key.children[0].tagName.toLowerCase(), 'summary'); assert.equal(key.children[0].textContent, 'Shapes');
    assert.equal(key.children.length, 13, 'summary + 12 items');
  } finally { p.done(); }
});

test('FLW-T44 (rework W3) legend icons are drawn at 30 x 18 in CSS and in the catalog', () => {
  const S = fs(); const css = read('public/flowshapes.css');
  assert.match(css, /\.fshapeicon\{[^}]*width:30px[^}]*height:18px/);
  assert.equal(S.legendItems()[0].d, S.pathOf('input', 30, 18)); assert.equal(S.legendItems()[0].icon.attrs.width, 30);
});

test('FLW-T42 (rework W3) the REWRITE word is small enough to stay off the 56 px disk edge', () => {
  const css = read('public/flowshapes.css'); const m = /\.fdisk\{[^}]*font-size:calc\((\d+(?:\.\d+)?)px/.exec(css); assert.ok(m, 'fdisk font-size');
  assert.ok(Number(m[1]) <= 6.5, `base font ${m[1]}px`);
});

test('FLW-T42 (rework W3) a blocked rewrite disk shows the warning sign, a plain one does not', () => {
  fs(); const d = draw(allKinds({ rw: { blocked: true } })); const g = d.group('rw');
  assert.ok(g.querySelectorAll('.fwarn').length === 1, 'warning sign'); assert.ok(g.querySelectorAll('.fwarnmark').length === 1);
  assert.ok(d.cls('rw').includes('blocked'));
  const ok = draw(allKinds()); assert.equal(ok.group('rw').querySelectorAll('.fwarn').length, 0);
});

// ---- FLW-T44 / FLW-T45 rework r2 (final-r2 F1 F2 F3) ----
test('FLW-T44 (rework r2 F1) the open Shapes key registers with DeskOverlay: close() shuts it, closing forgets it', async () => {
  fs(); const calls = [];
  const prev = globalThis.DeskOverlay; globalThis.DeskOverlay = { open: (el, o) => calls.push(['open', el, o]), forget: (el) => calls.push(['forget', el]), isOpen: () => false, close: async () => true };
  const p = await mount();
  try {
    await p.cards.dual.focus('activity'); await settle();
    const key = p.root.querySelectorAll('.fshapekey')[0]; assert.ok(key);
    key.open = true; await doc44.fire(key, 'toggle');
    const op = calls.find((c) => c[0] === 'open'); assert.ok(op, 'overlay.open called on open'); assert.equal(op[1], key);
    op[2].close(); assert.equal(key.open, false, 'close() sets open false');
    calls.length = 0; key.open = false; await doc44.fire(key, 'toggle');
    assert.ok(calls.some((c) => c[0] === 'forget' && c[1] === key), 'overlay.forget called on close');
  } finally { p.done(); globalThis.DeskOverlay = prev; }
});

test('FLW-T44 (rework r2 F2 F3) the closed summary hangs under the COLOURS label (left, not right) and keeps a disclosure marker', () => {
  const css = read('public/flowshapes.css');
  const rule = /\.fshapekey\{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.ok(/left:0/.test(rule) && /right:auto/.test(rule), `anchored left: ${rule}`);
  // Δ 2026-12-13 (T-0122 rework r1 F2): re-pinned. The old pin (top:calc(50% + 8px), a T-0121 rework r2 technical pin, not an owner ask) hung the closed key on the line seam of the shorter one-line colours section and overlapped line 2; the closed key now sits inline after More (position static), the open one drops below (top:100%).
  assert.ok(/\.fshapekey:not\(\[open\]\)\{[^}]*position:static/.test(css), 'closed key inline after More');
  assert.ok(/\.fshapekey\[open\]\{[^}]*top:100%/.test(css), 'open key drops below its section');
  assert.ok(!/inline-block/.test(css.split('\n').find((l) => l.startsWith('.fshapekey > summary')) ?? ''), 'summary keeps list-item marker');
  assert.ok(/summary::before\{content:"\\25B8/.test(css) && /\[open\] > summary::before\{content:"\\25BE/.test(css), 'marker pseudo elements');
});
