// BRN-T96 [sev:high] Dev Desk T-0246 point 6: a branch cut from an open one owes only its own pictures, also when the lower branch moved on; commits that no other branch owes stay its own.
// Owner words: none (a review point of 24 December). Real git in a temp folder.
// BRN-T96 s1 the lower branch (screen commit) gets a new commit: the upper one owes logic pictures only and names only its own tickets.
// BRN-T96 s2 the lower branch is deleted: nobody else owes its commits, so the answer is the one of before (lead ruling 26 Dec).
// BRN-T96 s3 pin: with no reflog the cut is not known, and the answer is the one of before.
// BRN-T96 s4 pin: a second round in which nothing moved makes no more git calls and reads the reflog file no more; a new commit is read.
//   Delta 2026-12-30 (T-0397, D19; owner words verbatim: "on dev desk I need to abeable to see the last 7 days branche s"): a quiet round makes one call more, the read of the archive tags
//   (git for-each-ref refs/tags/archive, one for each project and round, check-r1 R23); the assertion that names the calls says it, and nothing else of s4 moved.
// BRN-T96 s5 pin: a branch made again from its own copy on GitHub was not cut there: its older commits stay its own.
// BRN-T96 s6 pin: a reflog too large to be read whole does not tell the cut: the answer of before.
// BRN-T96 s7 pin: made again here at a commit its copy on GitHub already had, whatever it was made from: as before.
// BRN-T96 s8 pin: a branch that a fetch made here (git fetch gh x:x) was not cut here: as before.
// BRN-T96 s9 owes all, as before: commits moved to a new branch, the parent copied and deleted, made again at a plain sha, detached work then checkout -b.
// BRN-T96 s10 no one owes for the other: a child on top, two siblings of a deleted parent, a branch that only merged the parent in, a trunk, a branch gone from GitHub.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import fs, { readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { MIN, gitBox, reader, ticket } from './fixtures/branches/t0246/git-box.mjs';

const LOW = 'work/low', HIGH = 'work/high', TICKETS = [1, 2, 3, 4, 5].map((n) => ticket(`T-090${n}`));
function stack(t, { moved = true, remote = false } = {}) {
  const x = gitBox(t, 'brn-t96-'); x.init('alpha'); if (remote) x.remote('alpha');
  x.cut('alpha', LOW); x.commit('alpha', 'T-0901 the look', 'web/look.css');
  x.cut('alpha', HIGH, LOW); x.commit('alpha', 'T-0902 the rule', 'src/rule.mjs');
  if (moved) { x.git('alpha', ['checkout', '-q', LOW]); x.commit('alpha', 'T-0903 more of the look', 'web/more.css'); }
  x.leave('alpha');
  return { x, open: () => reader(x, [{ name: 'alpha', dir: join(x.top, 'alpha'), main: 'main', ...(remote ? { remote: 'gh' } : {}) }], { tickets: TICKETS }) };
}
const says = (r) => [r.features, r.shots.want, r.shots.need];
const OWN = [['T-0902'], 'logic', 2], AS_BEFORE = [['T-0902', 'T-0901'], 'screens', 2];

test('BRN-T96 s1 the lower branch moved on: the upper one has only its own commit', async (t) => {
  const { open } = stack(t), r = open(); await r.read();
  assert.deepEqual(says(r.row(HIGH)), OWN); assert.deepEqual(says(r.row(LOW)), [['T-0903', 'T-0901'], 'screens', 2], 'the lower one keeps its own');
  assert.equal(r.row(HIGH).ahead, 2, 'the commit count still says all that the base does not have');
});

// Lead ruling 26 Dec: the cut counts only while another branch still owes the commits under it.
test('BRN-T96 s2 the lower branch is deleted: as before', async (t) => {
  const { x, open } = stack(t); x.git('alpha', ['branch', '-q', '-D', LOW]);
  const r = open(); await r.read(); assert.deepEqual(says(r.row(HIGH)), AS_BEFORE);
});

test('BRN-T96 s3 pin: no reflog, the answer of before', async (t) => {
  const { x, open } = stack(t); rmSync(x.log('alpha', HIGH)); const r = open(); await r.read();
  assert.deepEqual(says(r.row(HIGH)), AS_BEFORE);
});

test('BRN-T96 s4 pin: nothing moved, so no more git calls and no more reads of the reflog', async (t) => {
  const { x, open } = stack(t), path = x.log('alpha', HIGH), real = fs.openSync; let reads = 0;
  mock.method(fs, 'openSync', (p, ...a) => { if (p === path) reads += 1; return real(p, ...a); }); syncBuiltinESMExports();
  t.after(() => { mock.restoreAll(); syncBuiltinESMExports(); });
  const r = open(); await r.read(); assert.ok(reads > 0, 'the count sees the first read'); const was = says(r.row(HIGH));
  r.calls.length = 0; reads = 0; r.skip(5 * MIN); await r.read();
  assert.deepEqual(r.calls.map((c) => c.replace(/^git (?:-\S+ |-c \S+ )*/, '').split(' ')[0]), ['for-each-ref', 'for-each-ref', 'worktree'], 'a quiet round: the refs, the archive tags (D19) and the worktrees');
  assert.equal(reads, 0, 'the reflog of a branch that did not move'); assert.deepEqual(says(r.row(HIGH)), was);
  x.git('alpha', ['checkout', '-q', HIGH]); x.commit('alpha', 'T-0904 one more', 'src/more.mjs'); x.leave('alpha');
  r.skip(5 * MIN); await r.read(); assert.ok(reads > 0, 'a changed file is read'); assert.equal(r.row(HIGH).features[0], 'T-0904');
});

test('BRN-T96 s5 pin: made again from its own copy on GitHub: as before', async (t) => {
  const { x, open } = stack(t, { remote: true }); x.git('alpha', ['push', '-q', 'gh', 'main', HIGH]); x.git('alpha', ['branch', '-q', '-D', HIGH]);
  x.git('alpha', ['checkout', '-q', '-b', HIGH, `gh/${HIGH}`]); assert.match(readFileSync(x.log('alpha', HIGH), 'utf8'), /branch: Created from (?:refs\/remotes\/)?gh\/work\/high/);
  let r = open(); await r.read(); assert.deepEqual(says(r.row(HIGH)), AS_BEFORE, 'made again, not moved');
  x.commit('alpha', 'T-0905 after it', 'src/after.mjs'); x.leave('alpha');
  r = open(); await r.read(); assert.deepEqual(says(r.row(HIGH)), [['T-0905', 'T-0902', 'T-0901'], 'screens', 3], 'and with a new commit');
});

test('BRN-T96 s6 pin: a reflog over the read limit: as before', async (t) => {
  const { x, open } = stack(t), path = x.log('alpha', HIGH), [made, ...rest] = readFileSync(path, 'utf8').trim().split('\n'), at = made.split(' ')[1];
  const still = `${at} ${at} Test Person <person@example.com> ${Math.floor(Date.now() / 1000)} +0000\treset: moving to HEAD`; // it stood long at the cut: the first line that is read is not its birth
  writeFileSync(path, `${[made, ...Array(2500).fill(still), ...rest].join('\n')}\n`);
  assert.ok(statSync(path).size > 300 * 1024, 'over the limit of 256 KB');
  const r = open(); await r.read(); assert.deepEqual(says(r.row(HIGH)), AS_BEFORE);
});

test('BRN-T96 s7 pin: made again at a plain commit after its GitHub copy was fetched: as before', async (t) => {
  const { x, open } = stack(t, { remote: true }), tip = x.git('alpha', ['rev-parse', HIGH]); x.git('alpha', ['push', '-q', 'gh', 'main', HIGH]);
  x.git('alpha', ['branch', '-q', '-D', HIGH]); x.git('alpha', ['update-ref', '-d', `refs/remotes/gh/${HIGH}`]); x.git('alpha', ['fetch', '-q', 'gh'], 40 * MIN);
  x.git('alpha', ['checkout', '-q', '-b', HIGH, tip], 20 * MIN); x.commit('alpha', 'T-0905 after it', 'src/after.mjs', 10 * MIN); x.leave('alpha');
  const r = open(); await r.read(); assert.deepEqual(says(r.row(HIGH)), [['T-0905', 'T-0902', 'T-0901'], 'screens', 3]);
});

test('BRN-T96 s8 pin: made here by a fetch into the branch: as before', async (t) => {
  const { x, open } = stack(t, { remote: true }); x.git('alpha', ['push', '-q', 'gh', 'main', HIGH]); x.git('alpha', ['branch', '-q', '-D', HIGH]); x.git('alpha', ['update-ref', '-d', `refs/remotes/gh/${HIGH}`]);
  x.git('alpha', ['config', '--unset-all', 'remote.gh.fetch']); // no remote copy is noted, so only the first line of the reflog tells
  x.git('alpha', ['fetch', '-q', 'gh', `${HIGH}:${HIGH}`]); assert.match(readFileSync(x.log('alpha', HIGH), 'utf8'), /\tfetch /);
  x.git('alpha', ['checkout', '-q', HIGH]); x.commit('alpha', 'T-0905 after it', 'src/after.mjs'); x.leave('alpha');
  const r = open(); await r.read(); assert.deepEqual(says(r.row(HIGH)), [['T-0905', 'T-0902', 'T-0901'], 'screens', 3]);
});

const alpha = (t) => { const x = gitBox(t, 'brn-t96-'); x.init('alpha'); return { x, git: (...a) => x.git('alpha', a), row: async (more = {}) => { const r = reader(x, [{ name: 'alpha', dir: join(x.top, 'alpha'), main: 'main', ...more }], { tickets: TICKETS }); await r.read(); return (n) => says(r.row(n)); } }; };
const LOOK = ['alpha', 'T-0901 the look', 'web/look.css'], RULE = ['alpha', 'T-0902 the rule', 'src/rule.mjs'];
const MOVES = {
  'commits moved to a new branch, the old one reset back': ({ x, git }) => { x.cut('alpha', LOW); x.commit('alpha', 'T-0903 base', 'src/p.mjs'); x.commit(...LOOK); git('checkout', '-q', '-b', HIGH); git('branch', '-q', '-f', LOW, `${LOW}~1`); },
  'a new name for the branch, the old one deleted': ({ x, git }) => { x.cut('alpha', LOW); x.commit(...LOOK); git('checkout', '-q', '-b', HIGH); git('branch', '-q', '-D', LOW); },
  'made again at a plain sha': ({ x, git }) => { x.cut('alpha', HIGH); const tip = x.commit(...LOOK); x.leave('alpha'); git('branch', '-q', '-D', HIGH); git('checkout', '-q', '-b', HIGH, tip); },
  'work on no branch, then checkout -b': ({ x, git }) => { x.leave('alpha'); x.commit(...LOOK); git('checkout', '-q', '-b', HIGH); },
};
for (const [what, make] of Object.entries(MOVES)) test(`BRN-T96 s9 ${what}: it owes all`, async (t) => {
  const a = alpha(t); make(a); a.x.commit(...RULE); a.x.leave('alpha'); assert.deepEqual((await a.row())(HIGH), AS_BEFORE);
});

test('BRN-T96 s10 a child cut from it is no proof that the commits below are owed elsewhere', async (t) => {
  const { x, git, row } = alpha(t); x.cut('alpha', LOW); x.commit(...LOOK); x.cut('alpha', HIGH, LOW); x.commit(...RULE); git('branch', '-q', '-D', LOW);
  x.cut('alpha', 'work/child', HIGH); x.commit('alpha', 'T-0903 child', 'src/c.mjs'); git('checkout', '-q', HIGH); x.commit('alpha', 'T-0904 on', 'src/on.mjs'); x.leave('alpha');
  const of = await row(); assert.deepEqual(of(HIGH), [['T-0904', 'T-0902', 'T-0901'], 'screens', 3]); assert.deepEqual(of('work/child'), [['T-0903'], 'logic', 2], 'the child stays free of them');
});
test('BRN-T96 s10 two branches cut at one commit of a deleted parent: each owes it', async (t) => {
  const { x, git, row } = alpha(t); x.cut('alpha', LOW); x.commit(...LOOK); x.cut('alpha', HIGH, LOW); x.commit(...RULE); x.cut('alpha', 'work/side', LOW); x.commit('alpha', 'T-0903 side', 'src/s.mjs'); git('branch', '-q', '-D', LOW); x.leave('alpha');
  const of = await row(); assert.deepEqual(of(HIGH), AS_BEFORE); assert.deepEqual(of('work/side'), [['T-0903', 'T-0901'], 'screens', 2]);
});
test('BRN-T96 s10 a branch that only merged the deleted parent in does not owe its commits', async (t) => {
  const { x, git, row } = alpha(t); x.cut('alpha', LOW); x.commit(...LOOK); x.cut('alpha', HIGH, LOW); x.commit(...RULE);
  x.cut('alpha', 'work/mix'); x.commit('alpha', 'T-0903 mix', 'src/m.mjs'); git('merge', '-q', '--no-ff', '-m', 'take it', LOW); git('branch', '-q', '-D', LOW); x.leave('alpha');
  assert.deepEqual((await row())(HIGH), AS_BEFORE);
});
test('BRN-T96 s10 a trunk owes nothing, so it does not take the commits over', async (t) => {
  const { x, git, row } = alpha(t); x.cut('alpha', 'dev'); x.commit(...LOOK); x.cut('alpha', HIGH, 'dev'); x.commit(...RULE); git('checkout', '-q', 'dev'); x.commit('alpha', 'T-0903 on dev', 'src/d.mjs'); x.leave('alpha');
  assert.deepEqual((await row())(HIGH), OWN, 'dev as a plain branch owes them');
  x.remote('alpha'); git('push', '-q', 'gh', 'main:dev', 'main'); assert.deepEqual((await row({ dev: 'gh/dev', remote: 'gh' }))(HIGH), AS_BEFORE);
});
test('BRN-T96 s10 the parent only on GitHub owes them; deleted there, its old ref here does not', async (t) => {
  const { x, open } = stack(t, { remote: true }); x.git('alpha', ['push', '-q', 'gh', 'main', LOW]); x.git('alpha', ['branch', '-q', '-D', LOW]);
  let r = open(); await r.read(); assert.deepEqual(says(r.row(HIGH)), OWN);
  x.git('alpha.git', ['update-ref', '-d', `refs/heads/${LOW}`]); r = open(); await r.read(); assert.deepEqual(says(r.row(HIGH)), AS_BEFORE);
});
