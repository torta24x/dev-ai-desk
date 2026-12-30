// BWN-T4 [sev:high] Dev Desk T-0397 (D19): openBranches on a real temp git repo, windowDays 3: what the window gives, and what the plain answer still does.
// Owner words (2026-12-30, verbatim): "on dev desk I need to abeable to see the last 7 days branche s"
// BWN-T4 s1 a branch quiet for 5 days is in 7 days with its commit date; the plain answer (windowDays 3) still hides it.
// BWN-T4 s2 finished branches are not trimmed: 15 merged and deleted all come (the plain answer keeps 10).
// BWN-T4 s3 a closed pull request and a merge into another base, both with the branch deleted, make a row each.
// BWN-T4 s4 a ref, its merged pull request and its tag are one row.
// BWN-T4 s5 dates: pushed, commit, created (only from a reflog that starts at zero); a branch with no commits of its own by created.
// BWN-T4 s6 windows nest (today in 7 in 30 in all); helpers (e2e-try/) make no row; each id once; the counts say what is there.
// BWN-T4 s7 the plain answer: no window, no when, no gone, no new count.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { DAY, H, MIN, NOW, allRows, box, byBranch, desk, namesOf, repoOf, repoRow } from './helpers/bwn-box.mjs';

function world(t) {
  const x = box(t, 'bwn-t4-'); x.init('alpha'); x.remote('alpha'); x.push('alpha', ['main'], NOW - 8 * DAY);
  const live = (b, cutAt, at) => { x.cut('alpha', b, 'main', cutAt); const s = x.commit('alpha', `T-0911 on ${b}`, at); x.leave('alpha', at); return s; };
  live('work/quiet-five-days', NOW - 6 * DAY, NOW - 5 * DAY);
  live('work/fresh-today', NOW - 3 * H, NOW - H);
  live('work/yesterday-ist', NOW - 5 * H, NOW - 3 * H);
  live('work/pushed-late', NOW - 5 * DAY, NOW - 4 * DAY); x.push('alpha', ['work/pushed-late'], NOW - 2 * DAY);
  x.cut('alpha', 'work/empty-cut', 'main', NOW - 4 * DAY); x.leave('alpha', NOW - 4 * DAY);
  const trimmed = live('work/reflog-trimmed', NOW - 9 * DAY, NOW - 4 * DAY);
  writeFileSync(x.reflog('alpha', 'refs/heads/work/reflog-trimmed'), `${trimmed} ${trimmed} Test Person <person@example.com> ${Math.floor((NOW - DAY) / 1000)} +0000\treset: moving to HEAD\n`);
  live('e2e-try/helper-copy', NOW - 2 * DAY, NOW - 2 * DAY);
  const triple = live('work/triple', NOW - 4 * DAY, NOW - 3 * DAY); x.push('alpha', ['work/triple'], NOW - 3 * DAY);
  x.tagged('alpha', 'archive/work/triple-1226', NOW - 3 * DAY);
  const head = (n) => x.git('alpha', ['commit-tree', x.git('alpha', ['rev-parse', 'main^{tree}']), '-p', 'main', '-m', `merged ${n}`], NOW - 4 * DAY);
  x.git('alpha', ['checkout', '-q', 'main'], NOW - DAY); x.commit('alpha', 'later work on main', NOW - DAY); x.cut('alpha', 'work/empty-late', 'main', NOW - 4 * DAY); x.leave('alpha', NOW - 4 * DAY); // cut 4 days ago at a commit that is only 1 day old: the tip is newer than the cut
  const done = [{ number: 50, branch: 'work/triple', head: triple, base: 'main', state: 'merged', mergedAt: NOW - 2 * DAY, createdAt: NOW - 3 * DAY }];
  for (let i = 1; i <= 15; i += 1) done.push({ number: 100 + i, branch: `work/m${i}`, head: head(`m${i}`), base: 'main', state: 'merged', mergedAt: NOW - 3 * DAY - i * MIN, createdAt: NOW - 4 * DAY });
  done.push({ number: 70, branch: 'work/closed-pr', head: head('closed'), base: 'main', state: 'closed', closedAt: NOW - 2 * DAY, createdAt: NOW - 5 * DAY });
  done.push({ number: 71, branch: 'work/other-base', head: head('other'), base: 'release/x', state: 'merged', mergedAt: NOW - 2 * DAY, createdAt: NOW - 4 * DAY });
  const d = desk(t, x, [repoRow(x, 'alpha', { remote: 'gh', github: 'acme/alpha' })], { branches: { windowDays: 3 }, prs: { alpha: done } }); return { x, d };
}
const one = (a, n) => { const r = byBranch(a, n); assert.equal(r.length, 1, `one row for ${n}, got ${r.length}`); return r[0]; };

test('BWN-T4 s1 a branch quiet for 5 days: in 7 days with its commit date; the plain answer hides it', async (t) => {
  const { d } = world(t); await d.read(); const a = await d.window('7');
  const r = one(a, 'work/quiet-five-days'); assert.deepEqual(r.when, { at: NOW - 5 * DAY, kind: 'commit' }); assert.equal(r.gone, null);
  assert.ok(repoOf(a).rows.some((x) => x.branch === 'work/quiet-five-days'), 'an unfinished branch is in rows, not in done');
  const plain = (await d.route('')).body, pr = repoOf(plain);
  assert.equal(pr.rows.some((x) => x.branch === 'work/quiet-five-days'), false, 'windowDays 3 still cuts the plain answer');
  assert.ok(pr.counts.hidden.old >= 1, 'and counts it as old');
});

test('BWN-T4 s2 finished branches are not trimmed', async (t) => {
  const { d } = world(t); await d.read(); const a = await d.window('7');
  for (let i = 1; i <= 15; i += 1) { const r = one(a, `work/m${i}`); assert.equal(r.when.kind, 'merged', `m${i}`); assert.equal(r.when.at, NOW - 3 * DAY - i * MIN, `m${i}`); assert.ok(repoOf(a).done.some((x) => x.id === r.id), `m${i} is in done`); }
  assert.equal(repoOf((await d.route('')).body).done.length, 10, 'the plain answer keeps 10 of them, as before');
});

test('BWN-T4 s3 a closed pull request and a merge into another base, branch deleted: a row each', async (t) => {
  const { d } = world(t); await d.read(); const a = await d.window('7');
  const c = one(a, 'work/closed-pr'), o = one(a, 'work/other-base');
  assert.deepEqual(c.when, { at: NOW - 2 * DAY, kind: 'closed' }); assert.deepEqual(o.when, { at: NOW - 2 * DAY, kind: 'merged' });
  for (const r of [c, o]) { assert.equal(r.state, 'gone', r.branch); assert.ok(repoOf(a).done.some((x) => x.id === r.id), `${r.branch} is in done`); assert.deepEqual(r.machines, [], r.branch); }
});

test('BWN-T4 s4 a ref, its merged pull request and its tag are one row', async (t) => {
  const { d } = world(t); await d.read(); const a = await d.window('7');
  const r = one(a, 'work/triple'); assert.equal(r.state, 'merged'); assert.equal(r.gone, null, 'the ref is live');
  assert.equal(namesOf(a).filter((n) => /triple/.test(n)).length, 1, 'the tag with its -1226 ending adds no row');
  const ids = allRows(a).map((x) => x.id); assert.equal(new Set(ids).size, ids.length, 'each id once in the whole answer');
});

test('BWN-T4 s5 dates: pushed, commit, created; created only from a reflog that starts at zero', async (t) => {
  const { d } = world(t); await d.read(); const a = await d.window('7');
  assert.deepEqual(one(a, 'work/pushed-late').when, { at: NOW - 2 * DAY, kind: 'pushed' }, 'pushed 2 days ago, committed 4: the later one');
  assert.deepEqual(one(a, 'work/fresh-today').when, { at: NOW - H, kind: 'commit' });
  assert.deepEqual(one(a, 'work/empty-cut').when, { at: NOW - 4 * DAY, kind: 'created' }, 'no commit of its own: the day it was cut, not the commit of main from 90 days ago');
  assert.deepEqual(one(a, 'work/empty-late').when, { at: NOW - 4 * DAY, kind: 'created' }, 'no commit of its own: created, though the commit under it is newer');
  assert.deepEqual(one(a, 'work/reflog-trimmed').when, { at: NOW - 4 * DAY, kind: 'commit' }, 'a reflog that starts from a commit is no birth');
});

test('BWN-T4 s6 windows nest; helpers make no row; the counts say what is there', async (t) => {
  const { d } = world(t); await d.read(); const sets = {};
  for (const id of ['today', '7', '30', 'all']) { const a = await d.window(id); sets[id] = new Set(namesOf(a)); assert.equal(a.window.id, id); const r = repoOf(a); assert.equal(r.counts.window.total, r.rows.length + r.done.length + r.counts.window.more, `${id}: total = what is sent + what is cut`); assert.deepEqual([r.counts.window.more, r.counts.window.archived], [0, 0], `${id}: nothing cut, no tag-only branch here`); assert.equal(namesOf(a).includes('e2e-try/helper-copy'), false, `${id}: no helper row`); }
  for (const [small, big] of [['today', '7'], ['7', '30'], ['30', 'all']]) for (const n of sets[small]) assert.ok(sets[big].has(n), `${n} of ${small} is in ${big}`);
  assert.ok(sets.today.has('work/fresh-today')); assert.equal(sets.today.has('work/yesterday-ist'), false, 'committed at 22:30 on 30 Dec in India'); assert.equal(sets.today.has('work/quiet-five-days'), false);
  assert.ok(sets['7'].has('work/yesterday-ist')); assert.equal(sets['7'].has('e2e-try/helper-copy'), false);
});

test('BWN-T4 s7 the plain answer carries nothing of the window', async (t) => {
  const { d } = world(t); await d.read(); const a = (await d.route('')).body, peek = (await d.route('peek=1')).body;
  for (const v of [a, peek]) {
    assert.equal('window' in v, false, 'no window at the top'); assert.equal(v.enabled, true);
    for (const r of v.repos) { assert.equal('window' in r.counts, false); assert.equal('attention' in r.counts, false); for (const row of [...r.rows, ...r.done]) { assert.equal('when' in row, false, row.branch); assert.equal('gone' in row, false, row.branch); assert.equal('light' in row, false, row.branch); } }
  }
  assert.deepEqual(Object.keys(a).sort(), ['enabled', 'doneHours', 'machines', 'now', 'reading', 'refreshMs', 'repos', 'shots', 'stages', 'stuckMs', 'windowDays'].sort(), 'the same top keys as before');
  assert.deepEqual(Object.keys(a.repos[0].counts).sort(), ['closed', 'done', 'githubOnly', 'hidden', 'local', 'merged', 'open', 'quiet', 'red', 'shown', 'skipped', 'stuck', 'total', 'waiting'].sort(), 'the same count keys as before');
});
