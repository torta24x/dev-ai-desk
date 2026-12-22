// WIN-T4 [sev:high] Dev Desk T-0218: only the head of a card starts a move, and a click stays a click.
// Owner words (2026-12-22, verbatim): "should be placeable anywhere"
// §1 a button, a link or the body of a card, or the right mouse button, starts no move · §2 under 6 px is a click, over it a move
// §3 Esc and a cancelled pointer · §4 the first move keeps every other card near its place, no card overlaps · §5 keys on the head and the handles · §6 a finger moves a card, not the page (CSS)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openPage, fakeDesk, wait, until } from './fixtures/win-page.mjs';

const CELLS = { 'm:alpha': { x: 0, y: 0, w: 6, h: 8 }, 'm:beta': { x: 6, y: 0, w: 6, h: 8 }, usage: { x: 0, y: 8, w: 6, h: 4 }, tokens: { x: 6, y: 8, w: 6, h: 4 } };
const withCells = () => fakeDesk({ p1: { pages: { system: CELLS } } });
const still = async (p) => { await wait(450); assert.equal(p.desk.posts().length, 0, 'nothing is written'); };

test('WIN-T4 §1 a drag that starts on a button, a link, the card body or with the right button moves nothing', async (t) => {
  const p = await openPage(t); const c = p.card('m:alpha');
  for (const n of [c.querySelector('.go'), c.querySelector('.lnk'), c.querySelector('.syscardbody'), c.querySelector('table')]) { await p.drag(n, 400, 300); assert.equal(p.on(), false, n.className || n.tagName); }
  await p.down(p.head('m:alpha'), { button: 2 }); await p.by(400, 300); await p.up(400, 300); assert.equal(p.on(), false, 'right button'); await still(p);
});

test('WIN-T4 §2 5 px of travel is a click; 7 px and more is a move', async (t) => {
  const p = await openPage(t); await p.drag(p.head('m:alpha'), 5, 0); await p.drag(p.head('m:alpha'), 0, -5); assert.equal(p.on(), false); await still(p);
  const moving = () => p.doc.body.classList.contains('moving'); await p.down(p.head('usage')); await p.by(4, 3); assert.equal(moving(), false, '5 px'); await p.by(0, 7); assert.equal(moving(), true, '7 px'); await p.up(0, 7); assert.equal(moving(), false); assert.equal(p.on(), false, 'back in its own cell');
  await p.drag(p.head('usage'), 0, 64 * 5); assert.equal(p.on(), true); await until(() => p.desk.posts().length, 'the move is saved');
});

test('WIN-T4 §3 Esc puts everything back and writes nothing; so does Esc on the very first move', async (t) => {
  const p = await openPage(t, { desk: withCells() }); await p.down(p.head('m:alpha')); await p.by(p.pitch() * 6, 0); assert.equal(p.cell('m:alpha').x, 6); assert.equal(p.cell('m:beta').y, 8, 'pushed while moving'); await p.key(p.head('m:alpha'), 'Escape'); assert.deepEqual(p.cells(), CELLS); await p.by(p.pitch() * 6, 200); await p.up(p.pitch() * 6, 200); assert.deepEqual(p.cells(), CELLS, 'the drag is over'); await still(p);
  const q = await openPage(t); await q.down(q.head('m:alpha')); await q.by(300, 0); await q.key(q.head('m:alpha'), 'Escape'); await q.up(300, 0); assert.equal(q.on(), false, 'no grid was there before'); await still(q);
});

test('WIN-T4 §4 the first move starts from the cards as they stand: the others keep their place within half a cell', async (t) => {
  for (const W of [1920, 1366]) {
    const p = await openPage(t, { W }); const at = () => Object.fromEntries(p.doc.querySelectorAll('[data-card]').map((n) => [n.getAttribute('data-card'), n.getBoundingClientRect()])); const was = at();
    await p.drag(p.head('usage'), 0, 64 * 6); assert.equal(p.on(), true); const now = at();
    for (const id of ['m:alpha', 'm:beta', 'tokens']) for (const k of ['left', 'top', 'right', 'bottom']) assert.ok(Math.abs(now[id][k] - was[id][k]) <= 32, `${W}: ${id} ${k} ${was[id][k]} to ${now[id][k]}`);
    assert.equal(p.cell('tokens').h, 4, 'a slot of 240 px is 4 rows'); const c = Object.values(p.cells()); assert.equal(c.some((a, i) => c.slice(i + 1).some((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)), false);
  }
});

test('WIN-T4 §5 arrows on the head move one cell, on a handle one cell of size; Esc gives back the value at focus', async (t) => {
  const p = await openPage(t, { desk: withCells() }); const h = p.head('usage'); assert.equal(h.getAttribute('tabindex'), '0'); assert.match(h.getAttribute('aria-label') ?? '', /^Move /); h.focus();
  await p.key(h, 'ArrowDown'); await p.key(p.head('usage'), 'ArrowRight'); assert.deepEqual([p.cell('usage').x, p.cell('usage').y], [1, 9]);
  await p.key(p.head('usage'), 'Escape'); assert.deepEqual([p.cell('usage').x, p.cell('usage').y], [0, 8]);
  p.edge('tokens', 's').focus(); await p.key(p.edge('tokens', 's'), 'ArrowDown'); assert.equal(p.cell('tokens').h, 5); p.edge('tokens', 'e').focus(); await p.key(p.edge('tokens', 'e'), 'ArrowLeft'); assert.equal(p.cell('tokens').w, 5);
  p.edge('m:alpha', 'se').focus(); await p.key(p.edge('m:alpha', 'se'), 'ArrowUp'); await p.key(p.edge('m:alpha', 'se'), 'ArrowLeft'); assert.deepEqual([p.cell('m:alpha').w, p.cell('m:alpha').h], [5, 7]);
});

test('WIN-T4 §6 ui.css: a finger on a head or a handle drags it and does not scroll the page or select text', () => {
  const css = readFileSync(new URL('../public/ui.css', import.meta.url), 'utf8'); const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , b]) => /touch-action:none/.test(b) && /user-select:none/.test(b)).map(([, s]) => s);
  for (const s of ['.pane-handle', '.syshead', '.sysu-head']) assert.ok(rules.some((r) => r.includes(s)), s);
});
