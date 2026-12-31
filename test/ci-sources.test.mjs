// Seam: the CI tab's sources (T-0112, plan 3.2 to 3.4), seen the way the page sees them: openCi over a temp
// copy of test/fixtures/ci, behind createDeskServer, read through GET /api/ci/runs and /api/ci/runs/<id>.
// DCI-T1 replay states, DCI-T2 replay step sections, DCI-T3 nightly, DCI-T4 record source and the merge rule.
// Written from the plan, not from src/ci.mjs. One mutation per id, to try once src/ci.mjs is green (result noted here):
//   T1: map `interrupted` to failed instead of cancelled (the interrupted test goes red).
//   T2: match sections by label text instead of order and kind (the setup-node two-marker test goes red).
//   T3: drop the "across midnight" day carry (the 23:50 run's step 3 seconds go negative, red).
//   T31: pick the expected run from any root, newest first (root b's 1-job red run wins, nothing expected, red).
//   T4: read the pid's start time from field 22 counted from the line start (the record checks go red).
// Mutation results (aa745ef, 2026-12-08, each id's tests run alone on a scratch copy of the source, then restored):
//   T1 y (interrupted -> failed); T2 y (a uses row takes one marker line only: the header's label-text idea did not
//   match the code); T3 y (no day carry past midnight); T4 y (alive() ignores pidStart: the fixture pids have plain
//   comm, so the first-`)` mutation is pinned by DCI-T5 instead); T31 y 2/2 (expected template = newest from any root).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';

const FIX = fileURLToPath(new URL('./fixtures/ci/', import.meta.url));
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], maxBuilding: 8, similarAt: 0.5, models: {} };
const NOW = Date.parse('2026-12-09T00:00:00Z'); // the injected clock: every fixture run lies before it
const RA = 'roots/a/testing/reports/ci'; const RB = 'roots/b/testing/reports/ci';

// A fresh temp copy of the fixture tree per test: tests change files, mtimes and proc entries freely there.
function ciHome(t) {
  const dir = mkdtempSync(join(tmpdir(), 'dci-src-'));
  cpSync(FIX, dir, { recursive: true });
  const last = join(dir, 'replay-home/last.json');
  writeFileSync(last, readFileSync(last, 'utf8').replaceAll('__FIXTURE_ROOT__', dir));
  // nightly states read file mtimes against the clock: pin them 3 h before NOW, whatever day the suite runs
  const old = new Date(NOW - 3 * 3600_000);
  for (const n of readdirSync(join(dir, 'nightly'))) utimesSync(join(dir, 'nightly', n), old, old);
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const ciBlock = (dir, extra = {}) => ({ enabled: true, publicLogs: true, runsDir: join(dir, 'runs'), replayRoots: [join(dir, RA), join(dir, RB)],
  replayHome: join(dir, 'replay-home'), nightlyDir: join(dir, 'nightly'), ...extra });
async function ciDesk(t, dir, { config = {}, now = NOW, statFile, tickets = () => [] } = {}) {
  const { openCi } = await import('../src/ci.mjs'); // inside the test, so a missing module is one red per test
  const ci = openCi(ciBlock(dir, config), { home: dir, now: () => now, procRoot: join(dir, 'proc'), statFile, tickets });
  const server = createDeskServer(openStore(':memory:', CONFIG), { ci });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async (path) => {
    const res = await fetch(base + path, { headers: { 'x-desk-user': 'manager' } });
    const text = await res.text(); let body; try { body = JSON.parse(text); } catch { body = text; }
    return { status: res.status, body };
  };
  const list = async (q = 'days=90') => { const r = await get(`/api/ci/runs?${q}`); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
  const run = async (id) => { const r = await get(`/api/ci/runs/${id}`); assert.equal(r.status, 200, `${id}: ${JSON.stringify(r.body)}`); return r.body; };
  return { get, list, run };
}
const row = (l, id) => { const r = l.runs.find((x) => x.id === id); assert.ok(r, `no row ${id} in ${l.runs.map((x) => x.id).join(', ')}`); return r; };
const job = (rec, key) => { const j = rec.jobs.find((x) => x.key === key); assert.ok(j, `no job ${key} in ${rec.jobs.map((x) => x.key).join(', ')}`); return j; };
const step = (j, i) => { const s = j.steps.find((x) => x.index === i); assert.ok(s, `no step ${i} in ${j.key}`); return s; };
const editJson = (file, fn) => { const o = JSON.parse(readFileSync(file, 'utf8')); fn(o); writeFileSync(file, JSON.stringify(o, null, 1)); };
const section = (file, s) => readFileSync(file).subarray(s.logFrom, s.logTo).toString('utf8');
const ago = (file, ms) => { const t = new Date(NOW - ms); utimesSync(file, t, t); };

// ---- DCI-T1 replay ------------------------------------------------------------------------------

test('DCI-T1 a red replay is failed: the failed shard, the fold job and the stage roll-up all say so', async (t) => {
  const d = await ciDesk(t, ciHome(t));
  const r = row(await d.list(), 'replay-20261207-232458');
  assert.deepEqual([r.state, r.kind, r.name, r.branch, r.sha], ['failed', 'replay', 'ci:replay', 'fix/2026-12-05-scan-results', '066220ca2a6a397dd9cbee17f796965e9b33a16d']);
  assert.deepEqual(r.stages.map((s) => s.group), ['checks', 'test', 'image', 'e2e', 'e2e-cad-dispatch', 'nuke-proof'], 'real stage order');
  const st = Object.fromEntries(r.stages.map((s) => [s.group, [s.state, s.shards]]));
  assert.deepEqual([st.checks[0], st.test, st.e2e, st['nuke-proof'][0]], ['passed', ['failed', 4], ['passed', 4], 'skipped']);
  const rec = await d.run('replay-20261207-232458');
  const shard = job(rec, 'test-shard-4-4');
  assert.deepEqual([shard.state, shard.group, shard.shard], ['failed', 'test', { index: 4, total: 4 }]);
  assert.deepEqual([step(shard, 10).state, step(shard, 10).exit], ['failed', 1], 'vitest exit 1');
  assert.equal(step(shard, 11).state, 'skipped', 'upload-artifact');
  assert.equal(step(shard, 12).state, 'passed', 'the if: always() teardown ran');
  assert.equal(job(rec, 'test').state, 'failed', 'the fold job is red');
  assert.equal(job(rec, 'checks').state, 'passed');
  const nuke = job(rec, 'nuke-proof'); assert.equal(nuke.state, 'skipped');
  assert.match(JSON.stringify(nuke), /is false for event push/, 'the skip reason is kept');
});

test('DCI-T1 a green replay is passed and shows both stamp chips; the red one only "tried"', async (t) => {
  const d = await ciDesk(t, ciHome(t)); const l = await d.list();
  const g = row(l, 'replay-20261206-101500');
  assert.equal(g.state, 'passed');
  assert.deepEqual([g.stamps.green, g.stamps.tried], [true, true]);
  const red = row(l, 'replay-20261207-232458');
  assert.deepEqual([red.stamps.green, red.stamps.tried], [false, true]);
  assert.ok(g.stages.every((s) => s.state === 'passed' || s.state === 'skipped'));
});

test('DCI-T1 an interrupted replay is cancelled, its interrupted job cancelled, the exit-130 step failed', async (t) => {
  const d = await ciDesk(t, ciHome(t));
  assert.equal(row(await d.list(), 'replay-20261205-140000').state, 'cancelled');
  const rec = await d.run('replay-20261205-140000');
  const j = job(rec, 'test-shard-1-4');
  assert.equal(j.state, 'cancelled');
  assert.deepEqual([step(j, 10).state, step(j, 10).exit], ['failed', 130]);
  assert.equal(step(j, 11).state, 'skipped');
  assert.equal(step(j, 12).state, 'passed');
});

test('DCI-T1 a replay with no verdict is running only while last.json names it and its pid is alive', async (t) => {
  const dir = ciHome(t);
  const d = await ciDesk(t, dir); const l = await d.list();
  const r = row(l, 'replay-20261208-091500');
  assert.equal(r.state, 'running');
  assert.ok(Math.abs(r.seconds - (NOW - Date.parse('2026-12-08T03:45:00.000Z')) / 1000) < 2, `running seconds from the clock: ${r.seconds}`);
  const rec = await d.run('replay-20261208-091500');
  assert.equal(job(rec, 'checks').state, 'passed');
  assert.equal(job(rec, 'test-shard-1-4').state, 'running');
  // the pid is gone: died without a verdict
  rmSync(join(dir, 'proc/422093'), { recursive: true });
  const gone = row(await (await ciDesk(t, dir)).list(), 'replay-20261208-091500');
  assert.equal(gone.state, 'cancelled'); assert.match(gone.note, /runner died, no verdict/);
});

test('DCI-T1 a live pid that last.json does not point at proves nothing: that report is cancelled', async (t) => {
  const dir = ciHome(t);
  editJson(join(dir, 'replay-home/last.json'), (o) => { o.json = join(dir, RA, 'replay-20261207-232458.json'); });
  const r = row(await (await ciDesk(t, dir)).list(), 'replay-20261208-091500');
  assert.equal(r.state, 'cancelled'); assert.match(r.note, /runner died/);
});

test('DCI-T1 a dead replay (result null, not in last.json) is cancelled "runner died, no verdict"', async (t) => {
  const r = row(await (await ciDesk(t, ciHome(t))).list(), 'replay-20261204-200000');
  assert.equal(r.state, 'cancelled'); assert.match(r.note, /runner died, no verdict/);
});

test('DCI-T1 two roots with one stamp: the second root gets -2; its refused step (skipped + exit 2) is failed', async (t) => {
  const d = await ciDesk(t, ciHome(t)); const l = await d.list();
  assert.equal(row(l, 'replay-20261207-232458').branch, 'fix/2026-12-05-scan-results', 'root a keeps the plain id');
  assert.equal(row(l, 'replay-20261207-232458-2').branch, 'feature/t-0092-two-roots');
  const checks = job(await d.run('replay-20261207-232458-2'), 'checks');
  assert.equal(checks.state, 'failed');
  assert.equal(step(checks, 0).state, 'skipped', 'checkout skip has no exit');
  assert.equal(step(checks, 1).state, 'failed', 'setup-node exit 1');
  const refused = step(checks, 3);
  assert.deepEqual([refused.state, refused.exit], ['failed', 2], 'exit is checked before skipped');
  assert.match(refused.why, /secrets are not replayable/);
  assert.equal(step(checks, 4).state, 'skipped');
  assert.equal(step(checks, 5).state, 'passed');
});

test('DCI-T1 continue-on-error: the red step is warned and the job passes with a note; timedOut adds a why', async (t) => {
  const dir = ciHome(t);
  editJson(join(dir, RA, 'replay-20261207-232458.json'), (o) => {
    const j = o.jobs.find((x) => x.job === 'test shard 4/4'); j.continueOnError = true;
    const k = o.jobs.find((x) => x.job === 'test shard 3/4'); k.steps[10].exit = 124; k.steps[10].timedOut = true; k.result = 'red';
  });
  const rec = await (await ciDesk(t, dir)).run('replay-20261207-232458');
  const warned = job(rec, 'test-shard-4-4');
  assert.equal(warned.state, 'passed'); assert.match(JSON.stringify(warned.note ?? ''), /continue-on-error/);
  assert.equal(step(warned, 10).state, 'warned');
  const timed = step(job(rec, 'test-shard-3-4'), 10);
  assert.equal(timed.state, 'failed'); assert.match(timed.why, /timed out/);
});

test('DCI-T1 a replay of another workflow file names it after the run', async (t) => {
  const dir = ciHome(t);
  editJson(join(dir, RA, 'replay-20261206-101500.json'), (o) => { o.workflow = '.github/workflows/nightly-e2e.yml'; });
  const r = row(await (await ciDesk(t, dir)).list(), 'replay-20261206-101500');
  assert.match(r.name, /^ci:replay \(nightly-e2e/);
});

// ---- DCI-T2 replay step sections ----------------------------------------------------------------

test('DCI-T2 step offsets cut exactly each step\'s marker lines out of the job log', async (t) => {
  const dir = ciHome(t);
  const shard = job(await (await ciDesk(t, dir)).run('replay-20261207-232458'), 'test-shard-4-4');
  const file = join(dir, RA, 'replay-20261207-232458/test-shard-4-4.log');
  const vitest = section(file, step(shard, 10));
  assert.ok(vitest.startsWith('── run   vitest (node:22-bookworm'), vitest.slice(0, 80));
  assert.match(vitest.trimEnd(), /── RED   vitest .* exit 1 · 1544\.6s$/);
  assert.match(vitest, /AssertionError: expected/);
  assert.ok(section(file, step(shard, 0)).startsWith('── run   runner disk guard'));
  assert.match(section(file, step(shard, 0)).trimEnd(), /exit 0 · 0\.9s$/);
  assert.ok(section(file, step(shard, 1)).startsWith('── skip  actions/checkout'));
  assert.ok(section(file, step(shard, 12)).startsWith('── run   tear down the stack'));
  for (let i = 1; i < shard.steps.length; i++) assert.ok(shard.steps[i - 1].logTo <= shard.steps[i].logFrom, `step ${i} starts after step ${i - 1} ends`);
});

test('DCI-T2 a setup-node row with two marker lines (ok then RED) takes both; the refused row takes its one RED line', async (t) => {
  const dir = ciHome(t);
  const checks = job(await (await ciDesk(t, dir)).run('replay-20261207-232458-2'), 'checks');
  const file = join(dir, RB, 'replay-20261207-232458/checks.log');
  const setup = section(file, step(checks, 1));
  assert.match(setup, /^── ok    actions\/setup-node/); assert.match(setup, /── RED   actions\/setup-node/);
  assert.doesNotMatch(setup, /corepack/);
  assert.ok(section(file, step(checks, 2)).startsWith('── run   corepack enable'));
  assert.equal(section(file, step(checks, 3)).trimEnd(), '── RED   deploy hook  (secrets.DEPLOY_HOOK: secrets are not replayable here)');
  assert.ok(section(file, step(checks, 4)).startsWith('── skip  pnpm lint'));
  assert.ok(section(file, step(checks, 5)).startsWith('── run   tear down the stack'));
});

test('DCI-T2 when rows and marker groups do not add up, the job keeps no offsets (whole-log view)', async (t) => {
  const dir = ciHome(t);
  const file = join(dir, RA, 'replay-20261207-232458/test-shard-4-4.log');
  writeFileSync(file, readFileSync(file, 'utf8').split('\n').filter((l) => !l.startsWith('── skip  actions/upload-artifact')).join('\n'));
  const shard = job(await (await ciDesk(t, dir)).run('replay-20261207-232458'), 'test-shard-4-4');
  assert.ok(shard.steps.length >= 13);
  assert.ok(shard.steps.every((s) => s.logFrom == null && s.logTo == null), JSON.stringify(shard.steps.map((s) => [s.logFrom, s.logTo])));
});

test('DCI-T2 a running replay gets a synthetic running step from the open `── run` line', async (t) => {
  const dir = ciHome(t);
  const j = job(await (await ciDesk(t, dir)).run('replay-20261208-091500'), 'test-shard-1-4');
  assert.equal(j.steps.length, 11, '10 flushed steps + the one still running');
  const last = j.steps.at(-1);
  assert.equal(last.state, 'running'); assert.match(last.name, /vitest/);
  assert.ok(section(join(dir, RA, 'replay-20261208-091500/test-shard-1-4.log'), { logFrom: last.logFrom, logTo: last.logFrom + 20 }).startsWith('── run   vitest'));
});

test('DCI-T2 a job log with no job in the JSON is a synthetic job named from its `══ job` line', async (t) => {
  const rec = await (await ciDesk(t, ciHome(t))).run('replay-20261204-200000');
  const j = job(rec, 'test-shard-1-4');
  assert.equal(j.name, 'test shard 1/4');
  assert.deepEqual(rec.jobs.map((x) => x.key), ['checks', 'test-shard-1-4']);
});

test('DCI-T2 a job starts at its log file\'s birthtime; without one it is derived and marked approx', async (t) => {
  const dir = ciHome(t);
  // Delta 2026-12-25 (T-0254): the time a file was made is given here, not taken from the disk: a /tmp in memory has none (the test box).
  const born = Date.parse('2026-12-07T18:10:11.000Z'); const withBirth = (p) => { const s = statSync(p); if (p.endsWith('replay-20261207-232458/test-shard-1-4.log')) { s.birthtimeMs = born; s.birthtime = new Date(born); } return s; };
  const real = job(await (await ciDesk(t, dir, { statFile: withBirth })).run('replay-20261207-232458'), 'test-shard-1-4');
  assert.equal(real.startedAt, '2026-12-07T18:10:11.000Z');
  assert.equal(real.approx, false);
  const noBirth = (p) => { const s = statSync(p); s.birthtimeMs = 0; s.birthtime = new Date(0); return s; };
  const rec = await (await ciDesk(t, dir, { statFile: noBirth })).run('replay-20261207-232458');
  const derived = job(rec, 'test-shard-1-4');
  assert.equal(derived.startedAt, new Date(Date.parse('2026-12-07T17:55:00.606Z') + 771.2 * 1000).toISOString(), 'run start + seconds of checks');
  assert.equal(derived.approx, true);
  assert.equal(job(rec, 'checks').startedAt, '2026-12-07T17:55:00.606Z');
});

// ---- DCI-T3 nightly -----------------------------------------------------------------------------

const localIso = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi).toISOString(); // the file name is server local time

test('DCI-T3 nightly: stages and seconds across midnight, started from the file name, by cron on dev', async (t) => {
  const dir = ciHome(t);
  const rec = await (await ciDesk(t, dir)).run('nightly-20261128-2350');
  assert.deepEqual([rec.state, rec.kind, rec.name, rec.branch, rec.sha, rec.starter.via], ['passed', 'nightly', 'dev-nightly', 'dev', '8af75d218d68e391388b3f4b3360f03355f0c128', 'cron']);
  assert.equal(rec.startedAt, localIso(2026, 11, 28, 23, 50));
  const j = job(rec, 'nightly');
  assert.equal(j.steps.length, 4);
  assert.match(j.steps[0].name, /fetch GitHub dev/);
  assert.equal(j.steps[2].seconds, 3006, '23:50:04 to 00:40:10');
  assert.equal(j.steps[3].seconds, 5, '00:40:10 to done 00:40:15');
  assert.ok(j.steps.every((s) => s.state === 'passed'));
  const text = section(join(dir, 'nightly/dev-nightly-20261128-2350.log'), j.steps[2]);
  assert.ok(text.startsWith('== 3. test (CI replay)')); assert.match(text, /replay exit 0/);
});

test('DCI-T3 nightly failed: replay exit non-zero, a "failed" line end, and the fetch-from-gh stop', async (t) => {
  const d = await ciDesk(t, ciHome(t));
  const n8 = await d.run('nightly-20261208-0100');
  assert.deepEqual([n8.state, n8.sha], ['failed', '6f5fa18e6d99cc2b6e3d388d99885853741387b0']);
  const s8 = job(n8, 'nightly').steps;
  assert.deepEqual(s8.map((s) => s.state), ['passed', 'passed', 'failed', 'passed', 'failed'], 'replay exit 2; test-agent dispatch failed');
  assert.equal((await d.run('nightly-20261203-0100')).state, 'failed');
  const n1 = await d.run('nightly-20261201-0100');
  assert.equal(n1.state, 'failed');
  const last = job(n1, 'nightly').steps.at(-1);
  assert.match(last.name, /fetch from gh failed/); assert.equal(last.state, 'failed');
});

test('DCI-T3 nightly "holds the lock — exiting" is skipped: cancelled, one skipped step, a note', async (t) => {
  const rec = await (await ciDesk(t, ciHome(t))).run('nightly-20261129-0100');
  assert.equal(rec.state, 'cancelled'); assert.match(rec.note, /lock/);
  const steps = job(rec, 'nightly').steps;
  assert.equal(steps.length, 1); assert.equal(steps[0].state, 'skipped');
});

test('DCI-T3 nightly waiting: queued only inside 6 minutes, then running inside 15, then cancelled', async (t) => {
  const dir = ciHome(t);
  rmSync(join(dir, 'proc/422093'), { recursive: true }); // no running replay shares its sha
  const file = join(dir, 'nightly/dev-nightly-20261208-0830.log');
  const at = async (ms) => { ago(file, ms); return row(await (await ciDesk(t, dir)).list(), 'nightly-20261208-0830').state; };
  assert.equal(await at(2 * 60_000), 'queued');
  assert.equal(await at(10 * 60_000), 'running');
  assert.equal(await at(20 * 60_000), 'cancelled');
});

test('DCI-T3 nightly with no done line is running while a running replay has its sha, else by mtime', async (t) => {
  const dir = ciHome(t);
  ago(join(dir, 'nightly/dev-nightly-20261208-0830.log'), 3 * 3600_000);
  assert.equal(row(await (await ciDesk(t, dir)).list(), 'nightly-20261208-0830').state, 'running', 'replay 6f5fa18e is running');
  const f2 = join(dir, 'nightly/dev-nightly-20261202-0100.log');
  ago(f2, 5 * 60_000);
  assert.equal(row(await (await ciDesk(t, dir)).list(), 'nightly-20261202-0100').state, 'running');
  ago(f2, 3 * 3600_000);
  const old = row(await (await ciDesk(t, dir)).list(), 'nightly-20261202-0100');
  assert.equal(old.state, 'cancelled'); assert.match(old.note, /no done line/);
});

test('DCI-T3 only dev-nightly-<date>-<time>.log files are runs; days keeps old ones out by default', async (t) => {
  const d = await ciDesk(t, ciHome(t));
  const all = await d.list();
  const nightly = all.runs.filter((r) => r.kind === 'nightly').map((r) => r.id).sort();
  assert.deepEqual(nightly, ['nightly-20261104-0100', 'nightly-20261128-2350', 'nightly-20261129-0100', 'nightly-20261201-0100',
    'nightly-20261202-0100', 'nightly-20261203-0100', 'nightly-20261208-0100', 'nightly-20261208-0830']);
  assert.equal(row(all, 'nightly-20261104-0100').state, 'passed');
  const def = await d.list('');
  assert.ok(!def.runs.some((r) => r.id === 'nightly-20261104-0100'), '14 days by default');
  assert.ok(def.runs.some((r) => r.id === 'nightly-20261128-2350'));
});

// ---- DCI-T4 record source -----------------------------------------------------------------------

test('DCI-T4 a valid run folder is read as written: prepush steps, starter, offsets', async (t) => {
  const d = await ciDesk(t, ciHome(t));
  const r = row(await d.list(), 'prepush-20261208-091500-50100');
  assert.deepEqual([r.state, r.kind, r.name, r.starter.via, r.starter.ticket], ['failed', 'prepush', 'ci:prepush', 'agent', 'T-0112']);
  const rec = await d.run('prepush-20261208-091500-50100');
  assert.equal(rec.command, 'pnpm ci:prepush');
  const j = job(rec, 'run');
  assert.deepEqual([step(j, 0).name, step(j, 0).logFrom, step(j, 0).logTo], ['gate:test-ids', 129, 157]);
  assert.equal((await d.run('preflight-20261208-093000-50200')).state, 'failed');
});

test('DCI-T4 invalid run folders are skipped and counted, never listed; non-run folders are not counted', async (t) => {
  const dir = ciHome(t);
  const l = await (await ciDesk(t, dir)).list();
  assert.equal(l.skipped, 10, 'bad json, schema 2, bad id, id not folder, log slash/dotdot/nul, state, kind, job key');
  for (const bad of ['invalid-', 'Invalid_Id', 'no-run-json', 'not-a-run-folder']) assert.ok(!l.runs.some((r) => r.id.startsWith(bad)), bad);
  // a run.json over 2 MB is skipped too, even when it is valid JSON
  const big = join(dir, 'runs/gate-20261208-130000-50999'); mkdirSync(big);
  const rec = JSON.parse(readFileSync(join(dir, 'runs/gate-20261208-120500-50021/run.json'), 'utf8'));
  rec.id = 'gate-20261208-130000-50999';
  writeFileSync(join(big, 'run.json'), JSON.stringify(rec) + ' '.repeat(2 * 1024 * 1024 + 10)); writeFileSync(join(big, 'log.txt'), 'x\n');
  const l2 = await (await ciDesk(t, dir)).list();
  assert.equal(l2.skipped, 11); assert.ok(!l2.runs.some((r) => r.id === rec.id));
});

test('DCI-T4 a running or queued record stays so only while its pid lives with the same start time', async (t) => {
  const l = await (await ciDesk(t, ciHome(t))).list();
  assert.equal(row(l, 'gate-20261208-110000-50001').state, 'running');
  const gone = row(l, 'gate-20261208-110500-50002');
  assert.equal(gone.state, 'cancelled'); assert.match(gone.note, /runner died, no verdict/);
  const reused = row(l, 'gate-20261208-111000-50003');
  assert.equal(reused.state, 'cancelled', 'pidStart differs: the pid was reused'); assert.match(reused.note, /runner died/);
});

test('DCI-T4 a record with no jobs gets one job "run" over log.txt', async (t) => {
  const dir = ciHome(t);
  const f = join(dir, 'runs/gate-20261208-130500-50998'); mkdirSync(f);
  const rec = JSON.parse(readFileSync(join(dir, 'runs/gate-20261208-120500-50021/run.json'), 'utf8'));
  rec.id = 'gate-20261208-130500-50998'; delete rec.jobs;
  writeFileSync(join(f, 'run.json'), JSON.stringify(rec)); writeFileSync(join(f, 'log.txt'), 'only line\n');
  const got = await (await ciDesk(t, dir)).run(rec.id);
  assert.deepEqual(got.jobs.map((j) => j.key), ['run']);
});

test('DCI-T4 merge: a wrapped ci:replay and its report are one row with the report\'s jobs and the record\'s starter', async (t) => {
  const d = await ciDesk(t, ciHome(t));
  const l = await d.list();
  assert.ok(!l.runs.some((r) => r.id === 'replay-20261208-091458-50010'), 'the wrapper record is not a second row');
  const r = row(l, 'replay-20261208-091500');
  assert.deepEqual([r.starter.via, r.starter.ticket, r.starter.agent], ['agent', 'T-0112', 'run T-0112 r1: W0']);
  const rec = await d.run('replay-20261208-091500');
  assert.equal(rec.command, 'pnpm ci:replay');
  assert.deepEqual(rec.jobs.map((j) => j.key).slice(0, 2), ['checks', 'test-shard-1-4']);
});

test('DCI-T4 a replay or nightly with no starter record takes the board ticket whose branch it ran', async (t) => {
  const d = await ciDesk(t, ciHome(t), { tickets: () => [{ key: 'T-0091', branch: 'feature/t-0091-dead', status: 'building' }] });
  const r = row(await d.list(), 'replay-20261204-200000');
  assert.equal(r.starter?.ticket ?? null, 'T-0091');
  assert.equal((await d.run('replay-20261204-200000')).ticketKey, 'T-0091');
});

// ---- DCI-T31 spec review: expected stages of a running replay --------------------------------------

test('DCI-T31 (T1 case) a running replay draws its missing jobs as expected, from the newest finished run of its workflow in the SAME root', async (t) => {
  const d = await ciDesk(t, ciHome(t));
  const rec = await d.run('replay-20261208-091500');
  // root a's newest finished run is the 14-job red one; root b's newer 1-job red run must not be the template
  for (const key of ['test-shard-2-4', 'test-shard-4-4', 'test', 'image', 'e2e-shard-1-4', 'e2e', 'e2e-cad-dispatch', 'nuke-proof']) {
    const j = job(rec, key);
    assert.deepEqual([j.expected, j.state], [true, 'pending'], key);
  }
  assert.notEqual(job(rec, 'checks').expected, true); assert.notEqual(job(rec, 'test-shard-1-4').expected, true);
  const r = row(await d.list(), 'replay-20261208-091500');
  assert.deepEqual(r.stages.map((s) => s.group), ['checks', 'test', 'image', 'e2e', 'e2e-cad-dispatch', 'nuke-proof']);
  assert.equal(rec.stages.find((s) => s.group === 'e2e').expected, true);
});

test('DCI-T31 (T1 case) with no finished run in its own root, the template is the finished run with the most jobs, not the newest', async (t) => {
  const dir = ciHome(t);
  for (const s of ['20261204-200000', '20261205-140000', '20261206-101500', '20261207-232458']) {
    if (s === '20261206-101500') { // the 14-job green run moves to root b, older than root b's 1-job red run
      cpSync(join(dir, RA, `replay-${s}.json`), join(dir, RB, `replay-${s}.json`));
      cpSync(join(dir, RA, `replay-${s}`), join(dir, RB, `replay-${s}`), { recursive: true });
    }
    rmSync(join(dir, RA, `replay-${s}.json`)); rmSync(join(dir, RA, `replay-${s}`), { recursive: true });
  }
  const rec = await (await ciDesk(t, dir)).run('replay-20261208-091500');
  for (const key of ['test-shard-2-4', 'image', 'e2e', 'nuke-proof']) assert.equal(job(rec, key).expected, true, key);
});

// ---- DCI-T59..T60 T-0114 W1: one home per shared constant, no line over 200, a short tail() ------------------
// T-0114 [sev:low] manager follow-up filed from the T-0112 review rounds; not an owner ask. Lead ruling 12-14:
// "redaction errs on hiding more". Mutation per ID (an inverse Edit, then back):
//   T59: add a second `new Set(['running', 'queued'])` or a second 40-hex literal in any src/ci*.mjs (red).
//   T60: join two lines of src/ciapi.mjs into one over 200 chars, or grow tail() past 29 lines (red).
const SRC_DIR = fileURLToPath(new URL('../src/', import.meta.url));
const ciSources = () => readdirSync(SRC_DIR).filter((n) => /^ci.*\.mjs$/.test(n)).sort().map((n) => [n, readFileSync(join(SRC_DIR, n), 'utf8')]);
const countIn = (text, needle) => text.split(needle).length - 1;

test('DCI-T59 one home each for LIVE, the 40-hex SHA, the ticket key and the two ANSI regexes (cross-referenced)', async () => {
  const files = ciSources();
  const where = (needle) => files.flatMap(([n, s]) => Array.from({ length: countIn(s, needle) }, () => n));
  assert.deepEqual(where("new Set(['running', 'queued'])"), ['ci-schema.mjs'], 'LIVE set');
  assert.deepEqual(where('[0-9a-f]{40}'), ['ci-nightly.mjs', 'ci-schema.mjs'], '40-hex literal: schema and nightly only');
  assert.deepEqual(where('T-\\d{1,6}'), ['ci-schema.mjs'], 'ticket key regex');
  const ansi = files.flatMap(([n, s]) => s.split('\n').map((l, i, all) => [n, i, l, all]).filter(([, , l]) => /\bANSI\b/.test(l) && l.includes('\\x1b')));
  assert.deepEqual(ansi.map(([n]) => n).sort(), ['ci-redact.mjs', 'ci-schema.mjs']);
  for (const [n, i, , all] of ansi) {
    const other = n === 'ci-schema.mjs' ? 'ci-redact.mjs' : 'ci-schema.mjs';
    assert.ok(all.slice(Math.max(0, i - 3), i).some((l) => /^\s*\/\//.test(l) && l.includes(other)), `${n}: a comment within 3 lines above names ${other}`);
  }
  const { LIVE, SHA_RE, TICKET_RE } = await import('../src/ci-schema.mjs');
  assert.ok(LIVE.has('running') && !LIVE.has('passed'));
  assert.ok(SHA_RE.test('a'.repeat(40)) && !SHA_RE.test('a'.repeat(39)));
  assert.ok(TICKET_RE.test('T-0114') && !TICKET_RE.test('T-1234567'));
});

test('DCI-T60 no line over 200 chars in src/ci*.mjs; ciapi.mjs has tail() and every log-read function spans 29 lines or fewer', () => {
  const long = ciSources().flatMap(([n, s]) => s.split('\n').flatMap((l, i) => (l.length > 200 ? [`${n}:${i + 1}`] : [])));
  assert.deepEqual(long, [], 'lines over 200 chars');
  const lines = readFileSync(join(SRC_DIR, 'ciapi.mjs'), 'utf8').split('\n');
  const a = lines.findIndex((l) => l.startsWith('// ---- log reads')); const b = lines.findIndex((l) => l.startsWith('// The whole log streamed'));
  assert.ok(a >= 0 && b > a, 'the two marker comments exist');
  const region = lines.slice(a, b); const fns = []; let open = null;
  region.forEach((l, i) => {
    if (open === null && /^(?:async )?function\s+(\w+)/.test(l)) open = { name: /^(?:async )?function\s+(\w+)/.exec(l)[1], at: i };
    if (open !== null && l === '}') { fns.push([open.name, i - open.at + 1]); open = null; } // one-line functions have no column-0 `}`: counted below
    else if (open !== null && i === open.at && /\}\s*$/.test(l) && l.includes('{') && !l.endsWith('{')) { fns.push([open.name, 1]); open = null; }
  });
  assert.ok(fns.some(([n]) => n === 'tail'), `a function tail exists in the log-reads region (found ${fns.map(([n]) => n).join(', ')})`);
  assert.deepEqual(fns.filter(([, n]) => n > 29), [], 'functions over 29 lines');
});
