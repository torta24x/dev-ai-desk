// OSS-T05, OSS-T06 [sev:high] Dev Desk T-0123: the secret and private-value scanner (scripts/scan.mjs).
// Owner words (2026-12-13): "I would want this also to be open sourceable. So keep things structured, organized, documented, well crafted, and more importantly, an independent repo"
// OSS-T06 each rule fires on a planted fixture and stays quiet on allowed values; deny file; exit codes.
// OSS-T05 scan of this repo is clean (todo until phase B removes private values).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync, readFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCAN = join(ROOT, 'scripts', 'scan.mjs');
const load = () => import('../scripts/scan.mjs');
const tmp = () => mkdtempSync(join(tmpdir(), 'oss-scan-'));
const put = (dir, rel, text) => {
  const p = join(dir, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text);
};
const run = (args, env = {}) => spawnSync(process.execPath, ['--no-warnings', SCAN, ...args], { encoding: 'utf8', env: { ...process.env, DESK_OSS_DIR: '', DESK_OSS_DENY: '', ...env } });

const FIX = {
  ip10: 'host = ' + '10.' + '1.2.3',
  ip172: 'host = ' + '172.' + '20.0.9',
  ip192: 'host = ' + '192.' + '168.1.5',
  home: 'dir = ' + '/home/' + 'alice/x',
  users: 'dir = ' + '/Users/' + 'bob/x',
  email: 'mail ' + 'carol@' + 'corp.io',
  pem: '-----BEGIN ' + 'RSA PRIVATE KEY-----',
  sk: 'k = ' + 'sk-' + 'abcdefghij0123456789ABCD',
  ghp: 'k = ' + 'ghp_' + 'abcdefghij0123456789ABCD',
  xoxb: 'k = ' + 'xoxb-' + 'abcdefghij0123456789ABCD',
  jwt: 'k = ' + 'eyJ' + 'hbGciOiJIUzI1NiIsInR5cCI6',
  cf: 'u = https://abc.' + 'trycloudflare' + '.com/x',
};

test('OSS-T06 text rules fire on planted fixtures', async () => {
  const { scan } = await load();
  for (const [name, line] of Object.entries(FIX)) {
    const d = tmp();
    put(d, 'a.txt', 'ok\n' + line + '\n');
    const hits = scan(d, { gitleaks: false });
    assert.equal(hits.length, 1, name + ' should fire once, got ' + JSON.stringify(hits));
    assert.equal(hits[0].file, 'a.txt');
    assert.equal(hits[0].line, 2);
  }
});

test('OSS-T06 path rules fire on private file names', async () => {
  const { scan } = await load();
  const d = tmp();
  for (const f of ['config.json', '.env', '.env.local', 'x.sqlite3', 'passcodes.json', 'data/a.txt']) put(d, f, 'x\n');
  put(d, '.env.example', 'A=1\n');
  const files = scan(d, { gitleaks: false }).map((h) => h.file).sort();
  assert.deepEqual(files, ['.env', '.env.local', 'config.json', 'data/a.txt', 'passcodes.json', 'x.sqlite3']);
});

test('OSS-T06 allowed values stay quiet', async () => {
  const { scan } = await load();
  const d = tmp();
  put(d, 'ok.txt', [
    'a 127.0.0.1', 'b /home/' + 'user/x', 'c /Users/' + 'me/x', 'd a@example.com', 'e a@example.org',
    'f 1@users.noreply.github.com', 'g a@anthropic.com', 'h 192.' + '0.2.7',
  ].join('\n') + '\n');
  const outside = tmp();
  put(outside, 'secret.txt', FIX.ip10 + '\n');
  symlinkSync(join(outside, 'secret.txt'), join(d, 'link'));
  assert.deepEqual(scan(d, { gitleaks: false }), []);
});

test('OSS-T06 skips .git, node_modules and binaries', async () => {
  const { scan } = await load();
  const d = tmp();
  put(d, '.git/c', FIX.ip10);
  put(d, 'node_modules/x/i.js', FIX.ip10);
  writeFileSync(join(d, 'b.bin'), Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(FIX.ip10)]));
  assert.deepEqual(scan(d, { gitleaks: false }), []);
});

test('OSS-T06 deny file patterns fire, comments and blanks ignored', async () => {
  const { scan } = await load();
  const d = tmp();
  put(d, 'a.txt', 'hello SecretCo here\n');
  const deny = join(tmp(), 'deny.txt');
  writeFileSync(deny, '# comment\n\nsecretco\n');
  const hits = scan(d, { gitleaks: false, deny });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].rule, 'deny');
});

test('OSS-T06 CLI exit codes and redaction', () => {
  const bad = tmp();
  put(bad, 'a.txt', FIX.ip192 + '\n');
  const r = run([bad, '--no-gitleaks']);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /a\.txt:1 /);
  assert.ok(!r.stdout.includes('168.1.5'), 'value must be redacted');
  const good = tmp();
  put(good, 'a.txt', 'fine\n');
  assert.equal(run([good, '--no-gitleaks']).status, 0);
});

test('OSS-T06 --files-from-git scans only tracked files', () => {
  const d = tmp();
  spawnSync('git', ['init', '-q', d]);
  put(d, 'tracked.txt', 'fine\n');
  put(d, 'untracked.txt', FIX.ip10 + '\n');
  spawnSync('git', ['-C', d, 'add', 'tracked.txt']);
  assert.equal(run([d, '--no-gitleaks', '--files-from-git']).status, 0);
  assert.equal(run([d, '--no-gitleaks']).status, 1);
});

test('OSS-T05 this repo scans clean', { todo: 'phase B: W1 rows 1-15' }, () => {
  const args = [ROOT, '--files-from-git', '--no-gitleaks'];
  if (process.env.DESK_OSS_DENY) args.push('--deny', process.env.DESK_OSS_DENY);
  else console.log('deny list skipped: DESK_OSS_DENY not set');
  const r = run(args);
  assert.equal(r.status, 0, r.stdout);
});

const GL = 'tok = ' + 'ghp_' + 'R8sT1uV2wX3yZ4aB5cD6eF7gH8iJ9kL0mN1o' + '\n';
const hasGitleaks = spawnSync('gitleaks', ['version']).status === 0;

test('OSS-T06f3 scan() ignores DESK_OSS_DENY; only opts.deny counts, the CLI reads the env', async () => {
  const { scan } = await load();
  const deny = join(tmp(), 'deny.txt');
  writeFileSync(deny, '192\\.168\\.\n');
  const d = tmp();
  put(d, 'a.txt', FIX.ip192 + '\n');
  const saved = process.env.DESK_OSS_DENY;
  process.env.DESK_OSS_DENY = deny;
  try {
    assert.equal(scan(d, { gitleaks: false }).length, 1);
  } finally {
    if (saved === undefined) delete process.env.DESK_OSS_DENY;
    else process.env.DESK_OSS_DENY = saved;
  }
  const r = run([d, '--no-gitleaks'], { DESK_OSS_DENY: deny });
  assert.match(r.stdout, /deny/, 'CLI still honours the env deny list');
});

test('OSS-T06f4 gitleaks hits show file, line and rule', { skip: !hasGitleaks && 'gitleaks not installed' }, async () => {
  const { scan } = await load();
  const d = tmp();
  put(d, 'sub/k.txt', 'ok\n' + GL);
  const hits = scan(d).filter((h) => h.rule.startsWith('gitleaks'));
  assert.ok(hits.length >= 1, JSON.stringify(hits));
  assert.equal(hits[0].file, join('sub', 'k.txt'));
  assert.equal(hits[0].line, 2);
  assert.match(hits[0].rule, /^gitleaks:/);
});

test('OSS-T06f4 gitleaks failing or printing junk is a hit (fail closed)', async () => {
  const { scan } = await load();
  const bin = tmp();
  put(bin, 'gitleaks', '#!/bin/sh\necho junk\nexit 7\n');
  chmodSync(join(bin, 'gitleaks'), 0o755);
  const d = tmp();
  put(d, 'a.txt', 'fine\n');
  const saved = process.env.PATH;
  process.env.PATH = bin + ':' + saved;
  try {
    const hits = scan(d);
    assert.deepEqual(hits.map((h) => h.rule), ['gitleaks-error']);
  } finally {
    process.env.PATH = saved;
  }
});

test('OSS-T06f4 --files-from-git: gitleaks does not see untracked files', { skip: !hasGitleaks && 'gitleaks not installed' }, async () => {
  const { scan } = await load();
  const d = tmp();
  spawnSync('git', ['init', '-q', d]);
  put(d, 'tracked.txt', 'fine\n');
  put(d, 'untracked.txt', GL);
  spawnSync('git', ['-C', d, 'add', 'tracked.txt']);
  assert.deepEqual(scan(d, { filesFromGit: true }), []);
  assert.ok(scan(d).length >= 1);
});

test('OSS-T06f7 strict argv: unknown flag, missing value and extra folder exit 2', () => {
  const d = tmp();
  put(d, 'a.txt', 'fine\n');
  assert.equal(run([d, '--no-gitleaks', '--bogus']).status, 2);
  assert.equal(run([d, '--no-gitleaks', '--deny']).status, 2);
  assert.equal(run([d, d, '--no-gitleaks']).status, 2);
  assert.equal(run([d, '--no-gitleaks']).status, 0);
});
