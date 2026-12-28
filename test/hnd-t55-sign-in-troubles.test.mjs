// HND-T55 [sev:critical] Dev Desk T-0247: what can go wrong with the sign-ins once every session is parked. No trouble may end with a session lost or both accounts locked out.
// Owner words (verbatim): "let us know exactly the process to follow to change the account"
// HND-T55 s1 the new account is dead at continue: nothing is switched; signed in again it goes on, or back out works
// HND-T55 s2 another account is live after the switch: no session starts under it; the old one is put back; no sign-in is lost
// HND-T55 s3 both are dead: a sign-in by hand and "continue with the live one" bring every session back
// HND-T55 s4 a Claude that starts while the run waits for the owner is seen, nothing is switched, and the sign-in it renewed is saved again
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld } from './fixtures/handover/world-box.mjs';
import { cameBack, clean, closed, live, ready, told, waits } from './fixtures/handover/world-checks.mjs';

const parked = async (t, o) => { const w = await makeWorld(t, o); ready(w, await w.start()); return w; };
test('HND-T55 s1 the new account is dead, then signed in again', async (t) => {
  const w = await parked(t); const before = live(w); w.dead.add('beryl'); const v = await w.continue(); waits(v, 'to_dead'); assert.equal(v.run.state, 'TO_DEAD', told(v)); assert.equal(live(w), before, 'the old one stays live'); assert.ok(w.noneUp()); assert.equal(w.flow(), 'advanced2'); assert.ok(w.hold()); assert.ok(v.actions.includes('continue') && v.actions.includes('back_out'));
  const same = await w.continue(); waits(same, 'to_dead'); w.dead.delete('beryl'); w.dead.add('tok-beryl-1'); w.putSlot('beryl', 2); const end = await w.continue(); cameBack(w, end, { account: 'beryl' }); closed(w, end, { flow: 'advanced3', account: 'beryl' });
});
test('HND-T55 s1 the new account is dead, then back out', async (t) => {
  const w = await parked(t); const before = live(w); w.dead.add('beryl'); await w.continue(); const end = await w.backOut(); cameBack(w, end, { account: 'amber' }); closed(w, end, { state: 'BACKED_OUT', flow: 'advanced2', account: 'amber' }); assert.equal(live(w), before);
});
test('HND-T55 s2 the wrong account after the switch', async (t) => {
  const w = await parked(t); const amber = w.liveToken(); let done = false; w.onExec = () => { if (!done && w.liveAccount() === 'beryl') { done = true; w.login('coral'); } };
  const v = await w.continue(); assert.ok(done, 'the account was switched once'); waits(v, ['switch_failed', 'wrong_live', 'stray_claude']); assert.equal(w.opens.length, 0, 'no session starts under a wrong account'); assert.equal(w.liveAccount(), 'amber', `the old one is live again: ${told(v)}`); assert.equal(w.liveToken(), amber); assert.equal(w.flow(), 'advanced2'); clean(w);
  const end = await w.continue(); cameBack(w, end, { account: 'beryl' }); closed(w, end, { flow: 'advanced3', account: 'beryl' });
});
test('HND-T55 s3 both are dead', async (t) => {
  const w = await parked(t); w.dead.add('beryl'); w.dead.add('amber'); const v = await w.continue(); waits(v, ['no_way_back', 'to_dead']); assert.ok(v.actions.includes('continue_as_live'), told(v)); assert.ok(w.noneUp());
  const no = await w.continue({ asLive: true }); waits(no, 'as_live_unproven'); assert.equal(w.opens.length, 0, 'nothing starts under a dead account');
  w.login('coral'); const end = await w.continue({ asLive: true }); cameBack(w, end, { account: 'coral' }); closed(w, end, { flow: 'advanced3', account: 'coral' }); assert.equal(end.options.asLive, true); assert.doesNotMatch(w.told.at(-1).text, /Account now: beryl/, 'the sessions are not told a wrong account');
});
test('HND-T55 s4 a Claude starts while the run waits', async (t) => {
  const w = await parked(t); const stop = w.stray({ renew: true }), newest = w.liveToken(); assert.notEqual(w.slotToken('amber'), newest, 'the saved sign-in is old now');
  const v = await w.continue(); waits(v, 'stray_claude'); assert.equal(w.liveAccount(), 'amber', 'nothing is switched while a Claude runs'); assert.equal(w.opens.length, 0); assert.ok(w.hold()); stop();
  const end = await w.continue(); cameBack(w, end, { account: 'beryl' }); closed(w, end, { flow: 'advanced3', account: 'beryl' }); assert.equal(w.slotToken('amber'), newest, 'the renewed sign-in is saved again, so the way back works');
  await w.back(); const home = await w.continue(); cameBack(w, home, { account: 'amber', from: 3 }); closed(w, home, { flow: 'advanced2', account: 'amber' });
});
test('HND-T55 s4 it came and went, and nobody saw it', async (t) => {
  const w = await parked(t); w.stray({ renew: true })(); const newest = w.liveToken(); const end = await w.continue(); cameBack(w, end, { account: 'beryl' }); closed(w, end, { flow: 'advanced3', account: 'beryl' }); assert.equal(w.slotToken('amber'), newest);
});
test('HND-T55 s4 a Claude starts right after the switch', async (t) => {
  const w = await parked(t); let stop = null; w.onExec = () => { if (!stop && w.flow() === 'advanced3') stop = w.stray({ renew: false }); }; // the proof of the switch is over, no session is started yet
  const v = await w.continue(); assert.ok(stop); waits(v, 'stray_claude'); assert.equal(w.opens.length, 0, `no session starts beside it: ${told(v)}`); stop();
  const end = await w.continue(); cameBack(w, end, { account: 'beryl' }); closed(w, end, { flow: 'advanced3', account: 'beryl' });
});
