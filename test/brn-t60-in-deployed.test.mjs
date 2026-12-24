// BRN-T60 [sev:high] Dev Desk T-0223: a merged branch is complete only when the version on the dev server has its merge.
// Owner words (2026-12-23 09:0x, verbatim): "update branches tab when merege to dev and main is compketed"
// Owner words (2026-12-23 09:25, verbatim): "no need for main , as most will be merged to dev , barnches that are merged to dev adn deokoyed on aws should show all green and should disapper in next 24 hrs"
// BRN-T60 s1 each way of merging, before and after the deploy: squash, rebase, merge commit, fast-forward, no pull request, deleted branch, a merge that is not on the first-parent line.
// BRN-T60 s2 a deploy half way down the line takes only what is in it.
// BRN-T60 s3 the deployed commit is not in the local copy but is the head of dev on GitHub: merges by a pull request older than a minute, only when GitHub answered in this round.
// BRN-T60 s4 neither local nor the head: nothing is complete. s5 the nightly log as a fallback never completes; as the source itself it does.
// BRN-T60 s6 a new commit after a squash, and a name that is used again: not complete.
// BRN-T60 s7 gitIsAncestor: 0 is yes, 1 and 128 are no, a timeout or a kill is "not known" and is asked again. s8 a shallow copy does not say no. s9 at most 50 new questions a round, and none when the round is late.
// BRN-T60 s10 an old answer of the dev server keeps a complete branch and never makes one, also when a fetch brings the deployed commit in; with a restart and with the nightly log.
// BRN-T60 s11 what the deployed cell says while git was not asked yet or did not answer: being checked; a commit that is not here still says so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as rd from '../src/branch-read.mjs';
import { H, mergedRig, sha40 } from './brn-every.mjs';

const MIN = 60_000; const WAITS = ['merged', false, 'none']; const LIVE = ['merged', true, 'live']; const UNREAD = ['merged', false, 'unread'];
// dev gets seven branches, each in another way, the oldest first.
function sevenWays(g) {
  g.squash(1, 'work/squash', 20 * H);
  { const tip = g.work('work/rebase', 19 * H, 2); g.land('rebased 1', 18 * H); g.pr(2, 'work/rebase', tip, 18 * H, g.land('rebased 2', 18 * H)); }
  { const tip = g.work('work/merge-commit', 17 * H, 2); g.pr(3, 'work/merge-commit', tip, 16 * H, g.land('Merge pull request 3', 16 * H, tip)); }
  { const tip = g.put('work/forward', g.commit('forward', [g.dev], 15 * H)); g.setDev(tip); g.pr(4, 'work/forward', tip, 14 * H, tip); }
  g.land('Merge work/no-pull', 12 * H, g.work('work/no-pull', 13 * H, 2));
  { const oid = g.land('gone (#6)', 10 * H); g.pr(6, 'work/deleted', sha40('c'), 10 * H, oid); } // its head was never in this copy
  { const tip = g.work('work/off-the-line', 9 * H); const side = g.commit('off (#7)', [g.dev], 8 * H); g.land('Merge a side line', 7 * H, side); g.pr(7, 'work/off-the-line', tip, 8 * H, side); }
  return ['work/squash', 'work/rebase', 'work/merge-commit', 'work/forward', 'work/no-pull', 'work/deleted', 'work/off-the-line'];
}

test('BRN-T60 s1 each way of merging: waiting before the deploy, complete after it', async (t) => {
  const g = mergedRig(t); const names = sevenWays(g); await g.read();
  for (const n of names) assert.deepEqual(g.said(n), WAITS, `${n} before the deploy`); assert.equal(g.p().counts.waiting, 7); assert.equal(g.p().counts.done, 0);
  g.live = g.dev; await g.read(3 * MIN); for (const n of names) assert.deepEqual(g.said(n), LIVE, `${n} after the deploy`); assert.equal(g.p().counts.waiting, 0); assert.equal(g.p().counts.done, 7);
  for (const trunk of ['main', 'dev']) assert.notEqual(g.row(trunk)?.complete, true, `${trunk} is never complete`);
});
test('BRN-T60 s2 a deploy half way takes what is in it, and nothing after it', async (t) => {
  const g = mergedRig(t); g.squash(1, 'work/one', 9 * H); const half = g.dev; g.squash(2, 'work/two', 8 * H); g.land('Merge work/three', 7 * H, g.work('work/three', 8 * H)); g.live = half; await g.read();
  assert.deepEqual(['one', 'two', 'three'].map((n) => g.said(`work/${n}`)), [LIVE, WAITS, WAITS]);
});
test('BRN-T60 s3 the deployed commit is not here, but it is the head of dev on GitHub', async (t) => {
  const g = mergedRig(t); const D = sha40('d'); g.land('Merge work/by-git', 5 * H, g.work('work/by-git', 6 * H));
  const five = g.work('work/five-minutes', 2 * H); g.pr(1, 'work/five-minutes', five, 5 * MIN, sha40('e')); const just = g.work('work/just-now', 2 * H); g.pr(2, 'work/just-now', just, 30_000, sha40('f')); g.pr(3, 'work/deleted', sha40('c'), 10 * MIN, sha40('9'));
  g.heads.set('dev', D); g.live = D; await g.read();
  assert.equal(g.row('work/five-minutes').complete, true); assert.equal(g.row('work/deleted').complete, true, 'a deleted one too'); assert.equal(g.row('work/just-now').complete, false, 'merged in the last minute: the head may be older'); assert.equal(g.row('work/by-git').complete, false, 'without a pull request nothing tells it');
});
test('BRN-T60 s3 the head must come from this round: with GitHub down it is not used', async (t) => {
  const g = mergedRig(t); const D = sha40('d'); const tip = g.work('work/a', 2 * H); g.pr(1, 'work/a', tip, H, sha40('e')); g.heads.set('dev', D); await g.read(); assert.equal(g.row('work/a').complete, false, 'the old version is live');
  g.live = D; g.down.add('remote'); await g.read(3 * MIN); assert.equal(g.row('work/a').complete, false, 'the head of the last round says nothing about this one'); g.down.clear(); await g.read(5 * MIN); assert.equal(g.row('work/a').complete, true);
});
test('BRN-T60 s4 the deployed commit is neither here nor the head: not known, so nothing is complete', async (t) => {
  const g = mergedRig(t); const names = sevenWays(g); g.live = sha40('d'); await g.read(); for (const n of names) assert.deepEqual(g.said(n), UNREAD, n); assert.equal(g.p().read.deploy.why, 'commit not in the local copy'); assert.equal(g.p().counts.waiting, 7);
});
const nightly = (g, sha) => { writeFileSync(join(g.top, 'logs', 'n-1.log'), `start\nserving: ${sha}\n`); return { kind: 'log', dir: join(g.top, 'logs'), pattern: '^serving: ([0-9a-f]{40})$', from: 'dev' }; };
test('BRN-T60 s5 the nightly log as a fallback of the dev server completes nothing and leaves no "live" note', async (t) => {
  const g = mergedRig(t); g.squash(1, 'work/a', 5 * H); g.repo.deploy.fallback = nightly(g, g.dev); g.down.add('ssh'); g.start(); await g.read(); await g.read(3 * MIN);
  assert.deepEqual(g.said('work/a'), UNREAD, 'not known, never "live"'); assert.equal(Object.values(g.state().seen).some((x) => x.deployed), false, 'it writes no first look, neither live nor none'); assert.equal(Object.keys(g.state().complete?.alpha ?? {}).length, 0);
  g.down.clear(); g.live = g.dev; await g.read(6 * MIN); assert.equal(g.row('work/a').complete, true, 'the dev server itself says it');
});
test('BRN-T60 s5 the fallback changes nothing that the dev server said before: it waited, so it turns complete when the server says it', async (t) => {
  const g = mergedRig(t); g.squash(1, 'work/a', 30 * H); await g.read(); const was = g.state().seen['alpha\nwork/a'].deployed; assert.match(was.key, /^none:/); g.repo.deploy.fallback = nightly(g, g.dev); g.down.add('ssh'); g.start(); await g.read(26 * H); assert.equal(g.row('work/a').complete, false); assert.deepEqual(g.state().seen['alpha\nwork/a'].deployed, was);
  g.down.clear(); g.live = g.dev; await g.read(6 * MIN); assert.deepEqual([g.row('work/a').complete, g.row('work/a').completeAt, g.inSight('work/a')], [true, g.now, true], 'in sight for a day from now, not lost');
});
test('BRN-T60 s5 with a "live" note but no kept time (a state file from before this rule) the nightly log still completes nothing', async (t) => {
  const g = mergedRig(t); g.squash(1, 'work/a', 5 * H); g.live = g.dev; await g.read(); await g.read(3 * MIN); assert.match(g.state().seen['alpha\nwork/a'].deployed.key, /^live:/); const { complete, answers, ...old } = g.state(); writeFileSync(g.file, JSON.stringify(old));
  g.repo.deploy.fallback = nightly(g, g.dev); g.down.add('ssh'); g.start(); await g.read(3 * MIN); assert.equal(g.p().read.deploy.source, 'nightly log'); assert.deepEqual(g.said('work/a'), UNREAD);
});
test('BRN-T60 s5 a log that is the source itself counts', async (t) => {
  const g = mergedRig(t); g.squash(1, 'work/a', 5 * H); g.repo.deploy = nightly(g, g.dev); g.start(); await g.read(); assert.deepEqual(g.said('work/a'), LIVE);
});
test('BRN-T60 s6 a new commit after the squash: merged without it, never complete', async (t) => {
  const g = mergedRig(t); const { tip } = g.squash(1, 'work/more', 5 * H); g.live = g.dev; await g.read(); assert.equal(g.row('work/more').complete, true);
  g.put('work/more', g.commit('one more', [tip], H)); await g.read(3 * MIN); const r = g.row('work/more'); assert.equal(r.cells.dev.s, 'moved'); assert.notEqual(r.state, 'merged'); assert.notEqual(r.complete, true); assert.ok(!g.p().done.some((x) => x.branch === 'work/more'));
});
test('BRN-T60 s6 the name used again: the new branch is not the old one', async (t) => {
  const g = mergedRig(t); g.squash(1, 'work/again', 5 * H); g.live = g.dev; await g.read(); assert.equal(g.row('work/again').complete, true); g.drop('work/again'); g.put('work/again', g.commit('new work', [g.dev], H)); await g.read(3 * MIN);
  const r = g.row('work/again'); assert.equal(r.state, 'open'); assert.notEqual(r.complete, true); assert.ok(!g.p().done.some((x) => x.branch === 'work/again'));
});
test('BRN-T60 s7 gitIsAncestor: yes, no, not in this copy, and no answer', async (t) => {
  const g = mergedRig(t); const later = g.land('later', H); const at = { run: rd.makeRun(), dir: join(g.top, 'repo'), env: rd.childEnv({ PATH: process.env.PATH }, join(g.top, 'home')) }; const ask = (sha, of, run = at.run) => rd.gitIsAncestor({ ...at, run }, { sha, of });
  assert.equal(await ask(g.base, later), true, 'rc 0'); assert.equal(await ask(later, g.base), false, 'rc 1'); assert.equal(await ask(sha40('e'), later), false, 'rc 128');
  const dies = (e) => async () => { throw Object.assign(new Error('x'), e); }; for (const e of [{ killed: true, signal: 'SIGKILL' }, { code: 'ETIMEDOUT' }, { code: 'ENOENT' }]) assert.equal(await ask(g.base, later, dies(e)), null, JSON.stringify(e));
  const args = []; await ask(g.base, later, async (file, a) => { args.push(file, ...a); return ''; }); assert.deepEqual(args, ['git', 'merge-base', '--is-ancestor', g.base, later]);
});
test('BRN-T60 s7 no answer is not kept: the next round asks again; an answer is kept', async (t) => {
  const g = mergedRig(t); sevenWays(g); g.live = g.dev; g.hang = true; await g.read(); assert.deepEqual(g.said('work/off-the-line'), UNREAD, 'not known'); assert.ok(g.asks.length > 0);
  g.hang = false; await g.read(3 * MIN); assert.deepEqual(g.said('work/off-the-line'), LIVE); const n = g.asks.length; await g.read(3 * MIN); assert.equal(g.asks.length, n, 'the same question is not asked twice');
});
test('BRN-T60 s8 in a shallow copy an unknown merge commit is not known, in a whole one it is not deployed', async (t) => {
  for (const [shallow, want] of [[false, WAITS], [true, UNREAD]]) { const g = mergedRig(t); const tip = g.work('work/a', 5 * H); g.pr(1, 'work/a', tip, 4 * H, sha40('e')); if (shallow) writeFileSync(join(g.top, 'repo', '.git', 'shallow'), `${g.git(0, 'rev-parse', 'main')}\n`); await g.read(); assert.deepEqual(g.said('work/a'), want, shallow ? 'shallow' : 'whole'); }
});
test('BRN-T60 s9 at most 50 new questions a round; the rest wait and get their answer in the next', async (t) => {
  const g = mergedRig(t); let side = g.dev; const N = 60; for (let i = 0; i < N; i++) { side = g.commit(`side ${i}`, [side], 9 * H); g.pr(100 + i, `work/many-${i}`, i.toString(16).padStart(40, 'a'), 9 * H, side); } g.land('Merge the side line', 8 * H, side); g.live = g.dev; await g.read();
  assert.equal(new Set(g.asks).size, g.asks.length, 'none twice'); assert.equal(g.asks.length, 50); assert.equal(g.p().counts.done, 50); assert.equal(g.p().counts.waiting, 10); await g.read(3 * MIN); assert.equal(g.asks.length, N); assert.equal(g.p().counts.done, N); assert.equal(g.p().counts.waiting, 0);
});
test('BRN-T60 s9 a slow git: the questions stop when the round is late, and the rest are asked in the next', async (t) => {
  const g = mergedRig(t); let side = g.dev; const N = 14; for (let i = 0; i < N; i++) { side = g.commit(`side ${i}`, [side], 9 * H); g.pr(100 + i, `work/many-${i}`, i.toString(16).padStart(40, 'a'), 9 * H, side); } g.land('Merge the side line', 8 * H, side); g.live = g.dev;
  const slow = g.asks.push; g.asks.push = function push(x) { g.now += 30_000; return slow.call(this, x); }; await g.read(); assert.equal(g.asks.length, 6, 'six of 30 s, then the 150 s of a round are over'); assert.equal(g.p().counts.done, 6);
  g.asks.push = slow; await g.read(3 * MIN); assert.equal(g.asks.length, N); assert.equal(new Set(g.asks).size, N, 'none twice'); assert.equal(g.p().counts.done, N);
});
// The dev server runs a commit this copy does not have yet: its object lies aside until fetch() brings it in, as a fetch of the checkout does.
function unfetched(g) {
  const D = g.commit('deployed', [g.dev], H); const file = join(g.top, 'repo', '.git', 'objects', D.slice(0, 2), D.slice(2)); renameSync(file, join(g.top, 'aside')); return { D, fetch: () => { renameSync(join(g.top, 'aside'), file); g.setDev(D); } };
}
// Every `live:` note with its commit and time. A base branch may have one from a round in which the server answered; an old answer adds or moves none, for no branch.
const notes = (g) => Object.fromEntries(Object.entries(g.state().seen).filter(([, x]) => x.deployed?.key.startsWith('live:')).map(([k, x]) => [k, x.deployed]));
for (const restart of [false, true]) test(`BRN-T60 s10 the dev server does not answer and a fetch brings its last commit in: still waiting${restart ? ', after a restart too' : ''}`, async (t) => {
  const g = mergedRig(t); g.squash(1, 'work/a', 30 * H); await g.read(); assert.deepEqual(g.said('work/a'), WAITS); const { D, fetch } = unfetched(g); g.live = D; await g.read(3 * MIN); assert.deepEqual(g.said('work/a'), UNREAD, 'not in this copy'); const was = notes(g); assert.deepEqual(Object.keys(was), ['alpha\nmain'], 'main was in the version of the first round');
  g.down.add('ssh'); fetch(); for (let i = 0; i < 3; i++) { if (restart && i === 1) g.start(); await g.read(3 * MIN); assert.deepEqual(g.said('work/a'), UNREAD, `round ${i + 1}`); assert.deepEqual(notes(g), was, 'no new note, of dev neither'); assert.deepEqual(g.state().complete.alpha, {}); }
  g.down.clear(); await g.read(6 * MIN); const at = g.now; const time = () => { const r = g.row('work/a'); return [r.complete, r.completeAt, r.usedAt]; }; assert.deepEqual(time(), [true, at, at], 'the server says it: from now'); assert.ok(g.inSight('work/a'), 'in sight for a day, though merged 30 h ago'); await g.read(3 * MIN); assert.deepEqual(time(), [true, at, at], 'once');
});
test('BRN-T60 s10 the same with no first look at all: an old answer does not make it complete with the merge date', async (t) => {
  const g = mergedRig(t); const { at } = g.squash(1, 'work/a', 5 * H); const { D, fetch } = unfetched(g); g.live = D; await g.read(); g.down.add('ssh'); fetch(); for (let i = 0; i < 3; i++) { await g.read(3 * MIN); assert.deepEqual(g.said('work/a'), UNREAD, `round ${i + 1}`); assert.deepEqual(notes(g), {}, 'of no branch'); }
  g.down.clear(); await g.read(6 * MIN); assert.deepEqual([g.row('work/a').complete, g.row('work/a').completeAt, g.row('work/a').usedAt], [true, at, null], 'the rule of the first look');
});
test('BRN-T60 s10 one that is complete stays complete: an old answer, a restart, and a nightly log from before the deploy', async (t) => {
  const g = mergedRig(t); g.squash(1, 'work/a', 5 * H); await g.read(); g.repo.deploy.fallback = nightly(g, g.base); g.live = g.dev; await g.read(3 * MIN); const at = g.now; const same = (what) => assert.deepEqual([g.row('work/a').complete, g.row('work/a').completeAt, g.row('work/a').usedAt], [true, at, at], what); same('seen');
  g.down.add('ssh'); for (let i = 0; i < 3; i++) await g.read(3 * MIN); same('no answer'); g.start(); await g.read(3 * MIN); same('a restart'); g.now += 25 * H; g.start(); /* the kept answer of the server is over a day old now, so only the log is left */ await g.read(); assert.equal(g.p().read.deploy.source, 'nightly log'); assert.equal(g.p().read.deploy.sha, g.base.slice(0, 8), 'from before the deploy'); same('the nightly log'); await g.read(3 * MIN); same('and the round after it');
});
const noteOf = (g, n) => { const c = g.row(n).cells.deployed; return [c.s, c.note]; }; const CHECKED = ['unread', 'being checked: is this merge in the deployed version']; const NOT_HERE = ['unread', 'this commit is not in the local copy'];
test('BRN-T60 s11 after a deploy a merge off the first-parent line is being checked until git answered', async (t) => {
  const g = mergedRig(t); let side = g.dev; const N = 60; for (let i = 0; i < N; i++) { side = g.commit(`side ${i}`, [side], 9 * H); g.pr(100 + i, `work/many-${i}`, i.toString(16).padStart(40, 'a'), 9 * H, side); } g.land('Merge the side line', 8 * H, side); g.live = g.dev; await g.read();
  const rest = g.p().rows.filter((r) => r.complete === false).map((r) => r.branch); assert.equal(rest.length, 10, 'over the 50 of a round'); for (const n of rest) assert.deepEqual(noteOf(g, n), CHECKED, n); await g.read(3 * MIN); for (const n of rest) assert.equal(noteOf(g, n)[0], 'live', n);
});
test('BRN-T60 s11 git gave no answer: being checked, for it is asked again; then the answer', async (t) => {
  const g = mergedRig(t); sevenWays(g); g.live = g.dev; g.hang = true; await g.read(); assert.deepEqual(noteOf(g, 'work/off-the-line'), CHECKED); g.hang = false; await g.read(3 * MIN); assert.equal(noteOf(g, 'work/off-the-line')[0], 'live');
});
test('BRN-T60 s11 a commit that is not here says so: no question is open for it', async (t) => {
  const g = mergedRig(t); g.pr(1, 'work/deleted', sha40('c'), 5 * H, null); g.heads.set('work/far', sha40('f')); await g.read(); assert.equal(g.asks.length, 0); for (const n of ['work/deleted', 'work/far']) assert.deepEqual(noteOf(g, n), NOT_HERE, n);
  const s = mergedRig(t); const tip = s.work('work/a', 5 * H); s.pr(1, 'work/a', tip, 4 * H, sha40('e')); writeFileSync(join(s.top, 'repo', '.git', 'shallow'), `${s.git(0, 'rev-parse', 'main')}\n`); await s.read(); assert.deepEqual(noteOf(s, 'work/a'), NOT_HERE, 'a shallow copy has no answer to wait for');
});
