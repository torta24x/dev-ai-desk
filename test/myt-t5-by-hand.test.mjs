// MYT-T5 [sev:high] Dev Desk T-0429: the timer and added minutes by hand (src/time-calc.mjs minutes() with manual rows, the timer and add routes); E9, E10, E11, E16.
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents. So how much of time I've spent talking to Claude, managing Claude, answering questions on Artifact, that all need to be counted"
// MYT-T5 s1 E9: a timer wins over moments of the same minutes: C 30, A 2, total 32. s2 E10: a timer with no stop ends at 2 h. s3 E11: it ends at the day start.
// MYT-T5 s4 E16: +15 minutes to C is 15, marked added. s5 +15 then -10 is 5; -600 on a row of 20 minutes is 0, never below, parts still add up (R11).
// MYT-T5 s6 the routes: a second start stops the first at the same instant; add 0, 601 and -601 are refused; a running timer survives a reopen.
// Mutants: timer not cut out of the moment spans; maximum 120 not applied; added part below 0 shown; start leaves the first timer running.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { minutes } from '../src/time-calc.mjs';
import { rig } from './fixtures/my-time/rig.mjs';
import { A, B, C, DAY, addsUp, at, groupMs, mom, ms, partSum, settings } from './fixtures/my-time/make.mjs';

const timer = (grp, from, to = null) => ({ id: 1, person: 'owner1', grp: grp.id, kind: 'timer', from_at: from, to_at: to, min: null });
const add = (grp, min, when) => ({ id: 2, person: 'owner1', grp: grp.id, kind: 'add', from_at: when, to_at: null, min });
const run = (moments, manual, { day = DAY, now = at('23:00'), groups = [A, B, C] } = {}) => minutes({ day, now, moments, manual, groups, settings: settings(), ticketRepo: { 'T-0001': 'beta' } });

test('MYT-T5 s1 E9: timer C 10:00 to 10:30 wins over alpha 10:10 and 10:20; 10:40 counts 2: C 30, A 2, total 32', () => {
  const r = run(['10:10', '10:20', '10:40'].map((h) => mom({ at: at(h) })), [timer(C, at('10:00'), at('10:30'))]);
  assert.equal(groupMs(r, C), ms(30)); assert.equal(groupMs(r, A), ms(2)); assert.equal(r.totalMs, ms(32)); assert.ok(addsUp(r)); assert.deepEqual(r.groups.find((g) => g.id === C.id).parts.map((p) => [p.kind, p.ms]), [['timer', ms(30)]]);
});
test('MYT-T5 s2 E10: a timer started at 10:00 and never stopped, seen at 13:00, is 120 minutes', () => {
  assert.equal(groupMs(run([], [timer(C, at('10:00'))], { now: at('13:00') }), C), ms(120));
  const r = run([], [timer(C, at('10:00'))], { now: at('10:45') }); assert.equal(groupMs(r, C), ms(45)); assert.deepEqual(r.running, { grp: C.id, from: at('10:00') });
});
test('MYT-T5 s3 E11: a timer started at 03:30 is 30 minutes of the day before and 0 of the new day', () => {
  const m = [timer(C, at('03:30'))], now = at('05:00'); assert.equal(groupMs(run([], m, { day: '2026-12-29', now }), C), ms(30)); assert.equal(groupMs(run([], m, { day: DAY, now }), C), 0);
});
test('MYT-T5 s4 E16: 15 minutes added to C, and the answer moment of T-0001 at 11:00 alone: C 15 (added), B 2', () => {
  const r = run([mom({ at: at('11:00'), kind: 'answer', ticket: 'T-0001', repo: null })], [add(C, 15, at('11:05'))]);
  assert.equal(groupMs(r, C), ms(15)); assert.equal(groupMs(r, B), ms(2)); assert.deepEqual(r.groups.find((g) => g.id === C.id).parts.map((p) => p.kind), ['added']); assert.ok(addsUp(r));
});
test('MYT-T5 s5 +15 then -10 is 5; -600 on a row of 20 minutes is 0 and the parts still add up', () => {
  assert.equal(groupMs(run([], [add(C, 15, at('11:00')), add(C, -10, at('11:01'))]), C), ms(5));
  const list = [mom({ at: at('10:00'), repo: 'tools' }), mom({ at: at('10:10'), repo: 'tools' }), mom({ at: at('10:18'), repo: 'tools' })]; // 2 + 10 + 8 = 20
  const r = run(list, [add(C, -600, at('11:00'))]); assert.equal(groupMs(r, C), 0, 'never below 0'); assert.equal(partSum(r.groups.find((g) => g.id === C.id)), 0); assert.ok(addsUp(r)); assert.ok(r.totalMs >= 0);
  assert.equal(groupMs(run(list, []), C), ms(20));
});
test('MYT-T5 s6 routes: a second start stops the first at once; add 0, 601, -601 are refused; the running timer survives a reopen', async (t) => {
  const r = await rig(t, { clock: at('10:00') }); await r.setup([{ name: 'Group A', limitMin: 240, members: [{ kind: 'repo', name: 'alpha' }] }, { name: 'Group C', limitMin: 120, members: [{ kind: 'repo', name: 'tools' }] }]);
  assert.equal((await r.post('/api/my-time/timer', { do: 'start', group: r.ids['Group A'] })).status, 200); r.clock.t = at('10:20');
  let v = (await r.post('/api/my-time/timer', { do: 'start', group: r.ids['Group C'] })).body; const a = v.groups.find((g) => g.name === 'Group A'), c = v.groups.find((g) => g.name === 'Group C');
  assert.equal(a.usedMs, ms(20), 'the first timer stopped at the second start'); assert.equal(a.running, null); assert.equal(c.running, at('10:20'));
  r.clock.t = at('10:50'); r.reopen(); v = await r.view(); assert.equal(v.groups.find((g) => g.name === 'Group C').running, at('10:20'), 'still running after a reopen'); assert.equal(v.groups.find((g) => g.name === 'Group C').usedMs, ms(30));
  for (const min of [0, 601, -601, 1.5]) { const x = await r.addMin('Group A', min); assert.equal(x.status, 400, `add ${min}`); assert.equal(x.code, 'bad_time'); }
  assert.equal((await r.addMin('Group A', 15)).status, 200); assert.equal((await r.addMin('Group A', -10)).body.groups.find((g) => g.name === 'Group A').usedMs, ms(20 + 5));
  assert.equal((await r.post('/api/my-time/timer', { do: 'stop' })).body.groups.find((g) => g.name === 'Group C').running, null);
});
