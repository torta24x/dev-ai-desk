// WIN-T3 [sev:critical] Dev Desk T-0218: a refresh of the page in the middle of a drag loses nothing.
// Owner words (2026-12-22, verbatim): "It should be more dynamic, should be placeable anywhere."
// §1 a card is built again while it is moved: the move goes on and is saved once · §2 the same for a card size and for a drawer width
// §3 handles come back once each, a second look changes nothing · §4 focus comes back to the new handle · §5 a card that leaves and returns keeps its cell, with no write
// §6 the desk's answer that lands during a drag waits for its end, and the dragged card wins
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, fakeDesk, wait, until } from './fixtures/win-page.mjs';

const CELLS = { 'm:alpha': { x: 0, y: 0, w: 6, h: 8 }, 'm:beta': { x: 6, y: 0, w: 6, h: 8 }, usage: { x: 0, y: 8, w: 6, h: 4 }, tokens: { x: 6, y: 8, w: 6, h: 4 } };
const withCells = () => fakeDesk({ p1: { pages: { system: CELLS } } });
const again = (p) => { for (const k of ['a', 'b', 'u', 't']) p.redraw(k); p.watch(); };

test('WIN-T3 §1 the card under the pointer is built again twice: it follows the pointer to the end and is saved once', async (t) => {
  const p = await openPage(t, { desk: withCells() }); const px = p.pitch();
  await p.down(p.head('usage')); await p.by(10, 10); await p.by(px, 64 * 4); again(p); await p.by(px * 2, 64 * 8); again(p); await p.by(px * 3, 64 * 12); await p.up(px * 3, 64 * 12);
  assert.deepEqual(p.cell('usage'), { x: 3, y: 20, w: 6, h: 4 }, 'on the new card'); await until(() => p.desk.posts().length, 'the move is saved'); await wait(500);
  assert.equal(p.desk.posts().length, 1); assert.deepEqual(p.desk.pages('p1').system, { ...CELLS, usage: { x: 3, y: 20, w: 6, h: 4 } });
  again(p); assert.deepEqual(p.cell('usage'), { x: 3, y: 20, w: 6, h: 4 }, 'and it stays after the next refresh');
});

test('WIN-T3 §2 a size drag of a card and of the drawer goes on when the node is replaced', async (t) => {
  const p = await openPage(t, { desk: withCells() }); const px = p.pitch();
  await p.down(p.edge('tokens', 'se')); await p.by(-px, 64); again(p); await p.by(-px * 2, 64 * 3); await p.up(-px * 2, 64 * 3); assert.deepEqual(p.cell('tokens'), { x: 6, y: 8, w: 4, h: 7 });
  await p.down(p.handles('[data-pane="drawer"]')[0]); await p.by(40, 0); p.newDrawer(); p.watch(); await p.by(100, 0); await p.up(100, 0); assert.equal(p.pane('drawer'), '660px');
  await until(() => p.desk.pages('p1').desk?.drawer === 660 && p.desk.pages('p1').system.tokens.h === 7, 'both are saved');
});

test('WIN-T3 §3 every card has its three handles once after a refresh, and a look with nothing missing changes no node', async (t) => {
  const p = await openPage(t, { desk: withCells() }); again(p); p.watch(); p.panes.ensure();
  for (const id of Object.keys(CELLS)) { const e = p.card(id).querySelectorAll('.pane-handle').map((h) => h.getAttribute('data-edge')).sort(); assert.deepEqual(e, ['e', 's', 'se'], id); }
  assert.equal(p.handles('[data-pane="drawer"]').length, 1); const n = p.doc.changes; p.panes.ensure(); p.watch(); p.panes.ensure(); assert.equal(p.doc.changes, n, 'no node is added or removed: the watcher cannot loop');
});

test('WIN-T3 §4 the handle that had the focus is built again and has it again', async (t) => {
  const p = await openPage(t, { desk: withCells() }); p.edge('m:beta', 's').focus(); again(p); assert.ok(p.doc.activeElement === p.edge('m:beta', 's'), 'the handle has the focus');
  p.head('m:alpha').focus(); again(p); assert.ok(p.doc.activeElement === p.head('m:alpha'), 'the head has the focus'); p.me.focus(); again(p); assert.ok(p.doc.activeElement === p.me, 'a focus elsewhere is left alone');
});

test('WIN-T3 §5 a machine that is away for three refreshes leaves its place empty and comes back to it; nothing is written', async (t) => {
  const p = await openPage(t, { desk: withCells() }); const { 'm:beta': _, ...rest } = CELLS;
  for (let i = 0; i < 3; i++) { p.gone('m:beta'); for (const k of ['a', 'u', 't']) p.redraw(k); p.watch(); assert.deepEqual(p.cells(), rest); }
  again(p); assert.deepEqual(p.cells(), CELLS); await wait(500); assert.equal(p.desk.posts().length, 0);
  p.gone('m:beta'); p.watch(); await p.drag(p.head('usage'), 0, 64 * 10); await until(() => p.desk.posts().length, 'saved'); assert.deepEqual(p.desk.pages('p1').system['m:beta'], CELLS['m:beta'], 'its cell is kept while others move');
});

test('WIN-T3 §6 the desk answers during a drag: nothing jumps, then the other change is shown and the dragged card wins', async (t) => {
  const p = await openPage(t, { desk: withCells() }); const px = p.pitch(); await p.down(p.head('usage')); await p.by(px, 64 * 12);
  p.desk.rows.set('p1', { rev: 9, pages: { system: { ...CELLS, usage: { x: 0, y: 30, w: 6, h: 4 } }, desk: { drawer: 800 } } }); const g = p.desk.gets(); p.win.dispatchEvent({ type: 'focus' }); await until(() => p.desk.gets() > g, 'a read on focus'); await wait(30);
  await p.by(px * 2, 64 * 12); assert.deepEqual(p.cell('usage'), { x: 2, y: 20, w: 6, h: 4 }); await p.up(px * 2, 64 * 12);
  await until(() => p.pane('drawer') === '800px', 'the held answer is shown'); await until(() => p.desk.posts().length, 'saved'); await wait(50); assert.deepEqual(p.cell('usage'), { x: 2, y: 20, w: 6, h: 4 }); assert.deepEqual(p.desk.pages('p1').system.usage, { x: 2, y: 20, w: 6, h: 4 });
});
