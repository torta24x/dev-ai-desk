// MYT-T1 [sev:high] Dev Desk T-0429: the gap rule of My time (src/time-calc.mjs minutes()), with the worked example E1 of the plan.
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents. So how much of time I've spent talking to Claude, managing Claude, answering questions on Artifact, that all need to be counted"
// MYT-T1 s1 E1: alpha at 10:00, 10:08, 10:28, 10:33 give 17 min with gap 10, 35 with gap 30, 11 with gap 5. s2 eachMin 3 gives 12.
// MYT-T1 s3 a first moment counts the lead only; a lead never reaches back before the moment before it. s4 no moment = 0.
// Mutants: gap test < instead of <=; the lead added to a gap that counts; eachMin ignored.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { minutes } from '../src/time-calc.mjs';
import { A, DAY, addsUp, at, groupMs, mom, ms, settings } from './fixtures/my-time/make.mjs';

const E1 = () => ['10:00', '10:08', '10:28', '10:33'].map((h) => mom({ at: at(h) }));
const run = (moments, s = {}, more = {}) => minutes({ day: DAY, now: at('23:00'), moments, manual: [], groups: [A], settings: settings(s), ticketRepo: {}, ...more });

test('MYT-T1 s1 E1: 17 minutes with the gap at 10, 35 at 30, 11 at 5', () => {
  for (const [gapMin, want] of [[10, 17], [30, 35], [5, 11]]) { const r = run(E1(), { gapMin }); assert.equal(groupMs(r, A), ms(want), `gap ${gapMin}`); assert.equal(r.totalMs, ms(want)); assert.ok(addsUp(r)); }
});
test('MYT-T1 s2 E1 with eachMin 3: every message counts 3 minutes, 12 in all', () => {
  const r = run(E1(), { eachMin: 3 }); assert.equal(groupMs(r, A), ms(12)); assert.equal(r.totalMs, ms(12));
});
test('MYT-T1 s3 the lead counts for a first moment and never reaches back before the moment before it', () => {
  assert.equal(run([mom({ at: at('10:00') })]).totalMs, ms(2), 'one moment = the lead');
  assert.equal(run([mom({ at: at('10:00') })], { leadMin: 0 }).totalMs, 0, 'lead 0');
  assert.equal(run([mom({ at: at('10:00') }), mom({ at: at('10:11') })], { gapMin: 10, leadMin: 30 }).totalMs, ms(30 + 11), 'the first counts its lead of 30; a lead of 30 after a gap of 11 is cut at the moment before: 30 + 11');
  assert.equal(run([mom({ at: at('10:00') }), mom({ at: at('10:00:20') })]).totalMs, ms(2) + 20000, 'a second moment 20 s later adds 20 s');
});
test('MYT-T1 s4 no moment at all is 0, and the answer still has its shape', () => {
  const r = run([]); assert.equal(r.totalMs, 0); assert.equal(r.groups.length, 1); assert.equal(groupMs(r, A), 0); assert.equal(r.other.ms, 0); assert.ok(addsUp(r));
});
