// DCI-T80 [sev:critical] Dev Desk T-0329: the CI tab slows down and stops by itself, and says so.
// Owner words (29 Dec, D4, verbatim): "If we can pull Git CI here, that will be much more easier for us to see things"
// The login of gh is shared with the Claude sessions of the machine, so the tab never uses the last calls (plan 6.3).
// s1 2,000 or more left: every 2 min, ok. s2 1,000 to 1,999: every 5 min, slow. s3 under 1,000, or not known: no call, paused, the rows stay with their time.
// s4 never more than 300 counted calls in 60 minutes; the page says paused, and it goes on when the hour has room. s5 jobs and logs stop at 170, the list goes on.
// s6 GitHub not reached: the rows stay, one word, and the next try waits 2, 4, 8, 10, 10 min. s7 no raw error text anywhere.
// s8 the count of the hour outlives a restart, calls for jobs too. s9 a kept count that is old, broken or from the future never stops the tab for longer than one hour, and the rows stay.
// s10 an open run page that asks the desk every minute makes no counted call while `hour` or `limit` lasts, and gets its jobs after it.
// Mutants: the kept count is not read at the start -> s8 red; a time from the future is believed -> s9 red; the floor 1000 becomes 0 -> s3 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { H, MIN, NOW, ciDesk, ghJob, ghRun, iso } from './ci-gh-rig.mjs';

const one = (o = {}) => [ghRun({ id: 7, ...o })];
// Looks every minute for `min` minutes; the minutes at which a list was asked.
async function rounds(d, min, step = MIN) { const t0 = d.clock.now; const n = d.gh.calls.length; for (let x = 0; x < min * MIN; x += step) { await d.watch(); d.clock.now += step; } return d.gh.calls.slice(n).filter((c) => c.kind === 'runs').map((c) => Math.round((c.at - t0) / MIN)); }

test('DCI-T80 s1 s2 the pace: 2 min, 5 min when fewer than 2,000 calls are left', async (t) => {
  const d = ciDesk(t); d.gh.runs['acme/harbour'] = one(); assert.deepEqual(await rounds(d, 11), [0, 2, 4, 6, 8, 10]); let g = (await d.list()).github; assert.deepEqual([g.state, g.why, g.left, g.perHour], ['ok', null, 4800, 300]);
  const s = ciDesk(t); s.gh.runs['acme/harbour'] = one(); s.gh.left = 1500; assert.deepEqual(await rounds(s, 11), [0, 5, 10]); g = (await s.list()).github; assert.deepEqual([g.state, g.left], ['slow', 1500]); assert.equal(g.readAt, iso(NOW + 10 * MIN));
  const e = ciDesk(t); e.gh.runs['acme/harbour'] = one(); e.gh.left = 2000; assert.deepEqual(await rounds(e, 5), [0, 2, 4], '2,000 is still ok');
});
for (const [what, left] of [['900 left', 900], ['999 left', 999], ['no answer', null]]) test(`DCI-T80 s3 ${what}: no call, paused, the rows stay`, async (t) => {
  const d = ciDesk(t); d.gh.runs['acme/harbour'] = one(); await d.watch(); d.gh.left = left; d.clock.now += 6 * MIN; const before = d.gh.counted().length; for (let i = 0; i < 10; i++) { await d.watch(); d.clock.now += MIN; }
  assert.equal(d.gh.counted().length, before, 'no counted call'); const l = await d.list(); assert.deepEqual(l.runs.map((r) => r.id), ['gh-harbour-7-1']); assert.equal(l.github.state, 'paused'); assert.equal(l.github.readAt, iso(NOW), 'the time of the rows'); assert.ok(Date.parse(l.github.next) > NOW + 6 * MIN, `the next read: ${l.github.next}`);
  await d.ask('/api/ci/runs/gh-harbour-7-1'); await d.gh.quiet(); assert.equal(d.gh.counted().length, before, 'and no jobs'); d.gh.left = 4000; d.clock.now += H; await d.watch(); assert.equal(d.gh.counted().length, before + 1, 'it goes on when there is room'); assert.equal((await d.list()).github.state, 'ok');
});
test('DCI-T80 s3 1,000 left is slow, not paused', async (t) => { const d = ciDesk(t); d.gh.runs['acme/harbour'] = one(); d.gh.left = 1000; await d.watch(); assert.equal((await d.list()).github.state, 'slow'); assert.equal(d.gh.of('runs').length, 1); });

test('DCI-T80 s4 never more than 300 counted calls in any 60 minutes', async (t) => {
  const d = ciDesk(t, { projects: ['harbour', 'lantern', 'quay', 'tide'].map((name) => ({ name })), config: { github: { everyMs: 10_000, slowMs: 10_000 } } }); let paused = null;
  for (let i = 0; i < 6 * 60 * 1.6; i++) { await d.watch(); const g = d.ci.github ? (await d.list()).github : null; if (g?.state === 'paused' && !paused) paused = { ...g, at: d.clock.now }; d.clock.now += 10_000; }
  const at = d.gh.counted().map((c) => c.at); let most = 0; for (let a = 0, b = 0; b < at.length; b++) { while (at[a] <= at[b] - H) a++; most = Math.max(most, b - a + 1); } assert.ok(most <= 300, `${most} calls in 60 minutes`); assert.ok(most > 240, `the case reaches the limit: ${most}`);
  assert.ok(paused, 'the page was told'); assert.deepEqual([paused.used, paused.perHour], [300, 300]); assert.ok(Date.parse(paused.next) > paused.at); assert.ok(at.at(-1) > NOW + H, 'it went on after the hour');
});
test('DCI-T80 s5 jobs stop at 170 an hour, the list goes on', async (t) => {
  const d = ciDesk(t); d.gh.runs['acme/harbour'] = Array.from({ length: 200 }, (_, i) => ghRun({ id: 1000 - i, from: NOW - (i + 1) * MIN })); for (let i = 0; i < 200; i++) d.gh.jobs[`${1000 - i}/1`] = [ghJob({ id: 5000 + i, runId: 1000 - i })]; await d.fill(2);
  for (let i = 0; i < 200; i++) { await d.ask(`/api/ci/runs/gh-harbour-${1000 - i}-1`); await d.gh.quiet(); } assert.equal(d.gh.of('jobs', 'log', 'attempt').length, 170); const n = d.gh.of('runs').length; d.clock.now += 6 * MIN; await d.watch(); assert.equal(d.gh.of('runs').length, n + 1);
  const r = await d.ask('/api/ci/runs/gh-harbour-801-1'); assert.equal(r.status, 200, 'the run still opens, with what is known'); assert.deepEqual([r.json.jobs, r.json.total, r.json.jobsWhy], [[], null, 'hour'], 'and it says why');
});
test('DCI-T80 s6 GitHub not reached: the rows stay, one word, and the tries wait 2, 4, 8, 10, 10 min', async (t) => {
  const d = ciDesk(t); d.gh.runs['acme/harbour'] = one(); d.record({ id: 'gate-20261228-101500-50020' }); await d.watch(); d.gh.fail = (c) => (c.kind === 'runs' ? Object.assign(new Error('Command failed'), { killed: true, signal: 'SIGKILL' }) : null); d.clock.now = NOW + 2 * MIN;
  const at = await rounds(d, 36); assert.deepEqual(at, [0, 2, 6, 14, 24, 34]); const l = await d.list(); assert.deepEqual(l.runs.map((r) => r.id).sort(), ['gate-20261228-101500-50020', 'gh-harbour-7-1']); assert.deepEqual([l.github.state, l.github.why, l.github.readAt], ['failed', 'timeout', iso(NOW)]);
  d.gh.fail = () => null; d.clock.now += 11 * MIN; await d.watch(); assert.deepEqual([(await d.list()).github.state, (await d.list()).github.why], ['ok', null], 'well again');
});
test('DCI-T80 s7 the raw text of a failed gh is in no answer, no log line and no file', async (t) => {
  const said = []; const real = console.error; console.error = (...a) => said.push(a.join(' ')); t.after(() => { console.error = real; }); const d = ciDesk(t); d.gh.runs['acme/harbour'] = one(); await d.watch(); d.gh.fail = () => Object.assign(new Error('Command failed: gh api zz-raw-error'), { code: 1 }); d.clock.now += 6 * MIN; await d.watch(); const a = await d.ask('/api/ci/runs'); const b = await d.ask('/api/ci/runs/gh-harbour-7-1'); await d.gh.quiet();
  assert.doesNotMatch(a.text + b.text + said.join('\n') + readFileSync(d.kept, 'utf8'), /zz-raw-error|secret place|zz-maker|Command failed/);
});
// The most calls in any 60 minutes.
const mostIn = (at) => { let most = 0; for (let a = 0, b = 0; b < at.length; b++) { while (at[a] <= at[b] - H) a++; most = Math.max(most, b - a + 1); } return most; };
test('DCI-T80 s8 the count of the hour outlives a restart', async (t) => {
  const d = ciDesk(t, { config: { github: { perHour: 30, everyMs: 10_000, slowMs: 10_000 } } }); d.gh.runs['acme/harbour'] = Array.from({ length: 20 }, (_, i) => ghRun({ id: 40 - i, from: NOW - (i + 1) * MIN })); for (let i = 0; i < 20; i++) d.gh.jobs[`${40 - i}/1`] = [ghJob({ id: 400 + i, runId: 40 - i })]; await d.watch();
  for (let i = 0; i < 5; i++) await d.run(`gh-harbour-${40 - i}-1`); const used = d.gh.counted().length; assert.equal(used, 6); d.open(); assert.equal((await d.list()).github.used >= used, true, 'the calls for jobs, right after them'); await d.gh.quiet();
  for (let i = 0; i < 70 * 6; i++) { if (i % 7 === 0) d.open(); await d.watch(); d.clock.now += 10_000; } const at = d.gh.counted().map((c) => c.at); assert.ok(mostIn(at) <= 30, `${mostIn(at)} calls in 60 minutes with a restart each minute`); assert.ok(at.length > 30, 'and it goes on after the hour');
  d.clock.now += 2 * H; d.open(); d.gh.gate = () => new Promise(() => {}); assert.equal((await d.list()).github.used, 0, 'calls of two hours ago do not count');
});
test('DCI-T80 s9 a kept count that is wrong never stops the tab for good', async (t) => {
  const d = ciDesk(t, { config: { github: { perHour: 30, everyMs: 10_000, slowMs: 10_000 } } }); d.gh.runs['acme/harbour'] = one(); for (let i = 0; i < 40; i++) { await d.watch(); d.clock.now += 10_000; } assert.equal((await d.list()).github.state, 'paused'); const good = JSON.parse(readFileSync(d.kept, 'utf8')); const mine = Object.keys(good).filter((k) => !['v', 'projects'].includes(k)); assert.ok(mine.length > 0, 'the count is in the kept file');
  const move = (v, by) => (typeof v === 'number' && v > 1e12 ? v + by : typeof v === 'string' && Date.parse(v) > 1e12 ? iso(Date.parse(v) + by) : Array.isArray(v) ? v.map((x) => move(x, by)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, move(x, by)])) : v); const start = d.clock.now;
  const wrong = { 'from the future': (v) => move(v, 3650 * 24 * H), 'an hour old': (v) => move(v, -61 * MIN), text: () => 'zz', nothing: () => null, 'a large number': () => 1e15, 'an object': () => ({ zz: 1 }), 'rows of text': () => Array(500).fill('zz'), 'times that are none': () => Array(500).fill({ at: 'soon', kind: 7 }), 'rows of nothing': () => Array(500).fill(null) };
  for (const [what, fn] of Object.entries(wrong)) { d.clock.now = start; writeFileSync(d.kept, JSON.stringify({ ...good, ...Object.fromEntries(mine.map((k) => [k, fn(good[k])])) })); d.open(); const n = d.gh.counted().length; const l = await d.watch(); assert.deepEqual(l.runs.map((r) => r.id), ['gh-harbour-7-1'], `${what}: the rows stay`); for (let i = 0; i < 13 && d.gh.counted().length === n; i++) { d.clock.now += 5 * MIN; await d.watch(); } assert.ok(d.gh.counted().length > n, `${what}: no call in 65 minutes`); }
});
test('DCI-T80 s10 a waiting run page costs no call', async (t) => {
  for (const why of ['limit', 'hour']) {
    const d = ciDesk(t, why === 'hour' ? { config: { github: { perHour: 20, everyMs: 10_000, slowMs: 10_000 } } } : {}); d.gh.runs['acme/harbour'] = one(); d.gh.jobs['7/1'] = [ghJob({ id: 70, runId: 7 })]; if (why === 'hour') for (let i = 0; i < 30; i++) { await d.watch(); d.clock.now += 10_000; } else { await d.watch(); d.gh.left = 900; d.clock.now += 6 * MIN; await d.watch(); }
    const n = d.gh.counted().length; for (let i = 0; i < 30; i++) { const r = await d.run('gh-harbour-7-1'); assert.deepEqual([r.jobsWhy, r.jobs.length], [why, 0]); d.clock.now += MIN; } assert.equal(d.gh.counted().length, n, `${why}: no counted call in 30 minutes`); d.gh.left = 4000; d.clock.now += 40 * MIN; await d.run('gh-harbour-7-1'); d.clock.now += MIN; const r = await d.run('gh-harbour-7-1'); assert.deepEqual([r.jobsWhy, r.jobs.length], [null, 1], `${why}: the jobs come after it`);
  }
});
