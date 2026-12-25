// WFR-T1 [sev:high] every GitHub job runs on our own server.
// Owner words (2026-12-25): "I just got a mail from GitHub saying that I have used 1800 minutes ... we want to optimize the
// runtime on Git. Please implement this."
// §1 the rule itself: which jobs it refuses. §2 the workflows of this repo pass it. §3 the test job starts once for a change.
// §4 a test file that never ends is stopped and counted as failed (25 Dec: one held the full run for 2 hours).
// §5 not more files at once than the box has cores (25 Dec: 23 files on 6 cores, throttled 61% of the time; checks on time failed).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '.github', 'workflows');
const bare = (l) => l.replace(/(^|\s)#.*$/, '').trimEnd();
// Plain reading on purpose, no YAML library: a job is a key two spaces in under "jobs:". Each job needs its own runs-on
// that names self-hosted as a fixed word on the same line; anything else (a list below, a group, an expression, another
// workflow called with uses) is refused, because it cannot be read here for sure.
export function paidJobs(text) {
  const lines = text.split('\n').map(bare).filter(Boolean); const at = lines.findIndex((l) => /^jobs:\s*$/.test(l)); if (at < 0) return ['no jobs block'];
  const jobs = new Map(); let job = null;
  for (const l of lines.slice(at + 1)) {
    if (/^\S/.test(l)) break; const head = /^ {2}(\S[^:]*):/.exec(l); if (head) { job = head[1]; jobs.set(job, []); if (/\{/.test(l)) jobs.get(job).push(l); continue; }
    const on = /^ {4}runs-on:(.*)$/.exec(l); if (on && job) jobs.get(job).push(on[1].trim());
  }
  const own = (v) => /^\[[^\]$]*\]$/.test(v) && v.slice(1, -1).split(',').map((x) => x.trim().replace(/^['"]|['"]$/g, '')).includes('self-hosted');
  return jobs.size ? [...jobs].filter(([, on]) => on.length !== 1 || !own(on[0])).map(([name]) => name) : ['no job'];
}
const job = (line, more = '') => `name: x\non:\n  push:\njobs:\n  a:\n${line}\n    steps:\n      - run: echo runs-on\n${more}`;

test('WFR-T1 §1 a job on our own server passes', () => {
  assert.deepEqual(paidJobs(job('    runs-on: [self-hosted, dev-desk]')), []);
  assert.deepEqual(paidJobs(job('    runs-on: ["self-hosted", other] # ours')), []);
});
for (const [name, line] of [['a GitHub machine', '    runs-on: ubuntu-latest'], ['a list without the word', '    runs-on: [ubuntu-latest]'], ['the word only in a comment', '    runs-on: ubuntu-latest # self-hosted'],
  ['a name that only looks like it', '    runs-on: [not-self-hosted]'], ['an expression', '    runs-on: ${{ matrix.os }}'], ['an expression in a list', '    runs-on: [self-hosted, "${{ inputs.x }}"]'],
  ['no runs-on', '    timeout-minutes: 5'], ['another workflow', '    uses: ./.github/workflows/other.yml'], ['a list below', '    runs-on:\n      - self-hosted']]) {
  test(`WFR-T1 §1 refused: ${name}`, () => assert.deepEqual(paidJobs(job(line)), ['a']));
}
test('WFR-T1 §1 the second job is read too, and a file without jobs is refused', () => {
  assert.deepEqual(paidJobs(job('    runs-on: [self-hosted]', '  b:\n    runs-on: macos-latest\n')), ['b']);
  assert.deepEqual(paidJobs('name: x\n'), ['no jobs block']);
});
const files = readdirSync(DIR).filter((f) => /\.ya?ml$/.test(f));
test('WFR-T1 §2 there is a workflow, and each job of each one runs on our own server', () => {
  assert.ok(files.includes('test.yml'));
  assert.deepEqual(Object.fromEntries(files.map((f) => [f, paidJobs(readFileSync(join(DIR, f), 'utf8'))])), Object.fromEntries(files.map((f) => [f, []])));
});
test('WFR-T1 §3 a push to a feature branch starts nothing by itself, and a newer push stops the older run', () => {
  const y = readFileSync(join(DIR, 'test.yml'), 'utf8').split('\n').map(bare).join('\n');
  assert.match(y, /\n {2}push:\n {4}branches: \[main\]\n/); assert.match(y, /\n {2}pull_request:/); assert.match(y, /\n {2}cancel-in-progress: true\n/); assert.match(y, /\n {4}timeout-minutes: \d+\n/);
});
test('WFR-T1 §4 npm test gives a file at most 20 minutes, less than the job has', () => {
  const run = JSON.parse(readFileSync(join(DIR, '..', '..', 'package.json'), 'utf8')).scripts.test; const ms = Number(/ --test-timeout=(\d+) /.exec(run)?.[1]);
  const job = Number(/timeout-minutes: (\d+)/.exec(readFileSync(join(DIR, 'test.yml'), 'utf8'))[1]) * 60000;
  assert.ok(ms >= 60000 && ms <= 1200000 && ms < job, `${ms} ms of ${job} ms`);
});
test('WFR-T1 §5 npm test runs not more files at once than the box has cores', () => {
  const root = join(DIR, '..', '..'); const n = Number(/ --test-concurrency=(\d+) /.exec(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts.test)?.[1]);
  const cores = Number(/DESK_CI_CPUS:-(\d+)/.exec(readFileSync(join(root, 'scripts', 'ci-test.sh'), 'utf8'))[1]); assert.ok(n >= 1 && n <= cores, `${n} files on ${cores} cores`);
});
