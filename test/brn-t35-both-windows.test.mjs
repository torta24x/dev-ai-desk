// BRN-T35 [sev:high] Dev Desk T-0208: whatever width the windows beside it leave, the whole circle and every name of the dial are in view at the fit (public/branch-dial.js, branch-zoom.js, branches.js).
// Owner words (2026-12-22 12:40, verbatim): "brnach name need full , with git graph style also"
// BRN-T35 s1 graph widths 1888, 1096, 860, 768 and 550 with 39 and 49 branches, names as long as the real ones: nothing outside, not smaller than 0.7, text of 9 px or more on the screen.
//   Under 600 px of width the graph shows the strong part of a name; the title, the label for a screen reader and the card keep all of it.
// BRN-T35 s2 no name over another, over the circle or under the zoom buttons; no joining line through the circle. s3 names in the order of the branches.
// BRN-T35 s5 (T-0223) both windows open at 1366 x 768 leave 531 px: one branch that waits for the deploy, at any place round the circle, does not push the drawing out of view.
// BRN-T35 s4 the page: another width fits the view again; a view the reader zoomed or moved stays; what a window covers is no room.
// Changed 12-24 (T-0235), owner: "the representation seems the other way around ... we start off with the feature branch on top, and as we move towards center, we're progressing towards deploying to AWS": s2 the ids of the five rings; dev is a ring of its own no more.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dialLayout } from '../public/branch-dial.js';
import { makeDocument } from './fake-dom.mjs';
import { dialOf, SHAPES, viewOf } from './brn-shapes.mjs';

const pad = (s, n) => `${s}${'-made-up-words-to-fill-it'.repeat(2)}`.slice(0, n).replace(/-$/, 'x');
// [project, kind, what stands beside the name, lengths]: read from the desk on 2026-12-22, the names are made up.
const REAL = [['library', 'feature', 'liveNotMerged', [37, 35, 32, 36, 37, 34, 29, 29, 29, 38, 34, 35, 33, 41, 38, 35]], ['library', 'fix', 'liveNotMerged', [30, 36, 35]], ['library', 'other', 'liveNotMerged', [24, 14]], ['library', 'feature', 'green', [35, 34, 33, 31, 31, 30, 26]],
  ['lamp', 'docs', 'red', [31, 18, 21, 24, 30]], ['lamp', 'ci', 'red', [30, 39, 34, 31, 27]], ['lamp', 'feature', 'red', [35, 14, 14, 14, 14, 12, 18, 19, 12]], ['plain', 'other', 'green', [12, 9]]];
export function real() {
  const s = SHAPES(); let n = 0; return REAL.flatMap(([repo, kind, shape, sizes]) => sizes.map((size) => { const r = { ...structuredClone(s[shape]), repo, kind }; n++; r.id = (0x7000 + n).toString(16).padStart(16, '0'); r.branch = pad(size > 22 ? `feature/2026-12-22-t${1000 + n}` : `work/t-${1000 + n}`, size); return r; }));
}
const boxes = (lay) => lay.spokes.map((s) => ({ s, l: s.side > 0 ? s.name.x : s.name.x - s.name.width, r: s.side > 0 ? s.name.x + s.name.width : s.name.x, t: s.name.y - s.name.height / 2, b: s.name.y + s.name.height / 2 }));

const SIZES = [[1888, 965], [1096, 965], [860, 965], [768, 965], [550, 965], [550, 654]]; const some = (n) => { const all = real(); return n === 49 ? all : all.filter((_, i) => i % 5 !== 4).slice(0, n); };
const strong = (b) => b.replace(/^(?:[\w.-]+\/)?(?:\d{4}-\d{2}-\d{2}-)?/, '');
for (const [w, h] of SIZES) for (const n of [39, 49]) test(`BRN-T35 s1 s2 s3 ${n} branches in ${w} x ${h}: every name whole and in view, none over another`, async () => {
  const rows = some(n); assert.equal(rows.length, n); const opts = { width: w, height: h }; const lay = dialLayout(rows, opts); const k = lay.fit; assert.equal(lay.grown, false); assert.ok(k >= 0.7 && k <= 1, `at ${k}`);
  assert.ok(lay.width * k <= w && lay.height * k <= h + 1, `${lay.width} x ${lay.height} at ${k}`); const all = boxes(lay);
  for (const [i, a] of all.entries()) {
    const branch = rows.find((r) => r.id === a.s.id).branch; assert.equal(a.s.name.lines.flat().join(''), w < 600 ? strong(branch) : branch);
    assert.ok(a.l >= 0 && a.r <= lay.width && a.t >= 0 && a.b <= lay.height, `${branch}: ${[a.l, a.t, a.r, a.b]} of ${lay.width} x ${lay.height}`); if (w < 900) assert.ok(a.r * k <= w - 155 || a.b * k <= h - 44, `${branch} under the zoom buttons`);
    for (const b of all.slice(i + 1)) assert.ok(a.r <= b.l + 0.2 || b.r <= a.l + 0.2 || a.b <= b.t + 0.2 || b.b <= a.t + 0.2, `${a.s.id} over ${b.s.id}`);
    const x = Math.max(a.l, Math.min(lay.cx, a.r)); const y = Math.max(a.t, Math.min(lay.cy, a.b)); assert.ok(Math.hypot(x - lay.cx, y - lay.cy) >= lay.outer, `${branch} lies over the circle`);
    const [[x0, y0], [x1, y1]] = a.s.line; for (let j = 0; j <= 20; j++) { const d = Math.hypot(x0 + (x1 - x0) * j / 20 - lay.cx, y0 + (y1 - y0) * j / 20 - lay.cy); assert.ok(d >= lay.outer - 0.5, `${branch}: its line runs ${(lay.outer - d).toFixed(1)} px into the circle`); }
  }
  for (const side of [1, -1]) { const ys = lay.spokes.filter((s) => s.side === side).map((s) => s.name.y * side); assert.deepEqual(ys, [...ys].sort((a, b) => a - b)); }
  const box = await dialOf(rows, opts); assert.equal(Number(box.dataset.fit), k); assert.equal(box.dataset.small, lay.small ? '1' : undefined); for (const r of rows) { const b = box.querySelectorAll('[data-row]').find((q) => q.dataset.row === r.id); assert.equal(b.title, r.branch); assert.ok(b.getAttribute('aria-label').startsWith(r.branch)); }
});
// Seen in the browser on 12-23: its words were 24 letters, two more than any other, and the circle stood half behind the window on the right.
test('BRN-T35 s5 30 branches between both windows at 1366: one that is merged and not deployed fits at every place', () => {
  const { green, mergedNotLive } = SHAPES(); const out = [];
  for (let at = 0; at < 30; at++) {
    const rows = Array.from({ length: 30 }, (_, i) => ({ ...structuredClone(i === at ? mergedNotLive : green), id: `row-${i}`, repo: 'library', kind: 'feature', branch: i === at ? 'feature/squash-merged' : `work/slice-${String(i).padStart(2, '0')}-of-a-longer-piece-of-work`, movedAt: 1e12 - i, doneAt: i === at ? 1e12 - i : null }));
    if (dialLayout(rows, { width: 531, height: 665 }).grown) out.push(at);
  }
  assert.deepEqual(out, [], 'places where the drawing does not fit');
});
test('BRN-T35 s1 a small drawing has no text under 12 px, so none is under 9 px at the smallest fit of 0.75', () => {
  const css = readFileSync(new URL('../public/branch-dial.css', import.meta.url), 'utf8'); const small = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].includes('[data-small]')); for (const c of ['.brpre', '.brbandname', '.brringname', '.brask']) assert.ok(small.some((m) => m[1].includes(c) && /font-size:12px/.test(m[2])), c);
});
// T-0235 (12-24), owner: "the representation seems the other way around. So the representation should have been that we start off with the feature branch on top, and as we move towards center, we're progressing towards deploying to AWS. So the center part would be, let's say, deployed. Before that would be dev"
test('BRN-T35 s2 the words of the rings do not run into each other in a small circle; since clarity round 1 all five always stand, as a number where the name has no room', async () => {
  for (const [w, h] of [...SIZES, [500, 654]]) { const box = await dialOf(some(49), { width: w, height: h }); const words = box.querySelectorAll('.brringname'); const at = words.map((t) => ({ y: Number(t.getAttribute('y')), x: Number(t.getAttribute('x')), half: t.textContent.length * 3 })); for (const [i, a] of at.entries()) for (const b of at.slice(i + 1)) assert.ok(Math.abs(a.y - b.y) >= 12 || Math.abs(a.x - b.x) >= a.half + b.half, `${w}: ${JSON.stringify([a, b])}`); assert.deepEqual(words.map((t) => t.dataset.ring).toSorted(), ['branch', 'ci', 'live', 'merged', 'proof'], `${w}: each ring once, and no other word`); }
});

// ---- the page, with an area whose size can change ----
async function pageIn(width) {
  const { mountBranches } = await import('../public/branches.js'); const document = makeDocument(); globalThis.document = document; const make = document.createElement; const heard = {}; const seen = []; const size = { width, covered: 0 };
  document.createElement = (t) => { const n = Object.assign(make(t), { setPointerCapture() {}, releasePointerCapture() {} }); const old = n.getBoundingClientRect; n.getBoundingClientRect = () => { const r = (l, w, h = 965) => ({ left: l, right: l + w, top: 0, bottom: h, width: w, height: h }); if (n.classList?.contains('brscroll')) return r(0, size.width); if (n.classList?.contains('brside')) return r(size.width - size.covered, 300); return old?.call(n) ?? r(0, 0, 0); }; return n; };
  const root = document.createElement('main'); const tab = document.createElement('button'); document.body.append(tab, root); const win = { setTimeout: (f, ms) => (ms >= 5000 ? {} : setTimeout(f, ms)), clearTimeout: (x) => clearTimeout(x), addEventListener: (k, f) => { (heard[k] ??= []).push(f); }, removeEventListener() {}, ResizeObserver: class { constructor(f) { this.f = f; } observe(n) { seen.push([n, this.f]); } unobserve() {} disconnect() {} } }; const rows = some(39);
  const p = mountBranches({ document, root, tab, count: document.createElement('span'), win, watching: () => true, side: () => size.covered > 0, storage: { getItem: () => null, setItem() {} }, openTicket() {}, api: async () => structuredClone(viewOf(rows)), shot: async () => new Response('{}', { status: 404 }) }); await p.show(); await new Promise((r) => setTimeout(r, 5));
  const at = () => { const b = root.querySelector('.brdial'); const [, x, y, k] = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(b.style.getPropertyValue('transform')).map(Number); return { x, y, k, fit: Number(b.dataset.fit), w: parseFloat(b.style.getPropertyValue('width')) }; };
  return { root, size, rows, at, resize: () => heard.resize.forEach((f) => f()), grew: (cls) => { const on = seen.filter(([n]) => n.classList.contains(cls)); on.forEach(([, f]) => f([])); return on.length; } };
}
test('BRN-T35 s4 each other width fits the view again, from the first view and after Fit', async () => {
  const g = await pageIn(1888); const fits = (w) => { const q = g.at(); assert.ok(Math.abs(q.k - q.fit) < 0.01, `${w}: ${q.k}, fit ${q.fit}`); assert.ok(q.x >= -1 && q.x + q.w * q.k <= w + 1, `${w}: ${JSON.stringify(q)}`); };
  for (const w of [768, 1096, 550, 860]) { g.size.width = w; g.resize(); fits(w); } g.root.querySelectorAll('[data-zoom]').find((b) => b.dataset.zoom === 'fit').click(); g.size.width = 768; g.resize(); fits(768);
});
test('BRN-T35 s4 zoomed by hand it stays as it is', async () => { const g = await pageIn(860); g.root.querySelectorAll('[data-zoom]').find((b) => b.dataset.zoom === 'in').click(); const { k } = g.at(); g.size.width = 768; g.resize(); assert.equal(g.at().k, k); });
test('BRN-T35 s4 a window that lies over the graph takes its room away', async () => {
  const g = await pageIn(1040); g.size.covered = 280; const b = g.root.querySelectorAll('[data-row]')[3]; await b.click(); await new Promise((r) => setTimeout(r, 20)); g.resize(); const q = g.at(); assert.ok(Math.abs(q.k - q.fit) < 0.01); assert.ok(q.x + q.w * q.k <= 761, JSON.stringify(q));
});

test('BRN-T35 s4 a window beside it that opens or changes its own width fits the view again, with no resize of the browser window', async () => {
  const g = await pageIn(953); g.size.covered = 36; const b = g.root.querySelectorAll('[data-row]')[3]; await b.click(); await new Promise((r) => setTimeout(r, 20)); // the chat starts as a strip of 36 px
  g.size.covered = 420; assert.ok(g.grew('brside') > 0, 'nobody watches the width of the window beside it'); const q = g.at(); assert.ok(q.x + q.w * q.k <= 534, JSON.stringify(q));
  const before = g.root.querySelector('.brdial'); g.grew('brside'); assert.ok(g.root.querySelector('.brdial') === before, 'the same width draws nothing again');
});
