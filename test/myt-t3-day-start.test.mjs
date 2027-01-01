// MYT-T3 [sev:high] Dev Desk T-0429: the day start, the zone and the new day (src/time-calc.mjs dayOf(), dayBounds(), minutes()); examples E7, E8.
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents. So how much of time I've spent talking to Claude, managing Claude, answering questions on Artifact, that all need to be counted"
// MYT-T3 s1 E7: 00:30 to 01:10 belongs to the day before at 04:00 and to the new day at 00:00. s2 E8: a span over the day start is split; needs moments after the day end (R1).
// MYT-T3 s3 leadMin 30 with gapMin 5 across the day start (R1: back = the largest of the three). s4 zone Asia/Kolkata against UTC.
// MYT-T3 s5 a 23 h day on a clock change. s6 a new day is 0 and yesterday stays readable.
// Mutants: window without the moments after the day end; zone ignored; day end fixed at 24 h; lead cut at the day start.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayBounds, dayOf, minutes } from '../src/time-calc.mjs';
import { A, at, groupMs, mom, ms, settings } from './fixtures/my-time/make.mjs';

const run = (day, moments, s = {}) => minutes({ day, now: Date.parse('2027-01-03T12:00:00Z'), moments, manual: [], groups: [A], settings: settings(s), ticketRepo: {} });
const D1 = '2027-01-01', D2 = '2027-01-02';

test('MYT-T3 s1 E7: six moments from 00:30 to 01:10 on 2 Jan are day 1 Jan at dayStart 04:00, day 2 Jan at 00:00', () => {
  const list = () => ['00:30', '00:38', '00:46', '00:54', '01:02', '01:10'].map((h) => mom({ at: at(h, D2) }));
  assert.equal(dayOf(at('00:30', D2), settings()), D1); assert.equal(groupMs(run(D1, list()), A), ms(42)); assert.equal(groupMs(run(D2, list()), A), 0);
  assert.equal(dayOf(at('00:30', D2), settings({ dayStart: '00:00' })), D2); assert.equal(groupMs(run(D2, list(), { dayStart: '00:00' }), A), ms(42));
});
test('MYT-T3 s2 E8: 03:55 and 04:03 split at 04:00: the day before 7 minutes, the new day 3', () => {
  const list = () => [mom({ at: at('03:55', D2) }), mom({ at: at('04:03', D2) })];
  assert.equal(groupMs(run(D1, list()), A), ms(7), 'day before: 2 + 5 (03:53 to 04:00)'); assert.equal(groupMs(run(D2, list()), A), ms(3), 'new day: 04:00 to 04:03');
});
test('MYT-T3 s3 leadMin 30 with gapMin 5: one moment at 04:10 is 20 minutes of the day before and 10 of the new day', () => {
  const s = { gapMin: 5, leadMin: 30 }; const list = () => [mom({ at: at('04:10', D2) })];
  assert.equal(groupMs(run(D1, list(), s), A), ms(20)); assert.equal(groupMs(run(D2, list(), s), A), ms(10));
});
test('MYT-T3 s4 the zone counts: 22:30 UTC is 04:00 in Asia/Kolkata, the start of the next day there', () => {
  const m = at('22:30', D1); const ist = settings({ zone: 'Asia/Kolkata' });
  assert.equal(dayOf(m, settings()), D1); assert.equal(dayOf(m, ist), D2); assert.equal(dayOf(m - 1, ist), D1);
  assert.deepEqual(dayBounds(D2, ist), { from: m, to: m + 24 * 3600000 });
});
test('MYT-T3 s5 the day of a clock change has 23 hours (New York, 14 March 2027)', () => {
  const s = settings({ zone: 'America/New_York' }); const b = dayBounds('2027-03-13', s);
  assert.equal(b.from, Date.parse('2027-03-13T09:00:00Z')); assert.equal(b.to, Date.parse('2027-03-14T08:00:00Z')); assert.equal(b.to - b.from, 23 * 3600000);
});
test('MYT-T3 s6 a new day is 0, and yesterday stays readable', () => {
  const list = () => [mom({ at: at('23:00', D1) }), mom({ at: at('23:05', D1) })];
  assert.equal(run(D2, list()).totalMs, 0); assert.equal(groupMs(run(D1, list()), A), ms(7));
});
