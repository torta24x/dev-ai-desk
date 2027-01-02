// TOP-T7 [sev:high] Dev Desk T-0449 slice 1: a person who cannot change the flow sees the words only, and a view user sees nothing.
// Owner ask (2027-01-02, reading 3 of the lead): "the guard, the question before the change and who may change it stay as they are. A view user sees the word only."
// Contract C5: "`canSwitch` false (non-owner, pinned): `<span data-flow-chip data-flow-now>` with the same two word spans; no button, no menu, no `aria-haspopup`; pinned keeps `title="Set in config"` on `el`. GET fails: `el.hidden = true`, as today."
// Contract C5: "`#flowSw` keeps `data-change`: a view user sees nothing, as today". check-r1 R1: "Flow for a view user: cut. `#flowSw` keeps `data-change`."
// TOP-T7 s1 canSwitch false: a span, two word spans, no button, no menu, press and keys do nothing. s2 pinned keeps the title. s3 GET fails hides #flowSw. s4 data-change stays in index.html and viewer.js hides it.
// Mutant: a menu built for a non-owner (s1 red).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { flowBox, ANSWER, settle } from './helpers/top-flow.mjs';

test('TOP-T7 s1 canSwitch false: a span with the two word spans; no button, no menu, no aria-haspopup; presses and keys open nothing', async () => {
  const b = await flowBox({ first: { ...ANSWER, canSwitch: false, flow: 'advanced2' } }); const chip = b.chip();
  assert.ok(chip, 'data-flow-chip'); assert.equal(chip.tagName.toUpperCase(), 'SPAN'); assert.equal(chip.dataset.flowNow, 'advanced2'); assert.equal(chip.querySelector('.fl').textContent, 'Flow: Advanced L2'); assert.equal(chip.querySelector('.fs').textContent, 'Flow: L2');
  assert.equal(b.el.querySelectorAll('button').length, 0, 'no button'); assert.equal(chip.hasAttribute('aria-haspopup'), false); assert.equal(b.el.querySelectorAll('[aria-haspopup]').length, 0); assert.equal(b.el.querySelectorAll('[data-flow]').length, 0, 'no level row or button');
  await b.click(chip); await b.key(chip, 'Enter'); await b.key(chip, 'ArrowDown'); await b.key(chip, ' '); assert.equal(b.menu(), null, 'no menu'); assert.equal(b.posts().length, 0);
  assert.ok((chip.getAttribute('title') ?? chip.title).includes('build '), 'the models line stays on the word');
  const n = await flowBox({ first: { ...ANSWER, canSwitch: false, flow: 'medium', mac: { flow: 'medium', synced: true } }, onLevels: () => {} }); await n.click(n.chip()); assert.equal(n.menu(), null, 'onLevels does not give a non-owner a menu'); assert.equal(n.status(), null, 'C5: the Mac words stand in the menu row; a word with no menu carries none (open question to the lead: old page showed them to a non-owner)');
});

test('TOP-T7 s1b a desk that turns canSwitch off on a refresh takes the button away, and one that turns it on gives it', async () => {
  const b = await flowBox(); assert.ok(b.btn()); await b.click(b.btn()); b.state.get = { ...ANSWER, canSwitch: false }; await b.sw.refresh(); await settle(); assert.equal(b.el.querySelectorAll('button').length, 0); assert.equal(b.menu(), null, 'an open menu goes with the right');
  b.state.get = { ...ANSWER, canSwitch: true }; await b.sw.refresh(); await settle(); assert.ok(b.btn(), 'and comes back');
});

test('TOP-T7 s2 pinned keeps title "Set in config" on #flowSw; a switchable desk has none', async () => {
  const p = await flowBox({ first: { ...ANSWER, canSwitch: false, pinned: true } }); assert.equal(p.el.getAttribute('title') ?? p.el.title, 'Set in config'); assert.equal(p.el.querySelectorAll('button').length, 0);
  const q = await flowBox(); assert.equal((q.el.getAttribute('title') ?? q.el.title) || '', '');
});

test('TOP-T7 s3 the GET fails: #flowSw is hidden, as today', async () => {
  const b = await flowBox({ first: null }); assert.equal(b.el.hidden, true); b.state.get = ANSWER; await b.sw.refresh(); await settle(); assert.equal(b.el.hidden, false, 'it comes back with the answer');
});

test('TOP-T7 s4 #flowSw keeps data-change in index.html, and viewer.js still hides [data-change] for a view user', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'); assert.match(/<span[^>]*id="flowSw"[^>]*>/.exec(html)?.[0] ?? '', /\bdata-change\b/);
  const v = readFileSync(new URL('../public/viewer.js', import.meta.url), 'utf8'); assert.match(v, /const HIDDEN = \[[^\]]*'\[data-change\]'/);
});
