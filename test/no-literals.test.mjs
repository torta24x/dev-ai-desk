// FLW-T58 [sev:high] Dev Desk T-0122 / T-0123: no IP, host, user or home path literal in src/, public/, scripts/.
// Owner words (2026-12-13): "It need to also carry ... the system information like queue server, htop information every 30 seconds, Mac htop information every 30 seconds."
// FLW-T58 a  no IPv4 other than 127.0.0.1 and 0.0.0.0, no /home/<word> or /Users/<word> path literal.
// FLW-T58 b  scripts/mac-reporter-update.sh exists, bash -n passes, no user@host, scp/ssh hosts are $variables.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
function files(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : [p]; });
}
const ALL = ['src', 'public', 'scripts'].flatMap((d) => files(join(ROOT, d)));

test('FLW-T58 a no IP address and no home path literal in src/, public/, scripts/', () => {
  const bad = [];
  for (const f of ALL) {
    const text = readFileSync(f, 'utf8');
    for (const m of text.matchAll(/\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b/g)) {
      if (![m[1], m[2], m[3], m[4]].every((x) => Number(x) <= 255)) continue;
      if (m[0] === '127.0.0.1' || m[0] === '0.0.0.0') continue;
      bad.push(`${f.slice(ROOT.length + 1)}: ip ${m[0]}`);
    }
    for (const m of text.matchAll(/(?<![\w.\\)\]?:|])\/(?:home|Users)\/[A-Za-z0-9_.-]+/g)) {
      const at = m.index; const around = text.slice(Math.max(0, at - 6), at);
      if (/\(\?:$|\[\^?$/.test(around)) continue;
      bad.push(`${f.slice(ROOT.length + 1)}: path ${m[0]}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('FLW-T58 b scripts/mac-reporter-update.sh exists, parses, names no user@host, and every scp/ssh host is a variable', () => {
  const sh = join(ROOT, 'scripts', 'mac-reporter-update.sh');
  assert.ok(existsSync(sh), 'script exists');
  assert.equal(spawnSync('bash', ['-n', sh]).status, 0, 'bash -n');
  const text = readFileSync(sh, 'utf8');
  assert.doesNotMatch(text, /\b\w+@[\w.-]+/);
  const lines = text.split('\n').filter((l) => /\b(scp|ssh)\b/.test(l) && !/^\s*#/.test(l) && !/echo|usage/i.test(l));
  assert.ok(lines.length >= 1, 'one scp line');
  for (const l of lines) {
    const hosts = [...l.matchAll(/["']?([^\s"':]+):[^\s"']*/g)].map((m) => m[1]);
    for (const h of hosts) assert.match(h, /^\$/, `host in: ${l.trim()}`);
  }
});

// FLW-T58 c-e (T-0122 rework F4, F5): the update script guards the folder, cleans up, restores on a failed check, and scps one file at a time.
// Run against a temp folder with a fake scp on PATH; never touches a real machine.
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync as rd, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
// Δ 2026-12-21 (T-0158, owner: "refresh rate should be 10s only when someone is watching the page also disaply current accpunt usage (claude)and details what has consume max token ,every 10s"):
// the Mac reporter now imports claude-usage-read.mjs for the Mac account usage, so the update script copies six files (was five).
// Δ 2026-12-21 (T-0158 rework r1, final S2): collector.mjs imports ./repos.mjs and chain-flow.mjs imports ../public/chainflow.js,
// so the script copies eight files; FILES now holds paths from the desk folder.
const FILES = ['src/mac-reporter.mjs', 'src/collector.mjs', 'src/flow-chain.mjs', 'src/chain-flow.mjs', 'src/system.mjs', 'src/claude-usage-read.mjs', 'src/repos.mjs', 'public/chainflow.js',
  'src/stage.mjs', 'src/connectors-contract.mjs']; // T-0425: ten; FLW-T58 f holds this list against the imports
const base = (f) => f.split('/').pop();
function scratch(newReporter) {
  const root = mkdtempSync(join(tmpdir(), 'upd-')), bin = join(root, 'bin'), remote = join(root, 'remote'), work = join(root, 'work'), tmpRoot = join(root, 'tmpd');
  for (const d of [bin, remote, work, tmpRoot]) mkdirSync(d);
  for (const f of FILES) writeFileSync(join(remote, base(f)), f === 'src/mac-reporter.mjs' ? newReporter : `// new ${f}\n`);
  writeFileSync(join(bin, 'scp'), '#!/usr/bin/env bash\necho "$@" >> "$SCP_LOG"\nsrc="${2#*:}"; cp "$REMOTE/$(basename "$src")" "${3}"\n');
  chmodSync(join(bin, 'scp'), 0o755);
  return { root, bin, remote, work, tmpRoot, log: join(root, 'scp.log') };
}
const run = (s, cwd = s.work) => spawnSync('bash', [join(ROOT, 'scripts', 'mac-reporter-update.sh'), 'h', 'd'], { cwd, encoding: 'utf8', env: { ...process.env, PATH: `${s.bin}:${process.env.PATH}`, REMOTE: s.remote, SCP_LOG: s.log, TMPDIR: s.tmpRoot } });
const GOOD = 'console.log(JSON.stringify({system:{mem:{total:1}}}));\n', BAD = 'console.log(JSON.stringify({}));\n';
const seedOld = (s) => { mkdirSync(join(s.work, 'src')); mkdirSync(join(s.work, 'public')); for (const f of FILES) writeFileSync(join(s.work, f), f === 'src/mac-reporter.mjs' ? 'console.log("{}")\n' : `// old ${f}\n`); };

test('FLW-T58 c wrong folder: exit 2, nothing copied or created', () => {
  const s = scratch(GOOD);
  const r = run(s);
  assert.equal(r.status, 2);
  assert.equal(rd(s.work).length, 0, 'no ./src created');
  assert.equal(rd(s.tmpRoot).length, 0, 'temp removed');
});

test('FLW-T58 d failed check puts the old files back, exits 1, removes the temp folder', () => {
  const s = scratch(BAD); seedOld(s);
  const r = run(s);
  assert.equal(r.status, 1, r.stderr);
  for (const f of FILES) assert.match(readFileSync(join(s.work, f), 'utf8'), f === 'src/mac-reporter.mjs' ? /console.log\("\{\}"\)/ : /old/, f);
  assert.equal(rd(s.tmpRoot).length, 0, 'temp removed');
});

test('FLW-T58 e good run installs the new files, one scp per file, no brace path', () => {
  const s = scratch(GOOD); seedOld(s);
  const r = run(s);
  assert.equal(r.status, 0, r.stderr);
  for (const f of FILES.slice(1)) assert.match(readFileSync(join(s.work, f), 'utf8'), /new /, f); // Δ 2026-12-21 (T-0158 rework r1): every file, repos.mjs and chainflow.js too
  const calls = readFileSync(s.log, 'utf8').trim().split('\n');
  assert.equal(calls.length, 10); // T-0425: ten files, one scp each
  for (const c of calls) assert.doesNotMatch(c, /[{}]/);
  assert.equal(rd(s.tmpRoot).length, 0, 'temp removed');
});

// T-0425: the list went stale twice. It is read from the imports now: what the reporter loads, and what those files load.
function needs(file, seen = new Set()) {
  if (seen.has(file)) return seen; seen.add(file); const dir = file.slice(0, file.lastIndexOf('/'));
  for (const m of readFileSync(join(ROOT, file), 'utf8').matchAll(/^\s*(?:import|export)\b[^'"\n]*['"](\.[^'"]+)['"]|\bimport\(\s*['"](\.[^'"]+)['"]/gm)) needs(join(dir, m[1] ?? m[2]), seen);
  return seen;
}
test('FLW-T58 f the update script copies what the reporter imports, no more and no less, and those files load alone', () => {
  const text = readFileSync(join(ROOT, 'scripts', 'mac-reporter-update.sh'), 'utf8'), list = /^files="([^"]+)"$/m.exec(text)[1].split(' ');
  assert.deepEqual([...list].sort(), [...needs('src/mac-reporter.mjs')].sort()); assert.match(text, /copy ten files/); assert.equal(list.length, 10, 'the count in the words of the script and of README');
  const alone = mkdtempSync(join(tmpdir(), 'upd-alone-')); mkdirSync(join(alone, 'src')); mkdirSync(join(alone, 'public')); for (const f of list) writeFileSync(join(alone, f), readFileSync(join(ROOT, f)));
  const r = spawnSync(process.execPath, ['--no-warnings', 'src/mac-reporter.mjs', '--print'], { cwd: alone, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: alone } }); assert.equal(r.status, 0, r.stderr); assert.ok(JSON.parse(r.stdout).system.mem.total > 0);
  assert.match(readFileSync(join(ROOT, 'README.md'), 'utf8'), /The script does not copy itself/);
});
