// Delta 2026-12-29 (T-0329): one shape for a CI run, its jobs and its steps, for the local runs of this machine and the
// runs of GitHub Actions. Pure: no file, no clock, no process. The API (src/ciapi.mjs) answers in this shape.
// null = "this source does not record it". Nothing is made up: no run number, title or actor of its own.
//
// Row (GET /api/ci/runs) = the ROW_KEYS below. Run page (GET /api/ci/runs/<id>) = ROW_KEYS + schema, jobs, total,
//   jobsWhy, exit, command, cwd, host, pid, pidStart (the last five not on the public address),
//   twin { id, origin, state } | null, attemptIds [id], logs, timings.
//   total = how many jobs GitHub has (the answer holds the first 100); null = local, or the jobs were not read yet.
//   jobsWhy = why the jobs of a GitHub run could not be read: limit, hour, or one word (timeout, failed ...); else null.
// Job  = key, name, group, shard, state, startedAt, endedAt, seconds, approx, expected, log, logSize, why, note, url, steps.
// Step = index, name, state, seconds, exit, why, startedAt, logFrom, logTo.
// List answer, added keys: counts { all, local, github }, more { local, github },
//   facets { workflows, repos, events, branches, actors } each [{ value, n }],
//   github { state, readAt, why, left, used, perHour, next } (off = { state } alone; a guest has no such key).
//   github.state: off, reading, ok, slow, paused, failed. why: paused = limit (few calls left), hour (the hour is used
//   up) or the word of the failed limit read; failed = one word. readAt, next: ISO time or null.
// Log answer of a GitHub job: as a local one, `step=<number>` in the query, `step` in the answer: the number, or null
//   when the log could not be cut into steps and the text is the whole job log. from, to, size count inside that text.
import { ID_RE, RUN_STATES, JOB_STATES, STEP_STATES, groupOf, shardOf, stagesOf } from './ci-schema.mjs';

export const SUMMARY_KEY = '.summary'; // the Summary page of a run; no job may have this key
export const ORIGINS = Object.freeze(['local', 'github']);
export const VIEW_STATES = Object.freeze([...new Set([...RUN_STATES, ...JOB_STATES, ...STEP_STATES, 'unknown'])]);
export const RUN_VIEW_STATES = Object.freeze([...RUN_STATES, 'skipped', 'unknown']);
export const ROW_KEYS = Object.freeze(['id', 'origin', 'source', 'repo', 'workflow', 'title', 'number', 'attempt', 'attempts', 'event', 'branch',
  'sha', 'actor', 'pr', 'state', 'startedAt', 'endedAt', 'seconds', 'approx', 'url', 'ticketKey', 'kind', 'name', 'starter', 'stamps', 'note', 'stages']);

// ---- states ---------------------------------------------------------------------------------------------------
const table = (o) => Object.freeze(Object.assign(Object.create(null), o));
export const GH_STATE = Object.freeze({
  completed: table({ success: 'passed', failure: 'failed', timed_out: 'failed', startup_failure: 'failed', action_required: 'failed',
    cancelled: 'cancelled', stale: 'cancelled', skipped: 'skipped', neutral: 'skipped' }),
  open: table({ queued: 'queued', waiting: 'queued', pending: 'queued', requested: 'queued', in_progress: 'running' }),
});
// What GitHub says of a run or a job, in the words of this desk. A word nobody knows is `unknown`: never passed, never live.
export function stateOfGh(status, conclusion) {
  return (status === 'completed' ? GH_STATE.completed[conclusion] : GH_STATE.open[status]) ?? 'unknown';
}
// A step that waits is `pending`, as the local ones are.
const stepState = (s) => { const v = stateOfGh(s.status, s.conclusion); return v === 'queued' ? 'pending' : v; };

// ---- ids ------------------------------------------------------------------------------------------------------
const GH_ID = /^gh-([a-z0-9-]{1,40})-([1-9]\d{0,14})-([1-9]\d{0,2})$/;
// The project's part of an id: lower case, every other character a hyphen.
export const projectPart = (name) => String(name).toLowerCase().replace(/[^a-z0-9]/g, '-');
export function ghId(project, runId, attempt = 1) {
  const id = `gh-${projectPart(project)}-${runId}-${attempt}`;
  return ID_RE.test(id) && GH_ID.test(id) ? id : null;
}
// { project (its part), runId, attempt } or null.
export function parseGhId(id) {
  const m = typeof id === 'string' ? GH_ID.exec(id) : null;
  return m ? { project: m[1], runId: Number(m[2]), attempt: Number(m[3]) } : null;
}

// ---- links ----------------------------------------------------------------------------------------------------
// Only a page of the configured project, in plain ASCII.
export const linkOf = (url, slug) => (typeof url === 'string' && typeof slug === 'string' && url.length <= 300
  && url.startsWith(`https://github.com/${slug}/`) && /^[!-~]+$/.test(url) && !/["'<>\\`]/.test(url) ? url : null);

// ---- local ----------------------------------------------------------------------------------------------------
// from = which reader found the run: replay, nightly or record (src/ci.mjs).
export function workflowOfLocal(from, { workflow = null, kind = null } = {}) {
  if (from === 'nightly') return 'dev-nightly';
  if (from !== 'replay' || typeof workflow !== 'string') return kind;
  return workflow.split('/').at(-1).replace(/\.ya?ml$/, '').slice(0, 100) || kind;
}
export const eventOfLocal = (from, event = null) => (from === 'nightly' ? 'schedule'
  : from === 'replay' && typeof event === 'string' && /^[a-z_]{1,40}$/.test(event) ? event : null);
export const actorOfLocal = (starter) => starter?.agent ?? starter?.ticket ?? (starter?.via === 'cron' ? 'cron' : null);

// The project of a local run: a run carries the name of its folder (Quay_Wall), the config may write it another way (quay wall).
// The same without case, spaces, _ and - is the same project; two projects that then read the same = null, nobody knows which.
const plainName = (name) => String(name ?? '').toLowerCase().replace(/[\s_-]+/g, '');
export function projectOf(repo, projects) {
  const want = plainName(repo), hits = want ? (projects ?? []).filter((p) => plainName(p.name) === want) : [];
  return hits.length === 1 ? hits[0] : null;
}

// run = one run of ci.list() or ci.get(); facts = ci.facts(id) = { workflow, event, project, title, pr }, all optional.
// repo becomes the name of the project, for the eye and the Repo menu: who may see the run is decided before, by run.repo.
export function viewLocal(run, facts = null) {
  const jobs = (run.jobs ?? []).map((j) => ({ ...j, url: null }));
  return {
    ...run, origin: 'local', repo: facts?.project ?? run.repo ?? null, workflow: facts?.workflow ?? run.kind ?? run.name ?? null, title: facts?.title ?? run.name ?? null,
    number: null, attempt: 1, attempts: 1, event: facts?.event ?? null, actor: actorOfLocal(run.starter), pr: facts?.pr ?? null, url: null,
    ticketKey: run.ticketKey ?? null, jobs, stages: viewStages(jobs), total: null, jobsWhy: null,
  };
}

// ---- GitHub ---------------------------------------------------------------------------------------------------
const between = (a, b) => (a && b ? Math.max(0, (Date.parse(b) - Date.parse(a)) / 1000) : null);
const since = (a, now) => (a && Number.isFinite(now) ? Math.max(0, (now - Date.parse(a)) / 1000) : null);

// jobs = [{ id, name, status, conclusion, startedAt, completedAt, url, steps: [{ number, name, status, conclusion, startedAt,
// completedAt }] }], already checked and cleaned; now = ms, for the clock of a job that still runs.
export function viewJobs(jobs, { now } = {}) {
  return (jobs ?? []).map((j) => {
    const state = stateOfGh(j.status, j.conclusion), done = j.status === 'completed';
    return {
      key: `j${j.id}`, name: j.name, group: groupOf(j.name), shard: shardOf(j.name), state,
      startedAt: j.startedAt ?? null, endedAt: done ? j.completedAt ?? null : null,
      seconds: done ? between(j.startedAt, j.completedAt) : state === 'running' ? since(j.startedAt, now) : null,
      approx: false, expected: false, log: done && state !== 'skipped' ? `j${j.id}.log` : null, logSize: null, why: null, note: null, url: j.url ?? null,
      steps: (j.steps ?? []).map((s) => {
        const st = stepState(s);
        return { index: s.number, name: s.name, state: st, seconds: st === 'running' ? since(s.startedAt, now) : between(s.startedAt, s.completedAt),
          exit: null, why: null, startedAt: s.startedAt ?? null, logFrom: null, logTo: null };
      }),
    };
  });
}

// The workflow of a GitHub run is its file, not the name on the run: with a `run-name` in the file GitHub puts that text in the name
// and in the title of the run alike. flowOf(row) = one key for each file, null for a row that does not tell it.
export const flowOf = (row) => row.flow ?? row.file ?? null;
// Map(key -> name to show): the name most runs of the file carry beside another title; else one that more than half of its runs
// carry; else the name of the file.
export function workflowNames(rows) {
  const flows = new Map(), names = new Map();
  for (const r of rows) {
    const key = flowOf(r); if (key === null) continue;
    let x = flows.get(key); if (!x) flows.set(key, x = { file: null, n: 0, own: new Map(), any: new Map() });
    x.n += 1; x.file ??= r.file; if (!r.workflow) continue;
    x.any.set(r.workflow, (x.any.get(r.workflow) ?? 0) + 1);
    if (r.title && r.title.slice(0, 100) !== r.workflow) x.own.set(r.workflow, (x.own.get(r.workflow) ?? 0) + 1);
  }
  const top = (by) => [...by].reduce((a, b) => (b[1] > a[1] ? b : a), [null, 0]);
  for (const [key, x] of flows) { const [name, n] = top(x.any); names.set(key, top(x.own)[0] ?? (n > 1 && n * 2 > x.n ? name : null) ?? x.file ?? name); }
  return names;
}

// row = one attempt: { id, workflow (its name as GitHub gives it), title, number, attempt, event, status, conclusion, branch, sha, startedAt, updatedAt,
// url, actor }. ctx = { project, workflow (its name to show), attempts, now, state (in place of the one GitHub gave), pr, ticketKey, jobs (as viewJobs
// takes them; null = not read), total, jobsWhy }.
export function viewGithub(row, ctx = {}) {
  const state = ctx.state ?? stateOfGh(row.status, row.conclusion), done = row.status === 'completed';
  const jobs = viewJobs(ctx.jobs, ctx), endedAt = done ? row.updatedAt ?? null : null;
  return {
    id: ghId(ctx.project, row.id, row.attempt), origin: 'github', source: 'github', repo: ctx.project, workflow: ctx.workflow ?? row.workflow ?? null,
    title: row.title ?? null, number: row.number ?? null, attempt: row.attempt, attempts: Math.max(row.attempt, ctx.attempts ?? 1),
    event: row.event ?? null, branch: row.branch ?? null, sha: row.sha ?? null, actor: row.actor ?? null, pr: ctx.pr ?? null, state,
    startedAt: row.startedAt ?? null, endedAt,
    seconds: done ? between(row.startedAt, endedAt) : state === 'running' || state === 'queued' ? since(row.startedAt, ctx.now) : null,
    approx: !ctx.jobs, url: row.url ?? null, ticketKey: ctx.ticketKey ?? null, kind: null, name: null, starter: null, stamps: null, note: null,
    stages: viewStages(jobs), schema: 1, jobs, total: ctx.jobs ? ctx.total ?? jobs.length : null, jobsWhy: ctx.jobsWhy ?? null,
    command: null, cwd: null, host: null, pid: null, pidStart: null, exit: null,
  };
}

// ---- both -----------------------------------------------------------------------------------------------------
// The stages of stagesOf(), but a member nobody can read makes its stage unknown, unless its own closing job decided.
export function viewStages(jobs) {
  const list = jobs ?? [], odd = new Set(list.filter((j) => j.state === 'unknown').map((j) => j.key));
  const stages = stagesOf(list); if (!odd.size) return stages;
  const state = new Map(list.map((j) => [j.key, j.state]));
  return stages.map((s) => (s.jobs.some((k) => odd.has(k)) && !['failed', 'cancelled'].includes(s.state)
    && !(s.fold && state.get(s.fold) === 'passed') ? { ...s, state: 'unknown' } : s));
}
export const rowOf = (view) => ({ ...Object.fromEntries(ROW_KEYS.map((k) => [k, view[k]])),
  stages: view.stages.map((s) => ({ group: s.group, state: s.state, seconds: s.seconds, shards: s.shards.length, expected: s.expected })) });

// What the menus offer: each value with its number of runs, the most used first; branches by their newest run.
export function facetsOf(rows) {
  const count = (key, max, byTime = false) => {
    const by = new Map();
    for (const r of rows) {
      const value = r[key]; if (typeof value !== 'string' || !value) continue;
      const x = by.get(value) ?? { value, n: 0, last: '' }; x.n += 1; if ((r.startedAt ?? '') > x.last) x.last = r.startedAt; by.set(value, x);
    }
    const name = (a, b) => (a.value < b.value ? -1 : 1);
    return [...by.values()].sort((a, b) => (byTime ? (a.last < b.last ? 1 : a.last > b.last ? -1 : name(a, b)) : b.n - a.n || name(a, b)))
      .slice(0, max).map(({ value, n }) => ({ value, n }));
  };
  return { workflows: count('workflow', 100), repos: count('repo', 100), events: count('event', 50), branches: count('branch', 100, true), actors: count('actor', 50) };
}
