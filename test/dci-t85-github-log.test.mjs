// DCI-T85 [sev:critical] Dev Desk T-0329: the log of a GitHub job, on demand, in memory only, with no secret in it.
// Owner words (T-0112, kept by D4): "what are the error logs. Or logs in general, the same exact methodology need to be implemented here as well."
// s1 one call with the right words, kept for 10 minutes. s2 the text of one step; no byte order mark, no time before a line; previous and next pieces as for a local log. s3 the times do not add up: the whole log as one.
// s4 it is never on disk. s5 a planted secret is hidden in the title, the name of a step, the page and the download. s6 larger than 8 MB: 413; the 9th log drops the oldest. s7 no log before the job ends; no download of all jobs; the hour is used up: 429. s8 gh does not give the log: 502 not_read with one word, and a later try works; `step` in the answer: the number, or null for the whole log.
// Mutant: the memory handle skips filterPiece -> s5 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { H, MIN, NOW, ciDesk, ghJob, ghLog, ghRun, ghStep } from './ci-gh-rig.mjs';

const T = NOW - H; const RUN = '/api/ci/runs/gh-harbour-7-1'; const SECRET = 'zz-planted-value-0001';
const PARTS = [[T, ['Runner starts', 'ready']], [T + 60_000, ['##[group]Run vitest', ' FAIL  src/a.test.ts', `API_KEY=${SECRET}`, '\x1b[31mred words\x1b[0m', 'AssertionError: 2 is not 3']], [T + 120_000, ['Post job', 'done']]];
const STEPS = [ghStep(1, 'Set up job', 'success', T, T + 60_000), ghStep(2, `vitest run API_KEY=${SECRET}`, 'failure', T + 60_000, T + 120_000), ghStep(3, 'upload', 'skipped'), ghStep(4, 'Complete job', 'success', T + 120_000, T + 130_000)];
async function desk(t, { log = ghLog(PARTS), steps = STEPS, jobs = 1, ...o } = {}) {
  const d = ciDesk(t, o); d.gh.runs['acme/harbour'] = [ghRun({ id: 7, from: T, title: `Release API_KEY=${SECRET}` })]; d.gh.jobs['7/1'] = Array.from({ length: jobs }, (_, i) => ghJob({ id: 71 + i, runId: 7, name: `job ${i}`, from: T, to: T + 130_000, steps })); for (let i = 0; i < jobs; i++) d.gh.logs[71 + i] = log; await d.watch(); await d.run('gh-harbour-7-1'); return d;
}
const log = (d, q = 'job=j71&tail=1') => d.ask(`${RUN}/log?${q}`);

test('DCI-T85 s1 one call, with the flag for escape sequences, kept ten minutes', async (t) => {
  const d = await desk(t); assert.equal(d.gh.of('log').length, 0, 'opening a run reads no log'); const a = await log(d); assert.equal(a.status, 200, a.text); await log(d, 'job=j71&step=2&tail=1'); await d.ask(`${RUN}/log/download?job=j71`); assert.deepEqual(d.gh.of('log').map((c) => c.args), [['api', 'repos/acme/harbour/actions/jobs/71/logs', '--allow-escape-sequences']]);
  d.clock.now += 9 * MIN; await log(d); d.clock.now += 9 * MIN; await log(d); assert.equal(d.gh.of('log').length, 1, 'ten minutes from the last look'); d.clock.now += 11 * MIN; await log(d); assert.equal(d.gh.of('log').length, 2);
  const two = await desk(t); await Promise.all([log(two), log(two, 'job=j71&step=2&tail=1'), log(two)]); assert.equal(two.gh.of('log').length, 1, 'three at once ask once');
});
test('DCI-T85 s2 the text of a step', async (t) => {
  const d = await desk(t); const step = async (n) => (await log(d, `job=j71&step=${n}&tail=1`)).json; assert.equal((await step(1)).text, 'Runner starts\nready\n'); const two = await step(2); assert.deepEqual(two.text.split('\n').filter((l) => !/API_KEY/.test(l)), ['##[group]Run vitest', ' FAIL  src/a.test.ts', 'red words', 'AssertionError: 2 is not 3', '']); assert.equal((await step(4)).text, 'Post job\ndone\n'); assert.equal((await step(3)).text, '', 'a step that did not run'); assert.equal(two.eof, true);
  const whole = (await log(d)).json; assert.equal(whole.job, 'j71'); assert.equal(whole.text.split('\n').length, 10); assert.ok(!whole.text.includes('﻿')); assert.doesNotMatch(whole.text, /^\d{4}-\d\d-\d\dT/m); for (const q of ['job=j71&step=99', 'job=j71&step=x', 'job=j99', 'job=checks']) assert.ok([400, 404].includes((await log(d, q)).status), q);
  const part = (await log(d, `job=j71&step=1&from=0&to=8`)).json; assert.ok('Runner starts\nready\n'.startsWith(part.text) && part.to <= 8, JSON.stringify(part)); const rest = (await log(d, `job=j71&step=1&from=${part.to}`)).json; assert.equal(part.text + rest.text, 'Runner starts\nready\n');
});
test('DCI-T85 s2 a line with no time goes with the line before it', async (t) => { const d = await desk(t, { log: ghLog(PARTS).replace('AssertionError', 'first\nsecond line of it\n2026-12-28T11:01:00.9000000Z AssertionError') }); assert.match((await log(d, 'job=j71&step=2&tail=1')).json.text, /first\nsecond line of it\nAssertionError/); });
test('DCI-T85 s3 the times do not add up: the whole log', async (t) => {
  for (const [what, steps] of [['a start that goes back', [ghStep(1, 'a', 'success', T + 60_000, T + 61_000), ghStep(2, 'b', 'success', T, T + 5000)]], ['all lines in one step', [ghStep(1, 'a', 'success', T, T + 1000), ghStep(2, 'b', 'success', T + 50 * MIN, T + 51 * MIN)]]]) { const d = await desk(t, { steps }); const r = (await log(d, 'job=j71&step=2&tail=1')).json; assert.match(r.text, /Runner starts[\s\S]*done\n$/, what); }
  const none = await desk(t, { steps: [] }); assert.match((await log(none)).json.text, /Runner starts[\s\S]*done\n$/);
});
test('DCI-T85 s4 never a file', async (t) => {
  const d = await desk(t); const before = readdirSync(d.top, { recursive: true }).sort(); await log(d); await d.ask(`${RUN}/log/download?job=j71`); d.clock.now += 3 * MIN; await d.watch(); assert.deepEqual(readdirSync(d.top, { recursive: true }).sort(), before); assert.deepEqual(readdirSync(d.dataDir), ['ci-github.json']); for (const w of ['Runner starts', 'AssertionError', SECRET]) assert.ok(!readFileSync(join(d.dataDir, 'ci-github.json'), 'utf8').includes(w), w);
});
test('DCI-T85 s5 a planted secret is hidden everywhere', async (t) => {
  const d = await desk(t); const texts = { list: (await d.ask('/api/ci/runs')).text, run: (await d.ask(RUN)).text, page: (await log(d)).text, step: (await log(d, 'job=j71&step=2&tail=1')).text, download: (await d.ask(`${RUN}/log/download?job=j71`)).text }; for (const [where, text] of Object.entries(texts)) { assert.ok(!text.includes(SECRET), where); assert.match(text, /\[hidden\]/, `${where}: the place is still there`); }
  assert.ok(d.gh.logs[71].includes(SECRET)); const down = await d.ask(`${RUN}/log/download?job=j71`); assert.equal(down.status, 200); assert.match(down.headers['content-disposition'], /attachment; filename="gh-harbour-7-1-j71\.log"/); assert.equal(down.text.split('\n').length, 10); assert.ok(!down.text.includes('\x1b')); const at = texts.page.indexOf('API_KEY'); assert.ok(at > 0); for (let from = 0; from < 90; from += 7) assert.ok(!(await log(d, `job=j71&from=${from}`)).text.includes(SECRET), `from ${from}`); for (let from = 0; from < 90; from += 7) assert.ok(!(await log(d, `job=j71&step=2&from=${from}`)).text.includes(SECRET), `step, from ${from}`);
});
test('DCI-T85 s6 the largest log, and how many are kept', async (t) => {
  const line = `${new Date(T).toISOString().slice(0, -1)}1234Z ${'x'.repeat(500)}\n`; const big = await desk(t, { log: line.repeat(Math.ceil(8 * 1024 * 1024 / line.length) + 5) }); const r = await log(big); assert.deepEqual([r.status, r.json.error], [413, 'too_big']); assert.equal((await big.ask(`${RUN}/log/download?job=j71`)).status, 413); assert.equal((await big.ask(RUN)).status, 200);
  const d = await desk(t, { jobs: 9 }); for (let i = 0; i < 9; i++) { await log(d, `job=j${71 + i}&tail=1`); d.clock.now += 1000; } assert.equal(d.gh.of('log').length, 9); await log(d, 'job=j79&tail=1'); await log(d, 'job=j72&tail=1'); assert.equal(d.gh.of('log').length, 9, 'eight are kept'); await log(d, 'job=j71&tail=1'); assert.equal(d.gh.of('log').length, 10, 'the oldest was dropped');
});
test('DCI-T85 s7 refusals', async (t) => {
  const d = ciDesk(t); d.gh.runs['acme/harbour'] = [ghRun({ id: 7, status: 'in_progress', from: T })]; d.gh.jobs['7/1'] = [ghJob({ id: 71, runId: 7, status: 'in_progress', from: T })]; d.gh.logs[71] = ghLog(PARTS); await d.watch(); await d.run('gh-harbour-7-1'); assert.equal((await log(d)).status, 404); assert.equal(d.gh.of('log').length, 0);
  const e = await desk(t); const all = await e.ask(`${RUN}/log/download`); assert.equal(all.status, 400, 'a download names one job'); assert.equal(e.gh.of('log').length, 0); const f = await desk(t, { jobs: 180 }); await f.run('gh-harbour-7-1'); f.gh.jobs['7/1'] = []; let last = null; for (let i = 0; i < 100 && last?.status !== 429; i++) last = await log(f, `job=j${71 + i}&tail=1`);
  assert.ok(f.gh.of('log').length <= 30 || last.status === 429, 'at most 30 logs an hour, or the room for jobs and logs'); for (let i = 0; i < 180 && last.status !== 429; i++) { f.clock.now += 1000; last = await log(f, `job=j${71 + (i % 100)}&tail=1`); } assert.deepEqual([last.status, last.json.error], [429, 'budget']); assert.equal(typeof last.json.message, 'string'); assert.ok(f.gh.of('log', 'jobs', 'attempt').length <= 170);
});
test('DCI-T85 s8 gh does not give the log', async (t) => {
  const d = await desk(t); d.gh.fail = (c) => (c.kind === 'log' ? Object.assign(new Error('Command failed: zz-raw-error'), { code: 1 }) : null); for (const p of [`${RUN}/log?job=j71&step=2&tail=1`, `${RUN}/log/download?job=j71`]) { const r = await d.ask(p); assert.deepEqual([r.status, r.json.error], [502, 'not_read'], p); assert.doesNotMatch(r.text, /zz-raw|secret place|Command/); } assert.equal((await d.ask(RUN)).json.jobs.length, 1); d.gh.fail = () => null; d.clock.now += 31_000; assert.equal((await log(d)).status, 200);
  assert.equal((await log(d, 'job=j71&step=2&tail=1')).json.step, 2); assert.equal((await log(d)).json.step, null); const w = await desk(t, { steps: [ghStep(1, 'a', 'success', T + 60_000, T + 61_000), ghStep(2, 'b', 'success', T, T + 5000)] }); assert.equal((await log(w, 'job=j71&step=2&tail=1')).json.step, null);
});
