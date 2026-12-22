// WIN-T14 [sev:high] Dev Desk T-0218: a move on a narrow screen (800 to 1279 px, 6 columns) does not disturb the wide layout; a lost button ends a drag.
// Owner words (2026-12-22, verbatim): "I should be able to control the width and the height of the modules created. It should be more dynamic, should be placeable anywhere."
// §1 a card that only the 6-column view pushed is not saved · §2 there and back in 6 columns ends where it began · §3 what one move in 6 columns saves
// §4 a card stays where it is put in 6 columns · §5 the first move ever, on a narrow screen, keeps the other cards · §6 a move with no button held ends the drag
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, fakeDesk, wait } from './fixtures/win-page.mjs';

const c = (x, y, w, h) => ({ x, y, w, h });
// three cards of 4 columns side by side: in 6 columns (3 wide at least) beta has no room beside the others
const saved = () => ({ 'm:alpha': c(0, 0, 4, 6), 'm:beta': c(4, 0, 4, 6), usage: c(8, 0, 4, 6), tokens: c(0, 20, 6, 4) });
const open = (t, W = 1024, system = saved()) => openPage(t, { W, desk: fakeDesk({ p1: { pages: { system } } }) });
const server = async (p) => { await wait(480); return p.desk.pages('p1').system; };
const press = async (p, id, ...keys) => { for (const k of keys) { const h = p.head(id); if (p.doc.activeElement !== h) h.focus(); await p.key(h, k); } };

test('WIN-T14 §1 one key on tokens at 1024 saves tokens alone; the cards pushed by the view keep their saved cells', async (t) => {
  const p = await open(t); assert.ok(Object.entries(p.cells()).some(([id, x]) => id !== 'tokens' && x.y > 0), 'the 6-column view pushed a card');
  await press(p, 'tokens', 'ArrowDown');
  assert.deepEqual(await server(p), { ...saved(), tokens: c(0, 21, 6, 4) });
  p.size(1920); assert.deepEqual(p.cells(), { ...saved(), tokens: c(0, 21, 6, 4) });
});

test('WIN-T14 §2 there and back in 6 columns, by key and by mouse: every saved cell is as it was, also odd ones and view-pushed ones', async (t) => {
  const odd = { 'm:alpha': c(0, 0, 5, 6), 'm:beta': c(5, 0, 7, 6), usage: c(1, 10, 5, 4), tokens: c(7, 10, 3, 4) };
  for (const start of [saved(), odd]) {
    const p = await open(t, 1024, start); const was = p.cells();
    for (const id of ['usage', 'tokens']) {
      await press(p, id, 'ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp'); assert.deepEqual(p.cells(), was, `${id} down and up`);
      const side = was[id].x > 0 ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft']; await press(p, id, 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', ...side, 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp');
      assert.deepEqual(p.cell(id), was[id], `${id} round`);
    }
    await p.drag(p.head('tokens'), 0, 640); assert.equal(p.cell('tokens').y, was.tokens.y + 10); await p.drag(p.head('tokens'), 0, -640);
    assert.deepEqual(await server(p), start); p.destroy();
  }
});

test('WIN-T14 §3 a sideways move in 6 columns is two columns of 12 a step and keeps the width; a wider card keeps its column', async (t) => {
  const p = await open(t, 1024, { 'm:alpha': c(0, 0, 6, 6), 'm:beta': c(6, 0, 6, 6), usage: c(0, 10, 5, 4), tokens: c(0, 20, 6, 4) });
  await press(p, 'usage', 'ArrowRight', 'ArrowRight'); assert.deepEqual((await server(p)).usage, c(4, 10, 5, 4));
  const e = p.card('tokens').querySelector('.pane-e'); await p.key(e, 'ArrowRight'); assert.deepEqual((await server(p)).tokens, c(0, 20, 8, 4));
  p.size(1920); assert.deepEqual([p.cell('usage'), p.cell('tokens')], [c(4, 10, 5, 4), c(0, 20, 8, 4)]);
});

test('WIN-T14 §4 a card moved between cards that only the view pushed stays where it is put, and Esc gives the first view back', async (t) => {
  const p = await open(t); const was = p.cells();
  await p.drag(p.head('tokens'), 0, -64 * (was.tokens.y - 2)); assert.deepEqual([p.cell('tokens').x, p.cell('tokens').y], [0, 2]);
  p.panes.ensure(); assert.equal(p.cell('tokens').y, 2, 'and after a redraw');
  const q = await open(t); await press(q, 'tokens', 'ArrowDown', 'ArrowRight', 'Escape'); assert.deepEqual(q.cells(), was); assert.deepEqual(await server(q), saved());
});

test('WIN-T14 §5 the first move of all at 1024 keeps the measured wide cells of the other cards', async (t) => {
  const p = await open(t, 1024, {}); await press(p, 'tokens', 'ArrowDown'); const s = await server(p);
  assert.deepEqual([s['m:alpha'], s['m:beta'], s.usage], [c(0, 0, 6, 11), c(6, 0, 6, 11), c(0, 11, 6, 4)]); assert.deepEqual(s.tokens, c(6, 12, 6, 4));
});

test('WIN-T14 §6 a move with no button held ends the drag, for a card and for a drawer, and keeps what was reached', async (t) => {
  const p = await openPage(t); await p.down(p.head('usage')); await p.by(0, 128); const at = p.cell('usage');
  await p.doc.fire(p.doc.body, 'pointermove', { pointerId: 1, buttons: 0, clientX: 900, clientY: 5000 }); assert.deepEqual(p.cell('usage'), at); assert.equal(p.doc.body.classList.contains('moving'), false);
  await p.by(0, 640); assert.deepEqual(p.cell('usage'), at, 'the drag is over'); assert.deepEqual((await server(p)).usage, at);
  const h = p.handles('.pane-handle').find((x) => x.dataset.pane === 'drawer'); await p.down(h); await p.by(100, 0);
  await p.doc.fire(p.doc.body, 'pointermove', { pointerId: 1, buttons: 0, clientX: 5000, clientY: 0 }); assert.equal(p.pane('drawer'), '660px'); assert.equal(p.doc.body.classList.contains('resizing'), false);
});
