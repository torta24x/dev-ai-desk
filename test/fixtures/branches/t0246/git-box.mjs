// Shared by BRN-T95, BRN-T96 and BRN-T97 (T-0246): real git in a temp folder, own HOME, no network, a gh that always fails; made-up names only.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { openBranches } from '../../../../src/branches.mjs';
import { makeRun } from '../../../../src/branch-read.mjs';

export const H = 3600_000, MIN = 60_000;
export function gitBox(t, tag) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), tag))); t.after(() => rmSync(top, { recursive: true, force: true }));
  for (const d of ['home', 'data', 'bin', 'replay/green', 'wt']) mkdirSync(join(top, d), { recursive: true });
  writeFileSync(join(top, 'bin', 'gh'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const env = { PATH: `${join(top, 'bin')}:${process.env.PATH}`, HOME: join(top, 'home'), LANG: 'C', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (dir, args, ago = H) => { const d = `${Math.floor((Date.now() - ago) / 1000)} +0000`; return execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: join(top, dir), env: { ...env, GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); };
  // file = null: an empty commit. Returns the full sha.
  const commit = (dir, subject, file = null, ago = H) => {
    if (file) { const path = join(top, dir, file); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, `${subject}\n`); git(dir, ['add', '--', file]); }
    git(dir, ['commit', '-q', '--allow-empty', '-m', subject], ago); return git(dir, ['rev-parse', 'HEAD']);
  };
  const init = (dir) => { mkdirSync(join(top, dir), { recursive: true }); git(dir, ['init', '-q']); git(dir, ['symbolic-ref', 'HEAD', 'refs/heads/main']); commit(dir, 'start', null, 90 * H); };
  const cut = (dir, name, from = 'main') => git(dir, ['checkout', '-q', '-b', name, from]);
  const leave = (dir) => git(dir, ['checkout', '-q', '--detach', 'main']);
  const remote = (dir) => { const bare = join(top, `${dir}.git`); execFileSync('git', ['init', '-q', '--bare', bare], { env, stdio: 'ignore' }); git(dir, ['remote', 'add', 'gh', bare]); };
  // The local proof of a commit passed: the green stamp of the replay.
  const proved = (sha, ago) => { const f = join(top, 'replay/green', `${sha}.json`), at = new Date(Date.now() - ago); writeFileSync(f, '{}'); utimesSync(f, at, at); };
  return { top, env, git, commit, init, cut, leave, remote, proved, log: (dir, name) => join(top, dir, '.git/logs/refs/heads', name) };
}
// A reader of that box. calls = the first words of each git call; skip(ms) moves its clock on, so that the next watch reads again.
export function reader(x, repos, { tickets = [], ...branches } = {}) {
  let ahead = 0; const real = makeRun(), calls = [];
  const b = openBranches({ config: { branches: { enabled: true, replayHome: join(x.top, 'replay'), repos, ...branches } }, example: {}, dataDir: join(x.top, 'data'), home: join(x.top, 'home'), env: x.env,
    tickets: () => tickets, now: () => Date.now() + ahead, run: (file, args, o) => { calls.push([file, ...args].join(' ')); return real(file, args, o); } });
  const read = async () => { await b.watch(); for (let i = 0; i < 6000 && b.view().reading; i++) await new Promise((r) => setTimeout(r, 5)); const v = b.view(); assert.equal(v.reading, false, 'the read ended'); for (const p of v.repos) assert.equal(p.read.git.ok, true, `git of ${p.name}: ${p.read.git.why}`); };
  const repo = (p = 'alpha', all = true) => b.view({ repo: p, all }).repos.find((r) => r.name === p);
  const row = (name, p = 'alpha') => { const r = repo(p).rows.find((q) => q.branch === name); assert.ok(r, `a row for ${name}`); return r; };
  return { b, read, repo, row, calls, skip: (ms) => { ahead += ms; } };
}
export const ticket = (key, more = {}) => ({ key, name: 'plain words', category: 'feature', repo: '', branch: null, status: 'todo', ...more });
