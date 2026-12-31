// JCL-T4 [sev:high] Dev Desk T-0393 (D17): the rules of every other ticket stay as they were. Green before the code and green after it.
// Owner words (2026-12-29, verbatim): "add a close path for answered junior issues"
// Kept (owner 2026-11-19): "the final branch and the pull request are the owner's record, never an agent's."
// JCL-T4 s1 a normal ticket in each column, with and without an answer or a live fix: movesFor of the owner, of the manager and of a person equals test/fixtures/jcl-moves-base.json,
//   a table written down from the base (4116b37) before any code; 31 Dec 2026: an owner is offered Close from Waiting on you (JCL-T10), the one change · s2 the same with closers set · s3 an answer line in the owner words changes nothing on a normal ticket
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { at, fresh, json, normal } from './helpers/jcl-kit.mjs';

const TABLE = JSON.parse(readFileSync(new URL('./fixtures/jcl-moves-base.json', import.meta.url), 'utf8'));
const CASES = [['inbox', 'inbox', false, {}], ['ready', 'ready', false, {}], ['building', 'building', false, {}], ['paused', 'paused', false, {}], ['review', 'review', false, {}], ['waiting_owner', 'waiting_owner', false, {}],
  ['waiting_owner_pr', 'waiting_owner', true, {}], ['review_answered', 'review', false, { answer: 'B (design review)', designPick: 'A', live: '3f9c2ab' }]];
const WHO = ['owner', 'manager', 'lead'];

const same = (over, label, status, pr, fields, over2 = {}) => {
  const s = fresh(over); const t = normal(s, fields, over2); at(s, t.key, status, { pr });
  for (const who of WHO) assert.deepEqual(json(s.movesFor(t.key, who)), TABLE[label][who], `${label} ${who} ${JSON.stringify(over)}`);
  return { s, t };
};

test('JCL-T4 s1 a normal ticket in each column: where each person may move it is the table of the base', () => {
  assert.equal(Object.keys(TABLE).length, CASES.length);
  for (const [label, status, pr, fields] of CASES) same({}, label, status, pr, fields);
});

test('JCL-T4 s2 the same with closers set and an auto-move user: a closer gets no more on a normal ticket', () => {
  for (const [label, status, pr, fields] of CASES) same({ closers: ['lead'], autoMove: { user: 'auto' } }, label, status, pr, fields);
});

test('JCL-T4 s3 an answer line in the owner words and the words of a junior issue on a normal ticket change nothing', () => {
  for (const [label, status, pr] of CASES.slice(0, 7)) same({}, label, status, pr, { answer: 'B', live: '3f9c2ab' }, { ownerWords: 'A shelf\nOwner answer 12-29: B (design review)' });
  const { s, t } = same({}, 'waiting_owner_pr', 'waiting_owner', true, { answer: 'B' });
  const done = s.move(t.key, 'done', 'owner'); assert.equal(done.status, 'done'); assert.equal(done.fields.closedBy, undefined); assert.equal(done.fields.closedAt, undefined);
  assert.equal(s.get(t.key).history.filter((h) => h.action === 'moved').at(-1).detail.action, undefined, 'the move of today has no Close word');
});
