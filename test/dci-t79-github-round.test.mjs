// DCI-T79 [sev:critical] Dev Desk T-0329: when the CI tab asks GitHub, how often, and with which words.
// Owner words (29 Dec, D4, verbatim): "If we can pull Git CI here, that will be much more easier for us to see things"
// s1 the first look: the limit once and one list for each project; the older pages one by one in the rounds after; every page once.
// s2 inside two minutes nothing is asked; ten people who look cost what one costs. s3 nobody looks = no call; a guest starts none.
// s4 every call is `gh api <path>` that reads, on a path of a configured project, with a time limit and a size limit; text of GitHub never gets into one.
// s5 (R17) a gh that throws at once or later is no unhandled rejection, and the list still answers. s6 (R15) a run that is not known is a 404 with no call.
// s7 one call at a time. s8 the two new files start no process of their own.
// Mutants: the "a round is going" check dropped -> s2 red; the path check of the argv builder dropped (R16) -> s4 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DAY, H, MIN, NOW, ciDesk, ghJob, ghRun } from './ci-gh-rig.mjs';
import * as rd from '../src/branch-read.mjs';

const FOUR = ['harbour', 'lantern', 'quay', 'tide'].map((name) => ({ name })); const many = (n, from = 1000, slug = 'acme/harbour') => Array.from({ length: n }, (_, i) => ghRun({ id: from - i, slug, from: NOW - (i + 1) * 30 * MIN }));

test('DCI-T79 s1 the limit and one list for each project first, the older pages in the rounds after', async (t) => {
  const d = ciDesk(t, { projects: FOUR }); d.gh.runs['acme/harbour'] = many(243); d.gh.runs['acme/lantern'] = many(20, 500, 'acme/lantern'); await d.watch();
  assert.deepEqual(d.gh.calls.map((c) => c.kind), ['rate', 'runs', 'runs', 'runs', 'runs']); assert.deepEqual(d.gh.of('runs').map((c) => c.path.split('/')[2]).sort(), ['harbour', 'lantern', 'quay', 'tide']); assert.equal((await d.list('source=github')).counts.github, 120);
  await d.fill(6); const pages = d.gh.of('runs').map((c) => new URL(`https://x/${c.path}`)).filter((u) => Number(u.searchParams.get('page') ?? 1) > 1).map((u) => `${u.pathname.split('/')[3]} ${u.searchParams.get('page')}`); assert.deepEqual(pages.sort(), ['harbour 2', 'harbour 3'], 'each older page once, only where the last page was full'); assert.equal((await d.list('source=github')).counts.github, 263);
});
test('DCI-T79 s2 once in two minutes, however many look', async (t) => {
  const d = ciDesk(t, { projects: FOUR }); let free; const wait = new Promise((r) => { free = r; }); d.gh.gate = () => wait;
  const all = Array.from({ length: 10 }, () => d.list()); await Promise.all(all); d.clock.now += 5 * MIN; await Promise.all(Array.from({ length: 10 }, () => d.list())); assert.equal(d.gh.calls.length, 1, 'the answer does not wait for GitHub, and one round goes'); free(); d.gh.gate = null; await d.gh.quiet(); const n = d.gh.of('runs').length; assert.equal(n, 4);
  const u = ciDesk(t, { projects: FOUR }); await u.watch(); const one = u.gh.calls.length; for (let i = 0; i < 11; i++) { u.clock.now += 10_000; await u.watch(); } assert.equal(u.gh.calls.length, one, 'inside two minutes'); u.clock.now += 11_000; await u.watch(); assert.equal(u.gh.of('runs').length, 8, 'after two minutes');
});
test('DCI-T79 s2 one hour of looking is at most 120 lists of four projects', async (t) => {
  const d = ciDesk(t, { projects: FOUR }); for (let s = 0; s < 3600; s += 20) { await d.list(); if (s % 120 === 0) await d.gh.quiet(); d.clock.now += 20_000; } await d.gh.quiet(); assert.ok(d.gh.counted().length <= 120 && d.gh.counted().length >= 100, `${d.gh.counted().length} counted calls`); assert.ok(d.gh.of('rate').length <= 13, `${d.gh.of('rate').length} looks at the limit`);
});
test('DCI-T79 s3 nobody looks = nothing; a guest starts nothing', async (t) => {
  const d = ciDesk(t, { projects: [{ name: 'harbour', private: false }] }); d.gh.runs['acme/harbour'] = many(3); await d.gh.quiet(); d.clock.now += DAY; await d.gh.quiet(); assert.equal(d.gh.calls.length, 0);
  await d.watch({ as: 'guest' }); await d.ask('/api/ci/runs/gh-harbour-1000-1', { as: 'guest' }); await d.gh.quiet(); assert.equal(d.gh.calls.length, 0, 'a guest'); await d.watch({ as: 'agent' }); assert.ok(d.gh.calls.length >= 2, 'a named user');
  const off = ciDesk(t, { config: { github: { enabled: false } } }); await off.watch(); assert.equal(off.gh.calls.length, 0); assert.deepEqual((await off.list()).github, { state: 'off' }); const none = ciDesk(t, { hub: false }); await none.watch(); assert.deepEqual((await none.list()).github, { state: 'off' });
});
const PATHS = [/^rate_limit$/, /^repos\/acme\/harbour\/actions\/runs\?per_page=100(&page=[2-5])?$/, /^repos\/acme\/harbour\/actions\/runs\/\d+\/attempts\/\d+(\/jobs\?per_page=100)?$/, /^repos\/acme\/harbour\/actions\/jobs\/\d+\/logs$/];
test('DCI-T79 s4 every call reads, on a known path, with its limits', async (t) => {
  const d = ciDesk(t); const evil = '--method=DELETE $(touch x) -X POST'; d.gh.runs['acme/harbour'] = [ghRun({ id: 7, attempt: 2, title: evil, branch: evil, name: evil, actor: evil, event: evil }), ...many(150)]; d.gh.attempts['7/1'] = ghRun({ id: 7, attempt: 1 }); d.gh.jobs['7/1'] = d.gh.jobs['7/2'] = [ghJob({ id: 70, runId: 7, name: evil })]; d.gh.logs[70] = '2026-12-28T11:00:00.0000000Z hello\n';
  await d.fill(3); for (const id of ['gh-harbour-7-2', 'gh-harbour-7-1']) await d.run(id); await d.ask('/api/ci/runs/gh-harbour-7-2/log?job=j70&tail=1'); await d.gh.quiet();
  assert.deepEqual([...new Set(d.gh.calls.filter((c) => c.kind !== 'git').map((c) => c.kind))].sort(), ['attempt', 'jobs', 'log', 'rate', 'runs']);
  for (const c of d.gh.calls.filter((x) => x.kind !== 'git')) { const [verb, path, ...rest] = c.args; assert.equal(verb, 'api'); assert.ok(PATHS.some((p) => p.test(path)), path); assert.ok(rest.length === 0 || (rest.length === 2 && rest[0] === '--jq') || (rest.length === 1 && rest[0] === '--allow-escape-sequences' && c.kind === 'log'), rest.join(' '));
    assert.ok(!c.args.some((a) => /^(-X|-f|-F|--method|--input|--field|--raw-field|--hostname|-H|--header|--cache|--paginate)/.test(a)), c.args.join(' ')); assert.ok(c.args.every((a) => !a.includes('touch') && !a.includes('DELETE'))); assert.ok(c.opts.timeoutMs > 0 && c.opts.timeoutMs <= (c.kind === 'log' ? 60_000 : 30_000), `${c.kind} time limit ${c.opts.timeoutMs}`); assert.ok(c.opts.maxBytes > 0 && c.opts.maxBytes <= (c.kind === 'log' ? 8 * 1024 * 1024 + 1 : 2 * 1024 * 1024), `${c.kind} size limit ${c.opts.maxBytes}`); }
});
test('DCI-T79 s4 a slug or a number that is not one never starts a child', async () => {
  let started = 0; const at = { run: async () => { started++; return '{}'; }, dir: '/', env: {} }; const wrong = ['acme', '../../user', 'acme/harbour/../../x', 'acme/harbour?x=1', '-X/x', 'acme/har bour', '', null];
  for (const github of wrong) for (const fn of ['ghRunsPage', 'ghRunAttempt', 'ghRunJobs', 'ghJobLog']) { assert.equal(typeof rd[fn], 'function', fn); await assert.rejects(async () => rd[fn](at, { gh: 'gh', github, slug: github, page: 1, id: 7, runId: 7, jobId: 7, attempt: 1 }), undefined, `${fn} ${github}`); }
  assert.equal(started, 0);
});
test('DCI-T79 s5 a gh that throws is no unhandled rejection', async (t) => {
  const lost = []; const on = (e) => lost.push(e); process.on('unhandledRejection', on); t.after(() => process.off('unhandledRejection', on));
  for (const fail of [() => new Error('later'), () => { throw new Error('at once'); }]) { const d = ciDesk(t); d.record({ id: 'gate-20261228-101500-50020' }); d.gh.fail = fail; const a = await d.watch(); assert.equal(a.runs.length, 1); d.clock.now += 5 * MIN; await d.watch(); assert.equal((await d.list()).runs.length, 1); }
  const h = ciDesk(t); const real = h.hub; h.hub = () => { throw new Error('no hub'); }; h.open(); h.record({ id: 'gate-20261228-101500-50020' }); assert.equal((await h.list()).runs.length, 1, 'a hub that throws'); h.hub = real; await new Promise((r) => setImmediate(r)); assert.deepEqual(lost, []);
});
test('DCI-T79 s6 a run that the desk does not know is a 404 with no call', async (t) => {
  const d = ciDesk(t); d.gh.runs['acme/harbour'] = [ghRun({ id: 7, attempt: 2 })]; await d.watch(); const n = d.gh.calls.length; for (const id of ['gh-harbour-8-1', 'gh-harbour-7-3', 'gh-harbour-7-0', 'gh-lantern-7-1', 'gh-harbour-7', 'gh-harbour-7-2-1', 'gh-harbour-07-2']) { assert.equal((await d.ask(`/api/ci/runs/${id}`)).status, 404, id); assert.equal((await d.ask(`/api/ci/runs/${id}/log?job=j1`)).status, 404, id); } await d.gh.quiet(); assert.equal(d.gh.calls.length, n);
});
test('DCI-T79 s7 one gh at a time', async (t) => { const d = ciDesk(t, { projects: FOUR }); await d.fill(3); assert.equal(d.gh.most, 1); assert.ok(d.gh.counted().length >= 8); });
test('DCI-T79 s8 the two new files start no process and have no timer', () => { for (const f of ['ci-github.mjs', 'ci-view.mjs']) assert.doesNotMatch(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), /child_process|execFile|\bspawn|setInterval/, f); assert.ok(H); });
