// LIM-T6 [sev:critical] Dev Desk T-0248 step 4 (Switch): the owner-word gate, both doors.
// Owner words (2026-12-24, verbatim): "I'll ... reset the account for this." / "no need for us dedicatedly right now
// changing the account for now."
// Proves (PLAN 8.1 + check-r1 C1, C2, C5): gateCheck is pure and refuses with a code and a fix line on every refusal of
// REFUSALS: desk_only (skill door while POLICY.skillSwitch is false, the built default), owner_word_missing (no word, or
// no code issued yet), bad_word, wrong_code, expired, used, no_stop, unknown_slot, same_slot, slot_mismatch,
// rotate_on. Desk door: signed-in owner, no word and no code. Skill door with skillSwitch true: word + code, single use,
// 12 h. Both POLICY values run.
// Seam: gateCheck, POLICY, REFUSALS, OWNER_SWITCH_FIX of src/limit-process.mjs.
// CONTRACT SEAM (asked of B1, not in PLAN 5.2): gateCheck takes opts.policy (default POLICY) so the test can run
// skillSwitch true without editing the frozen constant. Without it the skillSwitch-true tests stay red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gateCheck, POLICY, REFUSALS, OWNER_SWITCH_FIX } from '../src/limit-process.mjs';

const T0 = Date.parse('2026-12-24T18:00:00Z');
const TTL = 12 * 3600_000;
const CODE = 'K7PQ2M';
const HASH = createHash('sha256').update(`limit-code:${CODE}`).digest('hex');
const ON = Object.freeze({ ...POLICY, skillSwitch: true });
const OFF = Object.freeze({ ...POLICY, skillSwitch: false });

function rec({ state = 'told', codeHash = HASH, usedAt = null, issuedAt = T0, expiresAt = T0 + TTL } = {}) {
  return {
    v: 1, id: 'LS-20261224-1800-7f3a', machine: 'qserver', state, key: 'k'.repeat(64), kind: 'usage-limit',
    scope: 'model:Fable', detectedAt: T0, resetText: 'Dec 25, 2:30pm', resetTz: 'Asia/Kolkata', resetsAt: T0 + 54_000_000,
    usage: null, account: { slot: 'slot-a' }, sessions: [], told: { at: T0, via: ['ticket'], passes: 1 },
    gate: { codeHash, issuedAt: codeHash ? issuedAt : null, expiresAt: codeHash ? expiresAt : null, usedAt, door: null, relayedBy: null },
    switch: null, resume: null, log: [],
  };
}
const skill = (o = {}) => ({ door: 'skill', word: `switch account slot-b ${CODE}`, slot: 'slot-b', now: T0 + 60_000,
  slots: ['slot-a', 'slot-b', 'slot-c'], current: 'slot-a', env: {}, policy: ON, ...o });
const desk = (o = {}) => ({ door: 'desk', slot: 'slot-b', now: T0 + 60_000, slots: ['slot-a', 'slot-b', 'slot-c'],
  current: 'slot-a', env: {}, ...o });

const seen = new Set();
function refused(out, code, why) {
  assert.equal(out.ok, false, `${why}: ok false`);
  assert.equal(out.code, code, `${why}: code`);
  assert.equal(typeof out.fix, 'string', `${why}: fix is text`);
  assert.ok(out.fix.length > 0, `${why}: fix not empty`);
  seen.add(code);
}

test('LIM-T6 POLICY.skillSwitch is false by default (C2 fail-closed until the owner answers G1)', () => {
  assert.equal(POLICY.skillSwitch, false);
});

test('LIM-T6 desk_only: skill door with the default POLICY, even with a right word and code', () => {
  const out = gateCheck(rec(), skill({ policy: undefined }));
  refused(out, 'desk_only', 'default policy');
  assert.equal(out.fix, OWNER_SWITCH_FIX);
  refused(gateCheck(rec(), skill({ policy: OFF })), 'desk_only', 'explicit skillSwitch false');
});

test('LIM-T6 skill door, skillSwitch true, right word and code: ok with the word slot', () => {
  assert.deepEqual(gateCheck(rec(), skill()), { ok: true, slot: 'slot-b' });
});

test('LIM-T6 owner_word_missing: no word, empty word', () => {
  refused(gateCheck(rec(), skill({ word: null })), 'owner_word_missing', 'null word');
  refused(gateCheck(rec(), skill({ word: '   ' })), 'owner_word_missing', 'blank word');
});

test('LIM-T6 owner_word_missing: no code issued yet (gate.codeHash null, C5)', () => {
  refused(gateCheck(rec({ codeHash: null }), skill()), 'owner_word_missing', 'null hash');
});

test('LIM-T6 bad_word: not the owner word shape', () => {
  for (const w of [`switch acct slot-b ${CODE}`, 'switch account slot-b K7PQ21', `switch account slot-b ${CODE}; rm x`,
    `please switch account slot-b ${CODE}`, 'switch account slot-b']) {
    refused(gateCheck(rec(), skill({ word: w })), 'bad_word', w);
  }
});

test('LIM-T6 wrong_code: right shape, other code', () => {
  refused(gateCheck(rec(), skill({ word: 'switch account slot-b K7PQ2N' })), 'wrong_code', 'other code');
});

test('LIM-T6 expired: 1 ms after 12 h', () => {
  refused(gateCheck(rec(), skill({ now: T0 + TTL + 1 })), 'expired', 'over ttl');
  assert.equal(gateCheck(rec(), skill({ now: T0 + TTL - 1 })).ok, true, 'just inside ttl');
});

test('LIM-T6 used: a code is single use', () => {
  refused(gateCheck(rec({ usedAt: T0 + 30_000 }), skill()), 'used', 'usedAt set');
});

test('LIM-T6 no_stop: no record, or a record not in saved|told|switch_asked (both doors)', () => {
  for (const r of [null, undefined, rec({ state: 'closed' }), rec({ state: 'resumed' }), rec({ state: 'switched' }), rec({ state: 'open' })]) {
    refused(gateCheck(r, desk()), 'no_stop', `desk ${r?.state ?? r}`);
    refused(gateCheck(r, skill()), 'no_stop', `skill ${r?.state ?? r}`);
  }
});

test('LIM-T6 the open states saved, told and switch_asked pass the stop check', () => {
  for (const state of ['saved', 'told', 'switch_asked']) {
    assert.deepEqual(gateCheck(rec({ state }), desk()), { ok: true, slot: 'slot-b' }, `desk ${state}`);
    assert.deepEqual(gateCheck(rec({ state }), skill()), { ok: true, slot: 'slot-b' }, `skill ${state}`);
  }
});

test('LIM-T6 unknown_slot: target not in cc-account list (both doors)', () => {
  refused(gateCheck(rec(), desk({ slot: 'slot-z' })), 'unknown_slot', 'desk');
  refused(gateCheck(rec(), skill({ word: `switch account slot-z ${CODE}`, slot: 'slot-z' })), 'unknown_slot', 'skill');
});

test('LIM-T6 same_slot: target is the current slot (both doors)', () => {
  refused(gateCheck(rec(), desk({ slot: 'slot-a' })), 'same_slot', 'desk');
  refused(gateCheck(rec(), skill({ word: `switch account slot-a ${CODE}`, slot: 'slot-a' })), 'same_slot', 'skill');
});

test('LIM-T6 slot_mismatch: --to differs from the slot in the word', () => {
  refused(gateCheck(rec(), skill({ slot: 'slot-c' })), 'slot_mismatch', 'to c, word b');
});

test('LIM-T6 rotate_on: env CC_WATCHDOG_ROTATE=1 refuses on both doors', () => {
  refused(gateCheck(rec(), desk({ env: { CC_WATCHDOG_ROTATE: '1' } })), 'rotate_on', 'desk');
  refused(gateCheck(rec(), skill({ env: { CC_WATCHDOG_ROTATE: '1' } })), 'rotate_on', 'skill');
  assert.equal(gateCheck(rec(), desk({ env: { CC_WATCHDOG_ROTATE: '0' } })).ok, true, 'rotate 0 is off');
});

test('LIM-T6 desk door: no word and no code needed (C1), with skillSwitch false or true', () => {
  assert.deepEqual(gateCheck(rec({ codeHash: null }), desk()), { ok: true, slot: 'slot-b' });
  assert.deepEqual(gateCheck(rec({ codeHash: null }), desk({ policy: OFF })), { ok: true, slot: 'slot-b' });
  assert.deepEqual(gateCheck(rec({ codeHash: null }), desk({ policy: ON })), { ok: true, slot: 'slot-b' });
  assert.deepEqual(gateCheck(rec({ usedAt: T0 }), desk()), { ok: true, slot: 'slot-b' }, 'a used skill code does not block the desk');
});

test('LIM-T6 gateCheck is pure: the record is not changed, the same call gives the same answer', () => {
  const r = rec();
  const before = JSON.stringify(r);
  const one = gateCheck(r, skill());
  const two = gateCheck(r, skill());
  assert.equal(JSON.stringify(r), before);
  assert.deepEqual(one, two);
  assert.equal(r.gate.usedAt, null, 'the gate never writes usedAt; the caller does');
});

test('LIM-T6 every code in REFUSALS was produced above (runs last in this file)', () => {
  assert.deepEqual([...seen].sort(), [...REFUSALS].sort());
});
