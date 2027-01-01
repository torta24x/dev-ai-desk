// MYT-T7 [sev:critical] Dev Desk T-0429: what My time keeps (src/time-store.mjs, src/time-api.mjs): groups, limits, refusals, clean, wipe, file mode, no message text.
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents. So how much of time I've spent talking to Claude, managing Claude, answering questions on Artifact, that all need to be counted"
// MYT-T7 s1 setup survives a reopen and a restart of the service. s2 refusals: limit_range, over_24h, twice, stale_rev, with the contract's sentences.
// MYT-T7 s3 a past day keeps the limit it had. s4 clean: moments 30 days, days and warnings 400 days. s5 wipe. s6 a deleted group takes its timers and added minutes (R16).
// MYT-T7 s7 the file is mode 600. s8 no byte of a message text in the file, its -wal, the log or any answer.
// Mutants: rev not checked; clean keeps 31 days; wipe leaves days; group removal leaves its added minutes; the text kept in a column.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { openTimeStore } from '../src/time-store.mjs';
import { idLocal } from '../src/time-contract.mjs';
import { SECRET, line, quiet, rig } from './fixtures/my-time/rig.mjs';
import { DAY, at, mom, ms, settings } from './fixtures/my-time/make.mjs';

const GA = { name: 'Group A', limitMin: 240, members: [{ kind: 'repo', name: 'alpha' }] }, GB = { name: 'Group B', limitMin: 120, members: [{ kind: 'repo', name: 'beta' }] }, GC = { name: 'Group C', limitMin: 120, members: [{ kind: 'repo', name: 'tools' }] };
const scratch = (t) => { const dir = mkdtempSync(join(tmpdir(), 'myt7-')); t.after(() => rmSync(dir, { recursive: true, force: true })); return dir; };

test('MYT-T7 s1 E3: 4 h, 2 h, 2 h: "8:00 of 24:00 planned" and it holds after a restart and in the store', async (t) => {
  const r = await rig(t); const v = await r.setup([GA, GB, GC]); assert.deepEqual(v.planned, { min: 480, ofMin: 1440 }); assert.equal(v.groups.length, 3); assert.ok(v.groups.every((g) => /^g[0-9a-f]{8}$/.test(g.id)));
  r.reopen(); const w = await r.view(); assert.deepEqual(w.groups.map((g) => [g.name, g.limitMin]), [['Group A', 240], ['Group B', 120], ['Group C', 120]]); assert.deepEqual(w.planned, { min: 480, ofMin: 1440 }); assert.equal(w.rev, v.rev);
  const s = openTimeStore({ file: join(r.dirs.data, 'my-time.sqlite'), now: () => r.clock.t }); t.after(() => s.close()); const kept = s.setup('owner1'); assert.equal(kept.groups.length, 3); assert.equal(kept.rev, v.rev);
});
test('MYT-T7 s1b the store: saveSetup returns the new rev, a wrong rev throws stale_rev, and a reopen keeps the setup', (t) => {
  const file = join(scratch(t), 'my-time.sqlite'); let s = openTimeStore({ file, now: () => at('12:00') }); const body = { groups: [{ id: 'g0000000a', ...GA }], settings: settings() };
  const a = s.saveSetup('owner1', 0, body); assert.equal(a.rev, 1); assert.throws(() => s.saveSetup('owner1', 0, body), (e) => e.code === 'stale_rev'); assert.equal(s.saveSetup('owner1', 1, body).rev, 2);
  s.close(); s = openTimeStore({ file, now: () => at('12:00') }); t.after(() => s.close()); assert.equal(s.setup('owner1').rev, 2); assert.deepEqual(s.setup('owner1').groups.map((g) => g.name), ['Group A']); assert.equal(s.setup('nobody').rev, 0);
});
test('MYT-T7 s2 refusals carry the contract sentences and leave the setup as it was', async (t) => {
  const r = await rig(t); const v = await r.setup([GA, GB]); const post = (groups, rev = v.rev) => r.post('/api/my-time/groups', { rev, groups });
  for (const limitMin of [-5, 1441, 1.5, '4']) { const a = await post([{ ...GA, limitMin }]); assert.deepEqual([a.status, a.code, a.body.message], [400, 'limit_range', 'a limit is 0 to 24 hours, in whole minutes'], String(limitMin)); }
  const big = await post([{ ...GA, limitMin: 900 }, { ...GB, limitMin: 600 }]); assert.deepEqual([big.status, big.code, big.body.message], [400, 'over_24h', 'the limits add up to 25:00; a day has 24 h']);
  const two = await post([GA, { ...GB, members: [...GB.members, { kind: 'repo', name: 'Alpha' }] }]); assert.deepEqual([two.status, two.code, two.body.message], [400, 'twice', 'Alpha is in Group A and Group B']);
  const stale = await post([GA], v.rev + 7); assert.deepEqual([stale.status, stale.code], [409, 'stale_rev']);
  const after = await r.view(); assert.equal(after.rev, v.rev); assert.equal(after.groups.length, 2, 'nothing was kept from a refused change');
});
test('MYT-T7 s3 a past day keeps the limit it had', async (t) => {
  const r = await rig(t, { clock: at('10:00') }); await r.setup([GA]); await r.addMin('Group A', 30); await r.tick();
  r.clock.t = at('10:00', '2026-12-31'); const v0 = await r.view(); await r.post('/api/my-time/groups', { rev: v0.rev, groups: [{ id: v0.groups[0].id, ...GA, limitMin: 60 }] }); await r.tick();
  const v = await r.view(); const week = Object.fromEntries(v.week.map((d) => [d.day, d])); assert.equal(week['2026-12-30'].groups[0].limitMin, 240, 'yesterday'); assert.equal(week['2026-12-30'].groups[0].usedMs, ms(30)); assert.equal(week['2026-12-31'].groups[0].limitMin, 60, 'today');
  assert.equal(v.week.length, 7); assert.equal(v.week.at(-1).day, '2026-12-31');
});
test('MYT-T7 s4 clean: moments older than 30 days go, days and warnings older than 400 days go', (t) => {
  const file = join(scratch(t), 'my-time.sqlite'); const NOW = at('12:00'), D = 86400000; const s = openTimeStore({ file, now: () => NOW }); t.after(() => s.close());
  s.addMoments([mom({ at: NOW - 29 * D }), mom({ at: NOW - 31 * D }), mom({ at: NOW - D })]); const db = new DatabaseSync(file); t.after(() => db.close());
  const day = (n) => new Date(NOW - n * D).toISOString().slice(0, 10);
  for (const n of [399, 401]) { db.prepare('INSERT INTO days (day, person, grp, name, limit_min, used_ms) VALUES (?,?,?,?,?,?)').run(day(n), 'owner1', 'g0000000a', 'Group A', 60, 1000); db.prepare('INSERT INTO warned (day, person, grp, stage, at) VALUES (?,?,?,?,?)').run(day(n), 'owner1', 'g0000000a', 'p80', NOW - n * D); }
  s.clean(NOW); assert.equal(s.momentsBetween('owner1', 0, NOW + D).length, 2, 'the 31-day moment is gone'); assert.deepEqual(db.prepare('SELECT day FROM days').all().map((r) => r.day), [day(399)]); assert.deepEqual(db.prepare('SELECT day FROM warned').all().map((r) => r.day), [day(399)]);
});
test('MYT-T7 s5 wipe: moments, timers, days and warnings of the person go; the places in files stay; since is now', async (t) => {
  const r = await rig(t, { clock: at('10:00') }); await r.setup([GA]); await r.addMin('Group A', 30); r.session('s1', null); r.write('s1', [line({ at: at('10:01'), sessionId: 's1' })]); await r.tick(); assert.ok((await r.view()).totalMs > 0);
  r.clock.t = at('11:00'); const w = await r.post('/api/my-time/delete', { sure: 'delete' }); assert.equal(w.status, 200); assert.equal(w.body.totalMs, 0); assert.equal(w.body.on, true);
  await r.tick(); assert.equal(r.count(await r.view()), 0, 'the old transcript line is not read again');
  const x = await r.post('/api/my-time/delete', { sure: 'maybe' }); assert.equal(x.status, 400); assert.equal(x.code, 'bad_time');
});
test('MYT-T7 s6 a deleted group takes its timers and added minutes; its past moments count as Other (R16)', async (t) => {
  const r = await rig(t, { clock: at('10:00') }); await r.setup([GA, GB]); r.session('s1', null); r.write('s1', [line({ at: at('10:00:01') })]); await r.addMin('Group A', 20); await r.post('/api/my-time/timer', { do: 'start', group: r.ids['Group A'] }); r.clock.t = at('10:10'); await r.post('/api/my-time/timer', { do: 'stop' });
  const v = await r.view(); await r.post('/api/my-time/groups', { rev: v.rev, groups: [{ id: r.ids['Group B'], ...GB }] }); const after = await r.view();
  assert.deepEqual(after.groups.map((g) => g.name), ['Group B']); assert.equal(after.groups[0].usedMs, 0); assert.equal(after.other.parts.some((p) => p.kind === 'timer' || p.kind === 'added'), false, 'no timer, no added part is left anywhere'); assert.equal(after.totalMs, after.other.usedMs);
});
test('MYT-T7 s7 the file is mode 600 and the folder holds nothing else of it', async (t) => {
  const r = await rig(t); await r.setup([GA]); const f = join(r.dirs.data, 'my-time.sqlite'); assert.equal(statSync(f).mode & 0o777, 0o600); for (const x of ['-wal', '-shm']) if (existsSync(f + x)) assert.equal(statSync(f + x).mode & 0o777, 0o600, x);
});
test('MYT-T7 s8 a message with the word zebra-secret-17 leaves no byte of it in the file, its -wal, the log or an answer', async (t) => {
  const r = await rig(t, { clock: at('09:00'), warn: true }); await r.setup([GA]); r.session('s1', null); const seen = [];
  const { out } = await quiet(async () => { r.write('s1', [line({ at: at('10:00'), text: `please look at T-0412 ${SECRET} now`, sessionId: 's1' }), line({ at: at('10:02'), text: SECRET, kind: 'attachment', sessionId: 's1' })]); r.clock.t = at('12:00'); await r.ticks(3);
    for (const p of ['/api/my-time', '/api/my-time/bar']) seen.push(JSON.stringify((await r.get(p)).body)); seen.push(JSON.stringify((await r.post('/api/my-time/moment', { at: at('10:30'), kind: 'answer', ticket: 'T-0412' }, { who: 'bot1' })).body)); });
  assert.ok(r.count(await r.view()) >= 2, 'the test really read the lines'); assert.ok(!out.includes(SECRET), 'console'); for (const s of seen) assert.ok(!s.includes(SECRET), s.slice(0, 80));
  const f = join(r.dirs.data, 'my-time.sqlite'); r.svc.close(); for (const x of ['', '-wal', '-shm']) if (existsSync(f + x)) assert.ok(!readFileSync(f + x).includes(SECRET), `file${x}`); assert.ok(!idLocal('u', 's', 1).includes('please'));
});
