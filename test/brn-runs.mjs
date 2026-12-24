// Shared, no test in here (T-0235, 2026-12-24): the runs of a branch in their real file formats and real gh answers, with made-up names, for BRN-T66 to T78.
//   Files: a3Log, a4Log, replayReport, stampFile. gh: ghRun, ghAttempt, ghJobs, RATE. The table of cases of plan 3.3: CASES (caseOf(id)).
//   Page side: tick(), runsOf(), LEDGER: Run objects as GET /api/branches sends them (plan 3.1, 3.2).
//   Server side: runsRig(t) = the scratch project of mergedRig (real git) with a preflight folder, a replay folder and a fake gh; serve(t, g) = the desk server on it.
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBranchEvents } from '../src/branch-events.mjs';
import { makeRun } from '../src/branch-read.mjs';
import { openBranches } from '../src/branches.mjs';
import { mergedRig } from './brn-every.mjs';

export const MIN = 60_000; export const H = 60 * MIN; export const iso = (ms) => new Date(ms).toISOString();
export const LEDGER_NAME = 'feature/2026-12-20-harbour-ledger'; export const LEDGER_SHA = '9c41d07e5b2a4f6c8d0e1a3b5c7d9e0f1a2b3c4d'; export const HUB = 'https://github.com/example-org/harbour';
export const OLDER_SHA = '4be2a9107c3d5e6f8a9b0c1d2e3f4a5b6c7d8e9f'; export const DEAD_PID = 99_999_999; // above every pid Linux gives

// ---- files of one local proof ----
const RULE = '═'.repeat(78); const row = (name, word, s) => `  → ${name.padEnd(20)} ${word}  ${s}s`;
// vitest: 'pass' | 'fail' | 'skip'; blocking: the other gates that are red; end: 'verdict' | 'sigterm' | 'none' (still running, or killed without a word) | 'late' (vitest has said its word, the gates after it still run).
// notRun: gates that a PASS says were not run; tail: lines that a wrapper wrote after the verdict.
export function a3Log({ sha = LEDGER_SHA, vitest = 'pass', blocking = [], seconds = 612.5, end = 'verdict', pad = 0, notRun = 0, tail = [] } = {}) {
  const head = ['', '> made-up@0.0.0 preflight /srv/made-up/harbour', `> node scripts/preflight.mjs --ref ${sha}`, '', '', 'preflight — every CI gate, one report.', '', `  content : commit ${sha.slice(0, 8)} (--ref ${sha}) — clean checkout, nothing local applied.`, `  sha     : ${sha}`, '  docker  : available', '  mode    : full', '',
    row('install', 'PASS', 2.4), row('lint', 'PASS', 506.2), row('typecheck', 'PASS', 95.9), row('gate:test-ids', 'PASS', 0.9), row('gate:test-pair', blocking.includes('gate:test-pair') ? 'FAIL' : 'PASS', 0.7), ...blocking.filter((g) => g !== 'gate:test-pair').map((g) => row(g, 'FAIL', 1.1))];
  if (end === 'none') return `${head.join('\n')}\n  → vitest               `; // vitest prints nothing for over an hour: the line stays open
  if (end === 'sigterm') return `${head.join('\n')}\n  → vitest               \npreflight: SIGTERM — tearing down\n`;
  if (end === 'late') return `${head.join('\n')}\n${row('vitest', vitest === 'fail' ? 'FAIL' : 'PASS', 3868.2)}\n  → image                `;
  const bad = [...blocking, ...(vitest === 'fail' ? ['vitest'] : [])]; const skip = vitest === 'skip';
  const list = [...head, skip ? '  → vitest               SKIP (--fast)  0.0s' : row('vitest', vitest === 'fail' ? 'FAIL' : 'PASS', 3868.2), row('image', skip ? 'SKIP (--fast)' : 'PASS', skip ? '0.0' : 142.9), '  → e2e                  SKIP (ADVISORY in ci.yml and needs the whole stack — pass --e2e to run it)  0.0s', '  → ci-drift             FAIL  0.0s', '',
    ...Array.from({ length: Math.ceil(pad / 80) }, (_, i) => `   made-up output line ${String(i).padStart(6, '0')} ${'.'.repeat(50)}`), RULE];
  if (bad.length) list.push(`  PREFLIGHT: FAIL — ${bad.length} blocking gate(s): ${bad.join(', ')}`, `  Push this and CI goes red for exactly these reasons.  (${seconds}s)`, '  (1 advisory failure(s) reported above — red in the CI UI, not a blocker.)', RULE, '', ' ELIFECYCLE  Command failed with exit code 1.');
  else if (skip) list.push('  DID NOT RUN — 3 gate(s). These are NOT passes:', '    · vitest, image, e2e', `  PREFLIGHT: PASS — with 3 gate(s) NOT RUN (listed above).  (${seconds}s)`, RULE);
  else if (notRun) list.push(`  DID NOT RUN — ${notRun} gate(s). These are NOT passes:`, '    · e2e, made-up-gate', `  PREFLIGHT: PASS — with ${notRun} gate(s) NOT RUN (listed above).  (${seconds}s)`, RULE);
  else list.push(`  PREFLIGHT: PASS  (${seconds}s)`, RULE);
  return `${[...list, ...tail].join('\n')}\n`;
}
// kind: 'pass' | 'fail' | 'docker' (no test ran at all) | 'none' (still running)
export function a4Log(kind = 'pass', { pad = 0, start = '12:48:05', seconds = 51.63 } = {}) {
  const much = 'x'.repeat(pad); if (kind === 'docker') return 'docker: Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?\n\nRun \'docker run --help\' for more information\n';
  const head = `${much}\n RUN  v3.0.0 /srv/made-up/harbour\n\n ✓ apps/web/src/harbour/hb-t01-ledger.test.ts (14 tests) 1500ms\n`; if (kind === 'none') return head;
  return `${head}\n${kind === 'fail' ? ' Test Files  2 failed | 12 passed (14)\n      Tests  8 failed | 1170 passed | 1 skipped (1179)' : ' Test Files  6 passed (6)\n      Tests  77 passed (77)'}\n   Start at  ${start}\n   Duration  ${seconds}s (transform 5.37s, setup 413ms)\n`;
}
export const JOBS = ['checks', ...[1, 2, 3, 4].map((k) => `test shard ${k}/4`), 'docs-gates', 'test', 'image', ...[1, 2, 3, 4].map((k) => `e2e shard ${k}/4`), 'e2e', 'e2e-cad-dispatch', 'nuke-proof'];
// jobs: { 'e2e shard 1/4': 'green' }; the other jobs of the workflow are skipped, as `ci:replay --job` writes them. result undefined = from the jobs; null = no verdict yet.
export function replayReport({ stamp = '20261220-064824', sha = LEDGER_SHA, branch = LEDGER_NAME, jobs = {}, result, startedAt, endedAt, stamped = false } = {}) {
  const words = Object.values(jobs); const verdict = result !== undefined ? result : words.includes('red') ? 'red' : words.includes('interrupted') ? 'interrupted' : 'green';
  return { stamp, sha, branch, workflow: '.github/workflows/ci.yml', event: 'push', startedAt: iso(startedAt), endedAt: verdict === null ? null : iso(endedAt), result: verdict, stamped, executed: Object.keys(jobs),
    jobs: JOBS.map((job) => (job in jobs ? { job, timeoutMinutes: 45, result: jobs[job], seconds: 60, log: `${job}.log`, steps: [] } : { job, result: 'skipped', why: 'not asked for', seconds: 0, steps: [] })) };
}
export const stampFile = ({ sha = LEDGER_SHA, branch = LEDGER_NAME, stamp = '20261220-064824', endedAt }) => ({ sha, branch, stamp, endedAt: iso(endedAt), jobs: ['checks', 'test', 'image', 'e2e', 'nuke-proof'].map((job) => ({ job, result: 'green' })), report: '/srv/made-up/report.json' });

// ---- answers of gh ----
export const ghRun = ({ id = 70_000_000_001, attempt = 1, conclusion = 'success', status = 'completed', sha = LEDGER_SHA, branch = LEDGER_NAME, name = 'ci', from, to, hub = HUB, ...more } = {}) => ({ attempt, conclusion: status === 'completed' ? conclusion : '', createdAt: iso(from), databaseId: id, event: 'push', headBranch: branch, headSha: sha, startedAt: iso(from), status, updatedAt: iso(to ?? from), workflowName: name, url: `${hub}/actions/runs/${id}`, ...more });
export const ghAttempt = ({ id = 70_000_000_001, attempt = 1, conclusion = 'failure', status = 'completed', sha = LEDGER_SHA, from, to, hub = HUB, ...more } = {}) => ({ id, conclusion, status, run_attempt: attempt, run_started_at: iso(from), updated_at: iso(to), head_sha: sha, html_url: `${hub}/actions/runs/${id}`, ...more });
export const ghJobs = (failed = [], passed = ['checks']) => ({ total_count: failed.length + passed.length, jobs: [...failed.map((name) => ({ name, conclusion: 'failure' })), ...passed.map((name) => ({ name, conclusion: 'success' }))] });
export const rateAnswer = (remaining = 4998) => ({ resources: { core: { limit: 5000, remaining, reset: 1_766_600_000 } } });

// ---- Run objects for the page (plan 3.1): what the row holds; `full` adds what the events and run answers add ----
const PAGE_NOW = 1_766_600_000_000;
export const tick = ({ kind = 'ci', sha8 = LEDGER_SHA.slice(0, 8), head = true, result = 'passed', at = PAGE_NOW - H, startedAt = at === null ? null : at - 40 * MIN, n = 1, of = Math.max(1, n), id = 70_000_000_001, k = 1, name, failed, full = false, ...more } = {}) => ({
  key: kind === 'ci' ? `ci:${id}:${n}` : `proof:${sha8}:${k}`, kind, sha8, head, result, at, startedAt, n: kind === 'ci' ? n : 1, of: kind === 'ci' ? of : 1, id: kind === 'ci' ? id : null, name: name ?? (kind === 'ci' ? 'ci' : 'Local proof'), failed: failed !== undefined ? failed : kind === 'ci' ? null : result === 'failed' ? 1 : 0,
  ...(full ? { sha: sha8 === LEDGER_SHA.slice(0, 8) ? LEDGER_SHA : sha8.padEnd(40, '0'), ms: Number.isFinite(at) && Number.isFinite(startedAt) ? at - startedAt : null, url: kind === 'ci' ? `${HUB}/actions/runs/${id}` : null, ...(kind === 'proof' ? { parts: [], missing: [] } : {}), reds: null, source: kind === 'ci' ? 'gh' : 'files' } : {}), ...more });
export const runsOf = ({ proof = [], ci = [], more = {}, moreBad = {}, known = {} } = {}) => ({ proof, ci, more: { proof: 0, ci: 0, ...more }, moreBad: { proof: 0, ci: 0, ...moreBad }, known: { proof: 'files', ci: 'kept', ...known } });
// The filled example of plan 3.2: attempt 1 failed, 2 not read, 3 runs; one partial local proof.
export const LEDGER = () => runsOf({ proof: [tick({ kind: 'proof', result: 'partial', at: 1_766_553_329_000, startedAt: 1_766_550_000_000 })],
  ci: [tick({ result: 'failed', at: 1_766_570_000_000, startedAt: 1_766_560_000_000, n: 1, of: 3 }), tick({ result: 'unread', at: null, n: 2, of: 3 }), tick({ result: 'running', at: 1_766_590_000_000, startedAt: 1_766_590_000_000, n: 3, of: 3 })] });

// ---- the cases of plan 3.3 ----
// steps = results in END order, [from, to] as clock times of one made-up day (26:10 = 02:10 the next day). expect = the ticks, k = 1, 2, ...
//   own: the parts of this run with their result; from: { part: number of the run it is carried from }; missing: names ('e2e' = one or more e2e shards, 'Unit tests' also as its shards).
export const e2e = (...ks) => ks.map((k) => `e2e shard ${k}/4`); const shards = (...ks) => ks.map((k) => `test shard ${k}/4`); const all = (ids, v) => Object.fromEntries(ids.map((x) => [x, v]));
export const clock = (s) => { const [h, m] = s.split(':').map(Number); return (h * 60 + m) * MIN; };
const A3 = (from, to, o = {}) => ({ file: 'a3', from, to, o }); const A4 = (at, kind = 'pass') => ({ file: 'a4', from: at, to: at, kind });
const REP = (from, to, jobs, o = {}) => ({ file: 'report', from, to, jobs: typeof jobs === 'string' ? { [jobs]: 'green' } : jobs, ...o });
const E = (k, from, to, word = 'green') => REP(from, to, { [`e2e shard ${k}/4`]: word }); const T = (k, from, to, word = 'green') => REP(from, to, { [`test shard ${k}/4`]: word });
const G = 'Gates'; const U = 'Unit tests'; const C = 'Changed tests'; const ok = 'passed';
const E2E = () => [E(1, '06:48', '07:38'), E(2, '06:49', '07:39'), E(3, '06:50', '07:40'), E(4, '06:51', '07:41')];
const CASE1 = [A4('06:52'), ...E2E(), A3('06:47', '08:05', { vitest: 'fail' }), T(1, '08:08', '08:46'), T(2, '08:09', '08:47'), T(3, '08:10', '08:48'), T(4, '08:11', '08:49')];
const RUN1 = { result: 'failed', reds: ['vitest'], own: { [C]: ok, ...all(e2e(1, 2, 3, 4), ok), [G]: ok, [U]: 'failed' }, from: {} };
const RUN2 = { result: 'passed', reds: [], own: { [U]: ok }, from: { [G]: 1, ...all(e2e(1, 2, 3, 4), 1) }, missing: [] };
const CASE4 = [A4('13:32'), E(1, '13:30', '14:37'), E(2, '13:31', '14:41'), E(3, '13:32', '14:54'), E(4, '13:33', '14:55', 'red'), A3('13:29', '15:10')];
const RUN4 = { result: 'failed', reds: ['e2e shard 4/4'], own: { [C]: ok, [G]: ok, [U]: ok, ...all(e2e(1, 2, 3), ok), 'e2e shard 4/4': 'failed' }, from: {} };
const CARRY4 = { [G]: 1, [U]: 1, ...all(e2e(1, 2, 3), 1) };
export const CASES = [
  { id: '1', what: 'a3 red by vitest, then the test shards alone', steps: CASE1, expect: [RUN1, RUN2] },
  { id: '2', what: 'one report of one test shard', steps: [T(3, '06:00', '06:50')], expect: [{ result: 'partial', reds: [], missing: [G, U, ...e2e(1, 2, 3, 4)], from: {} }] },
  { id: '3', what: 'a shard green, two hours later red', steps: [E(1, '06:00', '06:50'), E(1, '08:50', '09:40', 'red')], expect: [{ result: 'partial', reds: [], own: { 'e2e shard 1/4': ok } }, { result: 'failed', reds: ['e2e shard 1/4'], own: { 'e2e shard 1/4': 'failed' }, from: {} }] },
  { id: '4', what: 'the red shard run again and interrupted', steps: [...CASE4, E(4, '15:36', '15:39', 'interrupted')], expect: [RUN4, { result: 'stopped', reds: [], own: { 'e2e shard 4/4': 'stopped' }, from: CARRY4 }] },
  { id: '4b', what: 'the red shard run again, green', steps: [...CASE4, E(4, '15:36', '16:20')], expect: [RUN4, { result: 'passed', reds: [], own: { 'e2e shard 4/4': ok }, from: CARRY4, missing: [] }] },
  { id: '4c', what: 'two parts red, only one run again', steps: [...CASE4.slice(0, 5), A3('13:29', '15:10', { vitest: 'fail' }), E(4, '15:36', '16:20')],
    expect: [{ result: 'failed', reds: ['e2e shard 4/4', 'vitest'], own: { ...RUN4.own, [U]: 'failed' }, from: {} }, { result: 'partial', reds: [], own: { 'e2e shard 4/4': ok }, from: { [G]: 1, ...all(e2e(1, 2, 3), 1) }, missing: [U], words: ['Unit tests: failed in run 1, not run again'] }] },
  { id: '5', what: 'a report with no verdict and a dead runner', steps: [REP('02:31', '02:40', { 'e2e shard 1/4': null }, { result: null, last: 'dead' })], readAt: '05:45', expect: [{ result: 'stopped', reds: [] }] },
  { id: '6', what: 'a3 without vitest and an interrupted report', steps: [A3('06:00', '06:10', { vitest: 'skip' }), E(1, '06:12', '06:20', 'interrupted')], expect: [{ result: 'stopped', reds: [], own: { [G]: ok, 'e2e shard 1/4': 'stopped' } }] },
  { id: '7', what: 'a3 --fast only', steps: [A3('06:00', '06:10', { vitest: 'skip' })], expect: [{ result: 'partial', reds: [], own: { [G]: ok }, missing: [U, 'e2e'] }] },
  { id: '8', what: 'a3 red by two gates', steps: [A3('06:00', '07:18', { vitest: 'fail', blocking: ['gate:test-pair'] })], expect: [{ result: 'failed', reds: ['gate:test-pair', 'vitest'], own: { [G]: 'failed', [U]: 'failed' } }] },
  { id: '9', what: 'a whole green replay with its stamp', steps: [REP('06:00', '08:00', all(JOBS, 'green'), { stamped: true })], expect: [{ result: 'passed', reds: [], missing: [] }] },
  { id: '10', what: 'a3 stopped by SIGTERM', steps: [A3('06:00', '06:20', { end: 'sigterm' })], expect: [{ result: 'stopped', reds: [], own: { [G]: 'stopped' } }] },
  { id: '11', what: 'a4 that never reached a test', steps: [A4('06:20', 'docker'), A3('06:00', '06:25')], readAt: '09:40', expect: [{ result: 'partial', reds: [], own: { [G]: ok, [U]: ok, [C]: 'unread' }, missing: ['e2e'] }] },
  { id: '12', what: 'a4 with red files', steps: [A4('06:20', 'fail')], expect: [{ result: 'failed', reds: ['Changed tests: 2 files failed'], own: { [C]: 'failed' } }] },
  { id: '13', what: 'after a passed run one more red shard', steps: [...CASE1, E(2, '08:50', '08:59', 'red')], expect: [RUN1, RUN2, { result: 'failed', reds: ['e2e shard 2/4'], own: { 'e2e shard 2/4': 'failed' } }] },
  { id: '14', what: 'a green stamp alone', steps: [{ file: 'green', from: '06:00', to: '08:00' }], expect: [{ result: 'passed', reds: [], source: 'stamp', missing: [] }] },
  { id: '15', what: 'a second a3 that overlaps the first', steps: [E(1, '06:48', '07:40'), A3('06:47', '08:05'), A3('07:50', '08:20')], fed: true, expect: [{ own: { 'e2e shard 1/4': ok, [G]: ok, [U]: ok }, result: 'partial', missing: e2e(2, 3, 4) }, { own: { [G]: ok, [U]: ok }, result: 'partial', from: { 'e2e shard 1/4': 1 }, missing: e2e(2, 3, 4) }] },
];
export const caseOf = (id) => { const x = CASES.find((y) => y.id === id); assert.ok(x, `case ${id}`); return x; };
// The steps of the cases 16 to 21, which are fed one read at a time.
export const FED = { CASE1, RUN1, RUN2, A3, A4, E, T, REP };

// ---- the scratch project ----
// g.tip(name) = a pushed branch with one commit; g.at(clock) = its time on the made-up day; g.feed(sha, step) writes the file of a step; g.readAt(clock) = one round of the desk at that time.
export function runsRig(t, { repo = {}, conf = {}, tickets = [] } = {}) {
  const g = mergedRig(t, { repo: { proof: true, ...repo } }); const day = g.T0 + H; g.tickets = tickets; g.day = day;
  g.preflight = join(g.top, 'preflight'); g.replays = join(g.top, 'replays'); g.replayHome = join(g.top, 'replay-home'); for (const d of [g.preflight, g.replays, join(g.replayHome, 'green'), join(g.replayHome, 'tried')]) mkdirSync(d, { recursive: true });
  // gh: g.runs = the list; g.attempts['id/n'] and g.jobs['id/n'] = its answers, an Error = that failure, nothing = not there (404); g.rest = what is left; g.calls = each call.
  Object.assign(g, { runs: [], attempts: {}, jobs: {}, rest: 4998, calls: [], hubDown: new Set() }); const real = makeRun();
  const no = (word) => Object.assign(new Error('made-up failure'), { code: 1, stderr: `HTTP 502 for ${word} from person@example.com` });
  const gh = (args) => {
    const line = args.join(' '); const get = (flag) => args.find((a) => a.startsWith(`${flag}=`))?.slice(flag.length + 1) ?? (args.includes(flag) ? args[args.indexOf(flag) + 1] : null); const note = (kind, more = {}) => { g.calls.push({ kind, line, at: g.now, ...more }); if (g.hubDown.has(kind)) throw no(kind); };
    if (args[0] === 'run') { const branch = get('--branch'), workflow = get('--workflow'), limit = Number(get('--limit') ?? 20); note(branch ? 'branch list' : 'list', { workflow }); const fields = String(get('--json') ?? '').split(',');
      return JSON.stringify(g.runs.filter((x) => (!branch || x.headBranch === branch) && (!workflow || x.workflowName === workflow)).slice(0, limit).map((x) => Object.fromEntries(fields.filter((f) => f in x).map((f) => [f, x[f]])))); }
    if (args.includes('rate_limit')) { note('rate'); return typeof g.rest === 'string' ? g.rest : JSON.stringify(rateAnswer(g.rest)); }
    const m = /repos\/([^/\s]+\/[^/\s]+)\/actions\/runs\/(\d+)\/attempts\/(\d+)(\/jobs)?/.exec(line);
    if (m) { const key = `${m[2]}/${m[3]}`, kind = m[4] ? 'jobs' : 'attempt'; note(kind, { key, slug: m[1] }); const v = (m[4] ? g.jobs : g.attempts)[key]; if (v instanceof Error) throw v; if (v === undefined) throw Object.assign(new Error('made-up failure'), { code: 1, stderr: `gh: Not Found (HTTP 404) for ${key}` }); return typeof v === 'string' ? v : JSON.stringify(v); }
    note('graphql'); return JSON.stringify({ data: { rateLimit: { cost: 1, remaining: 4000, resetAt: iso(g.now + H) }, repository: { open: { totalCount: g.open.length, nodes: g.open }, done: { nodes: g.done } } } });
  };
  const run = async (file, args, o) => {
    if (/gh$/.test(file)) { if (g.down.has('gh')) throw no('gh'); return gh(args); }
    if (file === 'ssh') { if (g.down.has('ssh')) throw no('ssh'); return `${g.live}\n`; }
    if (args[0] === 'ls-remote') { if (g.down.has('remote')) throw no('remote'); return [...g.heads].map(([b, s]) => `${s}\trefs/heads/${b}\n`).join(''); }
    return real(file, args, o);
  };
  g.config = () => ({ users: ['owner1', 'guest1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {}, branches: { enabled: true, replayHome: g.replayHome, preflightDir: g.preflight, replayRoots: [g.replays], repos: [g.repo], ...conf } });
  g.start = () => { const config = g.config(); g.b = openBranches({ config, example: {}, dataDir: join(g.top, 'data'), home: join(g.top, 'home'), env: { PATH: process.env.PATH }, tickets: () => g.tickets, now: () => g.now, run }); g.events = openBranchEvents({ branches: g.b, config, home: join(g.top, 'home'), env: { PATH: process.env.PATH }, run, now: () => g.now }); };
  g.tip = (name = LEDGER_NAME, n = 1) => g.work(name, 2 * H, n);
  g.at = (c) => day + (typeof c === 'string' ? clock(c) : c);
  g.put2 = (path, body, at) => { writeFileSync(path, typeof body === 'string' ? body : JSON.stringify(body, null, 1)); utimesSync(path, at / 1000, at / 1000); return path; };
  let stamps = 0;
  g.feed = (sha, s) => { // the report of a step keeps its own name, so a later step with the same `stamp` replaces it
    const to = g.at(s.to), from = g.at(s.from), sha8 = sha.slice(0, 8);
    if (s.file === 'a3') return g.put2(join(g.preflight, `${sha8}-a3.log`), a3Log({ sha, seconds: (to - from) / 1000, ...s.o }), to);
    if (s.file === 'a4') return g.put2(join(g.preflight, `${sha8}-a4.log`), a4Log(s.kind, { start: `${new Date(to).toISOString().slice(11, 19)}`, seconds: 50 + (to / MIN) % 97 }), to); // two runs never have the same start
    if (s.file === 'green') return g.put2(join(g.replayHome, 'green', `${sha}.json`), stampFile({ sha, endedAt: to }), to);
    const stamp = s.stamp ?? `20261220-${String(100_001 + stamps++).slice(-6)}`; const path = g.put2(join(g.replays, `replay-${stamp}.json`), replayReport({ stamp, sha, jobs: s.jobs, result: s.result, startedAt: from, endedAt: to, stamped: s.stamped }), to);
    if (s.last) g.last(path, s.last === 'dead' ? DEAD_PID : process.pid); return path;
  };
  g.last = (path, pid) => writeFileSync(join(g.replayHome, 'last.json'), JSON.stringify({ json: path, pid }));
  g.remove = (path) => rmSync(path, { force: true });
  const read = g.read; g.readAt = (c) => { const want = g.at(c); return read(Math.max(want - g.now, 2 * MIN + 1000)); }; // the runs are read every two minutes
  g.id = (name = LEDGER_NAME) => { const r = g.row(name); assert.ok(r, `a row of ${name}`); return r.id; };
  g.full = async (name = LEDGER_NAME) => { const v = await g.events.events(g.id(name)); assert.ok(v?.runs, 'the events answer has runs'); return v.runs; };
  g.start(); return g;
}
// The desk server on the rig. get(path, user) -> { status, json, text }; publicMode = the listener where guest1 is a guest.
export async function serve(t, g, { publicMode = false } = {}) {
  const { openStore } = await import('../src/store.mjs'); const { createDeskServer } = await import('../src/server.mjs'); const { openPasscodes } = await import('../src/auth.mjs'); const PASS = 'correct horse battery';
  let passcodes = null; if (publicMode) { passcodes = openPasscodes(join(g.top, 'passcodes.json')); for (const u of ['owner1', 'guest1']) passcodes.set(u, PASS); }
  const server = createDeskServer(openStore(':memory:', g.config()), { publicMode, passcodes, branches: g.b }); await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); t.after(() => { server.closeAllConnections(); server.close(); }); const base = `http://127.0.0.1:${server.address().port}`; const jar = {};
  return async (path, user = 'owner1') => {
    const headers = {}; if (publicMode) { if (!jar[user]) { const l = await fetch(`${base}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user, passcode: PASS }) }); jar[user] = l.headers.get('set-cookie').split(';')[0]; } headers.cookie = jar[user]; } else headers['x-desk-user'] = user;
    const r = await fetch(base + path, { headers, redirect: 'manual' }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* no JSON */ } return { status: r.status, json, text };
  };
}
