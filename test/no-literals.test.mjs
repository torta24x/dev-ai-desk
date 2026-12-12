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
