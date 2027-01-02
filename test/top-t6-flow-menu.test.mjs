// TOP-T6 [sev:high] Dev Desk T-0449 slice 1: the flow level is one button with a drop-down, public/flowswitch.js.
// Owner words (2027-01-02, verbatim): "I think with the same exact in case of advanced flow, it should be a drop down and we should be able to select it."
// Contract C5: "`canSwitch` true: `el` holds one `<button type="button" data-flow-chip data-flow-now="<flow>" data-testid="top-flow" aria-haspopup="menu" aria-expanded="false">` with two spans: `.fl` "Flow: Advanced L1" (`FLOW_LABELS[f].chip`) and `.fs` "Flow: L1" (`FLOW_LABELS[f].button`)."
// Contract C5: "Click, Enter, Space or ArrowDown on it opens `<div id="flowMenu" class="menu floating" role="menu" aria-label="Flow">` appended to body ... registered with the overlay (`open(el, { close, anchor })`, `forget(el)`; take `overlay = globalThis.DeskOverlay` as a parameter). `aria-expanded="true"`. A second click closes."
// Contract C5: "Rows: 4 `button[type="button"][data-flow="<flow>"][role="menuitemradio"][tabindex="-1"]` in `SET_FLOWS` order, text `FLOW_LABELS[f].chip`, `aria-checked="true"` on the level in force, focus on it at open. Then `span[data-flow-mac][role="status"]` ... Last, only when `onLevels` is given and `canLevels()` is true: `button[role="menuitem"][data-testid="top-flow-levels"]` "About the levels" = close, then `onLevels()`."
// Contract C5: "ArrowDown, ArrowUp, Home, End move the focus among the rows (wrap) and send nothing. Enter, Space or click on another level: rows disabled, exactly one `POST /api/chainflow {flow}`; on the answer draw, close, focus back on the button. On the level in force: close, no POST. POST fails: the menu stays open, `e.message` in the status row, rows live again."
// Contract C5: "Esc closes the menu first (nothing under it closes), focus back on the button. Tab closes it. The 30 s refresh redraws the button and, if open, the checked row, without closing the menu or moving the focus."
// Acceptance 6: "Flow menu by click, Enter, ArrowDown; arrows send nothing; Enter sends one POST; Esc closes; pinned = word only."
// Old test that lives on: FLW-T83 s2 "one press, no question" = s4 here (one Enter = one POST); LVL-T8 "chip opens the levels page" = s7 (top-flow-levels row).
// TOP-T6 s1 the button. s2 four ways to open, a second click closes. s3 the rows. s4 arrows send nothing, Enter sends one POST. s5 same level, no POST. s6 Esc, Tab, focus back. s7 the levels row.
// TOP-T6 s8 a POST that fails. s9 the 30 s refresh. s10 the look of an open menu: under the button, on the body, registered with the overlay.
// Mutant: a POST on an arrow key (s4 red).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SET_FLOWS, FLOW_LABELS } from '../public/chainflow.js';
import { flowBox, ANSWER, settle } from './helpers/top-flow.mjs';

test('TOP-T6 s1 canSwitch: one button with the two word spans, data-flow-now, aria-haspopup, closed, title = the models line', async () => {
  const b = await flowBox(); const btn = b.btn(); assert.ok(btn, 'button[data-flow-chip]'); assert.equal(b.el.querySelectorAll('button').length, 1, 'one button in #flowSw');
  assert.equal(btn.getAttribute('type'), 'button'); assert.equal(btn.getAttribute('data-testid'), 'top-flow'); assert.equal(btn.dataset.flowNow, 'advanced'); assert.equal(btn.getAttribute('aria-haspopup'), 'menu'); assert.equal(btn.getAttribute('aria-expanded'), 'false');
  assert.equal(btn.querySelector('.fl').textContent, 'Flow: Advanced L1'); assert.equal(btn.querySelector('.fs').textContent, 'Flow: L1'); assert.equal(btn.querySelector('.fl').textContent, `Flow: ${FLOW_LABELS.advanced.chip}`); assert.equal(btn.querySelector('.fs').textContent, `Flow: ${FLOW_LABELS.advanced.button}`);
  assert.ok((btn.getAttribute('title') ?? btn.title).includes('build opus'), 'the models line'); assert.equal(b.menu(), null, 'no menu before a press'); assert.equal(b.el.querySelectorAll('[data-flow]').length, 0, 'no level button in the bar');
  const m = await flowBox({ first: { ...ANSWER, flow: 'medium' } }); assert.equal(m.btn().querySelector('.fl').textContent, 'Flow: Medium'); assert.equal(m.btn().querySelector('.fs').textContent, `Flow: ${FLOW_LABELS.medium.button}`);
});

test('TOP-T6 s2 click, Enter, Space, ArrowDown each open the menu; a second click closes it', async () => {
  for (const how of ['click', 'Enter', ' ', 'ArrowDown']) {
    const b = await flowBox(); if (how === 'click') await b.click(b.btn()); else await b.key(b.btn(), how);
    assert.ok(b.menu(), `${JSON.stringify(how)} opens`); assert.equal(b.btn().getAttribute('aria-expanded'), 'true'); assert.equal(b.menu().getAttribute('role'), 'menu'); assert.equal(b.menu().getAttribute('aria-label'), 'Flow'); assert.ok(b.menu().classList.contains('menu') && b.menu().classList.contains('floating'));
    assert.equal(b.p.doc.querySelectorAll('[id="flowMenu"]').length, 1, 'one menu'); assert.equal(b.posts().length, 0, 'opening sends nothing');
    if (how === 'click') { await b.click(b.btn()); assert.equal(b.menu(), null, 'a second click closes'); assert.equal(b.btn().getAttribute('aria-expanded'), 'false'); }
  }
});

test('TOP-T6 s3 four radio rows in SET_FLOWS order, the level in force checked and focused, then the Mac words', async () => {
  for (const flow of SET_FLOWS) {
    const b = await flowBox({ first: { ...ANSWER, flow, mac: { flow, synced: true } } }); await b.click(b.btn()); const rows = b.rows();
    assert.equal(rows.length, 4); assert.deepEqual(rows.map((r) => r.dataset.flow), SET_FLOWS); assert.deepEqual(rows.map((r) => r.textContent), SET_FLOWS.map((f) => FLOW_LABELS[f].chip));
    for (const r of rows) { assert.equal(r.getAttribute('type'), 'button'); assert.equal(r.getAttribute('role'), 'menuitemradio'); assert.equal(r.getAttribute('tabindex'), '-1'); assert.equal(r.getAttribute('aria-checked'), String(r.dataset.flow === flow), `${flow}: ${r.dataset.flow}`); }
    assert.equal(b.p.doc.activeElement, rows[SET_FLOWS.indexOf(flow)], `focus on ${flow}`);
    const st = b.menu().querySelector('span[data-flow-mac]'); assert.ok(st, 'status span'); assert.equal(st.getAttribute('role'), 'status'); assert.equal(st.textContent, 'Mac synced'); assert.equal(b.menu().children[4], st, 'after the four rows');
  }
  const w = await flowBox({ first: { ...ANSWER, mac: { flow: 'medium', synced: false } } }); await w.click(w.btn()); assert.equal(w.status().textContent, 'Mac waiting');
  const n = await flowBox(); await n.click(n.btn()); assert.equal(n.status().textContent, 'Mac not reporting');
});

test('TOP-T6 s4 arrows, Home and End move the focus with a wrap and send nothing; Enter on another level sends exactly one POST', async () => {
  const b = await flowBox({ first: { ...ANSWER, flow: 'medium' } }); await b.click(b.btn()); const rows = b.rows(); const at = () => rows.indexOf(b.p.doc.activeElement);
  assert.equal(at(), 0); await b.key(rows[0], 'ArrowDown'); assert.equal(at(), 1); await b.key(rows[1], 'ArrowDown'); assert.equal(at(), 2); await b.key(rows[2], 'ArrowUp'); assert.equal(at(), 1);
  await b.key(rows[1], 'End'); assert.equal(at(), 3); await b.key(rows[3], 'ArrowDown'); assert.equal(at(), 0, 'wraps down'); await b.key(rows[0], 'ArrowUp'); assert.equal(at(), 3, 'wraps up'); await b.key(rows[3], 'Home'); assert.equal(at(), 0);
  assert.equal(b.posts().length, 0, 'no arrow sent a POST'); assert.ok(b.menu(), 'still open');
  await b.key(rows[2], 'ArrowUp'); await b.key(b.rows()[1], 'Enter'); // focus is on row 1 (advanced): Enter on it
  assert.deepEqual(b.posts(), [['POST', '/api/chainflow', { flow: 'advanced' }]], 'exactly one POST'); assert.equal(b.menu(), null, 'closed on the answer'); assert.equal(b.p.doc.activeElement, b.btn(), 'focus back on the button');
  assert.equal(b.btn().dataset.flowNow, 'advanced'); assert.equal(b.btn().querySelector('.fl').textContent, 'Flow: Advanced L1'); assert.equal(b.btn().getAttribute('aria-expanded'), 'false');
  for (const [how, flow] of [['click', 'advanced3'], ['Space', 'advanced2']]) {
    const c = await flowBox({ first: { ...ANSWER, flow: 'medium' } }); await c.click(c.btn()); const target = c.rows().find((r) => r.dataset.flow === flow);
    if (how === 'click') await c.click(target); else await c.key(target, ' '); assert.deepEqual(c.posts(), [['POST', '/api/chainflow', { flow }]], how); assert.equal(c.menu(), null);
  }
});

test('TOP-T6 s4b while the POST is out the rows are disabled; a second press sends nothing more', async () => {
  const b = await flowBox({ first: { ...ANSWER, flow: 'medium' }, hold: true }); await b.click(b.btn()); const target = b.rows().find((r) => r.dataset.flow === 'advanced3'); b.p.doc.fire(target, 'click', { button: 0 }); await settle();
  assert.equal(b.posts().length, 1); for (const r of b.rows()) assert.equal(r.disabled, true, `${r.dataset.flow} disabled`);
  await b.click(b.rows()[1]); await b.key(b.rows()[2], 'Enter'); assert.equal(b.posts().length, 1, 'still one POST'); b.state.waits.forEach((f) => f()); await settle(); assert.equal(b.posts().length, 1); assert.equal(b.menu(), null);
});

test('TOP-T6 s5 a press on the level in force closes and sends no POST', async () => {
  const b = await flowBox(); await b.click(b.btn()); await b.click(b.rows().find((r) => r.dataset.flow === 'advanced')); assert.equal(b.posts().length, 0); assert.equal(b.menu(), null);
  await b.click(b.btn()); await b.key(b.p.doc.activeElement, 'Enter'); assert.equal(b.posts().length, 0, 'Enter on the checked row'); assert.equal(b.menu(), null); assert.equal(b.p.doc.activeElement, b.btn());
});

test('TOP-T6 s6 Esc closes the menu first and gives the focus back; Tab closes it; the overlay forgets it', async () => {
  const b = await flowBox(); await b.click(b.btn()); assert.equal(b.overlay.isOpen(b.menu()), true, 'registered with the overlay'); const m = b.menu();
  const ev = b.p.fire(b.p.doc.activeElement, 'keydown', { key: 'Escape' }); await settle(); assert.equal(b.menu(), null, 'Esc closes'); assert.equal(b.overlay.isOpen(m), false, 'forgotten'); assert.equal(b.p.doc.activeElement, b.btn(), 'focus back'); assert.equal(b.btn().getAttribute('aria-expanded'), 'false'); assert.equal(ev.defaultPrevented, true);
  await b.click(b.btn()); await b.key(b.p.doc.activeElement, 'Tab'); assert.equal(b.menu(), null, 'Tab closes'); assert.equal(b.posts().length, 0);
  // Esc closes only the menu: a second overlay below it stays
  const under = b.p.el('div', { id: 'under' }); b.p.body.append(under); let shut = 0; b.overlay.open(under, { close: () => { shut += 1; } }); await b.click(b.btn()); b.p.fire(b.p.doc.activeElement, 'keydown', { key: 'Escape' }); await settle(); assert.equal(b.menu(), null); assert.equal(shut, 0, 'nothing under it closed');
});

test('TOP-T6 s7 the levels row: only when onLevels is given and canLevels() is true; it closes, then calls onLevels once', async () => {
  const seen = []; let can = true; const b = await flowBox({ onLevels: () => seen.push(b.menu() === null ? 'after close' : 'menu still open'), canLevels: () => can });
  await b.click(b.btn()); const row = b.levels(); assert.ok(row, 'the row'); assert.equal(row.getAttribute('role'), 'menuitem'); assert.equal(row.getAttribute('type'), 'button'); assert.equal(row.textContent, 'About the levels'); assert.equal(b.menu().lastChild ?? b.menu().children[b.menu().children.length - 1], row, 'the last row');
  await b.click(row); assert.deepEqual(seen, ['after close']); assert.equal(b.posts().length, 0); assert.equal(b.menu(), null);
  can = false; await b.click(b.btn()); assert.equal(b.levels(), null, 'canLevels false: no row'); await b.click(b.btn());
  const none = await flowBox(); await none.click(none.btn()); assert.equal(none.levels(), null, 'no onLevels: no row');
  const dflt = await flowBox({ onLevels: () => {} }); await dflt.click(dflt.btn()); assert.ok(dflt.levels(), 'canLevels defaults to true');
});

test('TOP-T6 s8 a POST that fails: the menu stays open, the message is in the status row, the rows are live again', async () => {
  const b = await flowBox({ first: { ...ANSWER, flow: 'medium' } }); b.state.fail = 'Only an owner may change the flow'; await b.click(b.btn()); await b.click(b.rows().find((r) => r.dataset.flow === 'advanced2'));
  assert.ok(b.menu(), 'still open'); assert.equal(b.btn().getAttribute('aria-expanded'), 'true'); assert.equal(b.status().textContent, 'Only an owner may change the flow'); for (const r of b.rows()) assert.equal(r.disabled, false, `${r.dataset.flow} live`);
  assert.equal(b.btn().dataset.flowNow, 'medium', 'the level did not change'); assert.equal(b.rows().find((r) => r.getAttribute('aria-checked') === 'true').dataset.flow, 'medium');
  b.state.fail = null; await b.click(b.rows().find((r) => r.dataset.flow === 'advanced2')); assert.equal(b.posts().length, 2, 'a second try sends again'); assert.equal(b.menu(), null);
  assert.equal(b.p.doc.getElementById('count')?.textContent ?? '', '', 'the fault does not go to #count');
});

// review 2027-01-03: a refusal is never silent. Mutant: the menu stays shut.
test('TOP-T6 s8b the menu was closed while the POST was out and the change is refused: it opens again with the words', async () => {
  const b = await flowBox({ first: { ...ANSWER, flow: 'medium' }, hold: true }); b.state.fail = 'Only an owner may change the flow'; await b.click(b.btn()); const pressed = b.click(b.rows().find((r) => r.dataset.flow === 'advanced2')); await settle();
  await b.key(b.rows()[0], 'Escape'); assert.equal(b.menu(), null, 'closed by the person'); for (const go of b.state.waits.splice(0)) go(); await pressed;
  assert.ok(b.menu(), 'open again'); assert.match(b.menu().textContent, /Only an owner may change the flow/); assert.match(b.btn().textContent, /Medium/); assert.equal(b.posts().length, 1);
});

test('TOP-T6 s9 the refresh redraws the button and the checked row and keeps the menu open and the focus where it was', async () => {
  const b = await flowBox({ first: { ...ANSWER, flow: 'medium' } }); await b.click(b.btn()); await b.key(b.rows()[0], 'ArrowDown'); const held = b.p.doc.activeElement; const menu = b.menu();
  b.state.get = { ...b.state.get, flow: 'advanced3' }; await b.sw.refresh(); await settle();
  assert.equal(b.menu(), menu, 'the same menu'); assert.equal(b.btn().dataset.flowNow, 'advanced3'); assert.equal(b.btn().querySelector('.fl').textContent, `Flow: ${FLOW_LABELS.advanced3.chip}`);
  assert.equal(b.rows().find((r) => r.getAttribute('aria-checked') === 'true').dataset.flow, 'advanced3'); assert.equal(b.rows().filter((r) => r.getAttribute('aria-checked') === 'true').length, 1); assert.equal(b.p.doc.activeElement, held, 'focus not moved');
  assert.equal(b.btn().getAttribute('aria-expanded'), 'true');
});

test('TOP-T6 s10 an open menu stands on the body, under the button', async () => {
  const b = await flowBox(); b.btn().box = { left: 900, top: 4, width: 150, height: 32 }; await b.click(b.btn()); const m = b.menu(); assert.equal(m.parentNode, b.p.body, 'appended to body');
  const top = parseFloat(m.style.top ?? m.style.getPropertyValue?.('top')); assert.ok(Number.isFinite(top) && top >= 36, `placed under the button (top ${top})`);
});
