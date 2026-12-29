// DCI-T86 [sev:high] Dev Desk T-0329: neither the list nor a large log stops the desk for the others.
// Owner words (29 Dec, D3, on the same page, verbatim): "the whole dashboard need to refresh at a specific rate"
// s1 the list over 800 runs (200 local with 15 jobs of 20 steps, 600 of GitHub) and s2 a log of nearly 8 MB: no stretch in which the server can do nothing else is over 100 ms, best of three.
// s3 the first answer after a start, with a full kept file (4 projects with 600 rows each): the file is read, checked and drawn as rows.
// Measured from outside: a chain of setImmediate runs beside the work, and the longest gap in it is the longest stretch.
// 12-29: the gap is counted in CPU time of this process. On a server with load 80 the clock on the wall gave 102 to 130 ms for work of 60 to 90.
// s2 also counts the turns that the preparing reports (onStep): at least one for each 2,000 lines. The clock alone does not see a missing turn on a fast machine: 8 MB can take less than 100 ms.
// Mutant of s3: the kept rows are read in one go, without a turn. Mutant of s2: the turn (setImmediate) in the preparing of the log is removed -> s2 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { H, MIN, NOW, ciDesk, ghJob, ghRun, ghStep, iso } from './ci-gh-rig.mjs';

const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; }; // ms of work, not of waiting for a turn on a full server
async function longest(work) { let on = true, last = cpu(), most = 0; const tick = () => { const now = cpu(); most = Math.max(most, now - last); last = now; if (on) setImmediate(tick); }; setImmediate(tick); await new Promise((r) => { setImmediate(r); }); most = 0; last = cpu(); try { await work(); } finally { on = false; } return Math.max(most, cpu() - last); }
async function best(t, what, prepare, work) { const all = []; for (let i = 0; i < 3; i++) { const x = await prepare(i); all.push(await longest(() => work(x))); } const ms = Math.min(...all); t.diagnostic(`${what}: ${all.map((v) => v.toFixed(0)).join(', ')} ms`); assert.ok(ms < 100, `${what}: the shortest of three longest stretches is ${ms.toFixed(0)} ms`); }

test('DCI-T86 s1 the list over 800 runs', { timeout: 120_000 }, async (t) => {
  const d = ciDesk(t, { projects: [{ name: 'harbour' }, { name: 'lantern' }], config: { rescanMs: 60_000 } }); const steps = Array.from({ length: 20 }, (_, i) => ({ index: i, name: `step ${i} of the job`, state: 'passed', seconds: 3, exit: 0, logFrom: i, logTo: i + 1 })); const jobs = Array.from({ length: 15 }, (_, i) => ({ key: `job-${i}`, name: `job ${i}`, state: 'passed', startedAt: iso(NOW - H), endedAt: iso(NOW - H + MIN), seconds: 60, log: 'log.txt', steps }));
  for (let i = 0; i < 200; i++) d.record({ id: `gate-20261227-${100000 + i}-1`, from: NOW - H - i * MIN, jobs }); for (const r of d.repos) d.gh.runs[r.github] = Array.from({ length: 300 }, (_, i) => ghRun({ id: 9000 - i, slug: r.github, from: NOW - (i + 1) * 30 * MIN })); await d.fill(4); const l = await d.list(); assert.deepEqual(l.counts, { all: 800, local: 200, github: 600 });
  await best(t, 'the list', async () => d.list(), () => d.ask('/api/ci/runs'));
});
test('DCI-T86 s2 a log of nearly 8 MB', { timeout: 120_000 }, async (t) => {
  const T = NOW - H; const steps = []; const d = ciDesk(t, { onStep: (ms) => steps.push(ms) }); d.gh.runs['acme/harbour'] = [ghRun({ id: 7, from: T })]; d.gh.jobs['7/1'] = [0, 1, 2].map((i) => ghJob({ id: 71 + i, runId: 7, name: `job ${i}`, from: T, to: T + 50 * MIN, steps: Array.from({ length: 10 }, (_, k) => ghStep(k + 1, `step ${k}`, 'success', T + k * MIN, T + (k + 1) * MIN)) }));
  let text = ''; for (let i = 0; text.length < 8 * 1024 * 1024 - 100; i++) text += `${iso(T + Math.min(599_000, i * 3)).slice(0, -1)}1234Z ok ${i}\n`; for (const k of [71, 72, 73]) d.gh.logs[k] = text; await d.watch(); await d.run('gh-harbour-7-1'); let lines = 0; const count = text.split('\n').length; steps.length = 0; const first = await d.ask('/api/ci/runs/gh-harbour-7-1/log?job=j71&step=2&tail=1'); assert.equal(first.status, 200); assert.ok(steps.length >= count / 2000, `${steps.length} turns for ${count} lines`); d.clock.now += 11 * MIN;
  await best(t, 'the log', async (i) => i, async (i) => { const r = await d.ask(`/api/ci/runs/gh-harbour-7-1/log?job=j${71 + i}&step=2&tail=1`); assert.equal(r.status, 200, r.text.slice(0, 200)); lines += r.json.text.split('\n').length; }); assert.ok(lines > 10_000, 'the case is real'); assert.equal(d.gh.of('log').length, 4, 'each was read anew');
});
test('DCI-T86 s3 the first answer with a full kept file', { timeout: 120_000 }, async (t) => {
  const d = ciDesk(t, { projects: ['harbour', 'lantern', 'quay', 'tide'].map((name) => ({ name })) }); const rows = (r, n, first) => Array.from({ length: n }, (_, i) => ghRun({ id: first - i, slug: r.github, from: NOW - (5000 - (first - i)) * 20 * MIN / 5, title: `Work ${first - i} on the ledger of the harbour, with the berths of each quay`, branch: `feature/2026-12-28-berth-ledger-number-${(first - i) % 90}` }));
  for (const r of d.repos) d.gh.runs[r.github] = rows(r, 500, 4900); await d.fill(6); for (const r of d.repos) d.gh.runs[r.github] = rows(r, 100, 5000); await d.watch(); const l = await d.list(); assert.equal(l.counts.github, 2400, 'the case is full'); d.gh.fail = () => Object.assign(new Error('no network'), { code: 1 });
  await best(t, 'the first answer', async () => { d.open(); }, async () => { const r = await d.ask('/api/ci/runs'); assert.equal(r.json.counts.github, 2400); }); await best(t, 'one run first', async () => { d.open(); }, async () => { assert.equal((await d.ask('/api/ci/runs/gh-tide-5000-1')).status, 200); });
});
