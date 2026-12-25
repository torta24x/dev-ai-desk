// BRN-T99 [sev:high] Dev Desk T-0297: the desk tells, for each branch, from where it was cut: the answer of GET /api/branches has `origin` on each row (src/branch-events.mjs, src/branches.mjs).
// Owner words (2026-12-26, verbatim): "Just have one outer circle up on the radial part, which shows which branch from where it has been pulled".
// origin = { branch: name or null, sure: 'exact' | 'guessed' | 'unknown', base: boolean, row: id of the parent's row or null }. Real git in a temp folder, as BRN-T96 does it.
// BRN-T99 s1 "Created from dev" is dev, exact, base; a project without dev says main. s2 a birth from a sha that is on the dev line is dev, exact.
// BRN-T99 s3 a guess is told as one: no reflog and another branch's tip on the cut gives that name, guessed; a cut reflog is never exact.
// BRN-T99 s4 THE FALSE CASE: cut from a branch by sha, no reflog, the parent has moved on: not known, never dev. With the birth line kept: the parent, exact. Same commit as the parent's tip, no reflog: never dev.
// BRN-T99 s5 two sisters on one commit, the birth names the second: the second is named, in origin and in the window's note. A rebase onto dev: dev, exact.
// BRN-T99 s6 view(): origin.row is the row of the parent (a done row too), null for a hidden prefix, an old or a deleted parent; a chain C, B, A; a trunk row has no key.
// BRN-T99 s7 pin (green before the build) cost, and mask: the git calls of one round are the same for 3 and for 9 branches; a guest keeps origin.branch "feature/home/x" whole and gets no project more.
// BRN-T99 s8 (check C3) a fresh branch "Created from P" with no commit: P, exact; rebased onto a commit inside Q while born from P: not P; cut from a local dev that is ahead of its GitHub copy: dev, base.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { H, gitBox, reader } from './fixtures/branches/t0246/git-box.mjs';
import { openBranchEvents } from '../src/branch-events.mjs';
import { forViewer } from '../src/branches-api.mjs';

const DAY = 24 * H;
// A project with a dev branch (own commit) and main; every branch of a test is cut here. Returns { x, open(more) }.
function stack(t, { dev = true, remote = false } = {}) {
  const x = gitBox(t, 'brn-t99-'); x.init('alpha'); if (remote) x.remote('alpha');
  if (dev) { x.cut('alpha', 'dev'); x.commit('alpha', 'dev one', 'dev1.txt', 40 * H); }
  x.leave('alpha'); if (remote) x.git('alpha', ['push', '-q', 'gh', 'main', ...(dev ? ['dev'] : [])]);
  const cfg = (more = {}) => [{ name: 'alpha', dir: join(x.top, 'alpha'), main: 'main', ...(dev ? { dev: remote ? 'gh/dev' : 'dev' } : {}), ...(remote ? { remote: 'gh' } : {}), ...more }];
  return { x, open: (more = {}, extra = {}) => reader(x, cfg(more), extra), git: (...a) => x.git('alpha', a) };
}
// git before 2.34 writes "rebase finished: returning to ..." with no commit in it; a newer one writes "rebase (finish): refs/heads/x onto <sha>". The test writes the newer line, so it holds on any git.
const modernRebase = (x, name, onto) => { const path = x.log('alpha', name); const text = readFileSync(path, 'utf8').split('\n').map((l) => l.replace(/\trebase(?: finished|\s*\(finish\)):.*$/, `\trebase (finish): refs/heads/${name} onto ${onto}`)).join('\n'); writeFileSync(path, text); assert.match(text, / onto [0-9a-f]{40}/); };
const work = (x, name, from, file, ago = H) => { x.cut('alpha', name, from); const sha = x.commit('alpha', `T-0901 ${name}`, file, ago); return sha; };
const originOf = async (r, name) => { await r.read(); return r.row(name).origin; };
const note = async (x, r, name) => { // the window: the first event of the graph says "cut from ..."
  const id = r.row(name).id, src = r.b.eventSource;
  const events = openBranchEvents({ branches: { ...r.b, eventSource: (i) => { const s = src(i); return s && { ...s, env: x.env }; } }, config: { branches: {} }, env: x.env, home: join(x.top, 'home') });
  const v = await events.events(id); return v.events.find((e) => e.kind === 'cut')?.note ?? null;
};

test('BRN-T99 s1 "Created from dev" is dev, exact, base; a project without dev says main', async (t) => {
  const { x, open } = stack(t); work(x, 'work/a', 'dev', 'a.txt'); x.leave('alpha');
  assert.deepEqual(await originOf(open(), 'work/a'), { branch: 'dev', sure: 'exact', base: true, row: null });
  const s = stack(t, { dev: false }); work(s.x, 'work/m', 'main', 'm.txt'); s.x.leave('alpha');
  assert.deepEqual(await originOf(s.open(), 'work/m'), { branch: 'main', sure: 'exact', base: true, row: null });
});

test('BRN-T99 s2 born from a sha that stands on the dev line: dev, exact', async (t) => {
  const { x, open, git } = stack(t); const first = git('rev-parse', 'dev'); x.git('alpha', ['checkout', '-q', 'dev']); x.commit('alpha', 'dev two', 'dev2.txt', 30 * H); const second = git('rev-parse', 'dev');
  for (const [name, sha] of [['work/old-sha', first], ['work/tip-sha', second]]) { x.git('alpha', ['checkout', '-q', '-b', name, sha]); x.commit('alpha', `T-0901 ${name}`, `${name.slice(5)}.txt`); }
  x.leave('alpha'); const r = open(); await r.read();
  for (const name of ['work/old-sha', 'work/tip-sha']) assert.deepEqual(r.row(name).origin, { branch: 'dev', sure: 'exact', base: true, row: null }, name);
});

test('BRN-T99 s3 a guess says so: no reflog and a tip on the cut gives that name, guessed', async (t) => {
  const { x, open } = stack(t); work(x, 'work/p', 'dev', 'p.txt'); x.cut('alpha', 'work/c', 'work/p'); x.commit('alpha', 'T-0902 child', 'c.txt'); x.leave('alpha'); rmSync(x.log('alpha', 'work/c'));
  const o = await originOf(open(), 'work/c'); assert.equal(o.branch, 'work/p'); assert.equal(o.sure, 'guessed'); assert.equal(o.base, false);
});
test('BRN-T99 s3 a reflog too long to read whole never makes it exact', async (t) => {
  const { x, open } = stack(t); work(x, 'work/p', 'dev', 'p.txt'); work(x, 'work/c', 'work/p', 'c.txt'); x.leave('alpha');
  const path = x.log('alpha', 'work/c'), [made, ...rest] = readFileSync(path, 'utf8').trim().split('\n'), at = made.split(' ')[1];
  const still = `${at} ${at} Test Person <person@example.com> ${Math.floor(Date.now() / 1000)} +0000\treset: moving to HEAD`;
  writeFileSync(path, `${[made, ...Array(2500).fill(still), ...rest].join('\n')}\n`); assert.ok(statSync(path).size > 300 * 1024);
  const o = await originOf(open(), 'work/c'); assert.notEqual(o.sure, 'exact'); assert.notEqual(o.base && o.sure, 'exact');
});

test('BRN-T99 s4 THE FALSE CASE: cut by sha from a branch that moved on, no reflog: not known, never dev', async (t) => {
  const { x, open, git } = stack(t); work(x, 'work/p', 'dev', 'p.txt'); const cutAt = git('rev-parse', 'work/p');
  x.git('alpha', ['checkout', '-q', '-b', 'work/c', cutAt]); x.commit('alpha', 'T-0902 child', 'c.txt');
  x.git('alpha', ['checkout', '-q', 'work/p']); x.commit('alpha', 'T-0903 more', 'm1.txt'); x.commit('alpha', 'T-0904 more again', 'm2.txt'); x.leave('alpha'); rmSync(x.log('alpha', 'work/c'));
  const o = await originOf(open(), 'work/c'); assert.deepEqual(o, { branch: null, sure: 'unknown', base: false, row: null }, 'never "from dev"');
});
test('BRN-T99 s4 the same with the birth line kept: the parent, exact', async (t) => {
  const { x, open } = stack(t); work(x, 'work/p', 'dev', 'p.txt'); x.cut('alpha', 'work/c', 'work/p'); x.commit('alpha', 'T-0902 child', 'c.txt');
  x.git('alpha', ['checkout', '-q', 'work/p']); x.commit('alpha', 'T-0903 more', 'm1.txt'); x.commit('alpha', 'T-0904 more again', 'm2.txt'); x.leave('alpha');
  const o = await originOf(open(), 'work/c'); assert.equal(o.branch, 'work/p'); assert.equal(o.sure, 'exact'); assert.equal(o.base, false);
});
test('BRN-T99 s4 a child with no reflog on the same commit as its parent tip is never dev', async (t) => {
  const { x, open, git } = stack(t); work(x, 'work/p', 'dev', 'p.txt'); const tip = git('rev-parse', 'work/p');
  x.git('alpha', ['checkout', '-q', '-b', 'work/c', tip]); x.commit('alpha', 'T-0902 child', 'c.txt'); x.leave('alpha'); rmSync(x.log('alpha', 'work/c'));
  const o = await originOf(open(), 'work/c'); assert.equal(o.base, false, 'not the base'); assert.notEqual(o.branch, 'dev');
});

test('BRN-T99 s5 two sisters on one commit, the birth names the second: the second is named, in origin and in the note of the window', async (t) => {
  const { x, open, git } = stack(t); work(x, 'work/sis-a', 'dev', 's.txt'); git('branch', 'work/sis-b', 'work/sis-a'); x.cut('alpha', 'work/c', 'work/sis-b'); x.commit('alpha', 'T-0902 child', 'c.txt'); x.leave('alpha');
  const r = open(); const o = await originOf(r, 'work/c'); assert.equal(o.branch, 'work/sis-b'); assert.equal(o.sure, 'exact');
  assert.match(await note(x, r, 'work/c'), /cut from work\/sis-b/, 'the window names the same one');
});
test('BRN-T99 s5 a rebase onto dev: dev, exact', async (t) => {
  const { x, open, git } = stack(t); work(x, 'work/r', 'dev', 'r.txt'); x.git('alpha', ['checkout', '-q', 'dev']); x.commit('alpha', 'dev two', 'dev2.txt', 30 * H);
  x.git('alpha', ['checkout', '-q', 'work/r']); git('rebase', 'dev'); modernRebase(x, 'work/r', git('rev-parse', 'dev')); x.leave('alpha');
  assert.deepEqual(await originOf(open(), 'work/r'), { branch: 'dev', sure: 'exact', base: true, row: null });
});

const rows = (r, p = 'alpha') => { const v = r.b.view(); const repo = v.repos.find((q) => q.name === p); return [...repo.rows, ...repo.done]; };
test('BRN-T99 s6 origin.row is the id of the parent\'s row, also a done row; a trunk has no key', async (t) => {
  const { x, open } = stack(t); work(x, 'work/a', 'dev', 'a.txt'); work(x, 'work/b', 'work/a', 'b.txt'); work(x, 'work/c', 'work/b', 'c.txt'); x.leave('alpha');
  const r = open(); await r.read(); const all = rows(r); const id = (n) => all.find((q) => q.branch === n).id;
  assert.deepEqual(all.find((q) => q.branch === 'work/c').origin, { branch: 'work/b', sure: 'exact', base: false, row: id('work/b') }, 'C from B');
  assert.deepEqual(all.find((q) => q.branch === 'work/b').origin, { branch: 'work/a', sure: 'exact', base: false, row: id('work/a') }, 'B from A');
  assert.equal(all.find((q) => q.branch === 'work/a').origin.base, true, 'A from dev'); assert.equal(all.find((q) => q.branch === 'work/a').origin.row, null);
  for (const trunk of all.filter((q) => ['dev', 'main'].includes(q.branch))) assert.equal('origin' in trunk, false, `${trunk.branch} is a trunk: no key`);
});
test('BRN-T99 s6 a parent that is merged and done: its done row is named', async (t) => {
  const { x, open } = stack(t); work(x, 'work/a', 'dev', 'a.txt'); x.cut('alpha', 'work/b', 'work/a'); x.commit('alpha', 'T-0902 child', 'b.txt'); x.git('alpha', ['checkout', '-q', 'dev']); x.git('alpha', ['merge', '-q', '--no-ff', '-m', 'Merge work/a', 'work/a'], H / 2); x.leave('alpha');
  const r = open(); await r.read(); const v = r.b.view().repos[0]; const a = v.done.find((q) => q.branch === 'work/a') ?? v.rows.find((q) => q.branch === 'work/a'); assert.ok(a, 'the parent has a row, a done one');
  const b = [...v.rows, ...v.done].find((q) => q.branch === 'work/b'); assert.equal(b.origin.branch, 'work/a'); assert.equal(b.origin.row, a.id);
});
test('BRN-T99 s6 a hidden prefix, an old parent and a deleted parent have no row: the name stays for the first two, the id is null', async (t) => {
  const { x, open, git } = stack(t); work(x, 'ci-try/h', 'dev', 'h.txt'); work(x, 'work/c1', 'ci-try/h', 'c1.txt'); work(x, 'work/old', 'dev', 'o.txt', 20 * DAY); work(x, 'work/c2', 'work/old', 'c2.txt');
  work(x, 'work/gone', 'dev', 'g.txt'); work(x, 'work/c3', 'work/gone', 'c3.txt'); x.leave('alpha'); git('branch', '-q', '-D', 'work/gone');
  const r = open(); await r.read(); const all = rows(r); const of = (n) => all.find((q) => q.branch === n).origin;
  assert.equal(all.some((q) => q.branch === 'ci-try/h'), false, 'no row of the hidden one'); assert.deepEqual([of('work/c1').branch, of('work/c1').row], ['ci-try/h', null]);
  assert.equal(all.some((q) => q.branch === 'work/old'), false, 'no row of the old one in the answer'); assert.deepEqual([of('work/c2').branch, of('work/c2').row], ['work/old', null]);
  assert.equal(of('work/c3').row, null, 'the deleted one has no row'); assert.equal(of('work/c3').base, false); assert.notEqual(of('work/c3').branch, 'dev', 'and is never dev');
  for (const q of all) if (q.origin?.row) assert.ok(all.some((o) => o.id === q.origin.row), 'a row id that is not sent');
});

const callsOf = async (t, n) => { const { x, open } = stack(t, { remote: true }); for (let i = 0; i < n; i++) work(x, `work/n${i}`, 'dev', `n${i}.txt`); x.leave('alpha'); const r = open(); await r.read(); return r.calls.length; };
test('BRN-T99 s7 pin (green before the build): the git calls of one round do not grow with the branches: 3 and 9 make the same', async (t) => {
  const three = await callsOf(t, 3), nine = await callsOf(t, 9); assert.equal(nine, three, `${three} calls for 3 branches, ${nine} for 9`);
});
test('BRN-T99 s7 a guest keeps origin.branch "feature/home/x" whole and gets no project more', async (t) => {
  const { x, open } = stack(t); work(x, 'feature/home/x', 'dev', 'x.txt'); work(x, 'work/c', 'feature/home/x', 'c.txt'); x.leave('alpha');
  const r = open({ private: false }); await r.read(); const view = r.b.view(); const guest = { publicMode: true, isOwner: false, ownersOnly: true };
  const row = forViewer(view, guest).repos[0].rows.find((q) => q.branch === 'work/c'); assert.equal(row.origin.branch, 'feature/home/x', 'whole, not "feature[path]"');
  const hid = stack(t); work(hid.x, 'work/z', 'dev', 'z.txt'); hid.x.leave('alpha'); const q = hid.open(); await q.read(); const mine = q.b.view();
  assert.deepEqual(forViewer(mine, guest).repos.map((p) => p.name), [], 'a private project stays out for a guest');
  assert.deepEqual(forViewer(view, guest).repos.map((p) => p.name), ['alpha'], 'and only that one');
});

test('BRN-T99 s8 a fresh branch "Created from P" with no commit of its own: P, exact, never dev', async (t) => {
  const { x, open } = stack(t); work(x, 'work/p', 'dev', 'p.txt'); x.cut('alpha', 'work/f', 'work/p'); x.leave('alpha');
  const o = await originOf(open(), 'work/f'); assert.equal(o.branch, 'work/p'); assert.equal(o.sure, 'exact'); assert.equal(o.base, false);
});
test('BRN-T99 s8 rebased onto a commit inside Q while born from P: not P', async (t) => {
  const { x, open, git } = stack(t); work(x, 'work/p', 'dev', 'p.txt'); work(x, 'work/q', 'dev', 'q1.txt'); const q1 = git('rev-parse', 'work/q'); x.commit('alpha', 'T-0903 q two', 'q2.txt');
  x.cut('alpha', 'work/c', 'work/p'); x.commit('alpha', 'T-0902 child', 'c.txt'); git('rebase', '--onto', q1, 'work/p'); modernRebase(x, 'work/c', q1); x.leave('alpha');
  const o = await originOf(open(), 'work/c'); assert.notEqual(o.branch, 'work/p', 'where it stands now'); assert.equal(o.base, false);
});
test('BRN-T99 s8 cut from a local dev that is ahead of its GitHub copy: dev, base, never a branch called dev', async (t) => {
  const { x, open, git } = stack(t, { remote: true }); x.git('alpha', ['checkout', '-q', 'dev']); x.commit('alpha', 'dev ahead of gh', 'ahead.txt', 20 * H); work(x, 'work/c', 'dev', 'c.txt'); x.leave('alpha'); assert.notEqual(git('rev-parse', 'dev'), git('rev-parse', 'gh/dev'));
  const o = await originOf(open(), 'work/c'); assert.equal(o.base, true); assert.equal(o.branch, 'dev'); assert.equal(o.sure, 'exact');
});

// BRN-T99 s9 (review) a birth from dev is cancelled when the branch was moved onto another branch's commits later: reset, "Reset to", a rebase onto it. Never dev; P, guessed, or not known.
// BRN-T99 s10 (review) a guest reads no hidden name: a parent with no row for him is "not known" without a name; the owner's view keeps it.
// BRN-T99 s11 (review) two branches that guess each other name no one. s12 (lead ruling) born from P, P fast-forwarded into dev: dev, guessed.
const P2 = (x, git) => { x.cut('alpha', 'work/p', 'dev'); x.commit('alpha', 'p1', 'p1.txt'); x.commit('alpha', 'p2', 'p2.txt'); return git('rev-parse', 'HEAD'); };
const notDev = (o, why) => { assert.equal(o.base, false, `${why}: never dev`); assert.ok(o.branch === null || o.branch === 'work/p', why); if (o.branch === null) assert.equal(o.sure, 'unknown', why); };
for (const [name, move] of [
  ['reset --hard to P', (x, git) => { git('reset', '-q', '--hard', 'work/p'); x.commit('alpha', 'c1', 'c1.txt'); }],
  ['checkout -B onto P', (x, git) => { git('checkout', '-q', '-B', 'work/c', 'work/p'); x.commit('alpha', 'c1', 'c1.txt'); }],
  ['rebase onto P (older git line)', (x, git) => { x.commit('alpha', 'c1', 'c1.txt'); git('rebase', '-q', 'work/p'); }],
  ['rebase onto P (modern line)', (x, git, p) => { x.commit('alpha', 'c1', 'c1.txt'); git('rebase', '-q', 'work/p'); modernRebase(x, 'work/c', p); }],
]) test(`BRN-T99 s9 born from dev, then ${name}: never dev`, async (t) => {
  const { x, open, git } = stack(t); const p = P2(x, git); x.cut('alpha', 'work/c', 'dev'); move(x, git, p); x.leave('alpha');
  notDev(await originOf(open(), 'work/c'), name);
});
test('BRN-T99 s10 a guest gets no hidden name; the owner keeps it', async (t) => {
  const { x, open } = stack(t); work(x, 'ci-try/secret', 'dev', 'h.txt'); work(x, 'work/c', 'ci-try/secret', 'c.txt'); x.leave('alpha');
  const r = open(); await r.read(); const all = r.b.view(); assert.equal(r.row('work/c').origin.branch, 'ci-try/secret', 'unfiltered view');
  for (const ownersOnly of [true, false]) { const v = forViewer(all, { publicMode: true, isOwner: false, ownersOnly }); const rows = v.repos.flatMap((q) => [...q.rows, ...(q.done ?? [])]); assert.ok(!JSON.stringify(v).includes('ci-try/secret'), 'no hidden name'); for (const q of rows.filter((y) => y.branch === 'work/c')) assert.deepEqual(q.origin, { branch: null, sure: 'unknown', base: false, row: null }); }
});
test('BRN-T99 s11 two branches with no proof that guess each other: no one is named', async (t) => {
  const { x, open, git } = stack(t); x.cut('alpha', 'work/a', 'dev'); x.commit('alpha', 'a1', 'a1.txt'); git('branch', 'work/kid'); x.commit('alpha', 'a2', 'a2.txt'); rmSync(x.log('alpha', 'work/a')); x.leave('alpha');
  const o = await originOf(open(), 'work/a'); assert.equal(o.branch, null, 'a is not said to come from its own child'); assert.equal(o.sure, 'unknown');
});
test('BRN-T99 s12 born from P, then P was fast-forwarded into dev: dev, guessed (not exact)', async (t) => {
  const { x, open, git } = stack(t); P2(x, git); x.cut('alpha', 'work/c', 'work/p'); x.commit('alpha', 'c1', 'c1.txt'); git('checkout', '-q', 'dev'); git('merge', '-q', '--ff-only', 'work/p'); x.leave('alpha');
  assert.deepEqual(await originOf(open(), 'work/c'), { branch: 'dev', sure: 'guessed', base: true, row: null });
});
