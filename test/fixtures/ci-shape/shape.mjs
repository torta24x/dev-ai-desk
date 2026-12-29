// The contract of T-0329 (plan section 3, rulings R1 to R22): one run, job and step shape for a local and a GitHub run.
// Both writers and their tests read this file. Everything in it is made up: project acme/harbour, made-up people, commits and numbers.
// All times are ISO text. null = "this source does not record it"; never zero, never passed.
import { stagesOf } from '../../../src/ci-schema.mjs';

export const NOW = Date.parse('2026-12-28T12:00:00Z');
const MIN = 60_000;
const at = (min) => new Date(NOW - min * MIN).toISOString();
export const SHA = Object.freeze({ red: 'a1b2c3d4e5f60718293a4b5c6d7e8f9001122334', live: 'b2c3d4e5f60718293a4b5c6d7e8f900112233445', green: 'c3d4e5f60718293a4b5c6d7e8f90011223344556', other: 'd4e5f60718293a4b5c6d7e8f9001122334455667' });
export const HUB = 'https://github.com/acme/harbour';

// ---- the keys: a mapper answers exactly these, for both sources ----
export const ROW_KEYS = Object.freeze(['id', 'origin', 'source', 'repo', 'workflow', 'title', 'number', 'attempt', 'attempts', 'event', 'branch', 'sha', 'actor', 'pr', 'state',
  'startedAt', 'endedAt', 'seconds', 'approx', 'url', 'ticketKey', 'kind', 'name', 'starter', 'stamps', 'note', 'stages']);
export const RUN_ONLY_KEYS = Object.freeze(['jobs', 'total', 'jobsWhy', 'twin', 'attemptIds', 'logs', 'timings']); // the run answer: ROW_KEYS and these; jobsWhy = why the jobs of a GitHub run were not read (limit, hour, or one word)
export const MACHINE_KEYS = Object.freeze(['command', 'cwd', 'host', 'pid', 'pidStart']); // null for GitHub, left out for everybody on the public address
export const JOB_KEYS = Object.freeze(['key', 'name', 'group', 'shard', 'state', 'startedAt', 'endedAt', 'seconds', 'approx', 'expected', 'log', 'logSize', 'why', 'note', 'url', 'steps']);
export const STEP_KEYS = Object.freeze(['index', 'name', 'state', 'seconds', 'startedAt', 'exit', 'why', 'logFrom', 'logTo']);
export const STATES = Object.freeze(['queued', 'running', 'passed', 'failed', 'cancelled', 'skipped', 'unknown']); // of a run, in both sources
export const ANY_STATE = Object.freeze([...STATES, 'pending', 'warned']); // of a run, a job or a step: each has a word and an icon

// ---- builders ----
const TIMINGS = Object.freeze({ listMs: 10000, runMs: 5000, tailMs: 2000 });
const secs = (a, b) => (a && b ? (Date.parse(b) - Date.parse(a)) / 1000 : null);
const base = { title: null, number: null, attempt: 1, attempts: 1, event: null, branch: null, sha: null, actor: null, pr: null, startedAt: null, endedAt: null, seconds: null, approx: false, url: null,
  ticketKey: null, kind: null, name: null, starter: null, stamps: null, note: null, stages: [] };
const ordered = (r) => Object.fromEntries(ROW_KEYS.map((k) => [k, r[k]]));
const local = (o) => ordered({ ...base, origin: 'local', source: 'qserver', repo: 'harbour', workflow: 'ci', kind: 'replay', name: 'ci:replay', title: o.name ?? 'ci:replay', seconds: secs(o.startedAt, o.endedAt),
  starter: { via: 'shell', user: 'keeper', session: null, agent: null, ticket: null }, stamps: { green: false, tried: false }, ...o });
const github = ({ runId, project = 'harbour', attempt = 1, ...o }) => ordered({ ...base, id: `gh-${project}-${runId}-${attempt}`, origin: 'github', source: 'github', repo: project, workflow: 'ci', attempt, attempts: attempt,
  seconds: secs(o.startedAt, o.endedAt), approx: true, url: `https://github.com/acme/${project}/actions/runs/${runId}`, ...o });
const job = (o) => Object.fromEntries(JOB_KEYS.map((k) => [k, { shard: null, group: o.name, seconds: secs(o.startedAt, o.endedAt), approx: false, expected: false, log: null, logSize: null, why: null, note: null, url: null, startedAt: null, endedAt: null, steps: [], ...o }[k]]));
const step = (index, name, state, seconds = null, o = {}) => ({ index, name, state, seconds, startedAt: null, exit: null, why: null, logFrom: null, logTo: null, ...o });

// ---- one failed run of the same commit in each source ----
const L_JOBS = [
  job({ key: 'checks', name: 'checks', state: 'passed', startedAt: at(200), endedAt: at(190), log: 'checks.log', logSize: 4000, steps: [step(0, 'pnpm lint', 'passed', 500, { exit: 0, logFrom: 10, logTo: 900 })] }),
  job({ key: 'test-shard-1-2', name: 'test shard 1/2', group: 'test', shard: { index: 1, total: 2 }, state: 'passed', startedAt: at(190), endedAt: at(180), log: 'test-shard-1-2.log', logSize: 4000, steps: [step(0, 'vitest run --shard 1/2', 'passed', 600, { exit: 0, logFrom: 10, logTo: 900 })] }),
  job({ key: 'test-shard-2-2', name: 'test shard 2/2', group: 'test', shard: { index: 2, total: 2 }, state: 'failed', startedAt: at(190), endedAt: at(170), log: 'test-shard-2-2.log', logSize: 4000, steps: [
    step(0, 'pnpm install', 'passed', 60, { exit: 0, logFrom: 10, logTo: 200 }), step(1, 'vitest run --shard 2/2', 'failed', 1100, { exit: 1, why: 'exit 1', logFrom: 200, logTo: 1900 }), step(2, 'upload the report', 'skipped', null, { why: 'a previous step failed' })] }),
];
const G_JOB = (id) => `${HUB}/actions/runs/7001/job/${id}`;
const G_JOBS = [
  job({ key: 'j9001', name: 'checks', state: 'passed', startedAt: at(160), endedAt: at(150), log: 'j9001.log', url: G_JOB(9001), steps: [step(1, 'Set up job', 'passed', 3, { startedAt: at(160) }), step(2, 'pnpm lint', 'passed', 590, { startedAt: at(159) }), step(3, 'Complete job', 'passed', 1, { startedAt: at(150) })] }),
  job({ key: 'j9002', name: 'test shard 1/2', group: 'test', shard: { index: 1, total: 2 }, state: 'passed', startedAt: at(150), endedAt: at(140), log: 'j9002.log', url: G_JOB(9002), steps: [step(1, 'Set up job', 'passed', 3, { startedAt: at(150) }), step(2, 'vitest run --shard 1/2', 'passed', 590, { startedAt: at(149) })] }),
  job({ key: 'j9003', name: 'test shard 2/2', group: 'test', shard: { index: 2, total: 2 }, state: 'failed', startedAt: at(150), endedAt: at(130), log: 'j9003.log', url: G_JOB(9003), steps: [
    step(1, 'Set up job', 'passed', 60, { startedAt: at(150) }), step(2, 'vitest run --shard 2/2', 'failed', 1100, { startedAt: at(149) }), step(3, 'upload the report', 'skipped')] }),
];
const BRANCH = 'feature/2026-12-28-berth-ledger-shows-the-late-fee';
const ROWS = {
  localLive: local({ id: 'replay-20261228-115500', title: 'Tide table reads the new gauge', event: 'push', branch: 'dev', sha: SHA.live, actor: 'builder', state: 'running', startedAt: at(5), seconds: 300,
    starter: { via: 'agent', user: 'keeper', session: 'abcd1234', agent: 'builder', ticket: 'T-0007' }, ticketKey: 'T-0007' }),
  githubLive: github({ runId: 7005, number: 505, title: 'Tide table reads the new gauge', event: 'push', branch: 'dev', sha: SHA.live, actor: 'harbour-master', state: 'running', startedAt: at(4), seconds: 240 }),
  githubRed: github({ runId: 7001, attempt: 2, number: 501, title: 'Late fee: count whole days', event: 'pull_request', branch: BRANCH, sha: SHA.red, actor: 'harbour-master', pr: { number: 41, url: `${HUB}/pull/41` },
    state: 'failed', startedAt: at(160), endedAt: at(130), ticketKey: 'T-0008' }),
  localRed: local({ id: 'replay-20261228-084000', title: 'Late fee: count whole days', event: 'push', branch: BRANCH, sha: SHA.red, state: 'failed', startedAt: at(200), endedAt: at(170), pr: { number: 41, url: `${HUB}/pull/41` },
    actor: 'T-0008', ticketKey: 'T-0008', starter: { via: 'shell', user: 'keeper', session: null, agent: null, ticket: 'T-0008' }, stamps: { green: false, tried: true } }),
  githubSchedule: github({ runId: 7002, number: 77, workflow: 'nightly checks', title: 'nightly checks', event: 'schedule', branch: 'main', sha: SHA.green, actor: 'harbour-master', state: 'passed', startedAt: at(600), endedAt: at(570) }),
  localNightly: local({ id: 'nightly-20261228-0100', kind: 'nightly', name: 'dev-nightly', workflow: 'dev-nightly', title: 'dev-nightly', event: 'schedule', branch: 'dev', actor: 'cron', state: 'passed', startedAt: at(660), endedAt: at(610),
    starter: { via: 'cron', user: null, session: null, agent: null, ticket: null }, stamps: null }),
  localGate: local({ id: 'gate-20261227-101500-50020', kind: 'gate', name: 'pnpm preflight', workflow: 'gate', title: 'pnpm preflight', repo: 'lantern', branch: 'dev', state: 'passed', startedAt: at(1545), endedAt: at(1540), stamps: null }),
  githubCancelled: github({ runId: 7003, number: 502, title: 'Quay map: smaller tiles', event: 'workflow_dispatch', branch: 'feature/quay-map', sha: SHA.other, actor: 'deck-hand', state: 'cancelled', startedAt: at(1700), endedAt: at(1690) }),
  githubSkipped: github({ runId: 7004, number: 12, workflow: 'auto merge', title: 'auto merge', event: 'workflow_run', branch: 'feature/quay-map', sha: SHA.other, state: 'skipped', startedAt: at(1701), endedAt: at(1701) }),
  githubUnknown: github({ runId: 8001, project: 'lantern', number: 3, title: null, state: 'unknown', startedAt: at(1800) }),
  localMarkup: local({ id: 'gate-20261226-101500-50021', kind: 'other', name: '<img src=x onerror=1>', workflow: 'other', title: '<img src=x onerror=1>', branch: '"><img src=x onerror=window.__y=1>', state: 'failed', startedAt: at(2900), endedAt: at(2899), stamps: null }),
};
ROWS.localRed.stages = stagesOf(L_JOBS).map((s) => ({ group: s.group, state: s.state, seconds: s.seconds, shards: s.shards.length, expected: s.expected }));

// ---- GET /api/ci/runs ----
const facet = (rows, key) => { const n = new Map(); for (const r of rows) if (r[key] != null) n.set(r[key], (n.get(r[key]) ?? 0) + 1); return [...n].map(([value, k]) => ({ value, n: k })).sort((a, b) => b.n - a.n || (a.value < b.value ? -1 : 1)); };
const runsIn = Object.values(ROWS);
export const GITHUB = Object.freeze({ // the `github` key of the list answer, one for each state of the line (plan 4.5)
  ok: { state: 'ok', readAt: at(2), why: null, left: 4600, used: 40, perHour: 300, next: at(-0.5) },
  reading: { state: 'reading', readAt: null, why: null, left: null, used: 0, perHour: 300, next: null },
  slow: { state: 'slow', readAt: at(4), why: null, left: 1640, used: 90, perHour: 300, next: at(-1) },
  low: { state: 'paused', readAt: at(25), why: 'limit', left: 900, used: 90, perHour: 300, next: at(-30) },
  spent: { state: 'paused', readAt: at(25), why: 'hour', left: 3000, used: 300, perHour: 300, next: at(-30) },
  failed: { state: 'failed', readAt: at(25), why: 'timeout', left: 4600, used: 40, perHour: 300, next: at(-2) },
  off: { state: 'off' }, // nothing else is said; a guest's answer has no `github` key at all
});
export const LIST = { at: at(0), days: 14, load: [3.2, 4.1, 5], threads: 24, loadLimit: 18, running: 2, queued: 0, skipped: 0, logs: true, timings: TIMINGS, runs: runsIn,
  counts: { all: runsIn.length, local: runsIn.filter((r) => r.origin === 'local').length, github: runsIn.filter((r) => r.origin === 'github').length }, more: { local: 0, github: 0 },
  facets: { workflows: facet(runsIn, 'workflow'), repos: facet(runsIn, 'repo'), events: facet(runsIn, 'event'), branches: facet(runsIn, 'branch'), actors: facet(runsIn, 'actor') }, github: GITHUB.ok };
// The same list on a day with more runs than one page of each source holds.
export const LIST_MORE = { ...LIST, counts: { all: 724, local: 181, github: 543 }, more: { local: 0, github: 343 } };

// ---- GET /api/ci/runs/<id> ----
const run = (row, jobs, o = {}) => ({ ...row, jobs, stages: stagesOf(jobs), total: null, jobsWhy: null, twin: null, attemptIds: [row.id], logs: true, timings: TIMINGS, command: null, cwd: null, host: null, pid: null, pidStart: null, ...o });
export const RUN_LOCAL = run(ROWS.localRed, L_JOBS, { command: 'pnpm ci:replay', cwd: '~/harbour', host: 'made-up-box', pid: 4242, pidStart: 1, twin: { id: ROWS.githubRed.id, origin: 'github', state: 'failed' } });
export const RUN_GITHUB = run({ ...ROWS.githubRed, approx: false }, G_JOBS, { total: 3, twin: { id: ROWS.localRed.id, origin: 'local', state: 'failed' }, attemptIds: ['gh-harbour-7001-1', 'gh-harbour-7001-2'] });
// Its older attempt: an id of its own; `attempts` still says how many there are.
export const RUN_GITHUB_OLD = run({ ...ROWS.githubRed, id: 'gh-harbour-7001-1', attempt: 1, state: 'cancelled', approx: false, url: `${HUB}/actions/runs/7001/attempts/1`, startedAt: at(166), endedAt: at(163), seconds: 180 },
  [job({ key: 'j8901', name: 'checks', state: 'cancelled', startedAt: at(166), endedAt: at(163), log: 'j8901.log', url: G_JOB(8901), steps: [step(1, 'Set up job', 'passed', 3, { startedAt: at(166) })] })], { total: 1, attemptIds: RUN_GITHUB.attemptIds });
export const RUN_GITHUB_LIVE = run({ ...ROWS.githubLive, approx: false }, [
  job({ key: 'j9101', name: 'checks', state: 'passed', startedAt: at(4), endedAt: at(3), log: 'j9101.log', url: `${HUB}/actions/runs/7005/job/9101`, steps: [step(1, 'Set up job', 'passed', 3, { startedAt: at(4) })] }),
  job({ key: 'j9102', name: 'test', state: 'running', startedAt: at(3), seconds: 180, url: `${HUB}/actions/runs/7005/job/9102`, steps: [step(1, 'Set up job', 'passed', 3, { startedAt: at(3) }), step(2, 'vitest run', 'running', 170, { startedAt: at(2.8) }), step(3, 'upload the report', 'pending')] }),
], { total: 2, timings: { ...TIMINGS, runMs: 15000 }, twin: { id: ROWS.localLive.id, origin: 'local', state: 'running' } });
export const RUN_LOCAL_PASSED = run({ ...ROWS.localGate }, [job({ key: 'run', name: 'pnpm preflight', state: 'passed', startedAt: at(1545), endedAt: at(1540), log: 'run.log', logSize: 900, steps: [step(0, 'pnpm lint', 'passed', 30, { exit: 0, logFrom: 0, logTo: 400 })] })]);
export const RUN_GITHUB_PASSED = run({ ...ROWS.githubSchedule, approx: false }, [job({ key: 'j9201', name: 'nightly', state: 'passed', startedAt: at(600), endedAt: at(570), log: 'j9201.log', url: `${HUB}/actions/runs/7002/job/9201`, steps: [step(1, 'Set up job', 'passed', 3, { startedAt: at(600) })] })], { total: 1 });
export const RUNS = Object.freeze(Object.fromEntries([RUN_LOCAL, RUN_GITHUB, RUN_GITHUB_OLD, RUN_GITHUB_LIVE, RUN_LOCAL_PASSED, RUN_GITHUB_PASSED].map((r) => [r.id, r])));
