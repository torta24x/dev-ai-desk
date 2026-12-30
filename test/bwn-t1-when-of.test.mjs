// BWN-T1 [sev:high] Dev Desk T-0397 (D19): the one date rule of a branch, whenOf(facts), pure.
// Owner words (2026-12-30, verbatim): "on dev desk I need to abeable to see the last 7 days branche s"
// BWN-T1 s1 nothing known: no date and no kind; never now, a file time or movedAt.
// BWN-T1 s2 a live branch: the latest of pushed, commit and created; equal times follow the fixed order (R5).
// BWN-T1 s3 a branch with no commits of its own (nocommits): created, else commit; the base's commit date is not its date.
// BWN-T1 s4 a lightweight tag is "archived-commit", only when nothing else dates the row; an annotated tag is "archived".
// BWN-T1 s5 a live ref is never dated by a deletion or a tag (R8).
// BWN-T1 s6 a gone branch: merged, closed, deleted (with since), archived; the latest wins; merged then deleted keeps both.
// BWN-T1 s7 bad values (0, negative, NaN, text) are no event.
// BWN-T1 s8 pure: the input is not changed, the clock is not read, the answer has only its own keys.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { whenOf } from '../src/branch-when.mjs';

const D = (n) => 1_000_000_000_000 + n * 86_400_000; // day n of a made-up calendar, in ms

test('BWN-T1 s1 nothing known: no date, no kind, whatever else the facts carry', () => {
  for (const f of [undefined, {}, { live: true }, { live: false }, { live: true, now: D(99), movedAt: D(98), fileAt: D(97), tipAt: D(96) }, { live: false, movedAt: D(98), now: D(99) }]) assert.deepEqual(whenOf(f), { at: null, kind: null }, JSON.stringify(f));
});

test('BWN-T1 s2 live: the latest of pushed, commit and created, with its kind', () => {
  assert.deepEqual(whenOf({ live: true, created: D(1), pushed: D(5), commit: D(9) }), { at: D(9), kind: 'commit' });
  assert.deepEqual(whenOf({ live: true, created: D(1), pushed: D(9), commit: D(5) }), { at: D(9), kind: 'pushed' });
  assert.deepEqual(whenOf({ live: true, created: D(9), pushed: D(5), commit: D(1) }), { at: D(9), kind: 'created' });
  assert.deepEqual(whenOf({ live: true, commit: D(4) }), { at: D(4), kind: 'commit' });
  assert.deepEqual(whenOf({ live: true, created: D(4) }), { at: D(4), kind: 'created' });
  assert.deepEqual(whenOf({ live: true, pushed: D(4), created: null, commit: null }), { at: D(4), kind: 'pushed' });
});

test('BWN-T1 s2 equal times: pushed before commit before created', () => {
  assert.equal(whenOf({ live: true, pushed: D(3), commit: D(3), created: D(3) }).kind, 'pushed');
  assert.equal(whenOf({ live: true, commit: D(3), created: D(3) }).kind, 'commit');
  assert.equal(whenOf({ live: true, pushed: D(3), created: D(3) }).kind, 'pushed');
});

test('BWN-T1 s3 no commits of its own: created counts, the commit of the base does not', () => {
  assert.deepEqual(whenOf({ live: true, nocommits: true, created: D(4), commit: D(-80) }), { at: D(4), kind: 'created' });
  assert.deepEqual(whenOf({ live: true, nocommits: true, created: D(4), commit: D(40) }), { at: D(4), kind: 'created' }, 'also when the base commit is newer');
  assert.deepEqual(whenOf({ live: true, nocommits: true, created: null, commit: D(-80) }), { at: D(-80), kind: 'commit' }, 'created unknown: the commit, labelled so');
  assert.deepEqual(whenOf({ live: true, nocommits: true }), { at: null, kind: null });
});

test('BWN-T1 s4 a lightweight tag only dates a row nothing else dates; an annotated tag is archived', () => {
  assert.deepEqual(whenOf({ live: false, archivedCommit: D(5) }), { at: D(5), kind: 'archived-commit' });
  assert.deepEqual(whenOf({ live: false, archived: D(7), archivedCommit: D(5) }), { at: D(7), kind: 'archived' });
  assert.deepEqual(whenOf({ live: false, merged: D(2), archivedCommit: D(5) }), { at: D(2), kind: 'merged' }, 'the merge dates it, not the tag commit');
  assert.deepEqual(whenOf({ live: false, closed: D(2), archivedCommit: D(5) }), { at: D(2), kind: 'closed' });
  assert.deepEqual(whenOf({ live: false, deleted: { at: D(2) }, archivedCommit: D(5) }), { at: D(2), kind: 'deleted' });
  assert.notEqual(whenOf({ live: false, archivedCommit: D(5) }).kind, 'archived', 'a lightweight tag is never read as archived');
});

test('BWN-T1 s5 a live ref ignores a deletion and a tag', () => {
  assert.deepEqual(whenOf({ live: true, commit: D(1), deleted: { at: D(9), since: D(8) }, archived: D(9), archivedCommit: D(9) }), { at: D(1), kind: 'commit' });
  assert.deepEqual(whenOf({ live: true, deleted: { at: D(9) }, archived: D(8), archivedCommit: D(7) }), { at: null, kind: null }, 'only tag and deletion facts: still no date');
});

test('BWN-T1 s6 a gone branch: the latest event, the order for equal times, since only on deleted', () => {
  assert.deepEqual(whenOf({ live: false, merged: D(3), deleted: { at: D(6), since: D(4) } }), { at: D(6), kind: 'deleted', since: D(4) });
  assert.deepEqual(whenOf({ live: false, merged: D(6), deleted: { at: D(3), since: D(2) } }), { at: D(6), kind: 'merged' }, 'the merge is later than the deletion note');
  assert.deepEqual(whenOf({ live: false, merged: D(3), archived: D(8) }), { at: D(8), kind: 'archived' });
  assert.deepEqual(whenOf({ live: false, closed: D(5) }), { at: D(5), kind: 'closed' });
  assert.deepEqual(whenOf({ live: false, deleted: { at: D(5) } }), { at: D(5), kind: 'deleted' }, 'no since: none in the answer');
  const same = { live: false, archived: D(3), deleted: { at: D(3), since: D(1) }, merged: D(3), closed: D(3) };
  // Delta 2026-12-30 (T-0397, final review F1): a deletion the desk saw dates the branch, whatever tag it got: tag and deletion are one clean-up step.
  assert.equal(whenOf(same).kind, 'deleted'); assert.deepEqual(whenOf({ live: false, archived: D(8), deleted: { at: D(6), since: D(4) } }), { at: D(6), kind: 'deleted', since: D(4) }, 'tagged after the deletion');
  assert.equal(whenOf({ live: false, archived: D(3), merged: D(3) }).kind, 'archived', 'a tag with no deletion: as before');
  const { archived, ...noArchive } = same; assert.equal(whenOf(noArchive).kind, 'deleted');
  const { deleted, ...noDeleted } = noArchive; assert.equal(whenOf(noDeleted).kind, 'merged');
  const { merged, ...noMerged } = noDeleted; assert.equal(whenOf(noMerged).kind, 'closed');
});

test('BWN-T1 s7 values that are no time are no event', () => {
  for (const bad of [0, -5, NaN, Infinity, '2026-12-30', null, undefined, {}, []]) {
    assert.deepEqual(whenOf({ live: true, commit: D(2), pushed: bad, created: bad }), { at: D(2), kind: 'commit' }, `pushed/created ${String(bad)}`);
    assert.deepEqual(whenOf({ live: true, pushed: bad }), { at: null, kind: null }, `only ${String(bad)}`);
  }
  assert.deepEqual(whenOf({ live: false, deleted: { at: 'x', since: D(1) }, merged: D(3) }), { at: D(3), kind: 'merged' });
});

test('BWN-T1 s8 pure: input kept, clock not read, nothing but at, kind and since', () => {
  const facts = Object.freeze({ live: false, merged: D(3), deleted: Object.freeze({ at: D(6), since: D(4) }) });
  mock.method(Date, 'now', () => { throw new Error('the clock was read'); });
  try {
    const a = whenOf(facts), b = whenOf(facts); assert.deepEqual(a, b); assert.deepEqual(Object.keys(a).sort(), ['at', 'kind', 'since']);
    assert.deepEqual(Object.keys(whenOf({ live: true, commit: D(1) })).sort(), ['at', 'kind']); assert.deepEqual(Object.keys(whenOf({ live: true })).sort(), ['at', 'kind']);
  } finally { mock.restoreAll(); }
  assert.deepEqual(facts, { live: false, merged: D(3), deleted: { at: D(6), since: D(4) } });
});
