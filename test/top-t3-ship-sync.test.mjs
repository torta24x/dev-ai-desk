// TOP-T3 [sev:high] Dev Desk T-0449 slice 1: Ship, the one tab for Deploy, Reports and Docs, and how its button and strip follow the three sub-tabs.
// Owner words (2027-01-02, verbatim): "deployment, uh, report, and doc can be merged into one with subtabs."
// Contract C3: "`<button id="shipTab" data-testid="ship-tab" aria-selected="false" aria-pressed="false" hidden>Ship</button>` ... No number in it."
// Contract C3: "A sub-tab **shows** when it is not `hidden`, has no class `modoff`, and is not hidden for a view user."
// Contract C3: "`sync()`: `shipTab.hidden` = no sub-tab shows. `aria-selected` and `aria-pressed` of Ship = "true" when one of the three has `aria-selected="true"`. `shipStrip.hidden` = not that. Runs on a MutationObserver of the three buttons (`aria-selected`, `hidden`, `class`) and of `data-viewer` on the root, and once at mount."
// Acceptance 3: "Ship holds the three sub-tabs with their counts; one module off takes its sub-tab; all three off take Ship; a view user gets Ship with Reports only and a Ship press opens Reports."
// check-r1 R1 (lead): a view user: only Reports counts. R2: a press on Ship while a Ship page is open does nothing.
// The page is the real index.html and tabs.js on the made-up browser; mountShip has no stated parameters in C3, so the tests reach it through the page wiring.
// TOP-T3 s0 mountShip is exported by tabs.js. s1 the strip shows on the three pages only. s2 one module off, one hidden: the sub-tab is not there. s3 all off: no Ship.
// TOP-T3 s4 a view user. s5 the observers: a change after the mount moves Ship. s6 no number in Ship, the counts stay in the sub-tabs.
// Mutant: shipTab.hidden never set (s2, s3, s4, s5 red).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as tabs from '../public/tabs.js';
import * as viewer from '../public/viewer.js';
import { ship, SUB, PATHS } from './helpers/top-desk.mjs';

const state = (w) => ({ ship: w.$('shipTab').hidden !== true, strip: w.$('shipStrip').hidden !== true, sel: w.$('shipTab').getAttribute('aria-selected'), pressed: w.$('shipTab').getAttribute('aria-pressed') });

test('TOP-T3 s0 tabs.js exports mountShip and viewer.js exports its HIDDEN list', () => {
  assert.equal(typeof tabs.mountShip, 'function'); assert.ok(Array.isArray(viewer.HIDDEN) && viewer.HIDDEN.includes('#depTab') && viewer.HIDDEN.includes('#docsTab') && !viewer.HIDDEN.includes('#repTab'), 'the list names Deploy and Docs, not Reports');
});

test('TOP-T3 s1 the strip shows on the three Ship pages only, and Ship is marked there', async (t) => {
  const w = await ship(t, '/board');
  assert.deepEqual(state(w), { ship: true, strip: false, sel: 'false', pressed: 'false' }, 'at the Board');
  for (const id of SUB) {
    await w.press(id);
    assert.deepEqual(state(w), { ship: true, strip: true, sel: 'true', pressed: 'true' }, `${id} open`); assert.equal(w.$(id).getAttribute('aria-selected'), 'true', `${id} marked`);
    for (const other of SUB.filter((x) => x !== id)) assert.equal(w.$(other).getAttribute('aria-selected'), 'false', `${other} not marked`);
    assert.ok(w.visible('shipStrip'), 'the strip is on the screen'); for (const s of SUB) assert.ok(w.visible(s), `${s} shows in the strip`);
    await w.press('deskTab'); assert.deepEqual(state(w), { ship: true, strip: false, sel: 'false', pressed: 'false' }, 'back at the Board');
  }
  for (const id of ['flowTab', 'sysTab', 'brTab', 'hoTab']) { await w.press(id); assert.equal(state(w).strip, false, `no strip on ${id}`); assert.equal(state(w).sel, 'false'); }
  assert.ok(w.$('shipStrip').classList.contains('tabs') && w.$('shipStrip').getAttribute('aria-label') === 'Ship' && w.$('shipStrip').getAttribute('data-testid') === 'ship-strip');
});

test('TOP-T3 s2 one module off or one tab hidden: that sub-tab is not in the strip, Ship stays; the page of it is not reached by Ship', async (t) => {
  for (const [kind, id] of [['deploy', 'depTab'], ['reports', 'repTab'], ['docs', 'docsTab']]) {
    const w = await ship(t, '/board', { off: [kind] }); assert.equal(state(w).ship, true, `${kind} off: Ship stays`);
    assert.equal(w.visible(id), false, `${kind} off: ${id} is not shown`); assert.ok(w.$(id).classList.contains('modoff'), 'by modoff');
    for (const other of SUB.filter((x) => x !== id)) { await w.press(other); assert.ok(w.visible(other), `${other} shows`); assert.equal(state(w).strip, true); }
  }
  const w = await ship(t, '/board', { on: { docs: false } }); assert.equal(w.visible('docsTab'), false, 'Docs peek said no'); assert.equal(state(w).ship, true);
  await w.press('repTab'); assert.equal(w.visible('repTab'), true); assert.equal(w.visible('docsTab'), false);
});

test('TOP-T3 s3 all three off: Ship is gone and no strip; one back: Ship comes back', async (t) => {
  const w = await ship(t, '/board', { off: ['deploy', 'reports', 'docs'] });
  assert.equal(state(w).ship, false, 'Ship is hidden'); assert.equal(w.visible('shipTab'), false); assert.equal(state(w).strip, false);
  const two = await ship(t, '/board', { off: ['deploy', 'reports'] }); assert.equal(state(two).ship, true, 'Docs alone keeps Ship');
  const hid = await ship(t, '/board', { off: ['deploy', 'reports'], on: { docs: false } }); assert.equal(state(hid).ship, false, 'two off and Docs hidden by its peek: no Ship');
});

test('TOP-T3 s4 a view user: Ship shows with Reports only; a press on Ship opens Reports', async (t) => {
  const w = await ship(t, '/board', { viewer: 'viewer1' });
  assert.equal(w.doc.documentElement.getAttribute('data-viewer'), 'view'); assert.equal(state(w).ship, true, 'Ship shows');
  await w.press('repTab'); assert.equal(w.visible('repTab'), true); assert.equal(w.visible('depTab'), false, 'Deploy is not for a view user'); assert.equal(w.visible('docsTab'), false, 'Docs is not for a view user');
  await w.press('deskTab'); await w.press('shipTab'); assert.equal(w.shown(), 'reports', 'Ship opens Reports'); assert.equal(w.bar.here, '/reports');
  // A non-owner never reads GET /api/modules (modules.js prime), so modoff never reaches a view user: the reachable case is Reports hidden by its own peek.
  const off = await ship(t, '/board', { viewer: 'viewer1' }); off.$('repTab').hidden = true; await off.settle(); assert.equal(state(off).ship, false, 'a view user with Reports hidden: no Ship (Deploy and Docs do not count)');
});

test('TOP-T3 s5 the observers: a change after the mount moves Ship and the strip; the root attribute data-viewer too', async (t) => {
  const w = await ship(t, '/reports'); assert.equal(state(w).strip, true);
  w.$('docsTab').hidden = true; w.$('depTab').hidden = true; await w.settle(); assert.equal(state(w).ship, true, 'Reports still shows');
  w.$('repTab').classList.add('modoff'); await w.settle(); assert.equal(state(w).ship, false, 'all three gone: Ship goes');
  w.$('repTab').classList.remove('modoff'); await w.settle(); assert.equal(state(w).ship, true, 'one back');
  w.$('depTab').hidden = false; await w.settle(); assert.equal(state(w).ship, true);
  const v = await ship(t, '/board', { off: ['reports'] }); assert.equal(state(v).ship, true);
  v.doc.documentElement.setAttribute('data-viewer', 'view'); await v.settle(); assert.equal(state(v).ship, false, 'Deploy and Docs are view-hidden and Reports is off: no sub-tab shows');
  v.doc.documentElement.removeAttribute('data-viewer'); await v.settle(); assert.equal(state(v).ship, true, 'the view rule goes: Ship comes back');
});

test('TOP-T3 s6 no number in Ship; the counts stay in the sub-tabs', async (t) => {
  const w = await ship(t, '/board'); w.$('repN').textContent = '7'; w.$('docsN').textContent = '3'; await w.settle();
  assert.equal(w.$('shipTab').textContent.trim(), 'Ship'); assert.equal(w.$('shipTab').querySelectorAll('.tabn').length, 0);
  assert.equal(w.$('repTab').textContent.replace(/\s+/g, ' ').trim(), 'Reports 7'); assert.equal(w.$('docsTab').textContent.replace(/\s+/g, ' ').trim(), 'Docs 3');
  assert.deepEqual(Object.values(PATHS).length, 3);
});
