// Seam: public/ci-log.js, the pure helpers of the CI tab (no DOM, imports nothing, runs under node).
// DCI-T14: isErrorLine table (plan section 5, hits and the `0 failed` misses), duration and time formats, state labels,
// stage summary squares. Mutation tried (y): NOT_ERROR guard emptied in isErrorLine -> the miss test goes red (1 fail).
// fmtWhen on getUTCHours -> 1 fail (zone cases).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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

// fmtWhen is browser local time, so each case names its zone (process.env.TZ set before the call; node re-reads it)
// and the expected strings are literals for that zone: the test holds on any machine whatever its own zone.
const inZone = (tz, fn) => { const was = process.env.TZ; process.env.TZ = tz; try { return fn(); } finally { process.env.TZ = was; } };
test('DCI-T14 fmtWhen: local hh:mm:ss today, D Mon hh:mm another day, in the zone the page runs in; nothing for none', () => {
  const at = '2026-12-08T09:15:42Z'; const sameDay = Date.parse('2026-12-08T10:00:00Z'); const nextDay = Date.parse('2026-12-09T10:00:00Z');
  assert.equal(inZone('UTC', () => L.fmtWhen(at, sameDay)), '09:15:42');
  assert.equal(inZone('Asia/Kolkata', () => L.fmtWhen(at, sameDay)), '14:45:42');
  assert.equal(inZone('America/New_York', () => L.fmtWhen(at, sameDay)), '04:15:42');
  assert.equal(inZone('UTC', () => L.fmtWhen(at, nextDay)), '8 Dec 09:15');
  assert.equal(inZone('Asia/Kolkata', () => L.fmtWhen('2026-12-07T23:24:58Z', sameDay)), '04:54:58', 'already 8 Dec in Kolkata: today');
  assert.equal(inZone('UTC', () => L.fmtWhen('2026-12-07T23:24:58Z', sameDay)), '7 Dec 23:24', 'the day before in UTC is another day');
  assert.equal(L.fmtWhen(null), '');
  assert.equal(L.fmtWhen('not a time'), '');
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

// ---- T-0114 W2 (2b, 5): h() and every() live in ci-log.js ----
// DCI-T71 "h() and every() move to ci-log.js; ci.js holds no createElement and no setInterval" (plan 2b, lead 12-14).
// Mutation tried (y): makeH sets text with innerHTML -> the markup-stays-text case goes red.
test('DCI-T71 makeH builds elements (text as text, data, attrs, on, kids) and every repeats until cancelled', async () => {
  const { makeH, every } = await import('../public/ci-log.js');
  const { makeDocument } = await import('./fake-dom.mjs');
  const d = makeDocument();
  const hh = makeH(d);
  let clicked = 0;
  const kid = hh('i', { text: 'k' });
  const n = hh('div', { className: 'a b', text: '<b>x</b>', data: { runId: 'r1', gone: null }, attrs: { role: 'row', skip: null }, on: { click: () => { clicked++; } } });
  assert.equal(n.className, 'a b');
  assert.equal(n.textContent, '<b>x</b>');
  assert.equal([...(n.children ?? [])].filter((c) => c.tagName !== '#TEXT').length, 0, 'markup is text, no child element');
  assert.equal(n.dataset.runId, 'r1');
  assert.equal(n.dataset.gone, undefined);
  assert.equal(n.getAttribute('role'), 'row');
  assert.equal(n.getAttribute('skip') ?? null, null);
  n.dispatchEvent?.({ type: 'click' }) ?? n.click?.();
  assert.equal(clicked, 1, 'on.click listener called');
  const p = hh('ul', {}, kid, null, '', hh('b', { text: 'z' }));
  const kids = [...p.children].filter((c) => c.tagName !== '#TEXT');
  assert.equal(kids.length, 2);
  assert.equal(kids[0], kid);
  assert.equal(kids[1].textContent, 'z');
  let calls = 0;
  const cancel = every(() => { calls++; }, 5);
  // Delta 2026-12-25 (T-0254): waits for the second call, not for 40 ms, and cancels before any check. On a busy machine the
  // check failed first, the timer was never cancelled and this file ran for 2 hours in the full run.
  try { for (const end = Date.now() + 10000; calls < 2 && Date.now() < end;) await new Promise((r) => setTimeout(r, 5)); } finally { cancel(); }
  assert.ok(calls >= 2, `fired ${calls} times`);
  const after = calls;
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(calls, after, 'none after cancel');
  const ci = readFileSync(new URL('../public/ci.js', import.meta.url), 'utf8');
  const lg = readFileSync(new URL('../public/ci-log.js', import.meta.url), 'utf8');
  assert.doesNotMatch(ci, /createElement/);
  assert.doesNotMatch(ci, /setInterval/);
  assert.equal((lg.match(/createElement/g) ?? []).length, 1);
});

// DCI-T73 "no line over 200 chars" in the three CI page files (plan 5). Mutation tried (y): one 201-char line added -> red.
test('DCI-T73 no line in public/ci.js, public/ci-log.js, public/ci.css is over 200 characters', () => {
  const bad = [];
  for (const f of ['ci.js', 'ci-log.js', 'ci.css']) {
    readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8').split('\n').forEach((l, i) => { if (l.length > 200) bad.push(`public/${f}:${i + 1}`); });
  }
  assert.deepEqual(bad, []);
});
