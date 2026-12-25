// HND-T47 (T-0247) [sev:critical] The engine dies while it starts a session; the next engine neither starts it twice nor calls it started. (plan T35, check section 4)
// §1 dead before typing = started by the next · §2 dead after the text, before Enter = unknown, not typed again · §3 dead after Enter = done, not typed again
// §4 dead after Enter and claude is not up yet = no second start · §5 at each point, three more calls end with one claude at most
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumeBox, row, tell, U } from './fixtures/handover/resume-box.mjs';
import { starter } from './fixtures/handover/resume-names.mjs';

async function dead(t, where, o = {}) { const w = Object.assign(resumeBox(t), o); const s = row(w.b, 'alder', 1);
  assert.equal(await w.actUntil(where, () => starter(w, s).act()), 'crashed', 'the engine reached that point'); return { w, s }; }

test('HND-T47 §1 before typing: not_done, and the next call starts it once', async (t) => {
  const { w, s } = await dead(t, 'before'); assert.equal(await starter(w, s).probe(), 'not_done');
  assert.equal((await tell(() => starter(w, s).act())).code, 'fine'); assert.equal(w.typed.length, 1); assert.equal(w.live(U(1)).length, 1);
});
test('HND-T47 §2 after the text and before Enter: unknown, start_unknown, not one byte more', async (t) => {
  const { w, s } = await dead(t, 'text'); const line = w.line.get(s.pane); assert.ok(line); assert.equal(await starter(w, s).probe(), 'unknown');
  const r = await tell(() => starter(w, s).act()); assert.equal(r.code, 'start_unknown'); assert.match(r.text, /alder/); assert.equal(w.asked, 1); assert.equal(w.typed.length, 1);
  assert.equal(w.line.get(s.pane), line); assert.equal(w.live(U(1)).length, 0);
});
test('HND-T47 §3 after Enter: done, not typed again', async (t) => {
  const { w, s } = await dead(t, 'enter'); assert.equal(await starter(w, s).probe(), 'done');
  assert.equal((await tell(() => starter(w, s).act())).code, 'fine'); assert.equal(w.typed.length, 1); assert.equal(w.live(U(1)).length, 1);
});
test('HND-T47 §4 after Enter, a program in front and claude not up yet: not typed again', async (t) => {
  const { w, s } = await dead(t, 'enter', { startAfterSec: 20 }); w.front.set(s.pane, 'node'); assert.equal(await starter(w, s).probe(), 'unknown');
  await tell(() => starter(w, s).act()); assert.equal(w.typed.length, 1); await w.box.sleep(20_000); assert.equal(await starter(w, s).probe(), 'done'); assert.equal(w.live(U(1)).length, 1);
});
test('HND-T47 §5 three more calls after each crash: one claude at most, typed once at most', async (t) => {
  for (const where of ['before', 'text', 'enter']) {
    const { w, s } = await dead(t, where); for (let i = 0; i < 3; i++) await tell(() => starter(w, s).act());
    assert.equal(w.typed.length, 1, where); assert.equal(w.live(U(1)).length, where === 'text' ? 0 : 1, where);
  }
});
