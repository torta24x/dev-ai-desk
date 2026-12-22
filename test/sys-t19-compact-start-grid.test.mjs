// SYS-T19 [sev:high] Dev Desk T-0171 joined with T-0218: the compact start layout and the card grid, and the Refresh button in a head that moves the card.
// Owner words (2026-12-21, verbatim): "make the qserver and mac system information 50% smaller in height and 30% by width to accommodate account usage information to the right"
// Owner words (2026-12-22, verbatim): "in the system information, I should be able to control the width and the height of the modules created ... should be placeable anywhere"
// §1 system.css: every place of the start layout waits for "no saved layout"; what is inside a card has no such condition (the first drag changes places only)
// §2 the start places, as the style sheets give them, are whole cells: at 1920, 1366, 1280 and 1024 the first drag moves no edge over 32 px, and no left or right edge at all
// §3 ui.css changes the start layout at the two widths where the grid changes its columns (panes.js colsFor)
// §4 the Refresh button is one node over every draw, last in the head, and a draw between press and release loses nothing
// §5 a drag that starts on the Refresh button moves nothing and saves nothing; the head beside it still moves the card
// §6 a draw with a saved layout keeps the mark, and the page has the compact class in both cases
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDocument } from './fake-dom.mjs';
import { mountSystem } from '../public/system.js';
import { colsFor, seedLayout, settle, overlaps, GRIDS } from '../public/panes.js';
import { openPage, wait } from './fixtures/win-page.mjs';

const read = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const CSS = read('system.css'), UI = read('ui.css');
const rules = (css) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, s, b]) => [s.trim(), b]);
const body = (sel) => rules(CSS).filter(([s]) => s === sel).map(([, b]) => b).join(';');
const FREE = ':not([data-grid-on])';

test('SYS-T19 §1 the start places wait for "nothing saved"; the look inside a card is the same with a saved layout', () => {
  const compact = rules(CSS).filter(([s]) => s.includes('.syscompact')); assert.ok(compact.length > 10);
  const places = compact.filter(([s, b]) => /grid-(row|column)\s*:\s*\d/.test(b) || /grid-template-rows/.test(b) || /\.sys(grid|slots)\b/.test(s)); assert.ok(places.length >= 7, `${places.length} place rules`);
  for (const [s] of places) for (const one of s.split(',')) assert.ok(one.includes(FREE), `only with nothing saved: ${one}`);
  for (const c of ['.sysm', '.syscardbody', '.systiles', '.syscores', '.syschips', '.sysprocbox']) { const r = compact.filter(([s]) => s.endsWith(` ${c}`)); assert.ok(r.length, c); for (const [s] of r) assert.ok(!s.includes('data-grid-on'), `the same in both: ${s}`); }
  assert.match(body('.syscompact .syscardbody'), /overflow:auto/, 'the body of a card scrolls'); assert.match(body('.syscompact .syshead'), /white-space:nowrap/, 'the head is one row');
});

// The rectangles of the four cards with nothing saved, from the numbers in the sheets. The page: 16 px padding, a 44 px header, 12 px above and below.
function start(W, H) {
  const [, lo, vh, hi] = /--sys-pane-h:clamp\((\d+)px,(\d+)vh,(\d+)px\)/.exec(CSS).map(Number); const pane = Math.min(hi, Math.max(lo, (H * vh) / 100));
  const root = body(`.sysmain.syscompact${FREE}`); const first = Number(/grid-template-rows:(\d+)px/.exec(root)[1]); const gap = Number(/gap:(\d+)px/.exec(root)[1]);
  const wide = colsFor(W) === 12; const n = wide ? Number(/repeat\((\d+),/.exec(root)[1]) : 2; const w = (W - 32 - gap * (n - 1)) / n; const left = 16, top = 56 + first + gap, end = H - 12 - gap; const at = (c) => left + c * (w + gap); const low = top + pane + gap;
  const r = (l, t, bottom) => ({ left: l, top: t, width: w, height: bottom - t });
  const at3 = wide ? { usage: r(at(2), top, end), tokens: { ...r(at(0), low, end), width: 2 * w + gap } } : { usage: r(at(0), low, end), tokens: r(at(1), low, end) };
  return { 'm:alpha': r(at(0), top, top + pane), 'm:beta': r(at(1), top, top + pane), ...at3 };
}
test('SYS-T19 §2 the first drag starts from the compact places: no edge moves over 32 px, no side edge moves at all', () => {
  const g = GRIDS.find((x) => x.id === 'machines');
  for (const [W, H] of [[1920, 1080], [1366, 768], [1280, 800], [1024, 768]]) {
    const was = start(W, H); const left = 16, top = 56 + g.offset, width = W - 32; const cells = seedLayout(was, { ...g, left, top, width }); assert.deepEqual(overlaps(cells), [], `${W}`);
    const cols = colsFor(W); const shown = cols === 12 ? cells : settle(Object.fromEntries(Object.entries(cells).map(([k, c]) => [k, { ...c, x: Math.ceil(c.x / 2), w: Math.ceil(c.w / 2) }])), Object.keys(cells), { ...g, cols });
    const px = (width + g.gap) / cols, py = g.rowPx + g.gap;
    for (const [id, c] of Object.entries(shown)) { const a = was[id]; const x = [left + c.x * px, left + (c.x + c.w) * px - g.gap], y = [top + c.y * py, top + (c.y + c.h) * py - g.gap];
      for (const [i, v] of [a.left, a.left + a.width].entries()) assert.ok(Math.abs(x[i] - v) < 0.5, `${W}: ${id} side ${v.toFixed(1)} to ${x[i].toFixed(1)}`);
      for (const [i, v] of [a.top, a.top + a.height].entries()) assert.ok(Math.abs(y[i] - v) <= 32, `${W}: ${id} edge ${v.toFixed(1)} to ${y[i].toFixed(1)}`); }
  }
  const big = start(1920, 1080); assert.ok(big['m:alpha'].width <= 0.7 * 936 && big['m:alpha'].height <= 0.5 * 928, 'the sizes the owner asked for'); assert.ok(big.usage.left > big['m:beta'].left + big['m:beta'].width && big.usage.height > 900, 'usage on the right in full height');
});

test('SYS-T19 §3 the start layout changes where the grid changes: under 1280 px two halves, under 800 px one column', () => {
  const block = (px) => new RegExp(`@media \\(max-width:${px}px\\)\\{((?:\\s*#systemMain[^{}]*\\{[^{}]*\\})+)\\s*\\}`).exec(UI)?.[1] ?? ''; assert.equal(colsFor(1279), 6); assert.equal(colsFor(1280), 12); assert.equal(colsFor(799), 0); assert.equal(colsFor(800), 6);
  assert.match(block(1279), /grid-template-columns:repeat\(2,/); assert.match(block(1279), /\.sysslot-usage\{grid-column:1;grid-row:3\}/); assert.match(block(799), /grid-template-columns:minmax\(0,1fr\)/);
  for (const b of [block(1279), block(799)]) for (const [s] of rules(b)) assert.ok(s.split(/,(?=#)/).every((x) => x.includes(FREE)), `only with nothing saved: ${s}`);
});

const GB = 2 ** 30; const M = (name, extra = {}) => ({ name, local: name === 'alpha', state: 'live', at: 1e9, seenAt: 1e9, cpu: 5, cores: 4, mem: { used: GB, total: 4 * GB }, load: [1, 1, 1], top: [], perCore: [1, 2], ...extra });
async function page(next) {
  const document = makeDocument(); const root = document.createElement('main'); document.body.append(root); const calls = [];
  const m = mountSystem({ document, root, api: async (method, path, b) => { calls.push([method, path, b]); return { refreshMs: 10000, now: 1e9, procN: 15, machines: next(calls.length) }; }, schedule: () => () => {}, ageSchedule: () => () => {}, clock: () => '02:14', watching: () => true, win: null });
  await m.show(); return { document, root, m, calls, head: (n) => root.querySelectorAll(`[data-machine="${n}"]`)[0].querySelectorAll('.syshead')[0] };
}
test('SYS-T19 §4 the Refresh button is the same node over every draw and the last thing in the head', async () => {
  const states = [{}, { refresh: { askedAt: 1e9, pending: true, timedOut: false } }, { refresh: { askedAt: 1e9, pending: false, timedOut: true } }, { state: 'offline', stale: true }, {}];
  const p = await page((n) => [M('alpha'), M('beta', states[Math.min(n - 1, 4)])]); const b = p.head('beta').querySelectorAll('button')[0]; assert.ok(b); const parent = b.parentNode;
  b.remove = () => assert.fail('the button left the page'); p.document.fire(b, 'pointerdown');
  for (let i = 1; i < 5; i++) { await p.m.refresh(); const h = p.head('beta'); assert.equal(h.querySelectorAll('button').length, 1); assert.ok(h.querySelectorAll('button')[0] === b && b.parentNode === parent, `draw ${i}: the same node`); assert.ok([...h.children].at(-1) === b, 'last'); assert.ok(!b.disabled); assert.equal(b.getAttribute('aria-disabled') === 'true', i === 1, `draw ${i}`); assert.equal(h.querySelectorAll('.sysname').length, 1); }
  assert.equal(b.getAttribute('aria-busy'), null); const n = p.calls.length; await p.document.fire(b, 'click'); assert.deepEqual(p.calls[n], ['POST', '/api/system/refresh', { machine: 'beta' }], 'one press, one ask'); assert.equal(p.calls.length, n + 1);
});

test('SYS-T19 §5 a drag from the Refresh button moves no card; a drag from the name beside it does', async (t) => {
  const p = await openPage(t); const h = p.head('m:alpha'); const b = p.doc.createElement('button'); b.className = 'sysrefresh'; b.append('Refresh'); h.append(b);
  await p.drag(b, 400, 300); assert.equal(p.on(), false, 'nothing moved'); b.setAttribute('aria-disabled', 'true'); await p.drag(b, 400, 300); assert.equal(p.on(), false, 'nor while it waits'); await wait(480); assert.equal(p.desk.posts().length, 0, 'nothing saved');
  await p.drag(h.querySelector('.sysname'), 0, 64 * 10); assert.equal(p.on(), true, 'the head moves the card');
});

test('SYS-T19 §6 a draw keeps the mark of a saved layout; the class of the page is the same before and after', async () => {
  const p = await page(() => [M('alpha'), M('beta')]); assert.equal(p.root.className, 'sysmain syscompact'); p.root.dataset.gridOn = ''; await p.m.refresh(); assert.equal(p.root.dataset.gridOn, ''); assert.equal(p.root.className, 'sysmain syscompact'); delete p.root.dataset.gridOn; await p.m.refresh(); assert.equal(p.root.dataset.gridOn, undefined);
});
