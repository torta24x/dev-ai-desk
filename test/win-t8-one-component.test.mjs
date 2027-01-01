// WIN-T8 [sev:med] Dev Desk T-0218: one component moves and sizes windows; no page has a drag of its own.
// Mac lead (2026-12-22): "ONE shared component for all; no per-page copies."
// §1 only the known files take the pointer or listen to its moves · §2 the finder sees such a line · §3 panes.js stands alone
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const DIR = new URL('../public/', import.meta.url); const read = (f) => readFileSync(new URL(f, DIR), 'utf8');
const SIZES = ['panes.js', 'tables.js']; // windows and cards; column widths
const OTHER = { 'my-time.js': 'only sees that a person is there (T-0429)', 'activity.js': 'pans its graph', 'branch-about.js': 'keeps the place of the pointer, to find the name under it after a redraw' /* T-0240 */, 'branch-legend.js': 'keeps the pointer of a click', 'branch-tags.js': 'order of the project tags', 'branch-zoom.js': 'zoom and pan of the dial', 'branches.js': 'the card under a resting pointer', 'deploy.js': 'pans its graph', 'flow.js': 'tells a pan from a click' }; // none of them sizes a window
const drags = (text) => /\b(setPointerCapture\s*\(|(?:pointermove|mousemove|touchmove)\b)/.test(text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''));
const files = readdirSync(DIR).filter((f) => /\.(js|html)$/.test(f));

const setsSize = (text) => [...text.matchAll(/pointermove|mousemove|touchmove/g)].some(({ index }) => /style\.(width|height|flexBasis)\s*=|setProperty\(\s*['"`](--pane|width|height)/.test(text.slice(index, index + 700)));

test('WIN-T8 §1 no other file under public/ follows the pointer, and the known graph files set no width or height with it', () => {
  assert.ok(files.length > 30); assert.deepEqual(files.filter((f) => !SIZES.includes(f) && !Object.hasOwn(OTHER, f) && drags(read(f))), []);
  assert.deepEqual(Object.keys(OTHER).filter((f) => setsSize(read(f))), []); assert.equal(setsSize("on('pointermove', (ev) => { el.style.width = `${ev.x}px`; })"), true);
});
test('WIN-T8 §2 the finder sees a drag of a page\'s own, and not the word in a comment', () => {
  for (const s of ["el.addEventListener('pointermove', f)", "document.addEventListener(\"mousemove\", f)", 'h.setPointerCapture(ev.pointerId)']) assert.equal(drags(s), true, s); assert.equal(drags('// pointermove is in panes.js'), false); assert.equal(drags(read('panes.js')), true);
});
test('WIN-T8 §3 panes.js imports nothing and declares its grid and its windows', async () => {
  assert.doesNotMatch(read('panes.js'), /^\s*import\b|\bimport\s*\(/m); const P = await import('../public/panes.js'); assert.deepEqual(P.GRIDS?.map((g) => g.id), ['machines']); assert.ok(Array.isArray(P.WINDOWS)); assert.equal(P.PANES.length, 9);
});
