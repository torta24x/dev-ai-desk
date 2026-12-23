// BRN-T34 [sev:high] Dev Desk T-0208: a branch with no commit of its own never reads as finished, and one that is merged stays merged.
// Owner words (2026-12-22, verbatim): "the completed branch and incompleted branch seems to be same. So the not completed part of the branch seems done."
// BRN-T34 s1 cut from the tip of another branch that is merged later, by git or by its pull request: "no commits yet", Local, never completed.
// BRN-T34 s2 merged stays merged: its own commit, its own pull request, a worktree moved forward after the merge, no reflog, made from its own remote copy.
// BRN-T34 s3 cut from a tip that is live and not merged: its commits stay, "live" is not its own. s4 no git call for each branch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openBranches } from '../src/branches.mjs';
import { milestonesOf, sentenceOf } from '../public/branch-progress.js';

const H = 3600_000; const iso = (ms) => new Date(ms).toISOString(); const nap = (ms) => new Promise((r) => setTimeout(r, ms));
function box(t) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'brn-t34-'))); t.after(() => rmSync(top, { recursive: true, force: true })); for (const d of ['home', 'data', 'bin', 'alpha']) mkdirSync(join(top, d));
  const env = { PATH: `${join(top, 'bin')}:${process.env.PATH}`, HOME: join(top, 'home'), LANG: 'C', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (args, ago = 1) => { const d = `${Math.floor((Date.now() - ago * H) / 1000)} +0000`; return execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', ...args], { cwd: join(top, 'alpha'), env: { ...env, GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); };
  const save = (text, ago) => { git(['commit', '-q', '--allow-empty', '-m', text], ago); return git(['rev-parse', 'HEAD']); };
  git(['init', '-q']); git(['symbolic-ref', 'HEAD', 'refs/heads/main']); save('start', 90); git(['checkout', '-q', '-b', 'dev']); save('dev one', 80);
  execFileSync('git', ['init', '-q', '--bare', join(top, 'alpha.git')], { env }); git(['remote', 'add', 'gh', join(top, 'alpha.git')]);
  const says = (done) => { writeFileSync(join(top, 'gh.json'), JSON.stringify({ data: { rateLimit: { cost: 2, remaining: 4000, resetAt: iso(Date.now() + H) }, repository: { open: { totalCount: 0, nodes: [] }, done: { nodes: done } } } })); writeFileSync(join(top, 'bin', 'gh'), `#!/bin/sh\ncat '${top}/gh.json'\n`, { mode: 0o755 }); }; says([]);
  const read = async (deploy) => {
    let calls = 0; const b = openBranches({ config: { users: ['owner1'], owners: ['owner1'], agents: [], branches: { enabled: true, replayHome: join(top, 'replay'), repos: [{ name: 'alpha', dir: join(top, 'alpha'), remote: 'gh', github: 'acme/alpha', dev: 'dev', main: 'main', ci: ['ci'], ...(deploy ? { deploy } : {}) }] } }, example: {}, dataDir: join(top, 'data'), home: join(top, 'home'), tickets: () => [], env, now: Date.now });
    await b.watch(); for (let i = 0; i < 6000 && b.view().reading; i++) await nap(10); calls = b.calls(); const v = b.view({ repo: 'alpha', all: true }).repos[0]; const row = (n) => { const r = v.rows.find((q) => q.branch === n); assert.ok(r, `a row for ${n}`); return r; };
    return { row, done: v.done.map((r) => r.branch), v, calls };
  };
  return { top, git, save, says, read };
}
const pull = (n, branch, head, ago, oid) => ({ number: n, title: `PR ${n}`, url: `https://github.com/acme/alpha/pull/${n}`, state: 'MERGED', createdAt: iso(Date.now() - 9 * H), updatedAt: iso(Date.now() - ago * H), closedAt: iso(Date.now() - ago * H), mergedAt: iso(Date.now() - ago * H), headRefName: branch, headRefOid: head, baseRefName: 'dev', isCrossRepository: false, mergeCommit: { oid } });
// work/one: two commits of its own, merged into dev 5 hours ago; `between` runs before the merge.
const life = (x, between = () => {}) => { x.git(['checkout', '-q', '-b', 'work/one', 'dev']); x.save('one', 8); const tip = x.save('two', 7); between(tip); x.git(['checkout', '-q', 'dev']); x.git(['merge', '-q', '--no-ff', '-m', 'merge one', 'work/one'], 5); const merge = x.git(['rev-parse', 'HEAD']); x.save('dev two', 4); return { tip, merge }; };
const fresh = (r, done) => { assert.equal(r.state, 'nocommits'); assert.equal(r.at, 'local'); assert.equal(r.cells.local.word, 'no commits'); for (const id of ['pushed', 'pr', 'dev', 'deployed']) assert.ok(['none', 'na'].includes(r.cells[id].tone), `${id}: ${r.cells[id].word}`); assert.equal(r.pr, null); assert.ok(!done.includes(r.branch)); const m = milestonesOf(r); assert.deepEqual([m.done, m.id, sentenceOf(r).text, m.sign], [false, 'build', 'No commits of its own yet', 'dot']); };

test('BRN-T34 s1 cut from a tip that git merged later: no commits yet', async (t) => {
  const x = box(t); life(x, (tip) => x.git(['branch', 'work/fresh', tip])); const { row, done } = await x.read(); fresh(row('work/fresh'), done); assert.equal(row('work/one').state, 'merged'); assert.ok(done.includes('work/one'));
});
test('BRN-T34 s1 the pull request that merged that tip is the one of the other branch', async (t) => {
  const x = box(t); const { tip, merge } = life(x, (sha) => x.git(['branch', 'work/fresh', sha])); x.says([pull(31, 'work/one', tip, 5, merge)]); const { row, done } = await x.read(); fresh(row('work/fresh'), done); assert.equal(row('work/one').pr.number, 31); assert.equal(row('work/one').state, 'merged');
});
test('BRN-T34 s1 squashed: the tip is in no base, only the pull request of the other branch knows it', async (t) => {
  const x = box(t); x.git(['checkout', '-q', '-b', 'work/one', 'dev']); const tip = x.save('one', 8); x.git(['branch', 'work/fresh']); x.git(['checkout', '-q', 'dev']); const sq = x.save('squash', 5); x.says([pull(32, 'work/one', tip, 5, sq)]); const { row, done } = await x.read(); fresh(row('work/fresh'), done); assert.equal(row('work/one').state, 'merged');
});
test('BRN-T34 s2 one commit of its own after the cut, then merged: merged', async (t) => {
  const x = box(t); life(x, (tip) => { x.git(['checkout', '-q', '-b', 'work/next', tip]); x.save('own', 6.5); }); x.git(['merge', '-q', '--no-ff', '-m', 'merge next', 'work/next'], 3); const { row, done } = await x.read(); assert.equal(row('work/next').state, 'merged'); assert.ok(done.includes('work/next'));
});
test('BRN-T34 s2 a branch made at a finished commit for its own pull request: merged', async (t) => {
  const x = box(t); const { tip, merge } = life(x, (sha) => x.git(['branch', 'pr/one', sha])); x.says([pull(33, 'pr/one', tip, 5, merge)]); const { row, done } = await x.read(); assert.equal(row('pr/one').state, 'merged'); assert.equal(row('pr/one').pr.number, 33); assert.ok(done.includes('pr/one'));
});
test('BRN-T34 s2 moved forward to dev after its merge: still merged, with the date of the merge', async (t) => {
  const x = box(t); life(x); x.git(['checkout', '-q', 'work/one']); x.git(['merge', '-q', '--ff-only', 'dev'], 1); x.git(['checkout', '-q', '--detach', 'main']); const { row, done, v } = await x.read(); assert.equal(row('work/one').state, 'merged'); assert.ok(done.includes('work/one'));
  const at = v.done.find((r) => r.branch === 'work/one').doneAt; assert.ok(Math.abs(at - (Date.now() - 5 * H)) < 120_000, `the merge was 5 h ago, it says ${(Date.now() - at) / H} h`);
});
test('BRN-T34 s2 a new branch that only followed dev, and one thrown back to it, have no commits', async (t) => {
  const x = box(t); x.git(['branch', 'work/follow', 'dev']); x.git(['checkout', '-q', '-b', 'work/thrown', 'dev']); x.save('lost', 9); life(x); x.git(['checkout', '-q', 'work/follow']); x.git(['merge', '-q', '--ff-only', 'dev']); x.git(['checkout', '-q', 'work/thrown']); x.git(['reset', '-q', '--hard', 'dev']); x.git(['checkout', '-q', '--detach', 'main']);
  const { row } = await x.read(); assert.equal(row('work/follow').state, 'nocommits'); assert.equal(row('work/thrown').state, 'nocommits');
});
test('BRN-T34 s2 without a reflog, or made here from its own copy on GitHub, the old rule holds: merged', async (t) => {
  const x = box(t); const { tip } = life(x, (sha) => { x.git(['branch', 'work/nolog', sha]); x.git(['push', '-q', 'gh', `${sha}:refs/heads/work/far`]); }); rmSync(join(x.top, 'alpha', '.git', 'logs', 'refs', 'heads', 'work', 'nolog')); x.git(['fetch', '-q', 'gh']); x.git(['branch', 'work/far', 'gh/work/far']); assert.ok(tip);
  const { row } = await x.read(); assert.equal(row('work/nolog').state, 'merged'); assert.equal(row('work/far').state, 'merged');
});
test('BRN-T34 s3 cut from a tip that is live and not merged: its commits stay, it is not live', async (t) => {
  const x = box(t); x.git(['checkout', '-q', '-b', 'work/one', 'dev']); x.save('one', 1); x.git(['branch', 'work/fresh']); const { row } = await x.read({ kind: 'head', dir: join(x.top, 'alpha') }); // the live folder stands on work/one
  assert.equal(row('work/one').cells.deployed.word, 'live'); const r = row('work/fresh'); assert.equal(r.cells.local.word, '1 commit'); assert.equal(r.state, 'open'); assert.equal(r.cells.deployed.word, 'not live'); assert.equal(milestonesOf(r).id, 'build');
});
test('BRN-T34 s4 the reflogs cost no git call: ten new branches more, the same number of calls', async (t) => {
  const x = box(t); life(x, (tip) => x.git(['branch', 'work/f0', tip])); const a = (await x.read()).calls; for (let i = 1; i <= 10; i++) x.git(['branch', `work/f${i}`, 'work/f0']); assert.equal((await x.read()).calls, a);
});
