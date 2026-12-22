// WIN-T2 [sev:high] Dev Desk T-0218: a small screen shows a smaller window but never changes what the person saved.
// Owner words (2026-12-22, verbatim): "I can able to switch the width of it, the height of it."
// §1 saved 1700 px at 1920, opened at 1366: shown fits the screen, the saved value and every write keep 1700, a wide screen shows 1700 again
// §2 under 800 px: no handles, no sizes, no grid; the saved layout is untouched and comes back over 800 · §3 6 columns under 1280: shown only
// §4 nothing saved: no size, no grid, no write: the page looks as today
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, fakeDesk, copyOf, wait, until } from './fixtures/win-page.mjs';

const CELLS = { 'm:alpha': { x: 0, y: 0, w: 5, h: 8 }, 'm:beta': { x: 5, y: 0, w: 7, h: 8 }, usage: { x: 0, y: 20, w: 6, h: 4 }, tokens: { x: 6, y: 8, w: 6, h: 4 } };
const PAGES = { threads: { 'dlg-threads': 1700 }, system: CELLS };
const saved = (o = {}) => fakeDesk({ p1: { pages: { ...PAGES, ...o } } });
const over = (cells) => { const e = Object.values(cells); return e.some((a, i) => e.slice(i + 1).some((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)); };

test('WIN-T2 §1 a value saved on a wide screen is shown smaller on a small one and stays saved as it was', async (t) => {
  const p = await openPage(t, { W: 1366, H: 768, desk: saved() });
  const shown = parseFloat(p.pane('dlg-threads')); assert.ok(shown > 1200 && shown <= 0.94 * 1366 + 1, `shown ${shown}`);
  p.handles('[data-pane="drawer"]')[0].focus(); await p.key(p.handles('[data-pane="drawer"]')[0], 'ArrowRight'); await until(() => p.desk.posts().length, 'the drawer is saved');
  assert.deepEqual(Object.keys(p.desk.posts()[0].set), ['drawer'], 'only the changed window is written');
  assert.deepEqual(p.desk.pages('p1').threads, { 'dlg-threads': 1700 }); assert.equal(copyOf(p.storage).pages.threads['dlg-threads'], 1700); assert.deepEqual(copyOf(p.storage).pages.system, CELLS);
  p.size(1920, 1080); await wait(30); assert.equal(p.pane('dlg-threads'), '1700px', 'the wide screen shows what was saved');
  p.size(1366, 768); await wait(500); assert.equal(p.desk.posts().length, 1, 'a change of the screen writes nothing');
});

test('WIN-T2 §2 under 800 px there are no handles, sizes or grid, nothing is written, and all returns over 800', async (t) => {
  const p = await openPage(t, { desk: saved() }); assert.equal(p.on(), true); const wide = p.cells(); assert.deepEqual(wide, CELLS);
  p.size(799); await wait(30); p.watch?.(); await wait(30);
  assert.equal(p.handles().length, 0); assert.equal(p.on(), false); assert.equal(p.pane('dlg-threads'), ''); assert.ok(p.doc.body.classList.contains('panes-off'));
  await p.drag(p.head('m:alpha'), 300, 300); await wait(500); assert.equal(p.on(), false, 'a card does not move on a phone');
  assert.equal(p.desk.posts().length, 0); assert.deepEqual(p.desk.pages('p1'), PAGES); assert.deepEqual(copyOf(p.storage).pages, PAGES);
  p.size(1920); await wait(30); assert.deepEqual(p.cells(), wide); assert.equal(p.pane('dlg-threads'), '1700px'); assert.ok(p.handles().length >= 12); assert.equal(p.doc.body.classList.contains('panes-off'), false);
});

test('WIN-T2 §3 6 columns from 800 to 1279: half as wide, no overlap, saved unchanged', async (t) => {
  const p = await openPage(t, { W: 1024, desk: saved() }); const c = p.cells();
  assert.equal(p.main.style.getPropertyValue('--grid-cols') + '', '6'); assert.equal(c['m:alpha'].w, 3); assert.equal(over(c), false, JSON.stringify(c)); for (const [k, v] of Object.entries(c)) assert.ok(v.x + v.w <= 6, `${k} ${JSON.stringify(v)}`);
  await wait(500); assert.equal(p.desk.posts().length, 0); p.size(1920); await wait(30); assert.deepEqual(p.cells(), CELLS);
});

test('WIN-T2 §4 nothing saved: no size on the page, no grid, nothing written', async (t) => {
  const p = await openPage(t); p.watch?.(); p.size(1700); await wait(500);
  assert.equal(p.on(), false); for (const id of ['drawer', 'dlg-threads', 'stage', 'filters', 'dual']) assert.equal(p.pane(id), '', id);
  for (const n of p.doc.querySelectorAll('[data-card]')) for (const k of 'xywh') assert.equal(n.style.getPropertyValue(`--g${k}`), ''); assert.equal(p.desk.posts().length, 0);
});
