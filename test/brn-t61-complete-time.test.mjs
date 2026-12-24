// BRN-T61 [sev:high] Dev Desk T-0223: when a branch turned complete, and that it leaves 24 hours after that, not before and not later.
// Owner words (2026-12-23 09:25, verbatim): "no need for main , as most will be merged to dev , barnches that are merged to dev adn deokoyed on aws should show all green and should disapper in next 24 hrs"
// BRN-T61 s1 completeOf, the rule itself: kept entry, false read, seen live before, seen waiting before, first look. s2 made-up runs of it: a restart, a gap, a nightly deploy, a blip, a rollback.
// BRN-T61 s3 the desk on real git: the time is that of the first look that found it, and it never moves: later rounds, a restart, the dev server not answering.
// BRN-T61 s4 the first start: old ones keep their merge date and do not come back. s5 23 h 59 in sight, 24 h 00 gone; the configured hours; a waiting one stays however old.
// BRN-T61 s6 a false read and a rollback. s7 what is swept, and the times of a deleted branch. s8 a project without a live copy. s9 a broken state file, and a branch with an odd name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import * as stages from '../src/branch-stages.mjs';
import { H, mergedRig, sha40 } from './brn-every.mjs';

const MIN = 60_000; const NOW = 1_900_000_000_000; const M = NOW - 5 * H; const K = 'abcdef12';
const of = (more) => { assert.equal(typeof stages.completeOf, 'function', 'completeOf is there'); return stages.completeOf({ live: true, fresh: true, key: K, mergeAt: M, now: NOW, entry: null, had: null, lastLook: null, ...more }); };
const yes = (out, at, seen, what) => { assert.equal(out.complete, true, what); assert.equal(out.at, at, what); assert.equal(out.seen, seen, what); assert.deepEqual([out.store.key, out.store.at, out.store.seen, out.store.off ?? null], [K, at, seen, null], what); };
const entry = (more = {}) => ({ key: K, at: NOW - 3 * H, seen: true, ...more }); const live = (at) => ({ key: `live:${K}`, at }); const none = (at) => ({ key: `none:${K}`, at });

test('BRN-T61 s1 A: an entry keeps its time, whatever this read says or does not say', () => {
  for (const more of [{}, { fresh: false }, { live: null }, { live: null, fresh: false }, { live: false, fresh: false }, { had: none(NOW - H), lastLook: NOW }]) yes(of({ entry: entry(), ...more }), NOW - 3 * H, true, JSON.stringify(more));
  yes(of({ entry: entry({ seen: false }) }), NOW - 3 * H, false, 'not seen stays not seen');
});
test('BRN-T61 s1 an entry of another commit is not used', () => { const out = of({ entry: entry({ key: '99999999' }), live: false }); assert.equal(out.complete, false); assert.equal(out.store, null); yes(of({ entry: entry({ key: '99999999' }) }), M, false, 'a new one by the rule of the first look'); });
test('BRN-T61 s1 off: set once by the first fresh "no", and only a fresh "yes" ends it', () => {
  const a = of({ entry: entry(), live: false }); assert.equal(a.complete, false); assert.deepEqual(a.store, { key: K, at: NOW - 3 * H, seen: true, off: NOW });
  const b = of({ entry: a.store, live: false, now: NOW + H }); assert.equal(b.complete, false); assert.equal(b.store.off, NOW, 'the first time stays');
  for (const more of [{ live: true, fresh: false }, { live: null }, { live: null, fresh: false }, { live: false, fresh: false }]) { const c = of({ entry: a.store, now: NOW + MIN, ...more }); assert.equal(c.complete, false, JSON.stringify(more)); assert.equal(c.store.off, NOW); }
});
test('BRN-T61 s1 off and back: within 25 minutes the old time, after that a new one that was seen', () => {
  const off = entry({ off: NOW - 25 * MIN, seen: false }); yes(of({ entry: off }), NOW - 3 * H, false, '25 m'); yes(of({ entry: { ...off, off: NOW - 25 * MIN - 1 } }), NOW, true, 'over 25 m');
});
test('BRN-T61 s1 B: the desk saw it live before: the later one of the merge and that look, also from an old answer', () => {
  yes(of({ had: live(NOW - H) }), NOW - H, true, 'seen after the merge'); yes(of({ had: live(M) }), M, true, 'at the merge'); yes(of({ had: live(M - H) }), M, false, 'live before the merge'); yes(of({ had: live(null) }), M, false, 'no time'); yes(of({ had: live(NOW - H), fresh: false }), NOW - H, true, 'an old answer');
});
test('BRN-T61 s1 C: it waited and is live now: now, always; seen only when the last look was near', () => {
  yes(of({ had: none(M), lastLook: NOW - 2 * MIN }), NOW, true, 'watched'); yes(of({ had: none(M), lastLook: NOW - 25 * MIN }), NOW, true, '25 m'); yes(of({ had: none(M), lastLook: NOW - 25 * MIN - 1 }), NOW, false, 'over 25 m'); yes(of({ had: none(M) }), NOW, false, 'no look at all');
});
test('BRN-T61 s1 C2: the desk knew another commit of it', () => {
  yes(of({ had: { key: 'none:99999999', at: M }, lastLook: NOW - MIN }), NOW, true, 'near'); yes(of({ had: { key: 'live:99999999', at: M }, lastLook: NOW - 2 * H }), NOW - 2 * H, false, 'a gap: not before the last look'); yes(of({ had: { key: 'none:99999999', at: M }, lastLook: NOW - 9 * H }), M, false, 'the merge came after it'); yes(of({ had: { key: 'none:99999999', at: M } }), M, false, 'no look');
});
test('BRN-T61 s1 D: never seen: the merge date, and never "seen"; an old answer makes nothing', () => {
  yes(of({}), M, false, 'first look'); yes(of({ lastLook: NOW - MIN }), M, false, 'also with a near look');
  for (const more of [{ fresh: false }, { fresh: false, had: none(M) }, { live: null }, { live: false }, { live: false, had: live(NOW - H) }, { live: null, had: live(NOW - H) }]) { const out = of(more); assert.equal(out.complete, false, JSON.stringify(more)); assert.equal(out.store, null, JSON.stringify(more)); }
});

test('BRN-T61 s2 runs: watched, a gap, a nightly deploy, a blip, a rollback', () => {
  const run = (steps) => { let kept = null; let had = null; let look = null; let out = null; for (const [at, isLive, fresh = true] of steps) { const now = NOW + at * MIN; out = of({ live: isLive, fresh, now, entry: kept, had, lastLook: look }); kept = out.store; if (isLive !== null) { const key = `${isLive ? 'live' : 'none'}:${K}`; if (had?.key !== key) had = { key, at: had ? now : null }; } if (fresh) look = now; } return [out.complete, out.complete ? (out.at - NOW) / MIN : null, out.seen ?? false]; };
  assert.deepEqual(run([[0, false], [2, false], [4, true], [6, true], [600, true]]), [true, 4, true], 'watched');
  assert.deepEqual(run([[0, false], [600, true], [602, true]]), [true, 600, false], 'deployed while the desk was off: in sight from the first look, no "since"');
  assert.deepEqual(run([[0, false], [10, false], [20, false], [30, true]]), [true, 30, true], 'the look each 10 minutes'); assert.deepEqual(run([[0, false], [2, true], [4, false], [6, true]]), [true, 2, true], 'a blip'); assert.deepEqual(run([[0, false], [2, true], [60, false], [180, true]]), [true, 180, true], 'a rollback for two hours');
  assert.deepEqual(run([[0, false], [2, true], [4, null, false], [6, null]]), [true, 2, true], 'not read: nothing is lost'); assert.deepEqual(run([[0, false], [2, null], [4, null]]).slice(0, 2), [false, null], 'not read: nothing is made');
});

// ---- the desk itself, on real git ----
const row = (g, n = 'work/a') => { const r = g.row(n); assert.ok(r, `a row of ${n}`); return r; }; const times = (g, n) => { const r = row(g, n); return [r.complete, r.completeAt, r.usedAt]; };
const waiting = async (t, more = {}, ago = 5 * H) => { const g = mergedRig(t, more); const { at } = g.squash(1, 'work/a', ago); g.at = at; await g.read(); assert.deepEqual(times(g), [false, null, null], 'it waits'); return g; };
test('BRN-T61 s3 the time is that of the look that found it, and it never moves', async (t) => {
  const g = await waiting(t); assert.equal(row(g).doneAt, g.at); assert.equal(row(g).doneIn, 'dev', 'a waiting one has its merge too'); assert.equal(g.state().looks.alpha, g.T0);
  g.live = g.dev; await g.read(3 * MIN); const found = g.now; assert.deepEqual(times(g), [true, found, found]); assert.equal(g.state().looks.alpha, found);
  await g.read(3 * MIN); assert.deepEqual(times(g), [true, found, found], 'a later round'); g.start(); await g.read(2 * H); assert.deepEqual(times(g), [true, found, found], 'a restart'); const look = g.state().looks.alpha;
  g.down.add('ssh'); await g.read(3 * MIN); assert.deepEqual(times(g), [true, found, found], 'the dev server does not answer'); assert.equal(g.state().looks.alpha, look, 'that was no look');
});
test('BRN-T61 s3 a round that does not ask the dev server is no look', async (t) => {
  const g = await waiting(t); const asked = g.ssh; await g.read(MIN); assert.equal(g.ssh, asked, 'one minute later nobody asks'); assert.equal(g.state().looks.alpha, g.T0); await g.read(MIN); assert.equal(g.ssh, asked + 1, 'after two minutes it is asked'); assert.equal(g.state().looks.alpha, g.now);
});
test('BRN-T61 s3 deployed while the desk was off: in sight from now, without a time of use', async (t) => {
  const g = await waiting(t); g.live = g.dev; g.start(); await g.read(9 * H); assert.deepEqual(times(g), [true, g.now, null]); assert.equal(row(g).recent, true); assert.ok(g.inSight('work/a'));
});
test('BRN-T61 s4 the first start: the merge date, so old ones stay gone and nothing is new', async (t) => {
  const g = mergedRig(t); const old = g.squash(1, 'work/old', 200 * H); const day = g.squash(2, 'work/yesterday', 25 * H); const today = g.squash(3, 'work/today', 5 * H); g.land('Merge work/by-git', 4 * H, g.work('work/by-git', 6 * H)); g.live = g.dev; await g.read();
  assert.deepEqual(times(g, 'work/old'), [true, old.at, null]); assert.deepEqual(times(g, 'work/yesterday'), [true, day.at, null]); assert.deepEqual(times(g, 'work/today'), [true, today.at, null]); assert.deepEqual(times(g, 'work/by-git'), [true, g.T0 - 4 * H, null], 'the time it came into dev, not now');
  assert.deepEqual(['old', 'yesterday', 'today', 'by-git'].map((n) => g.inSight(`work/${n}`)), [false, false, true, true]); assert.deepEqual(['old', 'yesterday', 'today', 'by-git'].map((n) => row(g, `work/${n}`).recent), [false, false, true, true]); assert.equal(g.p().counts.done, 4);
});
test('BRN-T61 s5 23 h 59 in sight, 24 h 00 gone, with no new read; the list of finished ones keeps it', async (t) => {
  const g = await waiting(t); g.live = g.dev; await g.read(3 * MIN); const at = g.now; const seen = (later) => { g.now = at + later; const p = g.p(); return [p.rows.some((r) => r.branch === 'work/a'), p.done.find((r) => r.branch === 'work/a')?.recent]; };
  assert.deepEqual(seen(0), [true, true]); assert.deepEqual(seen(23 * H + 59 * MIN), [true, true]); assert.deepEqual(seen(24 * H - 1), [true, true]); assert.deepEqual(seen(24 * H), [false, false]); assert.deepEqual(seen(24 * H + MIN), [false, false]); assert.equal(g.p().counts.done, 1);
});
test('BRN-T61 s5 the hours come from the config', async (t) => {
  const g = await waiting(t, { conf: { mergedHours: 2 } }); g.live = g.dev; await g.read(3 * MIN); const at = g.now; g.now = at + 2 * H - 1; assert.equal(g.inSight('work/a'), true); g.now = at + 2 * H; assert.equal(g.inSight('work/a'), false);
});
test('BRN-T61 s5 a waiting one stays in sight, however old its merge; a deleted one too, with no machine and no screenshots', async (t) => {
  const g = mergedRig(t); g.squash(1, 'work/a', 400 * H); g.pr(2, 'work/deleted', sha40('c'), 300 * H, g.land('gone (#2)', 300 * H)); await g.read(); assert.ok(g.inSight('work/a') && g.inSight('work/deleted'));
  const r = g.p().rows.find((x) => x.branch === 'work/deleted'); assert.deepEqual([r.complete, r.machines, r.shots, r.doneAt, r.doneIn], [false, [], null, g.T0 - 300 * H, 'dev']); const { counts, done } = g.p(); assert.equal(counts.waiting, 2); assert.equal(counts.done, 0); assert.equal(done.length, 0, 'the finished list has complete ones only');
  const all = g.p(true).rows; assert.equal(counts.shown, g.p().rows.length); assert.equal(counts.total, all.length, 'the deleted one that waits counts'); assert.equal(counts.shown + Object.values(counts.hidden).reduce((a, b) => a + b, 0), counts.total, 'shown and hidden are all'); assert.equal(counts.githubOnly, all.filter((x) => x.machines[0] === 'github').length, 'a deleted one is not on GitHub');
  assert.equal(counts.local, g.p(true).rows.filter((x) => x.machines[0] && x.machines[0] !== 'github').length, 'a deleted one is not on this machine');
});
test('BRN-T61 s6 one false read: gone from the finished ones for that round, then the old time again', async (t) => {
  const g = await waiting(t); g.live = g.dev; await g.read(3 * MIN); const at = g.now; g.live = g.base; await g.read(3 * MIN); assert.deepEqual(times(g), [false, null, null]); g.live = g.dev; await g.read(3 * MIN); assert.deepEqual(times(g), [true, at, at]);
});
test('BRN-T61 s6 rolled back for hours and deployed again: a new time, and in sight for a new day', async (t) => {
  const g = await waiting(t); g.live = g.dev; await g.read(3 * MIN); g.live = g.base; await g.read(20 * H); for (let i = 0; i < 6; i++) await g.read(20 * MIN); assert.equal(row(g).complete, false); g.live = g.dev; await g.read(20 * MIN); assert.deepEqual(times(g), [true, g.now, g.now]); g.now += 23 * H; assert.ok(g.inSight('work/a'));
});
test('BRN-T61 s7 no longer merged: its entry is swept; a round that could not read GitHub sweeps nothing', async (t) => {
  const g = await waiting(t); const { tip } = g.squash(2, 'work/b', 4 * H); g.live = g.dev; await g.read(3 * MIN); assert.deepEqual(Object.keys(g.state().complete.alpha).sort(), ['work/a', 'work/b']); const was = g.state().complete.alpha['work/a'];
  g.down.add('gh'); await g.read(25 * H); assert.deepEqual(g.state().complete.alpha['work/a'], was, 'GitHub too old to use'); g.down.clear(); g.put('work/b', g.commit('more', [tip], H)); await g.read(11 * MIN); assert.deepEqual(Object.keys(g.state().complete.alpha), ['work/a']);
});
test('BRN-T61 s7 a round that does not know the branches of GitHub sweeps nothing either', async (t) => {
  const g = mergedRig(t); const tip = g.work('work/far', 6 * H); g.land('Merge work/far', 5 * H, tip); g.git(0, 'update-ref', '-d', 'refs/heads/work/far'); await g.read(); g.live = g.dev; await g.read(3 * MIN); const at = g.now; assert.deepEqual(times(g, 'work/far'), [true, at, at], 'a branch that only GitHub has');
  g.down.add('remote'); await g.read(25 * H); assert.ok(g.state().complete.alpha['work/far'], 'its row is not there, its time is'); g.down.clear(); await g.read(11 * MIN); assert.deepEqual(times(g, 'work/far'), [true, at, at]);
});
test('BRN-T61 s7 the local branch stands behind the head of its pull request: after it is deleted it is not new', async (t) => {
  const g = mergedRig(t); const first = g.commit('one', [g.base], 8 * H); const head = g.commit('two', [first], 7 * H); g.git(0, 'update-ref', 'refs/heads/work/a', first); g.git(0, 'update-ref', 'refs/remotes/gh/work/a', head); g.heads.set('work/a', head); g.pr(1, 'work/a', head, 5 * H, g.land('a (#1)', 5 * H)); await g.read(); assert.deepEqual(times(g), [false, null, null]);
  g.live = g.dev; await g.read(3 * MIN); const at = g.now; assert.deepEqual(times(g), [true, at, at]); g.drop('work/a'); await g.read(26 * H); assert.deepEqual(row(g).machines, []); assert.deepEqual(times(g), [true, at, at]); assert.equal(g.inSight('work/a'), false);
});
test('BRN-T61 s7 a squash that only GitHub can tell of: while GitHub is not read and nothing is kept of it, its time is not swept', async (t) => {
  const g = await waiting(t); g.live = g.dev; await g.read(3 * MIN); const at = g.now; const { answers, ...old } = g.state(); const was = old.complete.alpha['work/a']; assert.equal(was.at, at);
  writeFileSync(g.file, JSON.stringify({ ...old, merged: {} })); g.down.add('gh'); g.start(); await g.read(3 * MIN); assert.notEqual(g.row('work/a')?.state, 'merged', 'git alone does not see the squash'); assert.deepEqual(g.state().complete.alpha?.['work/a'], was, 'its time is there');
  g.down.clear(); await g.read(11 * MIN); assert.deepEqual(times(g), [true, at, at]);
});
test('BRN-T61 s9 a branch named __proto__ that turns complete after a restart is kept like any other', async (t) => {
  const g = await waiting(t); g.live = g.dev; await g.read(3 * MIN); assert.deepEqual(Object.keys(g.state().complete.alpha), ['work/a']); g.start(); await g.read(3 * MIN); g.squash(2, '__proto__', H); await g.read(3 * MIN); assert.deepEqual(times(g, '__proto__'), [false, null, null]);
  g.live = g.dev; await g.read(3 * MIN); const at = g.now; assert.deepEqual(times(g, '__proto__'), [true, at, at]); assert.deepEqual(Object.keys(g.state().complete.alpha).sort(), ['__proto__', 'work/a'], 'it is in the state file');
});
test('BRN-T61 s7 a deleted branch keeps what the desk saw of it: it waited, so it turns complete now', async (t) => {
  const g = await waiting(t); g.drop('work/a'); await g.read(3 * MIN); assert.deepEqual([row(g).machines, row(g).complete], [[], false]); assert.ok(g.state().seen['alpha\nwork/a'], 'kept'); g.live = g.dev; await g.read(3 * MIN); assert.deepEqual(times(g), [true, g.now, g.now]); const at = g.now; g.start(); await g.read(H); assert.deepEqual(times(g), [true, at, at]);
});
test('BRN-T61 s7 it is deleted among more than ten others: the times are kept for each of them', async (t) => {
  const g = mergedRig(t); for (let i = 0; i < 14; i++) g.pr(10 + i, `work/gone-${i}`, i.toString(16).padStart(40, 'b'), (5 + i) * H, g.land(`gone ${i}`, (5 + i) * H)); g.live = g.dev; await g.read(); await g.read(3 * MIN); const known = Object.keys(g.state().seen).filter((k) => k.startsWith('alpha\nwork/gone-')); assert.equal(known.length, 14); assert.equal(Object.keys(g.state().complete.alpha).length, 14);
});
test('BRN-T61 s8 a project without a live copy: the merge is the end, and nothing is kept for it', async (t) => {
  const g = mergedRig(t, { repo: { deploy: undefined } }); const { at } = g.squash(1, 'work/a', 5 * H); g.squash(2, 'work/old', 30 * H); await g.read(); assert.deepEqual(times(g), [true, at, null]); assert.ok(g.inSight('work/a')); assert.ok(!g.inSight('work/old')); assert.equal(Object.keys(g.state().complete?.alpha ?? {}).length, 0); assert.equal(g.p().counts.waiting, 0);
});
test('BRN-T61 s9 a broken part of the state file reads as empty, and the rest is used', async (t) => {
  const g = await waiting(t); g.live = g.dev; await g.read(3 * MIN); const good = g.state(); const at = g.now;
  for (const bad of [7, [1], { alpha: 'x' }, { alpha: { 'work/a': null } }, { alpha: { 'work/a': { key: 5, at: 'x' } } }]) { writeFileSync(g.file, JSON.stringify({ ...good, complete: bad, looks: 'x' })); g.now = at; g.start(); await g.read(3 * MIN); assert.equal(row(g).complete, true, JSON.stringify(bad)); assert.equal(row(g).completeAt, at, 'from the time the desk saw it live'); }
});
test('BRN-T61 s9 a branch named __proto__ or constructor keeps its time, also over a restart', async (t) => {
  const g = mergedRig(t); const names = ['__proto__', 'constructor']; names.forEach((n, i) => g.squash(1 + i, n, 5 * H)); await g.read(); g.live = g.dev; await g.read(3 * MIN); const at = g.now; const same = (what) => { for (const n of names) assert.deepEqual(times(g, n), [true, at, at], `${n}, ${what}`); }; same('seen'); assert.deepEqual(Object.keys(g.state().complete.alpha).sort(), names);
  const s = g.state(); for (const x of Object.values(s.seen)) delete x.deployed; writeFileSync(g.file, JSON.stringify(s)); g.start(); await g.read(3 * MIN); same('from its kept entry alone'); assert.deepEqual(Object.keys(g.state().complete.alpha).sort(), names, 'and written again');
});
