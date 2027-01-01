// USG-T2 [sev:high] Dev Desk T-0124: usageSql takes a clock; day bars follow it in IST.
// Owner ruling B22 b (12-13): "fixed clock in usage.test 7"
// Ticket prompt: "Pre-existing red found by T-0121/T-0123 baseline: test/usage.test.mjs:101 §7 last activity and the 7-day bars fails (line 107, 1 !== 2). Likely date-dependent. Fix test-first in its own ticket."
// §1 default clock is the database clock in IST, never current_date
// §2 a fixed clock (ISO text or Date) is written as a timestamptz in IST
// §3 a bad clock throws, so no text reaches the statement
// §4 usageScript carries the clock inside the read-only transaction
import test from 'node:test';
import assert from 'node:assert/strict';
import { PINS } from './fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { usageSql, usageScript } from '../src/usage.mjs';

const FIXED = '2026-12-13T19:00:00Z';
const FIXED_SQL = "'2026-12-13T19:00:00.000Z'::timestamptz at time zone 'Asia/Kolkata'";

test('USG-T2 s1 default clock is now() in IST, not current_date', () => {
  const sql = usageSql({ tz: PINS.timeZone });
  assert.ok(sql.includes("(now() at time zone 'Asia/Kolkata')::date"));
  assert.ok(!sql.includes('current_date'));
});

test('USG-T2 s2 a fixed clock is a timestamptz in IST; Date equals ISO text', () => {
  const sql = usageSql({ tz: PINS.timeZone, now: FIXED });
  assert.ok(sql.includes(FIXED_SQL));
  assert.equal(usageSql({ tz: PINS.timeZone, now: new Date(FIXED) }), sql);
});

test('USG-T2 s3 a bad clock throws', () => {
  assert.throws(() => usageSql({ now: 'x' }), /now is not a date/);
  assert.throws(() => usageSql({ now: "2026-12-13'; drop table users; --" }), /now is not a date/);
});

test('USG-T2 s4 usageScript keeps the clock inside the read-only transaction', () => {
  const s = usageScript({ tz: PINS.timeZone, now: FIXED });
  assert.ok(s.startsWith('begin transaction read only;'));
  assert.ok(s.includes(FIXED_SQL));
});
