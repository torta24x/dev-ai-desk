// Seam: public/ci-log.js, the pure helpers of the CI tab (no DOM, imports nothing, runs under node).
// DCI-T14: isErrorLine table (plan section 5, hits and the `0 failed` misses), duration and time formats, state labels,
// stage summary squares. Mutation tried (y): NOT_ERROR guard emptied in isErrorLine -> the miss test goes red (1 fail).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.TZ = 'UTC'; // fmtWhen shows browser local time: pin the zone so the expected HH:MM is a literal
const L = await import('../public/ci-log.js');

const HITS = [
  'npm ERR! code ELIFECYCLE',
  'Error: connect ECONNREFUSED 127.0.0.1:5432',
  'AssertionError: expected 2 to equal 3',
  'TypeError: x is not a function',
  'ReferenceError: foo is not defined',
  'SyntaxError: Unexpected token',
  ' FAIL  src/a.test.ts > adds',
  '  ✗ adds two numbers',
  ' × renders the table',
  '✘ broken',
  '── RED   pnpm lint  exit 1 · 3.1s',
  'PRE-PUSH: RED',
  'process ended with exit 2',
  ' ELIFECYCLE  Command failed with exit code 1.',
  'Timed out after 30000ms',
  'the step timed out',
  'Tests: 3 FAILED',
  'ENOSPC: no space left on device',
  'Segmentation fault (core dumped)',
];
const MISSES = [
  'Tests: 120 passed, 0 failed',
  'lint: 0 errors, 2 warnings',
  'Summary: 0 failed, 0 timed out',   // hits "timed out", the 0 failed guard wins
  'ELIFECYCLE check: 0 errors',        // hits ELIFECYCLE, the 0 errors guard wins
  '── ok    pnpm lint  exit 0 · 3.1s',
  'exit 0',
  'all good',
  'errorHandler registered',
  'REDIS_URL set',
  '',
];

test('DCI-T14 isErrorLine marks every error shape of plan section 5', () => {
  for (const line of HITS) assert.equal(L.isErrorLine(line), true, `should mark: ${line}`);
});

test('DCI-T14 isErrorLine never marks a zero-failure summary or an ordinary line', () => {
  for (const line of MISSES) assert.equal(L.isErrorLine(line), false, `should not mark: ${line}`);
});

test('DCI-T14 splitLines gives the lines without the trailing empty one, keeps inner empty lines, drops \\r', () => {
  assert.deepEqual(L.splitLines('a\nb\n'), ['a', 'b']);
  assert.deepEqual(L.splitLines('a\n\nb\n'), ['a', '', 'b']);
  assert.deepEqual(L.splitLines('a\r\nb'), ['a', 'b']);
  assert.deepEqual(L.splitLines(''), []);
});

test('DCI-T14 fmtDuration: 1h 02m 05s, minutes with padded seconds, plain seconds, nothing for no value', () => {
  assert.equal(L.fmtDuration(3725), '1h 02m 05s');
  assert.equal(L.fmtDuration(3600), '1h 00m 00s');
  assert.equal(L.fmtDuration(65), '1m 05s');
  assert.equal(L.fmtDuration(771.2), '12m 51s');
  assert.equal(L.fmtDuration(5), '5s');
  assert.equal(L.fmtDuration(0), '0s');
  assert.equal(L.fmtDuration(null), '');
  assert.equal(L.fmtDuration(undefined), '');
});

test('DCI-T14 fmtWhen shows the local clock time of an ISO stamp, and nothing for none', () => {
  assert.match(L.fmtWhen('2026-12-08T09:15:42Z'), /09:15/);
  assert.equal(L.fmtWhen(null), '');
});

test('DCI-T14 stateLabel names every run, job and step state in words', () => {
  const want = { passed: 'Passed', failed: 'Failed', cancelled: 'Cancelled', running: 'Running', queued: 'Queued', pending: 'Pending', skipped: 'Skipped', warned: 'Warned' };
  for (const [s, label] of Object.entries(want)) assert.equal(L.stateLabel(s), label);
});

test('DCI-T14 stageSquares: one square per stage in order, with its state and a title naming group and state', () => {
  const sq = L.stageSquares([
    { group: 'checks', state: 'passed', seconds: 60, shards: 0 },
    { group: 'test', state: 'failed', seconds: 300, shards: 4 },
    { group: 'e2e', state: 'pending', seconds: null, shards: 4 },
  ]);
  assert.deepEqual(sq.map((s) => [s.group, s.state]), [['checks', 'passed'], ['test', 'failed'], ['e2e', 'pending']]);
  assert.match(sq[1].title, /test/); assert.match(sq[1].title, /Failed/);
  assert.deepEqual(L.stageSquares([]), []);
  assert.deepEqual(L.stageSquares(undefined), []);
});

test('DCI-T14 ci-log.js imports nothing (it runs under node and in the page alike)', () => {
  const src = readFileSync(new URL('../public/ci-log.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /^\s*import\s/m);
  assert.doesNotMatch(src, /\bimport\s*\(/);
  assert.doesNotMatch(src, /\bdocument\b|\bwindow\b/);
});
