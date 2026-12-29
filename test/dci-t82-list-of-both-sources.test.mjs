// DCI-T82 [sev:high] Dev Desk T-0329: one list with the runs of both sources, its filters and its counts.
// Owner words (29 Dec, D4, verbatim): "there need to be dedicated column and a filter for local CI and for GitHub CI"
// s1 543 GitHub and 181 local runs: both show, the limit counts for each source, every local one can be reached. s2 source=all, local, github: the rows follow, the counts stay for each source.
// s3 every filter alone and all together; `noskip`; no state = all; the old `kind` still answers; the search looks at title and workflow. s4 the values to choose from, with their numbers, before the filters.
// s5 a word that is not known is 400. s6 live runs first, then the newest, the sources mixed; one row for each run (R7). s7 (R20) a new GitHub row is never hidden by a 304.
// s8 (R2) a CI reader that knows none of the new parts still answers.
// s10 the workflow of a GitHub run is its workflow file: a run-name (GitHub then gives that text as the name of the run) makes no workflow of its own, and stays the title. Mutant: the name of the run is the workflow again -> s10 red.
// s9 a project is one choice in the Repo menu, however its local runs write the name, and the choice finds both sources. Mutant: the row keeps the name of the local run -> s9 red.
// Mutant: the limit is used on the mixed list -> s1 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { H, MIN, NOW, ciDesk, ghRun, shaOf } from './ci-gh-rig.mjs';

const ids = (l) => l.runs.map((r) => r.id);
test('DCI-T82 s1 543 of GitHub and 181 local', async (t) => {
  const d = ciDesk(t, { projects: [{ name: 'harbour' }, { name: 'lantern' }] }); const many = (n, slug) => Array.from({ length: n }, (_, i) => ghRun({ id: 9000 - i, slug, from: NOW - (i + 1) * 20 * MIN })); d.gh.runs['acme/harbour'] = many(300, 'acme/harbour'); d.gh.runs['acme/lantern'] = many(243, 'acme/lantern');
  const locals = Array.from({ length: 181 }, (_, i) => d.record({ id: `gate-20261220-${String(100000 + i)}-1`, from: NOW - 10 * 24 * H - i * MIN })); await d.fill(4); d.clock.now = NOW + 10 * MIN;
  const l = await d.list(); assert.deepEqual(l.counts, { all: 724, local: 181, github: 543 }); assert.deepEqual(l.more, { local: 0, github: 343 }); assert.deepEqual(l.runs.filter((r) => r.origin === 'local').map((r) => r.id).sort(), [...locals].sort(), 'every local run'); assert.equal(l.runs.filter((r) => r.origin === 'github').length, 200);
  const small = await d.list('limit=50'); assert.deepEqual([small.runs.length, small.more], [100, { local: 131, github: 493 }]); const big = await d.list('limit=500'); assert.deepEqual([big.runs.length, big.more], [681, { local: 0, github: 43 }]); const own = await d.list('source=github&limit=500'); assert.equal(own.runs.length, 500); assert.equal(own.more.github, 43);
});
async function mixed(t) {
  const d = ciDesk(t, { projects: [{ name: 'harbour' }, { name: 'lantern' }] });
  d.gh.runs['acme/harbour'] = [ghRun({ id: 5, status: 'in_progress', from: NOW - 3 * H, title: 'Quay map' }), ghRun({ id: 4, name: 'nightly checks', event: 'schedule', branch: 'main', conclusion: 'failure', actor: 'deck-hand', from: NOW - H }), ghRun({ id: 3, name: 'auto merge', event: 'workflow_run', conclusion: 'skipped', branch: 'feature/a', from: NOW - 2 * H }), ghRun({ id: 2, title: 'Late fee', event: 'pull_request', branch: 'feature/a', conclusion: 'failure', from: NOW - 5 * H })];
  d.gh.runs['acme/lantern'] = [ghRun({ id: 1, slug: 'acme/lantern', from: NOW - 6 * H })]; d.replay({ stamp: '20261228-080000', branch: 'feature/a', from: NOW - 4 * H, sha: shaOf(2) }); d.record({ id: 'gate-20261228-070000-1', repo: 'lantern', kind: 'gate', from: NOW - 7 * H, branch: 'main', starter: { via: 'agent', user: 'keeper', session: null, agent: 'builder', ticket: null } }); await d.watch(); return d;
}
const G = (n, p = 'harbour') => `gh-${p}-${n}-1`; const R = 'replay-20261228-080000', K = 'gate-20261228-070000-1';
test('DCI-T82 s2 s6 the source, and the order', async (t) => {
  const d = await mixed(t); const l = await d.list(); assert.deepEqual(ids(l), [G(5), G(4), G(3), R, G(2), G(1, 'lantern'), K]); const counts = { all: 7, local: 2, github: 5 }; assert.deepEqual(l.counts, counts);
  const a = await d.list('source=local'); assert.deepEqual(ids(a), [R, K]); assert.deepEqual(a.counts, counts, 'the counts of the other sources stay'); const b = await d.list('source=github'); assert.deepEqual(ids(b), [G(5), G(4), G(3), G(2), G(1, 'lantern')]); assert.deepEqual(b.counts, counts); assert.deepEqual(ids(await d.list('source=all')), ids(l)); assert.equal(l.running, 1);
});
test('DCI-T82 s3 each filter, and together', async (t) => {
  const d = await mixed(t); const says = async (q, want) => assert.deepEqual(ids(await d.list(q)), want, q);
  await says('workflow=ci', [G(5), R, G(2), G(1, 'lantern')]); await says('workflow=nightly%20checks', [G(4)]); await says('repo=lantern', [G(1, 'lantern'), K]); await says('event=pull_request', [G(2)]); await says('event=push', [G(5), R, G(1, 'lantern')]); await says('branch=feature%2Fa', [G(3), R, G(2)]); await says('actor=deck-hand', [G(4)]); await says('actor=builder', [K]);
  await says('state=failed', [G(4), G(2)]); await says('state=skipped', [G(3)]); await says('state=noskip', [G(5), G(4), R, G(2), G(1, 'lantern'), K]); await says('state=all', [G(5), G(4), G(3), R, G(2), G(1, 'lantern'), K]); await says('q=late%20FEE', [G(2)]); await says('q=nightly', [G(4)]); await says(`q=${shaOf(2).slice(0, 38)}`, ids(await d.list()).filter((x) => x !== G(99)));
  await says('source=github&workflow=ci&repo=harbour&event=pull_request&state=failed&branch=feature%2Fa&actor=harbour-master&q=late', [G(2)]); await says('source=local&workflow=ci&repo=harbour&event=push&state=noskip&branch=feature%2Fa', [R]); await says('workflow=nothing', []); await says('kind=gate', [K]); await says('kind=replay', [R]);
  const l = await d.list('workflow=ci'); assert.deepEqual(l.counts, { all: 4, local: 1, github: 3 }); assert.deepEqual((await d.list('workflow=ci&source=local')).counts, l.counts);
});
test('DCI-T82 s4 the values to choose from', async (t) => {
  const d = await mixed(t); const of = (f) => Object.fromEntries(f.map((x) => [x.value, x.n])); const f = (await d.list('workflow=nothing&source=local')).facets; assert.deepEqual(Object.keys(f).sort(), ['actors', 'branches', 'events', 'repos', 'workflows']);
  assert.deepEqual(of(f.workflows), { ci: 4, 'nightly checks': 1, 'auto merge': 1, gate: 1 }); assert.deepEqual(of(f.repos), { harbour: 5, lantern: 2 }); assert.deepEqual(of(f.events), { push: 3, schedule: 1, workflow_run: 1, pull_request: 1 }); assert.deepEqual(of(f.branches), { dev: 2, main: 2, 'feature/a': 3 }); assert.deepEqual(of(f.actors), { 'harbour-master': 4, 'deck-hand': 1, builder: 1 });
  const e = ciDesk(t); e.gh.runs['acme/harbour'] = Array.from({ length: 100 }, (_, i) => ghRun({ id: 500 - i, branch: `b${i}`, actor: `a${i}`, from: NOW - (i + 1) * MIN })); for (let i = 0; i < 20; i++) e.record({ id: `gate-20261220-${100000 + i}-1`, branch: `old${i}`, from: NOW - 5 * 24 * H }); await e.watch(); const g = (await e.list()).facets; assert.equal(g.branches.length, 100); assert.ok(g.branches.every((x) => x.value.startsWith('b')), 'the newest 100 branches'); assert.equal(g.actors.length, 50);
});
test('DCI-T82 s5 words that are not known', async (t) => {
  const d = await mixed(t); for (const q of ['source=moon', 'state=exploded', 'kind=deploy', `workflow=${'x'.repeat(2000)}`, `branch=${'x'.repeat(2000)}`, 'limit=501', 'limit=0']) { const r = await d.ask(`/api/ci/runs?${q}`); assert.equal(r.status, 400, q.slice(0, 40)); assert.equal(r.json.error, 'bad_query'); }
});
test('DCI-T82 s6 a run with a newer attempt is one row, the newest', async (t) => {
  const d = ciDesk(t); d.gh.runs['acme/harbour'] = [ghRun({ id: 7, attempt: 1, conclusion: 'failure', from: NOW - H })]; await d.watch(); assert.deepEqual(ids(await d.list()), ['gh-harbour-7-1']); d.gh.runs['acme/harbour'] = [ghRun({ id: 7, attempt: 2, from: NOW - MIN })]; d.clock.now += 3 * MIN; await d.watch(); const l = await d.list(); assert.deepEqual(l.runs.map((r) => [r.id, r.attempt, r.attempts, r.state]), [['gh-harbour-7-2', 2, 2, 'passed']]); assert.deepEqual(l.counts, { all: 1, local: 0, github: 1 }); assert.deepEqual(l.facets.workflows, [{ value: 'ci', n: 1 }]);
});
test('DCI-T82 s7 a new GitHub row moves the tag', async (t) => {
  const d = await mixed(t); const a = await d.ask('/api/ci/runs'); assert.ok(a.etag); await d.gh.quiet(); assert.equal((await d.ask('/api/ci/runs', { etag: a.etag })).status, 304, 'the same rows'); d.gh.runs['acme/harbour'].unshift(ghRun({ id: 99, from: NOW })); d.clock.now += 3 * MIN; await d.watch({ etag: a.etag }); const b = await d.ask('/api/ci/runs', { etag: a.etag }); assert.equal(b.status, 200); assert.ok(b.json.runs.some((r) => r.id === G(99)));
  await d.gh.quiet(); const c = await d.ask('/api/ci/runs?source=local'); d.gh.left = 1200; d.clock.now += 6 * MIN; await d.watch(); const e = await d.ask('/api/ci/runs?source=local', { etag: c.etag }); assert.equal(e.status, 200, 'the GitHub line changed'); assert.equal(e.json.github.state, 'slow');
});
test('DCI-T82 s8 a reader with only today\'s parts', async (t) => {
  const d = ciDesk(t); const run = { id: 'r-one', source: 'local', kind: 'replay', name: 'run one', repo: 'harbour', branch: 'dev', sha: shaOf(1), starter: null, state: 'passed', startedAt: new Date(NOW - H).toISOString(), endedAt: null, seconds: 5, jobs: [], stamps: null, note: null };
  d.ci = { config: { days: 14, limit: 200 }, now: () => NOW, list: async () => ({ runs: [structuredClone(run)], skipped: 0 }), get: async () => structuredClone(run), load: () => ({ load: [1, 1, 1], threads: 2, loadLimit: 18 }) }; const l = await d.list(); assert.deepEqual(l.runs.map((r) => [r.id, r.origin, r.title, r.workflow]), [['r-one', 'local', 'run one', 'replay']]); assert.equal((await d.json('/api/ci/runs/r-one')).title, 'run one');
});
test('DCI-T82 s9 one project is one repo in the menu, the rows and the filter', async (t) => {
  const d = ciDesk(t, { projects: [{ name: 'Quay Wall', github: 'acme/quay' }] }); d.gh.runs['acme/quay'] = [ghRun({ id: 5, slug: 'acme/quay', from: NOW - H })]; const a = d.record({ id: 'gate-20261228-070000-1', repo: 'Quay_Wall', from: NOW - 2 * H }); const other = d.record({ id: 'gate-20261228-060000-1', repo: 'lantern', from: NOW - 3 * H }); await d.watch(); const l = await d.list();
  assert.deepEqual(l.facets.repos, [{ value: 'Quay Wall', n: 2 }, { value: 'lantern', n: 1 }]); assert.deepEqual(l.runs.map((r) => [r.id, r.repo]), [['gh-quay-wall-5-1', 'Quay Wall'], [a, 'Quay Wall'], [other, 'lantern']]);
  const f = await d.list('repo=Quay%20Wall'); assert.deepEqual(ids(f), ['gh-quay-wall-5-1', a]); assert.deepEqual(f.counts, { all: 2, local: 1, github: 1 });
});
test('DCI-T82 s10 one workflow file is one workflow', async (t) => {
  const d = ciDesk(t); const file = (name, id) => ({ path: `.github/workflows/${name}`, workflow_id: id }); const said = (i) => `inspect pr ${300 + (i >> 1)} head ${shaOf(i >> 1).slice(-6)}`; // two runs may carry the same run-name
  d.gh.runs['acme/harbour'] = [...Array.from({ length: 19 }, (_, i) => ghRun({ id: 100 + i, name: said(i), title: said(i), from: NOW - (i + 1) * MIN, ...file('inspect.yml', 11) })),
    ghRun({ id: 5, name: 'Night watch', title: 'Work of one night', from: NOW - H, ...file('watch-01.yml@refs/heads/main', 12) }), ghRun({ id: 4, name: 'tide by hand', title: 'tide by hand', from: NOW - 2 * H, ...file('tide.yaml', 13) }), ghRun({ id: 3, name: 'tide by hand', title: 'tide by hand', from: NOW - 3 * H, ...file('tide.yaml', 13) })]; await d.watch(); const l = await d.list();
  assert.deepEqual(l.facets.workflows, [{ value: 'inspect', n: 19 }, { value: 'tide by hand', n: 2 }, { value: 'Night watch', n: 1 }]); const f = await d.list('workflow=inspect'); assert.equal(f.counts.github, 19); assert.deepEqual(f.runs.map((r) => r.title), Array.from({ length: 19 }, (_, i) => said(i))); assert.equal((await d.run('gh-harbour-100-1')).workflow, 'inspect');
});
