#!/usr/bin/env node
// Make a clean one-commit-per-sync copy of a ref into a separate folder, ready to publish.
// Usage: node scripts/export-oss.mjs --ref <ref> --out <dir> [--source <repo>] [--deny file]
//        [--fresh] [--dry-run] [--no-test] [--author "Name <email>"]
// Reads the source only with git archive and git rev-parse. Never pushes, never writes git config.
// Exit: 0 ok or no change, 1 scan or test failed, 2 refused or bad usage.
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, lstatSync, rmSync, cpSync, existsSync, globSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const val = (n) => {
  const i = args.indexOf(n);
  return i >= 0 ? args[i + 1] : undefined;
};
const die = (code, msg) => {
  console.error('export-oss: ' + msg);
  process.exit(code);
};
const sh = (cmd, a, opts = {}) => spawnSync(cmd, a, { encoding: 'utf8', maxBuffer: 1 << 28, ...opts });

const source = realpathSync(resolve(val('--source') || join(HERE, '..')));
const outArg = val('--out') || process.env.DESK_OSS_DIR;
if (!outArg) die(2, 'say --out <dir> (or DESK_OSS_DIR)');
const out = resolve(outArg);
const ref = val('--ref');
if (!ref) die(2, 'say --ref <ref>');
const deny = val('--deny') || process.env.DESK_OSS_DENY;
const fresh = flag('--fresh');

// a. refusals
if (out === source || out.startsWith(source + sep)) die(2, 'out is inside source');
const rp = sh('git', ['-C', source, 'rev-parse', '--verify', '--quiet', ref + '^{commit}']);
if (rp.status !== 0) die(2, 'ref does not resolve in source: ' + ref);
const sha = rp.stdout.trim();
const outHasGit = existsSync(join(out, '.git'));
if (fresh && outHasGit && sh('git', ['-C', out, 'remote']).stdout.trim()) die(2, '--fresh refused: out has a git remote');

// b. archive into a temp folder
const work = mkdtempSync(join(tmpdir(), 'oss-export-'));
const copy = join(work, 'copy');
mkdirSync(copy);
const tarFile = join(work, 'src.tar');
let r = sh('git', ['-C', source, 'archive', '-o', tarFile, sha]);
if (r.status !== 0) die(2, 'git archive failed: ' + r.stderr);
r = sh('tar', ['-x', '-f', tarFile, '-C', copy]);
if (r.status !== 0) die(2, 'tar failed: ' + r.stderr);

// c. exclusions from the exported copy
const exFile = join(copy, 'scripts', 'oss-exclude.txt');
if (existsSync(exFile)) {
  for (const line of readFileSync(exFile, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))) {
    for (const m of globSync(line, { cwd: copy })) rmSync(join(copy, m), { recursive: true, force: true });
  }
}

// d. scan
const scanArgs = [join(HERE, 'scan.mjs'), copy];
if (deny) scanArgs.push('--deny', deny);
r = sh(process.execPath, ['--no-warnings', ...scanArgs]);
if (r.status !== 0) {
  process.stdout.write(r.stdout);
  rmSync(work, { recursive: true, force: true });
  die(1, 'scan found private values; out untouched');
}
const scanSummary = r.stdout.trim().split('\n').pop();

// e. tests
if (!flag('--no-test')) {
  r = sh('npm', ['test'], { cwd: copy });
  if (r.status !== 0) {
    process.stdout.write(r.stdout.split('\n').slice(-30).join('\n') + '\n');
    rmSync(work, { recursive: true, force: true });
    die(1, 'npm test failed in the copy; out untouched');
  }
}

function files(dir, base = dir, acc = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    const st = lstatSync(p);
    if (st.isDirectory()) files(p, base, acc);
    else acc.push(relative(base, p));
  }
  return acc;
}
const list = files(copy);

if (flag('--dry-run')) {
  console.log(`dry run ok: ${list.length} files, ${scanSummary}`);
  rmSync(work, { recursive: true, force: true });
  process.exit(0);
}

// f. write out
if (fresh) rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
if (!existsSync(join(out, '.git'))) {
  sh('git', ['init', '-q', out]);
  sh('git', ['-C', out, 'symbolic-ref', 'HEAD', 'refs/heads/main']);
}
for (const n of readdirSync(out)) if (n !== '.git') rmSync(join(out, n), { recursive: true, force: true });
cpSync(copy, out, { recursive: true, verbatimSymlinks: true });
for (let i = 0; i < list.length; i += 200) {
  r = sh('git', ['-C', out, 'add', '--', ...list.slice(i, i + 200)]);
  if (r.status !== 0) die(1, 'git add failed: ' + r.stderr);
}
sh('git', ['-C', out, 'add', '-u']);
const dirty = sh('git', ['-C', out, 'status', '--porcelain']).stdout.trim();
if (!dirty) {
  console.log('no change');
  rmSync(work, { recursive: true, force: true });
  process.exit(0);
}
const hasHead = sh('git', ['-C', out, 'rev-parse', '--verify', '--quiet', 'HEAD']).status === 0;
let name = 'Dev Desk';
let email = 'dev-desk@users.noreply.github.com';
const author = val('--author');
if (author) {
  const m = author.match(/^(.*?)\s*<(.+)>$/);
  if (!m) die(2, '--author must look like "Name <email>"');
  [, name, email] = m;
}
const msg = hasHead ? `Sync from source ${sha.slice(0, 7)}` : 'Dev Desk 0.1.0: first public cut';
r = sh('git', ['-C', out, '-c', `user.name=${name}`, '-c', `user.email=${email}`, 'commit', '-q', '-m', msg]);
if (r.status !== 0) die(1, 'commit failed: ' + r.stderr);
const head = sh('git', ['-C', out, 'rev-parse', 'HEAD']).stdout.trim();

// g. summary
console.log(`commit ${head}\nfiles ${list.length}\nscan ${scanSummary}`);
rmSync(work, { recursive: true, force: true });
