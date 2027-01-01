#!/usr/bin/env node
// Scan a folder for secrets and private values before it goes public.
// Usage: node scripts/scan.mjs [dir] [--deny file] [--no-gitleaks] [--files-from-git]
// Exit 1 on any hit, 0 on none, 2 on bad usage. Values are never printed.
// DESK_OSS_DENY is read by this command line only; scan() takes its deny list from opts.deny.
import { readdirSync, readFileSync, lstatSync, existsSync, mkdtempSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, dirname, isAbsolute } from 'node:path';
import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lineRules, pathRules } from './scan-rules.mjs';

const SKIP_DIRS = new Set(['.git', 'node_modules']);

function walk(root, dir, out) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = lstatSync(full);
    if (st.isSymbolicLink()) continue;
    
    if (st.isDirectory()) {
      if (!SKIP_DIRS.has(name)) walk(root, full, out);
    } else if (st.isFile()) out.push(relative(root, full));
  }
}

function listFiles(dir, fromGit) {
  if (fromGit) {
    const r = spawnSync('git', ['-C', dir, 'ls-files', '-z'], { encoding: 'utf8' });
    if (r.status === 0) {
      return r.stdout.split('\0').filter(Boolean).filter((f) => {
        try {
          return !lstatSync(join(dir, f)).isSymbolicLink();
        } catch {
          return false;
        }
      });
    }
  }
  const out = [];
  walk(dir, dir, out);
  return out;
}

// The word file: one expression a line, # a remark, "folder: <name>" a folder name that is allowed (read by public-safe.mjs), never a word to refuse.
const FOLDER = /^folder:\s*([A-Za-z0-9_][A-Za-z0-9_.-]*)$/;
const wordLines = (file) => readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
export function denyRules(file) {
  if (!file) return [];
  return wordLines(file).filter((l) => !FOLDER.test(l)).map((l) => new RegExp(l, 'i'));
}
export const folderNames = (file) => new Set(wordLines(file).map((l) => FOLDER.exec(l)?.[1]).filter(Boolean));

// One hit per gitleaks finding. With filesFromGit only the tracked files are copied aside and scanned.
// Any run that is not clean (0) or findings (1), or prints no JSON, is one 'gitleaks-error' hit (fail closed).
function gitleaksHits(root, fromGit) {
  let target = root;
  let tmp;
  if (fromGit) {
    tmp = mkdtempSync(join(tmpdir(), 'scan-gl-'));
    for (const f of listFiles(root, true)) {
      mkdirSync(dirname(join(tmp, f)), { recursive: true });
      try {
        copyFileSync(join(root, f), join(tmp, f));
      } catch {}
    }
    target = tmp;
  }
  try {
    const g = spawnSync('gitleaks', ['dir', target, '--redact', '--no-banner', '--report-format', 'json', '--report-path', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
    if (g.error) {
      console.log('gitleaks not found, built-in rules only');
      return [];
    }
    if (g.status === 0) return [];
    let found;
    try {
      found = JSON.parse(g.stdout);
    } catch {}
    if (g.status !== 1 || !Array.isArray(found) || found.length === 0) return [{ file: '(gitleaks)', line: 0, rule: 'gitleaks-error' }];
    return found.map((f) => ({ file: isAbsolute(f.File) ? relative(target, f.File) : f.File, line: f.StartLine || 0, rule: 'gitleaks:' + f.RuleID }));
  } finally {
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }
}

export function scan(dir, opts = {}) {
  const root = resolve(dir);
  const deny = denyRules(opts.deny);
  const hits = [];
  for (const file of listFiles(root, opts.filesFromGit)) {
    for (const r of pathRules) if (r.test(file)) hits.push({ file, line: 0, rule: r.id });
    let buf;
    try {
      buf = readFileSync(join(root, file));
    } catch {
      continue;
    }
    if (buf.includes(0)) continue;
    buf.toString('utf8').split('\n').forEach((text, i) => {
      for (const r of lineRules) if (r.test(text)) hits.push({ file, line: i + 1, rule: r.id });
      for (const re of deny) if (re.test(text)) hits.push({ file, line: i + 1, rule: 'deny' });
    });
  }
  if (opts.gitleaks !== false) hits.push(...gitleaksHits(root, opts.filesFromGit));
  return hits;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let parsed;
  try {
    parsed = parseArgs({
      args: process.argv.slice(2),
      strict: true,
      allowPositionals: true,
      options: { deny: { type: 'string' }, 'no-gitleaks': { type: 'boolean' }, 'files-from-git': { type: 'boolean' } },
    });
  } catch (e) {
    console.error('scan: ' + e.message);
    process.exit(2);
  }
  if (parsed.positionals.length > 1) {
    console.error('scan: one folder only');
    process.exit(2);
  }
  const opts = { gitleaks: !parsed.values['no-gitleaks'], filesFromGit: !!parsed.values['files-from-git'], deny: parsed.values.deny || process.env.DESK_OSS_DENY || undefined };
  const dir = parsed.positionals[0] || '.';
  if (!existsSync(dir)) {
    console.error('scan: no such folder ' + dir);
    process.exit(2);
  }
  const hits = scan(dir, opts);
  for (const h of hits) console.log(`${h.file}:${h.line} ${h.rule} [redacted]`);
  console.log(hits.length ? `${hits.length} hit(s)` : 'clean');
  process.exit(hits.length ? 1 : 0);
}
