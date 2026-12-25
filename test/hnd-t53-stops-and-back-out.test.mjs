// HND-T53 [sev:critical] Dev Desk T-0247: a run that does not go on. Before the first exit nothing is lost; after it, back out brings the sessions back.
// Plan 1: "Side states: ABORTED (allowed only before the first exit) ... BACKED_OUT" ; the owner's fear: a session back without context, or both accounts locked out.
// HND-T53 s1 every stop before the first exit: all sessions run on, the live sign-in is untouched byte for byte
// HND-T53 s2 abort: the cancel text goes once to each session that was told, and to no other; the HOLD is gone; also when the engine is killed in the middle of it
// HND-T53 s3 after some exits: abort is too late, back out starts the ended ones again under the old account, each once, and tells the others to carry on
// HND-T53 s4 back out from the owner step: nothing was switched, every session is back under the old account and the flow word is as before
// HND-T53 s5 a real run is refused with proof_not_set while the proof lock is not set or its folder is missing: nothing is touched; a dry run still works and says SKIP
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { makeWorld, THREE, TWO } from './fixtures/handover/world-box.mjs';
import { cameBack, clean, closed, live, ready, told, waits } from './fixtures/handover/world-checks.mjs';

const untouched = (w, before, what) => { assert.ok(w.allUp(), `${what}: every session runs`); assert.equal(live(w), before, `${what}: the live sign-in is untouched`); assert.equal(w.exits.length, 0, what); assert.equal(w.opens.length, 0, what); assert.equal(w.liveAccount(), 'amber'); assert.equal(w.flow(), 'advanced2', what); clean(w, what); };
const box = (w, name, text) => { w.sessions.get(name).box = text; };
// what happens in the world -> the codes that may be said, and whether a session was told before
const STOPS = [
  ['a stray Claude', (w) => { w.stray({ renew: false }); }, ['stray_claude'], 0],
  ['the other account is dead', (w) => { w.dead.add('beryl'); }, ['to_dead', 'to_not_proven'], 0],
  ['the other name holds the same account', (w) => { w.putSlot('amber', 1, { slot: 'beryl' }); delete w.newest.beryl; /* that account is gone from this world */ w.newest.amber = w.liveToken(); w.dead.delete('tok-amber-1'); }, ['same_account', 'to_mismatch'], 0],
  ['from is not the live account', (w) => { w.putSlot('amber', 2); w.login('beryl'); }, ['from_not_live'], 0],
  ['a start flag cannot be written down', () => {}, ['args_hidden'], 0, null, [TWO[0], { ...TWO[1], args: ['--append-system-prompt', 'be kind to pears'] }]],
  ['no notes come', (w) => { w.mute.add('elm pause'); }, ['packet_missing'], 1],
  ['text stands in a box', (w) => { box(w, 'elm', 'half a thought'); }, ['pause_not_delivered'], 1, (w) => box(w, 'elm', '')],
];
for (const [what, make, codes, sent, tidy, sessions = TWO] of STOPS) test(`HND-T53 s1 ${what}`, async (t) => {
  const w = await makeWorld(t, { sessions }); make(w); const before = live(w); const account = w.liveAccount(); const v = await w.start();
  if (v.run.closedAt) { assert.equal(v.run.state, 'ABORTED', told(v)); assert.equal(w.hold(), false); } else waits(v, null, what);
  const said = [v.waiting?.code, v.run.failed, ...v.checks.filter((c) => c.level === 'FAIL' || c.level === 'WAIT').map((c) => c.code)].filter(Boolean); if (codes) assert.ok(codes.some((c) => said.includes(c)), `${said} is not ${codes}`); else assert.ok(said.length);
  assert.equal(live(w), before, 'the live sign-in is untouched'); assert.equal(w.liveAccount(), account); assert.ok(w.allUp()); assert.equal(w.exits.length + w.opens.length, 0); assert.equal(w.flow(), 'advanced2'); if (!sent) assert.equal(w.told.length, 0, 'nobody was told anything');
  tidy?.(w); if (!v.run.closedAt) { const end = await w.abort(); assert.equal(end.run.state, 'ABORTED', told(end)); assert.equal(w.hold(), false); assert.deepEqual(w.told.filter((m) => m.kind === 'cancel').map((m) => m.name).sort(), [...new Set(w.told.filter((m) => m.kind === 'pause').map((m) => m.name))].sort()); }
  assert.equal(live(w), before); clean(w, what);
});

test('HND-T53 s2 abort tells each session once', async (t) => {
  const w = await makeWorld(t); const before = live(w); w.mute.add('elm pause'); const v = await w.start(); waits(v, 'packet_missing'); assert.equal(w.count('pause'), 3); assert.ok(w.hold()); assert.ok(v.actions.includes('abort')); assert.ok(!v.actions.includes('back_out'));
  const end = await w.abort(); assert.equal(end.run.state, 'ABORTED', told(end)); assert.equal(w.hold(), false); assert.deepEqual(w.told.filter((m) => m.kind === 'cancel').map((m) => m.name).sort(), ['ash', 'elm', 'oak']); assert.ok(end.progress.every((p) => p.state === 'cancelled')); untouched(w, before, 'abort');
  const again = await w.start(); assert.equal(again.run.kind, 'real', 'the next run can begin'); assert.notEqual(again.run.id, end.run.id);
});
test('HND-T53 s2 abort, and the engine is killed in the middle of it', async (t) => {
  const w = await makeWorld(t); const before = live(w); w.mute.add('elm pause'); await w.start(); let n = 0; w.onTold = (m) => { if (m.kind === 'cancel' && ++n === 2) { w.child.kill('SIGKILL'); } };
  let end = await w.abort(); assert.equal(w.crashes, 1); if (!end.run.closedAt) end = await w.continue(); assert.equal(end.run.state, 'ABORTED', told(end)); for (const x of ['oak', 'ash', 'elm']) assert.equal(w.told.filter((m) => m.kind === 'cancel' && m.name === x).length, 1, x); assert.equal(w.hold(), false); untouched(w, before, 'abort');
});
test('HND-T53 s3 one session does not leave', async (t) => {
  const w = await makeWorld(t); w.refuseExit.add('ash'); const before = live(w); const v = await w.start(); waits(v); assert.equal(v.run.state, 'PARK_STUCK', told(v)); assert.deepEqual(w.exits, ['oak']); assert.deepEqual(v.waiting.names, ['ash']); assert.ok(w.up('ash') && w.up('elm')); assert.ok(!v.actions.includes('abort'));
  await assert.rejects(w.abort(), (e) => e.code === 'too_late'); assert.equal(live(w), before);
  w.hand('ash', 'Esc'); const end = await w.backOut(); cameBack(w, end, { account: 'amber', only: ['oak'] }); assert.equal(end.run.state, 'BACKED_OUT', told(end)); closed(w, end, { state: 'BACKED_OUT', flow: 'advanced2', account: 'amber' });
  assert.deepEqual(w.told.filter((m) => m.kind === 'cancel').map((m) => m.name).sort(), ['ash', 'elm'], 'the ones that never left are told to carry on'); assert.equal(live(w), before);
});
test('HND-T53 s3 the stuck one can also be tried again', async (t) => {
  const w = await makeWorld(t); w.refuseExit.add('ash'); await w.start(); w.hand('ash', 'Esc'); w.refuseExit.clear(); ready(w, await w.continue()); const v = await w.continue(); cameBack(w, v, { account: 'beryl' }); closed(w, v, { flow: 'advanced3', account: 'beryl' }); assert.equal(w.count('pause'), 3);
});
test('HND-T53 s4 back out from the owner step', async (t) => {
  const w = await makeWorld(t, { sessions: THREE }); const before = live(w); ready(w, await w.start()); const end = await w.backOut(); assert.equal(live(w), before);
  cameBack(w, end, { account: 'amber' }); closed(w, end, { state: 'BACKED_OUT', flow: 'advanced2', account: 'amber' }); assert.equal(w.count('cancel'), 0); assert.ok(w.opens.every((o) => o.flow === 'advanced2')); for (const m of w.told.filter((x) => x.kind === 'resume')) assert.match(m.text, /Account now: amber\. Flow in force: advanced2\./);
  assert.ok(existsSync(end.run.dir), 'its folder stays');
});
for (const [what, lock] of [['is not set', () => null], ['has no folder', (w) => `${w.home}/not-there/proof.lock`]]) test(`HND-T53 s5 the proof lock ${what}`, async (t) => {
  const w = await makeWorld(t, { sessions: TWO }); w.config.proofLock = lock(w); const before = live(w), slot = w.slotToken('amber'); let v = null, code = null;
  try { v = await w.start(); } catch (e) { code = e.code; assert.ok(e.reason, 'it says what to do'); } // at the door, or as the end of the look
  if (v) { assert.equal(v.run.state, 'ABORTED', told(v)); code = v.run.failed; } assert.equal(code, 'proof_not_set', v && told(v));
  assert.equal(w.told.length, 0); assert.equal(w.pressed.length, 0, 'not one key'); assert.equal(w.hold(), false); assert.equal(w.slotToken('amber'), slot, 'no sign-in is filed'); untouched(w, before, what);
  const dry = await w.start({ dryRun: true }); assert.equal(dry.run.state, 'CLOSED', told(dry)); assert.notEqual(dry.run.result, 'FAIL', told(dry)); const c = dry.checks.find((x) => x.about === 'proof'); assert.equal(c?.level, 'SKIP', told(dry)); assert.equal(w.pressed.length, 0); untouched(w, before, what);
});
