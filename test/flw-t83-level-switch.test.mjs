// FLW-T83 [sev:high] Dev Desk T-0206: the header switch offers Medium, L1, L2, L3; one click sets it (public/flowswitch.js, fake DOM).
// Owner words (2026-12-22 08:30, verbatim): "Dev Desk flow switch: Fable-only with timer : not needed , insted lets ahev 3 level
// in advance from current advance to 3rd level with fable only and then deploy"
// §1 four buttons: order, text, aria-label, data-flow, the one in force pressed; the chip names the level and its models.
// §2 one click = one POST and nothing asked: no input, no Start, no question.
// §3 the pressed button sends nothing.
// §4 canSwitch false disables all four; the chip stays.
// §5 flowswitch.css has no hours or question rules; font sizes ride on --fs-bump.
// §6 one timer only, stopped by destroy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import { mountFlowSwitch } from '../public/flowswitch.js';
import { allStageModels } from '../public/chainflow.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };
const BUTTONS = [['medium', 'Medium', null, 'Flow: Medium'], ['advanced', 'L1', 'Advanced level 1', 'Flow: Advanced L1'], ['advanced2', 'L2', 'Advanced level 2', 'Flow: Advanced L2'], ['advanced3', 'L3', 'Advanced level 3', 'Flow: Advanced L3']];
async function mount(flow, extra = {}) {
  const document = makeDocument(); const el = document.createElement('span'); document.body.append(el);
  let answer = { flow, canSwitch: true, pinned: false, mac: { flow: null }, models: allStageModels(), ...extra }; const posts = [];
  const call = async (method, path, body) => { if (method === 'POST') { posts.push([path, body]); answer = { ...answer, flow: body.flow }; } return answer; };
  const timers = []; let stopped = 0; const schedule = (fn, ms) => { timers.push(ms); return () => { stopped++; }; };
  const sw = mountFlowSwitch({ document, el, call, schedule }); await settle();
  return { el, posts, timers, sw, stopped: () => stopped, btns: () => el.querySelectorAll('[data-flow]'), btn: (f) => el.querySelector(`[data-flow="${f}"]`), chip: () => el.querySelector('.fswchip'),
    pressed: () => el.querySelectorAll('[aria-pressed="true"]').map((b) => b.dataset.flow) };
}

test('FLW-T83 §1 four buttons and a chip that names the level', async () => {
  for (const [flow, , , chip] of BUTTONS) {
    const m = await mount(flow);
    assert.deepEqual(m.btns().map((b) => [b.dataset.flow, b.textContent, b.getAttribute('aria-label')]), BUTTONS.map((b) => b.slice(0, 3)));
    assert.equal(m.el.querySelectorAll('button').length, 4, 'no other button');
    assert.deepEqual(m.pressed(), [flow]); assert.equal(m.chip().textContent, chip); assert.equal(m.chip().dataset.flowNow, flow);
  }
  const l2 = await mount('advanced2'); for (const w of ['review fable', 'final fable', 'context fable', 'build opus', 'test sonnet', 'run haiku']) assert.ok(l2.chip().title.includes(w), `${w} in ${l2.chip().title}`); // Δ 2026-12-29 (T-0390, owner: "use more of Sonnet and Haiku, especially for testing")
  assert.equal((await mount('zzz')).chip().textContent, 'Flow: Medium', 'an unknown word keeps the old fallback');
});

test('FLW-T83 §2 one click on each button is one POST, nothing asked', async () => {
  const m = await mount('advanced'); const want = [];
  for (const [flow, , , chip] of [BUTTONS[3], BUTTONS[1], BUTTONS[2], BUTTONS[0]]) {
    await m.btn(flow).click(); await settle(); want.push(['/api/chainflow', { flow }]);
    assert.deepEqual(m.posts, want, flow); assert.equal(m.chip().textContent, chip); assert.deepEqual(m.pressed(), [flow]);
    assert.equal(m.el.querySelectorAll('input').length, 0); assert.equal(m.el.querySelectorAll('[role="group"]').length, 0); assert.equal(m.el.querySelectorAll('[aria-expanded]').length, 0);
    assert.doesNotMatch(m.el.textContent, /Start|End|early|Yes|Fable|\dh/);
  }
});

test('FLW-T83 §3 the pressed button sends nothing', async () => {
  for (const [flow] of BUTTONS) { const m = await mount(flow); await m.btn(flow).click(); await settle(); assert.deepEqual(m.posts, [], flow); }
});

test('FLW-T83 §4 a person who cannot switch sees all four disabled and the chip', async () => {
  const m = await mount('advanced3', { canSwitch: false });
  assert.deepEqual(m.btns().map((b) => b.disabled), [true, true, true, true]); assert.equal(m.chip().textContent, 'Flow: Advanced L3');
  assert.deepEqual((await mount('advanced3')).btns().map((b) => Boolean(b.disabled)), [false, false, false, false]);
});

test('FLW-T83 §5 the css has no hours box and no question', () => {
  const css = readFileSync(join(ROOT, 'public', 'flowswitch.css'), 'utf8');
  assert.doesNotMatch(css, /fswhours|fswhrs|fswconfirm/);
  const sizes = css.match(/font-size\s*:[^;}]+/g) ?? []; assert.ok(sizes.length > 0);
  for (const s of sizes) assert.match(s, /calc\([^)]*var\(--fs-bump\)\)/, s);
});

test('FLW-T83 §6 one refresh timer, no countdown; destroy stops it', async () => {
  const m = await mount('advanced3', { until: 1, leftMs: 5000 }); // an old answer with time in it starts nothing
  assert.deepEqual(m.timers, [30000]); assert.equal(m.stopped(), 0);
  m.sw.destroy(); assert.equal(m.stopped(), 1);
});
