// Seam: the two commands as an owner runs them on a fresh clone, as separate processes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
function board() {
  const dir = mkdtempSync(join(tmpdir(), 'desk-start-')); const config = join(dir, 'config.json');
  writeFileSync(config, JSON.stringify({ ...CONFIG, public: { port: 0, host: '127.0.0.1' } }));
  return { dir, env: { ...process.env, HOME: dir, DESK_CONFIG: config, DESK_HOME: join(dir, 'board'), DESK_PORT: '0' } }; // board/ does not exist yet
}

test('the server comes up on a board folder that does not exist yet', async (t) => {
  const { env, dir } = board();
  const child = spawn(process.execPath, ['--no-warnings', join(SRC, 'server.mjs')], { env }); t.after(() => child.kill());
  let out = ''; child.stdout.on('data', (c) => (out += c)); child.stderr.on('data', (c) => (out += c));
  const up = await new Promise((resolve) => { const timer = setTimeout(() => resolve(false), 5000);
    child.stdout.on('data', () => { if (/Dev-orch on/.test(out)) { clearTimeout(timer); resolve(true); } });
    child.on('exit', () => { clearTimeout(timer); resolve(false); }); });
  assert.ok(up, out);
  assert.ok(existsSync(join(dir, 'board', 'desk.sqlite')));
});

const passcode = (name, env, input) => new Promise((resolve) => {
  const child = spawn(process.execPath, ['--no-warnings', join(SRC, 'passcode.mjs'), name], { env });
  let out = ''; child.stdout.on('data', (c) => (out += c)); child.stderr.on('data', (c) => (out += c));
  child.on('exit', (status) => resolve({ status, out })); child.stdin.end(input);
});

test('desk-passcode refuses a name that is not a person on the user list', async () => {
  const { env, dir } = board(); const file = join(dir, 'board', 'passcodes.json');
  for (const name of ['bogus', 'manager']) {
    const r = await passcode(name, env, 'long enough passcode\nlong enough passcode\n');
    assert.notEqual(r.status, 0, name);
    assert.ok(!existsSync(file) || !(name in JSON.parse(readFileSync(file, 'utf8'))), name);
  }
  const ok = await passcode('owner', env, 'long enough passcode\nlong enough passcode\n');
  assert.equal(ok.status, 0, ok.out);
  assert.ok('owner' in JSON.parse(readFileSync(file, 'utf8')));
});

test('desk-passcode says so and stops when the input ends before the second answer', async () => {
  const { env } = board();
  const r = await passcode('owner', env, 'long enough passcode');                // no newline, no second line
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /no passcode given/);
});

test('the example config names allowedHosts, empty by default, and the README says what it is', () => {
  const root = join(SRC, '..');
  const example = JSON.parse(readFileSync(join(root, 'config.example.json'), 'utf8'));
  assert.deepEqual([example.host, example.allowedHosts], ['127.0.0.1', []]);
  assert.match(readFileSync(join(root, 'README.md'), 'utf8'), /`allowedHosts`[^\n]*127\.0\.0\.1/);
});

test('the server loads the transition table from the example config, with config.json rows on top', async (t) => {
  const { env, dir } = board();
  const cfg = JSON.parse(readFileSync(env.DESK_CONFIG, 'utf8')); cfg.port = 0;
  cfg.transitions = [{ from: 'building', to: 'paused', label: 'My pause', prompt: 'mine' }];
  writeFileSync(env.DESK_CONFIG, JSON.stringify(cfg));
  const child = spawn(process.execPath, ['--no-warnings', join(SRC, 'server.mjs')], { env: { ...env, DESK_PORT: '0' } }); t.after(() => child.kill());
  let out = ''; child.stdout.on('data', (c) => (out += c)); child.stderr.on('data', (c) => (out += c));
  await new Promise((resolve) => { const timer = setTimeout(resolve, 5000); child.stdout.on('data', () => { if (/Dev-orch on/.test(out)) { clearTimeout(timer); resolve(); } }); });
  assert.match(out, /transitions: \d+ rows/, out);
  const n = Number(/transitions: (\d+) rows/.exec(out)[1]);
  const example = JSON.parse(readFileSync(join(SRC, '..', 'config.example.json'), 'utf8')).transitions;
  assert.ok(example.length >= 5 && example.some((r) => r.from === 'building' && r.to === 'paused'));
  assert.equal(n, example.length); // the building to paused row is replaced, not added
  assert.match(out, /My pause/);
});
