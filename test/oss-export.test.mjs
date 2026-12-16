// OSS-T07, OSS-T08 [sev:high] Dev Desk T-0123: the clean-copy export (scripts/export-oss.mjs) and repo hygiene.
// Owner words (2026-12-13): "I would want this also to be open sourceable. So keep things structured, organized, documented, well crafted, and more importantly, an independent repo"
// OSS-T07 export makes a one-commit copy, refuses unsafe runs, never touches the source.
// OSS-T08 hygiene: no absolute home paths in code, no git push in scripts, package.json fields.
// OSS-T07L1-L8 [sev:low] r14 lows: undo failed runs, refuse dirty out, exit codes, dev-ai-desk identity.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync, readFileSync, existsSync, lstatSync, readdirSync, chmodSync, realpathSync } from 'node:fs';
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
// Isolated from the caller's env: DESK_OSS_DIR and DESK_OSS_DENY never leak in. Calls pass --no-deny unless they bring a deny file.
const run = (args, env = {}, raw = false) => {
  const a = raw || args.includes('--deny') || args.includes('--no-deny') ? args : [...args, '--no-deny'];
  return spawnSync(process.execPath, ['--no-warnings', EXPORT, ...a], { encoding: 'utf8', env: { ...process.env, DESK_OSS_DIR: '', DESK_OSS_DENY: '', ...env } });
};

function makeSource(dir = tmp()) {
  const s = dir;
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

// Every case below uses scratch temp dirs only. --out never points at a real folder.
const scratchTree = () => {
  const parent = realpathSync(tmp());
  const src = join(parent, 'src');
  mkdirSync(src);
  const s = makeSource(src);
  return { parent, s, sibling: join(parent, 'sibling') };
};

test('OSS-T07f1 out = parent of source is refused, nothing deleted', () => {
  const { parent, s, sibling } = scratchTree();
  put(sibling, 'keep.txt', 'mine\n');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', parent]);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.ok(existsSync(join(s, 'a.txt')) && existsSync(join(s, '.git')));
  assert.ok(existsSync(join(sibling, 'keep.txt')));
});

test('OSS-T07f1 out = parent that is itself an export repo is still refused (source inside out)', () => {
  const { parent, s } = scratchTree();
  git(parent, 'init', '-q');
  put(parent, 'x.txt', 'x\n');
  git(parent, 'add', 'x.txt');
  git(parent, 'commit', '-q', '-m', 'Dev Desk 0.1.0: first public cut');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', parent]);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /source is inside out/);
  assert.ok(existsSync(join(s, 'a.txt')));
});

test('OSS-T07f3 the copy test step does not see DESK_OSS_DENY or DESK_OSS_DIR', () => {
  const s = makeSource();
  put(s, 'package.json', JSON.stringify({ name: 'x', scripts: { test: 'node -e "process.exit(process.env.DESK_OSS_DENY || process.env.DESK_OSS_DIR ? 3 : 0)"' } }));
  git(s, 'add', 'package.json');
  git(s, 'commit', '-q', '-m', 'probe');
  const deny = join(tmp(), 'deny.txt');
  writeFileSync(deny, 'zzznomatch\n');
  const out = join(tmp(), 'oss');
  const r = run(['--ref', 'HEAD', '--source', s], { DESK_OSS_DENY: deny, DESK_OSS_DIR: out }, true);
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('OSS-T07f1 out = non-empty non-repo dir is refused, nothing deleted', () => {
  const s = makeSource();
  const out = tmp();
  put(out, 'precious.txt', 'x\n');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out]);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /not an export repo/);
  assert.ok(existsSync(join(out, 'precious.txt')));
});

test('OSS-T07f1 out = foreign git repo is refused, files and history kept', () => {
  const s = makeSource();
  const out = tmp();
  git(out, 'init', '-q');
  put(out, 'theirs.txt', 'x\n');
  git(out, 'add', 'theirs.txt');
  git(out, 'commit', '-q', '-m', 'their work');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out]);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.ok(existsSync(join(out, 'theirs.txt')));
  assert.equal(count(out), 1);
});

test('OSS-T07f1 symlinked out that resolves into the source is refused', () => {
  const s = makeSource();
  const link = join(tmp(), 'link');
  symlinkSync(s, link);
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', join(link, 'sub')]).status, 2);
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', link]).status, 2);
  assert.ok(existsSync(join(s, 'a.txt')));
});

test('OSS-T07f1 out = home dir is refused', () => {
  const s = makeSource();
  const home = realpathSync(tmp());
  const r = run(['--ref', 'HEAD', '--source', s, '--out', home], { HOME: home });
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.deepEqual(readdirSync(home), []);
});

test('OSS-T07f1 only tracked files are replaced: an untracked file in out survives', () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out]).status, 0);
  put(out, 'notes-untracked.txt', 'keep me\n');
  put(s, 'a.txt', 'two\n');
  git(s, 'add', 'a.txt');
  git(s, 'commit', '-q', '-m', 'edit');
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out]).status, 0);
  assert.equal(readFileSync(join(out, 'notes-untracked.txt'), 'utf8'), 'keep me\n');
  assert.equal(readFileSync(join(out, 'a.txt'), 'utf8'), 'two\n');
});

test('OSS-T07f1 --fresh refused on a foreign repo', () => {
  const s = makeSource();
  const out = tmp();
  git(out, 'init', '-q');
  put(out, 'theirs.txt', 'x\n');
  git(out, 'add', 'theirs.txt');
  git(out, 'commit', '-q', '-m', 'their work');
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out, '--fresh']).status, 2);
  assert.ok(existsSync(join(out, 'theirs.txt')));
});

test('OSS-T07f2 caller DESK_OSS_DIR does not leak into the refusal case', () => {
  const s = makeSource();
  const real = join(tmp(), 'real-export');
  const saved = process.env.DESK_OSS_DIR;
  process.env.DESK_OSS_DIR = real;
  try {
    const r = run(['--ref', 'HEAD', '--source', s]);
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.ok(!existsSync(real));
  } finally {
    if (saved === undefined) delete process.env.DESK_OSS_DIR;
    else process.env.DESK_OSS_DIR = saved;
  }
});

test('OSS-T07f6 no --deny, no env, no --no-deny is refused; --no-deny warns and runs', () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out], {}, true);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /--no-deny/);
  assert.ok(!existsSync(out));
  const r2 = run(['--ref', 'HEAD', '--source', s, '--out', out, '--no-deny'], {}, true);
  assert.equal(r2.status, 0, r2.stdout + r2.stderr);
  assert.match(r2.stdout + r2.stderr, /warning.*no deny/i);
  const deny = join(tmp(), 'deny.txt');
  writeFileSync(deny, 'zzznomatch\n');
  const out2 = join(tmp(), 'oss2');
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out2], { DESK_OSS_DENY: deny }, true).status, 0);
});

test('OSS-T07f7 strict argv: unknown flag, missing value, flag as value all exit 2 and write nothing', () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out, '--dryrun']).status, 2);
  assert.ok(!existsSync(out));
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out, '--deny']).status, 2);
  assert.equal(run(['--ref', '--fresh', '--source', s, '--out', out]).status, 2);
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out, 'stray']).status, 2);
  assert.ok(!existsSync(out));
});

test('OSS-T07f9 a failure after out was touched rolls out back and leaves no temp folder', { skip: process.getuid && process.getuid() === 0 }, () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out]).status, 0);
  put(s, 'a.txt', 'two\n');
  git(s, 'add', 'a.txt');
  git(s, 'commit', '-q', '-m', 'edit');
  const tdir = tmp();
  const heads = join(out, '.git', 'refs', 'heads');
  chmodSync(heads, 0o555);
  try {
    const r = run(['--ref', 'HEAD', '--source', s, '--out', out], { TMPDIR: tdir });
    assert.notEqual(r.status, 0);
    assert.equal(readFileSync(join(out, 'a.txt'), 'utf8'), 'one\n');
    assert.equal(git(out, 'status', '--porcelain').stdout, '');
    assert.deepEqual(readdirSync(tdir).filter((n) => n.startsWith('oss-export-')), []);
  } finally {
    chmodSync(heads, 0o755);
  }
});

test('OSS-T07f9 a refusal after the work folder exists (bad --author) leaves no temp folder', () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  const tdir = tmp();
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out, '--author', 'nonsense'], { TMPDIR: tdir });
  assert.equal(r.status, 2);
  assert.deepEqual(readdirSync(tdir).filter((n) => n.startsWith('oss-export-')), []);
  assert.ok(!existsSync(out));
});

test('OSS-T07f10 export-oss.mjs can be imported and exposes exportOss without running', async () => {
  const m = await import('../scripts/export-oss.mjs');
  assert.equal(typeof m.exportOss, 'function');
  const r = await m.exportOss({ ref: 'HEAD', out: '', source: ROOT, noDeny: true });
  assert.equal(r.code, 2);
});

test('OSS-T07f12 global git hooks and gpg signing do not touch the export commit', () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  const cfgDir = tmp();
  const hooks = join(cfgDir, 'hooks');
  put(cfgDir, 'hooks/pre-commit', '#!/bin/sh\nexit 1\n');
  chmodSync(join(hooks, 'pre-commit'), 0o755);
  put(cfgDir, '.gitconfig', `[core]\n\thooksPath = ${hooks}\n[commit]\n\tgpgsign = true\n[gpg]\n\tprogram = /bin/false\n`);
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out], { HOME: cfgDir });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(count(out), 1);
});

test('OSS-T07f11 f15 package script is quiet and CI is least-privilege', () => {
  const p = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.match(p.scripts['export:oss'], /--no-warnings/);
  const y = readFileSync(join(ROOT, '.github', 'workflows', 'test.yml'), 'utf8');
  assert.match(y, /permissions:\s*\n\s+contents: read/);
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

// r14 lows. BAD_DATE makes only the export's own commit fail ("invalid date format"); test-side git() calls are unaffected.
const BAD_DATE = { GIT_AUTHOR_DATE: 'not a date' };
const edit = (s, rel, text, msg = 'edit') => {
  put(s, rel, text);
  git(s, 'add', rel);
  git(s, 'commit', '-q', '-m', msg);
};

test('OSS-T07L1 failed --fresh keeps the old commit', () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out]).status, 0);
  const before = git(out, 'rev-parse', 'HEAD').stdout.trim();
  edit(s, 'a.txt', 'two\n');
  edit(s, 'n.txt', 'new\n', 'add n');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out, '--fresh'], BAD_DATE);
  assert.equal(git(out, 'rev-parse', 'HEAD').stdout.trim(), before);
  assert.notEqual(r.status, 0);
  assert.equal(readFileSync(join(out, 'a.txt'), 'utf8'), 'one\n');
  assert.ok(!existsSync(join(out, 'n.txt')));
  assert.equal(git(out, 'status', '--porcelain').stdout, '');
  assert.equal(git(out, 'symbolic-ref', 'HEAD').stdout.trim(), 'refs/heads/main');
  const r2 = run(['--ref', 'HEAD', '--source', s, '--out', out, '--fresh']);
  assert.equal(r2.status, 0, r2.stdout + r2.stderr);
  assert.equal(count(out), 1);
  assert.equal(readFileSync(join(out, 'a.txt'), 'utf8'), 'two\n');
  assert.deepEqual(git(out, 'branch', '--format=%(refname:short)').stdout.trim().split('\n'), ['main']);
  assert.notEqual(git(out, 'cat-file', '-e', before).status, 0);
});

test('OSS-T07L2a out with an uncommitted edit is refused', () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  run(['--ref', 'HEAD', '--source', s, '--out', out]);
  put(out, 'a.txt', 'local\n');
  edit(s, 'a.txt', 'two\n');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out]);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /uncommitted/);
  assert.equal(readFileSync(join(out, 'a.txt'), 'utf8'), 'local\n');
  assert.equal(count(out), 1);
});

test('OSS-T07L2b out with a staged new file is refused', () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  run(['--ref', 'HEAD', '--source', s, '--out', out]);
  put(out, 'staged.txt', 'mine\n');
  git(out, 'add', 'staged.txt');
  edit(s, 'a.txt', 'two\n');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out]);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.equal(readFileSync(join(out, 'staged.txt'), 'utf8'), 'mine\n');
});

test('OSS-T07L2c an untracked file where the export writes is refused', () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  run(['--ref', 'HEAD', '--source', s, '--out', out]);
  put(out, 'b.txt', 'precious\n');
  edit(s, 'b.txt', 'incoming\n', 'add b');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out]);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /untracked/);
  assert.equal(readFileSync(join(out, 'b.txt'), 'utf8'), 'precious\n');
  assert.equal(readFileSync(join(out, 'a.txt'), 'utf8'), 'one\n');
  assert.equal(count(out), 1);
});

test('OSS-T07L3 failed run into an existing empty out leaves it empty', () => {
  const s = makeSource();
  const out = tmp();
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out], BAD_DATE);
  assert.deepEqual(readdirSync(out), []);
  assert.notEqual(r.status, 0);
  const r2 = run(['--ref', 'HEAD', '--source', s, '--out', out]);
  assert.equal(r2.status, 0, r2.stdout + r2.stderr);
  assert.equal(count(out), 1);
});

// Green before the fix too: the missing-out case was already undone.
test('OSS-T07L3b failed run into a missing out creates nothing', () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out], BAD_DATE);
  assert.notEqual(r.status, 0);
  assert.ok(!existsSync(out));
});

test('OSS-T07L4 a force-added file under an ignored folder exports', () => {
  const s = makeSource();
  put(s, '.gitignore', 'ignored.txt\nlogs/\n');
  put(s, 'logs/.keep', '');
  git(s, 'add', '-f', 'logs/.keep', '.gitignore');
  git(s, 'commit', '-q', '-m', 'logs');
  const out = join(tmp(), 'oss');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(git(out, 'ls-files').stdout.split('\n').includes('logs/.keep'));
});

test('OSS-T07L5a a missing --source exits 2 and creates no out', () => {
  const out = join(tmp(), 'oss');
  const r = run(['--ref', 'HEAD', '--source', join(tmp(), 'nope'), '--out', out]);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /source not found/);
  assert.ok(!existsSync(out));
});

test('OSS-T07L5b a missing --deny file exits 2 and creates no out', () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out, '--deny', join(tmp(), 'missing.txt')]);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /deny file not found/);
  assert.ok(!existsSync(out));
});

test('OSS-T07L8 export commit identity is dev-ai-desk unless --author is given', () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out]).status, 0);
  assert.equal(git(out, 'log', '-1', '--format=%an <%ae>').stdout.trim(), 'dev-ai-desk <dev-ai-desk@users.noreply.github.com>');
  const out2 = join(tmp(), 'oss2');
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out2, '--author', 'Zed <zed@example.com>']).status, 0);
  assert.equal(git(out2, 'log', '-1', '--format=%an <%ae>').stdout.trim(), 'Zed <zed@example.com>');
});

test('OSS-T07L2d a tracked file that becomes a folder syncs', () => {
  const s = makeSource();
  put(s, 'docs', 'file\n');
  git(s, 'add', 'docs'); git(s, 'commit', '-q', '-m', 'docs file');
  const out = join(tmp(), 'oss');
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out]).status, 0);
  git(s, 'rm', '-q', 'docs');
  edit(s, 'docs/a.md', 'now a folder\n', 'docs folder');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(git(out, 'ls-files').stdout.split('\n').includes('docs/a.md'));
  assert.equal(readFileSync(join(out, 'docs/a.md'), 'utf8'), 'now a folder\n');
});

test('OSS-T07L2e a tracked folder that becomes a file syncs', () => {
  const s = makeSource();
  edit(s, 'docs/a.md', 'in folder\n', 'docs folder');
  const out = join(tmp(), 'oss');
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out]).status, 0);
  git(s, 'rm', '-q', '-r', 'docs');
  edit(s, 'docs', 'now a file\n', 'docs file');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(readFileSync(join(out, 'docs'), 'utf8'), 'now a file\n');
  assert.deepEqual(git(out, 'ls-files').stdout.split('\n').filter((f) => f.startsWith('docs')), ['docs']);
});

test('OSS-T07L2f an untracked file on a parent path of a new file refuses cleanly', () => {
  const s = makeSource();
  const out = join(tmp(), 'oss');
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out]).status, 0);
  put(out, 'docs', 'mine\n');
  edit(s, 'docs/a.md', 'new\n', 'docs folder');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out]);
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /docs/);
  assert.equal(git(out, 'status', '--porcelain', '--untracked-files=no').stdout.trim(), '');
  assert.equal(readFileSync(join(out, 'docs'), 'utf8'), 'mine\n');
});

test('OSS-T07L2g failed commit on a folder->file swap rolls back cleanly', () => {
  const s = makeSource();
  edit(s, 'docs/a.md', 'in folder\n', 'docs folder');
  const out = join(tmp(), 'oss');
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out]).status, 0);
  const head = git(out, 'rev-parse', 'HEAD').stdout.trim();
  git(s, 'rm', '-q', '-r', 'docs');
  edit(s, 'docs', 'now a file\n', 'docs file');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out], BAD_DATE);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /commit failed/);
  assert.doesNotMatch(r.stderr, /ERR_FS|ENOTDIR|EISDIR|at /);
  assert.equal(git(out, 'rev-parse', 'HEAD').stdout.trim(), head);
  assert.equal(git(out, 'status', '--porcelain').stdout.trim(), '');
  assert.equal(readFileSync(join(out, 'docs/a.md'), 'utf8'), 'in folder\n');
});

test('OSS-T07L2h failed commit on a file->folder swap rolls back cleanly', () => {
  const s = makeSource();
  put(s, 'docs', 'file\n');
  git(s, 'add', 'docs'); git(s, 'commit', '-q', '-m', 'docs file');
  const out = join(tmp(), 'oss');
  assert.equal(run(['--ref', 'HEAD', '--source', s, '--out', out]).status, 0);
  const head = git(out, 'rev-parse', 'HEAD').stdout.trim();
  git(s, 'rm', '-q', 'docs');
  edit(s, 'docs/a.md', 'now a folder\n', 'docs folder');
  const r = run(['--ref', 'HEAD', '--source', s, '--out', out], BAD_DATE);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /commit failed/);
  assert.doesNotMatch(r.stderr, /ERR_FS|ENOTDIR|EISDIR|at /);
  assert.equal(git(out, 'rev-parse', 'HEAD').stdout.trim(), head);
  assert.equal(git(out, 'status', '--porcelain').stdout.trim(), '');
  assert.equal(readFileSync(join(out, 'docs'), 'utf8'), 'file\n');
});
