// MYT-T21 [sev:critical] Dev Desk T-0429 round 2: what the desk keeps of the focus and the slots (src/time-store.mjs): replaceSpans, putSlots, spansBetween, spanNames, clean, wipe.
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents."
// MYT-T21 s1 a first file. s2 the same file again = null and the same rows. s3 a grown last span = one row. s4 a span gone = deleted. s5 the edge of the window (F10, R25). s6 a minute later.
// MYT-T21 s7 no such span at the edge: the row ends there. s8 another machine, another source, a row from window.to on, another person: untouched. s9 putSlots. s10 spansBetween. s11 clean. s12 wipe. s13 spanNames.
// Mutants: the delete without a machine and source; the join at the edge left out; rows written again for an unchanged list; a slot that shrinks; clean at 31 days; wipe leaves spans.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openTimeStore } from '../src/time-store.mjs';
import { at, ms } from './fixtures/my-time/make.mjs';
import { item, slotNo } from './fixtures/my-time/focus.mjs';

const P = 'owner1', DAY = 86400000, D = '2026-12-30', D2 = '2026-12-28', D1 = '2026-12-29';
const open = (t, now = () => at('12:00', D)) => { const dir = mkdtempSync(join(tmpdir(), 'myt21-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const file = join(dir, 'my-time.sqlite'), s = openTimeStore({ file, now }); t.after(() => { try { s.close(); } catch { /* closed */ } }); return { s, file }; };
const win = (day, hm, hours = 48) => ({ from: at(hm, day) - hours * 3600000, to: at(hm, day) });
const all = (s, machine) => s.spansBetween(P, 0, at('00:00', '2027-06-01')).filter((r) => !machine || r.machine === machine);
const view = (r) => r.map((x) => `${x.machine} ${x.source} ${x.from_at} ${x.to_at} ${x.name}`);
const put = (s, w, list, machine = 'mac', source = 'mac-focus') => s.replaceSpans(P, machine, source, w, list);

test('MYT-T21 s1 a first file: the rows are kept with machine, source, times and name; the answer is the stretch of the new rows', (t) => {
  const { s } = open(t), w = win(D, '18:00'); const a = put(s, w, [item('Group A', '10:00', '10:30'), item('Group B', '11:00', '11:10'), item(null, '12:00', '12:05')]);
  assert.deepEqual(a, { from: at('10:00'), to: at('12:05') }); const rows = all(s); assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((r) => [r.machine, r.source, r.from_at, r.to_at, r.name, r.person]), [['mac', 'mac-focus', at('10:00'), at('10:30'), 'Group A', P], ['mac', 'mac-focus', at('11:00'), at('11:10'), 'Group B', P], ['mac', 'mac-focus', at('12:00'), at('12:05'), null, P]]);
  assert.equal(new Set(rows.map((r) => r.id)).size, 3, 'an id for each'); for (const r of rows) assert.ok(r.to_at > r.from_at);
});
test('MYT-T21 s2 the same file again is null and the same rows, with the same ids', (t) => {
  const { s } = open(t), w = win(D, '18:00'), list = [item('Group A', '10:00', '10:30'), item('Group B', '11:00', '11:10')]; put(s, w, list); const before = all(s);
  assert.equal(put(s, w, list), null); assert.deepEqual(all(s), before); assert.equal(put(s, { ...w, to: w.to + 60000 }, list), null, 'a later window with the same spans');
});
test('MYT-T21 s3 a grown last span is one row and the answer is that stretch', (t) => {
  const { s } = open(t), w = win(D, '18:00'); put(s, w, [item('Group A', '10:00', '10:30'), item('Group B', '11:00', '11:10')]); const id = all(s)[1].id;
  const a = put(s, w, [item('Group A', '10:00', '10:30'), item('Group B', '11:00', '11:20')]); assert.ok(a && a.from >= at('11:00') && a.from <= at('11:10') && a.to === at('11:20'), JSON.stringify(a));
  const rows = all(s); assert.equal(rows.length, 2); assert.equal(rows[1].id, id, 'the same row'); assert.equal(rows[1].to_at, at('11:20')); assert.equal(rows[0].to_at, at('10:30'));
});
test('MYT-T21 s4 a span that is gone from the file is deleted, and a new one is added', (t) => {
  const { s } = open(t), w = win(D, '18:00'); put(s, w, [item('Group A', '10:00', '10:30'), item('Group B', '11:00', '11:20')]);
  const a = put(s, w, [item('Group A', '10:00', '10:30')]); assert.ok(a && a.from >= at('11:00') && a.to === at('11:20'), JSON.stringify(a)); assert.deepEqual(view(all(s)), [`mac mac-focus ${at('10:00')} ${at('10:30')} Group A`]);
  const b = put(s, w, [item('Group A', '10:00', '10:30'), item('Group B', '13:00', '13:10')]); assert.deepEqual(b, { from: at('13:00'), to: at('13:10') }); assert.equal(all(s).length, 2);
});
test('MYT-T21 s5 F10 the edge: a kept row 17:50-18:10 of D-2 and a file at D 18:00 whose first span starts at the window start = ONE row with the old id', (t) => {
  const { s } = open(t); put(s, win(D1, '18:00'), [item('Group A', '17:50', '18:10', D2)]); const old = all(s)[0]; assert.equal(all(s).length, 1);
  const w = win(D, '18:00'); assert.equal(w.from, at('18:00', D2)); put(s, w, [item('Group A', '18:00', '18:30', D2), item('Group B', '09:00', '09:10', D)]);
  const rows = all(s).filter((r) => r.name === 'Group A'); assert.equal(rows.length, 1, JSON.stringify(view(all(s)))); assert.equal(rows[0].id, old.id, 'the old id'); assert.equal(rows[0].from_at, at('17:50', D2)); assert.equal(rows[0].to_at, at('18:30', D2));
  assert.equal(all(s).length, 2); assert.equal(put(s, w, [item('Group A', '18:00', '18:30', D2), item('Group B', '09:00', '09:10', D)]), null, 'the same file again');
});
test('MYT-T21 s6 F10 once more a minute later: the window moved 60 s, still one row with the old id', (t) => {
  const { s } = open(t); put(s, win(D1, '18:00'), [item('Group A', '17:50', '18:10', D2)]); const old = all(s)[0].id;
  put(s, win(D, '18:00'), [item('Group A', '18:00', '18:30', D2)]); const w2 = win(D, '18:01'); put(s, w2, [item('Group A', '18:01', '18:31', D2)]);
  let rows = all(s); assert.equal(rows.length, 1, JSON.stringify(view(rows))); assert.equal(rows[0].id, old); assert.equal(rows[0].from_at, at('17:50', D2)); assert.equal(rows[0].to_at, at('18:31', D2));
  for (let i = 2; i < 6; i++) put(s, win(D, `18:0${i}`), [item('Group A', `18:0${i}`, `18:3${i}`, D2)]); rows = all(s); assert.equal(rows.length, 1, 'never one row a minute'); assert.equal(rows[0].id, old);
});
test('MYT-T21 s7 with no such span at the edge the row ends at the edge, and a span of another name is a new row', (t) => {
  const { s } = open(t); put(s, win(D1, '18:00'), [item('Group A', '17:50', '18:10', D2)]);
  put(s, win(D, '18:00'), [item('Group B', '18:00', '18:30', D2)]); const rows = all(s); assert.deepEqual(view(rows), [`mac mac-focus ${at('17:50', D2)} ${at('18:00', D2)} Group A`, `mac mac-focus ${at('18:00', D2)} ${at('18:30', D2)} Group B`], 'cut at the edge');
  const { s: t2 } = open(t); put(t2, win(D1, '18:00'), [item('Group A', '17:50', '18:10', D2)]); put(t2, win(D, '18:00'), []); assert.deepEqual(view(all(t2)), [`mac mac-focus ${at('17:50', D2)} ${at('18:00', D2)} Group A`], 'an empty list keeps what is before the window');
  const { s: t3 } = open(t); put(t3, win(D1, '18:00'), [item('Group A', '17:50', '18:10', D2)]); put(t3, win(D, '18:00'), [item('Group A', '18:05', '18:30', D2)]); assert.equal(all(t3).length, 2, 'a span that does not start at the edge is no join');
});
test('MYT-T21 s8 another machine, another source, a row from window.to on and another person stay', (t) => {
  const { s } = open(t), w = { from: at('09:00'), to: at('18:00') };
  put(s, w, [item('Group A', '10:00', '10:20')], 'mac2'); put(s, { from: at('09:00'), to: at('23:00') }, [item('Group A', '10:00', '10:20'), item('Group A', '19:00', '19:20')]); s.putSlots(P, [{ id: 'slot-a', from: at('10:00'), to: at('10:05'), name: 'T-0001' }]); s.replaceSpans('owner2', 'mac', 'mac-focus', w, [item('Group A', '10:00', '10:20')]);
  put(s, w, [item('Group B', '10:00', '10:10')]);
  const mine = all(s); assert.deepEqual(view(mine.filter((r) => r.machine === 'mac' && r.source === 'mac-focus')), [`mac mac-focus ${at('10:00')} ${at('10:10')} Group B`, `mac mac-focus ${at('19:00')} ${at('19:20')} Group A`], 'replaced inside, the later row stays');
  assert.deepEqual(view(mine.filter((r) => r.machine === 'mac2')), [`mac2 mac-focus ${at('10:00')} ${at('10:20')} Group A`]); assert.equal(mine.filter((r) => r.source === 'page').length, 1);
  assert.equal(s.spansBetween('owner2', 0, at('00:00', '2027-06-01')).length, 1, 'the other person'); assert.equal(s.spansBetween('nobody', 0, at('00:00', '2027-06-01')).length, 0);
});
test('MYT-T21 s9 putSlots: twice = added 1 then 0; more beats = changed 1 and longer; fewer = no change', (t) => {
  const { s } = open(t), n = slotNo('15:05'), from = n * 300000, slot = (beats, id = 'slot-1') => ({ id, from, to: from + beats * 30000, name: 'T-0001' });
  const a = s.putSlots(P, [slot(4)]); assert.equal(a.added, 1); assert.equal(a.changed, 0); assert.deepEqual([a.from, a.to], [from, from + 120000]); const b = s.putSlots(P, [slot(4)]); assert.deepEqual([b.added, b.changed], [0, 0]);
  const c = s.putSlots(P, [slot(7)]); assert.deepEqual([c.added, c.changed], [0, 1]); assert.equal(all(s).length, 1); assert.equal(all(s)[0].to_at, from + 210000);
  const d = s.putSlots(P, [slot(3)]); assert.deepEqual([d.added, d.changed], [0, 0]); assert.equal(all(s)[0].to_at, from + 210000, 'a resend with fewer beats never shrinks it');
  const e = s.putSlots(P, [slot(10), slot(2, 'slot-2')]); assert.deepEqual([e.added, e.changed], [1, 1]); const rows = all(s); assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => [r.machine, r.source, r.name]), [['local', 'page', 'T-0001'], ['local', 'page', 'T-0001']]);
});
test('MYT-T21 s10 spansBetween: what overlaps [from, to), in order, of this person only', (t) => {
  const { s } = open(t); put(s, { from: at('00:00'), to: at('23:00') }, [item('Group A', '10:00', '10:30'), item('Group B', '09:00', '10:00'), item('Group A', '11:00', '11:30')]); put(s, { from: at('00:00'), to: at('23:00') }, [item('Group B', '10:00', '10:10')], 'mac2');
  const names = (from, to) => s.spansBetween(P, at(from), at(to)).map((r) => `${r.machine} ${r.name} ${r.from_at === at('10:00') ? 'x' : ''}`.trim());
  assert.deepEqual(names('10:30', '11:00'), [], 'ends exactly at from, starts exactly at to'); assert.equal(s.spansBetween(P, at('10:00'), at('10:30')).length, 2);
  assert.deepEqual(s.spansBetween(P, at('09:00'), at('12:00')).map((r) => r.from_at), [at('09:00'), at('10:00'), at('10:00'), at('11:00')], 'by from_at'); assert.deepEqual(s.spansBetween(P, at('10:00'), at('10:01')).map((r) => r.machine), ['mac', 'mac2'], 'then machine');
});
test('MYT-T21 s11 clean drops spans that ended over 30 days ago and keeps the rest', (t) => {
  const NOW = at('12:00', D), { s } = open(t, () => NOW); s.putSlots(P, [{ id: 's-old', from: NOW - 31 * DAY, to: NOW - 31 * DAY + 300000, name: 'T-0001' }, { id: 's-new', from: NOW - 29 * DAY, to: NOW - 29 * DAY + 300000, name: 'T-0001' }, { id: 's-today', from: NOW - 60000, to: NOW, name: 'T-0001' }]);
  put(s, { from: NOW - 40 * DAY, to: NOW }, [{ from: NOW - 35 * DAY, to: NOW - 35 * DAY + 60000, name: 'Group A' }, { from: NOW - 2 * DAY, to: NOW - 2 * DAY + 60000, name: 'Group A' }]);
  s.clean(NOW); assert.deepEqual(all(s).map((r) => r.to_at).sort((a, b) => a - b), [NOW - 29 * DAY + 300000, NOW - 2 * DAY + 60000, NOW].sort((a, b) => a - b));
});
test('MYT-T21 s12 wipe deletes the spans of the person and only his', (t) => {
  const { s } = open(t); put(s, { from: at('00:00'), to: at('23:00') }, [item('Group A', '10:00', '10:30')]); s.putSlots(P, [{ id: 's1', from: at('10:00'), to: at('10:05'), name: 'T-0001' }]); s.replaceSpans('owner2', 'mac', 'mac-focus', { from: at('00:00'), to: at('23:00') }, [item('Group A', '10:00', '10:30')]);
  s.wipe(P); assert.equal(all(s).length, 0); assert.equal(s.spansBetween('owner2', 0, at('00:00', '2027-06-01')).length, 1);
});
test('MYT-T21 s13 spanNames holds the names that were sent and nothing else', (t) => {
  const { s } = open(t); put(s, { from: at('00:00'), to: at('23:00') }, [item('Group A', '10:00', '10:30'), item('Side work', '11:00', '11:10'), item(null, '12:00', '12:10')]); s.putSlots(P, [{ id: 's1', from: at('10:00'), to: at('10:05'), name: 'T-0001' }]);
  const text = JSON.stringify(s.spanNames(P)); for (const w of ['Group A', 'Side work']) assert.ok(text.includes(w), w); assert.ok(!text.includes('null'), 'no name is no entry'); assert.equal(JSON.stringify(s.spanNames('nobody')).includes('Side work'), false);
});
