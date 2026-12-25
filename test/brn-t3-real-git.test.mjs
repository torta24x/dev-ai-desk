// BRN-T3 [sev:high] Dev Desk T-0208: the Branches reader on real git projects made at run time, with a fake gh and ssh on PATH.
// Owner words (2026-12-22, verbatim): "where the branches are and what state they are in, where are they stuck"
// BRN-T3 s1 merge commit, squash, moved after merge, unpushed, not pushed, no commits, trunk.
// BRN-T3 s2 a project with no dev branch and no remote.
// BRN-T3 s3 worktrees: present, gone, none; their folder never leaves the server.
// BRN-T3 s4 no gh on the machine.
// BRN-T3 s5 the project is unchanged after a read (in the s1 test: the same fixture).
// BRN-T3 s6 the live commit from a folder and over ssh.
// Changed 12-23 (T-0223, owner 09:25): "no need for main , as most will be merged to dev , barnches that are merged to dev adn deokoyed on aws should show all green and should disapper in next 24 hrs": a project with dev has no main cell; a project without it keeps its own (s2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// ---- real git in a temp folder; own HOME, no network; gh and ssh are small scripts first on PATH ----
const H = 3600_000; const MIN = 60_000;
const nap = (ms) => new Promise((r) => setTimeout(r, ms)); const iso = (ms) => new Date(ms).toISOString();
function gitBox(t, tag) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), tag))); t.after(() => rmSync(top, { recursive: true, force: true }));
  for (const d of ['home', 'data', 'bin', 'gh', 'wt']) mkdirSync(join(top, d));
  const env = { PATH: `${join(top, 'bin')}:${process.env.PATH}`, HOME: join(top, 'home'), LANG: 'C', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (dir, args, at = Date.now() - H) => { const d = `${Math.floor(at / 1000)} +0000`; return execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: join(top, dir), env: { ...env, GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); };
  const script = (name, text) => writeFileSync(join(top, 'bin', name), `#!/bin/sh\n${text}\n`, { mode: 0o755 });
  // The fake gh answers per project name from gh/<name>.json and writes its argument count to gh.log.
  script('gh', `echo call >> '${top}/gh.log'\nfor a in "$@"; do case "$a" in name=*) n="\${a#name=}";; esac; done\nif [ -f "${top}/gh/$n.json" ]; then cat "${top}/gh/$n.json"; else echo "no such project" >&2; exit 1; fi`);
  const ghSays = (name, { open = [], done = [] } = {}) => writeFileSync(join(top, 'gh', `${name}.json`), JSON.stringify({ data: { rateLimit: { cost: 2, remaining: 4000, resetAt: iso(Date.now() + H) }, repository: { open: { totalCount: open.length, pageInfo: { hasNextPage: false }, nodes: open }, done: { totalCount: done.length, pageInfo: { hasNextPage: false }, nodes: done } } } }));
  const commit = (dir, subject, at) => { git(dir, ['commit', '-q', '--allow-empty', '-m', subject], at); return git(dir, ['rev-parse', 'HEAD']); };
  const branch = (dir, name, from, subjects, at) => { git(dir, ['checkout', '-q', '-b', name, from]); return subjects.map((s) => commit(dir, s, at)); };
  const init = (dir, trunk) => { mkdirSync(join(top, dir)); git(dir, ['init', '-q']); git(dir, ['symbolic-ref', 'HEAD', `refs/heads/${trunk}`]); commit(dir, 'start', Date.now() - 90 * H); };
  return { top, env, git, script, ghSays, commit, branch, init };
}
const pull = (n, branch, head, more = {}) => ({ number: n, title: `PR ${n}`, url: `https://github.com/acme/alpha/pull/${n}`, state: 'OPEN', isDraft: false, createdAt: iso(Date.now() - H), updatedAt: iso(Date.now() - H), closedAt: null, mergedAt: null, headRefName: branch, headRefOid: head, baseRefName: 'dev', reviewDecision: null, isCrossRepository: false, mergeCommit: null, commits: { nodes: [{ commit: { oid: head, checkSuites: { totalCount: 0, nodes: [] } } }] }, ...more });

let B = null; let missing = ''; try { B = await import('../src/branches.mjs'); } catch (e) { missing = e.message; }
function reader(x, repos, more = {}) {
  assert.ok(B, `the reader loads: ${missing}`);
  const b = B.openBranches({ config: { users: ['owner1'], owners: ['owner1'], agents: [], branches: { enabled: true, replayHome: join(x.top, 'replay'), repos } }, example: {}, dataDir: join(x.top, 'data'), home: join(x.top, 'home'), tickets: () => [], env: x.env, now: Date.now, ...more });
  const read = async () => { await b.watch(); for (let i = 0; i < 6000 && b.view().reading; i++) await nap(10); assert.equal(b.view().reading, false, 'the read ended'); };
  const row = (n, p = 'alpha') => { const r = b.view({ repo: p, all: true }).repos.find((q) => q.name === p).rows.find((q) => q.branch === n); assert.ok(r, `a row for ${n}`); return r; }; return { b, read, row };
}
const ALPHA = (x, more = {}) => ({ name: 'alpha', dir: join(x.top, 'alpha'), remote: 'gh', github: 'acme/alpha', dev: 'gh/dev', main: 'gh/main', ci: ['ci'], ...more });
// alpha: a bare remote and a clone with dev and main, one branch per case.
function alpha(x) {
  x.init('alpha', 'main'); execFileSync('git', ['init', '-q', '--bare', join(x.top, 'alpha.git')], { env: x.env }); x.git('alpha', ['remote', 'add', 'gh', join(x.top, 'alpha.git')]);
  x.git('alpha', ['checkout', '-q', '-b', 'dev']); const base = x.commit('alpha', 'dev one', Date.now() - 80 * H); const tip = {};
  for (const n of ['work/mc', 'work/squash', 'work/moved', 'work/unpushed', 'work/local']) tip[n] = x.branch('alpha', n, base, [`one ${n}`, `two ${n}`, `three ${n}`], Date.now() - 20 * MIN);
  x.git('alpha', ['checkout', '-q', 'dev']); x.git('alpha', ['merge', '-q', '--no-ff', '-m', 'merge mc', 'work/mc'], Date.now() - 10 * MIN); const sq = x.commit('alpha', 'squash of squash', Date.now() - 9 * MIN); x.git('alpha', ['branch', 'work/none', sq]); x.git('alpha', ['branch', 'work/none-old', base]);
  x.git('alpha', ['push', '-q', 'gh', 'dev', 'main', 'work/mc', 'work/squash', 'work/moved', `${tip['work/unpushed'][1]}:refs/heads/work/unpushed`]); x.git('alpha', ['checkout', '-q', '--detach', 'main']);
  const merged = { state: 'MERGED', mergedAt: iso(Date.now() - 9 * MIN), closedAt: iso(Date.now() - 9 * MIN) };
  x.ghSays('alpha', { open: [pull(3, 'work/unpushed', tip['work/unpushed'][1])], done: [pull(1, 'work/squash', tip['work/squash'][2], { ...merged, mergeCommit: { oid: sq } }), pull(2, 'work/moved', tip['work/moved'][0], merged)] });
  return { tip, sq, base };
}
const words = (r) => ['local', 'pushed', 'pr', 'dev', 'main'].map((k) => r.cells[k].word);
const GITHUB = ['pr', 'ci', 'review'];

test('BRN-T3 s1 and s5 real git: each case reads as the rules say, and the project is left exactly as it was', async (t) => {
  const x = gitBox(t, 'brn-t3-'); const { tip, sq } = alpha(x); const shape = () => [x.git('alpha', ['for-each-ref']), x.git('alpha', ['status', '--porcelain']), x.git('alpha', ['worktree', 'list']), readdirSync(join(x.top, 'alpha', '.git')).sort().join(), statSync(join(x.top, 'alpha', '.git', 'index')).mtimeMs]; const before = shape();
  const { read, row, b } = reader(x, [ALPHA(x)]); await read();
  assert.deepEqual([row('work/mc').state, ...words(row('work/mc'))], ['merged', 'done', 'pushed', 'no PR', 'merged', '-']); assert.deepEqual([row('work/squash').state, ...words(row('work/squash'))], ['merged', 'done', 'pushed', '#1', 'merged', '-']);
  assert.equal(row('work/moved').cells.dev.word, 'merged +2'); assert.notEqual(row('work/moved').state, 'merged'); assert.deepEqual(words(row('work/unpushed')), ['3 commits', '1 unpushed', '#3', 'not in', '-']); assert.deepEqual([row('work/unpushed').tip, row('work/unpushed').ahead], [tip['work/unpushed'][2], 3]);
  assert.equal(row('work/local').cells.pushed.word, 'not pushed'); assert.equal(row('work/none').state, 'nocommits'); assert.equal(row('work/none-old').state, 'nocommits'); assert.equal(row('dev').cells.local.word, 'trunk'); assert.equal(row('main').stuck, null); assert.equal(row('work/local').by, 'Test Person'); assert.equal(row('work/local').subject, 'three work/local');
  assert.deepEqual(shape(), before, 's5 no fetch, no ref moved, no lock or file left'); const text = JSON.stringify(b.view({ repo: 'alpha', all: true })); assert.ok(!text.includes(x.top) && !text.includes('person@') && !text.includes('alpha.git')); assert.equal(readFileSync(join(x.top, 'gh.log'), 'utf8'), 'call\ncall\ncall\n', 'the pull requests, the runs and (T-0276) the workflows, once each'); assert.ok(sq);
});

test('BRN-T3 s2 a project with no dev branch, and one with no remote', async (t) => {
  const x = gitBox(t, 'brn-t3-'); x.init('beta', 'main'); x.branch('beta', 'work/b', 'main', ['one']); x.git('beta', ['checkout', '-q', '--detach', 'main']); const { read, row, b } = reader(x, [{ name: 'beta', dir: join(x.top, 'beta'), main: 'main' }]); await read();
  const r = row('work/b', 'beta'); for (const k of ['proof', 'pushed', 'pr', 'ci', 'review', 'dev', 'deployed']) assert.equal(r.cells[k].tone, 'na', k); assert.equal(r.cells.main.word, 'not in'); assert.equal(r.ahead, 1); assert.equal(b.view().repos[0].read.git.ok, true); assert.equal(existsSync(join(x.top, 'gh.log')), false, 'gh is not asked');
});

test('BRN-T3 s3 worktrees: the folder stays on the server, a removed folder is "gone" and has no shot', async (t) => {
  const x = gitBox(t, 'brn-t3-'); alpha(x); x.git('alpha', ['worktree', 'add', '-q', join(x.top, 'wt', 'here'), 'work/local']); x.git('alpha', ['worktree', 'add', '-q', join(x.top, 'wt', 'lost'), 'work/unpushed']); rmSync(join(x.top, 'wt', 'lost'), { recursive: true }); const { read, row, b } = reader(x, [ALPHA(x)]); await read();
  assert.deepEqual([row('work/local').worktree, row('work/unpushed').worktree, row('work/moved').worktree], ['present', 'gone', 'none']); const src = b.shotSource(row('work/local').id); assert.equal(src.dir, join(x.top, 'wt', 'here')); assert.ok(Number.isFinite(src.since) && Math.abs(src.since - (Date.now() - 60 * MIN)) < 3 * MIN, 'since = when the branch was made here, 40 minutes before its first commit (round 3: a shot of that time counts)'); assert.equal(b.shotSource('0'.repeat(16)) ?? null, null);
  const gone = b.shotSource(row('work/unpushed').id); assert.ok(!gone || !existsSync(gone.dir)); assert.ok(!JSON.stringify(b.view({ repo: 'alpha', all: true })).includes(x.top));
});

test('BRN-T3 s4 no gh on the machine: the reason shows, git columns are the same', async (t) => {
  const x = gitBox(t, 'brn-t3-'); alpha(x); rmSync(join(x.top, 'bin', 'gh')); symlinkSync(execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim(), join(x.top, 'bin', 'git')); x.env = { ...x.env, PATH: join(x.top, 'bin') }; const { read, row, b } = reader(x, [ALPHA(x)]); await read();
  assert.equal(b.view().repos[0].read.gh.why, 'no gh'); for (const k of GITHUB) assert.equal(row('work/mc').cells[k].tone, 'unknown', k); assert.equal(row('work/mc').state, 'merged'); assert.equal(row('work/unpushed').cells.pushed.word, '1 unpushed'); assert.equal(row('work/local').ahead, 3);
});

test('BRN-T3 s6 the live commit: from a folder, and over a fake ssh on PATH', async (t) => {
  const x = gitBox(t, 'brn-t3-'); const { tip } = alpha(x); x.git('alpha', ['worktree', 'add', '-q', '--detach', join(x.top, 'wt', 'live'), tip['work/local'][2]]); const one = reader(x, [ALPHA(x, { deploy: { kind: 'head', dir: join(x.top, 'wt', 'live'), from: 'main' } })]); await one.read(); assert.equal(one.row('work/local').cells.deployed.word, 'live'); assert.equal(one.row('work/mc').cells.deployed.word, 'not live');
  x.script('ssh', `for a in "$@"; do echo "$a" >> '${x.top}/ssh.log'; done\necho ${tip['work/unpushed'][2]}`); mkdirSync(join(x.top, 'data2')); const two = reader(x, [ALPHA(x, { deploy: { kind: 'ssh', host: 'box-1', path: '/opt/app/live-sha', everyMs: 300000, from: 'dev' } })], { dataDir: join(x.top, 'data2') });
  await two.read(); for (let i = 0; i < 500 && !two.b.view().repos[0].read.deploy.ok; i++) await nap(10); const d = two.b.view().repos[0].read.deploy; assert.deepEqual([d.ok, d.sha, d.source], [true, tip['work/unpushed'][2].slice(0, 8), 'dev server']); assert.deepEqual(readFileSync(join(x.top, 'ssh.log'), 'utf8').trim().split('\n').slice(-4), ['--', 'box-1', 'cat', '/opt/app/live-sha']);
});
