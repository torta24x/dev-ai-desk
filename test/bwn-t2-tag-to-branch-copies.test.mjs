// BWN-T2 [sev:high] Dev Desk T-0397 (D19): an archive tag stands for a branch; the same branch is never two rows; copies and helpers make none.
// Owner words (2026-12-30, verbatim): "on dev desk I need to abeable to see the last 7 days branche s"
// BWN-T2 s1 tagTarget: the full name, then the name without its first folder; a valid -MMDD ending is dropped; "/" may be written "-".
// BWN-T2 s2 tagTarget: nothing deeper than the first folder (x/y/dev is not dev); two known names with one dashed form: no match; no invented slash.
// BWN-T2 s3 tagTarget: hidden = pre-fold- segments, the caller's hidden names and base branches.
// BWN-T2 s4 real tags in a temp repo, window=all: a live branch with a tag of its name stays live and gets no second row.
// BWN-T2 s5 a merged and deleted branch with a dashed tag: one row.
// BWN-T2 s6 tag-only rows: lightweight = archived-commit, annotated = archived, the date folder is dropped, an invalid ending is no match.
// BWN-T2 s7 no row: pre-fold, ci-try, e2e-try, a copy of a live tip or of a merged head, tags outside refs/tags/archive; twins on one commit = one row.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tagTarget } from '../src/branch-when.mjs';
import { DAY, H, NOW, allRows, box, byBranch, desk, namesOf, repoOf, repoRow } from './helpers/bwn-box.mjs';

const known = (...n) => ({ known: new Set(n) });

test('BWN-T2 s1 tag to branch: exact, the -MMDD ending, the first folder, "/" as "-"', () => {
  assert.deepEqual(tagTarget('archive/work/x', known('work/x')), { branch: 'work/x', matched: true, hidden: false });
  assert.equal(tagTarget('archive/work/x-1223', known('work/x')).branch, 'work/x', 'the -1223 ending');
  assert.equal(tagTarget('archive/work/x-1223', known('work/x')).matched, true);
  assert.equal(tagTarget('archive/work/x-0101', known('work/x')).matched, true, 'first of January');
  assert.equal(tagTarget('archive/work/x-1231', known('work/x')).matched, true, '31 December');
  assert.deepEqual(tagTarget('archive/2026-12-23/work/x', known('work/x')), { branch: 'work/x', matched: true, hidden: false }, 'without its first folder');
  assert.equal(tagTarget('archive/2026-12-23/work/x', known('2026-12-23/work/x', 'work/x')).branch, '2026-12-23/work/x', 'the full name is tried first');
  assert.equal(tagTarget('archive/feature-2026-12-24-foo-bar', known('feature/2026-12-24-foo-bar')).branch, 'feature/2026-12-24-foo-bar', 'dashed');
  assert.equal(tagTarget('archive/feature-2026-12-24-foo-bar-1226', known('feature/2026-12-24-foo-bar')).branch, 'feature/2026-12-24-foo-bar', 'dashed with the ending');
  assert.equal(tagTarget('archive/work/x-1223', known('work/x-1223')).branch, 'work/x-1223', 'a name that really has the ending');
});

test('BWN-T2 s2 no deeper suffix, no invented slash, no guess between two', () => {
  assert.deepEqual(tagTarget('archive/x/y/dev', known('dev')), { branch: 'x/y/dev', matched: false, hidden: false }, 'x/y/dev is not dev');
  assert.equal(tagTarget('archive/a/b/c/work/x', known('work/x')).matched, false, 'three folders deep');
  for (const bad of ['work/x-1323', 'work/x-1232', 'work/x-0007', 'work/x-0001', 'work/x-12']) assert.deepEqual(tagTarget(`archive/${bad}`, known('work/x')), { branch: bad, matched: false, hidden: false }, bad);
  assert.deepEqual(tagTarget('archive/a-b-c', known('a/b-c', 'a-b/c')), { branch: 'a-b-c', matched: false, hidden: false }, 'two known names, one dashed form');
  assert.equal(tagTarget('archive/a-b-c', known('a/b-c')).branch, 'a/b-c', 'one known name: a match');
  assert.deepEqual(tagTarget('archive/feature-new-thing', known('work/x')), { branch: 'feature-new-thing', matched: false, hidden: false }, 'no slash is made up');
  assert.deepEqual(tagTarget('archive/2026-12-20/foo', known()), { branch: 'foo', matched: false, hidden: false }, 'a leading date folder is dropped');
  assert.equal(tagTarget('archive/work/other', known('work/x')).matched, false);
});

test('BWN-T2 s3 hidden: pre-fold segments, the caller\'s names, base branches', () => {
  assert.equal(tagTarget('archive/pre-fold-work/x', known()).hidden, true);
  assert.equal(tagTarget('archive/work/pre-fold-x', known()).hidden, true, 'a segment that starts with pre-fold-');
  assert.equal(tagTarget('archive/2026-12-20/pre-fold-x', known()).hidden, true);
  assert.equal(tagTarget('archive/work/prefold-x', known()).hidden, false);
  assert.equal(tagTarget('archive/work/x-pre-fold-y', known()).hidden, false, 'pre-fold- must start a segment');
  assert.equal(tagTarget('archive/ci-try/abc', { known: new Set(), hidden: (n) => n.startsWith('ci-try/') }).hidden, true, 'the caller says so');
  assert.equal(tagTarget('archive/work/ok', { known: new Set(), hidden: (n) => n.startsWith('ci-try/') }).hidden, false);
  assert.equal(tagTarget('archive/dev', { known: new Set(), base: (n) => n === 'dev' }).hidden, true, 'a base branch');
  assert.equal(tagTarget('archive/work/dev-copy', { known: new Set(), base: (n) => n === 'dev' }).hidden, false);
});

// ---- real tags in a temp repo ----
// alpha: main; live work/real-live (cut 3 days ago, commit 2 days ago); the answer of GitHub has one merged PR whose branch is gone.
function world(t) {
  const x = box(t, 'bwn-t2-'); x.init('alpha'); x.remote('alpha');
  x.cut('alpha', 'work/real-live', 'main', NOW - 3 * DAY); const live = x.commit('alpha', 'T-0901 the live one', NOW - 2 * DAY); x.leave('alpha', NOW - 2 * DAY);
  x.push('alpha', ['main', 'work/real-live'], NOW - 2 * DAY - H);
  const merged = x.git('alpha', ['commit-tree', x.git('alpha', ['rev-parse', 'main^{tree}']), '-p', 'main', '-m', 'T-0902 merged work'], NOW - 3 * DAY);
  const tag = (name, at, o) => x.tagged('alpha', name, at, o);
  const tags = {
    liveEnding: tag('archive/work/real-live-1223', NOW - 4 * DAY),
    tagOnly: tag('archive/work/tag-only', NOW - 3 * DAY),
    dated: tag('archive/2026-12-20/work/dated-folder', NOW - 2 * DAY),
    annotated: tag('archive/work/annotated-one', NOW - 3 * DAY, { annotated: true, tagAt: NOW - 1 * DAY }),
    badEnding: tag('archive/work/real-live-1323', NOW - 5 * DAY),
    old: tag('archive/work/long-ago', NOW - 20 * DAY),
    dashed: null, preFold: tag('archive/pre-fold-work/hidden-one', NOW - 1 * DAY), preFoldIn: tag('archive/work/pre-fold-b', NOW - 1 * DAY),
    ciTry: tag('archive/ci-try/abc123', NOW - 1 * DAY), e2eTry: tag('archive/e2e-try/zzz', NOW - 1 * DAY),
    deep: tag('archive/x/y/main', NOW - 2 * DAY),
  };
  x.git('alpha', ['tag', 'archive/feature-2026-12-24-dash-merge', merged], NOW - 3 * DAY); // the dashed tag of a merged and deleted branch
  x.git('alpha', ['tag', 'archive/old/copy-of-live', live], NOW - 2 * DAY); // a copy of a live tip
  x.git('alpha', ['tag', 'archive/other/copy-of-merged', merged], NOW - 2 * DAY); // a copy of a merged head
  const twin = x.tagged('alpha', 'archive/work/twin-a', NOW - 2 * DAY); x.git('alpha', ['tag', 'archive/work/twin-b', twin], NOW - 2 * DAY);
  x.git('alpha', ['tag', 'v1.0', live], NOW - 2 * DAY); x.git('alpha', ['tag', 'notes/archive/side', tags.tagOnly], NOW - 2 * DAY); // not under refs/tags/archive/
  const prs = { alpha: [{ number: 7, branch: 'feature/2026-12-24-dash-merge', head: merged, base: 'main', state: 'merged', mergedAt: NOW - 2 * DAY, createdAt: NOW - 4 * DAY }] };
  const d = desk(t, x, [repoOf0(x)], { prs }); return { x, d, live, merged, twin };
}
const repoOf0 = (x) => repoRow(x, 'alpha', { remote: 'gh', github: 'acme/alpha' });

test('BWN-T2 s4 a live branch with a tag of its name stays live: one row, not grey', async (t) => {
  const { d } = world(t); await d.read(); const a = await d.window('all');
  const rows = byBranch(a, 'work/real-live'); assert.equal(rows.length, 1, 'one row');
  assert.equal(rows[0].gone, null); assert.notEqual(rows[0].state, 'gone');
  assert.deepEqual(rows[0].when, { at: NOW - 2 * DAY, kind: 'commit' }, 'dated by its own commit, not by the tag');
  assert.equal(byBranch(a, 'work/real-live-1223').length, 0, 'no second row from the -1223 tag');
  assert.deepEqual(allRows(a).filter((r) => r.branch === 'main').map((r) => r.gone), allRows(a).filter((r) => r.branch === 'main').map(() => null), 'the end branch is never gone');
  const ids = allRows(a).map((r) => r.id); assert.equal(new Set(ids).size, ids.length, 'each id once in the whole answer');
});

test('BWN-T2 s5 merged, deleted and tagged with a dashed name: one row that keeps the merge', async (t) => {
  const { d } = world(t); await d.read(); const a = await d.window('all');
  const rows = byBranch(a, 'feature/2026-12-24-dash-merge'); assert.equal(rows.length, 1);
  assert.equal(rows[0].state, 'merged'); assert.equal(rows[0].when.kind, 'merged'); assert.equal(rows[0].when.at, NOW - 2 * DAY);
  assert.equal(byBranch(a, 'feature-2026-12-24-dash-merge').length, 0, 'the dashed name is no row of its own');
  assert.equal(allRows(a).filter((r) => /dash-merge/.test(r.branch)).length, 1);
});

test('BWN-T2 s6 tag-only rows: kind by tag type, shown name, date folder, invalid ending', async (t) => {
  const { d } = world(t); await d.read(); const a = await d.window('all');
  const one = (n) => { const r = byBranch(a, n); assert.equal(r.length, 1, n); return r[0]; };
  assert.deepEqual([one('work/tag-only').gone, one('work/tag-only').when], ['archived', { at: NOW - 3 * DAY, kind: 'archived-commit' }], 'lightweight: its commit date, labelled so');
  assert.deepEqual([one('work/annotated-one').gone, one('work/annotated-one').when], ['archived', { at: NOW - 1 * DAY, kind: 'archived' }], 'annotated: the tagger date');
  assert.equal(one('work/dated-folder').gone, 'archived', 'the date folder is dropped');
  assert.equal(byBranch(a, '2026-12-20/work/dated-folder').length, 0);
  assert.deepEqual(one('work/real-live-1323').when, { at: NOW - 5 * DAY, kind: 'archived-commit' }, 'month 13 is no ending: a row of its own');
  assert.equal(one('x/y/main').gone, 'archived', 'x/y/main is not main');
  for (const r of ['work/tag-only', 'work/annotated-one', 'work/dated-folder']) assert.equal(one(r).state, 'gone', r);
  assert.equal(repoOf(a).counts.window.archived, 7, 'archived-only rows counted: tag-only, annotated-one, dated-folder, real-live-1323, x/y/main, the twin, long-ago');
  assert.equal(repoOf(a).counts.window.total, allRows(a).filter((r) => !(r.state === 'gone' && r.gone === 'archived')).length, 'total leaves archived-only rows out');
  assert.equal(repoOf(await d.window('7')).counts.window.archived, 6, '7 days: the same without long-ago');
  const w7 = await d.window('7'); assert.equal(byBranch(w7, 'work/long-ago').length, 0, '20 days old: not in 7 days'); assert.equal(byBranch(a, 'work/long-ago').length, 1, 'but in all');
  assert.equal(byBranch(await d.window('30'), 'work/long-ago').length, 1, 'and in 30 days');
});

test('BWN-T2 s7 no row for helpers, copies and tags outside the archive; twins make one', async (t) => {
  const { d } = world(t); await d.read(); const a = await d.window('all'), names = namesOf(a);
  for (const n of ['pre-fold-work/hidden-one', 'work/hidden-one', 'work/pre-fold-b', 'ci-try/abc123', 'e2e-try/zzz', 'old/copy-of-live', 'other/copy-of-merged', 'v1.0', 'notes/archive/side', 'side']) assert.equal(names.includes(n), false, `no row ${n}`);
  assert.equal(names.filter((n) => /twin/.test(n)).length, 1, 'two tags on one commit: one row');
  assert.equal(names.some((n) => /pre-fold/.test(n)), false);
  const all = JSON.stringify(a); assert.doesNotMatch(all, /pre-fold|ci-try|e2e-try/, 'not even as text');
});
