// DCI-T83 [sev:high] Dev Desk T-0329: one GitHub run with its jobs and steps, its older attempts and the local run of the same commit.
// Owner words (29 Dec, D4, verbatim): "It need to have the same design pattern, the same information pattern as well."
// s1 jobs and steps in the shape of the desk; one call. s2 a run that ended is never asked again; a live one after 30 s, not before. s3 an older attempt: its own id, two calls, once; it is not in the list.
// s4 the twin: the same commit of the other source, both ways. s5 no name, group or label of a runner in any answer; no e-mail address, no commit message. s6 a bad row is left out, the others stay; a link that is not of this project is null.
// s7 more than 100 jobs: `total` says how many (R10). s8 a cancelled step reads cancelled, a skipped job has no log. s9 jobs that could not be read: `jobsWhy` in one word.
// Mutant: the cut of the jobs call keeps runner_name -> s5 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { H, MIN, NEVER, NOW, ciDesk, ghJob, ghRun, ghStep, iso, shaOf } from './ci-gh-rig.mjs';

const T = NOW - 2 * H; const J2 = [ghJob({ id: 71, runId: 7, name: 'checks', from: T, to: T + MIN, steps: [ghStep(1, 'Set up job', 'success', T, T + 3000), ghStep(2, 'lint', 'success', T + 3000, T + MIN)] }), ghJob({ id: 72, runId: 7, name: 'test shard 2/4', conclusion: 'failure', from: T + MIN, to: T + 10 * MIN, steps: [ghStep(1, 'Set up job', 'success', T + MIN, T + MIN + 2000), ghStep(2, 'vitest run', 'failure', T + MIN + 2000, T + 9 * MIN), ghStep(3, 'upload', 'skipped'), ghStep(4, 'odd', 'a_new_word')] })];
function desk(t) { const d = ciDesk(t); d.gh.runs['acme/harbour'] = [ghRun({ id: 7, attempt: 2, sha: shaOf(7), conclusion: 'failure', from: T, to: T + 10 * MIN }), ghRun({ id: 6, status: 'in_progress', from: NOW - 5 * MIN })]; d.gh.jobs['7/2'] = J2; d.gh.attempts['7/1'] = ghRun({ id: 7, attempt: 1, sha: shaOf(7), conclusion: 'cancelled', from: T - H, to: T - H + MIN }); d.gh.jobs['7/1'] = [ghJob({ id: 61, runId: 7, conclusion: 'cancelled', from: T - H, to: T - H + MIN })]; d.gh.jobs['6/1'] = [ghJob({ id: 51, runId: 6, name: 'test', status: 'in_progress', from: NOW - 4 * MIN, steps: [ghStep(1, 'Set up job', 'success', NOW - 4 * MIN, NOW - 4 * MIN + 1000), ghStep(2, 'vitest run', null, NOW - 3 * MIN), ghStep(3, 'upload', null, null, null, 'pending')] }), ghJob({ id: 52, runId: 6, name: 'later', status: 'queued', from: NOW - 4 * MIN })]; return d; }

test('DCI-T83 s1 jobs and steps, one call', async (t) => {
  const d = desk(t); await d.watch(); const r = await d.run('gh-harbour-7-2'); assert.equal(d.gh.of('jobs').length, 1);
  assert.deepEqual(r.jobs.map((j) => [j.key, j.name, j.group, j.shard, j.state, j.startedAt, j.endedAt, j.seconds, j.approx, j.log, j.url]), [['j71', 'checks', 'checks', null, 'passed', iso(T), iso(T + MIN), 60, false, 'j71.log', 'https://github.com/acme/harbour/actions/runs/7/job/71'], ['j72', 'test shard 2/4', 'test', { index: 2, total: 4 }, 'failed', iso(T + MIN), iso(T + 10 * MIN), 540, false, 'j72.log', 'https://github.com/acme/harbour/actions/runs/7/job/72']]);
  assert.deepEqual(r.jobs[1].steps.map((s) => [s.index, s.name, s.state, s.seconds, s.startedAt]), [[1, 'Set up job', 'passed', 2, iso(T + MIN)], [2, 'vitest run', 'failed', 478, iso(T + MIN + 2000)], [3, 'upload', 'skipped', null, null], [4, 'odd', 'unknown', null, null]]);
  assert.deepEqual([r.attempt, r.attempts, r.attemptIds, r.approx, r.seconds, r.total], [2, 2, ['gh-harbour-7-1', 'gh-harbour-7-2'], false, 600, 2]); assert.deepEqual(r.stages.map((s) => [s.group, s.state]), [['checks', 'passed'], ['test', 'failed']]); assert.equal(r.logs, true); assert.equal((await d.run('gh-harbour-7-2', { as: 'agent' })).logs, false, 'the log of GitHub is for an owner');
  const live = await d.run('gh-harbour-6-1'); assert.deepEqual(live.jobs.map((j) => [j.state, j.log]), [['running', null], ['queued', null]], 'no log before a job ends'); assert.deepEqual(live.jobs[0].steps.map((s) => s.state), ['passed', 'running', 'pending']); assert.equal(live.timings.runMs, 15000);
});
test('DCI-T83 s2 what is known is not asked again', async (t) => {
  const d = desk(t); await d.watch(); for (let i = 0; i < 5; i++) { await d.run('gh-harbour-7-2'); d.clock.now += 40_000; } assert.equal(d.gh.of('jobs').length, 1, 'a run that ended'); const n = d.gh.of('jobs').length;
  await d.run('gh-harbour-6-1'); assert.equal(d.gh.of('jobs').length, n + 1); d.clock.now += 20_000; await d.run('gh-harbour-6-1'); assert.equal(d.gh.of('jobs').length, n + 1, 'after 20 s'); d.clock.now += 11_000; await d.run('gh-harbour-6-1'); assert.equal(d.gh.of('jobs').length, n + 2, 'after 31 s');
  const s = desk(t); s.gh.left = 1500; await s.watch(); await s.run('gh-harbour-6-1'); s.clock.now += 40_000; await s.run('gh-harbour-6-1'); assert.equal(s.gh.of('jobs').length, 1, 'slowed: 60 s'); s.clock.now += 21_000; await s.run('gh-harbour-6-1'); assert.equal(s.gh.of('jobs').length, 2);
});
test('DCI-T83 s3 an older attempt', async (t) => {
  const d = desk(t); await d.watch(); const n = d.gh.counted().length; const r = await d.run('gh-harbour-7-1'); assert.deepEqual(d.gh.counted().slice(n).map((c) => c.kind).sort(), ['attempt', 'jobs']); assert.deepEqual([r.id, r.attempt, r.attempts, r.state, r.startedAt, r.attemptIds], ['gh-harbour-7-1', 1, 2, 'cancelled', iso(T - H), ['gh-harbour-7-1', 'gh-harbour-7-2']]); assert.deepEqual(r.jobs.map((j) => j.key), ['j61']);
  await d.run('gh-harbour-7-1'); assert.equal(d.gh.counted().length, n + 2, 'once'); assert.deepEqual((await d.list()).runs.map((x) => x.id).sort(), ['gh-harbour-6-1', 'gh-harbour-7-2'], 'the list has the newest attempt alone');
});
test('DCI-T83 s4 the same commit in the other source', async (t) => {
  const d = desk(t); const a = d.replay({ stamp: '20261228-070000', sha: shaOf(7), from: NOW - 5 * H }); const b = d.replay({ stamp: '20261228-080000', sha: shaOf(7), from: NOW - 4 * H, jobs: [{ job: 'checks', result: 'red', seconds: 5, steps: [] }] }); const lone = d.replay({ stamp: '20261228-090000', sha: shaOf(99), from: NOW - 3 * H }); await d.watch();
  assert.deepEqual((await d.run('gh-harbour-7-2')).twin, { id: b, origin: 'local', state: 'failed' }, 'the newest local run'); assert.deepEqual((await d.run(a)).twin, { id: 'gh-harbour-7-2', origin: 'github', state: 'failed' }); assert.equal((await d.run(lone)).twin, null); assert.equal((await d.run('gh-harbour-6-1')).twin, null);
});
test('DCI-T83 s5 nothing of a runner or a person\'s address', async (t) => {
  const d = desk(t); d.record({ id: 'gate-20261228-101500-50020' }); await d.watch(); const texts = []; for (const as of ['owner', 'agent', 'public owner']) for (const p of ['/api/ci/runs', '/api/ci/runs/gh-harbour-7-2', '/api/ci/runs/gh-harbour-7-1', '/api/ci/runs/gh-harbour-6-1']) { await d.ask(p, { as }); await d.gh.quiet(); texts.push((await d.ask(p, { as })).text); }
  assert.ok(texts.some((x) => x.includes('vitest run')), 'the case is real'); for (const w of NEVER) assert.ok(!texts.some((x) => x.includes(w)), `an answer holds ${w}`); assert.ok(!d.gh.calls.some((c) => c.args.some((a) => /runner|label|head_commit|triggering/.test(a))), 'the cut does not ask for them'); assert.ok(!texts.some((x) => /"(runner|labels|runnerName)/.test(x)));
});
test('DCI-T83 s6 a bad row and a strange link', async (t) => {
  const d = ciDesk(t); d.gh.runs['acme/harbour'] = [ghRun({ id: 5, from: NOW - MIN, html_url: 'https://github.com/other/place/actions/runs/5' }), ghRun({ id: 4, from: NOW - 2 * MIN, html_url: 'javascript:alert(1)' }), ghRun({ id: 3, from: NOW - 3 * MIN, head_sha: 'not a sha' }), { ...ghRun({ id: 2 }), id: '2; rm' }, { ...ghRun({ id: 1 }), run_started_at: 'yesterday', created_at: 'yesterday' }, ghRun({ id: 9, from: NOW - 4 * MIN })]; await d.watch(); const l = await d.list();
  assert.deepEqual(l.runs.map((r) => [r.id, r.url]), [['gh-harbour-5-1', null], ['gh-harbour-4-1', null], ['gh-harbour-9-1', 'https://github.com/acme/harbour/actions/runs/9']]);
});
test('DCI-T83 s7 many jobs', async (t) => {
  const d = ciDesk(t); d.gh.runs['acme/harbour'] = [ghRun({ id: 7 })]; const jobs = Array.from({ length: 130 }, (_, i) => ghJob({ id: 1000 + i, runId: 7, name: `job ${i}` })); d.gh.jobs['7/1'] = jobs; await d.watch(); const r = await d.run('gh-harbour-7-1'); assert.deepEqual([r.jobs.length, r.total], [100, 130]); assert.equal(d.gh.of('jobs').length, 1, 'no second page');
});
test('DCI-T83 s8 a cancelled step and a skipped job', async (t) => {
  const d = ciDesk(t); d.gh.runs['acme/harbour'] = [ghRun({ id: 7, conclusion: 'cancelled' })]; d.gh.jobs['7/1'] = [ghJob({ id: 71, runId: 7, conclusion: 'cancelled', steps: [ghStep(1, 'Set up job', 'success', T, T + 1000), ghStep(2, 'vitest run', 'cancelled', T + 1000, T + 2000)] }), ghJob({ id: 72, runId: 7, name: 'later', conclusion: 'skipped' })]; await d.watch(); const r = await d.run('gh-harbour-7-1');
  assert.deepEqual(r.jobs.map((j) => [j.state, j.log]), [['cancelled', 'j71.log'], ['skipped', null]]); assert.deepEqual(r.jobs[0].steps.map((s) => s.state), ['passed', 'cancelled']); assert.equal((await d.ask('/api/ci/runs/gh-harbour-7-1/log?job=j72&tail=1')).status, 404); assert.equal(d.gh.of('log').length, 0);
});
test('DCI-T83 s9 jobs that could not be read', async (t) => {
  const d = ciDesk(t); d.gh.runs['acme/harbour'] = [ghRun({ id: 7 })]; await d.watch(); d.gh.fail = (c) => (c.kind === 'jobs' ? Object.assign(new Error('Command failed'), { killed: true, signal: 'SIGKILL' }) : null); let r = await d.run('gh-harbour-7-1'); assert.deepEqual([r.jobs, r.total, r.jobsWhy, r.state], [[], null, 'timeout', 'passed']); d.gh.fail = () => null; d.gh.jobs['7/1'] = [ghJob({ id: 71, runId: 7 })]; d.clock.now += 31_000; r = await d.run('gh-harbour-7-1'); assert.deepEqual([r.jobs.length, r.total, r.jobsWhy], [1, 1, null]);
  const l = ciDesk(t); l.gh.runs['acme/harbour'] = [ghRun({ id: 7 })]; await l.watch(); l.gh.left = 900; l.clock.now += 6 * MIN; await l.watch(); assert.equal((await l.run('gh-harbour-7-1')).jobsWhy, 'limit');
});
