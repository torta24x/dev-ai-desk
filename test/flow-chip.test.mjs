// FLW-T51 [sev:high] Dev Desk T-0122: the Flow chip says which mode is in force, "Flow: Medium" or "Flow: Advanced L1" to "L3".
// Δ 2026-12-22 (T-0206): the chip names the Advanced level, four buttons. Owner: "Fable-only with timer : not needed , insted lets ahev 3 level in advance from current advance to 3rd level with fable only".
// Owner words (2026-12-13, verbatim): "advanced mode and normal mode of how the configuration is for the graph, where we use Fable or Sonnet ... explicitly specify on which mode we are right now in. We can switch back and forth."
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
  const sw = mountFlowSwitch({ document, el, call, schedule: () => () => {} });
  const chip = () => el.querySelector('.fswchip'); const btn = (f) => el.querySelector(`[data-flow="${f}"]`);
  const status = () => el.querySelector('[role="status"]');
  return { el, calls, sw, chip, btn, status };
}
const ANSWER = { flow: 'medium', canSwitch: true, pinned: false, mac: { flow: null } };

test('FLW-T51 the chip reads "Flow: Medium"; one click on L1 posts once and the chip reads "Flow: Advanced L1"', async () => {
  const m = mount({ ...ANSWER, models: MODELS }); await settle();
  assert.ok(m.chip(), 'chip with class fswchip'); assert.ok(m.chip().classList.contains('fswlabel'), 'keeps fswlabel');
  assert.equal(m.chip().textContent, 'Flow: Medium'); assert.equal(m.chip().dataset.flowNow, 'medium');
  await m.btn('advanced').click(); await settle();
  assert.deepEqual(m.calls.filter((c) => c[0] === 'POST'), [['POST', '/api/chainflow', { flow: 'advanced' }]]);
  assert.equal(m.chip().textContent, 'Flow: Advanced L1'); assert.equal(m.chip().dataset.flowNow, 'advanced');
  assert.equal(m.el.querySelectorAll('[data-flow]').length, 4, 'exactly four flow buttons'); // Δ 2026-12-22 (T-0206): Medium, L1, L2, L3 (FLW-T83)
});

test('FLW-T51 the chip title names the models per stage from the answer: build sonnet in medium, build opus in advanced, empty without models', async () => {
  const m = mount({ ...ANSWER, models: MODELS }); await settle();
  assert.ok(m.chip().title.includes('build sonnet'), m.chip().title);
  for (const w of ['plan fable', 'check ', 'test ', 'run ', 'review ', 'final ', 'rework ']) assert.ok(m.chip().title.includes(w), `title lacks ${w}: ${m.chip().title}`);
  await m.btn('advanced').click(); await settle();
  assert.ok(m.chip().title.includes('build opus'), m.chip().title);
  const none = mount(ANSWER); await settle(); assert.equal(none.chip().title, '');
});

test('FLW-T51 canSwitch false disables all four buttons and the chip is still drawn; the Mac words are unchanged', async () => {
  const m = mount({ ...ANSWER, canSwitch: false, models: MODELS, mac: { flow: 'medium', synced: true } }); await settle();
  for (const f of ['medium', 'advanced', 'advanced2', 'advanced3']) assert.equal(m.btn(f)?.disabled, true, f);
  assert.equal(m.chip().textContent, 'Flow: Medium'); assert.equal(m.status().textContent, 'Mac synced');
  const w = mount({ ...ANSWER, mac: { flow: 'advanced', synced: false } }); await settle(); assert.equal(w.status().textContent, 'Mac waiting');
  const n = mount(ANSWER); await settle(); assert.equal(n.status().textContent, 'Mac not reporting');
});

test('FLW-T51 flowswitch.css gives the chip and the pressed button a fill', () => {
  const css = readFileSync(join(ROOT, 'public/flowswitch.css'), 'utf8');
  const rule = (sel) => { const i = css.indexOf(sel); assert.ok(i >= 0, `css has ${sel}`); return css.slice(css.indexOf('{', i), css.indexOf('}', i)); };
  assert.match(rule('.fswchip'), /background\s*:/); assert.match(rule('button[aria-pressed="true"]'), /background\s*:/);
  for (const v of [...css.matchAll(/font-size\s*:\s*([^;}]+)/g)].map((m) => m[1])) assert.match(v, /var\(--fs-bump\)/, `font size ${v}`);
});

test('FLW-T51 F10 the chip title reads plan and context from the answer, not typed words', async () => {
  const models = { medium: { ...MODELS.medium, plan: 'zeta', context: 'omega' }, advanced: MODELS.advanced };
  const m = mount({ ...ANSWER, models }); await settle();
  assert.ok(m.chip().title.includes('plan zeta'), m.chip().title); assert.ok(m.chip().title.includes('context omega'), m.chip().title);
  assert.ok(!m.chip().title.includes('plan fable'), m.chip().title);
});
