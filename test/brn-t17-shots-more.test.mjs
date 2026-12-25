// BRN-T17 [sev:high] Dev Desk T-0208 round 3, second release: a branch owes only its own screenshots, and a new one is found soon.
// Owner words (2026-12-22 11:00, verbatim): "the ss count can be based on no of feature"
// BRN-T17 s1 a plain page of 1920 px that packs to under 20 KB counts; under 4 KB does not.
// BRN-T17 s2 the tickets of a merged branch, and of the branch this one is cut from, are not owed here; nor is their start.
// BRN-T17 s3 a number past the kept list searches again, at most once every 5 seconds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openBranches } from '../src/branches.mjs';
import { countShots, pickShot } from '../src/branch-shots.mjs';

const H = 3600_000, NOW = Date.now();
function page(bytes, mark = 0) {
  const b = Buffer.alloc(bytes, 32); Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).copy(b);
  b.write('IHDR', 12); b.writeUInt32BE(1920, 16); b.writeUInt32BE(1080, 20); b[100] = mark; return b;
}
function folder(t) { const top = realpathSync(mkdtempSync(join(tmpdir(), 'brn-t17-'))); t.after(() => rmSync(top, { recursive: true, force: true })); return top; }

test('BRN-T17 s1 5 KB counts, 3 KB does not', async (t) => {
  const top = folder(t), dir = join(top, 'wt'); mkdirSync(join(dir, '.cache'), { recursive: true });
  writeFileSync(join(dir, '.cache', 'plain.png'), page(5 * 1024)); writeFileSync(join(dir, '.cache', 'tiny.png'), page(3 * 1024));
  assert.equal((await countShots({ dir, roots: [top] })).have, 1);
});

test('BRN-T17 s2 merged and stacked branches owe only their own tickets, from their own start', async (t) => {
  const top = folder(t), repo = join(top, 'repo'); mkdirSync(repo); mkdirSync(join(top, 'home'));
  const git = (ago, ...a) => { const d = `${Math.floor((NOW - ago) / 1000)} +0000`; execFileSync('git', ['-c', 'user.name=A', '-c', 'user.email=a@example.com', ...a], { cwd: repo, stdio: 'ignore', env: { PATH: process.env.PATH, HOME: join(top, 'home'), GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d } }); };
  const commit = (ago, s) => git(ago, 'commit', '-q', '--allow-empty', '-m', s);
  git(0, 'init', '-q'); git(0, 'symbolic-ref', 'HEAD', 'refs/heads/main'); commit(90 * H, 'start');
  git(50 * H, 'checkout', '-q', '-b', 'work/low'); commit(50 * H, 'T-0901 low'); commit(49 * H, 'T-0902 low');
  git(20 * H, 'checkout', '-q', '-b', 'work/high'); commit(20 * H, 'T-0903 high'); commit(19 * H, 'T-0904 high');
  git(20 * H, 'branch', 'work/twin'); // the same tip: neither is under the other
  git(10 * H, 'checkout', '-q', '-b', 'work/mix', 'main'); commit(10 * H, 'T-0905 mix'); git(9 * H, 'merge', '-q', '--no-ff', '-m', 'take high', 'work/high'); commit(8 * H, 'more of the mix');
  git(0, 'checkout', '-q', '--detach', 'main'); for (const n of ['high', 'mix']) git(0, 'worktree', 'add', '-q', join(top, n), `work/${n}`);
  const tickets = [1, 2, 3, 4, 5].map((n) => ({ key: `T-090${n}`, name: 'plain', category: 'feature', branch: null }));
  const b = openBranches({ config: { branches: { enabled: true, repos: [{ name: 'alpha', dir: repo, main: 'main' }] } }, example: {}, home: join(top, 'home'), tickets: () => tickets });
  await b.watch(); for (let i = 0; i < 2000 && b.view().reading; i++) await new Promise((r) => setTimeout(r, 2));
  const row = (n) => b.view({ repo: 'alpha', all: true }).repos[0].rows.find((r) => r.branch === `work/${n}`);
  assert.deepEqual(['low', 'high', 'twin', 'mix'].map((n) => [n, row(n).features, row(n).shots.need]), [['low', ['T-0902', 'T-0901'], 2], ['high', ['T-0904', 'T-0903'], 2], ['twin', ['T-0904', 'T-0903'], 2], ['mix', ['T-0905'], 1]]);
  assert.equal(row('mix').ahead, 7, 'the commit count still says all that the base does not have');
  for (const [n, h] of [['high', 20], ['mix', 10]]) assert.equal(Math.round((NOW - b.shotSource(row(n).id).since) / H), h, `${n} began ${h} h ago`);
});

test('BRN-T17 s3 past the kept list: a new search, not more than one in 5 seconds', async (t) => {
  const top = folder(t), dir = join(top, 'wt'), at = (f, m) => writeFileSync(join(dir, '.cache', f), page(5 * 1024, m)); mkdirSync(join(dir, '.cache'), { recursive: true });
  let now = NOW; const cache = new Map(), ask = (n) => pickShot({ dir, roots: [top], cache, key: 'k', n, now: () => now });
  assert.equal(await ask(0), null); at('one.png', 1); now += 4000; assert.equal(await ask(0), null, '4 s: the kept list answers'); now += 1000; assert.equal((await ask(0)).total, 1, '5 s: found');
  at('two.png', 2); now += 4000; assert.equal((await ask(0)).total, 1); assert.equal(await ask(1), null); now += 1000; assert.equal((await ask(0)).total, 1, 'a number in the list uses the kept one'); assert.equal((await ask(1)).total, 2);
});

test('BRN-T17 s4 a helper branch (a backup, a CI try) at an older commit does not end the line; the config names the prefixes', async (t) => {
  const top = folder(t), repo = join(top, 'repo'); mkdirSync(repo); mkdirSync(join(top, 'home'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=A', '-c', 'user.email=a@example.com', ...a], { cwd: repo, stdio: 'ignore', env: { PATH: process.env.PATH, HOME: join(top, 'home') } });
  const commit = (s) => git('commit', '-q', '--allow-empty', '-m', s);
  git('init', '-q'); git('symbolic-ref', 'HEAD', 'refs/heads/main'); commit('start'); git('checkout', '-q', '-b', 'work/a');
  for (const [i, at] of ['keep/a', 'backup/a', 'ci-try/a', 'tmp/a', null].entries()) { commit(`T-090${i + 1} step`); if (at) git('branch', at); }
  const tickets = [1, 2, 3, 4, 5].map((n) => ({ key: `T-090${n}`, name: 'plain', category: 'feature', branch: null }));
  const need = async (more) => {
    const b = openBranches({ config: { branches: { enabled: true, repos: [{ name: 'alpha', dir: repo, main: 'main' }], ...more } }, example: {}, home: join(top, 'home'), tickets: () => tickets });
    await b.watch(); for (let i = 0; i < 2000 && b.view().reading; i++) await new Promise((r) => setTimeout(r, 2));
    return b.view().repos[0].rows.find((r) => r.branch === 'work/a').shots.need;
  };
  assert.equal(await need({}), 4, 'the default: only keep/a ends the line');
  assert.equal(await need({ helperPrefixes: ['keep/', 'backup/', 'ci-try/', 'tmp/'] }), 5, 'a prefix of the config');
  assert.equal(await need({ helperPrefixes: [] }), 1, 'none: every branch ends the line');
  assert.equal(await need({ helperPrefixes: ['', 7, 'tmp/'], hidePrefixes: [] }), 2, 'an empty or wrong entry is dropped, it does not match all'); // Changed 26 Dec (T-0246): hidden prefixes (ci-try/) end no line either; off here, this line is about helperPrefixes
});
