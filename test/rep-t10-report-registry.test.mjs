// REP-T10 [sev:high] Dev Desk T-0412: the report registry (cron, switches, runs) in src/report-registry.mjs.
// Owner words (voice 2026-12-31, verbatim): "I would want it to run on Q server, and it should not end until being explicitly asked for. Or rather ... the dev desk report section should have a reports and then a pause and play button to it, so that if I pause it, it should stop reproducing them, also need to have archive as an option as a tab, so I can move any report to archive if ... I am not using it for long enough."
// REP-T10 s1 badCron: good and bad lines.
// REP-T10 s2 dueAt: a minute of the cron in (from, to].
// REP-T10 s3 nextAt: the first such time after from, or null.
// REP-T10 s4 isDue: now, cron or null.
// REP-T10 s5 setSwitch: the five actions.
// REP-T10 s6 readers: missing, broken, too big = empty; writeRun merges; two processes lose nothing.
// REP-T10 s7 readRegistry: cron, ids and timeout rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const M = await import('../src/report-registry.mjs').catch(() => ({}));
const at = (d, h, m, s = 0) => new Date(2027, 0, d, h, m, s).getTime(); // local time; 2027-01-03 is a Sunday
const dir = (t) => { const d = mkdtempSync(join(tmpdir(), 'rep-t10-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };

test('REP-T10 s1 badCron', () => {
  for (const c of ['37 9 * * *', '*/15 * * * *', '0 9 * * 1-5', '0,30 8-18/2 1 1 0', '0 0 * * 7']) assert.equal(M.badCron(c), false, c);
  for (const c of ['* * * *', '60 * * * *', '* 24 * * *', '* * 0 * *', '* * * 13 *', '* * * * 8', 'a b c d e', '', null, 5, '*/0 * * * *', '5-1 * * * *', '* * * * * *']) assert.equal(M.badCron(c), true, String(c));
});

test('REP-T10 s2 dueAt', () => {
  assert.equal(M.dueAt('37 9 * * *', at(1, 9, 36, 30), at(1, 9, 37)), true);
  assert.equal(M.dueAt('37 9 * * *', at(1, 9, 37), at(1, 9, 38)), false);
  assert.equal(M.dueAt('*/15 * * * *', at(1, 9, 14), at(1, 9, 15)), true);
  assert.equal(M.dueAt('*/15 * * * *', at(1, 9, 15), at(1, 9, 16)), false);
});
test('REP-T10 s2b weekdays, lists, Sunday as 0 and 7, from >= to', () => {
  assert.equal(M.dueAt('0 9 * * 1-5', at(2, 0, 0), at(2, 23, 0)), false);
  assert.equal(M.dueAt('0 9 * * 1-5', at(3, 0, 0), at(4, 23, 0)), true);
  assert.equal(M.dueAt('0 9 * * 0', at(3, 8, 0), at(3, 9, 0)), true);
  assert.equal(M.dueAt('0 9 * * 7', at(3, 8, 0), at(3, 9, 0)), true);
  assert.equal(M.dueAt('0 9 * * 7', at(4, 8, 0), at(4, 9, 0)), false);
  assert.equal(M.dueAt('5,10 9 * * *', at(1, 9, 6), at(1, 9, 10)), true);
  assert.equal(M.dueAt('5,10 9 * * *', at(1, 9, 10), at(1, 9, 59)), false);
  assert.equal(M.dueAt('0 9 * * *', at(1, 9, 0), at(1, 9, 0)), false);
  assert.equal(M.dueAt('0 9 * * *', at(1, 10, 0), at(1, 9, 0)), false);
  // day of month and day of week both set = either one
  assert.equal(M.dueAt('0 9 5 * 0', at(3, 8, 0), at(3, 9, 0)), true, 'Sunday the 3rd');
  assert.equal(M.dueAt('0 9 5 * 0', at(5, 8, 0), at(5, 9, 0)), true, 'the 5th, Tuesday');
  assert.equal(M.dueAt('0 9 5 * 0', at(4, 8, 0), at(4, 9, 0)), false);
});

test('REP-T10 s3 nextAt', () => {
  assert.equal(M.nextAt('37 9 * * *', at(1, 9, 36)), at(1, 9, 37));
  assert.equal(M.nextAt('37 9 * * *', at(1, 9, 37)), at(2, 9, 37));
  assert.equal(M.nextAt('0 0 29 2 *', at(1, 0, 0)), null, 'no 29 Feb in 366 days of 2027');
  assert.equal(M.nextAt('nope', at(1, 0, 0)), null);
  assert.equal(M.nextAt('0 0 31 12 *', at(1, 0, 0)), new Date(2027, 11, 31, 0, 0).getTime());
});

test('REP-T10 s4 isDue', () => {
  const r = { cron: '37 9 * * *' }, now = at(4, 12, 0);
  assert.equal(M.isDue(r, undefined, undefined, now), null, 'never seen');
  assert.equal(M.isDue(r, undefined, { since: at(1, 0, 0) }, now), 'cron');
  assert.equal(M.isDue(r, {}, { since: at(1, 0, 0), lastRun: now }, now), null);
  assert.equal(M.isDue(r, { paused: true }, { since: at(1, 0, 0) }, now), null);
  assert.equal(M.isDue(r, { paused: true, runNow: now - 5 }, { since: at(1, 0, 0), ranNow: now - 100 }, now), 'now');
  assert.equal(M.isDue(r, { runNow: now - 5 }, { since: at(1, 0, 0), ranNow: now - 5 }, now), 'cron');
  assert.equal(M.isDue(r, { paused: true, runNow: now - 5 }, { since: at(1, 0, 0), ranNow: now - 5 }, now), null);
  assert.equal(M.isDue(r, { archived: true, runNow: now - 5 }, { since: at(1, 0, 0) }, now), null);
  assert.equal(M.isDue({ cron: null }, { runNow: now - 5 }, { since: 1 }, now), null);
  assert.equal(M.isDue(r, { since: at(4, 11, 0) }, { since: at(1, 0, 0), lastRun: at(1, 12, 0) }, now), null, 'play: no run for the paused days');
  assert.equal(M.isDue(r, { since: at(4, 11, 0) }, { since: at(1, 0, 0), lastRun: at(1, 12, 0) }, at(5, 9, 37)), 'cron');
});

test('REP-T10 s5 setSwitch', (t) => {
  const d = dir(t), file = join(d, M.SWITCH_FILE ?? 'x');
  assert.deepEqual(M.setSwitch(d, 'a', { action: 'pause', now: 10 }), { id: 'a', paused: true, archived: false, runNow: null });
  M.setSwitch(d, 'b', { action: 'run', now: 20, running: false });
  assert.equal(M.readSwitches(d).a.paused, true); assert.equal(M.readSwitches(d).b.runNow, 20);
  assert.deepEqual(M.setSwitch(d, 'a', { action: 'play', now: 30 }), { id: 'a', paused: false, archived: false, runNow: null });
  assert.equal(M.readSwitches(d).a.since, 30);
  M.setSwitch(d, 'a', { action: 'run', now: 40, running: false }); M.setSwitch(d, 'a', { action: 'run', now: 50, running: true });
  assert.equal(M.readSwitches(d).a.runNow, 40, 'while running: unchanged');
  M.setSwitch(d, 'a', { action: 'pause', now: 55 });
  const ar = M.setSwitch(d, 'a', { action: 'archive', now: 60 }); assert.deepEqual(ar, { id: 'a', paused: true, archived: true, runNow: null });
  const re = M.setSwitch(d, 'a', { action: 'restore', now: 70 }); assert.equal(re.archived, false); assert.equal(re.paused, true, 'restore keeps paused');
  assert.equal(M.readSwitches(d).a.since, 70); assert.equal(M.readSwitches(d).b.runNow, 20, 'other ids kept');
  JSON.parse(readFileSync(join(d, 'reports-switch.json'), 'utf8')); assert.deepEqual(readdirSync(d).filter((f) => f.endsWith('.tmp')), []);
  assert.equal(M.SWITCH_FILE, 'reports-switch.json'); assert.equal(M.RUNS_FILE, 'reports-runs.json'); void file;
});

test('REP-T10 s6 readers and writeRun', async (t) => {
  const d = dir(t);
  for (const f of ['reports-switch.json', 'reports-runs.json', 'reports.json']) { writeFileSync(join(d, f), '{broken'); }
  assert.deepEqual([M.readSwitches(d), M.readRuns(d), M.readRegistry(d)], [{}, {}, []]);
  for (const f of ['reports-switch.json', 'reports-runs.json']) writeFileSync(join(d, f), ' '.repeat(262145));
  writeFileSync(join(d, 'reports.json'), JSON.stringify({ reports: [{ id: 'a', name: 'A', cron: '0 9 * * *' }], pad: 'x'.repeat(262145) }));
  assert.deepEqual([M.readSwitches(d), M.readRuns(d), M.readRegistry(d)], [{}, {}, []]);
  const e = dir(t); assert.deepEqual([M.readSwitches(e), M.readRuns(e), M.readRegistry(e)], [{}, {}, []]);
  M.writeRun(e, 'a', { since: 1, lastRun: null }); M.writeRun(e, 'a', { lastRun: 5 }); M.writeRun(e, 'b', { since: 2 });
  assert.deepEqual(M.readRuns(e), { a: { since: 1, lastRun: 5 }, b: { since: 2 } });
  assert.equal(M.locked(e, () => 7), 7); assert.ok(!readdirSync(e).includes('.reports-runs.lock'));
  assert.throws(() => M.locked(e, () => { throw new Error('x'); })); assert.ok(!readdirSync(e).includes('.reports-runs.lock'));
  // two processes, 50 writes each
  const f = join(e, 'child.mjs'), url = pathToFileURL(join(process.cwd(), 'src/report-registry.mjs')).href;
  writeFileSync(f, `import { writeRun } from ${JSON.stringify(url)}; const id = process.argv[3]; for (let i = 1; i <= 50; i++) writeRun(process.argv[2], id, { n: i });`);
  const run = (id) => new Promise((ok, bad) => { const c = spawn(process.execPath, [f, e, id], { stdio: 'inherit' }); c.on('exit', (code) => (code === 0 ? ok() : bad(new Error('exit ' + code)))); });
  await Promise.all([run('p'), run('q')]);
  const runs = M.readRuns(e); assert.equal(runs.p.n, 50); assert.equal(runs.q.n, 50); assert.equal(runs.a.lastRun, 5);
});

test('REP-T10 s7 readRegistry', (t) => {
  const d = dir(t);
  writeFileSync(join(d, 'reports.json'), JSON.stringify({ reports: [
    { id: 'ok', name: 'Ok', cron: '0 9 * * *', build: 'echo hi', publish: 'do it', timeoutMin: 10, url: 'https://x.test' },
    { id: 'bad', name: 'Bad', cron: '99 9 * * *' }, { id: 'a.b', name: 'Dot', cron: '0 9 * * *' }, { id: 'none', name: 'None' },
    { id: 't0', name: 'T0', cron: '0 9 * * *', timeoutMin: 0 }, { id: 't121', name: 'T121', cron: '0 9 * * *', timeoutMin: 121 }, { id: 'tx', name: 'Tx', cron: '0 9 * * *', timeoutMin: 'ten' },
    { id: 'ok', name: 'Again', cron: '5 5 * * *' }, { id: 'sp ace', name: 'S' }] }));
  const rows = M.readRegistry(d), by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.deepEqual(rows.map((r) => r.id), ['ok', 'bad', 'a.b', 'none', 't0', 't121', 'tx']);
  assert.deepEqual(by.ok, { id: 'ok', name: 'Ok', cron: '0 9 * * *', build: 'echo hi', publish: 'do it', timeoutMin: 10 });
  assert.equal(by.bad.cron, null); assert.equal(by['a.b'].cron, null); assert.equal(by.none.cron, null); assert.equal(by.none.build, null);
  assert.deepEqual([by.t0, by.t121, by.tx].map((r) => r.timeoutMin), [30, 30, 30]);
});
