// BWN-T7 [sev:high] Dev Desk T-0397 (D19): "Today" is since midnight in branches.dayZone (default: the zone of the desk, T-0425; here India by the pins), whatever zone the machine runs in; 7 and 30 days roll.
// Owner words (2026-12-30, verbatim): "on dev desk I need to abeable to see the last 7 days branche s"
// BWN-T7 s1 dayStart and windowStart by hand: India, Nepal, New York; the second after midnight; the second before.
// BWN-T7 s2 a day of 23 or 25 hours (the New York changes of clock): midnight is still midnight.
// BWN-T7 s3 7 and 30 are rolling days, all has no start; a bad zone name falls back to India and throws nothing.
// BWN-T7 s4 through the answer, under five machine zones: today holds what began after midnight in India and no more; not the last 24 hours.
// BWN-T7 s5 branches.dayZone moves the midnight; a bad value means India, the reader does not throw.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ZONE, dayStart, windowStart, zoneOf } from '../src/branch-when.mjs';
import { DAY, MIN, NOW, box, desk, namesOf, repoRow } from './helpers/bwn-box.mjs';

const Z = (s) => Date.parse(s);

test('BWN-T7 s1 midnight by hand', () => {
  assert.equal(DEFAULT_ZONE, 'UTC', 'T-0425 (plan 4b, src/branch-when.mjs): no zone of one house; the reader gives dayZone, else the zone of the desk');
  assert.equal(windowStart('today', Z('2026-12-30T20:00:00Z'), 'Asia/Kolkata'), Z('2026-12-30T18:30:00Z'), '01:30 on 31 Dec in India: the day began 18:30 UTC');
  assert.equal(windowStart('today', Z('2026-12-30T10:00:00Z'), 'Asia/Kolkata'), Z('2026-12-29T18:30:00Z'), '15:30 on 30 Dec in India');
  assert.equal(windowStart('today', Z('2026-12-30T18:30:00Z'), 'Asia/Kolkata'), Z('2026-12-30T18:30:00Z'), 'exactly at midnight: the day just began');
  assert.equal(windowStart('today', Z('2026-12-30T18:29:59.999Z'), 'Asia/Kolkata'), Z('2026-12-29T18:30:00Z'), 'one millisecond before midnight');
  assert.equal(windowStart('today', Z('2026-12-30T20:00:00.750Z'), 'Asia/Kolkata'), Z('2026-12-30T18:30:00Z'), 'a time with milliseconds');
  assert.equal(windowStart('today', Z('2026-12-30T20:00:00Z'), 'Asia/Kathmandu'), Z('2026-12-30T18:15:00Z'), 'Nepal is +5:45');
  assert.equal(windowStart('today', Z('2026-12-30T20:00:00Z'), 'America/New_York'), Z('2026-12-30T05:00:00Z'), 'New York in winter is -5');
  assert.equal(windowStart('today', Z('2026-07-01T12:00:00Z'), 'America/New_York'), Z('2026-07-01T04:00:00Z'), 'and in summer -4');
  assert.equal(dayStart(Z('2026-12-30T20:00:00Z'), 'Asia/Kolkata'), Z('2026-12-30T18:30:00Z'));
  assert.equal(windowStart('today', Z('2026-12-30T20:00:00Z')), Z('2026-12-30T00:00:00Z'), 'no zone given: UTC (T-0425)');
});

test('BWN-T7 s2 a day of 23 or 25 hours', () => {
  assert.equal(windowStart('today', Z('2026-03-08T20:00:00Z'), 'America/New_York'), Z('2026-03-08T05:00:00Z'), '8 Mar: the clock went forward at 02:00; it is 16:00 now, midnight was at 05:00 UTC, 15 hours ago');
  assert.equal(windowStart('today', Z('2026-11-01T20:00:00Z'), 'America/New_York'), Z('2026-11-01T04:00:00Z'), '1 Nov: the clock went back at 02:00; it is 15:00 now, midnight was at 04:00 UTC, 16 hours ago');
});

test('BWN-T7 s3 rolling days, all, and a bad zone', () => {
  const now = Z('2026-12-30T20:00:00Z');
  assert.equal(windowStart('7', now), now - 7 * DAY); assert.equal(windowStart('30', now), now - 30 * DAY); assert.equal(windowStart('all', now), null);
  assert.equal(windowStart('7', now, 'America/New_York'), now - 7 * DAY, 'the zone changes only today');
  for (const bad of ['Mars/Base', '', 'asia/nowhere', 'GMT+5', null, undefined, 7, {}]) { assert.doesNotThrow(() => zoneOf(bad), String(bad)); assert.equal(zoneOf(bad), 'UTC', `a bad zone ${String(bad)} means the default`); assert.equal(zoneOf(bad, 'Asia/Kolkata'), 'Asia/Kolkata', 'or the zone of the desk'); assert.equal(windowStart('today', now, bad), Z('2026-12-30T00:00:00Z'), String(bad)); }
  assert.equal(zoneOf('America/New_York'), 'America/New_York'); assert.equal(zoneOf('Asia/Kolkata'), 'Asia/Kolkata');
});

// one branch for each moment, the commit made at that moment (and the branch cut a minute before)
const MOMENTS = { a: '2026-12-30T18:45:00Z', b: '2026-12-30T18:20:00Z', d: '2026-12-30T06:00:00Z', c: '2026-12-30T04:00:00Z' };
function world(t, branches = {}) {
  const x = box(t, 'bwn-t7-'); x.init('alpha');
  for (const [k, at] of Object.entries(MOMENTS)) { x.cut('alpha', `work/at-${k}`, 'main', Z(at) - MIN); x.commit('alpha', `T-0921 ${k}`, Z(at)); x.leave('alpha', Z(at)); }
  return desk(t, x, [repoRow(x, 'alpha')], { branches }); // the clock stands at 20:00 UTC = 01:30 on 31 Dec in India
}
const mine = (a) => namesOf(a).filter((n) => n.startsWith('work/at-'));

test('BWN-T7 s4 today in India under any zone of the machine; never the last 24 hours', async (t) => {
  const d = world(t), was = process.env.TZ; t.after(() => { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; });
  assert.equal(NOW, Z('2026-12-30T20:00:00Z'));
  for (const tz of ['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati', 'Asia/Kolkata', 'Australia/Lord_Howe']) {
    process.env.TZ = tz; await d.read(); // a new round under that zone
    assert.deepEqual(mine(await d.window('today')), ['work/at-a'], `${tz}: only what began after 00:00 in India (18:30 UTC); 18:20 UTC is yesterday there`);
    assert.deepEqual(mine(await d.window('7')), ['work/at-a', 'work/at-b', 'work/at-c', 'work/at-d'], `${tz}: 7 days`);
  }
});

test('BWN-T7 s5 branches.dayZone moves the midnight; a bad zone is India', async (t) => {
  const ny = world(t, { dayZone: 'America/New_York' }); await ny.read();
  assert.deepEqual(mine(await ny.window('today')), ['work/at-a', 'work/at-b', 'work/at-d'], 'New York: midnight at 05:00 UTC; 04:00 UTC is yesterday there');
  let bad; assert.doesNotThrow(() => { bad = world(t, { dayZone: 'Mars/Base' }); }); await bad.read();
  assert.deepEqual(mine(await bad.window('today')), ['work/at-a'], 'a bad zone: India');
  const num = world(t, { dayZone: 5 }); await num.read(); assert.deepEqual(mine(await num.window('today')), ['work/at-a'], 'a number: India');
});
