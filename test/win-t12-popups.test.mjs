// WIN-T12 [sev:high] Dev Desk T-0218: popups change size from the middle, each kind keeps its own size, and taking an edge never closes one.
// Owner words (2026-12-22, verbatim): "each section window which is popping up ... should be adjustable."
// §1 the one dialog has the sizes of what is in it · §2 the popup grows on both sides, so the edge stays under the mouse · §3 a press on an edge closes nothing, a press beside it does
// §4 the quick look is closed by a press outside, not by its own edge · §5 a new content in an open dialog changes the edges with it
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDesk, rest } from './fixtures/desk-windows.mjs';

const fill = { threads: (p) => p.el('div.threadsholder', { w: 900, h: 300 }), accounts: (p) => p.el('div#accLive', { w: 700, h: 300 }), other: (p) => p.el('form.new', { w: 700, h: 300 }) };
const BOX = { threads: { mid: true, w: 1100, h: 700, W: 'dlg-threads', H: 'dlg-threads-h' }, accounts: { mid: true, t: 8, w: 760, h: 600, W: 'dlg-accounts', H: 'dlg-accounts-h' }, other: { mid: true, w: 760, h: 500, W: 'dlg-w', H: 'dlg-h' } };
const show = (p, kind) => { p.dlg.box = BOX[kind]; p.dlgBody.replaceChildren(fill[kind](p)); p.redraw(); };
const popup = (p) => { p.dlgBody = p.el('div.dlg#dlgBody', null, fill.other(p)); p.dlg = p.el('dialog#dlg', BOX.other, p.dlgBody); p.quick = p.el('div.quickpop', { l: 400, t: 60, w: 330, h: 300, W: 'quick-w', H: 'quick-h' }); p.away = p.el('div.board', { w: 1900, h: 900 }); return [p.away, p.dlg, p.quick]; };
const names = (p) => [...new Set(p.dlg.querySelectorAll('.pane-handle').flatMap((h) => [h.dataset.pane, h.dataset.paneY]).filter(Boolean))].filter((x) => !['dlg-threads', 'dlg-accounts', 'threads'].includes(x)).sort(); // the edges of before T-0218
// the page's own rule for "a press outside closes it"
const withOverlay = (p) => { new Function('globalThis', readFileSync(new URL('../public/overlay.js', import.meta.url), 'utf8'))(p.win); return p.win.DeskOverlay; };

test('WIN-T12 §1 threads, accounts and all other dialogs have their own height, only the others have the shared width', async (t) => {
  const p = await openDesk(t, {}, popup); assert.deepEqual(names(p), ['dlg-h', 'dlg-w']); show(p, 'threads'); assert.deepEqual(names(p), ['dlg-threads-h']); show(p, 'accounts'); assert.deepEqual(names(p), ['dlg-accounts-h']);
  await p.drag(p.edge('dlg-accounts-h'), 0, 40); assert.equal(p.size('dlg-accounts-h'), 640, 'accounts hang from the top'); show(p, 'threads'); await p.drag(p.edge('dlg-threads-h'), 0, -50); show(p, 'other'); await p.drag(p.edge('dlg-w'), 100, 0); await rest(450);
  assert.deepEqual(p.stored(), { 'dlg-accounts-h': 640, 'dlg-threads-h': 600, 'dlg-w': 960 }); assert.equal(p.cssVar('dlg-h'), '');
});
test('WIN-T12 §2 the edge of a popup in the middle stays under the mouse: 50 px of the mouse are 100 px of size', async (t) => {
  const p = await openDesk(t, {}, popup); const right = () => p.dlg.getBoundingClientRect().right; const a = right(); await p.drag(p.edge('dlg-w'), 50, 0); assert.equal(right() - a, 50); assert.equal(p.size('dlg-w'), 860);
  const low = p.dlg.getBoundingClientRect().bottom; const corner = p.handles('dlg-w').find((h) => h.dataset.paneY === 'dlg-h'); await p.drag(corner, -30, 25); assert.equal(p.dlg.getBoundingClientRect().bottom - low, 25); assert.equal(p.size('dlg-w'), 800); assert.equal(p.size('dlg-h'), 550);
});
test('WIN-T12 §3 a press on the edge of a dialog leaves it open, a press beside it closes it', async (t) => {
  const p = await openDesk(t, {}, popup); const o = withOverlay(p); let shut = 0; for (const kind of ['other', 'threads', 'accounts']) { show(p, kind); shut = 0; o.open(p.dlgBody, { close: () => { shut++; } });
    for (const h of p.dlg.querySelectorAll('.pane-handle')) { await p.press(h, 500, 500); await p.lift(); } assert.equal(shut, 0, `${kind}: an edge closed it`); await p.press(p.away, 5, 5); await p.lift(); assert.equal(shut, 1, `${kind}: still open`); }
});
test('WIN-T12 §4 the quick look: its edges size it and keep it open, a press outside closes it', async (t) => {
  const p = await openDesk(t, {}, popup); const o = withOverlay(p); o.open(p.quick, { close: () => { p.quick.hidden = true; } }); await p.drag(p.edge('quick-w'), 70, 0); await p.drag(p.edge('quick-h'), 0, 60); assert.equal(p.quick.hidden, false); assert.equal(p.size('quick-w'), 400); assert.equal(p.size('quick-h'), 360);
  p.quick.hidden = true; p.quick.replaceChildren(p.el('div.quick')); p.quick.hidden = false; p.redraw(); assert.ok(p.edge('quick-w'), 'the next ticket in it has the edges again'); assert.equal(p.quick.getBoundingClientRect().width, 400); o.open(p.quick, { close: () => { p.quick.hidden = true; } });
  await p.press(p.away, 5, 5); assert.equal(p.quick.hidden, true);
});
test('WIN-T12 §5 Delete on an edge gives back that popup alone', async (t) => {
  const p = await openDesk(t, { saved: { desk: { 'dlg-w': 900, 'dlg-h': 600, 'quick-w': 500 }, threads: { 'dlg-threads-h': 640 } } }, popup); assert.equal(p.size('dlg-w'), 900); await p.key(p.edge('dlg-w'), 'Delete'); assert.equal(p.cssVar('dlg-w') + p.cssVar('dlg-h'), ''); assert.equal(p.size('quick-w'), 500); assert.equal(p.size('dlg-threads-h'), 640);
});
