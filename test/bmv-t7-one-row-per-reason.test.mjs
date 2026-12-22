// BMV-T7 [sev:high] Dev Desk T-0214: a refusal is written once, not every 30 seconds.
// Owner words (2026-12-22, verbatim): "major ambigity , there are 18 agnt running in activity but in barod there is only 1 task in review , are we failing to add task while wortking /retro"
// BMV-T7 s1 the same refusal over five rounds: one history row, the ticket's time does not move. s2 a new reason: one more.
// BMV-T7 s3 the agent goes quiet and comes back: still one row, the mark stays. s4 the mark goes when the ticket moves on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rig } from './fixtures/bmv/desk.mjs';

test('BMV-T7 s1 s2 one row for one reason; a new reason adds one', async (t) => {
  const g = await rig(t); const key = g.ticket({ prompt: null }); g.agent(`build ${key}`, { branch: 'work/one' }); g.round();
  const first = g.get(key); assert.equal(g.refusals(key).length, 1); assert.deepEqual([g.refusals(key)[0].who, g.refusals(key)[0].detail.code, g.refusals(key)[0].detail.reason], ['auto', 'no_prompt', 'Needs a prompt']); assert.ok(first.fields.autoMove.at); assert.equal(first.fields.autoMove.to, 'ready');
  for (let i = 0; i < 4; i++) g.round(); const after = g.get(key); assert.equal(after.updatedAt, first.updatedAt); assert.equal(after.history.length, first.history.length); assert.deepEqual(after.fields, first.fields);
  g.store.update(key, { prompt: 'Now it has one', fields: { repeatCheck: null }, name: 'Same words here', ownerWords: 'same words here' }, 'pat'); g.ticket({ name: 'Same words here', ownerWords: 'same words here' }); g.round(); g.round();
  assert.deepEqual(g.refusals(key).map((h) => h.detail.code), ['no_prompt', 'no_repeat_check']); assert.equal(g.mark(key).code, 'no_repeat_check');
});
test('BMV-T7 s3 active, quiet, active over six rounds: one row, and the mark stays stored', async (t) => {
  const g = await rig(t); const key = g.ticket({ prompt: null }); const id = g.agent(`build ${key}`, { branch: 'work/one' }); g.round(); const at = g.get(key).updatedAt;
  for (let i = 0; i < 6; i++) { g.setAgent(id, i % 2 ? 'active' : 'ended'); g.round(); assert.equal(g.mark(key)?.code, 'no_prompt', `round ${i + 1}`); } assert.equal(g.refusals(key).length, 1); assert.equal(g.get(key).updatedAt, at);
});
test('BMV-T7 s4 the mark goes when the move passes, and when a person takes the ticket out of Inbox and Ready', async (t) => {
  const g = await rig(t); const a = g.ticket({ prompt: null }); const b = g.ticket({ prompt: null }); const c = g.ticket(); g.agent(`build ${a}`, { branch: 'work/a' }); g.agent(`build ${b}`, { branch: 'work/b' }); g.round(); assert.ok(g.mark(a) && g.mark(b));
  g.store.update(a, { prompt: 'Now it has one' }, 'pat'); g.store.move(b, 'duplicate', 'pat', { duplicateOf: c }); g.round(); g.round();
  assert.equal(g.status(a), 'building'); assert.equal(g.mark(a), null); assert.equal(g.status(b), 'duplicate'); assert.equal(g.mark(b), null);
});
