// DCI-T94 [sev:high] Dev Desk T-0329: how the page asks for a log, and what it shows when there is none.
// Owner words (T-0112, kept by D4): "what are the error logs. Or logs in general, the same exact methodology need to be implemented here as well."
// s1 a local step asks with its bytes, as today, and never with `step`; a GitHub step asks with its number, and never with bytes it does not have. s2 `logs` false: the steps and times stand there with nothing to open, no download, no question. s3 a GitHub job that still runs: "Log after the job ends". s4 the download links.
// s5 the server could not cut the log by step (it answers `step: null`): the page says that this is the whole log of the job; with the step's own text it says nothing.
// s6 a log that is refused (502, 429, 413): the words of the server stand in the step, and the other steps stay.
// Mutants: `step=` is sent for a local run -> s1 red; the note of the whole log is left out -> s5 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { page, queryOf, settle, until } from './ci-page-rig.mjs';
import { RUN_GITHUB, RUN_GITHUB_LIVE, RUN_LOCAL } from './fixtures/ci-shape/shape.mjs';

const L = RUN_LOCAL.id, G = RUN_GITHUB.id; const downloads = (s) => s.all('a').map((a) => a.getAttribute('href')).filter((h) => /\/log\/download/.test(h));
test('DCI-T94 s1 the question for a step', async () => {
  const l = await page().open(L); await until(() => l.logs().length === 1); const a = queryOf(l.logs()[0]); assert.deepEqual([a.job, a.from, a.to, a.tail, a.step], ['test-shard-2-2', '200', '1900', '1', undefined]); l.done(); const g = await page().open(G); await until(() => g.logs().length === 1); const b = queryOf(g.logs()[0]); assert.deepEqual([b.job, b.step, b.tail, b.from, b.to], ['j9003', '2', '1', undefined, undefined]); assert.ok(g.logs()[0].startsWith(`/api/ci/runs/${G}/log?`)); await g.all('button', g.all('[data-step]')[0])[0].click(); await until(() => g.logs().length === 2); assert.equal(queryOf(g.logs()[1]).step, '1'); g.done();
});
test('DCI-T94 s2 no logs for this reader', async () => { for (const run of [RUN_LOCAL, RUN_GITHUB]) { const s = await page({ runs: { [run.id]: { ...run, logs: false } } }).open(run.id); await settle(); assert.equal(s.logs().length, 0, run.id); for (const st of s.all('[data-step]')) assert.equal(s.all('button', st).length, 0, 'nothing to open'); assert.equal(s.all('[data-step]').length, 3); assert.match(s.el.textContent, /18m 20s/); assert.deepEqual(downloads(s), []); s.done(); } });
test('DCI-T94 s3 a GitHub job that still runs', async () => { const s = await page().open(RUN_GITHUB_LIVE.id); assert.match(s.el.textContent, /Log after the job ends/); assert.equal(s.logs().length, 0); for (const st of s.all('[data-step]')) assert.equal(s.all('button', st).length, 0); assert.ok(s.all('a').some((a) => a.getAttribute('href') === RUN_GITHUB_LIVE.jobs[1].url), 'the way to GitHub'); await s.all('[data-job]').find((n) => n.dataset.job === 'j9101').click(); assert.doesNotMatch(s.el.textContent, /Log after the job ends/); assert.equal(s.all('button', s.all('[data-step]')[0]).length, 1); s.done(); });
test('DCI-T94 s4 the downloads', async () => { const l = await page().open(L); const base = (id) => `/api/ci/runs/${id}/log/download`; assert.deepEqual(downloads(l).map((h) => [h.split('?')[0], queryOf(h).job ?? null]), [[base(L), null], [base(L), 'test-shard-2-2']]); l.done(); const g = await page().open(G); assert.deepEqual(downloads(g).map((h) => [h.split('?')[0], queryOf(h).job ?? null]), [[base(G), 'j9003']], 'no download of all jobs: it would cost one call for each'); g.done(); });
test('DCI-T94 s5 the whole log in place of a step', async () => {
  for (const [step, says] of [[null, true], [2, false], [undefined, false]]) { const s = await page({ logStep: step }).open(G); await until(() => s.has('[data-n]')); assert.equal(/whole log of the job/i.test(s.el.textContent), says, String(step)); s.done(); }
  const l = await page({ logStep: null }).open(L); await until(() => l.has('[data-n]')); assert.doesNotMatch(l.el.textContent, /whole log of the job/i, 'never for a local run'); l.done();
});
test('DCI-T94 s6 a log that is refused', async () => {
  for (const [status, error, message] of [[502, 'not_read', 'GitHub did not give the log: timeout'], [429, 'budget', 'GitHub: no calls left for logs now'], [413, 'too_big', 'the log is over 8 bytes; open it on GitHub']]) { const s = await page({ log: () => ({ status, etag: null, body: { error, message } }) }).open(G); await until(() => s.el.textContent.includes(message), message); assert.equal(s.all('[data-n]').length, 0); assert.equal(s.all('[data-step]').length, 3); s.done(); }
});
