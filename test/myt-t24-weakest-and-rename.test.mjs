// MYT-T24 [sev:critical] Dev Desk T-0429 round 2: the weakest layer (a focus with no group fills only what nothing else claims) and the rename of a group that has kept focus (D1, R29).
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents."
// MYT-T24 s1 F8: messages 16:00 and 16:09, focus with no group 15:55-16:30: A 11, Other "(no rule)" 24, total 35. s2 a name that fits no group is weak too. s3 a message inside a no-group span keeps its minutes.
// MYT-T24 s4 the rename: the group still has its 30 minutes of focus and the part { kind: 'name', name } . s5 a rename of a group with no such span adds no part. s6 other settings of the group change no part.
// Mutants: the no-group span cuts the messages (A 0); the rename adds no part; the part added for a group with no such span; a second save adds the part twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { minutes } from '../src/time-calc.mjs';
import { line, rig } from './fixtures/my-time/rig.mjs';
import { A, addsUp, at, groupMs, mom, ms, settings } from './fixtures/my-time/make.mjs';
import { GB, TR, fileBody, row, sent } from './fixtures/my-time/focus.mjs';

const D = '2026-12-30', run = (o) => minutes({ day: D, now: at('23:30', D), manual: [], groups: [A, GB], settings: settings(), ticketRepo: TR, moments: [], spans: [], ...o });
const msgs = (...hms) => hms.map((h) => mom({ at: at(h), repo: 'alpha' }));

test('MYT-T24 s1 F8: focus with no group is the weakest: A 11, Other "(no rule)" 24, total 35', () => {
  const r = run({ moments: msgs('16:00', '16:09'), spans: [row(null, '15:55', '16:30')] }); assert.equal(groupMs(r, A), ms(11)); assert.equal(r.other.ms, ms(24)); assert.equal(r.totalMs, ms(35)); assert.ok(addsUp(r));
  assert.deepEqual(r.other.parts.map((p) => [p.kind, p.name, p.ms, p.n, p.first, p.last]), [['focus', '(no rule)', ms(24), 1, at('15:55'), at('16:30')]]); assert.equal(r.groups.find((g) => g.id === A.id).parts.find((p) => p.kind === 'repo').n, 2);
});
test('MYT-T24 s2 a name that fits no group is weak too: Other "Side work" 24 beside A 11', () => {
  const r = run({ moments: msgs('16:00', '16:09'), spans: [row('Side work', '15:55', '16:30')] }); assert.equal(groupMs(r, A), ms(11)); assert.equal(r.other.ms, ms(24)); assert.equal(r.other.parts[0].name, 'Side work'); assert.equal(r.totalMs, ms(35));
});
test('MYT-T24 s3 a strong focus still cuts the messages, a weak one never does, and the two together keep both', () => {
  const r = run({ moments: msgs('16:00', '16:09'), spans: [row(null, '15:55', '16:30'), row('Group B', '16:03', '16:06')] });
  assert.equal(groupMs(r, GB), ms(3)); assert.equal(groupMs(r, A), ms(8), '2 + 9 less the 3 under the strong span'); assert.equal(r.other.ms, ms(24), 'the rest of 15:55-16:30 not claimed: 35 - 8 - 3'); assert.equal(r.totalMs, ms(35)); assert.ok(addsUp(r));
});

const GA = { name: 'Group A', limitMin: 0, members: [{ kind: 'repo', name: 'alpha' }] }, GBg = { name: 'Group B', limitMin: 0, members: [{ kind: 'repo', name: 'beta-app' }] };
const setup = async (t) => {
  const r = await rig(t, { clock: at('12:00', D) }); await r.setup([GA, GBg], { dayStart: '00:00' }); const f = join(r.dirs.inbox, 'mac.focus'); writeFileSync(f, JSON.stringify(fileBody({ at: r.clock.t, spans: [sent('Group A', '10:00', '10:30', D)] }))); utimesSync(f, new Date(r.clock.t), new Date(r.clock.t)); await r.ticks(2); return r;
};
const renamed = (v, id, name, extra = {}) => v.groups.map((g) => ({ id: g.id, name: g.id === id ? name : g.name, limitMin: g.limitMin, members: g.members, ...(g.id === id ? extra : {}) }));
const byName = (v, name) => v.groups.find((g) => g.name === name);
test('MYT-T24 s4 group "Group A" with a kept span named "Group A" is renamed "Alpha work": it keeps its 30 minutes and gets the part { kind: name, name: Group A }', async (t) => {
  const r = await setup(t); let v = await r.view(); assert.equal(byName(v, 'Group A').usedMs, ms(30)); const id = byName(v, 'Group A').id;
  const a = await r.post('/api/my-time/groups', { rev: v.rev, groups: renamed(v, id, 'Alpha work') }); assert.equal(a.status, 200, JSON.stringify(a.body)); const g = byName(a.body, 'Alpha work');
  assert.ok(g.members.some((m) => m.kind === 'name' && m.name === 'Group A'), JSON.stringify(g.members)); assert.ok(g.members.some((m) => m.kind === 'repo' && m.name === 'alpha'), 'its own members stay'); assert.equal(g.usedMs, ms(30)); assert.equal(a.body.other.usedMs, 0);
  await r.ticks(2); v = await r.view(); assert.equal(byName(v, 'Alpha work').usedMs, ms(30)); assert.equal(v.other.usedMs, 0); assert.equal(v.totalMs, ms(30)); const p = byName(v, 'Alpha work').parts.find((x) => x.kind === 'focus'); assert.deepEqual([p.name, p.ms], ['Group A', ms(30)]);
  const again = await r.post('/api/my-time/groups', { rev: v.rev, groups: renamed(v, id, 'Alpha two') }); assert.equal(byName(again.body, 'Alpha two').members.filter((m) => m.kind === 'name' && m.name === 'Group A').length, 1, 'once, not twice'); assert.equal(byName(again.body, 'Alpha two').usedMs, ms(30));
  const past = await r.get('/api/my-time', { query: 'day=2026-12-30' }); assert.equal(byName(past.body, 'Alpha two').usedMs, ms(30), 'the day is counted with the groups of now');
});
test('MYT-T24 s5 a rename of a group that has no such span adds no part', async (t) => {
  const r = await setup(t), v = await r.view(), id = byName(v, 'Group B').id, before = byName(v, 'Group B').members; const a = await r.post('/api/my-time/groups', { rev: v.rev, groups: renamed(v, id, 'Beta work') });
  assert.equal(a.status, 200); assert.deepEqual(byName(a.body, 'Beta work').members, before); assert.equal(byName(a.body, 'Group A').usedMs, ms(30), 'the other group is untouched'); assert.deepEqual(byName(a.body, 'Group A').members, byName(v, 'Group A').members);
});
test('MYT-T24 s6 a new limit with the same name adds no part', async (t) => {
  const r = await setup(t), v = await r.view(), id = byName(v, 'Group A').id, before = byName(v, 'Group A').members; const a = await r.post('/api/my-time/groups', { rev: v.rev, groups: renamed(v, id, 'Group A', { limitMin: 120 }) });
  assert.equal(a.status, 200); assert.deepEqual(byName(a.body, 'Group A').members, before); assert.equal(byName(a.body, 'Group A').limitMin, 120);
});
