// OSS-T07, OSS-T08 [sev:high] Dev Desk T-0123: the clean-copy export (scripts/export-oss.mjs) and repo hygiene.
// Owner words (2026-12-13): "I would want this also to be open sourceable. So keep things structured, organized, documented, well crafted, and more importantly, an independent repo"
// OSS-T07 export makes a one-commit copy, refuses unsafe runs, never touches the source.
// OSS-T08 hygiene: no absolute home paths in code, no git push in scripts, package.json fields.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync, readFileSync, existsSync, lstatSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const EXPORT = join(ROOT, 'scripts', 'export-oss.mjs');
const tmp = () => mkdtempSync(join(tmpdir(), 'oss-exp-'));
const git = (dir, ...a) => spawnSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8' });
const put = (dir, rel, text) => {
  const p = join(dir, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text);
};
const run = (args) => spawnSync(process.execPath, ['--no-warnings', EXPORT, ...args], { encoding: 'utf8' });

function makeSource() {
  const s = tmp();
  git(s, 'init', '-q');
  put(s, 'package.json', JSON.stringify({ name: 'x', scripts: { test: 'node -e 0' } }));
  put(s, 'a.txt', 'one\n');
  put(s, 'manager/CLAUDE.md', 'private rules\n');
  put(s, 'scripts/oss-exclude.txt', 'manager/CLAUDE.md\n');
  put(s, '.gitignore', 'ignored.txt\n');
  put(s, 'ignored.txt', 'nope\n');
  symlinkSync('a.txt', join(s, 'link'));
  git(s, 'add', 'package.json', 'a.txt', 'manager/CLAUDE.md', 'scripts/oss-exclude.txt', '.gitignore', 'link');
  git(s, 'commit', '-q', '-m', 'init');
  return s;
}
const state = (s) => [git(s, 'rev-parse', 'HEAD').stdout, git(s, 'status', '--porcelain', '--ignored').stdout, git(s, 'branch').stdout, git(s, 'remote', '-v').stdout].join('|');
const count = (o) => Number(git(o, 'rev-list', '--count', 'HEAD').stdout.trim());

test('OSS-T07 first export: one commit, excluded and ignored absent, symlink kept, source untouched', () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  const before = state(s);
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(count(out), 1);
  assert.match(git(out, 'log', '-1', '--format=%s').stdout, /Dev Desk 0\.1\.0: first public cut/);
  assert.ok(existsSync(join(out, 'a.txt')));
  assert.ok(!existsSync(join(out, 'manager/CLAUDE.md')));
  assert.ok(!existsSync(join(out, 'ignored.txt')));
  assert.ok(lstatSync(join(out, 'link')).isSymbolicLink());
  assert.equal(state(s), before);
});

test('OSS-T07 second run no change, changed source one new commit', () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  run(['--ref', 'HEAD', '--source', s, '--out', out]);
  const r2 = run(['--ref', 'HEAD', '--source', s, '--out', out]);
  assert.equal(r2.status, 0);
  assert.match(r2.stdout, /no change/);
  assert.equal(count(out), 1);
  put(s, 'a.txt', 'two\n');
  git(s, 'add', 'a.txt');
  git(s, 'commit', '-q', '-m', 'edit');
  const r3 = run(['--ref', 'HEAD', '--source', s, '--out', out]);
  assert.equal(r3.status, 0, r3.stdout + r3.stderr);
  assert.equal(count(out), 2);
  assert.match(git(out, 'log', '-1', '--format=%s').stdout, /^Sync from source [0-9a-f]{7,}/);
  assert.equal(readFileSync(join(out, 'a.txt'), 'utf8'), 'two\n');
});

test('OSS-T07 deny hit gives exit 1 and leaves out untouched', () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  const deny = join(tmp(), 'deny.txt');
  writeFileSync(deny, 'one\n');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out, '--deny', deny]);
  assert.equal(r.status, 1);
  assert.ok(!existsSync(out));
});

test('OSS-T07 failing tests give exit 1 unless --no-test', () => {
  const s = makeSource();
  put(s, 'package.json', JSON.stringify({ name: 'x', scripts: { test: 'node -e "process.exit(3)"' } }));
  git(s, 'add', 'package.json');
  git(s, 'commit', '-q', '-m', 'red');
  const out = join(tmp(), 'oss');
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out]).status, 1);
  assert.ok(!existsSync(out));
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out, '--no-test']).status, 0);
});

test('OSS-T07 --dry-run writes nothing', () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out, '--dry-run']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(!existsSync(out));
});

test('OSS-T07 refusals: no out, out inside source, bad ref, --fresh with remote', () => {
  const s = makeSource();
  assert.equal(run(['--ref', 'HEAD', '--source', s]).status, 2);
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', join(s, 'inside')]).status, 2);
  assert.equal(run(['--ref', 'nope', '--source', s, '--out', join(tmp(), 'o')]).status, 2);
  const out = join(tmp(), 'oss');
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out]).status, 0);
  git(out, 'remote', 'add', 'origin', 'https://example.com/x.git');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out, '--fresh']);
  assert.equal(r.status, 2);
  assert.ok(existsSync(join(out, 'a.txt')));
});

test('OSS-T07 --fresh on a remote-less out restarts history', () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  run(['--ref', 'HEAD', '--source', s, '--out', out]);
  put(s, 'a.txt', 'two\n');
  git(s, 'add', 'a.txt');
  git(s, 'commit', '-q', '-m', 'edit');
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out, '--fresh']).status, 0);
  assert.equal(count(out), 1);
});

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    const st = lstatSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (st.isFile() && /\.(mjs|js|cjs|sh)$/.test(n)) out.push(p);
  }
  return out;
}
const abs = new RegExp('[\'"`]/(' + 'home|Users|root' + ')/');

test('OSS-T08a no absolute home paths or escaping imports in src, public, scripts', () => {
  for (const d of ['src', 'public', 'scripts']) {
    for (const f of walk(join(ROOT, d))) {
      const t = readFileSync(f, 'utf8');
      assert.ok(!abs.test(t), f + ' holds an absolute home path literal');
      assert.ok(!/(?:from|require\()\s*['"](?:\.\.\/){3,}/.test(t) && !/(?:from|import\(|require\()\s*['"]\/(?!\/)/.test(t), f + ' imports outside the repo');
    }
  }
});

test('OSS-T08b e2e has no absolute home paths', { todo: 'phase B: e2e generic' }, () => {
  for (const f of walk(join(ROOT, 'e2e'))) assert.ok(!abs.test(readFileSync(f, 'utf8')), f);
});

test('OSS-T08c no git push call anywhere in scripts', () => {
  for (const f of walk(join(ROOT, 'scripts'))) {
    const t = readFileSync(f, 'utf8');
    assert.ok(!/['"]push['"]/.test(t) && !/git\s+push/.test(t), f);
  }
});

test('OSS-T08d package.json fields', () => {
  const p = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(p.license, 'MIT');
  assert.equal(p.engines.node, '>=22.13');
  for (const k of ['test', 'start', 'scan', 'export:oss']) assert.ok(p.scripts[k], k);
  assert.ok(!p.dependencies && !p.devDependencies);
});
