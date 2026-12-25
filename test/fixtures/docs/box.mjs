// Shared by DFM-T3 and DFM-T4 (T-0251, the box drawer that T-0252 uses too): draws made-up boxes with public/docs-box.js and finds what came out. All names are made up.
import assert from 'node:assert/strict';
import { data, every, pathPoints } from '../../doc-geo.mjs';
import { makeDocument } from '../../fake-dom.mjs';
export const lib = await import('../../../public/docs-box.js').catch((e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; });
export const need = (name) => { assert.ok(name in lib, `public/docs-box.js gives ${name}`); return lib[name]; };
export const row = (id, more = {}) => ({ id, text: `Row ${id}`, mark: null, t: null, file: null, ...more });
export const rowsOf = (n) => Array.from({ length: n }, (_, i) => row(`r${i}`));
// the heights are typed by the tests, never asked from the drawer
export const box = (id, x, y, h, more = {}) => ({ id, title: `Title ${id}`, kind: 'step', mark: null, rows: [], file: null, x, y, w: 220, h, ...more });
export const edge = (from, to, more = {}) => ({ from, fromRow: null, to, toRow: null, label: null, back: false, mark: null, points: null, labelAt: null, ...more });
export const placed = (boxes, edges = [], more = {}) => ({ w: 1200, h: 800, boxes, edges, ...more });
const cls = (n, c) => n.classList.contains(c);
export function draw(what, more = {}) {
  const drawBoxes = need('drawBoxes'); const document = makeDocument(); const html = document.createElement('html'); document.body.append(html); const host = document.createElement('div'); html.append(host); const calls = [];
  const opts = { document, maxRows: 12, toneOf: () => 0, sigilOf: () => 'AB', picked: null, dim: null, hops: null, onPick: (...a) => calls.push(['pick', ...a]), onOpen: (...a) => calls.push(['open', ...a]), onMenu: (...a) => calls.push(['menu', ...a]), ...more };
  const made = drawBoxes(host, what, opts); const all = (id, root = host) => every(root).filter((n) => data(n, 'testid') === id || cls(n, id));
  const group = (from, to, i = 0) => { const g = every(host).filter((n) => cls(n, 'uml-edge') && data(n, 'from') === from && data(n, 'to') === to)[i]; assert.ok(g, `the line ${from} > ${to} is drawn`); return g; };
  const paths = (g, c) => every(g).filter((n) => n.tagName.toLowerCase() === 'path' && cls(n, c));
  return { document, html, host, made, calls, all, group, paths, box: (id) => { const b = made.box(id); assert.ok(b, `box(${id})`); return b; }, d: (from, to, i) => { const p = paths(group(from, to, i), 'uml-line'); assert.equal(p.length, 1, 'one path.uml-line'); return p[0].getAttribute('d'); },
    // a redraw says its whole state: a pick, rings or a dimming of the first draw are gone unless given again (update() itself keeps what it is not told)
    redraw: (next, over = {}) => made.update(next, { ...opts, picked: null, dim: null, hops: null, ...over }) };
}
export const nums = (d) => (d.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
export const near = (got, want, what, by = 0.06) => { assert.equal(got.length, want.length, `${what}: ${got} for ${want}`); got.forEach((v, i) => assert.ok(Math.abs(v - want[i]) <= by, `${what}: number ${i} is ${v}, not ${want[i]}; all ${got}`)); };
export const curve = (d, want, what) => { assert.match(d.trim(), /^M[^A-Za-z]*C[^A-Za-z]*$/, `${what}: one curve, ${d}`); near(nums(d), want, what); };
export const ends = (d) => { const p = pathPoints(d); return [...p[0], ...p.at(-1)]; };
