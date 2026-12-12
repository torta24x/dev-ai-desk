#!/usr/bin/env node
// Make a clean one-commit-per-sync copy of a ref into a separate folder, ready to publish.
// Usage: node scripts/export-oss.mjs --ref <ref> --out <dir> [--source <repo>] (--deny <file> | --no-deny)
//        [--fresh] [--dry-run] [--no-test] [--author "Name <email>"]
// Env: DESK_OSS_DIR names the out folder, DESK_OSS_DENY the deny file (flags win).
// Reads the source only with git archive and git rev-parse. Never pushes, never writes git config.
// Refuses an out folder that is not empty and not an earlier export of this project.
// Exit: 0 ok or no change, 1 scan or test failed, 2 refused or bad usage.
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, lstatSync, rmSync, cpSync, existsSync, globSync, realpathSync, statSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname, resolve, relative, sep, basename, parse as parsePath } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIRST_SUBJECT = 'Dev Desk 0.1.0: first public cut';
const AUTHOR = /^(.*?)\s*<(.+)>$/;
const sh = (cmd, a, opts = {}) => spawnSync(cmd, a, { encoding: 'utf8', maxBuffer: 1 << 28, ...opts });
const git = (dir, ...a) => sh('git', ['-C', dir, ...a]);

class Stop extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
const stop = (code, message) => {
  throw new Stop(code, message);
};

// realpath of the nearest existing ancestor, with the missing tail appended
function realish(p) {
  const tail = [];
  let cur = resolve(p);
  while (!existsSync(cur)) {
    tail.unshift(basename(cur));
    const up = dirname(cur);
    if (up === cur) break;
    cur = up;
  }
  return join(realpathSync(cur), ...tail);
}

const inside = (child, parent) => child === parent || child.startsWith(parent.endsWith(sep) ? parent : parent + sep);

function isExportRepo(out) {
  const r = git(out, 'rev-list', '--max-parents=0', 'HEAD');
  if (r.status !== 0) return false;
  return r.stdout.trim().split('\n').filter(Boolean).some((c) => git(out, 'log', '-1', '--format=%s', c).stdout.trim() === FIRST_SUBJECT);
}

// Where out may be. Returns what is already there.
function checkOut(out, source, fresh) {
  if (inside(out, source)) stop(2, 'out is source or inside source');
  if (inside(source, out)) stop(2, 'source is inside out');
  if (out === realish(homedir()) || out === parsePath(out).root) stop(2, 'out is your home folder or the root');
  if (!existsSync(out)) return { exists: false, hasHead: false };
  if (!statSync(out).isDirectory()) stop(2, 'out is not a folder');
  const entries = readdirSync(out).filter((n) => n !== '.git');
  const hasGit = existsSync(join(out, '.git'));
  const hasHead = hasGit && git(out, 'rev-parse', '--verify', '--quiet', 'HEAD').status === 0;
  const marked = hasHead && isExportRepo(out);
  if ((entries.length > 0 || hasHead) && !marked) stop(2, 'out is not an export repo (it holds other files or history; only an earlier export of this project may be replaced)');
  if (fresh && hasGit && git(out, 'remote').stdout.trim()) stop(2, '--fresh refused: out has a git remote');
  return { exists: true, hasHead };
}

function archive(source, sha, work) {
  const copy = join(work, 'copy');
  mkdirSync(copy);
  const tarFile = join(work, 'src.tar');
  let r = git(source, 'archive', '-o', tarFile, sha);
  if (r.status !== 0) stop(2, 'git archive failed: ' + r.stderr);
  r = sh('tar', ['-x', '-f', tarFile, '-C', copy]);
  if (r.status !== 0) stop(2, 'tar failed: ' + r.stderr);
  return copy;
}

function applyExcludes(copy) {
  const exFile = join(copy, 'scripts', 'oss-exclude.txt');
  if (!existsSync(exFile)) return;
  for (const line of readFileSync(exFile, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))) {
    for (const m of globSync(line, { cwd: copy })) rmSync(join(copy, m), { recursive: true, force: true });
  }
}

// Scan, then tests, against the copy. The caller's DESK_OSS_* stay out of the child env.
function gate(copy, o, lines) {
  const env = { ...process.env };
  delete env.DESK_OSS_DENY;
  delete env.DESK_OSS_DIR;
  const scanArgs = ['--no-warnings', join(HERE, 'scan.mjs'), copy];
  if (o.deny) scanArgs.push('--deny', o.deny);
  let r = sh(process.execPath, scanArgs, { env });
  if (r.status !== 0) {
    lines.push(r.stdout.trimEnd());
    stop(1, 'scan found private values; out untouched');
  }
  const scanSummary = r.stdout.trim().split('\n').pop();
  if (!o.noTest) {
    r = sh('npm', ['test'], { cwd: copy, env });
    if (r.status !== 0) {
      lines.push(r.stdout.split('\n').slice(-30).join('\n'));
      stop(1, 'npm test failed in the copy; out untouched');
    }
  }
  return scanSummary;
}

function listFiles(dir, base = dir, acc = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (lstatSync(p).isDirectory()) listFiles(p, base, acc);
    else acc.push(relative(base, p));
  }
  return acc;
}

const mustGit = (dir, what, ...a) => {
  const r = git(dir, ...a);
  if (r.status !== 0) stop(1, `${what} failed: ${r.stderr.trim()}`);
  return r;
};
const tracked = (out) => git(out, 'ls-files', '-z').stdout.split('\0').filter(Boolean);

// Replace only the files git tracks in out. Anything else in out stays.
function writeOut(out, copy, list, o, sha, state) {
  state.touched = true;
  if (o.fresh && state.hasHead) {
    for (const f of tracked(out)) rmSync(join(out, f), { force: true });
    rmSync(join(out, '.git'), { recursive: true, force: true });
    state.hasHead = false;
  }
  mkdirSync(out, { recursive: true });
  if (!existsSync(join(out, '.git'))) {
    if (sh('git', ['init', '-q', out]).status !== 0) stop(1, 'git init failed');
    mustGit(out, 'git symbolic-ref', 'symbolic-ref', 'HEAD', 'refs/heads/main');
  }
  state.added = list.filter((f) => !existsSync(join(out, f)));
  if (state.hasHead) for (const f of tracked(out)) rmSync(join(out, f), { force: true });
  cpSync(copy, out, { recursive: true, verbatimSymlinks: true });
  for (let i = 0; i < list.length; i += 200) mustGit(out, 'git add', 'add', '--', ...list.slice(i, i + 200));
  mustGit(out, 'git add -u', 'add', '-u');
  if (!git(out, 'status', '--porcelain').stdout.trim()) return null;
  let name = 'Dev Desk';
  let email = 'dev-desk@users.noreply.github.com';
  if (o.author) [, name, email] = o.author.match(AUTHOR);
  const msg = state.hasHead ? `Sync from source ${sha.slice(0, 7)}` : FIRST_SUBJECT;
  const r = git(out, '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', '-c', `user.name=${name}`, '-c', `user.email=${email}`, 'commit', '-q', '-m', msg);
  if (r.status !== 0) stop(1, 'commit failed: ' + r.stderr.trim());
  return git(out, 'rev-parse', 'HEAD').stdout.trim();
}

// Undo a half-done write inside out. Never touches the source. A --fresh restart is not undone.
function rollback(out, state) {
  if (!state.touched) return;
  if (!state.exists) return rmSync(out, { recursive: true, force: true });
  if (!state.hasHead) return;
  git(out, 'reset', '--hard', '-q', 'HEAD');
  for (const f of state.added || []) rmSync(join(out, f), { force: true });
}

export function parseOptions(argv) {
  let v;
  try {
    ({ values: v } = parseArgs({
      args: argv,
      strict: true,
      allowPositionals: false,
      options: {
        ref: { type: 'string' },
        out: { type: 'string' },
        source: { type: 'string' },
        deny: { type: 'string' },
        'no-deny': { type: 'boolean' },
        fresh: { type: 'boolean' },
        'dry-run': { type: 'boolean' },
        'no-test': { type: 'boolean' },
        author: { type: 'string' },
      },
    }));
  } catch (e) {
    return { error: e.message };
  }
  return { ref: v.ref, out: v.out, source: v.source, deny: v.deny, noDeny: v['no-deny'], fresh: v.fresh, dryRun: v['dry-run'], noTest: v['no-test'], author: v.author };
}

// Returns { code, message, lines, sha }. Never calls process.exit.
export function exportOss(o) {
  const lines = [];
  let work;
  let out;
  let state = {};
  try {
    if (!o.out) stop(2, 'say --out <dir> (or DESK_OSS_DIR)');
    if (!o.ref) stop(2, 'say --ref <ref>');
    if (!o.deny && !o.noDeny) stop(2, 'say --deny <file> (or DESK_OSS_DENY), or --no-deny');
    if (o.deny && o.noDeny) stop(2, '--deny and --no-deny together make no sense');
    if (o.author && !AUTHOR.test(o.author)) stop(2, '--author must look like "Name <email>"');
    const source = realpathSync(resolve(o.source || join(HERE, '..')));
    out = realish(o.out);
    state = checkOut(out, source, o.fresh);
    const rp = git(source, 'rev-parse', '--verify', '--quiet', o.ref + '^{commit}');
    if (rp.status !== 0) stop(2, 'ref does not resolve in source: ' + o.ref);
    const sha = rp.stdout.trim();
    if (o.noDeny) lines.push('warning: no deny list, company, person and machine names are not checked');

    work = mkdtempSync(join(tmpdir(), 'oss-export-'));
    const copy = archive(source, sha, work);
    applyExcludes(copy);
    const scanSummary = gate(copy, o, lines);
    const list = listFiles(copy);
    if (o.dryRun) {
      lines.push(`dry run ok: ${list.length} files, ${scanSummary}`);
      return { code: 0, message: '', lines, sha };
    }
    const head = writeOut(out, copy, list, o, sha, state);
    if (!head) {
      lines.push('no change');
      return { code: 0, message: '', lines, sha };
    }
    lines.push(`commit ${head}`, `files ${list.length}`, `scan ${scanSummary}`);
    return { code: 0, message: '', lines, sha: head };
  } catch (e) {
    if (out) rollback(out, state);
    if (e instanceof Stop) return { code: e.code, message: e.message, lines };
    return { code: 1, message: 'unexpected: ' + (e && e.message), lines };
  } finally {
    if (work) rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const o = parseOptions(process.argv.slice(2));
  if (o.error) {
    console.error('export-oss: ' + o.error);
    process.exit(2);
  }
  o.out ||= process.env.DESK_OSS_DIR || undefined;
  o.deny ||= process.env.DESK_OSS_DENY || undefined;
  const r = exportOss(o);
  for (const l of r.lines) console.log(l);
  if (r.code !== 0) console.error('export-oss: ' + r.message);
  process.exit(r.code);
}
