// BWN-T3 [sev:high] Dev Desk T-0397 (D19): the ledger of deletions, over read rounds, in a temp state file.
// Owner words (2026-12-30, verbatim): "on dev desk I need to abeable to see the last 7 days branche s"
// BWN-T3 s1 one miss records nothing (also with a remote, where a round builds twice); the second complete miss records: at = first miss, since = last read that had it.
// BWN-T3 s2 a failed read in between changes nothing: not a miss, not a deletion of everything.
// BWN-T3 s3 an empty read (no local refs, or no heads from the remote) deletes nothing.
// BWN-T3 s4 a partial read (the remote did not answer) is no miss.
// BWN-T3 s5 a restart in between: the state file holds the first miss; a deletion during the stop is found with a wide since.
// BWN-T3 s6 a ref that comes back: the live row wins, no second row, the record is gone from the file, and it takes two misses again.
// BWN-T3 s7 an old state file (no ledger) and a broken ledger load; nothing throws; version stays 1; a first read is a baseline.
// BWN-T3 s8 another folder or remote under the same name is a new baseline: no deletions.
// BWN-T3 s9 a removed git worktree records nothing.
// BWN-T3 s10 the ledger time is not rewritten by each round; s11 a tag seen after the baseline reads as archived at that read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { DAY, H, MIN, NOW, allRows, box, byBranch, desk, repoRow, seedState } from './helpers/bwn-box.mjs';

const R = (n) => NOW + n * 5 * MIN; // the clock of the n-th round when each round starts 5 minutes after the one before
function world(t, { tags = false } = {}) {
  const x = box(t, 'bwn-t3-'); x.init('alpha'); x.remote('alpha');
  for (const [b, at] of [['work/keep', NOW - 2 * DAY], ['work/doomed', NOW - 1 * DAY]]) { x.cut('alpha', b, 'main', at - H); x.commit('alpha', `T-0901 on ${b}`, at); x.leave('alpha', at); }
  x.push('alpha', ['main', 'work/keep', 'work/doomed'], NOW - 1 * DAY);
  if (tags) x.tagged('alpha', 'archive/work/first-tag', NOW - 3 * DAY);
  const d = desk(t, x, [repoRow(x, 'alpha', { remote: 'gh' })]);
  const drop = (b = 'work/doomed') => { x.git('alpha', ['branch', '-q', '-D', b]); x.git('alpha', ['push', '-q', 'gh', `:${b}`]); }; // gone here and on the remote
  return { x, d, drop };
}
const gone = (a, b = 'work/doomed') => byBranch(a, b).filter((r) => r.gone || r.state === 'gone');
const fails = (d, test) => d.say((file, args) => { if (file === 'git' && test(args)) throw Object.assign(new Error('boom'), { code: 128, stderr: 'fatal' }); });
const refRead = (a) => a[0] === 'for-each-ref' && !a.includes('refs/tags/archive');

test('BWN-T3 s1 one complete miss is no deletion; the second one is, dated by the first miss', async (t) => {
  const { d, drop } = world(t); await d.read(); // round 1: the baseline
  assert.equal(byBranch(await d.window('all'), 'work/doomed').length, 1, 'live now'); assert.equal(gone(await d.window('all')).length, 0);
  drop(); await d.read(); // round 2: the first miss
  assert.equal(byBranch(await d.window('all'), 'work/doomed').length, 0, 'one miss: no row, in no window');
  await d.read(); // round 3: the second miss
  const rows = byBranch(await d.window('all'), 'work/doomed'); assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].gone, rows[0].state, rows[0].when], ['deleted', 'gone', { at: R(2), kind: 'deleted', since: R(1) }]);
  assert.equal(byBranch(await d.window('all'), 'work/keep')[0].gone, null, 'what stands is not touched');
  assert.equal(byBranch(await d.window('7'), 'work/doomed').length, 1, 'in 7 days');
  assert.equal(byBranch(await d.window('today'), 'work/doomed').length, 1, 'deleted at 20:10 UTC = 01:40 on 31 Dec in India: today');
});

test('BWN-T3 s2 a failed read in between is no miss and deletes nothing', async (t) => {
  const { d, drop } = world(t); await d.read(); drop(); await d.read(); // the first miss at round 2
  fails(d, refRead); await d.read(); await d.read(); // two failed rounds (3 and 4)
  for (const p of (await d.window('all')).repos) assert.equal(p.read.git.ok, false, 'the read says it failed');
  let a = await d.window('all'); assert.equal(gone(a).length, 0, 'no deletion from a failed read'); assert.equal(gone(a, 'work/keep').length, 0); assert.equal(byBranch(a, 'work/keep')[0].gone, null);
  assert.equal(allRows(a).filter((r) => r.gone).length, 0, 'nothing at all is gone');
  d.say(null); await d.read(); a = await d.window('all'); // round 5: the second complete miss
  assert.deepEqual(byBranch(a, 'work/doomed').map((r) => r.when), [{ at: R(2), kind: 'deleted', since: R(1) }], 'at = the first miss (round 2), since = the last round that had it (round 1)');
});

test('BWN-T3 s3 an empty read deletes nothing', async (t) => {
  const { d } = world(t); await d.read(); // baseline
  d.say((file, args) => (file === 'git' && refRead(args) ? '' : undefined)); // git answers with no ref at all
  await d.read(); await d.read(); await d.read();
  let a = await d.window('all'); assert.equal(allRows(a).filter((r) => r.gone).length, 0, 'two empty reads and more: no deletion');
  d.say(null); await d.read(); a = await d.window('all');
  for (const b of ['work/keep', 'work/doomed']) { const r = byBranch(a, b); assert.equal(r.length, 1, b); assert.equal(r[0].gone, null, b); assert.notEqual(r[0].state, 'gone', b); }
});

test('BWN-T3 s3 a remote that names no branch at all deletes nothing', async (t) => {
  const { x, d } = world(t); x.cut('alpha', 'work/remote-only', 'main', NOW - H); x.commit('alpha', 'T-0902 only there', NOW - H); x.leave('alpha', NOW - H);
  x.push('alpha', ['work/remote-only'], NOW - H); x.git('alpha', ['branch', '-q', '-D', 'work/remote-only']); x.git('alpha', ['update-ref', '-d', 'refs/remotes/gh/work/remote-only']);
  await d.read(); assert.equal(byBranch(await d.window('all'), 'work/remote-only').length, 1, 'known by the remote heads alone');
  d.say((file, args) => (file === 'git' && args[0] === 'ls-remote' ? '' : undefined));
  await d.read(); await d.read(); await d.read();
  const a = await d.window('all'); assert.equal(gone(a, 'work/remote-only').length, 0, 'an empty answer of the remote is no list of deletions');
  assert.equal(allRows(a).filter((r) => r.gone).length, 0);
});

test('BWN-T3 s4 a remote that did not answer: no miss', async (t) => {
  const { d, drop } = world(t); await d.read(); drop();
  fails(d, (a) => a[0] === 'ls-remote'); await d.read(); await d.read(); // rounds 2 and 3: the local refs are read, the remote is not
  assert.equal(gone(await d.window('all')).length, 0, 'two partial rounds are no two misses');
  d.say(null); await d.read(); assert.equal(gone(await d.window('all')).length, 0, 'round 4: the first complete miss'); // the second failure held the remote for 4 minutes: round 4 is 5 minutes on
  await d.read();
  const rows = gone(await d.window('all')); assert.equal(rows.length, 1, 'round 5: two complete misses');
  assert.deepEqual(rows[0].when, { at: R(4), kind: 'deleted', since: R(1) }, 'the first complete miss is round 4; the last read that had it is round 1');
});

test('BWN-T3 s5 a restart in between: the first miss is in the file', async (t) => {
  const { d, drop } = world(t); await d.read(); drop(); await d.read(); // the first miss (round 2), saved
  d.restart(); await d.read(); // round 3 of a new process: the second miss
  const rows = gone(await d.window('all')); assert.equal(rows.length, 1); assert.deepEqual(rows[0].when, { at: R(2), kind: 'deleted', since: R(1) });
});

test('BWN-T3 s5 a deletion during the stop: found after two rounds of the new process, with a wide since', async (t) => {
  const { d, drop } = world(t); await d.read(); // round 1, then the desk stops
  drop(); d.move(2 * H); d.restart(); await d.read(); assert.equal(gone(await d.window('all')).length, 0, 'the first round after the stop is the first miss');
  await d.read(); const rows = gone(await d.window('all')); assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].when, { at: R(1) + 2 * H + 5 * MIN, kind: 'deleted', since: R(1) }, 'since = the last read before the stop');
});

test('BWN-T3 s6 a ref that comes back is live again, once, and its record is gone', async (t) => {
  const { x, d, drop } = world(t); const tip = x.sha('alpha', 'work/doomed'); await d.read(); drop(); await d.read(); await d.read();
  assert.equal(gone(await d.window('all')).length, 1, 'recorded');
  x.git('alpha', ['branch', '-q', 'work/doomed', tip], NOW - H); x.push('alpha', ['work/doomed'], NOW - H); await d.read();
  const a = await d.window('all'), rows = byBranch(a, 'work/doomed'); assert.equal(rows.length, 1, 'one row, not a live one and a gone one');
  assert.deepEqual([rows[0].gone, rows[0].state === 'gone'], [null, false]);
  const led = d.state().ledger.alpha; assert.equal(Object.keys(led.gone ?? {}).includes('work/doomed'), false, 'removed from the file');
  drop(); await d.read(); assert.equal(gone(await d.window('all')).length, 0, 'deleted again: one miss is again no deletion');
});

test('BWN-T3 s7 an old state file and a broken ledger load; version stays 1', async (t) => {
  for (const [what, ledger] of [['no ledger key', undefined], ['a word', 'x'], ['a list', []], ['a number for the project', { alpha: 5 }], ['wrong shapes inside', { alpha: { of: 7, at: 'z', refs: 'x', gone: [1, 2], tags: null } }],
    ['junk entries', { alpha: { of: 'abc', at: 1, refs: { a: 'bad' }, gone: { 'ghost/branch': { at: 'zz', since: null } }, tags: { t: 'q' } } }]]) {
    const x = box(t, 'bwn-t3-old-'); x.init('alpha'); x.remote('alpha'); x.cut('alpha', 'work/a', 'main', NOW - DAY); x.commit('alpha', 'T-0903 a', NOW - DAY); x.leave('alpha', NOW - DAY); x.push('alpha', ['main', 'work/a'], NOW - DAY);
    seedState(x, ledger === undefined ? {} : { ledger });
    const d = desk(t, x, [repoRow(x, 'alpha', { remote: 'gh' })]); await d.read();
    const a = await d.window('all'); assert.equal(byBranch(a, 'work/a').length, 1, what); assert.equal(byBranch(a, 'ghost/branch').length, 0, `${what}: no row from a junk entry`);
    assert.equal(allRows(a).filter((r) => r.gone).length, 0, `${what}: a first read is a baseline`);
    if (ledger === undefined) assert.equal(d.errors().some((e) => /state file/.test(e)), false, 'an old file with no ledger is read without a word');
    assert.equal(d.state().v, 1, `${what}: the version stays 1`); assert.equal(typeof d.state().ledger, 'object', `${what}: a ledger is written`);
  }
});

test('BWN-T3 s8 the same name over another folder is a new baseline: no deletions', async (t) => {
  const { x, d } = world(t); await d.read(); x.init('elsewhere'); x.cut('elsewhere', 'work/other', 'main', NOW - H); x.commit('elsewhere', 'T-0904 other', NOW - H); x.leave('elsewhere', NOW - H);
  d.restart([{ name: 'alpha', dir: join(x.top, 'elsewhere'), main: 'main' }]); await d.read(); await d.read(); await d.read();
  const a = await d.window('all'); assert.equal(allRows(a).filter((r) => r.gone).length, 0, 'nothing is called deleted because it is not in the other folder');
  for (const n of ['work/keep', 'work/doomed']) assert.equal(byBranch(a, n).length, 0, `${n} is not a row of another folder`);
  assert.equal(byBranch(a, 'work/other').length, 1);
});

test('BWN-T3 s9 a git worktree removed, or its folder deleted: the ref stays, nothing is recorded', async (t) => {
  const { x, d } = world(t); const wt = join(x.top, 'wt-keep'), lost = join(x.top, 'wt-doomed'); x.git('alpha', ['worktree', 'add', '-q', wt, 'work/keep'], NOW - H); x.git('alpha', ['worktree', 'add', '-q', lost, 'work/doomed'], NOW - H);
  await d.read(); x.git('alpha', ['worktree', 'remove', '--force', wt], NOW - H); rmSync(lost, { recursive: true, force: true }); // the second one is left behind in git's list: its folder is gone
  await d.read(); await d.read(); await d.read();
  const a = await d.window('all'); assert.equal(allRows(a).filter((r) => r.gone).length, 0);
  for (const b of ['work/keep', 'work/doomed']) { const r = byBranch(a, b); assert.equal(r.length, 1, b); assert.equal(r[0].gone, null, b); assert.notEqual(r[0].state, 'gone', b); }
});

test('BWN-T3 s10 the time of the ledger is not rewritten by each round', async (t) => {
  const { d } = world(t); await d.read(); const first = d.state().ledger.alpha.at; assert.ok(Number.isFinite(first));
  await d.read(); assert.equal(d.state().ledger.alpha.at, first, 'five minutes later: the same');
  await d.read(20 * MIN); assert.ok(d.state().ledger.alpha.at > first, 'a round 25 minutes later moves it');
});

test('BWN-T3 s11 a tag seen after the baseline is archived at that read; one that stood is dated by its commit', async (t) => {
  const { x, d } = world(t, { tags: true }); await d.read(); // baseline: first-tag stands
  x.tagged('alpha', 'archive/work/second-tag', NOW - 3 * DAY); await d.read();
  const a = await d.window('all');
  assert.deepEqual(byBranch(a, 'work/first-tag')[0].when, { at: NOW - 3 * DAY, kind: 'archived-commit' }, 'in the file from the baseline: its commit date');
  assert.deepEqual(byBranch(a, 'work/second-tag')[0].when, { at: R(2), kind: 'archived' }, 'seen first in round 2');
});

// Delta 2026-12-30 (T-0397, final review F1): tag, then delete is the usual clean-up; between two reads both get the same time.
for (const when of ['before', 'after']) test(`BWN-T3 s12 a branch tagged (${when} the deletion) and deleted between two reads is deleted, not archived only`, async (t) => {
  const { x, d, drop } = world(t); await d.read(); const tip = x.git('alpha', ['rev-parse', 'work/doomed']).trim(), tag = () => x.git('alpha', ['tag', 'archive/work/doomed', tip]);
  if (when === 'before') tag(); drop(); await d.read(); if (when === 'after') tag(); await d.read();
  const a = await d.window('7'), rows = byBranch(a, 'work/doomed'); assert.equal(rows.length, 1); assert.deepEqual(rows[0].when, { at: R(2), kind: 'deleted', since: R(1) }); assert.equal(rows[0].gone, 'deleted', 'the word beside the date says the same');
  const w = a.repos.find((r) => r.name === 'alpha').counts.window; assert.equal(w.archived, 0, 'not in the closed group'); assert.equal(w.total, allRows(a).length, 'it counts');
});

// A project with no remote has no head list to guard it: the failed and the empty read must be refused by the local read alone.
function solo(t) {
  const x = box(t, 'bwn-t3-solo-'); x.init('alpha');
  for (const [b, at] of [['work/keep', NOW - 2 * DAY], ['work/doomed', NOW - 1 * DAY]]) { x.cut('alpha', b, 'main', at - H); x.commit('alpha', `T-0901 on ${b}`, at); x.leave('alpha', at); }
  return { x, d: desk(t, x, [repoRow(x, 'alpha')]), drop: () => x.git('alpha', ['branch', '-q', '-D', 'work/doomed']) };
}
test('BWN-T3 s2 no remote: a failed read in between is no miss', async (t) => {
  const { d, drop } = solo(t); await d.read(); drop(); await d.read(); // the first miss
  fails(d, refRead); await d.read(); await d.read();
  assert.equal(gone(await d.window('all')).length, 0, 'failed rounds are no second miss'); assert.equal(allRows(await d.window('all')).filter((r) => r.gone).length, 0);
  d.say(null); await d.read(); const rows = gone(await d.window('all')); assert.equal(rows.length, 1); assert.deepEqual(rows[0].when, { at: R(2), kind: 'deleted', since: R(1) });
});
test('BWN-T3 s3 no remote: an empty read is no miss', async (t) => {
  const { d } = solo(t); await d.read(); d.say((file, args) => (file === 'git' && refRead(args) ? '' : undefined)); await d.read(); await d.read(); await d.read();
  assert.equal(allRows(await d.window('all')).filter((r) => r.gone).length, 0, 'two empty reads delete nothing');
  d.say(null); await d.read(); for (const b of ['work/keep', 'work/doomed']) assert.equal(byBranch(await d.window('all'), b)[0].gone, null, b);
});
