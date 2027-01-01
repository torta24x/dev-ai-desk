// MYT-T17 [sev:critical] Dev Desk T-0429: the fixes after the review, desk side (src/time-api.mjs, time-calc.mjs, time-read.mjs, time-store.mjs, mac-moments.mjs).
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents."
// MYT-T17 s1 every answer carries setup = the set-up of now, also for a past day. s2 a delete during a read: nothing from before it comes back. s3 a stopped timer is never cut, a running one is.
// MYT-T17 s4 stages and a changed limit: raised = again for the new one, lowered = at once and once; an old file gets the column. s5 the home folder is no repo, here and on the other machine.
// MYT-T17 s6 an old mark in the relay log does not make it written again each hour. s7 the first message of a session that was started with a prompt is unclear. s8 a replaced file, two kinds: only messages since "since".
// Mutants: setup from the shown day; since read once; to_at cut; the limit not stored; the home name sent; marks in the first look; every message of such a session unclear.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openMoments } from '../src/mac-moments.mjs';
import { minutes } from '../src/time-calc.mjs';
import { openTimeStore } from '../src/time-store.mjs';
import { line, rig } from './fixtures/my-time/rig.mjs';
import { C, DAY, at, groupMs, ms, settings } from './fixtures/my-time/make.mjs';
const CODE = 'code'; // the folder that holds the repos

const GA = { name: 'Group A', limitMin: 240, members: [{ kind: 'repo', name: 'alpha' }] }, P = '/api/my-time';
const scratch = (t) => { const dir = mkdtempSync(join(tmpdir(), 'myt17-')); t.after(() => rmSync(dir, { recursive: true, force: true })); return dir; };
const warned = (r) => (existsSync(r.files.warnFile) ? readFileSync(r.files.warnFile, 'utf8').split('\n').filter(Boolean) : []);
const limit = async (r, limitMin) => { const v = await r.view(); const a = await r.post(`${P}/groups`, { rev: v.rev, groups: [{ id: r.ids['Group A'], ...GA, limitMin }] }); assert.equal(a.status, 200, JSON.stringify(a.body)); return a.body; };

test('MYT-T17 s1 every answer carries the set-up of now, also when a past day is shown', async (t) => {
  const r = await rig(t, { clock: at('10:00') }); await r.setup([GA]); await r.addMin('Group A', 30); await r.tick(); r.clock.t = at('10:00', '2026-12-31'); const v = await r.view(); const now = [{ id: r.ids['Group A'], name: 'New name', limitMin: 60, members: [{ kind: 'repo', name: 'alpha' }, { kind: 'repo', name: 'beta' }] }, { name: 'Group B', limitMin: 15, members: [] }];
  const a = await r.post(`${P}/groups`, { rev: v.rev, groups: now, settings: { zone: 'UTC', gapMin: 20 } }); assert.equal(a.status, 200); now[1].id = a.body.groups[1].id; await r.ticks(2);
  const past = await r.view({ query: 'day=2026-12-30' }); assert.deepEqual([past.groups[0].name, past.groups[0].limitMin], ['Group A', 240], 'the day is shown as it was'); assert.deepEqual(past.setup.groups, now); assert.equal(past.setup.settings.gapMin, 20); assert.equal(past.rev, a.body.rev);
  for (const b of [a.body, await r.view(), (await r.addMin('New name', 1).catch(() => null))?.body, (await r.post(`${P}/timer`, { do: 'stop' })).body, (await r.post(`${P}/delete`, { sure: 'delete' })).body].filter((x) => x?.on)) assert.deepEqual(b.setup.groups, now);
});
test('MYT-T17 s2 a delete while a transcript is read: nothing from before it is kept', async (t) => {
  let r, gone = null; const io = { closeSync: (fd) => fs.closeSync(fd), openSync: (f, ...a) => { if (String(f).endsWith('.jsonl') && r.wipe) { r.wipe = false; gone = r.post(`${P}/delete`, { sure: 'delete' }); } return fs.openSync(f, ...a); } };
  r = await rig(t, { clock: at('09:00'), io }); await r.setup([GA]); r.session('s1', null); r.write('s1', [line({ at: at('10:00') }), line({ at: at('10:05') })]); r.clock.t = at('12:00'); r.wipe = true; await r.tick();
  assert.equal((await gone).status, 200, 'the delete ran during the read'); const v = await r.view(); assert.equal(v.since, at('12:00')); assert.equal(r.count(v), 0, 'the lines from before the delete'); assert.equal(v.totalMs, 0);
});
test('MYT-T17 s3 a shorter "Longest timer" cuts only a running timer', () => {
  const timer = (from, to) => ({ id: 1, person: 'owner1', grp: C.id, kind: 'timer', from_at: from, to_at: to, min: null }), run = (row, now) => minutes({ day: DAY, now, moments: [], manual: [row], groups: [C], settings: settings({ timerMaxMin: 30 }) });
  const done = run(timer(at('10:00'), at('11:40')), at('15:00')); assert.equal(groupMs(done, C), ms(100), 'stopped after 100 minutes: it stays 100'); assert.equal(done.running, null); assert.equal(groupMs(run(timer(at('10:00'), null), at('11:00')), C), ms(30), 'a running one is cut');
});
test('MYT-T17 s3b through the routes: 100 minutes stay after the longest timer is set to 30', async (t) => {
  const r = await rig(t, { clock: at('10:00') }); await r.setup([GA]); await r.post(`${P}/timer`, { do: 'start', group: r.ids['Group A'] }); r.clock.t = at('11:40'); await r.post(`${P}/timer`, { do: 'stop' }); const v = await r.view(); assert.equal(v.groups[0].usedMs, ms(100));
  const a = await r.post(`${P}/groups`, { rev: v.rev, groups: [{ id: r.ids['Group A'], ...GA }], settings: { zone: 'UTC', timerMaxMin: 30 } }); assert.equal(a.body.groups[0].usedMs, ms(100));
});
test('MYT-T17 s4 a raised limit: the stages count again for the new limit, also when one is reached at once; each once', async (t) => {
  const r = await rig(t, { clock: at('10:00'), warn: true }); await r.setup([{ ...GA, limitMin: 120 }]); await r.addMin('Group A', 110); await r.ticks(2); assert.equal(warned(r).length, 1); await r.post(`${P}/dismiss`, { group: r.ids['Group A'], stage: 'p80' });
  const v = await limit(r, 130); assert.deepEqual(v.bars.map((b) => [b.stage, b.limitMin]), [['p80', 130]], '110 of 130: p80 speaks for the new limit'); await r.ticks(2); assert.equal(warned(r).length, 2); assert.match(warned(r)[1], /1:50 of 2:10/); r.reopen(); await r.ticks(2); assert.equal(warned(r).length, 2, 'a restart says nothing again');
  await r.post(`${P}/dismiss`, { group: r.ids['Group A'], stage: 'p80' }); await limit(r, 240); await r.ticks(2); assert.equal(warned(r).length, 2); await r.addMin('Group A', 82); await r.ticks(2); assert.equal(warned(r).length, 3, 'p80 of 240 at 192');
});
test('MYT-T17 s4b a lowered limit warns at once when a new stage is reached, once; a stage that spoke already stays quiet', async (t) => {
  const r = await rig(t, { clock: at('10:00'), warn: true }); await r.setup([GA]); await r.addMin('Group A', 200); await r.ticks(2); assert.equal(warned(r).length, 1, 'p80 of 240'); await limit(r, 230); await r.ticks(2); assert.equal(warned(r).length, 1, 'still p80: it spoke');
  const v = await limit(r, 190); assert.deepEqual(v.bars.map((b) => b.stage), ['p100']); await r.ticks(3); assert.equal(warned(r).length, 2, 'p100 of 190, once'); assert.match(warned(r)[1], /3:20 of 3:10/);
});
test('MYT-T17 s4c a file made before the fix gets the new column and keeps its rows', (t) => {
  const file = join(scratch(t), 'my-time.sqlite'), db = new DatabaseSync(file); db.exec('CREATE TABLE warned (day TEXT NOT NULL, person TEXT NOT NULL, grp TEXT NOT NULL, stage TEXT NOT NULL, at INTEGER NOT NULL, closed_at INTEGER, PRIMARY KEY (day, person, grp, stage))'); db.prepare('INSERT INTO warned VALUES (?,?,?,?,?,?)').run(DAY, 'owner1', C.id, 'p80', 5, null); db.close();
  for (let i = 0; i < 2; i++) { const s = openTimeStore({ file, now: () => at('12:00') }); try { const f = s.fired(DAY, 'owner1'); assert.equal(f.length, 1); assert.deepEqual([f[0].stage, f[0].at, f[0].limit_min], ['p80', 5, null]); } finally { s.close(); } }
});
test('MYT-T17 s5 the name of the home folder is never a repo name: the folder itself, a folder in a home that is a checkout, a session', async (t) => {
  const home = join(scratch(t), 'made-up-user'); for (const d of ['.git', 'notes', `${CODE}/alpha/.git`]) mkdirSync(join(home, d), { recursive: true }); const r = await rig(t, { clock: at('09:00'), home }); await r.setup([GA]); r.session('s1', null, home);
  r.write('s1', [home, `${home}/`, join(home, 'notes'), join(home, CODE, 'alpha')].map((cwd, i) => line({ at: at('10:00') + i * 60000, cwd }))); r.clock.t = at('12:00'); await r.ticks(2); const v = await r.view(); assert.equal(r.count(v), 4); assert.ok(!JSON.stringify(v).includes('made-up-user'), 'not in an answer'); assert.deepEqual(v.names.repos, ['alpha']);
  const now = Date.now(), dir = join(scratch(t), 'projects'); mkdirSync(join(dir, 'p'), { recursive: true }); writeFileSync(join(dir, 'p', 's.jsonl'), [home, `${home}/`, join(home, 'notes'), join(home, CODE, 'alpha')].map((cwd, i) => `${line({ at: now - 60000 + i * 1000, cwd })}\n`).join(''));
  const m = openMoments({ projects: [dir], machine: 'm2', home, now: () => now }); await m.look(); assert.deepEqual(JSON.parse(m.payload()).moments.map((x) => x.repo), [null, null, null, 'alpha'], 'the other machine');
});
test('MYT-T17 s6 the hourly trim: an old mark alone does not make the log written again', async (t) => {
  const r = await rig(t, { clock: at('12:00'), relay: true }), sec = (x) => Math.floor(x / 1000), D = 86400000; writeFileSync(r.files.relayLog, `${sec(at('12:00') - 40 * D)} #installed\n${sec(at('11:59'))} two words\n`); const was = statSync(r.files.relayLog);
  await r.ticks(1); r.clock.t += 2 * 3600000; await r.ticks(1); const is = statSync(r.files.relayLog); assert.deepEqual([is.ino, is.mtimeMs], [was.ino, was.mtimeMs], 'nothing to trim: the file is left alone'); assert.equal((await r.view()).notSeen.relayLog, true);
});
// A made-up process: its arguments come from io, never from a real one.
async function started(t, args, lines, o = {}) {
  const io = { readFileSync: (f, ...a) => (String(f) === '/proc/4242/cmdline' ? `${args.join('\0')}\0` : fs.readFileSync(f, ...a)) }; const r = await rig(t, { clock: at('09:00'), io }); await r.setup([GA]);
  writeFileSync(join(r.dirs.sessions, '4242.json'), JSON.stringify({ sessionId: 's1', cwd: '/work/alpha', pid: 4242, startedAt: at('10:00') })); r.write('s1', lines.map((h) => line({ at: at(h) }))); r.clock.t = at('12:00'); await r.ticks(2); if (o.more) { if (o.reopen) r.reopen(); r.append('s1', o.more.map((h) => line({ at: at(h) }))); await r.ticks(2); } const v = await r.view(); return [v.notSeen.unclear, r.count(v)];
}
test('MYT-T17 s7 the first message of a session whose process got a prompt as an argument is unclear; the next ones count', async (t) => {
  const first = ['10:00:08', '10:01:00', '10:30:00']; assert.deepEqual(await started(t, ['claude', '--model', 'opus', 'make the report'], first), [1, 2]); assert.deepEqual(await started(t, ['node', '/opt/claude/cli.js', 'hello'], first), [1, 2]); assert.deepEqual(await started(t, ['claude', '--dangerously-skip-permissions', 'make the report'], first), [1, 2]);
  for (const args of [['claude'], ['claude', '--resume', 'abc', '--remote-control', 'two words'], ['node', '/opt/claude/cli.js'], ['claude', '--append-system-prompt', 'be short please', '-c']]) assert.deepEqual(await started(t, args, first), [0, 3], args.join(' '));
  assert.deepEqual(await started(t, ['claude', 'make the report'], ['10:00:08'], { more: ['10:30:00'], reopen: true }), [1, 1], 'after a restart of the desk a later message is the person');
});
test('MYT-T17 s8 a replaced transcript: a line from before "since" is not kept, a line that was counted is not counted again', async (t) => {
  const r = await rig(t, { clock: at('09:00') }); await r.setup([GA]); r.session('s1', null); const same = line({ at: at('10:00') }); r.write('s1', [same, line({ at: at('10:01') })]); r.clock.t = at('12:00'); await r.ticks(2); assert.equal(r.count(await r.view()), 2);
  rmSync(join(r.dirs.alpha, 's1.jsonl')); r.write('s1', [line({ at: at('08:00') }), same, line({ at: at('10:02') }), line({ at: at('10:03') })]); await r.ticks(2); const v = await r.view(); assert.equal(r.count(v), 4, 'two new ones'); assert.equal(v.notSeen.behindBytes, 0);
});
