// OSS-T12 [sev:high] Dev Desk T-0413: a git pre-push hook refuses every push that carries a private word, address, picture or key.
// The repo becomes public one day: the hook reads what each pushed commit adds, its path, message and people, and never prints the value.
// §1 private word in a line; §2 in a file name, a message, an author name; §3 home path; §4 network address; §5 second word line
// §6 e-mail; §7 pictures and binary; §8 tokens and keys; §9 author e-mail; §10 word file missing, empty or broken; §11 clean push
// §12 every commit of a push; §13 one git log call; §14 only new commits; §15 made-up values pass; §16 near misses are refused
// §17 merge counted once; §18 tags and ref names; §19 odd files; §20 --install from a worktree; §21 code folder paths and artifact links
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync, spawn } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HOOKS = join(ROOT, '.githooks');
const CHECKER = join(ROOT, 'scripts', 'public-safe.mjs');
const WORD = 'zebra' + 'quux';
const WORD2 = 'acme' + ' frobnitz';
const NOREPLY = '1+person@users' + '.noreply.github.com';

function mk({ words = WORD + '\n' + WORD2 + '\n', hooks = HOOKS } = {}) {
  const base = mkdtempSync(join(tmpdir(), 'oss-t12-'));
  const home = join(base, 'home');
  mkdirSync(home);
  const repo = join(base, 'repo');
  const remote = join(base, 'remote.git');
  const wf = join(base, 'words.txt');
  if (words !== null) writeFileSync(wf, '# made-up words\n' + words);
  const env = { PATH: dirname(process.execPath) + ':' + process.env.PATH, HOME: home, GIT_CONFIG_NOSYSTEM: '1', LANG: 'C.UTF-8' };
  const sh = (cwd, args, input) => spawnSync('git', args, { cwd, env, encoding: 'latin1', input, maxBuffer: 1 << 28 });
  mkdirSync(repo);
  sh(repo, ['init', '-q']);
  sh(repo, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
  mkdirSync(remote);
  sh(remote, ['init', '-q', '--bare']);
  for (const [k, v] of [['user.name', 'Test Person'], ['user.email', NOREPLY], ['commit.gpgsign', 'false'], ['publicsafe.words', wf]]) sh(repo, ['config', k, v]);
  if (hooks) sh(repo, ['config', 'core.hooksPath', hooks]);
  sh(repo, ['remote', 'add', 'origin', remote]);
  const g = (...a) => sh(repo, a);
  const commit = (files, msg = 'change', cenv = {}) => {
    for (const [p, c] of Object.entries(files)) {
      mkdirSync(dirname(join(repo, p)), { recursive: true });
      writeFileSync(join(repo, p), c);
    }
    g('add', '--', ...Object.keys(files));
    const r = spawnSync('git', ['commit', '-q', '-m', msg], { cwd: repo, env: { ...env, ...cenv }, encoding: 'latin1' });
    assert.equal(r.status, 0, r.stderr);
    return g('rev-parse', 'HEAD').stdout.trim();
  };
  const push = (...refs) => {
    const r = g('push', 'origin', ...(refs.length ? refs : ['HEAD:refs/heads/main']));
    return { status: r.status, out: r.stdout + r.stderr };
  };
  const remoteHas = (sha) => sh(remote, ['cat-file', '-e', sha]).status === 0;
  return { base, home, repo, remote, wf, env, g, commit, push, remoteHas, sh };
}
const refused = (r, kind) => {
  assert.notEqual(r.status, 0, r.out);
  assert.match(r.out, /refused: \d+ hit\(s\) in \d+ commit\(s\)/);
  if (kind) assert.match(r.out, new RegExp(' ' + kind + '\\b'));
};

test('OSS-T12 §1 a private word in an added line is refused, its place shown, the word not', () => {
  const t = mk();
  t.commit({ 'a.txt': 'ok\n' });
  const sha = t.commit({ 'src/b.txt': 'one\ntwo ' + WORD + ' here\n' });
  const r = t.push();
  refused(r, 'private-word');
  assert.ok(r.out.includes(sha.slice(0, 7) + ' src/b.txt:2 private-word'), r.out);
  assert.ok(!r.out.includes(WORD), 'word printed');
  assert.ok(!t.remoteHas(sha));
});

test('OSS-T12 §2 the word in a file name, a message and an author name', () => {
  let t = mk();
  let sha = t.commit({ [WORD + '.txt']: 'ok\n' });
  let r = t.push();
  refused(r, 'private-word');
  assert.ok(r.out.includes(sha.slice(0, 7) + ' (file name) private-word'), r.out);
  assert.ok(!r.out.includes(WORD));
  t = mk();
  sha = t.commit({ 'a.txt': 'ok\n' }, 'line one\nsecond ' + WORD + '\n');
  r = t.push();
  refused(r, 'private-word');
  assert.ok(r.out.includes(sha.slice(0, 7) + ' (message):2 private-word'), r.out);
  assert.ok(!r.out.includes(WORD));
  t = mk();
  sha = t.commit({ 'a.txt': 'ok\n' }, 'm', { GIT_AUTHOR_NAME: 'N ' + WORD });
  r = t.push();
  refused(r, 'private-word');
  assert.ok(r.out.includes(sha.slice(0, 7) + ' (author) private-word'), r.out);
});

test('OSS-T12 §3 a home path is refused', () => {
  const t = mk();
  t.commit({ 'a.txt': 'dir = ' + '/ho' + 'me/' + 'alice/x\n' });
  refused(t.push(), 'home-path');
});

test('OSS-T12 §4 network addresses 10/8, 172.16/12, 192.168/16 are refused', () => {
  for (const ip of ['10.' + '3.4.5', '172.' + '20.1.9', '192.' + '168.7.7']) {
    const t = mk();
    t.commit({ 'a.txt': 'host ' + ip + '\n' });
    const r = t.push();
    refused(r, 'private-ip');
    assert.ok(!r.out.includes(ip));
  }
});

test('OSS-T12 §5 the second line of the word file works (a company name)', () => {
  const t = mk();
  t.commit({ 'a.txt': 'Made by ' + WORD2.toUpperCase() + ' Ltd\n' });
  refused(t.push(), 'private-word');
});

test('OSS-T12 §6 an e-mail on a host that is not allowed is refused, the address not printed', () => {
  const t = mk();
  t.commit({ 'a.txt': 'mail ' + 'carol@' + 'corp.io\n' });
  const r = t.push();
  refused(r, 'email');
  assert.ok(!r.out.includes('carol') && !r.out.includes('corp.io'));
});

const PNG = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n\x1a\n'), Buffer.from('rest of it\n')]);
test('OSS-T12 §7 pictures: by name, by bytes; the one known icon passes only with its bytes', () => {
  let t = mk();
  t.commit({ 'shot.png': 'plain text\n' });
  refused(t.push(), 'picture');
  t = mk();
  t.commit({ 'notes.txt': PNG });
  refused(t.push(), 'picture');
  const icon = join(ROOT, 'public', 'apple-touch-icon.png');
  t = mk();
  const ok = t.commit({ 'public/apple-touch-icon.png': readFileSync(icon) });
  const r = t.push();
  assert.equal(r.status, 0, r.out);
  assert.ok(t.remoteHas(ok));
  t = mk();
  t.commit({ 'public/apple-touch-icon.png': Buffer.concat([readFileSync(icon), Buffer.from('x')]) });
  refused(t.push(), 'picture');
  t = mk();
  t.commit({ 'a.svg': '<img src="data:image/png;base64,' + 'A'.repeat(300) + '">\n' });
  refused(t.push(), 'picture');
});

test('OSS-T12 §8 tokens built from parts and a private key head are refused', () => {
  for (const v of ['sk-' + 'abcdefghij0123456789ABCD', 'gho_' + 'abcdefghij0123456789ABCD', 'github_pat_' + 'abcdefghij0123456789ABCD']) {
    const t = mk();
    t.commit({ 'a.txt': 'k = ' + v + '\n' });
    const r = t.push();
    refused(r, 'token');
    assert.ok(!r.out.includes(v));
  }
  const t = mk();
  t.commit({ 'a.txt': '-----BEGIN ' + 'RSA PRIVATE KEY-----\n' });
  refused(t.push(), 'pem-key');
});

test('OSS-T12 §9 author and committer e-mail must be noreply; publicsafe.author pins one', () => {
  let t = mk();
  t.commit({ 'a.txt': 'ok\n' }, 'm', { GIT_AUTHOR_EMAIL: 'who' + '@' + 'example.com' });
  let r = t.push();
  refused(r, 'author');
  assert.ok(r.out.includes('(author) author'), r.out);
  t = mk();
  t.commit({ 'a.txt': 'ok\n' }, 'm', { GIT_COMMITTER_EMAIL: 'who' + '@' + 'example.com' });
  r = t.push();
  assert.ok(r.out.includes('(committer) author'), r.out);
  t = mk();
  t.g('config', 'publicsafe.author', '2+other@users' + '.noreply.github.com');
  t.commit({ 'a.txt': 'ok\n' });
  refused(t.push(), 'author');
});

function refused2(r, kind) {
  assert.notEqual(r.status, 0, r.out);
  assert.match(r.out, new RegExp(kind));
}
test('OSS-T12 §10 no word file, an empty one, a broken expression: refused with exit 1', () => {
  const t = mk({ words: null });
  t.commit({ 'a.txt': 'ok\n' });
  refused2(t.push(), 'no-word-file');
  const e = mk({ words: '# nothing\n' });
  e.commit({ 'a.txt': 'ok\n' });
  refused2(e.push(), 'no-word-file');
  const b = mk({ words: 'fine\n(broken\n' });
  b.commit({ 'a.txt': 'ok\n' });
  const rb = b.push();
  refused2(rb, 'no-word-file');
  assert.match(rb.out, /line 3/); // line 1 is the remark mk() writes
  assert.ok(!rb.out.includes('(broken'));
  const c = spawnSync(process.execPath, [CHECKER, '--commits', '1', '--git-dir', join(b.repo, '.git'), '--words', join(b.base, 'nope.txt')], { encoding: 'utf8' });
  assert.equal(c.status, 1);
});

test('OSS-T12 §11 a clean push goes through', () => {
  const t = mk();
  const sha = t.commit({ 'a.txt': 'hello\n', 'src/x.mjs': 'export const a = 1;\n' });
  const r = t.push();
  assert.equal(r.status, 0, r.out);
  assert.ok(t.remoteHas(sha));
});

test('OSS-T12 §12 every commit of a push is read, not only the last', () => {
  const t = mk();
  t.commit({ 'a.txt': 'one\n' });
  const bad = t.commit({ 'a.txt': 'one ' + WORD + '\n' });
  t.commit({ 'a.txt': 'one\n' });
  const r = t.push();
  refused(r, 'private-word');
  assert.ok(r.out.includes(bad.slice(0, 7)), r.out);
});

test('OSS-T12 §13 30 commits are read by one git log call', async () => {
  const t = mk();
  for (let i = 0; i < 30; i++) t.commit({ ['f' + i + '.txt']: 'line ' + i + '\n' });
  const { check } = await import('../scripts/public-safe.mjs');
  const calls = [];
  const run = (args) => {
    calls.push(args);
    return spawn('git', args, { env: t.env, stdio: ['pipe', 'pipe', 'ignore'] });
  };
  const res = await check({ gitDir: join(t.repo, '.git'), tips: ['HEAD'], not: [], words: t.wf, run });
  assert.equal(calls.filter((a) => a.includes('log')).length, 1);
  assert.equal(res.hits.length, 0);
  assert.equal(res.commits, 30);
});

test('OSS-T12 §14 only new commits are read; a delete passes; refs/remotes does not hide history', () => {
  const t = mk();
  const old = t.commit({ 'a.txt': 'one ' + WORD + '\n' });
  const first = t.g('-c', 'core.hooksPath=/dev/null', 'push', 'origin', 'HEAD:refs/heads/main');
  assert.equal(first.status, 0, first.stderr);
  t.g('checkout', '-q', '-b', 'topic');
  const nc = t.commit({ 'b.txt': 'clean\n' });
  const r = t.push('HEAD:refs/heads/topic');
  assert.equal(r.status, 0, r.out);
  assert.ok(t.remoteHas(nc) && old);
  const d = t.push(':refs/heads/topic');
  assert.equal(d.status, 0, d.out);
  t.g('checkout', '-q', '-b', 'third', 'main');
  const secret = t.commit({ 'c.txt': 'x ' + WORD + '\n' });
  t.g('update-ref', 'refs/remotes/origin/x', secret);
  t.commit({ 'd.txt': 'clean\n' });
  refused(t.push('HEAD:refs/heads/third'), 'private-word');
});

test('OSS-T12 §15 made-up values pass', () => {
  const t = mk();
  t.commit({
    'a.txt': ['host 192.168.1.50 and 10.1.1.1', 'dir /home/ciuser/x and /Users/zz-test/y and /home/user/z', 'mail a@example.com b@x.test c@sub.example.com', 'clone git@github.com:owner/repo.git', ''].join('\n'),
  });
  const r = t.push();
  assert.equal(r.status, 0, r.out);
});

test('OSS-T12 §16 near misses of the made-up values are refused', () => {
  const cases = [
    ['home-path', '/ho' + 'me/' + 'username/x'],
    ['email', 'a' + '@example.com.real.test2.com'],
    ['email', 'legit' + '@github.com'],
    ['private-ip', '10.1.1.' + '12'],
    ['private-ip', '110.1.1.1 and 10.1.1.' + '13'],
  ];
  for (const [kind, line] of cases) {
    const t = mk();
    t.commit({ 'a.txt': line + '\n' });
    refused(t.push(), kind);
  }
});

test('OSS-T12 §17 a merge that adds a word in its own resolution is counted once', () => {
  const t = mk();
  t.commit({ 'f.txt': 'base\n' });
  t.g('checkout', '-q', '-b', 'side');
  t.commit({ 'f.txt': 'side\n' });
  t.g('checkout', '-q', 'main');
  t.commit({ 'f.txt': 'main\n' });
  const m = t.g('merge', '--no-commit', '--no-ff', 'side');
  assert.notEqual(m.status, 0);
  writeFileSync(join(t.repo, 'f.txt'), 'merged ' + WORD + '\n');
  t.g('add', 'f.txt');
  const c = t.g('commit', '-q', '-m', 'merge');
  assert.equal(c.status, 0, c.stderr);
  const sha = t.g('rev-parse', 'HEAD').stdout.trim();
  const r = t.push();
  refused(r, 'private-word');
  assert.match(r.out, /refused: 1 hit\(s\) in 1 commit\(s\)/);
  assert.ok(r.out.includes(sha.slice(0, 7)));
});

test('OSS-T12 §18 a tag object is refused, a word in a branch name is refused, a light tag passes', () => {
  let t = mk();
  t.commit({ 'a.txt': 'ok\n' });
  t.g('tag', '-a', '-m', 'note', 'v1');
  refused(t.push('refs/tags/v1'), 'tag-object');
  t = mk();
  t.commit({ 'a.txt': 'ok\n' });
  const r = t.push('HEAD:refs/heads/x-' + WORD);
  refused(r, 'private-word');
  assert.ok(r.out.includes('(ref name)') && !r.out.includes(WORD), r.out);
  t = mk();
  t.commit({ 'a.txt': 'ok\n' });
  t.g('tag', 'v2');
  const l = t.push('refs/tags/v2');
  assert.equal(l.status, 0, l.out);
});

test('OSS-T12 §19 zip head, UTF-16 text, a 300,000 character line, a line starting with ++, a rename to a bad name', () => {
  let t = mk();
  t.commit({ 'a.dat': Buffer.from([0x50, 0x4b, 3, 4, 0, 0, 10, 0, 0x0a]) });
  refused(t.push(), 'binary');
  t = mk();
  t.commit({ 'a.txt': Buffer.from('﻿' + 'x ' + WORD + '\n', 'utf16le') });
  refused(t.push(), 'private-word');
  t = mk();
  t.commit({ 'a.txt': 'a'.repeat(300000) + WORD + '\n' });
  const t0 = Date.now();
  refused(t.push(), 'private-word');
  // 2027-01-01 (T-0425): 5 s was the normal time on a busy machine (4.3 s of processor). A line that is not read in parts takes over 120 s: 30 s still finds that.
  assert.ok(Date.now() - t0 < 30_000, 'slow: ' + (Date.now() - t0));
  t = mk();
  t.commit({ 'a.txt': '++ ' + WORD + '\n' });
  refused(t.push(), 'private-word');
  t = mk();
  t.commit({ 'plain.txt': 'fine\n' });
  assert.equal(t.push().status, 0);
  t.g('mv', 'plain.txt', WORD + '.txt');
  const e = t.g('commit', '-q', '-m', 'rename');
  assert.equal(e.status, 0, e.stderr);
  refused(t.push(), 'private-word');
});

test('OSS-T12 §20 --install points the clone at the full hooks path; a worktree without .githooks is still checked', () => {
  const t = mk({ hooks: null });
  cpSync(HOOKS, join(t.repo, '.githooks'), { recursive: true });
  cpSync(join(ROOT, 'scripts'), join(t.repo, 'scripts'), { recursive: true });
  const c0 = t.commit({ 'a.txt': 'ok\n' });
  const i = spawnSync(process.execPath, [CHECKER, '--install'], { cwd: t.repo, env: t.env, encoding: 'utf8' });
  assert.equal(i.status, 0, i.stderr);
  assert.equal(t.g('config', 'core.hooksPath').stdout.trim(), join(t.repo, '.githooks'));
  const wt = join(t.base, 'wt2');
  const w = t.g('worktree', 'add', '-q', '--detach', wt, c0);
  assert.equal(w.status, 0, w.stderr);
  assert.ok(!t.sh(wt, ['ls-files', '.githooks']).stdout.trim());
  writeFileSync(join(wt, 'b.txt'), 'x ' + WORD + '\n');
  t.sh(wt, ['add', 'b.txt']);
  assert.equal(t.sh(wt, ['commit', '-q', '-m', 'w']).status, 0);
  const r = t.sh(wt, ['push', 'origin', 'HEAD:refs/heads/main']);
  refused({ status: r.status, out: r.stdout + r.stderr }, 'private-word');
});

test('OSS-T12 §21 a path into a person code folder and a claude.ai link with a real id are refused', () => {
  const folder = (n) => '~' + '/co' + 'de/' + n;
  for (const line of [folder('mine-app') + '/x', '$HOME/co' + 'de/mine-app', "join(base, 'co" + "de/mine-app/y')", '/ho' + 'me/ciuser/co' + 'de/mine-app']) {
    const t = mk();
    t.commit({ 'a.txt': line + '\n' });
    refused(t.push(), 'code-path');
  }
  for (const line of ['https://claude.ai/arti' + 'fact/' + 'AbCdEf0123456789', 'https://claude.ai/co' + 'de/' + 'session_abc123def456']) {
    const t = mk();
    t.commit({ 'a.txt': line + '\n' });
    refused(t.push(), 'artifact-link');
  }
  const t = mk();
  t.commit({ 'a.txt': [folder('x') + '/y', folder('dev-ai-desk'), 'https://claude.ai/arti' + 'fact/<id>', ''].join('\n') });
  const r = t.push();
  assert.equal(r.status, 0, r.out);
  // 2027-01-01 (T-0425): another folder name passes only when the word file, outside the repo, says "folder: <name>"; that line is no word to refuse.
  const named = mk({ words: WORD + '\nfolder: zebra-lab\n' });
  named.commit({ 'a.txt': folder('zebra-lab') + '/x\nfolder: zebra-lab\n' });
  const ok = named.push();
  assert.equal(ok.status, 0, ok.out);
  named.commit({ 'b.txt': folder('zebra-other') + '/x\n' });
  refused(named.push(), 'code-path');
  const none = mk();
  none.commit({ 'a.txt': folder('zebra-lab') + '/x\n' });
  refused(none.push(), 'code-path');
  assert.doesNotMatch(readFileSync(CHECKER, 'utf8'), /'\|dev-ai-desk\|/, 'no folder name of one house stands in the checker');
});
