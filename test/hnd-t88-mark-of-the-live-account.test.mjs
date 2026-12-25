// HND-T88 [sev:critical] T-0247: markLive(name) changes only the mark of the live account (.current). No sign-in is read, written or asked about.
// §1 a saved account: the mark names it; the live file, every saved copy and Anthropic are left alone; §2 no name, or an account that is not
// saved: the mark goes away, so nobody is named instead of a wrong one; §3 a bad name is refused and the mark stays as it was.
// The mark "refused" (rework 7: "a mark for the words only; it can be a passing trouble, so nothing ever acts on it"): §4 the look at the live
// sign-in and at a saved one say refused for a 401 and for nothing else; §5 a switch away from a refused live sign-in is stopped as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { box, bytes, cred, outcome } from './hnd-t60-signin-box.mjs';

// Every sign-in file of the box, without the mark itself.
const signIns = (e) => JSON.stringify([bytes(e.live), ...readdirSync(e.slots).filter((f) => f !== '.current' && !f.includes('.lock')).sort().map((f) => [f, bytes(join(e.slots, f))])]);

test('HND-T88 §1 the mark follows the name of a saved account, and nothing else changes', async (t) => {
  const e = await box(t); const before = signIns(e);
  assert.equal(e.current(), 'a');
  await e.acc.markLive('b'); assert.equal(e.current(), 'b');
  await e.acc.markLive('a'); assert.equal(e.current(), 'a');
  assert.equal(signIns(e), before, 'no sign-in was written');
  assert.deepEqual(e.profile.asked, [], 'nobody was asked');
  assert.deepEqual(e.litter(), []);
});

test('HND-T88 §2 no name, or an account that is not saved: the mark is removed', async (t) => {
  const e = await box(t); const before = signIns(e);
  await e.acc.markLive('nobody'); assert.equal(e.current(), null, 'an account without a saved copy is never named');
  await e.acc.markLive('b'); assert.equal(e.current(), 'b');
  await e.acc.markLive(); assert.equal(e.current(), null, 'no name = nobody knows which one');
  await e.acc.markLive(null); assert.equal(e.current(), null, 'removing a mark that is not there is fine');
  assert.equal(signIns(e), before);
});

test('HND-T88 §3 a bad name is refused and the mark stays', async (t) => {
  const e = await box(t);
  await assert.rejects(e.acc.markLive('../b'), (err) => err.code === 'bad_name');
  assert.equal(e.current(), 'a');
});

const REFUSED = cred('old-sign-in-1'); // the made-up Anthropic answers 401 to a token that names nobody
const NO_ANSWER = cred('tok-down-1'); // and 500 to this one

test('HND-T88 §4 refused is said for a 401 only, for the live sign-in and for a saved one', async (t) => {
  const e = await box(t);
  e.putLive(REFUSED); let l = await e.open().liveNow(); assert.deepEqual([l.verified, l.problem?.refused], [false, true]);
  e.putLive(NO_ANSWER); l = await e.open().liveNow(); assert.deepEqual([l.verified, l.problem?.refused], [false, false]);
  let p = await e.acc.probeSlot('b'); assert.deepEqual([p.verified, 'refused' in p], [true, false], 'a sign-in that works carries no mark');
  writeFileSync(e.slot('b'), REFUSED); p = await e.acc.probeSlot('b'); assert.deepEqual([p.verified, p.refused], [false, true]);
  writeFileSync(e.slot('b'), NO_ANSWER); p = await e.acc.probeSlot('b'); assert.deepEqual([p.verified, 'refused' in p], [false, false], 'no answer is not a refusal');
});

test('HND-T88 §5 nothing acts on the mark: a refused live sign-in still stops the switch, and nothing changes', async (t) => {
  const e = await box(t); e.putLive(REFUSED); const before = e.everything();
  const o = await outcome(() => e.acc.use('b'));
  assert.deepEqual([o.refused, o.code], [true, 'profile_unavailable']); assert.equal(e.everything(), before); assert.equal(e.current(), 'a');
  assert.deepEqual(e.names(), ['a', 'b'], 'no slot was made for it');
});
