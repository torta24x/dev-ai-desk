// BRN-T73 [sev:high] Dev Desk T-0235: the switch "Done (48 h)" over the circle: off by default, so only pending branches are drawn; on adds what was completed in the last 48 hours.
// Owner words (2026-12-24, verbatim): "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them. Right now there's no option to unsee them, so I'm not able to see exactly which branches are actually pending."
// BRN-T73 s1 off by default: the pending ones only; a branch that is merged and not deployed is pending and stays.
// BRN-T73 s2 on adds each one of the last 48 h, off takes them away and closes the window of one; the count is what the press adds; an hour that passes takes a line away.
// BRN-T73 s3 it is kept apart from "Finished n"; an old store has none = off.
// BRN-T73 s4 "Finished n" is hidden on the circle only; Stages and 3D draw the same, switch on or off, and have no switch.
// BRN-T73 s5 closed without a merge, and done more than 48 h ago: never on the circle. s6 an answer with no doneHours counts as 48; another number is taken from the answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readStore } from '../public/branches.js';
import { dump, H, MIN, NOW, pageWith, paint, withRuns } from './brn-turned.mjs';

const CHIP = 'x:done48'; const ids = (...rows) => rows.map((r) => r.id).sort();
const doneAgo = (hours) => withRuns('mergedLive', null, { completeAt: NOW - hours * H, usedAt: NOW - hours * H, doneAt: NOW - hours * H - H, movedAt: NOW - hours * H, recent: hours < 24 });
// Pending: in work, red, merged and not deployed. Done: 1 h, 23 h, 25 h, 47 h. Out: 48 h to the minute, 49 h, 90 h. Closed without a merge: one of today.
function world() {
  const open = withRuns('local', null); const red = withRuns('red', null); const waits = withRuns('mergedNotLive', null); const shelf = withRuns('livePrOpen', null);
  const [d1, d23, d25, d47, d48, d49, d90] = [1, 23, 25, 47, 48, 49, 90].map(doneAgo); const closed = withRuns('closed', null, { movedAt: NOW - 2 * H });
  return { open, red, waits, shelf, d1, d23, d25, d47, d48, d49, d90, closed, rows: [open, red, waits, shelf, d1, d23, d25, d47, d48, d49, d90, closed], pending: ids(open, red, waits, shelf), within: [d1, d23, d25, d47] };
}
const label = (g) => g.text(g.key(CHIP)); const on = (g) => g.key(CHIP)?.getAttribute('aria-pressed');

test('BRN-T73 s1 a fresh browser: only the pending ones, the merged one that waits for the deploy among them; the switch is there and off', async () => {
  const w = world(); const g = await pageWith(w.rows); assert.deepEqual(g.dial(), w.pending); assert.ok(g.dial().includes(w.waits.id), 'merged, not deployed = pending');
  const chip = g.key(CHIP); assert.ok(chip, 'the switch'); assert.equal(on(g), 'false'); assert.ok(!g.root.querySelector('.brmore').contains(chip), 'not away under More'); assert.equal(label(g), 'Done (48 h) 4');
});
// Ruling of the lead after the first look at the page (12-24 18:10): "The switch stands in the first row, where Finished n stood, with the size and look of its neighbours (icon, pressed state)."
test('BRN-T73 s1 it stands in the first row, in the place and with the look of "Finished n": the same sign, size and frame, off and pressed', async () => {
  const w = world(); const LOOK = ['display', 'height', 'padding', 'border', 'border-color', 'border-radius', 'background', 'color', 'font-size', 'font-weight', 'gap']; const at = (g, b) => { const row = b.parentNode; return { row: row.getAttribute('class'), top: g.root.querySelector('.brtop').contains(b), place: [...row.children].indexOf(b), of: row.children.length, sign: b.querySelector('.brg')?.dataset.g, drawn: b.querySelectorAll('path').map((x) => x.getAttribute('d')), look: LOOK.map((k) => [k, paint(b, k)]) }; };
  for (const pressed of [false, true]) { const g = await pageWith(w.rows, { stored: { done: pressed, done48: pressed } }); const mine = at(g, g.key(CHIP)); assert.equal(on(g), String(pressed)); await g.press('v:stages'); const old = at(g, g.key('x:done')); assert.equal(g.key('x:done').getAttribute('aria-pressed'), String(pressed)); assert.equal(old.top, true); assert.ok(old.drawn.length, 'the old one has a sign'); assert.deepEqual(mine, old, pressed ? 'pressed' : 'off'); }
});
test('BRN-T73 s2 on adds the four of the last 48 h, off takes them away again', async () => {
  const w = world(); const g = await pageWith(w.rows); await g.press(CHIP); assert.deepEqual(g.dial(), [...w.pending, ...ids(...w.within)].sort()); assert.equal(on(g), 'true'); assert.equal(label(g), 'Done (48 h) 4'); await g.press(CHIP); assert.deepEqual(g.dial(), w.pending); assert.equal(on(g), 'false');
});
test('BRN-T73 s2 inside one project the count is what a press adds there', async () => {
  const w = world(); const lamp = withRuns('lampMerged', null, { completeAt: NOW - 30 * H, recent: false }); const work = withRuns('local', null, { repo: 'lamp' }); const g = await pageWith([...w.rows, lamp, work]); assert.equal(label(g), 'Done (48 h) 5');
  for (const [name, n] of [['library', 4], ['lamp', 1]]) { await g.press(`t:${name}`); const before = g.root.querySelectorAll('[data-spoke]').length; assert.equal(label(g), `Done (48 h) ${n}`, name); await g.press(CHIP); assert.equal(g.root.querySelectorAll('[data-spoke]').length - before, n, name); await g.press(CHIP); }
});
test('BRN-T73 s2 off closes the window of a branch that is not drawn any more, and only that window', async () => {
  const w = world(); const g = await pageWith(w.rows, { stored: { done48: true } }); await g.press(`b:${w.d25.id}`); assert.ok(g.panel(), 'open'); await g.press(CHIP); await g.gone(); assert.equal(g.panel(), null, 'the done one is gone, its window too');
  await g.press(CHIP); await g.press(`b:${w.red.id}`); await g.press(CHIP); await g.wait(700); assert.ok(g.panel()?.textContent.includes(w.red.branch), 'the pending one keeps its window');
});
test('BRN-T73 s2 the switch keeps the focus over the new drawing, so a second press of the key works', async () => {
  const w = world(); const g = await pageWith(w.rows); g.key(CHIP).focus(); await g.press(CHIP); assert.ok(g.document.activeElement === g.key(CHIP), 'the focus is on the switch that is on the page');
});
test('BRN-T73 s2 the clock moves on and nothing else: the one of 47 h leaves the circle and the count', async () => {
  const w = world(); const g = await pageWith(w.rows, { stored: { done48: true } }); assert.ok(g.dial().includes(w.d47.id)); g.view = { ...structuredClone(g.view), now: NOW + 2 * H }; await g.tick(); assert.deepEqual(g.dial(), [...w.pending, ...ids(w.d1, w.d23, w.d25)].sort()); assert.equal(label(g), 'Done (48 h) 3');
  const off = await pageWith(w.rows); off.view = { ...structuredClone(off.view), now: NOW + 2 * H }; await off.tick(); assert.equal(label(off), 'Done (48 h) 3', 'also while it is off');
});
test('BRN-T73 s3 the switch and "Finished n" are two kept values', async () => {
  const w = world(); const g = await pageWith(w.rows); await g.press(CHIP); assert.equal(g.store().done48, true); assert.notEqual(g.store().done, true, 'Finished is not touched'); await g.press(CHIP); assert.equal(g.store().done48, false);
  await g.press('v:stages'); await g.press('x:done'); assert.equal(g.store().done, true); assert.equal(g.store().done48, false, 'the switch is not touched'); await g.press('v:dial'); assert.deepEqual(g.dial(), w.pending);
});
test('BRN-T73 s3 a new visit finds the switch as it was left; a store of before, or a bad value, is off', async () => {
  const w = world(); const kept = await pageWith(w.rows, { stored: { done48: true } }); assert.equal(on(kept), 'true'); assert.equal(kept.dial().length, w.pending.length + 4);
  for (const stored of [{}, { done: true }, { done48: 'yes' }, { done48: 1 }]) { const g = await pageWith(w.rows, { stored }); assert.equal(on(g), 'false', JSON.stringify(stored)); assert.deepEqual(g.dial(), w.pending, JSON.stringify(stored)); }
  const read = (s) => readStore({ getItem: () => JSON.stringify({ v: 1, ...s }) }); assert.equal(read({ done: true }).done48, false); assert.equal(read({ done: true }).done, true); assert.equal(read({ done48: true }).done48, true); assert.equal(read({ done48: true }).done, false);
});
test('BRN-T73 s4 the circle has the switch and no "Finished n"; Stages and 3D the other way round', async () => {
  const w = world(); const g = await pageWith(w.rows); assert.equal(g.key('x:done'), null, 'no Finished on the circle');
  for (const v of ['stages', 'yard']) { await g.press(`v:${v}`); assert.ok(g.key('x:done'), `Finished in ${v}`); assert.equal(g.key(CHIP), null, `no switch in ${v}`); } await g.press('v:dial'); assert.ok(g.key(CHIP)); assert.equal(g.key('x:done'), null);
});
for (const v of ['stages', 'yard']) test(`BRN-T73 s4 ${v}: the same rows and the same drawing, switch on or off: the pending ones and those of the last 24 h; Finished adds the older ones`, async () => {
  const w = world(); const shown = (g) => (v === 'stages' ? g.lanes() : [...new Set(g.root.querySelectorAll('[data-row]').map((x) => x.dataset.row))].sort()); const pics = [];
  for (const done48 of [false, true]) {
    const g = await pageWith(w.rows, { stored: { view: v, done48, folds: { finished: false } } }); assert.deepEqual(shown(g), [...w.pending, ...ids(w.d1, w.d23)].sort(), `switch ${done48}`); pics.push(dump(v === 'stages' ? g.root.querySelector('.brrows') : g.root.querySelector('.byard')).replace(/translate\(-?[\d.]+ 0\)/g, 'rolls').replace(/"drawMs":"[^"]*"/, '')); // a carriage rolls by the clock of the browser, and how long the drawing took is no part of it
    assert.equal(g.text(g.key('x:done')), 'Finished 8'); await g.press('x:done'); assert.deepEqual(shown(g), ids(...w.rows), `Finished on, switch ${done48}`);
  }
  const i = [...pics[0]].findIndex((c, n) => c !== pics[1][n]); assert.ok(pics[0] === pics[1], `one drawing; they part at: ${pics[0].slice(Math.max(0, i - 120), i + 60)} | ${pics[1].slice(Math.max(0, i - 20), i + 60)}`);
});
test('BRN-T73 s5 closed ones and ones done 48 h ago or more are never on the circle, whatever is switched on', async () => {
  const w = world(); const never = [w.closed, w.d48, w.d49, w.d90]; for (const stored of [{}, { done48: true }, { done: true }, { done: true, done48: true }]) { const g = await pageWith(w.rows, { stored }); for (const r of never) assert.ok(!g.dial().includes(r.id), `${JSON.stringify(stored)}: ${r.branch}`); }
  const last = await pageWith([w.open, doneAgo(48 - MIN / H)], { stored: { done48: true } }); assert.equal(last.dial().length, 2, 'a minute before the 48 hours it is still there');
});
test('BRN-T73 s6 an answer with no doneHours (a server of before) counts as 48', async () => {
  const w = world(); const g = await pageWith(w.rows, { doneHours: null }); assert.equal('doneHours' in g.view, false); assert.equal(label(g), 'Done (48 h) 4'); await g.press(CHIP); assert.deepEqual(g.dial(), [...w.pending, ...ids(...w.within)].sort());
});
test('BRN-T73 s6 the hours are those of the answer', async () => {
  const w = world(); const g = await pageWith(w.rows, { doneHours: 24 }); assert.equal(label(g), 'Done (24 h) 2'); await g.press(CHIP); assert.deepEqual(g.dial(), [...w.pending, ...ids(w.d1, w.d23)].sort());
});
