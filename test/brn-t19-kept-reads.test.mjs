// BRN-T19 [sev:high] Dev Desk T-0208: a restart without the internet keeps the dial right.
// Seen live 2026-12-22 11:48: GitHub "not read yet (failed)" after a restart; 88 branches showed instead of 41, and red and stuck went away.
// BRN-T19 s1 a restart with the network down: the last answers of GitHub, the remote and the dev server hold, with their own time.
// BRN-T19 s2 in one process too; a new good read takes over.
// BRN-T19 s3 older than 24 hours, of another project address, or broken content: not used, and the rest of the file is.
// BRN-T19 s4 a failed first read is tried again after 30 s, then 60 s, then as before; a rate limit still waits for its reset.
// BRN-T19 s5 the file: 0600, nothing written by a failed read, an answer over the size limit is not kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openBranches } from '../src/branches.mjs';
import { makeRun } from '../src/branch-read.mjs';

const MIN = 60_000, H = 60 * MIN, T0 = Math.floor(Date.now() / 1000) * 1000, iso = (ms) => new Date(ms).toISOString();
function rig(t) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'brn-t19-'))), repo = join(top, 'repo'); t.after(() => rmSync(top, { recursive: true, force: true })); for (const d of ['repo', 'home', 'data']) mkdirSync(join(top, d));
  const git = (ago, ...a) => { const d = `${Math.floor((T0 - ago) / 1000)} +0000`; return execFileSync('git', ['-c', 'user.name=A', '-c', 'user.email=a@example.com', ...a], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { PATH: process.env.PATH, HOME: join(top, 'home'), GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d } }).trim(); };
  git(0, 'init', '-q'); git(0, 'symbolic-ref', 'HEAD', 'refs/heads/main'); git(90 * H, 'commit', '-q', '--allow-empty', '-m', 'start'); const base = git(0, 'rev-parse', 'HEAD'), tip = {};
  for (const n of ['red', 'wait', 'plain']) { git(0, 'checkout', '-q', '-b', `work/${n}`, 'main'); git(5 * H, 'commit', '-q', '--allow-empty', '-m', n); tip[n] = git(0, 'rev-parse', 'HEAD'); } git(0, 'checkout', '-q', '--detach', 'main');
  const pr = (number, n, conclusion) => ({ number, title: `PR ${n}`, url: `https://github.com/acme/alpha/pull/${number}`, isDraft: false, createdAt: iso(T0 - 4 * H), updatedAt: iso(T0 - 4 * H), headRefName: `work/${n}`, headRefOid: tip[n], baseRefName: 'main', reviewDecision: null, isCrossRepository: false,
    commits: { nodes: [{ commit: { oid: tip[n], checkSuites: { totalCount: 1, nodes: [{ status: 'COMPLETED', conclusion, createdAt: iso(T0 - 4 * H), updatedAt: iso(T0 - 4 * H), workflowRun: { url: 'https://github.com/acme/alpha/actions/runs/1', runNumber: 1, workflow: { name: 'ci' } } }] } } }] } });
  const g = { top, tip, base, down: false, now: T0, n: { gh: 0, remote: 0, ssh: 0 }, open: [pr(1, 'red', 'FAILURE'), pr(2, 'wait', 'SUCCESS')], remaining: 4000, resetAt: T0 + 3 * H, file: join(top, 'data', 'branches-state.json') };
  const real = makeRun(), run = async (file, args, o) => {
    const kind = /gh$/.test(file) ? 'gh' : file === 'ssh' ? 'ssh' : args[0] === 'ls-remote' ? 'remote' : null; if (!kind) return real(file, args, o);
    if (kind === 'gh' && args[0] === 'run') return '[]'; // the CI runs for the dial's points: another question, not counted here
    if (kind === 'gh' && /\/actions\/(workflows|runners)\?/.test(args[1] ?? '')) { if (g.down) throw Object.assign(new Error('no network'), { code: 1 }); return '{}'; } // T-0276, is CI on: another question too
    g.n[kind] += 1; if (g.down) throw Object.assign(new Error('no network'), { code: 1 });
    if (kind === 'ssh') return `${base}\n`; if (kind === 'remote') return [['main', base], ['work/red', tip.red], ['work/wait', tip.wait]].map(([b, s]) => `${s}\trefs/heads/${b}\n`).join('');
    return JSON.stringify({ data: { rateLimit: { cost: 1, remaining: g.remaining, resetAt: iso(g.resetAt) }, repository: { open: { totalCount: g.open.length, nodes: g.open }, done: { nodes: [] } } } });
  };
  g.repo = { name: 'alpha', dir: repo, remote: 'origin', github: 'acme/alpha', main: 'main', ci: ['ci'], deploy: { kind: 'ssh', host: 'box-1', path: '/srv/live', from: 'main' } };
  g.start = () => { g.b = openBranches({ config: { branches: { enabled: true, repos: [g.repo] } }, example: {}, dataDir: join(top, 'data'), home: join(top, 'home'), now: () => g.now, run }); };
  g.read = async () => { await g.b.watch(); for (let i = 0; i < 3000 && g.b.view().reading; i++) await new Promise((r) => setTimeout(r, 2)); assert.equal(g.b.view().reading, false); };
  g.p = () => g.b.view().repos[0]; g.states = () => Object.fromEntries(g.p().rows.filter((r) => r.branch !== 'main').map((r) => [r.branch.slice(5), r.state])); g.row = (n) => g.p().rows.find((r) => r.branch === `work/${n}`);
  g.start(); return g;
}
const RIGHT = { red: 'red', wait: 'stuck', plain: 'quiet' };

test('BRN-T19 s1 a restart with the network down keeps red, stuck, pushed and deployed, and says from when', async (t) => {
  const g = rig(t); await g.read(); assert.deepEqual(g.states(), RIGHT); const cells = g.row('red').cells;
  g.down = true; g.now += 8 * MIN; g.start(); assert.deepEqual([g.p().read.gh.ok, g.p().read.gh.at], [false, T0], 'before the first read too'); await g.read(); assert.deepEqual(g.states(), RIGHT);
  for (const k of ['gh', 'remote', 'deploy']) assert.deepEqual([g.p().read[k].ok, g.p().read[k].at, g.p().read[k].why], [false, T0, 'failed'], k);
  for (const k of ['pushed', 'pr', 'ci', 'review', 'deployed']) assert.deepEqual(g.row('red').cells[k], cells[k], k);
});
test('BRN-T19 s2 the same without a restart, until a new good read', async (t) => {
  const g = rig(t); await g.read(); g.down = true; g.now += 6 * MIN; await g.read(); assert.deepEqual(g.states(), RIGHT); assert.deepEqual([g.p().read.gh.ok, g.p().read.gh.at], [false, T0]);
  g.down = false; g.open.shift(); g.now += 5 * MIN; await g.read(); assert.equal(g.states().red, 'stuck', 'pushed with no PR now'); assert.deepEqual([g.p().read.gh.ok, g.p().read.gh.at], [true, g.now]);
});
test('BRN-T19 s3 old, foreign and broken answers are not used; the rest of the file is', async (t) => {
  const g = rig(t); await g.read(); const good = readFileSync(g.file, 'utf8'); g.down = true;
  const fresh = async (body, at) => { writeFileSync(g.file, body); g.now = at; g.start(); await g.read(); return g.p().read; };
  assert.equal((await fresh(good, T0 + 23 * H)).gh.at, T0); const old = await fresh(good, T0 + 25 * H); assert.deepEqual([old.gh.at, old.remote.at, old.deploy.at], [null, null, null]); assert.equal(g.row('red').cells.pr.tone, 'unknown');
  const bad = (f) => { const s = JSON.parse(good); f(s.answers.alpha, s); return JSON.stringify(s); };
  for (const [what, f] of [['a word', (a) => { a.gh = 'x'; }], ['no lists', (a) => { a.gh.v = {}; }], ['a null PR', (a) => { a.gh.v.open = [null]; }], ['a bad head', (a) => { a.gh.v.open[0].head = 'zz'; }], ['bad suites', (a) => { a.gh.v.open[0].suites = 7; }], ['a future time', (a) => { a.gh.at = T0 + 90 * H; }], ['no answers', (a, s) => { s.answers = [1]; }]]) {
    const r = await fresh(bad(f), T0 + H); assert.equal(r.gh.at, null, what); assert.equal(r.remote.at, what === 'no answers' ? null : T0, what); assert.ok(g.row('red'), what);
  }
  for (const heads of [7, [['a']], [['work/red', 'zz']], [[7, 'a'.repeat(40)]]]) assert.equal((await fresh(bad((a) => { a.remote.v = heads; }), T0 + H)).remote.at, null);
  assert.equal((await fresh(bad((a) => { a.deploy.v = '--help'; }), T0 + H)).deploy.at, null);
  g.repo.github = 'acme/other'; g.repo.deploy.path = '/srv/other'; const o = await fresh(good, T0 + H); assert.deepEqual([o.gh.at, o.deploy.at, o.remote.at], [null, null, T0], 'another address');
});
test('BRN-T19 s4 a failed first read: again after 30 s, then 60 s, then 2 minutes; the page is told to ask sooner', async (t) => {
  const g = rig(t); g.down = true; await g.read(); assert.deepEqual([g.n, g.b.view().refreshMs], [{ gh: 1, remote: 1, ssh: 1 }, 30_000]);
  const at = async (s, n) => { g.now = T0 + s * 1000; await g.read(); assert.deepEqual(g.n, { gh: n, remote: n, ssh: g.n.ssh }, `${s} s`); };
  await at(20, 1); await at(30, 2); assert.equal(g.n.ssh, 2); assert.equal(g.b.view().refreshMs, 60_000); await at(60, 2); await at(90, 3); assert.equal(g.n.ssh, 3); await at(150, 3); await at(210, 4); assert.equal(g.n.ssh, 3, 'ssh back to its own 5 minutes');
  g.down = false; await at(450, 5); assert.equal(g.p().read.gh.ok, true); g.down = true; await at(510, 6); assert.equal(g.b.view().refreshMs, 60_000, 'not a first read any more'); await at(570, 6); await at(630, 7);
  const l = rig(t); l.remaining = 10; await l.read(); l.n.gh = 0; assert.equal(l.b.view().refreshMs, 60_000); l.now += 5 * MIN; await l.read(); assert.equal(l.n.gh, 0, 'a rate limit waits for its reset');
});
test('BRN-T19 s5 the file: owner only, not touched by a failed read, bounded, no host or folder in the answers', async (t) => {
  const g = rig(t); await g.read(); assert.equal(statSync(g.file).mode & 0o777, 0o600); const of = () => JSON.parse(readFileSync(g.file, 'utf8')).answers.alpha, was = of(); assert.doesNotMatch(JSON.stringify(was), /box-1|\/srv\/live|brn-t19/);
  g.down = true; g.now += 6 * MIN; await g.read(); assert.deepEqual(of(), was);
  g.down = false; g.open[0].title = 'x'.repeat(1_100_000); g.now += 6 * MIN; await g.read(); assert.equal(g.p().read.gh.ok, true); assert.equal(of().gh, undefined, 'too large to keep, and the old one is not left as the last'); assert.equal(of().remote.at, g.now);
});
