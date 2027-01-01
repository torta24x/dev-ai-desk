// HND-T99 [sev:critical] Dev Desk T-0431 part B: at ready and in the look, a renewal that is going on is waited for, and the answer is asked once more; a renewal that does not end never turns into a dead sign-in.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 ready: probe says renewing, the engine settles with a wait of 150000 ms, asks again, goes on; still renewing = stop renewing with no TO_DEAD; a sign-in that is over and not renewing = to_dead as before.
// §2 the look (signinChecks): renewing is waited for the same way and asked again; still renewing = a FAIL check renewing, no to_dead, nothing touched.
// Mutants that turn it red: the wait of 150000 left out (§1, §2); renewing read as to_dead (§1 still renewing); the second probe left out (§1, §2).
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Stop } from '../src/handover-rest.mjs';
import { ready, signinChecks } from '../src/handover-signin.mjs';
import { noSignals, sent, world } from './helpers/renew-run-world.mjs';

const RENEWING = { verified: false, minutesLeft: null, signInEndsAt: null, code: 'renewing' }, GOOD = { verified: true, minutesLeft: 300, signInEndsAt: null, code: null };
const seq = (...answers) => { let i = 0; return async () => answers[Math.min(i++, answers.length - 1)]; };
const states = (w) => w.log.filter((x) => x[0] === 'state').map((x) => x[1]);

test('HND-T99 §1 ready: renewing is waited for, then asked again, and the switch goes on', async (t) => {
  noSignals(t); const w = world(t, { left: () => [], probeSlot: seq(RENEWING, GOOD) }); await ready(w.r); const at = w.log.map((x) => x[0]);
  assert.deepEqual(w.log.find((x) => x[0] === 'settle'), ['settle', { wait: 150000 }], 'one settle that waits 150 seconds'); assert.ok(at.indexOf('probe') < at.indexOf('settle') && at.indexOf('settle') < at.lastIndexOf('probe'), `probe, settle, probe: ${at}`);
  assert.ok(at.includes('useVerified'), 'the switch went on'); assert.deepEqual(states(w), ['SWITCHING', 'SWITCHED']); assert.deepEqual(sent, []);
});

test('HND-T99 §1 ready: still renewing = stop renewing, the state stays READY, never TO_DEAD', async (t) => {
  noSignals(t); const w = world(t, { left: () => [], probeSlot: seq(RENEWING, RENEWING) }); const err = await ready(w.r).then(() => null, (e) => e); assert.ok(err instanceof Stop, String(err)); assert.equal(err.stop, 'renewing');
  assert.ok(!states(w).includes('TO_DEAD')); assert.ok(states(w).every((s) => s === 'READY'), states(w).join()); assert.ok(!w.log.some((x) => x[0] === 'useVerified'), 'nothing was switched'); assert.equal(w.log.filter((x) => x[0] === 'probe').length, 2);
});

test('HND-T99 §1 ready: a sign-in that is over and is not renewing is to_dead, as before', async (t) => {
  noSignals(t); const w = world(t, { left: () => [], probeSlot: seq({ verified: false, minutesLeft: 0, signInEndsAt: null, code: 'token_expired' }) }); const err = await ready(w.r).then(() => null, (e) => e);
  assert.ok(err instanceof Stop); assert.equal(err.stop, 'to_dead'); assert.deepEqual(err.names, ['token_expired']); assert.deepEqual(states(w), ['TO_DEAD']); assert.ok(!w.log.some((x) => x[0] === 'settle'), 'no wait for a sign-in that nobody renews');
});

const look = (w, more = {}) => signinChecks({ accounts: { liveIs: () => true, saveLive: async () => assert.fail('nothing is filed while it is not clear'), use: async () => assert.fail('switched'), useVerified: async () => assert.fail('switched'), liveNow: async () => ({ verified: true }), ...w.r.accounts, ...more }, row: { from: 'alpha', to: 'beta' }, config: { liveMinLeftMin: 30 }, clear: false });

test('HND-T99 §2 the look: renewing is waited for and asked again; then the look goes on as before', async (t) => {
  const w = world(t, { left: () => [], probeSlot: seq(RENEWING, GOOD) }); const out = await look(w); assert.deepEqual(w.log.find((x) => x[0] === 'settle'), ['settle', { wait: 150000 }]); assert.equal(w.log.filter((x) => x[0] === 'probe').length, 2);
  assert.ok(!out.some((c) => ['renewing', 'to_dead', 'to_not_proven'].includes(c.code)), JSON.stringify(out.map((c) => c.code)));
});

test('HND-T99 §2 the look: still renewing = a FAIL check renewing, no to_dead, nothing touched', async (t) => {
  const w = world(t, { left: () => [], probeSlot: seq(RENEWING, RENEWING) }); const out = await look(w); const c = out.filter((x) => x.code === 'renewing'); assert.equal(c.length, 1, JSON.stringify(out.map((x) => x.code))); assert.equal(c[0].level, 'FAIL'); assert.equal(c[0].about, 'accounts');
  assert.ok(!out.some((x) => x.code === 'to_dead')); assert.ok(!w.log.some((x) => ['useVerified', 'saveLive'].includes(x[0])), 'nothing was touched'); assert.equal(w.log.filter((x) => x[0] === 'probe').length, 2);
  const plain = world(t, { left: () => [], probeSlot: seq({ verified: false, minutesLeft: 0, signInEndsAt: null, code: 'token_expired' }) }); const dead = await look(plain); assert.ok(dead.some((x) => x.code === 'to_dead' && x.level !== 'PASS'), 'a dead one is still dead'); assert.ok(!plain.log.some((x) => x[0] === 'settle'));
});
