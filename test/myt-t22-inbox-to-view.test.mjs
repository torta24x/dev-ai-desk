// MYT-T22 [sev:critical] Dev Desk T-0429 round 2: a <machine>.focus file of the inbox reaches the View: spans, past days, the words of notSeen.focus, refusals, privacy (src/time-api.mjs).
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents."
// MYT-T22 s1 F7 through the inbox. s2 F10 the edge, one row. s3 F11 windows 0. s4 each why with its since. s5 half a file. s6 a title key and the canary. s7 an older file after a newer one.
// MYT-T22 s8 after "Delete" a file is cut at that time. s9 no .focus file = no focus key. s10 a second start changes no row and keeps the last at.
// Mutants: a past day not counted again; a stage fired for yesterday; the edge join left out; windows 0 replaces the spans; the canary in a log line; no lastAt check; no cut at wiped; the focus key always there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { line, quiet, rig } from './fixtures/my-time/rig.mjs';
import { at, ms } from './fixtures/my-time/make.mjs';
import { fileBody, sent } from './fixtures/my-time/focus.mjs';

const D = '2026-12-30', D1 = '2026-12-29', D2 = '2026-12-28', CANARY = 'ZQ-CANARY-7731 wage list';
const GA = { name: 'Group A', limitMin: 0, members: [{ kind: 'repo', name: 'alpha' }] }, GB = { name: 'Group B', limitMin: 30, members: [{ kind: 'repo', name: 'beta-app' }, { kind: 'ticket', name: 'T-0001' }] };
const mk = async (t, clock, o = {}) => { const r = await rig(t, { clock, ...o }); await r.setup([GA, GB], { dayStart: '00:00' }); r.session('s1', null); return r; };
// a file of the machine: `at` = the clock of the desk unless given; the mtime is the time of arrival in that made-up time
const drop = (r, over = {}, { mtime = r.clock.t, name = 'mac.focus', raw } = {}) => { const f = join(r.dirs.inbox, name); writeFileSync(f, raw ?? JSON.stringify(fileBody({ at: r.clock.t, ...over }))); utimesSync(f, new Date(mtime), new Date(mtime)); return f; };
const day = async (r, d) => (await r.get('/api/my-time', { query: `day=${d}` })).body;
const group = (v, name) => v.groups.find((g) => g.name === name), part = (g, kind, name) => g.parts.find((p) => p.kind === kind && p.name === name);
const focus = (v) => v.notSeen.focus?.find((m) => m.name === 'mac');
const rows = (r) => { const db = new DatabaseSync(join(r.dirs.data, 'my-time.sqlite'), { readOnly: true }); try { return db.prepare('SELECT * FROM spans ORDER BY id').all().map((x) => ({ ...x })); } finally { db.close(); } };
const note = (o = {}) => ({ windows: 812, titled: 812, lastWindow: null, lastAway: null, ...o });

test('MYT-T22 s1 F7 through the inbox: yesterday 09:00 and 09:08 = A 10; a file with B 08:50-09:30 makes the day row B 40, A 0, and no stage fires for yesterday', async (t) => {
  const r = await mk(t, at('08:00', D1), { warn: true }); r.clock.t = at('10:00', D1);
  r.write('s1', [line({ at: at('09:00', D1), cwd: '/work/alpha' }), line({ at: at('09:08', D1), cwd: '/work/alpha' })]); await r.ticks(2); let v = await r.view(); assert.equal(group(v, 'Group A').usedMs, ms(10));
  r.clock.t = at('18:00', D); await r.ticks(2); assert.equal(group((await day(r, D1)), 'Group A').usedMs, ms(10), 'before the file');
  drop(r, { spans: [sent('Group B', '08:50', '09:30', D1)], note: note({ lastWindow: r.clock.t / 1000 - 20, lastAway: r.clock.t / 1000 - 20 }) }); await r.ticks(3);
  const y = await day(r, D1); assert.equal(group(y, 'Group B').usedMs, ms(40)); assert.equal(group(y, 'Group A').usedMs, 0); assert.equal(y.totalMs, ms(40)); assert.equal(part(group(y, 'Group A'), 'repo', 'alpha').n, 2, 'two messages');
  v = await r.view(); const wk = v.week.find((w) => w.day === D1); assert.equal(wk.usedMs, ms(40), 'the day row is counted again'); assert.equal(wk.groups.find((g) => g.name === 'Group B').usedMs, ms(40)); assert.equal(wk.groups.find((g) => g.name === 'Group A').usedMs, 0);
  const warn = existsSync(r.files.warnFile) ? readFileSync(r.files.warnFile, 'utf8') : ''; assert.ok(!warn.includes('Group B'), `no warning for yesterday: ${warn}`); assert.deepEqual((await r.get('/api/my-time/bar')).body.bars, []);
  assert.equal(v.totalMs, 0, 'today has nothing');
});
test('MYT-T22 s2 F10 the edge: a kept row 17:50-18:10 of D-2 and a file at D 18:00 = one row that runs to 18:30', async (t) => {
  const r = await mk(t, at('18:00', D1)); drop(r, { spans: [sent('Group A', '17:50', '18:10', D2)] }); await r.ticks(2); assert.equal(group(await day(r, D2), 'Group A').usedMs, ms(20));
  r.clock.t = at('18:00', D); drop(r, { spans: [sent('Group A', '18:00', '18:30', D2)] }); await r.ticks(2); let y = await day(r, D2), p = part(group(y, 'Group A'), 'focus', 'Group A');
  assert.deepEqual([p.ms, p.n, p.first, p.last], [ms(40), 1, at('17:50', D2), at('18:30', D2)], 'one stretch, not two'); assert.equal(rows(r).length, 1);
  r.clock.t = at('18:01', D); drop(r, { spans: [sent('Group A', '18:01', '18:31', D2)] }); await r.ticks(2); y = await day(r, D2); p = part(group(y, 'Group A'), 'focus', 'Group A'); assert.deepEqual([p.ms, p.n], [ms(41), 1]); assert.equal(rows(r).length, 1, 'a minute later: still one row');
});
test('MYT-T22 s3 F11 windows 0 and no spans: no span changes and the page says why', async (t) => {
  const r = await mk(t, at('12:00', D)); drop(r, { spans: [sent('Group A', '10:00', '10:30', D)] }); await r.ticks(2); assert.equal(group(await r.view(), 'Group A').usedMs, ms(30)); const before = rows(r);
  r.clock.t = at('12:01', D); drop(r, { note: note({ windows: 0, titled: 0 }), spans: [] }); await r.ticks(2); const v = await r.view();
  assert.equal(group(v, 'Group A').usedMs, ms(30), 'the 30 minutes stay'); assert.deepEqual(rows(r), before); assert.deepEqual(focus(v), { name: 'mac', at: at('12:01', D), why: 'windows', since: at('12:01', D) });
});
test('MYT-T22 s4 each why has its since, and the entry has only these four keys', async (t) => {
  const T = at('12:00', D), sec = T / 1000, cases = [
    ['windows', note({ windows: 0, titled: 0 }), T], ['titles', note({ windows: 3, titled: 0, lastWindow: sec - 5, lastAway: sec - 5 }), T], ['away', note({ lastWindow: sec - 5, lastAway: null }), T], ['away', note({ lastWindow: sec - 5, lastAway: sec - 900 }), (sec - 900) * 1000],
    ['window', note({ lastWindow: null, lastAway: sec - 5 }), T], ['window', note({ lastWindow: sec - 1200, lastAway: sec - 5 }), (sec - 1200) * 1000], [null, note({ lastWindow: sec - 20, lastAway: sec - 20 }), null]];
  for (const [why, n, since] of cases) { const r = await mk(t, T); drop(r, { note: n, spans: [] }); await r.ticks(2); const f = focus(await r.view()); assert.deepEqual(Object.keys(f).sort(), ['at', 'name', 'since', 'why']); assert.deepEqual([f.why, f.since, f.at], [why, since, T], JSON.stringify(n)); }
  const r = await mk(t, T); drop(r, { note: note({ lastWindow: sec - 20, lastAway: sec - 20 }) }); await r.ticks(1); r.clock.t = T + 4 * 60000; await r.ticks(1); assert.deepEqual([focus(await r.view()).why, focus(await r.view()).since], ['file', T], 'a file of 4 minutes ago');
});
test('MYT-T22 s5 half a file: why json, the spans stay, and the next whole file heals it', async (t) => {
  const r = await mk(t, at('12:00', D)); const whole = JSON.stringify(fileBody({ at: at('12:00', D), spans: [sent('Group A', '10:00', '10:30', D), sent('Group A', '11:00', '11:10', D)] })); drop(r, {}, { raw: whole }); await r.ticks(2); assert.equal(group(await r.view(), 'Group A').usedMs, ms(40));
  r.clock.t = at('12:01', D); drop(r, {}, { raw: whole.slice(0, Math.floor(whole.length * 0.6)) }); await r.ticks(2); let v = await r.view(); assert.equal(focus(v).why, 'json'); assert.equal(focus(v).at, at('12:00', D)); assert.equal(group(v, 'Group A').usedMs, ms(40), 'the spans stay');
  r.clock.t = at('12:02', D); drop(r, { spans: [sent('Group A', '10:00', '10:30', D)] }); await r.ticks(2); v = await r.view(); assert.equal(group(v, 'Group A').usedMs, ms(30), 'healed'); assert.equal(focus(v).why === 'json', false);
});
test('MYT-T22 s6 a key "title" is not taken; the canary is in no View, no log line and no byte of my-time.sqlite', async (t) => {
  const r = await mk(t, at('12:00', D)); const { out } = await quiet(async () => {
    drop(r, { spans: [sent('Group A', '10:00', '10:30', D)] }, { raw: JSON.stringify({ ...fileBody({ at: at('12:00', D) }), title: CANARY }) }); await r.ticks(3);
    r.clock.t = at('12:01', D); const w = JSON.stringify({ ...fileBody({ at: r.clock.t }), title: CANARY }); drop(r, {}, { raw: w.slice(0, 90) }); await r.ticks(3);
    r.clock.t = at('12:02', D); drop(r, { spans: [{ ...sent('Group A', '10:00', '10:30', D), title: CANARY }] }); await r.ticks(3); });
  const v = await r.view(); assert.equal(v.totalMs, 0, 'nothing is taken'); assert.equal(focus(v).why, 'value'); assert.ok(!JSON.stringify(v).includes(CANARY) && !JSON.stringify(v).includes('wage'), 'not in the View'); assert.ok(!out.includes(CANARY) && !out.includes('wage'), `not in the log: ${out}`);
  assert.equal(rows(r).length, 0); for (const f of ['my-time.sqlite', 'my-time.sqlite-wal', 'my-time.sqlite-shm']) { const p = join(r.dirs.data, f); if (existsSync(p)) assert.ok(!readFileSync(p).includes('ZQ-CANARY'), f); }
  r.clock.t = at('12:03', D); drop(r, { spans: [sent('Group A', '10:00', '10:30', D)] }, { raw: JSON.stringify({ ...fileBody({ at: r.clock.t }), title: CANARY }) }); await r.ticks(2); assert.equal(focus(await r.view()).why, 'shape');
});
test('MYT-T22 s7 an older file after a newer one is old: nothing changes', async (t) => {
  const r = await mk(t, at('12:00', D)); drop(r, { spans: [sent('Group A', '10:00', '10:30', D)] }); await r.ticks(2); const before = rows(r);
  r.clock.t = at('12:01', D); drop(r, { at: at('11:58', D), spans: [sent('Group B', '11:00', '11:30', D)] }); await r.ticks(2); const v = await r.view(); assert.equal(focus(v).why, 'old'); assert.deepEqual(rows(r), before); assert.equal(group(v, 'Group B').usedMs, 0); assert.equal(group(v, 'Group A').usedMs, ms(30));
  r.clock.t = at('12:02', D); drop(r, { at: r.clock.t, spans: [sent('Group A', '10:00', '10:30', D)] }); await r.ticks(2); assert.notEqual(focus(await r.view()).why, 'old', 'a newer file is taken again');
});
test('MYT-T22 s8 after "Delete" a file is cut at that time, and the spans are gone', async (t) => {
  const r = await mk(t, at('12:00', D)); drop(r, { spans: [sent('Group A', '10:00', '10:30', D)] }); await r.ticks(2); assert.equal((await r.view()).totalMs, ms(30));
  const del = await r.post('/api/my-time/delete', { sure: 'delete' }); assert.equal(del.status, 200); assert.equal(del.body.totalMs, 0); assert.equal(rows(r).length, 0);
  r.clock.t = at('12:02', D); drop(r, { spans: [sent('Group A', '10:00', '10:30', D), sent('Group A', '11:50', '12:01', D)] }); await r.ticks(3); const v = await r.view(); assert.equal(group(v, 'Group A').usedMs, ms(1), 'only 12:00 to 12:01 is after the Delete'); assert.equal(v.totalMs, ms(1));
});
test('MYT-T22 s9 no .focus file: the key focus is absent, as in round 1; with a file it is there', async (t) => {
  const r = await mk(t, at('12:00', D)); await r.ticks(2); let v = await r.view(); assert.equal(Object.hasOwn(v.notSeen, 'focus'), false); assert.ok(Array.isArray(v.notSeen.machines));
  drop(r, { spans: [] }, { name: 'mac.moments', raw: JSON.stringify({ machine: 'mac', at: r.clock.t, moments: [] }) }); await r.ticks(2); assert.equal(Object.hasOwn((await r.view()).notSeen, 'focus'), false, 'a .moments file is no focus file');
  drop(r, { spans: [] }); await r.ticks(2); v = await r.view(); assert.equal(Array.isArray(v.notSeen.focus), true); assert.equal(v.notSeen.focus.length, 1);
});
test('MYT-T22 s10 a second start on the same data folder with the same file changes no row and keeps the last at', async (t) => {
  const r = await mk(t, at('12:00', D)); drop(r, { spans: [sent('Group A', '10:00', '10:30', D), sent(null, '11:00', '11:20', D)] }); await r.ticks(2); const before = rows(r), total = (await r.view()).totalMs; assert.equal(before.length, 2);
  r.reopen(); await r.ticks(3); assert.deepEqual(rows(r), before); assert.equal((await r.view()).totalMs, total);
  r.clock.t = at('12:01', D); drop(r, { at: at('11:58', D), spans: [sent('Group B', '11:00', '11:30', D)] }); await r.ticks(2); assert.equal(focus(await r.view()).why, 'old', 'the last at is kept over a restart'); assert.deepEqual(rows(r), before);
});
