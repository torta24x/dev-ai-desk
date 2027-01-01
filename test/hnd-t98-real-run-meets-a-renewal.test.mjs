// HND-T98 [sev:critical] Dev Desk T-0431 part B: a real run that meets a renewal waits for it, never signals it, never starts one, and tries its switch again after it.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 (acceptance 5) zeroClaude: every Claude that is left belongs to a renewal = it waits and says renewing, goes on when they are gone, stops with renewing after strayWaitMin; a renewal pid beside another Claude = still a stray.
// §2 no process is signalled, and startRenewal is never called (the engine files and never starts). §3 put() in the swap: code renewing is tried again, with a settle before the next try.
// Mutants that turn it red: a kill of a renewal pid (§2); renewing treated as a fault in put (§3); every left pid taken for a renewal's (§1 mixed).
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Stop, zeroClaude } from '../src/handover-rest.mjs';
import { swap } from '../src/handover-signin.mjs';
import { OTHER_PID, RENEW_PID, lefts, noSignals, sent, world } from './helpers/renew-run-world.mjs';

test('HND-T98 §1 only renewals are left: it waits, says renewing, goes on when they are gone', async (t) => {
  noSignals(t); const w = world(t, { left: (now) => (now < 20_000 ? lefts(RENEW_PID) : []) }); await zeroClaude(w.r);
  assert.ok(w.log.some((x) => x[0] === 'wait' && x[1] === 'renewing'), JSON.stringify(w.log)); assert.ok(!w.log.some((x) => x[0] === 'wait' && x[1] === 'stray_claude')); assert.equal(w.log.at(-1)[0], 'goOn'); assert.deepEqual(sent, [], 'nothing was signalled');
});

test('HND-T98 §1 a renewal that never ends: stop renewing after strayWaitMin, nobody signalled', async (t) => {
  noSignals(t); const w = world(t, { left: () => lefts(RENEW_PID) }); const err = await zeroClaude(w.r).then(() => null, (e) => e); assert.ok(err instanceof Stop, String(err)); assert.equal(err.stop, 'renewing'); assert.ok(w.now() >= 120_000, `waited ${w.now()} ms`); assert.ok(w.now() < 200_000);
  assert.deepEqual(sent, []); assert.ok(!w.log.some((x) => x[0] === 'goOn'));
});

test('HND-T98 §1 a renewal beside another Claude: that Claude is a stray, as before', async (t) => {
  noSignals(t); const w = world(t, { left: () => lefts(RENEW_PID, OTHER_PID) }); const err = await zeroClaude(w.r).then(() => null, (e) => e); assert.ok(err instanceof Stop); assert.equal(err.stop, 'stray_claude'); assert.ok(w.log.some((x) => x[0] === 'wait' && x[1] === 'stray_claude'));
  const only = world(t, { left: () => lefts(OTHER_PID), renewals: () => [] }); const e2 = await zeroClaude(only.r).then(() => null, (e) => e); assert.equal(e2?.stop, 'stray_claude'); assert.deepEqual(sent, []);
});

test('HND-T98 §3 the switch: renewing is tried again, with a settle before the next try', async (t) => {
  noSignals(t); let n = 0; const w = world(t, { left: () => [], useVerified: async () => { n += 1; if (n === 1) throw Object.assign(new Error('b is being renewed now; nothing was changed'), { code: 'renewing', reason: 'Try again in a minute.' }); return { verified: true }; } });
  await swap(w.r); assert.equal(n, 2, 'the same switch, twice'); const at = w.log.map((x) => x[0]); const first = at.indexOf('useVerified'), second = at.lastIndexOf('useVerified'); assert.ok(first < second); assert.ok(at.slice(first, second).includes('settle'), `a settle between the tries: ${at}`);
  assert.deepEqual(w.log.filter((x) => x[0] === 'state').map((x) => x[1]), ['SWITCHING', 'SWITCHED'], 'no TO_DEAD, no SWITCH_FAILED'); assert.deepEqual(sent, []);
});

test('HND-T98 §3 renewing that does not pass: the run stops with save_failed, never as a dead sign-in', async (t) => {
  noSignals(t); const w = world(t, { left: () => [], useVerified: async () => { throw Object.assign(new Error('renewing'), { code: 'renewing', reason: 'Try again in a minute.' }); } }); const err = await swap(w.r).then(() => null, (e) => e);
  assert.ok(err instanceof Stop, String(err)); assert.notEqual(err.stop, 'to_dead'); assert.ok(!w.log.some((x) => x[0] === 'state' && x[1] === 'TO_DEAD')); assert.ok(w.log.filter((x) => x[0] === 'useVerified').length >= 2);
});
