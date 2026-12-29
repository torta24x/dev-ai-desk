// JCL-T1 [sev:high] Dev Desk T-0393 (D17): an owner closes an answered junior issue in one step, from any open column.
// Owner words (2026-12-29, verbatim): "add a close path for answered junior issues"
// Kept (owner 2026-11-19): "the final branch and the pull request are the owner's record, never an agent's."
// JCL-T1 s1 each of the 6 open columns closes · s2 each answer form alone, a live id alone · s3 closedBy, closedAt, one history row, no claims
// JCL-T1 s4 every other field is as it was (the pause housekeeping of today is the only exception) · s5 asking (movesFor) says what move does and writes nothing
// JCL-T1 s6 close, reopen, close again: three rows · s7 the answer lines that are no answer
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OPEN_COLUMNS, at, fresh, json, junior, moved, rows } from './helpers/jcl-kit.mjs';

const ANSWERED = { answer: 'B (design review)' };
const ENTRY = (over = {}) => ({ ok: true, door: 'close', by: 'fields.answer', shown: 'B (design review)', auto: false, live: null, ...over });

test('JCL-T1 s1 an owner closes an answered junior issue from each of the 6 open columns, with no pull request and no proof', () => {
  for (const status of OPEN_COLUMNS) {
    const s = fresh(); const t = junior(s, ANSWERED); at(s, t.key, status);
    const done = s.move(t.key, 'done', 'owner', { door: 'close' });
    assert.equal(done.status, 'done', status); assert.equal(done.fields.closedBy, 'owner', status);
    assert.equal(done.finalBranch ?? null, null, 'the door never writes the final branch'); assert.equal(done.fields.pr, undefined, 'nor the pull request');
    // the page asks without the word `door` too (a drag, the menu): the same ticket, the same result
    const s2 = fresh(); const t2 = junior(s2, ANSWERED); at(s2, t2.key, status);
    assert.equal(s2.move(t2.key, 'done', 'owner').status, 'done', `${status} without the door word`);
  }
});

test('JCL-T1 s2 each answer form alone closes; so does a live fix alone', () => {
  const forms = [
    ['fields.answer', { answer: 'B (design review)' }, {}],
    ['fields.designPick', { designPick: 'A' }, {}],
    ['ownerWords', {}, { ownerWords: 'The lamp is dim\nOwner answer 12-29: B (design review)' }],
    ['fields.live', { live: '3f9c2ab' }, {}], ['fields.live', { live: 'a'.repeat(40) }, {}], ['fields.deployed', { deployed: 'ABCDEF1' }, {}],
  ];
  for (const [by, fields, over] of forms) {
    const s = fresh(); const t = junior(s, fields, over);
    const where = s.movesFor(t.key, 'owner'); assert.equal(where.done.ok, true, `${by} ${JSON.stringify(fields)}`); assert.equal(json(where.done).door, 'close'); assert.equal(json(where.done).by, by);
    assert.equal(s.move(t.key, 'done', 'owner', { door: 'close' }).status, 'done', by);
  }
  // what the confirm shows: the answer, and the live id when there is one
  const s = fresh(); const t = junior(s, { answer: 'B (design review).', live: '3f9c2ab' });
  assert.deepEqual(json(s.movesFor(t.key, 'owner').done), ENTRY({ live: '3f9c2ab', shown: 'B (design review)' }), 'no full stop at the end of what is shown');
  const o = junior(s, {}, { ownerWords: 'The lamp is dim\nOwner answer 12-29: B (design review)' });
  assert.deepEqual(json(s.movesFor(o.key, 'owner').done), ENTRY({ by: 'ownerWords', shown: 'Owner answer 12-29: B (design review)' }));
  const p = junior(s, { designPick: 'C' }); assert.deepEqual(json(s.movesFor(p.key, 'owner').done), ENTRY({ by: 'fields.designPick', shown: 'C' }));
  const l = junior(s, { live: '3f9c2ab' }); assert.deepEqual(json(s.movesFor(l.key, 'owner').done), ENTRY({ by: 'fields.live', shown: '', live: '3f9c2ab' }));
  const long = junior(s, { answer: `${'x'.repeat(100)}\nsecond line` }); const w = json(s.movesFor(long.key, 'owner').done); assert.equal(w.shown.length, 80, 'first line, 80 characters at most');
});

test('JCL-T1 s3 the close sets closedBy and closedAt (the same time as endedAt), writes one Close row, and frees the claims', () => {
  for (const status of OPEN_COLUMNS) {
    const s = fresh(); const t = junior(s, ANSWERED); at(s, t.key, status); s.claim(t.key, ['src/zz-lamp.mjs'], 'manager');
    assert.deepEqual(s.get(t.key).claims, ['src/zz-lamp.mjs']); const rowsBefore = moved(s, t.key).length;
    const done = s.move(t.key, 'done', 'owner', { door: 'close' }); const got = s.get(t.key);
    assert.equal(got.fields.closedBy, 'owner'); assert.ok(got.endedAt, 'endedAt is set'); assert.equal(got.fields.closedAt, got.endedAt, 'closedAt is endedAt'); assert.equal(done.fields.closedAt, done.endedAt);
    assert.deepEqual(got.claims, [], `${status}: no claims after a close`);
    const rowsAfter = moved(s, t.key); assert.equal(rowsAfter.length, rowsBefore + 1, 'one new moved row');
    const { by, ...rest } = rowsAfter.at(-1).detail; assert.deepEqual(rest, { from: status, to: 'done', action: 'Close' }); assert.equal(typeof by, 'string', 'the row says by what (the plan does not say whether the name or the answer)'); assert.ok(by.length > 0);
    assert.equal(rowsAfter.at(-1).who, 'owner', 'the row is the closer\'s');
    assert.equal(done.action ?? null, null, 'no prompt, no transitions row');
  }
});

test('JCL-T1 s4 every field but closedBy and closedAt is as it was; the pause housekeeping of today is the only difference', () => {
  for (const status of OPEN_COLUMNS) {
    const s = fresh(); const t = junior(s, { ...ANSWERED, shots: ['/made-up/lamp-1.png'], blocker: 'No access to the room' }); at(s, t.key, status);
    if (status === 'building') s.update(t.key, { fields: { pauseRequested: { by: 'owner' } } }, 'manager');
    const before = json(s.get(t.key)); s.move(t.key, 'done', 'owner', { door: 'close' }); const after = json(s.get(t.key));
    const f = { ...before.fields }; if (status === 'building') delete f.pauseRequested; if (status === 'paused') { f.lastPauseFile = f.pauseFile; delete f.pauseFile; }
    const { closedBy, closedAt, ...afterFields } = after.fields; assert.ok(closedBy && closedAt);
    assert.deepEqual(afterFields, f, `${status}: fields`);
    const strip = ({ status: _s, endedAt: _e, updatedAt: _u, fields: _f, history: _h, claims: _c, ...rest }) => rest;
    assert.deepEqual(strip(after), strip(before), `${status}: every other column`);
    assert.equal(after.status, 'done'); assert.notEqual(after.endedAt, before.endedAt); assert.notEqual(after.updatedAt, before.updatedAt);
  }
});

test('JCL-T1 s5 movesFor tells what move does, and writes nothing', () => {
  for (const status of OPEN_COLUMNS) {
    const s = fresh(); const t = junior(s, ANSWERED); at(s, t.key, status);
    const before = rows(s, t.key); const where = s.movesFor(t.key, 'owner');
    assert.deepEqual(json(where.done), ENTRY(), status); assert.deepEqual(rows(s, t.key), before, 'asking writes nothing (updatedAt, history, claims)');
    const done = s.move(t.key, 'done', 'owner', { door: 'close' }); assert.equal(done.status, 'done', 'what was offered is done');
  }
  // an auto pick (written by the auto-move user) is told as such
  const s = fresh(); const t = junior(s, {}); s.update(t.key, { fields: { designPick: 'B' } }, 'auto');
  assert.deepEqual(json(s.movesFor(t.key, 'owner').done), ENTRY({ by: 'fields.designPick', shown: 'B', auto: true }));
  const q = junior(s, {}); s.update(q.key, { fields: { designPick: 'B' } }, 'owner');
  assert.equal(json(s.movesFor(q.key, 'owner').done).auto, false, 'a pick an owner wrote is not automatic');
  const r = junior(s, { designPick: 'B' }, {}); assert.equal(json(s.movesFor(r.key, 'owner').done).auto, false, 'made with the ticket by the owner');
});

test('JCL-T1 s6 close, reopen, close again: Done again, a new closedAt, three moved rows', () => {
  const s = fresh(); const t = junior(s, ANSWERED);
  s.move(t.key, 'done', 'owner', { door: 'close' }); const first = s.get(t.key).fields.closedAt;
  s.move(t.key, 'inbox', 'owner', { door: 'reopen' });
  s.move(t.key, 'done', 'owner', { door: 'close' }); const got = s.get(t.key);
  assert.equal(got.status, 'done'); assert.equal(got.fields.closedBy, 'owner'); assert.ok(got.fields.closedAt >= first); assert.equal(got.fields.closedAt, got.endedAt);
  assert.deepEqual(moved(s, t.key).map((h) => h.detail.action), ['Close', 'Reopen', 'Close']);
});

test('JCL-T1 s7 a line that is no answer, or an answer that is not a letter, does not close', () => {
  const lines = ['Owner answer 12-29: a decision is pending', 'I will look', 'Owner answer 12-29: s (skip)', 'Owner answer 12-29: B and then more text', 'Owner answer 12-9: B', 'owner answer 12-29: B', 'Owner answer 12-29: I'];
  for (const line of lines) {
    const s = fresh(); const t = junior(s, {}, { ownerWords: `The lamp is dim\n${line}` });
    assert.deepEqual(json(s.movesFor(t.key, 'owner').done), { ok: false, reason: 'No answer recorded', code: 'no_answer' }, line);
  }
  // the last answer line counts; one with a full stop and trailing blanks is an answer
  const s = fresh(); const t = junior(s, {}, { ownerWords: 'The lamp is dim\nOwner answer 12-28: a decision is pending\nOwner answer 12-29: A (first pick).  ' });
  const w = json(s.movesFor(t.key, 'owner').done); assert.equal(w.ok, true); assert.equal(w.by, 'ownerWords'); assert.match(w.shown, /^Owner answer 12-29: A \(first pick\)/);
});

test('JCL-T1 s8 closedAt is the very time of endedAt, also when the clock moves between two readings', () => {
  const Real = Date; let n = 0; const Fake = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + (++n) * 1000); } static now() { return Real.now() + (++n) * 1000; } };
  const s = fresh(); const t = junior(s, ANSWERED);
  globalThis.Date = Fake;
  try { const done = s.move(t.key, 'done', 'owner', { door: 'close' }); assert.ok(done.endedAt); assert.equal(done.fields.closedAt, done.endedAt); assert.equal(s.get(t.key).fields.closedAt, s.get(t.key).endedAt); }
  finally { globalThis.Date = Real; }
});
