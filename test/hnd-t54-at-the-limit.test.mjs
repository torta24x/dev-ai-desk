// HND-T54 [sev:critical] Dev Desk T-0247: the account is at its limit, so no session can write notes. That is the likely reason to change.
// check.md 6: "--from-at-limit = no pause message, idle proof, snapshot + STATUS files as the packet, resume prompt points at the snapshot"
// Lead's ruling: only with it, helpers that rest are no reason to wait; they stand in the notes as stopped by the park.
// HND-T54 s1 no message before the exit, notes by the desk with the resting helper in them, only "Exit and stop tasks" is picked, all come back
// HND-T54 s2 a helper that still works is waited for, never cut; and without the option a resting helper is waited for too
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld, THREE } from './fixtures/handover/world-box.mjs';
import { cameBack, clean, closed, live, packetOf, ready, told } from './fixtures/handover/world-checks.mjs';

const withHelper = (helper) => THREE.map((s) => (s.name === 'ash' ? { ...s, helper } : s));
test('HND-T54 s1 at the limit', async (t) => {
  const w = await makeWorld(t, { sessions: withHelper('resting'), limit: true }); const stop = await w.start({ fromAtLimit: true }); ready(w, stop); assert.equal(stop.options.fromAtLimit, true);
  assert.equal(w.told.length, 0, 'no message to a session that cannot answer'); assert.equal(w.pressed.filter((p) => p.paste).length, 0); assert.deepEqual(w.picks, ['Exit and stop tasks']);
  for (const n of ['oak', 'ash', 'elm']) { const p = packetOf(stop, n); assert.match(p, new RegExp(`^# HANDOVER PACKET ${stop.run.id} ${n}\n`)); assert.match(p, /Made by the desk/); assert.match(p, new RegExp(`## END ${stop.run.id}\\s*$`)); }
  assert.match(packetOf(stop, 'ash'), /^a1111111111111111 \| count the pears \|.*restart: check/m, 'the helper is listed'); assert.match(packetOf(stop, 'ash'), /stopped by the park/, 'and why it stopped');
  const v = await w.continue(); cameBack(w, v, { account: 'beryl' }); closed(w, v, { flow: 'advanced3', account: 'beryl' }); assert.equal(w.count('pause'), 0); assert.ok(v.progress.every((p) => p.packet === 'desk'));
  for (const m of w.told) assert.match(m.text, /The desk made this packet, because you wrote none/);
});
test('HND-T54 s2 a helper that works', async (t) => {
  const w = await makeWorld(t, { sessions: withHelper('working'), limit: true }); const before = live(w); const v = await w.start({ fromAtLimit: true });
  assert.ok(w.up('ash'), `it is never cut: ${told(v)}`); assert.deepEqual(w.picks, []); assert.equal(live(w), before); assert.ok(!v.run.closedAt && v.waiting, told(v)); assert.match(v.waiting.code, /helper_running|turn_running|session_moved/); assert.ok(v.waiting.names.includes('ash')); clean(w);
});
test('HND-T54 s2 a resting helper without the option', async (t) => {
  const w = await makeWorld(t, { sessions: withHelper('resting') }); w.mute.add('ash pause'); const v = await w.start(); assert.equal(w.exits.length, 0, 'nobody leaves while its notes are missing'); assert.deepEqual(w.picks, []); assert.ok(v.waiting, told(v)); assert.ok(v.waiting.names.includes('ash'), told(v)); clean(w);
});
