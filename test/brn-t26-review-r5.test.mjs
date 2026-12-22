// BRN-T26 [sev:high] Dev Desk T-0208: six findings of review round 5 on the Branches page and the graph of one branch.
// Owner words (2026-12-22, verbatim): "show complete when togled for last 10 branches with date"
// BRN-T26 s1 a cut that a rebase moved has no time: the birth time of the branch belongs to the commit it was made at.
// BRN-T26 s2 a branch merged by its PR and later, with new commits, by git: completed at the later merge.
// BRN-T26 s3 bad merged entries and answers in the state file are dropped; the reader goes on with the good ones.
// BRN-T26 s4 an answer with an unread source is kept for a minute too: a guest who asks again starts no git.
// BRN-T26 s5 a guest gets no CI runs older than ten minutes.
// BRN-T26 s6 a merged branch is told as deleted only when the heads of the remote are known.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openBranches } from '../src/branches.mjs';
import { openBranchEvents } from '../src/branch-events.mjs';
import { makeRun } from '../src/branch-read.mjs';

const MIN = 60_000, H = 60 * MIN, T0 = Math.floor(Date.now() / 1000) * 1000, iso = (ms) => new Date(ms).toISOString();

// Real git in a temporary folder; the answers of GitHub and of the remote are made up, so nothing leaves the machine.
function rig(t) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'brn-t26-'))); t.after(() => rmSync(top, { recursive: true, force: true }));
  for (const d of ['repo', 'home', 'data']) mkdirSync(join(top, d));
  const g = { top, now: T0, git: 0, done: [], runs: [], heads: [], remoteDown: false };
  g.do = (ago, ...a) => {
    const d = `${(T0 - ago) / 1000} +0000`;
    return execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: join(top, 'repo'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
      env: { PATH: process.env.PATH, HOME: join(top, 'home'), GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d } }).trim();
  };
  g.save = (ago, m) => { g.do(ago, 'commit', '-q', '--allow-empty', '-m', m); return g.do(0, 'rev-parse', 'HEAD'); };
  g.pr = (number, branch, head, ago) => ({ number, title: `PR ${branch}`, url: `https://github.com/acme/demo/pull/${number}`, state: 'MERGED', createdAt: iso(T0 - ago - H), closedAt: iso(T0 - ago), mergedAt: iso(T0 - ago),
    headRefName: branch, headRefOid: head, baseRefName: 'dev', isCrossRepository: false, mergeCommit: null });
  g.do(0, 'init', '-q'); g.do(0, 'symbolic-ref', 'HEAD', 'refs/heads/main'); g.save(90 * H, 'start'); g.do(80 * H, 'checkout', '-q', '-b', 'dev'); g.base = g.save(80 * H, 'dev one');
  const real = makeRun();
  const run = async (file, args, o) => {
    if (/gh$/.test(file)) {
      if (args[0] === 'run') return JSON.stringify(g.runs);
      return JSON.stringify({ data: { rateLimit: { cost: 1, remaining: 4000, resetAt: iso(T0 + H) }, repository: { open: { totalCount: 0, nodes: [] }, done: { nodes: g.done } } } });
    }
    if (args[0] === 'ls-remote') { if (g.remoteDown) throw Object.assign(new Error('no network'), { code: 1 }); return g.heads.map(([b, sha]) => `${sha}\trefs/heads/${b}\n`).join(''); }
    g.git += 1; return real(file, args, o);
  };
  g.start = async () => {
    const config = { branches: { enabled: true, windowDays: 30, repos: [{ name: 'demo', dir: join(top, 'repo'), remote: 'origin', github: 'acme/demo', dev: 'dev', main: 'main', ci: ['ci'] }] } };
    g.b = openBranches({ config, example: {}, dataDir: join(top, 'data'), home: join(top, 'home'), env: { PATH: process.env.PATH }, now: () => g.now, run });
    g.events = openBranchEvents({ branches: g.b, config, home: join(top, 'home') }).events; await g.read();
  };
  g.read = async () => { await g.b.watch(); for (let i = 0; i < 4000 && g.b.view().reading; i++) await new Promise((r) => setTimeout(r, 2)); assert.equal(g.b.view().reading, false); };
  g.p = () => g.b.view({ repo: 'demo', all: true }).repos[0]; g.done1 = (name) => g.p().done.find((r) => r.branch === name);
  g.id = (name) => { const r = g.p().rows.find((x) => x.branch === name); assert.ok(r, `a row for ${name}`); return r.id; };
  return g;
}
const ci = (sha) => ({ databaseId: 1, workflowName: 'ci', conclusion: 'success', status: 'completed', url: 'https://github.com/acme/demo/actions/runs/1', createdAt: iso(T0 - 2 * H), startedAt: iso(T0 - 2 * H), updatedAt: iso(T0 - H), headSha: sha, event: 'push' });

test('BRN-T26 s1 a rebased branch: the cut is the new commit, without the time the branch was made', async (t) => {
  const g = rig(t);
  for (const n of ['work/stays', 'work/moved']) { g.do(50 * H, 'checkout', '-q', '-b', n, 'dev'); g.save(48 * H, `step of ${n}`); }
  g.do(40 * H, 'checkout', '-q', 'dev'); const next = g.save(40 * H, 'dev two'); g.do(30 * H, 'checkout', '-q', 'work/moved'); g.do(30 * H, 'rebase', '-q', 'dev'); await g.start();
  const cut = async (n) => (await g.events(g.id(n))).events.find((e) => e.kind === 'cut');
  const stays = await cut('work/stays'), moved = await cut('work/moved');
  assert.deepEqual([stays.sha, stays.at], [g.base, T0 - 50 * H]); assert.equal(moved.sha, next); assert.ok(!('at' in moved), `a time that is not known is left out: ${moved.at}`);
});
test('BRN-T26 s2 merged by its PR, then a new commit merged by git: completed at the second merge', async (t) => {
  const g = rig(t); g.do(30 * H, 'checkout', '-q', '-b', 'work/twice', 'dev'); const head = g.save(24 * H, 'first'); g.do(22 * H, 'checkout', '-q', 'dev'); g.do(22 * H, 'merge', '-q', '--no-ff', '-m', 'PR 1', 'work/twice');
  g.done.push({ ...g.pr(1, 'work/twice', head, 22 * H), mergeCommit: { oid: g.do(0, 'rev-parse', 'dev') } });
  g.do(10 * H, 'checkout', '-q', 'work/twice'); g.save(10 * H, 'second'); g.do(4 * H, 'checkout', '-q', 'dev'); g.do(4 * H, 'merge', '-q', '--no-ff', '-m', 'by hand', 'work/twice'); await g.start();
  const row = g.done1('work/twice'); assert.ok(row); assert.equal(iso(row.doneAt), iso(T0 - 4 * H)); assert.equal(row.cells.dev.at, row.doneAt);
});
test('BRN-T26 s3 a broken entry in the state file does not stop the reader, and the good ones stay', async (t) => {
  const good = { number: 3, base: 'dev', mergedAt: T0 - 9 * H, mergeOid: null, branch: 'work/kept' }, { branch: _b, ...noBranch } = good;
  const cases = { 'an entry that is null': { merged: { demo: { ['a'.repeat(40)]: null } } }, 'an entry without branch': { merged: { demo: { ['a'.repeat(40)]: noBranch } } }, 'an answer that is text': { merged: {}, answers: { demo: 'x' } } };
  for (const [what, more] of Object.entries(cases)) await t.test(what, async (t2) => {
    const g = rig(t2), said = []; t2.mock.method(console, 'error', (x) => said.push(x));
    const state = { v: 1, seen: {}, ...more, merged: { demo: { ...more.merged.demo, ['b'.repeat(40)]: good } } }; writeFileSync(join(g.top, 'data', 'branches-state.json'), JSON.stringify(state)); await g.start();
    assert.deepEqual(said.filter((x) => /: read:|starting empty/.test(x)), []); assert.equal(g.p().read.gh.ok, true); assert.deepEqual(g.p().done.map((r) => r.branch), ['work/kept']);
  });
});
test('BRN-T26 s4 a guest without CI runs: the second ask within a minute starts no git, a later one does', async (t) => {
  const g = rig(t); g.do(5 * H, 'checkout', '-q', '-b', 'work/line', 'dev'); g.save(4 * H, 'step'); await g.start(); const id = g.id('work/line'), ask = async () => { const n = g.git, v = await g.events(id, { mayAsk: false }); return [g.git - n, v]; };
  const [n1, v1] = await ask(); assert.ok(n1 > 0); assert.deepEqual(v1.unread, ['gh']); g.now += 50_000; const [n2, v2] = await ask(); assert.equal(n2, 0); assert.deepEqual(v2, v1); g.now += 11_000; const [n3] = await ask(); assert.ok(n3 > 0, 'read again after the minute');
});
test('BRN-T26 s5 a guest sees the runs the owner read, for ten minutes and not longer', async (t) => {
  const g = rig(t); g.do(5 * H, 'checkout', '-q', '-b', 'work/line', 'dev'); g.runs = [ci(g.save(4 * H, 'step'))]; await g.start(); const id = g.id('work/line'), runs = (v) => v.events.filter((e) => e.kind === 'ci').length;
  assert.equal(runs(await g.events(id)), 1, 'the owner'); g.now += 9.5 * MIN; assert.equal(runs(await g.events(id, { mayAsk: false })), 1, 'at 9.5 minutes');
  g.now += 0.6 * MIN; const late = await g.events(id, { mayAsk: false }); assert.equal(runs(late), 0, 'at 10.1 minutes, a kept answer too'); assert.deepEqual([late.unread, late.whole], [['gh'], false]);
});
test('BRN-T26 s6 the remote is not read: a merged branch that is not here is not called deleted', async (t) => {
  const g = rig(t); g.do(9 * H, 'checkout', '-q', '-b', 'work/far', 'dev'); const head = g.save(8 * H, 'far'); g.do(7 * H, 'checkout', '-q', 'dev'); g.do(7 * H, 'merge', '-q', '--no-ff', '-m', 'PR 4', 'work/far'); g.do(0, 'branch', '-q', '-D', 'work/far');
  g.done.push(g.pr(4, 'work/far', head, 7 * H)); g.remoteDown = true; await g.start(); const told = () => /deleted/.test(JSON.stringify(g.done1('work/far').cells));
  assert.equal(g.p().read.remote.ok, false); assert.equal(told(), false, 'not known yet'); assert.equal(g.done1('work/far').cells.pushed.s, 'unread'); assert.equal(g.done1('work/far').doneAt, T0 - 7 * H);
  g.remoteDown = false; g.heads = [['dev', g.do(0, 'rev-parse', 'dev')]]; g.now += 11 * MIN; await g.read(); assert.equal(g.p().read.remote.ok, true); assert.equal(told(), true, 'the remote does not have it'); assert.deepEqual(g.done1('work/far').machines, []);
});
