// LIM-T4 [sev:medium] Dev Desk T-0248 step 2 (Tell): one open record per stop, told once.
// Owner words (2026-12-24, verbatim): "As soon as you hit the limit, let me know."
// Proves (PLAN 5.2 stopKey, POLICY, F3a): stopKey is the sha256 of the sorted session|kind|scope|resetText, so
// the same stop seen again (other order, other screen text) has the same key and is told once; a new reset time or a
// new kind is a new stop; POLICY tells usage-limit and expiry at once, rate-limit and other after 3 passes, and no
// warning at a percent (warnPct null, F3a "tell at the hit only").
// Seam: stopKey and POLICY of src/limit-process.mjs. Pure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { stopKey, POLICY } from '../src/limit-process.mjs';

const a = { session: 'desk1224', kind: 'usage-limit', scope: 'model:Fable', resetText: 'Dec 25, 2:30pm', line: 'first screen', pane: '%12' };
const b = { session: 'rel1207', kind: 'usage-limit', scope: 'model:Fable', resetText: 'Dec 25, 2:30pm', line: 'other', pane: '%3' };

test('LIM-T4 stopKey is a 64-character sha256 hex', () => {
  assert.match(stopKey([a]), /^[0-9a-f]{64}$/);
});

test('LIM-T4 stopKey of one hit = sha256 of "session|kind|scope|resetText" (worked example)', () => {
  const want = createHash('sha256').update('desk1224|usage-limit|model:Fable|Dec 25, 2:30pm').digest('hex');
  assert.equal(stopKey([a]), want);
});

test('LIM-T4 same stop seen again: same key whatever the order and the screen text', () => {
  assert.equal(stopKey([a, b]), stopKey([b, a]));
  assert.equal(stopKey([a]), stopKey([{ ...a, line: 'a later screen', pane: '%99' }]));
});

test('LIM-T4 a new reset time, kind, scope or session is a new stop', () => {
  const k = stopKey([a]);
  assert.notEqual(stopKey([{ ...a, resetText: 'Dec 26, 2:30pm' }]), k);
  assert.notEqual(stopKey([{ ...a, kind: 'expiry' }]), k);
  assert.notEqual(stopKey([{ ...a, scope: 'account' }]), k);
  assert.notEqual(stopKey([{ ...a, session: 'other' }]), k);
  assert.notEqual(stopKey([a, b]), k, 'a second stopped session is a new stop');
});

test('LIM-T4 POLICY: tell usage-limit and expiry at once; rate-limit and other after 3 passes', () => {
  assert.deepEqual([...POLICY.tellKinds].sort(), ['expiry', 'usage-limit']);
  assert.equal(POLICY.tellAfterPasses['rate-limit'], 3);
  assert.equal(POLICY.tellAfterPasses.other, 3);
});

test('LIM-T4 POLICY F3a: no early warning at a percent; code lives 12 h', () => {
  assert.equal(POLICY.warnPct, null);
  assert.equal(POLICY.codeTtlMs, 12 * 3600_000);
});
