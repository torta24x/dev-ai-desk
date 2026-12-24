// Shared by BRN-T58 and BRN-T59 (T-0208 3D): reads the drawing of the rail yard as it is painted, not from the code that made it. No test in here.
// yardOf(rows, opts) draws; paintOf(box) = every shape in the order of painting, <use> and transforms worked out; readYard(box) = what a person sees of each branch.
import { drawYard } from '../public/branch-yard.js';
import { yardLayout } from '../public/branch-yard-plan.js';
import { makeDocument } from './fake-dom.mjs';

const num = parseFloat; const clean = (n) => (n?.textContent ?? '').replace(/[\s​]+/g, ' ').trim(); const kidsOf = (n) => [...(n.children ?? [])]; const classOf = (n) => n.getAttribute?.('class') ?? '';
export function yardOf(rows, { now, width = 1886, height = 900, groupBy = 'action', folded = new Set(), finished = 3, ...rest } = {}) {
  const document = makeDocument(); const view = document.createElement('div'); document.body.append(view);
  const box = drawYard({ now, repos: [] }, rows, { document, win: {}, width, height, hue: () => 2, groupBy, folded, finished, ...rest }); view.append(box);
  box.lay = yardLayout(rows, { width, height, now, groupBy, folded, finished }); return box;
}

// The straight-line shapes of the kit: M, L, H, V, Z; the arcs of the lenses are measured by their ends and the middle between them. Gives a list of point lists.
export function pointsIn(d) {
  const out = []; let own = null; let x = 0; let y = 0; for (const [, c, rest] of d.matchAll(/([MLHVAZ])([^MLHVAZ]*)/g)) {
    const v = (rest.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number); if (c === 'Z') continue;
    if (c === 'M') out.push(own = []); const step = { M: 2, L: 2, H: 1, V: 1, A: 7 }[c];
    for (let i = 0; i + step <= v.length; i += step) { if (c === 'H') x = v[i]; else if (c === 'V') y = v[i]; else if (c === 'A') { const [r, , , , , a, b] = v.slice(i, i + 7); own.push([(x + a) / 2, (y + b) / 2 + (a < x ? r : -r)]); x = a; y = b; } else { x = v[i]; y = v[i + 1]; } own.push([x, y]); }
  }
  return out;
}
const moveOf = (n) => { const m = /translate\(\s*(-?[\d.]+)(?:[ ,]+(-?[\d.]+))?/.exec(n.getAttribute?.('transform') ?? ''); return m ? [num(m[1]), num(m[2] ?? 0)] : [0, 0]; };
const LINE = /\biso-line\b|\bbyglyph\b/; const SHADE = /\bbyshade\b|\bbyhit\b/; // a line covers nothing; a shadow and the band for the mouse can be seen through
const PARTS = ['bystep', 'byboards', 'bycar', 'bysignal', 'byhit'];
// The boards of a platform belong to no branch: their id is "boards 0", "boards 1" ..., one set for each open platform; inRow says when they stand inside a branch after all.
// [{ cls, polys, box: [x0, y0, x1, y1], fills, text, id (branch), part, ref (of the <use>), solid (one number for each solid), lamp, n }], the first is painted first
export function paintOf(box) {
  const svg = [...box.querySelectorAll('svg')].find((n) => /\bbysvg\b/.test(classOf(n))); const defs = new Map([...svg.querySelectorAll('g')].filter((n) => n.hasAttribute('id')).map((n) => [n.getAttribute('id'), n])); const out = []; let solids = 0; let sets = 0;
  const walk = (n, x, y, ctx) => {
    const tag = n.tagName; if (tag === 'defs' || tag === '#TEXT') return; const [dx, dy] = moveOf(n); x += dx; y += dy; const cls = classOf(n); ctx = { ...ctx }; if ('spoke' in n.dataset) ctx.id = n.dataset.spoke; if ('station' in n.dataset) ctx.station = n.dataset.station; for (const p of PARTS) if (cls.split(' ').includes(p)) { ctx.part = p; if (p === 'byboards') { ctx.inRow = ctx.id ?? null; ctx.id = `boards ${sets++}`; } } if (cls.includes('iso-solid')) ctx = { ...ctx, solid: ++solids, mat: n.dataset.mat }; if (n.dataset.lamp) ctx.lamp = n.dataset.lamp;
    if (tag === 'use') { const ref = (n.getAttribute('href') ?? '').slice(1); const def = defs.get(ref); if (!def) throw new Error(`nothing is defined for ${ref}`); for (const k of kidsOf(def)) walk(k, x, y, { ...ctx, ref, mark: cls }); return; }
    if (tag === 'g' || tag === 'svg') { for (const k of kidsOf(n)) walk(k, x, y, ctx); return; }
    const put = (polys, more = {}) => { const all = polys.flat(); if (!all.length) return; const X = all.map((p) => p[0]); const Y = all.map((p) => p[1]); if (all.some(([a, b]) => !Number.isFinite(a) || !Number.isFinite(b))) throw new Error(`a number that is none in ${cls}`); out.push({ cls, polys, box: [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)], fills: !LINE.test(cls) && !SHADE.test(cls), tone: n.dataset.tone, shade: n.dataset.shade, ...ctx, ...more }); };
    if (tag === 'path') { const d = n.getAttribute('d') ?? ''; if (/NaN|undefined|Infinity/.test(d)) throw new Error(`a path with ${d.slice(0, 80)} (${cls})`); put(pointsIn(d).map((s) => s.map(([a, b]) => [a + x, b + y]))); }
    else if (tag === 'rect') { const [a, b, w, h] = ['x', 'y', 'width', 'height'].map((k) => num(n.getAttribute(k) ?? 0)); put([[[a + x, b + y], [a + x + w, b + y], [a + x + w, b + y + h], [a + x, b + y + h]]]); }
    else if (tag === 'circle') { const [a, b, r] = ['cx', 'cy', 'r'].map((k) => num(n.getAttribute(k) ?? 0)); put([[[a + x - r, b + y - r], [a + x + r, b + y - r], [a + x + r, b + y + r], [a + x - r, b + y + r]]]); }
    else if (tag === 'text') { const words = n.textContent; const a = num(n.getAttribute('x') ?? 0) + x; const b = num(n.getAttribute('y') ?? 0) + y; const w = words.length * 6.6; put([[[a - w / 2, b - 9], [a + w / 2, b - 9], [a + w / 2, b + 2], [a - w / 2, b + 2]]], { text: words, fills: false }); } // every text in the solids stands on its middle
  };
  for (const k of kidsOf(svg)) walk(k, 0, 0, {}); return out;
}
export const inside = ([x, y], poly) => { let on = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i]; const [c, d] = poly[j]; if ((b > y) !== (d > y) && x < ((c - a) * (y - b)) / (d - b) + a) on = !on; } return on; };
export const over = (p, q, by = 0) => Math.min(p[2], q[2]) - Math.max(p[0], q[0]) > by && Math.min(p[3], q[3]) - Math.max(p[1], q[1]) > by;
export const unite = (list) => list.reduce((a, { box: b }) => (a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b), null);
const css = (n, k) => num(n.style.getPropertyValue(k)); export const htmlBox = (n) => { const [x, y, w, h] = ['left', 'top', 'width', 'height'].map((k) => css(n, k)); return [x, y, x + w, y + h]; };
// The words beside the lamps: 12.5 px 600, about 7 px a letter, on their middle line.
export const wordsOf = (box) => [...box.querySelectorAll('.byword')].map((n) => { const x = css(n, 'left'); const y = css(n, 'top'); const text = clean(n); return { text, box: [x, y - 8, x + text.length * 7, y + 8] }; });

export function carriageOf(g) { const car = g.querySelector('.bycar'); return car ? { x: moveOf(g)[0] + moveOf(car)[0], number: clean(car.querySelector('.byn')) } : null; }
export function readYard(box) {
  const words = wordsOf(box); const label = new Map([...box.querySelectorAll('[data-row]')].map((n) => [n.dataset.row, n])); const spokes = [...box.querySelectorAll('[data-spoke]')]; const none = (x) => (x === 'none' || x == null ? null : x);
  const lamps = new Map(); const gates = new Set(); for (const s of paintOf(box)) { if (/\bbylens\b/.test(s.cls)) lamps.set(s.id, s.lamp); if (s.ref === 'by-gate') gates.add(s.id); }
  const tracks = new Map(spokes.map((g) => { const b = label.get(g.dataset.spoke); const say = b.querySelector('.bysay'); const band = htmlBox(b); return [g.dataset.spoke, { group: g.dataset.group, sign: none(g.dataset.sign), at: none(g.dataset.at), label: `${clean(b.querySelector('.byname'))} ${clean(say)}`, bold: clean(say.querySelector('b')), lead: say.dataset.sign, aria: b.getAttribute('aria-label'), number: clean(b.querySelector('.byno')), carriage: carriageOf(g), lamp: lamps.get(g.dataset.spoke) ?? null, gate: gates.has(g.dataset.spoke), word: words.filter((w) => (w.box[1] + w.box[3]) / 2 > band[1] && (w.box[1] + w.box[3]) / 2 <= band[3]).map((w) => w.text).join(' | ') }]; }));
  return { X0: box.lay.X0, L: box.lay.L, tracks, order: spokes.map((g) => g.dataset.spoke), labels: [...label.keys()].length === box.querySelectorAll('[data-row]').length ? [...label.keys()] : ['a label is there twice'], heads: [...box.querySelectorAll('.byhead')].map((n) => ({ key: n.dataset.key?.replace(/^g:/, '') ?? null, open: n.getAttribute('aria-expanded') === 'true', count: num(clean(n.querySelector('.byheadcount'))) })) };
}
