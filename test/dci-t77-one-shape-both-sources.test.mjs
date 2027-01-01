// DCI-T77 [sev:high] Dev Desk T-0329: a local run and a GitHub run come in one shape, and nothing is made up for the source that does not know it.
// Owner words (29 Dec, D4, verbatim): "more importantly local CI need to be in the fashion as the Git CI. It need to have the same design pattern, the same information pattern as well."
// s1 the list row, the run answer, a job and a step have the same keys for both sources, those of test/fixtures/ci-shape/shape.mjs (plan section 3).
// s2 what a source does not record is null: a local run has no number, no address, no pull request; a GitHub run has no command, folder, host or process.
// s3 what a source knows is there, in the words of the plan.
// Mutant: viewLocal sets `number: 1` -> s2 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { H, MIN, NOW, ciDesk, ghJob, ghRun, ghStep, iso, shaOf } from './ci-gh-rig.mjs';
import { PINNED_SITE } from './fixtures/pins.mjs'; // T-0425: this test holds what OUR desk calls its machine
import { JOB_KEYS, MACHINE_KEYS, ROW_KEYS, RUN_ONLY_KEYS, STEP_KEYS } from './fixtures/ci-shape/shape.mjs';

const BRANCH = 'feature/late-fee'; const SHA = shaOf(700); const GH = 'gh-harbour-7001-1';
async function desk(t) {
  const d = ciDesk(t, { site: PINNED_SITE, tickets: [{ key: 'T-0008', branch: BRANCH }], prs: [{ repo: 'harbour', branch: BRANCH, sha: SHA, pr: { number: 41, url: 'https://github.com/acme/harbour/pull/41' } }] });
  d.gh.runs['acme/harbour'] = [ghRun({ id: 7001, sha: SHA, branch: BRANCH, title: 'Late fee: whole days', number: 501, event: 'pull_request', conclusion: 'failure', from: NOW - 2 * H, to: NOW - H })];
  d.gh.jobs['7001/1'] = [ghJob({ id: 9001, runId: 7001, name: 'test shard 1/2', conclusion: 'failure', from: NOW - 2 * H, to: NOW - H, steps: [ghStep(1, 'Set up job', 'success', NOW - 2 * H, NOW - 2 * H + 3000), ghStep(2, 'vitest run', 'failure', NOW - 2 * H + 3000, NOW - H)] })];
  d.local = d.replay({ stamp: '20261228-084000', sha: SHA, branch: BRANCH, from: NOW - 3 * H, jobs: [{ job: 'test shard 1/2', result: 'red', seconds: 300, steps: [{ index: 0, name: 'vitest run', exit: 1, seconds: 290 }] }] });
  await d.watch(); return d;
}
const keys = (o) => Object.keys(o).sort(); const same = (o, want, what) => assert.deepEqual(keys(o), [...want].sort(), what);

test('DCI-T77 s1 the rows, runs, jobs and steps of the two sources have the same keys', async (t) => {
  const d = await desk(t); const list = await d.list(); const rows = [d.local, GH].map((id) => { const r = list.runs.find((x) => x.id === id); assert.ok(r, `${id} is in the list`); return r; });
  for (const r of rows) same(r, ROW_KEYS, `row ${r.id}`);
  for (const id of [d.local, GH]) { const r = await d.run(id); const got = keys(r).filter((k) => !['schema', 'exit'].includes(k)); assert.deepEqual(got, [...ROW_KEYS, ...RUN_ONLY_KEYS, ...MACHINE_KEYS].sort(), `run ${id}`); assert.equal(r.jobs.length, 1, id); same(r.jobs[0], JOB_KEYS, `job of ${id}`); assert.ok(r.jobs[0].steps.length); for (const s of r.jobs[0].steps) same(s, STEP_KEYS, `step of ${id}`); }
});
test('DCI-T77 s2 what a source does not record is null, never a value', async (t) => {
  const d = await desk(t); const local = await d.run(d.local), hub = await d.run(GH);
  assert.deepEqual([local.number, local.url, local.jobs[0].url, local.jobs[0].steps[0].startedAt], [null, null, null, null]);
  assert.deepEqual(MACHINE_KEYS.map((k) => hub[k]), [null, null, null, null, null]); assert.deepEqual(['kind', 'name', 'starter', 'stamps', 'note'].map((k) => hub[k]), [null, null, null, null, null]);
  for (const s of hub.jobs[0].steps) assert.deepEqual([s.exit, s.why, s.logFrom, s.logTo], [null, null, null, null]);
  const bare = d.record({ id: 'gate-20261228-101500-50020' }); d.clock.now += 10; const r = (await d.list()).runs.find((x) => x.id === bare); assert.deepEqual([r.event, r.actor, r.number, r.url, r.pr], [null, null, null, null, null], 'a run of the ci-run command with no agent and no ticket');
});
test('DCI-T77 s3 what a source knows is there', async (t) => {
  const d = await desk(t); const local = await d.run(d.local), hub = await d.run(GH); const pr = { number: 41, url: 'https://github.com/acme/harbour/pull/41' };
  assert.deepEqual([hub.origin, hub.source, hub.repo, hub.workflow, hub.title, hub.number, hub.attempt, hub.attempts, hub.event, hub.branch, hub.sha, hub.actor, hub.state], ['github', 'github', 'harbour', 'ci', 'Late fee: whole days', 501, 1, 1, 'pull_request', BRANCH, SHA, 'harbour-master', 'failed']);
  assert.deepEqual([hub.startedAt, hub.endedAt, hub.seconds, hub.approx, hub.url, hub.pr, hub.ticketKey], [iso(NOW - 2 * H), iso(NOW - H), 3600, false, 'https://github.com/acme/harbour/actions/runs/7001', pr, 'T-0008']);
  assert.deepEqual([local.origin, local.source, local.repo, local.workflow, local.attempt, local.attempts, local.event, local.branch, local.sha, local.actor, local.state, local.pr, local.ticketKey], ['local', 'qserver', 'harbour', 'ci', 1, 1, 'push', BRANCH, SHA, 'T-0008', 'failed', pr, 'T-0008']);
  assert.deepEqual([hub.jobs[0].key, hub.jobs[0].name, hub.jobs[0].group, hub.jobs[0].shard, hub.jobs[0].state, hub.jobs[0].seconds, hub.jobs[0].log, hub.jobs[0].expected], ['j9001', 'test shard 1/2', 'test', { index: 1, total: 2 }, 'failed', 3600, 'j9001.log', false]);
  assert.deepEqual(hub.jobs[0].steps.map((s) => [s.index, s.name, s.state, s.seconds]), [[1, 'Set up job', 'passed', 3], [2, 'vitest run', 'failed', 3597]]); assert.deepEqual(local.jobs[0].steps.map((s) => [s.index, s.name, s.state, s.seconds]), [[0, 'vitest run', 'failed', 290]]);
  assert.deepEqual([local, hub].map((r) => r.stages.map((s) => [s.group, s.state, s.shards.length])), [[['test', 'failed', 1]], [['test', 'failed', 1]]], 'the same stages from the names of the jobs'); assert.ok(NOW - Date.parse(hub.endedAt) === 60 * MIN);
});
