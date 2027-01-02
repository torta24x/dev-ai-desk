// FLW-T51 [sev:high] Dev Desk T-0122: the Flow chip says which mode is in force, "Flow: Medium" or "Flow: Advanced L1" to "L3".
// Δ 2026-12-22 (T-0206): the chip names the Advanced level, four buttons. Owner: "Fable-only with timer : not needed , insted lets ahev 3 level in advance from current advance to 3rd level with fable only".
// Owner words (2026-12-13, verbatim): "advanced mode and normal mode of how the configuration is for the graph, where we use Fable or Sonnet ... explicitly specify on which mode we are right now in. We can switch back and forth."
// Δ 2027-01-02 (T-0449, C5): the chip is the one button [data-flow-chip] with .fl "Flow: Advanced L1"; the level buttons are rows of its menu (aria-checked); canSwitch false = a span with the words, no button. The class names fswlabel and fswchip are not in C5: not asserted.
// FLW-T51 §1 chip text and dataset follow the flow, one POST on a switch.
// FLW-T51 §2 chip title lists the models per stage when the answer carries them.
// FLW-T51 §3 canSwitch false disables every button and the chip stays; Mac words unchanged.
// FLW-T51 §4 flowswitch.css fills the chip and the pressed button.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PINNED_SITE } from './fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import { mountFlowSwitch } from '../public/flowswitch.js';
import { stageModels } from '../src/chain-flow.mjs';
globalThis.DeskSite = PINNED_SITE; // as index.html does with the board answer of our desk

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const settle = () => new Promise((r) => setTimeout(r, 10));
const MODELS = { medium: stageModels('medium'), advanced: stageModels('advanced') };

function mount(first) {
  const document = makeDocument(); const el = document.createElement('span'); document.body.append(el);
  const calls = []; const state = { get: first };
  const call = async (method, path, body) => { calls.push([method, path, body]); if (method === 'GET') return state.get; state.get = { ...state.get, flow: body.flow }; return state.get; };
  const sw = mountFlowSwitch({ document, el, call, schedule: () => () => {}, overlay: { open() {}, forget() {} } });
  const node = () => el.querySelector('[data-flow-chip]'); const chip = () => ({ get textContent() { return node().querySelector('.fl').textContent; }, dataset: node().dataset, get title() { return node().getAttribute('title') ?? node().title; } });
  const menu = () => document.getElementById('flowMenu'); const open = async () => { if (!menu() && node().tagName.toUpperCase() === 'BUTTON') { await node().click(); await settle(); } };
  const btn = (f) => menu()?.querySelector(`[data-flow="${f}"]`);
  const status = () => menu()?.querySelector('[role="status"]') ?? el.querySelector('[role="status"]');
  return { el, calls, sw, chip, btn, status, open, menu };
}
const ANSWER = { flow: 'medium', canSwitch: true, pinned: false, mac: { flow: null } };

test('FLW-T51 the chip reads "Flow: Medium"; one click on L1 posts once and the chip reads "Flow: Advanced L1"', async () => {
  const m = mount({ ...ANSWER, models: MODELS }); await settle();
  assert.ok(m.chip(), 'the chip button');
  assert.equal(m.chip().textContent, 'Flow: Medium'); assert.equal(m.chip().dataset.flowNow, 'medium');
  await m.open(); await m.btn('advanced').click(); await settle();
  assert.deepEqual(m.calls.filter((c) => c[0] === 'POST'), [['POST', '/api/chainflow', { flow: 'advanced' }]]);
  assert.equal(m.chip().textContent, 'Flow: Advanced L1'); assert.equal(m.chip().dataset.flowNow, 'advanced');
  await m.open(); assert.equal(m.menu().querySelectorAll('[data-flow]').length, 4, 'exactly four flow rows'); // Δ 2026-12-22 (T-0206): Medium, L1, L2, L3 (FLW-T83)
});

test('FLW-T51 the chip title names the models per stage from the answer: build sonnet in medium, build opus in advanced, empty without models', async () => {
  const m = mount({ ...ANSWER, models: MODELS }); await settle();
  assert.ok(m.chip().title.includes('build sonnet'), m.chip().title);
  for (const w of ['plan fable', 'check ', 'test ', 'run ', 'review ', 'final ', 'rework ']) assert.ok(m.chip().title.includes(w), `title lacks ${w}: ${m.chip().title}`);
  await m.open(); await m.btn('advanced').click(); await settle();
  assert.ok(m.chip().title.includes('build opus'), m.chip().title);
  const none = mount(ANSWER); await settle(); assert.equal(none.chip().title, '');
});

test('FLW-T51 canSwitch false gives no button (was: all four disabled) and the chip word is still drawn; the Mac words are unchanged', async () => {
  const m = mount({ ...ANSWER, canSwitch: false, models: MODELS, mac: { flow: 'medium', synced: true } }); await settle();
  assert.equal(m.el.querySelectorAll('button').length, 0, 'no level button for a person who cannot switch'); assert.equal(m.menu(), null);
  assert.equal(m.chip().textContent, 'Flow: Medium'); assert.equal(m.status(), null, 'C5: no menu, so no Mac word for a person who cannot switch (open question to the lead)');
  const w = mount({ ...ANSWER, mac: { flow: 'advanced', synced: false } }); await settle(); await w.open(); assert.equal(w.status().textContent, 'Mac waiting');
  const n = mount(ANSWER); await settle(); await n.open(); assert.equal(n.status().textContent, 'Mac not reporting');
});

test('FLW-T51 flowswitch.css gives the chip and the checked row a fill', () => {
  const css = readFileSync(join(ROOT, 'public/flowswitch.css'), 'utf8');
  const rule = (sel) => { const i = css.indexOf(sel); assert.ok(i >= 0, `css has ${sel}`); return css.slice(css.indexOf('{', i), css.indexOf('}', i)); };
  // T-0449 C5 names no class: the button keeps the class .fswchip, so the fill is read from it. The pressed button is the checked row: its mark (ui.css, #flowMenu) is a bold word and a filled dot, not a background.
  assert.match(rule('.fswchip'), /background\s*:/);
  const ui = readFileSync(join(ROOT, 'public/ui.css'), 'utf8'); assert.match(ui.slice(ui.indexOf('#flowMenu button[aria-checked="true"]{')), /^#flowMenu button\[aria-checked="true"\]\{[^}]*font-weight\s*:\s*[6-9]00/); assert.match(ui.slice(ui.indexOf('#flowMenu button[aria-checked="true"]::before{')), /^[^}]*background\s*:/);
  for (const v of [...css.matchAll(/font-size\s*:\s*([^;}]+)/g)].map((m) => m[1])) assert.match(v, /var\(--fs-bump\)/, `font size ${v}`);
});

test('FLW-T51 F10 the chip title reads plan and context from the answer, not typed words', async () => {
  const models = { medium: { ...MODELS.medium, plan: 'zeta', context: 'omega' }, advanced: MODELS.advanced };
  const m = mount({ ...ANSWER, models }); await settle();
  assert.ok(m.chip().title.includes('plan zeta'), m.chip().title); assert.ok(m.chip().title.includes('context omega'), m.chip().title);
  assert.ok(!m.chip().title.includes('plan fable'), m.chip().title);
});
