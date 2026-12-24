// LIM-T2 [sev:high] Dev Desk T-0248 step 1 (Detect): the reset time of a stop line, and escape codes.
// Owner words (2026-12-24, verbatim): "As soon as you hit the limit, let me know. I'll ... reset the account for this."
// Proves (PLAN 5.1 RESET + check-r1 C3): resetsAt is the wall time in the text zone, else the tz option; a time with
// no date is the next such time after now; a date with no year is the first such date not more than 1 day before
// now; "resets in 3 hours" and a bare number give resetsAt null (never a guessed hour) and keep resetText;
// stripAnsi removes escape codes; test/fixtures/watchdog-stop-re.txt equals WATCHDOG_STOP_RE.
// Seam: the exports of src/limit-detect.mjs only. Pure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classify, stripAnsi, WATCHDOG_STOP_RE } from '../src/limit-detect.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIX = JSON.parse(readFileSync(join(HERE, 'fixtures', 'limit-panes.json'), 'utf8'));
const NOW = Date.parse(FIX.now); // 2026-12-24T18:00:00Z = 23:30 in Asia/Kolkata
const iso = (ms) => (ms == null ? null : new Date(ms).toISOString().replace('.000Z', 'Z'));

for (const p of FIX.panes.filter((x) => ['resetsAt', 'resetTz', 'resetText'].some((k) => k in x.expect))) {
  test(`LIM-T2 ${p.id} (${p.source}) reset ${p.expect.resetsAt ?? 'null'}`, () => {
    const r = classify(p.text, { now: NOW, tz: p.tz ?? null });
    if ('resetsAt' in p.expect) assert.equal(iso(r.resetsAt), p.expect.resetsAt, `${p.id} resetsAt`);
    if ('resetTz' in p.expect) assert.equal(r.resetTz, p.expect.resetTz, `${p.id} resetTz`);
    if ('resetText' in p.expect) assert.equal(r.resetText, p.expect.resetText, `${p.id} resetText`);
  });
}

const one = (tail, tz = 'UTC', now = NOW) => classify(`You've hit your limit · resets ${tail}`, { now, tz });
const cases = [
  // [text after "resets", tz, expected ISO, why]
  ['5pm', 'UTC', '2026-12-25T17:00:00Z', 'a time already past today is tomorrow'],
  ['9pm', 'UTC', '2026-12-24T21:00:00Z', 'a time later today is today'],
  ['12:30am', 'UTC', '2026-12-25T00:30:00Z', '12 am is hour 0'],
  ['12pm', 'UTC', '2026-12-25T12:00:00Z', '12 pm is noon'],
  ['14:30', 'UTC', '2026-12-25T14:30:00Z', 'a 24 h time with a colon is a time'],
  ['Dec 24, 5pm', 'UTC', '2026-12-24T17:00:00Z', 'a date 1 h before now stays this year'],
  ['Jan 2, 9am', 'UTC', '2027-01-02T09:00:00Z', 'a date with no year rolls into next year'],
  ['Dec 25, 2:30pm', 'Asia/Kolkata', '2026-12-25T09:00:00Z', 'the tz option is used when the text has no zone'],
  ['Dec 25, 2:30pm', 'UTC', '2026-12-25T14:30:00Z', 'same text, other tz option, other instant'],
];
for (const [tail, tz, want, why] of cases) {
  test(`LIM-T2 resets ${tail} (${tz}) -> ${want}: ${why}`, () => {
    assert.equal(iso(one(tail, tz).resetsAt), want);
  });
}

test('LIM-T2 the zone in the text wins over the tz option', () => {
  const r = one('3:30am (Asia/Kolkata)', 'UTC');
  assert.equal(r.resetTz, 'Asia/Kolkata');
  assert.equal(iso(r.resetsAt), '2026-12-24T22:00:00Z');
});

test('LIM-T2 "resets in 3 hours": resetsAt null, never a guessed hour', () => {
  const r = one('in 3 hours');
  assert.equal(r.kind, 'usage-limit');
  assert.equal(r.resetsAt, null);
});

test('LIM-T2 a bare number is not a time: resetsAt null, resetText kept', () => {
  const r = one('3');
  assert.equal(r.resetsAt, null);
  assert.equal(typeof r.resetText, 'string');
  assert.match(r.resetText, /3/);
});

test('LIM-T2 no reset phrase: resetText, resetTz and resetsAt all null', () => {
  const r = classify("You've hit your usage limit", { now: NOW, tz: 'UTC' });
  assert.equal(r.kind, 'usage-limit');
  assert.equal(r.resetText, null);
  assert.equal(r.resetTz, null);
  assert.equal(r.resetsAt, null);
});

test('LIM-T2 the same tail after "limit will reset at" is read', () => {
  const r = classify('Your limit will reset at 3pm (Asia/Kolkata).', { now: NOW });
  assert.equal(r.resetTz, 'Asia/Kolkata');
  assert.equal(iso(r.resetsAt), '2026-12-25T09:30:00Z');
});

test('LIM-T2 stripAnsi removes SGR and CSI codes and drops other control characters, keeps new lines', () => {
  assert.equal(stripAnsi('\u001b[1;31mA\u001b[0m\nB\u0007'), 'A\nB');
  assert.equal(stripAnsi('\u001b[2K\u001b[1GC'), 'C');
  assert.equal(stripAnsi('plain'), 'plain');
});

test('LIM-T2 fixture watchdog-stop-re.txt equals WATCHDOG_STOP_RE (cc-watchdog line 14, byte for byte)', () => {
  const txt = readFileSync(join(HERE, 'fixtures', 'watchdog-stop-re.txt'), 'utf8').replace(/\n$/, '');
  assert.equal(WATCHDOG_STOP_RE, txt);
});
