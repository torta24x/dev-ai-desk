// DCI-T10..T13 (T-0112 plan 3.5): the ci-run wrapper, driven only through its command line, as a person or a hook
// would: `node bin/ci-run.mjs --dir <temp> [--kind] [--name] [--ticket] -- <command…>`. What is observed: the
// command's own stdout/stderr/exit as they come out of the wrapper, and the run folder it writes (run.json
// validated by src/ci-schema.mjs normaliseRecord, log.txt). The fake commands are the .sh files in
// test/fixtures/ci-run (shell only: npm test runs every .js/.mjs under test/). CI_RUNS_DIR is never set and every
// run takes --dir on a mkdtemp folder; the real ~/code/my-ops/ci-runs is checked untouched at the end.
//
// Mutations, one per id (tried on a throwaway worktree of 722e053; y = the tests went red):
//   DCI-T10: n (planned: write stdout as a decoded string = the \377 byte assertion goes red).
//   DCI-T11: y, exit forced to 0/1 = 5 tests red; y, process.kill(pid) instead of the group (-pid) = 2 signal tests red
//            (the builder's WIP had exactly this bug; these tests caught it).
//   DCI-T12: n (planned: write run.json only at the end = the mid-run "gate:two running" read goes red).
//   DCI-T13: y, run.json written in place instead of tmp + rename = the looping reader saw a torn file.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, statSync, existsSync, writeFileSync, realpathSync, mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir, homedir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normaliseRecord } from '../src/ci-schema.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BIN = join(ROOT, 'bin', 'ci-run.mjs');
const FIX = join(ROOT, 'test', 'fixtures', 'ci-run');
const REAL_RUNS = join(homedir(), 'code', 'my-ops', 'ci-runs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Budgets below are relative to the wrapper's own 500 ms post-exit grace (bin/ci-run.mjs GRACE_MS), counted from the
// moment the test SEES the command's leader gone, so slow process start-up under load does not count against them.
const GRACE_MS = 500;
const AFTER_EXIT_MS = 3 * GRACE_MS + 1000; // grace, the SIGKILL, the pipe drop, plus the test's 20 ms polling


// The real runs folder before any test: its entry list, or null when it does not exist (tolerated).
const listing = (d) => { try { return readdirSync(d).sort(); } catch { return null; } };
const realBefore = listing(REAL_RUNS);

// A clean env: nothing from this agent's own shell (CLAUDE_*, AI_AGENT, GIT_*, DESK_TICKET, CI_RUN*) leaks in.
function cleanEnv(extra = {}) {
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, USER: 'tester', LANG: 'C.UTF-8' };
  return { ...env, ...extra };
}

const tmp = (p) => mkdtempSync(join(tmpdir(), `ci-run-${p}-`));
const pids = new Set(); // every fake-command pid we learn, killed at the end if a red test left one running
after(() => { for (const p of pids) { try { process.kill(p, 'SIGKILL'); } catch {} } });

// Start the wrapper. Returns the child and a promise of { code, signal, stdout, stderr } (Buffers).
function run({ dir, args = [], cmd, cwd = ROOT, env = cleanEnv() }) {
  const child = spawn(process.execPath, [BIN, ...(dir ? ['--dir', dir] : []), ...args, '--', ...cmd], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const out = []; const err = [];
  child.stdout.on('data', (b) => out.push(b));
  child.stderr.on('data', (b) => err.push(b));
  const done = new Promise((resolve) => child.on('close', (code, signal) => resolve({ code, signal, stdout: Buffer.concat(out), stderr: Buffer.concat(err) })));
  return { child, done };
}

async function waitFor(fn, ms = 5000, what = 'condition') {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out waiting for ${what}`);
    await sleep(20);
  }
}

// The single run folder in a runs dir.
function runFolder(dir) {
  const names = readdirSync(dir);
  assert.equal(names.length, 1, `one run folder expected in ${dir}, found ${names.join(', ')}`);
  return { id: names[0], path: join(dir, names[0]) };
}
// run.json of that folder, validated by the contract module; fails the test when it is not a valid v1 record.
function record(dir) {
  const f = runFolder(dir);
  const text = readFileSync(join(f.path, 'run.json'), 'utf8');
  const n = normaliseRecord(text, { folder: f.id });
  assert.ok(n.ok, `run.json is not a valid v1 record: ${n.why}`);
  return { ...f, record: n.record, raw: JSON.parse(text) };
}
// Mid-run read: null while run.json is absent or (torn) unreadable, else the normalised record.
function peek(dir) {
  let names; try { names = readdirSync(dir); } catch { return null; }
  if (names.length !== 1) return null;
  let text; try { text = readFileSync(join(dir, names[0], 'run.json'), 'utf8'); } catch { return null; }
  const n = normaliseRecord(text, { folder: names[0] });
  return n.ok ? n.record : null;
}
const steps = (rec) => { assert.equal(rec.jobs.length, 1, 'a wrapped run is one job'); return rec.jobs[0].steps; };
const pidsFrom = async (file) => {
  const text = await waitFor(() => { try { const t = readFileSync(file, 'utf8'); return t.split('\n').filter(Boolean).length === 2 && t; } catch { return null; } }, 5000, 'the fake command to write its pids');
  const list = text.split('\n').filter(Boolean).map(Number);
  list.forEach((p) => pids.add(p));
  return list;
};
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
// Field 22 (start time) of /proc/<pid>/stat, read after the LAST ')' (comm may hold spaces and brackets).
const procStart = (pid) => { const s = readFileSync(`/proc/${pid}/stat`, 'utf8'); return Number(s.slice(s.lastIndexOf(')') + 2).split(' ')[19]); };

// A throwaway git repo named demo-repo on branch feature/x, so repo, branch and sha have known answers.
function gitRepo() {
  const parent = tmp('git');
  const dir = join(parent, 'demo-repo');
  mkdirSync(dir);
  const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, env: cleanEnv(), stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
  g('init', '-q');
  g('checkout', '-q', '-b', 'feature/x'); // git here is older than init -b
  writeFileSync(join(dir, 'a.txt'), 'a\n');
  g('add', 'a.txt');
  g('commit', '-q', '-m', 'one');
  return { dir, sha: g('rev-parse', 'HEAD') };
}

const PASS_STDOUT = Buffer.concat([Buffer.from('alpha\ncafé \u001b[31mred\u001b[0m '), Buffer.from([0xff]), Buffer.from('\nno newline at end')]);
const PASS_STDERR = Buffer.from('to-stderr\n');

test('DCI-T10 passing command: valid v1 run.json, log.txt equals the output, byte-exact passthrough, exit 0, starter from env, modes 0700/0600', async () => {
  const dir = tmp('t10');
  const repo = gitRepo();
  const script = join(FIX, 'pass.sh');
  const env = cleanEnv({ CLAUDE_CODE_SESSION_ID: 'sess-1234', AI_AGENT: 'test T-0112: W2 wrapper', DESK_TICKET: 'T-0112' });
  const { child, done } = run({ dir, cmd: ['sh', script, 'some-long-argument-to-push-the-command-text-past-eighty-characters'], cwd: repo.dir, env });

  // While it runs: state running, pid = the wrapper's own, pidStart = field 22 of its /proc stat.
  const mid = await waitFor(() => peek(dir), 5000, 'run.json at start');
  assert.equal(mid.state, 'running');
  assert.equal(mid.pid, child.pid);
  assert.equal(mid.pidStart, procStart(child.pid));
  assert.equal(mid.endedAt, null);

  const r = await done;
  assert.equal(r.code, 0);
  assert.deepEqual(r.stdout, PASS_STDOUT, 'stdout passes through byte for byte');
  assert.deepEqual(r.stderr, PASS_STDERR, 'stderr passes through byte for byte');

  const { id, path, record: rec, raw } = record(dir);
  assert.equal(raw.schema, 1);
  assert.match(id, new RegExp(`^gate-\\d{8}-\\d{6}-${child.pid}$`), 'id = <kind>-<YYYYMMDD-HHMMSS>-<pid>');
  assert.equal(rec.kind, 'gate', 'a command naming no known runner is kind gate');
  assert.equal(rec.state, 'passed');
  assert.equal(rec.exit, 0);
  assert.ok(rec.command.includes(script), 'command holds the command text');
  assert.ok(rec.name.length <= 80 && rec.command.length > 80 && rec.command.startsWith(rec.name), 'name defaults to the command text cut at 80');
  assert.equal(rec.repo, 'demo-repo');
  assert.equal(rec.branch, 'feature/x');
  assert.equal(rec.sha, repo.sha);
  assert.equal(realpathSync(rec.cwd), realpathSync(repo.dir));
  assert.deepEqual(rec.starter, { via: 'agent', user: 'tester', session: 'sess-1234', agent: 'test T-0112: W2 wrapper', ticket: 'T-0112' });
  assert.ok(Date.parse(rec.endedAt) >= Date.parse(rec.startedAt));
  assert.ok(Date.parse(rec.endedAt) - Date.parse(rec.startedAt) >= 250, 'start and end are wall-clock times around the 0.3 s sleep');
  assert.equal(rec.jobs[0].log, 'log.txt');
  assert.deepEqual(rec.jobs[0].steps, [], 'no marker lines = no steps, one job holding the whole log');

  assert.deepEqual(readFileSync(join(path, 'log.txt')), Buffer.concat([PASS_STDOUT, PASS_STDERR]), 'log.txt holds the output unchanged');
  assert.equal(statSync(path).mode & 0o777, 0o700, 'run folder 0700');
  assert.equal(statSync(join(path, 'run.json')).mode & 0o777, 0o600, 'run.json 0600');
  assert.equal(statSync(join(path, 'log.txt')).mode & 0o777, 0o600, 'log.txt 0600');
  assert.ok(!existsSync(join(path, 'run.json.tmp')), 'no temp file left behind');
});

test('DCI-T10 starter: no Claude env and no TTY = cron; --kind, --name and --ticket win over the guesses', async () => {
  const dir = tmp('t10b');
  const { done } = run({ dir, args: ['--kind', 'preflight', '--name', 'my gate', '--ticket', 'T-0042'], cmd: ['sh', join(FIX, 'exit3.sh')] });
  const r = await done;
  assert.equal(r.code, 3);
  const { id, record: rec } = record(dir);
  assert.match(id, /^preflight-\d{8}-\d{6}-\d+$/);
  assert.equal(rec.kind, 'preflight');
  assert.equal(rec.name, 'my gate');
  assert.equal(rec.starter.via, 'cron');
  assert.equal(rec.starter.user, 'tester');
  assert.equal(rec.starter.session, null);
  assert.equal(rec.starter.ticket, 'T-0042');
});

test('DCI-T11 exit 3 passes through and the run is failed', async () => {
  const dir = tmp('t11');
  const r = await run({ dir, cmd: ['sh', join(FIX, 'exit3.sh')] }).done;
  assert.equal(r.code, 3);
  assert.equal(r.stdout.toString(), 'about to fail\n');
  const { record: rec } = record(dir);
  assert.equal(rec.state, 'failed');
  assert.equal(rec.exit, 3);
  assert.ok(rec.endedAt);
});

test('DCI-T11 SIGTERM to the wrapper = cancelled, the whole process group gone, exit 143', async () => {
  const dir = tmp('t11b');
  const pidFile = join(tmp('t11b-pids'), 'pids');
  const { child, done } = run({ dir, cmd: ['sh', join(FIX, 'term.sh'), pidFile] });
  const [shPid, sleepPid] = await pidsFrom(pidFile);
  await waitFor(() => peek(dir), 5000, 'run.json at start');
  child.kill('SIGTERM');
  const r = await Promise.race([done, sleep(5000).then(() => assert.fail('wrapper did not exit within 5 s of SIGTERM'))]);
  assert.equal(r.code, 143, 'exit = 128 + 15');
  await waitFor(() => !alive(shPid) && !alive(sleepPid), 2000, 'the command and its background child to be gone');
  const { record: rec } = record(dir);
  assert.equal(rec.state, 'cancelled');
  assert.ok(rec.endedAt);
});

test('DCI-T11 a command that ignores SIGTERM keeps running; a second signal kills the group', async () => {
  const dir = tmp('t11c');
  const pidFile = join(tmp('t11c-pids'), 'pids');
  const { child, done } = run({ dir, cmd: ['sh', join(FIX, 'ignore-term.sh'), pidFile] });
  const [shPid, sleepPid] = await pidsFrom(pidFile);
  await waitFor(() => peek(dir), 5000, 'run.json at start');
  child.kill('SIGTERM');
  await sleep(300);
  assert.equal(child.exitCode, null, 'the wrapper does not leave before its command does');
  assert.ok(alive(shPid), 'the command ignored the forwarded SIGTERM');
  child.kill('SIGTERM');
  const r = await Promise.race([done, sleep(5000).then(() => assert.fail('wrapper did not exit within 5 s of the second signal'))]);
  // 128 + 9 (the command died of SIGKILL) or 128 + 15 (the signal the wrapper got): the plan says "signal = 128 + n".
  assert.ok([137, 143].includes(r.code), `exit ${r.code} is 137 or 143`);
  await waitFor(() => !alive(shPid) && !alive(sleepPid), 2000, 'SIGKILL to reach the whole group, the TERM-proof sleep too');
  assert.equal(record(dir).record.state, 'cancelled');
});

test('DCI-T11 runs dir not writable: the command still runs, output and exit code unchanged, one line on stderr', async () => {
  const base = tmp('t11d');
  writeFileSync(join(base, 'plain-file'), 'not a folder\n');
  const dir = join(base, 'plain-file', 'runs'); // a path under a regular file can never be created
  const r = await run({ dir, cmd: ['sh', join(FIX, 'exit3.sh')] }).done;
  assert.equal(r.code, 3);
  assert.equal(r.stdout.toString(), 'about to fail\n');
  const lines = r.stderr.toString().split('\n').filter(Boolean);
  assert.equal(lines.length, 1, `exactly one stderr line about the recording, got: ${r.stderr.toString()}`);
});

test('DCI-T12 prepush-shaped output: steps with states, times and byte offsets, readable while running', async () => {
  const dir = tmp('t12a');
  const { done } = run({ dir, cmd: ['sh', join(FIX, 'prepush.sh')] });
  const mid = await waitFor(() => {
    const rec = peek(dir);
    const s = rec && rec.jobs[0].steps;
    return s && s.find((x) => x.name === 'gate:two' && x.state === 'running') && rec;
  }, 5000, 'run.json to show gate:two running');
  assert.equal(mid.state, 'running');
  assert.equal(mid.kind, 'prepush', 'kind guessed from prepush.sh');
  assert.equal(mid.jobs[0].steps.find((x) => x.name === 'gate:one').state, 'passed', 'gate:one already passed while gate:two runs');

  const r = await done;
  assert.equal(r.code, 1);
  const { path, record: rec } = record(dir);
  assert.equal(rec.state, 'failed');
  const s = steps(rec);
  assert.deepEqual(s.map((x) => [x.name, x.state]), [['gate:one', 'passed'], ['gate:two', 'failed'], ['gate:three', 'passed']]);
  assert.ok(s[0].seconds >= 0.15 && s[0].seconds < 3, `gate:one took about 0.2 s, got ${s[0].seconds}`);
  assert.ok(s[1].seconds >= 0.25 && s[1].seconds < 3, `gate:two took about 0.3 s, got ${s[1].seconds}`);
  const log = readFileSync(join(path, 'log.txt'));
  const cut = (x) => log.subarray(x.logFrom, x.logTo).toString();
  assert.equal(cut(s[0]), '── gate:one … ok\n');
  assert.equal(cut(s[1]), '── gate:two … RED\nError: boom\n    at line2\n', 'a RED step keeps its tail lines, up to the next marker');
  assert.equal(cut(s[2]), '── gate:three … ok\n');
});

test('DCI-T12 preflight-shaped output: PASS, FAIL and SKIP (why) steps, readable while running', async () => {
  const dir = tmp('t12b');
  const { done } = run({ dir, cmd: ['sh', join(FIX, 'preflight.sh')] });
  const mid = await waitFor(() => {
    const rec = peek(dir);
    return rec && rec.jobs[0].steps.find((x) => x.name === 'lint' && x.state === 'running') && rec;
  }, 5000, 'run.json to show lint running');
  assert.equal(mid.kind, 'preflight', 'kind guessed from preflight.sh');
  assert.equal(mid.jobs[0].steps.find((x) => x.name === 'install').state, 'passed');

  const r = await done;
  assert.equal(r.code, 1);
  const { path, record: rec } = record(dir);
  const s = steps(rec);
  assert.deepEqual(s.map((x) => [x.name, x.state]), [['install', 'passed'], ['lint', 'failed'], ['e2e', 'skipped']]);
  assert.equal(s[2].why, '--only');
  assert.ok(s[1].seconds >= 0.25 && s[1].seconds < 3, `lint took about 0.3 s, got ${s[1].seconds}`);
  const log = readFileSync(join(path, 'log.txt'));
  assert.equal(log.subarray(s[0].logFrom, s[0].logTo).toString(), '  → install              PASS  0.2s\n');
  assert.equal(log.subarray(s[1].logFrom, s[1].logTo).toString(), '  → lint                 FAIL  0.3s\n');
});

test('DCI-T12 generic == and ::group:: lines are steps; the last one takes the exit', async () => {
  const dir = tmp('t12c');
  const r = await run({ dir, cmd: ['sh', join(FIX, 'generic.sh')] }).done;
  assert.equal(r.code, 0);
  const { path, record: rec } = record(dir);
  assert.equal(rec.kind, 'gate');
  assert.equal(rec.state, 'passed');
  const s = steps(rec);
  assert.deepEqual(s.map((x) => [x.name, x.state]), [['one (10:00:00)', 'passed'], ['two', 'passed'], ['three', 'passed']]);
  assert.ok(s[0].seconds >= 0.15 && s[0].seconds < 3, `one took about 0.2 s, got ${s[0].seconds}`);
  const log = readFileSync(join(path, 'log.txt')).toString();
  assert.equal(log.slice(s[0].logFrom, s[0].logTo), '== one (10:00:00)\ninside one\n');
});

test('DCI-T13 atomic rewrite: a reader looping on run.json during a run never sees invalid JSON', async () => {
  const dir = tmp('t13');
  const { done } = run({ dir, cmd: ['sh', join(FIX, 'many.sh')] });
  let finished = false; let reads = 0; const bad = [];
  done.then(() => { finished = true; });
  while (!finished) {
    const names = listing(dir) ?? [];
    if (names.length === 1) {
      let text = null;
      try { text = await readFile(join(dir, names[0], 'run.json'), 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      if (text !== null) {
        reads++;
        const n = normaliseRecord(text, { folder: names[0] });
        if (!n.ok) bad.push(`${n.why}: ${text.slice(0, 80)}`);
      }
    }
    await new Promise((r) => setImmediate(r));
  }
  const r = await done;
  assert.equal(r.code, 0);
  assert.ok(reads > 20, `the reader got ${reads} reads in`);
  assert.deepEqual(bad, [], 'every read was a valid v1 record');
  const { path, record: rec } = record(dir);
  assert.equal(steps(rec).length, 40);
  assert.deepEqual(readdirSync(path).sort(), ['log.txt', 'run.json'], 'no run.json.tmp left behind');
});

test('DCI-T13 two wrappers started in the same second get different ids', async () => {
  const dir = tmp('t13b');
  const a = run({ dir, cmd: ['sh', join(FIX, 'exit3.sh')] });
  const b = run({ dir, cmd: ['sh', join(FIX, 'exit3.sh')] });
  const [ra, rb] = await Promise.all([a.done, b.done]);
  assert.equal(ra.code, 3); assert.equal(rb.code, 3);
  const names = readdirSync(dir).sort();
  assert.equal(names.length, 2, 'two run folders');
  assert.deepEqual(names.map((n) => n.split('-').pop()).sort(), [String(a.child.pid), String(b.child.pid)].sort(), 'each id ends with its own wrapper pid');
  for (const n of names) assert.ok(normaliseRecord(readFileSync(join(dir, n, 'run.json'), 'utf8'), { folder: n }).ok);
});

// Security review of 835ec6a: argv went raw into run.json `name` and `command`, and the CI API serves both.
// Each planted value below must be gone from the whole run.json (any field, note or step name), the run still valid.
const ARGV_SECRETS = [
  ['--token=ghp_' + 'A'.repeat(30), 'ghp_' + 'A'.repeat(30)],
  ['Authorization: Bearer abcdefghijklmnop1234', 'abcdefghijklmnop1234'],
  ['password=hunter2-planted', 'hunter2-planted'],
  ['https://deploy-user:pw-planted-9@host.example/repo.git', 'pw-planted-9'],
  ['eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJwbGFudGVkIn0.c2lnbmF0dXJlLXBsYW50ZWQ', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJwbGFudGVkIn0'],
  ['aws_secret_access_key=wJalrXUtnFEMI-planted-K7MDENG', 'wJalrXUtnFEMI-planted-K7MDENG'],
];

test('DCI-T10 secrets in argv never reach run.json: name and command are redacted, the run still validates', async () => {
  for (const [arg, secret] of ARGV_SECRETS) {
    const dir = tmp('t10-secret');
    // The secret first, so it sits inside the 80-character default name as well as in command.
    const r = await run({ dir, cmd: ['sh', join(FIX, 'exit3.sh'), arg, 'tail-arg'] }).done;
    assert.equal(r.code, 3, `${arg}: the command still runs and its exit comes through`);
    const { path, record: rec } = record(dir); // fails here when the redacted record is not valid v1
    const text = readFileSync(join(path, 'run.json'), 'utf8');
    assert.ok(!text.includes(secret), `${arg}: run.json holds the secret: ${text.slice(0, 300)}`);
    assert.ok(!rec.name.includes(secret) && !rec.command.includes(secret), `${arg}: name or command holds the secret`);
    assert.ok(rec.command.includes('tail-arg'), `${arg}: the rest of the command is kept`);
  }
});

// Review N4: `ci-run … | head -1` closes the wrapper's stdout; an EPIPE must not kill it (the exit code and the
// record would be lost while the detached command group runs on).
test('DCI-T11 EPIPE on the wrapper\'s own stdout: it keeps logging and exits with the command\'s code', async () => {
  const dir = tmp('t11f');
  const { child, done } = run({ dir, cmd: ['sh', join(FIX, 'epipe.sh')] });
  child.stdout.once('data', () => child.stdout.destroy()); // the reader goes away after the first line
  const r = await Promise.race([done, sleep(10000).then(() => assert.fail('wrapper did not exit within 10 s'))]);
  assert.equal(r.code, 3, `exit ${r.code} (signal ${r.signal}) is the command's 3`);
  const { path, record: rec } = record(dir);
  assert.equal(rec.state, 'failed');
  assert.equal(rec.exit, 3);
  assert.ok(rec.endedAt);
  const log = readFileSync(join(path, 'log.txt'), 'utf8');
  assert.ok(log.startsWith('first\n') && log.includes('later line 199\n'), 'log.txt holds the output written after stdout closed');
});

// Review N3: cancelled means the wrapper itself was signalled. A command killed from outside (SIGKILL, OOM) failed.
test('DCI-T11 a command SIGKILLed by someone else is failed with exit 137, not cancelled', async () => {
  const dir = tmp('t11g');
  const pidFile = join(tmp('t11g-pids'), 'pids');
  const { done } = run({ dir, cmd: ['sh', join(FIX, 'killed.sh'), pidFile] });
  const [pid] = await pidsFrom(pidFile);
  await waitFor(() => peek(dir), 5000, 'run.json at start');
  process.kill(pid, 'SIGKILL');
  const r = await Promise.race([done, sleep(5000).then(() => assert.fail('wrapper did not exit within 5 s of its command dying'))]);
  assert.equal(r.code, 137, 'exit = 128 + 9');
  const { record: rec } = record(dir);
  assert.equal(rec.state, 'failed', 'the wrapper got no signal, so the run failed');
  assert.equal(rec.exit, 137);
});

// Review round 3 L1: a child of the group that keeps the stdout pipe open must not hold the wrapper past its
// command's own exit; the leftover group is SIGKILLed as on cancel (README).
test('DCI-T11 a background child holding the pipe: the wrapper ends about 1 s after its command, leftovers killed', async () => {
  const dir = tmp('t11h');
  const pidFile = join(tmp('t11h-pids'), 'pids');
  const { done } = run({ dir, cmd: ['sh', join(FIX, 'bg-holder.sh'), pidFile] });
  let ended = null; done.then(() => { ended = Date.now(); });
  const [shPid, sleepPid] = await pidsFrom(pidFile);
  await waitFor(() => !alive(shPid), 10000, 'the command itself to exit');
  const leaderGone = Date.now();
  await waitFor(() => ended, 10000, 'the wrapper to exit while a child still holds the pipe');
  assert.ok(ended - leaderGone < AFTER_EXIT_MS, `wrapper took ${ended - leaderGone} ms after its command exited (budget ${AFTER_EXIT_MS})`);
  const r = await done;
  assert.equal(r.code, 0, 'the command\'s own exit code is kept');
  assert.equal(r.stdout.toString(), 'hi\n');
  const { record: rec } = record(dir);
  assert.equal(rec.state, 'passed');
  assert.equal(rec.exit, 0);
  assert.ok(rec.endedAt, 'the record is ended');
  await waitFor(() => !alive(sleepPid), 2000, 'the leftover background child to be killed with the group');
});

// Review round 3 nit: a spawn that throws at once (empty command name) or fails to start (not found, not
// executable) must still leave a valid, failed record and a shell-style exit code, never a ReferenceError.
test('DCI-T11 a command that cannot start: valid failed run.json, exit 127 (not found, empty name) or 126 (not executable)', async () => {
  const noExec = join(tmp('t11i-noexec'), 'not-executable.sh');
  writeFileSync(noExec, '#!/bin/sh\necho never\n', { mode: 0o644 });
  const cases = [
    ['', 127, 'spawn throws synchronously on an empty command name'],
    ['definitely-not-a-command-t0112', 127, 'ENOENT'],
    [noExec, 126, 'EACCES'],
  ];
  for (const [cmd, want, what] of cases) {
    const dir = tmp('t11i');
    const r = await Promise.race([run({ dir, cmd: [cmd] }).done, sleep(5000).then(() => assert.fail(`${what}: wrapper did not exit`))]);
    const err = r.stderr.toString();
    assert.ok(!/ReferenceError|TypeError|at .*ci-run\.mjs/.test(err), `${what}: the wrapper crashed: ${err}`);
    assert.equal(r.code, want, `${what}: exit ${r.code}, stderr: ${err}`);
    const { record: rec } = record(dir);
    assert.equal(rec.state, 'failed', what);
    assert.equal(rec.exit, want, what);
    assert.ok(rec.endedAt, what);
  }
});

// Round 5 (adversarial pass on 2dac4a9): a tool word and its secret flag value in DIFFERENT argv entries. Per-argument
// filtering never sees them together. The password must be gone from the whole run.json; the tool name and the
// arguments that are not secret stay readable. `echo` runs them harmlessly.
const PW = 'hunterPW12345';
const ACROSS_ARGS = [
  [['curl', '-u', `admin:${PW}`, 'https://h'], ['curl', 'https://h']],
  [['sshpass', '-p', PW, 'ssh', 'h'], ['sshpass', 'ssh']],
  [['mysql', `-p${PW}`, 'db'], ['mysql', 'db']],
  [['redis-cli', '-a', PW, 'ping'], ['redis-cli', 'ping']],
  [['docker', 'login', '-u', 'me', '-p', PW, 'registry.example'], ['docker', 'login', 'registry.example']],
  [['curl', '-H', 'Authorization:', `Bearer ${PW}abcdefgh`, 'https://h'], ['curl', 'https://h']],
  [['curl', '-H', 'Authorization:', 'Bearer', `${PW}abcdefgh`, 'https://h'], ['curl', 'https://h']],
  [['deploy', '--db-pass', PW, 'tail-arg'], ['deploy', '--db-pass', 'tail-arg']],
];

test('DCI-T10 round 5: a secret in the argument AFTER its tool word or flag never reaches run.json', async () => {
  for (const [argv, keep] of ACROSS_ARGS) {
    const what = argv.join(' ');
    const dir = tmp('t10-across');
    const r = await run({ dir, cmd: ['echo', ...argv] }).done;
    assert.equal(r.code, 0, `${what}: the command still runs`);
    assert.equal(r.stdout.toString(), `${argv.join(' ')}\n`, `${what}: the command gets its arguments unchanged`);
    const { path, record: rec } = record(dir); // fails when the filtered record is not valid v1
    const text = readFileSync(join(path, 'run.json'), 'utf8');
    assert.ok(!text.includes(PW), `${what}: run.json holds the password: name=${rec.name} command=${rec.command}`);
    for (const k of keep) assert.ok(rec.command.includes(k), `${what}: '${k}' was hidden too: ${rec.command}`);
  }
});

test('DCI-T11 cancel: after a signal the group is SIGKILLed once the leader exits (README), nothing outlives the wrapper', async () => {
  const dir = tmp('t11e');
  const pidFile = join(tmp('t11e-pids'), 'pids');
  const { child, done } = run({ dir, cmd: ['sh', join(FIX, 'leader-exits.sh'), pidFile] });
  let ended = null; done.then(() => { ended = Date.now(); });
  const [shPid, sleepPid] = await pidsFrom(pidFile); // written only after the leader's exit trap is set
  await waitFor(() => peek(dir), 5000, 'run.json at start');
  child.kill('SIGTERM'); // ONE signal: the leader exits on it, its TERM-proof sleep does not
  await waitFor(() => !alive(shPid), 10000, 'the leader to exit on the forwarded SIGTERM');
  const leaderGone = Date.now();
  await waitFor(() => ended, 10000, 'the wrapper to exit');
  assert.ok(ended - leaderGone < AFTER_EXIT_MS, `wrapper took ${ended - leaderGone} ms after its leader exited (budget ${AFTER_EXIT_MS})`);
  await waitFor(() => !alive(sleepPid), 2000, 'the TERM-proof background sleep to be SIGKILLed with the group');
  assert.equal(record(dir).record.state, 'cancelled');
});

test('DCI-T10..T13 nothing was written to the real ~/code/my-ops/ci-runs', () => {
  assert.deepEqual(listing(REAL_RUNS), realBefore, `${basename(REAL_RUNS)} unchanged (absent counts as unchanged)`);
});
