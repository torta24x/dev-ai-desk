// T-0248 steps 2-5 (Tell, Save, Switch gate, Resume plan): pure functions over the stop record (PLAN 6).
// Owner words (2026-12-24): "I'll ... reset the account for this." / "no need ... changing the account for now."
// SKELETON: functions throw 'not built'; constants are real. Imports node:crypto only.
import crypto from 'node:crypto';

export const POLICY = Object.freeze({
  tellKinds: Object.freeze(['usage-limit', 'expiry']),
  tellAfterPasses: Object.freeze({ 'rate-limit': 3, other: 3 }),
  warnPct: null,
  codeTtlMs: 12 * 3600_000,
  skillSwitch: false,
});
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const WORD_RE = /^\s*switch account ([A-Za-z0-9_-]{1,40}) ([A-HJ-NP-Z2-9]{6})\s*$/i;
export const STEPS = ['Detect', 'Tell', 'Save', 'Switch', 'Resume'];
export const REFUSALS = ['owner_word_missing', 'bad_word', 'wrong_code', 'expired', 'used', 'no_stop', 'unknown_slot',
  'same_slot', 'slot_mismatch', 'rotate_on', 'desk_only'];
export const DESK_ONLY_FIX = 'Owner: open Dev Desk, Machines, Limits, Switch';

export function buildRecord() { throw new Error('not built'); }
export function validateRecord() { throw new Error('not built'); }
export function stopKey() { throw new Error('not built'); }
export function issueCode(rand = crypto.randomInt) { void rand; throw new Error('not built'); }
export function ownerMessage() { throw new Error('not built'); }
export function ticketBlocker() { throw new Error('not built'); }
export function gateCheck() { throw new Error('not built'); }
export function resumePlan() { throw new Error('not built'); }
export function judgeResume() { throw new Error('not built'); }
export function nextStep() { throw new Error('not built'); }
