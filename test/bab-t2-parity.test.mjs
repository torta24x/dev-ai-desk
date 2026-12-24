// BAB-T2 [sev:medium] Dev Desk T-0240: a branch has the same text in a list as on the Branches page: one rule, one copy.
// Owner words (2026-12-24, verbatim): "every feature branch should have a description ... available even when hover on the feature branch"
// BAB-T2 §1 a table of boards and the answer that is right for each branch, the shape of T-0108 (several branches in one ticket) first. Until T-0235 was
//   there it compared two copies of the rule; now there is one, so the answers are written out.
// BAB-T2 §2 the page and the server run the same function; no second copy of the rule or of the words of the sign.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../src/branch-stages.mjs';

let M = null, why = ''; try { M = await import('../public/branch-about.js'); } catch (e) { why = e.message; }
const LONG = 'feature/2026-12-20-harbour-ledger-lists-every-ship-t0901', SECOND = 'feature/2026-12-20-harbour-crane-plan-by-the-week-t0901', SHIP = 'ship/2026-12-22-harbour-round-one', FIX = 'fix/t0108-lamp', NAMED = 'work/T-108-lamps_t0901', BARE = 'work/lamps';
const ACCENTS = `feature/${'é'.repeat(42)}`, SHIPS = `feature/${'\u{1F6A2}'.repeat(41)}`; // 50 and 49 signs
const t = (key, branch, fields, more = {}) => ({ key, name: `made-up ${key}`, category: 'Feature', branch, status: 'building', ...more, fields });
// board, then the text of each branch that has one
const TABLE = {
  'one ticket, one text': [[t('T-0901', LONG, { branchDescription: 'the ledger' })], { [LONG]: 'the ledger', [SECOND]: 'the ledger', [NAMED]: 'the ledger' }],
  'several branches in one field, a map for some, a text for the ticket': [[t('T-0108', `${SHIP}, ${FIX} + ${LONG}`, { branchDescription: 'the lamps', branchDescriptions: { [SHIP]: 'round one', [FIX]: ' a \n fix ' } })], { [SHIP]: 'round one', [FIX]: 'a   fix', [LONG]: 'the lamps' }],
  'a map in another ticket, two maps for one name': [[t('T-0901', '-', { branchDescription: 'by the name' }), t('T-0950', '', { branchDescriptions: { [LONG]: 'first map', [BARE]: 7, dev: 'the base' } }), t('T-0951', '', { branchDescriptions: { [LONG]: 'second map', [BARE]: 'lamps' } })], { [LONG]: 'first map', [BARE]: 'lamps', [SECOND]: 'by the name', [NAMED]: 'by the name' }],
  'named only, with and without a map': [[t('T-0901', '', { branchDescription: 'x', branchDescriptions: { [SECOND]: 'cranes' } }), t('T-0108', '', { branchDescription: 'y' })], { [SECOND]: 'cranes', [FIX]: 'y', [NAMED]: 'y' }],
  'two holders, the first has none': [[t('T-0960', BARE, {}), t('T-0961', BARE, { branchDescription: 'the second' }, { status: 'done' })], { [BARE]: 'the second' }],
  'values that are no text, marks, length': [[t('T-0901', LONG, { branchDescription: ['x'], branchDescriptions: 'x' }), t('T-0962', SECOND, { branchDescription: `‮a\u0000 b\t\tc ${'\u{1F6A2}'.repeat(400)}` }), t('T-0963', SHIP, { branchDescription: '​\n' })], { [SECOND]: `a b c ${'\u{1F6A2}'.repeat(294)}` }],
  'tickets that are not whole': [[null, {}, { key: 'T-0901' }, { key: 'T-0964', branch: null, fields: null }], {}],
  'no tickets': [[], {}],
};
const LONG_ENOUGH = new Set([LONG, SECOND, ACCENTS]);
test('BAB-T2 §1 the answer for each branch of each board', () => {
  assert.ok(M, `public/branch-about.js loads: ${why}`);
  for (const [what, [board, texts]] of Object.entries(TABLE)) for (const b of [LONG, SECOND, SHIP, FIX, NAMED, BARE, 'constructor', ACCENTS, SHIPS, 'dev', 'main']) {
    const text = Object.hasOwn(texts, b) ? texts[b] : null, long = LONG_ENOUGH.has(b), want = { text, missing: ['dev', 'main'].includes(b) ? null : long ? (text ? null : 'description') : text ? 'name' : 'both' };
    assert.deepEqual(M.aboutOf(b, board, true), want, `${what}: ${b}`); assert.deepEqual(M.aboutOf(b, M.ticketIndex(board)), want, `${what}, by index: ${b}`); assert.deepEqual(M.aboutOf(b, board, false), { text, missing: null }, `${what}, owes nothing: ${b}`);
  }
});
test('BAB-T2 §2 the Branches page and the lists run one function', () => {
  assert.ok(M, `public/branch-about.js loads: ${why}`); for (const f of ['aboutOf', 'ticketIndex', 'cleanText']) assert.equal(S[f] === M[f], true, `${f} of src/branch-stages.mjs is the one of public/branch-about.js`);
});
test('BAB-T2 §2 no second copy of the rule, and one wording of the sign', () => {
  assert.ok(M, `public/branch-about.js loads: ${why}`); const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.ok(!read('../src/branch-stages.mjs').includes('matchAll(/(?:^'), 'branch-stages.mjs finds T-numbers with a rule of its own'); assert.ok(read('../public/branches.js').includes(M.NAMELESS), `public/branches.js says "${M.NAMELESS}"`);
});
