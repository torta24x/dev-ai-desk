// Shared, no test in here (T-0329, 2026-12-29): the CI tab over a made-up GitHub, for DCI-T77 to T87 and BRN-T103.
// makeGh(clock) = a `gh` (and a `git log`) in memory: it answers by path, puts the raw answer of GitHub, with its runner names and e-mail addresses, through
// the caller's own --jq cut (the jq program), keeps every call and ends a call that breaks its own size limit. No network, no real gh, no real project.
// ciDesk(t, ...) = openCi over a scratch folder with that gh as its hub, asked through ciRoute and writeCi as src/server.mjs does.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openCi } from '../src/ci.mjs';
import { ciRoute, writeCi } from '../src/ciapi.mjs';
import { guestSee } from '../src/guest-view.mjs';

export const NOW = Date.parse('2026-12-28T12:00:00Z'); export const MIN = 60_000; export const H = 60 * MIN; export const DAY = 24 * H;
export const iso = (ms) => new Date(ms).toISOString();
export const nap = (ms) => new Promise((r) => setTimeout(r, ms));
export const shaOf = (n) => n.toString(16).padStart(40, 'a').slice(-40);
// What GitHub sends and the desk must never pass on.
export const NEVER = Object.freeze(['zz-runner-box', 'zz-runner-group', 'zz-label', 'zz-trigger', 'zz-message-of-the-commit', 'maker@example.test', 'zz-check-run']);

// ---- raw answers of GitHub, as its API writes them ----
export const ghRun = ({ id, slug = 'acme/harbour', attempt = 1, from = NOW - H, to = from + 10 * MIN, status = 'completed', conclusion = status === 'completed' ? 'success' : null, sha = shaOf(id), branch = 'dev', title = `Work ${id}`,
  name = 'ci', number = id, event = 'push', actor = 'harbour-master', ...more }) => ({
  id, name, node_id: `N_${id}`, head_branch: branch, head_sha: sha, path: `.github/workflows/${name.replace(/ /g, '-')}.yml`, display_title: title, run_number: number, event, status, conclusion, workflow_id: 1000 + [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 1e6, 0), url: `https://api.github.com/repos/${slug}/actions/runs/${id}`,
  html_url: `https://github.com/${slug}/actions/runs/${id}`, pull_requests: [], created_at: iso(from), updated_at: iso(to), actor: actor && { login: actor, id: 5, type: 'User' }, run_attempt: attempt, run_started_at: iso(from),
  triggering_actor: { login: 'zz-trigger', id: 6 }, head_commit: { id: sha, message: 'zz-message-of-the-commit', author: { name: 'Maker', email: 'maker@example.test' } }, ...more });
export const ghStep = (number, name, conclusion = 'success', from = null, to = null, status = conclusion ? 'completed' : 'in_progress') => ({ name, status, conclusion, number, started_at: from && iso(from), completed_at: to && iso(to) });
export const ghJob = ({ id, runId, slug = 'acme/harbour', name = 'checks', status = 'completed', conclusion = status === 'completed' ? 'success' : null, from = NOW - H, to = status === 'completed' ? from + 5 * MIN : null, steps = [], ...more }) => ({
  id, run_id: runId, name, status, conclusion, started_at: iso(from), completed_at: to && iso(to), html_url: `https://github.com/${slug}/actions/runs/${runId}/job/${id}`, steps, check_run_url: 'https://api.github.com/zz-check-run',
  labels: ['self-hosted', 'zz-label'], runner_id: 9, runner_name: 'zz-runner-box', runner_group_id: 1, runner_group_name: 'zz-runner-group', ...more });
// A job log as GitHub sends it: a byte order mark, then a time before each line. parts = [[ms of the step's start, [lines]]].
export const ghLog = (parts) => '﻿' + parts.flatMap(([from, lines]) => lines.map((l, i) => `${iso(from + i * 10).slice(0, -1)}1234Z ${l}\n`)).join('');

const jq = (cut, value) => new Promise((ok, no) => {
  const child = execFile('jq', ['-rc', cut], { maxBuffer: 64 * 1024 * 1024 }, (e, out) => (e ? no(Object.assign(new Error('jq: the cut is not valid'), { code: 1 })) : ok(out))); child.stdin.on('error', () => {}); child.stdin.end(JSON.stringify(value));
});
export const kindOf = (path) => (path === 'rate_limit' ? 'rate' : /\/actions\/runs\?/.test(path) ? 'runs' : /\/attempts\/\d+\/jobs/.test(path) ? 'jobs' : /\/attempts\/\d+$/.test(path) ? 'attempt' : /\/actions\/jobs\/\d+\/logs$/.test(path) ? 'log' : 'other');
export function makeGh(clock) {
  // runs[slug] = raw runs; attempts, jobs: 'runId/attempt' -> raw; logs: jobId -> text; titles: sha -> subject; left: calls left; fail(call) -> an Error or null; gate(call) = wait for it
  const g = { runs: {}, attempts: {}, jobs: {}, logs: {}, titles: {}, left: 4800, resetAt: null, fail: () => null, gate: null, calls: [], active: 0, most: 0 };
  async function answer(call) {
    if (call.kind === 'git') return call.args.filter((a) => /^[0-9a-f]{40}$/.test(a) && g.titles[a]).map((s) => `${s}\0${g.titles[s]}\n`).join('');
    const u = new URL(`https://x/${call.path}`); const slug = /^\/repos\/([^/]+\/[^/]+)\//.exec(u.pathname)?.[1]; const key = /runs\/(\d+)\/attempts\/(\d+)/.exec(u.pathname)?.slice(1).join('/'); const missing = () => { throw Object.assign(new Error('gh: Not Found (HTTP 404)'), { code: 1 }); };
    let v;
    if (call.kind === 'rate') { if (g.left === null) return 'nothing to read'; v = { resources: { core: { limit: 5000, remaining: g.left, reset: Math.floor((g.resetAt ?? clock.now + H) / 1000), used: 1 } }, rate: {} }; }
    else if (call.kind === 'runs') { const all = g.runs[slug] ?? missing(); const n = Number(u.searchParams.get('per_page') ?? 30), p = Number(u.searchParams.get('page') ?? 1); v = { total_count: all.length, workflow_runs: all.slice((p - 1) * n, p * n) }; }
    else if (call.kind === 'jobs') { const all = g.jobs[key] ?? missing(); v = { total_count: all.total ?? all.length, jobs: all.slice(0, 100) }; }
    else if (call.kind === 'attempt') v = g.attempts[key] ?? missing();
    else if (call.kind === 'log') { const text = g.logs[/jobs\/(\d+)/.exec(u.pathname)[1]] ?? missing(); if (!call.args.includes('--allow-escape-sequences') && /\x1b/.test(text)) throw Object.assign(new Error('gh: escape sequences'), { code: 1 }); return text; }
    else missing();
    const at = call.args.indexOf('--jq'); return at < 0 ? JSON.stringify(v) : jq(call.args[at + 1], v);
  }
  g.run = async (file, args, opts = {}) => {
    const git = /(^|\/)git$/.test(file); const call = { file, args: [...args], opts, at: clock.now, path: git ? null : args[1], kind: git ? 'git' : kindOf(String(args[1])), n: 1 }; g.calls.push(call); g.active++; g.most = Math.max(g.most, g.active);
    try {
      await g.gate?.(call); const e = g.fail(call); if (e) throw Object.assign(e, { stderr: 'gh: secret place /home/zz-maker, token zz-raw-error' });
      const out = await answer(call); if (Buffer.byteLength(out) > (opts.maxBytes ?? Infinity)) throw Object.assign(new RangeError('stdout maxBuffer length exceeded'), { code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' }); return out;
    } finally { g.active--; }
  };
  g.of = (...kinds) => g.calls.filter((c) => kinds.includes(c.kind)); g.counted = () => g.calls.filter((c) => !['git', 'rate'].includes(c.kind));
  g.quiet = async () => { for (let calm = 0, i = 0; calm < 6; i++) { assert.ok(i < 5000, 'the reads never ended'); calm = g.active ? 0 : calm + 1; await nap(2); } };
  return g;
}

// ---- the desk ----
export const CONFIG = (projects) => ({ users: ['owner1', 'agent1', 'viewer1'], owners: ['owner1'], agents: ['agent1'], branches: { enabled: true, repos: projects.map((p) => ({ name: p.name, dir: p.dir, private: p.private !== false, github: p.github })) } });
const CALLERS = { owner: ['owner1', false], agent: ['agent1', false], 'public owner': ['owner1', true], guest: ['viewer1', true] };
// One answer as src/server.mjs sends it, without a socket.
function answerOf() {
  const parts = []; const res = { status: null, headers: {}, destroyed: false, writeHead(s, h) { res.status = s; Object.assign(res.headers, h); return res; }, write(x) { parts.push(Buffer.from(x)); return true; }, end(x) { if (x) parts.push(Buffer.from(x)); return res; }, on() { return res; }, off() { return res; }, destroy(e) { res.destroyed = true; res.error = e; } };
  res.done = () => { const text = Buffer.concat(parts).toString('utf8'); let json = null; try { json = JSON.parse(text); } catch { /* a log */ } return { status: res.status, headers: res.headers, etag: res.headers.etag ?? null, text, json, error: res.error ?? null }; }; return res;
}
export function ciDesk(t, { projects = [{ name: 'harbour' }], config = {}, tickets = [], prs = [], hub = true, clock = { now: NOW }, onStep = null, site = undefined } = {}) {
  const top = mkdtempSync(join(tmpdir(), 'dci-gh-')); t.after(() => rmSync(top, { recursive: true, force: true })); for (const d of ['data', 'runs', 'nightly', 'proc', 'replay-home/green', 'replay-home/tried']) mkdirSync(join(top, d), { recursive: true });
  const gh = makeGh(clock); const repos = projects.map((p) => ({ private: true, github: `acme/${p.name}`, ...p, dir: join(top, p.name) })); for (const r of repos) { mkdirSync(join(r.dir, 'testing/reports/ci'), { recursive: true }); if (r.github) gh.runs[r.github] ??= []; }
  const d = { top, clock, gh, repos, tickets, prs, dataDir: join(top, 'data'), kept: join(top, 'data', 'ci-github.json'), hubs: 0 };
  d.hub = () => { d.hubs++; return hub ? { repos: d.repos.map(({ name, github, dir }) => ({ name, github, dir })), run: gh.run, gh: 'gh', env: { PATH: '', HOME: top }, prOf: (name, branch, sha) => d.prs.find((p) => p.repo === name && p.branch === branch && (!p.sha || p.sha === sha))?.pr ?? null } : null; };
  d.open = (more = {}) => { d.ci = openCi({ enabled: true, publicLogs: false, runsDir: join(top, 'runs'), replayRoots: repos.map((r) => join(r.dir, 'testing/reports/ci')), replayHome: join(top, 'replay-home'), nightlyDir: join(top, 'nightly'), rescanMs: 1, ...config, ...more },
    { home: top, now: () => clock.now, procRoot: join(top, 'proc'), tickets: () => d.tickets, loadavg: () => [1, 1, 1], threads: () => 24, hub: d.hub, dataDir: d.dataDir, onStep, site }); return d.ci; };
  d.ask = async (path, { as = 'owner', etag = null } = {}) => {
    const [who, outside] = CALLERS[as]; const see = guestSee(CONFIG(d.repos), { who, publicMode: outside, tickets: () => d.tickets }); const res = answerOf();
    const req = { method: 'GET', headers: etag ? { 'if-none-match': etag } : {} }; await writeCi(req, res, await ciRoute(d.ci, req, new URL(path, 'http://127.0.0.1'), { publicMode: outside || see.guest, see, isOwner: who === 'owner1' })); return res.done();
  };
  d.json = async (path, o) => { const r = await d.ask(path, o); assert.equal(r.status, 200, `${path}: ${r.status} ${r.text.slice(0, 200)}`); return r.json; };
  d.list = (q = '', o) => d.json(`/api/ci/runs${q ? `?${q}` : ''}`, o);
  // One look at the list, and the reads it started have ended.
  d.watch = async (o) => { const a = await d.list('', o); await gh.quiet(); return a; };
  d.fill = async (rounds = 6) => { for (let i = 0; i < rounds; i++) { await d.watch(); clock.now += 2 * MIN + 1000; } };
  // A run with its jobs: the first answer may come before GitHub was asked.
  d.run = async (id, o) => { await d.json(`/api/ci/runs/${id}`, o); await gh.quiet(); return d.json(`/api/ci/runs/${id}`, o); };
  // ---- local runs on disk, as the replay and the ci-run command write them
  d.replay = ({ stamp, repo = repos[0].name, sha = shaOf(1), branch = 'dev', from = clock.now - H, to = from + 10 * MIN, jobs = [{ job: 'checks', result: 'green', seconds: 60, steps: [{ index: 0, name: 'pnpm lint', exit: 0, seconds: 50 }] }], log = '', ...more }) => {
    const dir = join(top, repo, 'testing/reports/ci'); mkdirSync(join(dir, `replay-${stamp}`), { recursive: true }); for (const j of jobs) writeFileSync(join(dir, `replay-${stamp}`, `${j.job.replace(/[^\w.-]+/g, '-')}.log`), log || `\n== job ${j.job}\nok\n`);
    writeFileSync(join(dir, `replay-${stamp}.json`), JSON.stringify({ stamp, sha, branch, workflow: '.github/workflows/ci.yml', event: 'push', startedAt: iso(from), endedAt: iso(to), result: jobs.some((j) => j.result === 'red') ? 'red' : 'green', jobs, ...more })); return `replay-${stamp}`; };
  d.record = ({ id, repo = repos[0].name, kind = 'gate', name = 'pnpm preflight', from = clock.now - H, to = from + 5 * MIN, state = 'passed', jobs, starter = { via: 'shell', user: 'keeper', session: null, agent: null, ticket: null }, log = 'ok\n', ...more }) => {
    mkdirSync(join(top, 'runs', id), { recursive: true }); writeFileSync(join(top, 'runs', id, 'log.txt'), log);
    writeFileSync(join(top, 'runs', id, 'run.json'), JSON.stringify({ schema: 1, id, source: 'qserver', repo, cwd: join(top, repo), branch: 'dev', sha: shaOf(1), host: 'zz-made-up-host', note: null, kind, name, command: 'pnpm preflight', starter, pid: 1, pidStart: 1, state, startedAt: iso(from), endedAt: iso(to), exit: 0,
      jobs: jobs ?? [{ key: 'run', name, state, startedAt: iso(from), endedAt: iso(to), seconds: 300, log: 'log.txt', steps: [{ index: 0, name: 'pnpm lint', state, seconds: 300, exit: 0, logFrom: 0, logTo: 3 }] }], ...more })); return id; };
  d.open(); return d;
}
