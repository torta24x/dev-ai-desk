// WIN-T15 [sev:high] Dev Desk T-0218: a side window that was made lower gets its full height back by a drag, a corner or End; the picture starts from its own height.
// Owner words (2026-12-22, verbatim): "I can able to switch the width of it, the height of it."
// §1 dragged to within 8 px of the full height = nothing is kept, and the window follows the screen · §2 the same with End and with the corner · §3 9 px short is a size
// §4 the first drag of the picture does not jump · §5 the Accounts dialog stands at the top: its lower edge moves with the mouse
// §6 on a narrow screen (6 columns) a card that only this view pushed down keeps its wide row when its size changes, and does not jump
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { branchPage, openDesk, rest } from './fixtures/desk-windows.mjs';

const low = { branches: { 'bdwin-h': 500, 'chat-h': 500 } };
for (const id of ['bdwin-h', 'chat-h']) {
  const open = async (t) => { const p = await openDesk(t, { saved: low }, branchPage); assert.equal(p.size(id), 500); return p; };
  test(`WIN-T15 §1 ${id}: dragged down to the full height, the size is dropped`, async (t) => {
    const p = await open(t); const other = id === 'chat-h' ? 'bdwin-h' : 'chat-h';
    await p.drag(p.edge(id), 0, 5000); assert.equal(p.cssVar(id), ''); assert.equal((id === 'chat-h' ? p.side : p.details).getBoundingClientRect().height, 960); await rest(450); assert.deepEqual(p.stored(), { [other]: 500 });
    await p.drag(p.edge(id), 0, -100); assert.equal(p.size(id), 860); await p.drag(p.edge(id), 0, 93); assert.equal(p.cssVar(id), '', '7 px short is full');
  });
  test(`WIN-T15 §2 ${id}: End and the corner do the same; Esc gives the lower size back`, async (t) => {
    const p = await open(t); const h = p.edge(id); h.focus(); await p.key(h, 'End'); assert.equal(p.cssVar(id), ''); await p.key(p.edge(id), 'Escape'); assert.equal(p.size(id), 500);
    const corner = p.handles(id.replace('-h', '-w')).find((x) => x.dataset.paneY === id); await p.drag(corner, 0, 459); assert.equal(p.cssVar(id), ''); assert.equal(p.cssVar(id.replace('-h', '-w')), '', 'the width was not touched');
  });
  test(`WIN-T15 §3 ${id}: 9 px short is a size`, async (t) => { const p = await open(t); await p.drag(p.edge(id), 0, 451); assert.equal(p.cssVar(id), '951px'); });
}
test('WIN-T15 §4 the picture is 106 px high at 1920: a drag starts there, and 64 px is the least', async (t) => {
  const p = await openDesk(t, {}, branchPage); const was = p.frameEl.getBoundingClientRect; p.frameEl.getBoundingClientRect = () => ({ ...was(), height: parseFloat(p.cssVar('bdframe-h')) || 106 });
  await p.drag(p.edge('bdframe-h'), 0, 10); assert.equal(p.cssVar('bdframe-h'), '116px'); await p.drag(p.edge('bdframe-h'), 0, -500); assert.equal(p.cssVar('bdframe-h'), '64px');
});
test('WIN-T15 §5 the Accounts dialog stands at the top: 50 px of the mouse are 50 px of height', async (t) => {
  const p = await openDesk(t, {}, (q) => [q.el('div#dlg', { l: 580, t: 0, w: 760, h: 500, H: 'dlg-accounts-h' }, q.el('div#dlgBody', null, q.el('div#accLive')))]);
  await p.drag(p.edge('dlg-accounts-h'), 0, 50); assert.equal(p.cssVar('dlg-accounts-h'), '550px');
});

// ---- the card grid at 1024 px ----
const c = (x, y, w, h) => ({ x, y, w, h }); const over = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const cards = async (t, layout) => {
  const p = await openDesk(t, { W: 1024, saved: { system: layout } }, (q) => {
    const main = q.el('main#systemMain[data-grid=machines]', { l: 16, t: 100, w: 992, h: 900 }); q.main = main;
    main.append(...Object.keys(layout).map((id) => q.el(`section.sysm[data-card=${id}]`, { l: 16, t: 160, w: 480, h: 400 }, q.el('div.syshead', null, q.el('b.sysname'))))); return [main];
  });
  p.card = (id) => p.main.querySelectorAll('.sysm').find((n) => n.dataset.card === id); p.cell = (id) => c(...['x', 'y', 'w', 'h'].map((k) => Number(p.card(id).style.getPropertyValue(`--g${k}`))));
  p.part = (id, edge) => p.card(id).querySelectorAll('.pane-handle').find((h) => h.dataset.edge === edge); return p;
};
const wide = { alpha: c(0, 0, 4, 8), beta: c(4, 0, 4, 8), gamma: c(8, 0, 4, 8), usage: c(0, 12, 6, 4), tokens: c(6, 12, 6, 4) };
test('WIN-T15 §6 one row higher at 1024: the wide layout gets the row and nothing else, and the card stays where it is on the screen', async (t) => {
  const p = await cards(t, wide); const was = p.cell('beta'); assert.ok(was.y > 0, `only this view pushed beta (row ${was.y})`);
  for (const h of [9, 10]) { await p.key(p.part('beta', 's'), 'ArrowDown'); assert.deepEqual(p.cell('beta'), { ...was, h }, 'no jump'); }
  p.redraw(); assert.deepEqual(p.cell('beta'), { ...was, h: 10 }, 'nor after a redraw'); await rest(450); assert.deepEqual(p.stored(), { ...wide, beta: c(4, 0, 4, 10) });
  await p.key(p.part('beta', 's'), 'ArrowUp'); await p.key(p.part('beta', 's'), 'ArrowUp'); await rest(450); assert.deepEqual(p.stored(), wide, 'and back');
});
test('WIN-T15 §6b a pushed card moved sideways or down stays where it is put, and covers nobody', async (t) => {
  for (const [key, dx, dy] of [['ArrowLeft', -1, 0], ['ArrowDown', 0, 1]]) {
    const p = await cards(t, wide); const was = p.cell('beta'); const head = p.card('beta').querySelector('.syshead'); await p.key(head, key); const now = p.cell('beta');
    assert.deepEqual(now, { ...was, x: was.x + dx, y: was.y + dy }, key); for (const id of Object.keys(wide)) if (id !== 'beta') assert.ok(!over(now, p.cell(id)), `${key}: ${id}`);
  }
});
