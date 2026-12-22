// WIN-T9 [sev:high] Dev Desk T-0218: back to today's look: one window, this page, or all pages.
// Owner words (2026-12-22, verbatim): "I should be able to control the width and the height of the modules created."
// §1 Delete or a double click on a handle resets that window only · §2 "This page" = only what is on the page and not hidden · §3 "All pages" · §4 a reset during a pending write wins
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, fakeDesk, copyOf, wait, until } from './fixtures/win-page.mjs';

const CELLS = { 'm:alpha': { x: 0, y: 0, w: 6, h: 8 }, 'm:beta': { x: 6, y: 0, w: 6, h: 8 }, usage: { x: 0, y: 8, w: 6, h: 4 }, tokens: { x: 6, y: 8, w: 6, h: 4 } };
const full = () => fakeDesk({ p1: { pages: { desk: { drawer: 700, stage: 500 }, threads: { 'dlg-threads': 900 }, usage: { ucard: 500 }, system: CELLS } }, p2: { pages: { desk: { drawer: 480 } } } });
const bare = (p) => { assert.equal(p.on(), false); for (const n of p.doc.querySelectorAll('[data-card]')) for (const k of 'xywh') assert.equal(n.style.getPropertyValue(`--g${k}`), '', 'no cell left on a card'); };

test('WIN-T9 §1 Delete, or a double click, on a handle gives that window its first size; the others keep theirs', async (t) => {
  for (const how of ['Delete', 'dblclick']) {
    const p = await openPage(t, { desk: full() }); const h = p.handles('[data-pane="drawer"]')[0]; if (how === 'Delete') { h.focus(); await p.key(h, 'Delete'); } else await p.doc.fire(h, 'dblclick');
    assert.equal(p.pane('drawer'), '', how); assert.equal(p.pane('dlg-threads'), '900px'); await until(() => p.desk.posts().length, 'the reset is sent'); assert.deepEqual(p.desk.posts()[0], { tab: 'desk', set: { drawer: null } }); assert.deepEqual(p.desk.pages('p1').desk, { stage: 500 }); assert.equal(copyOf(p.storage).pages.desk.drawer, undefined);
  }
});

test('WIN-T9 §2 "This page" resets what is on the page now, and leaves hidden and other pages alone', async (t) => {
  const p = await openPage(t, { desk: full() }); p.main.hidden = true; p.panes.reset('page'); await until(() => !p.desk.pages('p1').desk?.drawer && !p.desk.pages('p1').threads?.['dlg-threads'], 'the visible windows are reset'); await wait(450);
  assert.equal(p.pane('drawer'), ''); assert.equal(p.pane('dlg-threads'), ''); assert.deepEqual(p.desk.pages('p1').system, CELLS, 'the hidden Machines page keeps its cards'); assert.equal(p.desk.pages('p1').usage.ucard, 500); assert.equal(p.desk.pages('p1').desk?.stage, 500, 'a window that is not there keeps its size');
  p.main.hidden = false; p.doc.querySelector('.panel').remove(); p.doc.getElementById('dlg').hidden = true; p.panes.reset('page'); bare(p); await until(() => !Object.keys(p.desk.pages('p1').system ?? {}).length, 'now the cards'); assert.equal(p.desk.pages('p1').usage.ucard, 500);
  await p.drag(p.head('usage'), 0, 640); assert.equal(p.on(), true, 'and a card moves again after a reset');
});

test('WIN-T9 §3 "All pages" clears every page of this person and nobody else', async (t) => {
  const p = await openPage(t, { desk: full() }); p.panes.reset('all'); bare(p); assert.equal(p.pane('drawer'), ''); assert.equal(p.pane('stage'), ''); await until(() => p.desk.posts().length, 'sent'); assert.deepEqual(p.desk.posts(), [{ reset: 'all' }]); assert.deepEqual(p.desk.pages('p1'), {}); assert.deepEqual(p.desk.pages('p2'), { desk: { drawer: 480 } }); assert.deepEqual(copyOf(p.storage).pages, {});
});

test('WIN-T9 §4 a move just before a reset is not saved after it', async (t) => {
  const p = await openPage(t, { desk: full() }); await p.drag(p.head('usage'), 0, 640); await p.key(p.handles('[data-pane="drawer"]')[0], 'ArrowRight'); p.panes.reset('all'); await wait(700); assert.deepEqual(p.desk.pages('p1'), {}); assert.equal(p.pane('drawer'), ''); bare(p);
});
