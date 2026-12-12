#!/usr/bin/env node
// Scan a folder for secrets and private values before it goes public.
// Usage: node scripts/scan.mjs [dir] [--deny file] [--no-gitleaks] [--files-from-git]
// Exit 1 on any hit, 0 on none. Values are never printed.
import { readdirSync, readFileSync, lstatSync, existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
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

function denyRules(file) {
  if (!file) return [];
  return readFileSync(file, 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => new RegExp(l, 'i'));
}

export function scan(dir, opts = {}) {
  const root = resolve(dir);
  const deny = denyRules(opts.deny || process.env.DESK_OSS_DENY);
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
  if (opts.gitleaks !== false) {
    const g = spawnSync('gitleaks', ['dir', root, '--redact', '--no-banner'], { encoding: 'utf8' });
    if (g.error) console.log('gitleaks not found, built-in rules only');
    else if (g.status !== 0) hits.push({ file: '(gitleaks)', line: 0, rule: 'gitleaks' });
  }
  return hits;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opts = { gitleaks: !args.includes('--no-gitleaks'), filesFromGit: args.includes('--files-from-git') };
  const di = args.indexOf('--deny');
  if (di >= 0) opts.deny = args[di + 1];
  const dir = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--deny') || '.';
  if (!existsSync(dir)) {
    console.error('scan: no such folder ' + dir);
    process.exit(2);
  }
  const hits = scan(dir, opts);
  for (const h of hits) console.log(`${h.file}:${h.line} ${h.rule} [redacted]`);
  console.log(hits.length ? `${hits.length} hit(s)` : 'clean');
  process.exit(hits.length ? 1 : 0);
}
