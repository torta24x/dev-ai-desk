// MYT-T20 [sev:critical] Dev Desk T-0429 round 2: one timeline: timer > focus with a group > page slot > messages > focus with no group, in exact ms (src/time-calc.mjs, minutes() with spans).
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents."
// MYT-T20 s1 F1. s2 F2. s3 F3. s4 F5 over midnight. s5 F6 slots. s6 F7. s7 F9. s8 F18 four sources in one stretch. s9 nothing of round 1 changes with no span.
// MYT-T20 s10 200 made-up days: the total is the seconds marked in a plain array. s11 20,000 spans and 5,000 moments. s12 no piece after now.
// Mutants: spans ignored (F1 gives A 10); the chain not cut by focus; timer under focus; the weak layer cut by nothing; slots above focus; two machines added; a piece after now; the union counted twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { minutes } from '../src/time-calc.mjs';
import { A, DAY, addsUp, at, groupMs, mom, ms, settings } from './fixtures/my-time/make.mjs';
import { GB, TR, rowMs, seeded, timer } from './fixtures/my-time/focus.mjs';
import { row, slotRow } from './fixtures/my-time/focus.mjs';

const run = ({ moments = [], spans = [], manual = [], day = DAY, now = at('23:30', day), groups = [A, GB] } = {}) => minutes({ day, now, moments, manual, groups, settings: settings({ dayStart: '00:00' }), ticketRepo: TR, spans });
const msgs = (...hms) => hms.map((h) => mom({ at: at(h), repo: 'alpha' }));
const part = (g, kind, name) => g.parts.find((p) => p.kind === kind && p.name === name);
const rowOf = (r, g) => r.groups.find((x) => x.id === g.id);

test('MYT-T20 s1 F1: focus over messages: B 11, A 8 (3 messages), total 19; without the span A is 10', () => {
  const moments = msgs('10:00', '10:06', '10:20'), r = run({ moments, spans: [row('Group B', '10:04', '10:15')] });
  assert.equal(groupMs(r, GB), ms(11)); assert.equal(groupMs(r, A), ms(8)); assert.equal(r.totalMs, ms(19)); assert.ok(addsUp(r)); assert.equal(r.other.ms, 0);
  assert.deepEqual([part(rowOf(r, GB), 'focus', 'Group B').ms, part(rowOf(r, GB), 'focus', 'Group B').n, part(rowOf(r, GB), 'focus', 'Group B').first, part(rowOf(r, GB), 'focus', 'Group B').last], [ms(11), 1, at('10:04'), at('10:15')]);
  const a = part(rowOf(r, A), 'repo', 'alpha'); assert.deepEqual([a.ms, a.n], [ms(8), 3], 'a message inside the span gives 0 and still counts');
  const w = run({ moments }); assert.equal(groupMs(w, A), ms(10)); assert.equal(w.totalMs, ms(10));
  assert.equal(rowOf(run({ moments, spans: [] }), A).parts.some((p) => p.kind === 'focus'), false);
});
test('MYT-T20 s2 F2: a timer over focus: A 30 by hand, B 20 (11:30-11:50), total 50', () => {
  const r = run({ manual: [timer(A.id, '11:00', '11:30')], spans: [row('Group B', '11:10', '11:50')] });
  assert.equal(groupMs(r, A), ms(30)); assert.equal(groupMs(r, GB), ms(20)); assert.equal(r.totalMs, ms(50)); assert.ok(addsUp(r)); assert.equal(part(rowOf(r, A), 'timer', 'timer').ms, ms(30));
  assert.equal(part(rowOf(r, GB), 'focus', 'Group B').first, at('11:30'), 'its piece starts after the timer');
});
test('MYT-T20 s3 F3: two machines: B 10, A 20, total 30 (not 40); the same group on both: A 30 in 2 stretches', () => {
  const r = run({ spans: [row('Group A', '12:00', '12:30'), row('Group B', '12:10', '12:20', { machine: 'mac2' })] });
  assert.equal(groupMs(r, GB), ms(10)); assert.equal(groupMs(r, A), ms(20)); assert.equal(r.totalMs, ms(30)); assert.ok(addsUp(r));
  const s = run({ spans: [row('Group A', '12:00', '12:30'), row('Group A', '12:10', '12:20', { machine: 'mac2' })] });
  assert.equal(groupMs(s, A), ms(30)); assert.equal(part(rowOf(s, A), 'focus', 'Group A').n, 2); assert.equal(s.totalMs, ms(30));
  const t = run({ spans: [row('Group A', '12:00', '12:30'), row('Group B', '12:10', '12:20', { machine: 'aaa' })] }); assert.equal(groupMs(t, GB), ms(10), 'the later start wins, not the machine name');
  const u = run({ spans: [row('Group A', '12:00', '12:30', { machine: 'zzz' }), row('Group B', '12:00', '12:30', { machine: 'aaa' })] }); assert.equal(u.totalMs, ms(30), 'the same start: one of them, never both'); assert.ok(addsUp(u));
});
test('MYT-T20 s4 F5: a focus over midnight gives 20 on day 1 and 25 on day 2', () => {
  const next = '2026-12-31', spans = [rowMs('Group A', at('23:40'), at('00:25', next))];
  const d1 = run({ spans, now: at('23:30', next) }), d2 = run({ spans, day: next, now: at('23:30', next) }); assert.equal(groupMs(d1, A), ms(20)); assert.equal(groupMs(d2, A), ms(25)); assert.equal(d1.totalMs, ms(20)); assert.equal(d2.totalMs, ms(25)); assert.ok(addsUp(d1) && addsUp(d2));
  assert.equal(part(rowOf(d2, A), 'focus', 'Group A').first, at('00:00', next), 'first = the start of its first piece'); assert.equal(part(rowOf(d1, A), 'focus', 'Group A').last, at('00:00', next));
});
test('MYT-T20 s5 F6: a page slot beside focus: A 10, our page T-0001 2, total 12; the 3 minutes under the focus give 0', () => {
  const r = run({ spans: [row('Group A', '15:00', '15:10'), slotRow('T-0001', '15:05', 6), slotRow('T-0001', '15:10', 4)] });
  assert.equal(groupMs(r, A), ms(10)); assert.equal(groupMs(r, GB), ms(2)); assert.equal(r.totalMs, ms(12)); assert.ok(addsUp(r));
  const o = part(rowOf(r, GB), 'ourpage', 'T-0001'); assert.deepEqual([o.ms, o.n, o.first, o.last], [ms(2), 1, at('15:10'), at('15:12')], 'n = slots that gave at least 1 ms');
  const lone = run({ spans: [slotRow('T-0009', '09:00', 10)] }); assert.equal(lone.other.ms, ms(5), 'a ticket with no group: Other'); assert.equal(part(lone.other, 'ourpage', 'T-0009').ms, ms(5));
});
test('MYT-T20 s6 F7: a late file changes the past: messages gave A 10, a focus B 08:50-09:30 makes B 40 and A 0 with 2 messages', () => {
  const moments = msgs('09:00', '09:08'); assert.equal(groupMs(run({ moments }), A), ms(10)); assert.equal(run({ moments }).totalMs, ms(10));
  const r = run({ moments, spans: [row('Group B', '08:50', '09:30')] }); assert.equal(groupMs(r, GB), ms(40)); assert.equal(groupMs(r, A), 0); assert.equal(r.totalMs, ms(40)); assert.ok(addsUp(r));
  const a = part(rowOf(r, A), 'repo', 'alpha'); assert.deepEqual([a.ms, a.n], [0, 2]);
});
test('MYT-T20 s7 F9: a name that fits no group: Other "Side work" 10', () => {
  const r = run({ spans: [row('Side work', '17:00', '17:10')] }); assert.equal(r.other.ms, ms(10)); assert.equal(r.totalMs, ms(10)); assert.deepEqual(r.other.parts.map((p) => [p.kind, p.name, p.ms]), [['focus', 'Side work', ms(10)]]); assert.ok(addsUp(r));
  assert.equal(rowOf(r, A).ms + rowOf(r, GB).ms, 0);
});
test('MYT-T20 s8 F18: timer, focus, slot, messages and a focus with no group in one stretch: A 7, B 3, Other 5, total 15', () => {
  const r = run({ manual: [timer(A.id, '10:00', '10:02')], moments: msgs('09:58', '10:06'), spans: [row('Group B', '10:01', '10:04'), slotRow('T-0001', '10:00', 10), row(null, '09:55', '10:10')] });
  assert.equal(groupMs(r, A), ms(7)); assert.equal(groupMs(r, GB), ms(3)); assert.equal(r.other.ms, ms(5)); assert.equal(r.totalMs, ms(15)); assert.ok(addsUp(r));
  assert.equal(part(rowOf(r, A), 'timer', 'timer').ms, ms(2)); assert.equal(part(rowOf(r, A), 'repo', 'alpha').ms, ms(5)); assert.equal(part(rowOf(r, GB), 'focus', 'Group B').ms, ms(2)); assert.equal(part(rowOf(r, GB), 'ourpage', 'T-0001').ms, ms(1));
  assert.deepEqual(r.other.parts.map((p) => [p.kind, p.name, p.ms]), [['focus', '(no rule)', ms(5)]]);
});
test('MYT-T20 s9 with spans = [] or no argument the answer of round 1 does not change', () => {
  const moments = msgs('10:00', '10:06', '10:20'), a = run({ moments }), b = minutes({ day: DAY, now: at('23:30'), moments, manual: [], groups: [A, GB], settings: settings({ dayStart: '00:00' }), ticketRepo: TR });
  assert.deepEqual(a, b); assert.deepEqual(Object.keys(b).sort(), ['day', 'groups', 'notCounted', 'other', 'running', 'totalMs']);
  for (const g of b.groups) for (const p of g.parts) assert.deepEqual(Object.keys(p).sort(), ['first', 'kind', 'last', 'ms', 'n', 'name'], 'no new key in a part');
});
test('MYT-T20 s12 no piece after now', () => {
  const r = run({ now: at('10:10'), spans: [row('Group A', '10:00', '10:30'), slotRow('T-0001', '10:05', 10)] }); assert.equal(r.totalMs, ms(10)); assert.equal(groupMs(r, A), ms(10)); assert.ok(addsUp(r));
  const w = run({ now: at('10:10'), spans: [row(null, '10:00', '10:30')] }); assert.equal(w.totalMs, ms(10));
  assert.equal(run({ now: at('10:00'), spans: [row('Group A', '10:00', '10:30')] }).totalMs, 0);
});

// ---- the plain array: one entry for each second of a day, marked by the inputs, counted by hand ----
function reference({ day, timers, spans, messages }) {
  const from = at('00:00', day) / 1000, to = from + 86400, mark = new Uint8Array(86400), put = (a, b) => { for (let s = Math.max(a, from); s < Math.min(b, to); s++) mark[s - from] = 1; };
  for (const [a, b] of timers) put(a, b); for (const s of spans) put(s.from_at / 1000, s.to_at / 1000);
  const sorted = [...messages].sort((x, y) => x - y); let prev = null;
  for (const t of sorted) { const start = prev !== null && t - prev <= 600 ? prev : Math.max(prev ?? -Infinity, t - 120); put(start, t); prev = t; }
  return mark.reduce((n, x) => n + x, 0);
}
function made(rnd, day) {
  const from = at('00:00', day) / 1000, pick = (n) => Math.floor(rnd() * n), sec = () => from - 7200 + pick(86400 + 14400), names = ['Group A', 'Group B', null, 'Side work'];
  const timers = Array.from({ length: pick(5) }, () => { const a = sec(); return [a, a + 60 + pick(7000)]; }).sort((x, y) => x[0] - y[0]); let free = -Infinity; const flat = []; for (const [a, b] of timers) { const s = Math.max(a, free); if (b > s) { flat.push([s, b]); free = b; } }
  const spans = Array.from({ length: pick(13) }, (_, i) => { const a = sec(); return { id: `x${day}${i}`, machine: ['mac', 'mac2', 'mac3'][pick(3)], source: 'mac-focus', from_at: a * 1000, to_at: (a + 1 + pick(5400)) * 1000, name: names[pick(names.length)] }; });
  for (let i = 0, k = pick(7); i < k; i++) { const slot = Math.floor((from + pick(86400)) / 300), beats = 1 + pick(10); spans.push({ id: `p${day}${i}`, machine: 'local', source: 'page', from_at: slot * 300000, to_at: slot * 300000 + beats * 30000, name: ['T-0001', 'T-0002'][pick(2)] }); }
  const messages = Array.from({ length: pick(45) }, () => sec());
  return { timers: flat, spans, messages };
}
const total = ({ day, timers, spans, messages }) => minutes({ day, now: at('00:00', day) + 3 * 86400000, moments: messages.map((t, i) => mom({ id: `m${day}${i}`, at: t * 1000, repo: 'alpha' })), manual: timers.map(([a, b]) => ({ grp: A.id, kind: 'timer', from_at: a * 1000, to_at: b * 1000, min: null })), groups: [A, GB], settings: settings({ dayStart: '00:00' }), ticketRepo: { 'T-0001': 'beta-app' }, spans });

test('MYT-T20 s10 200 made-up days: the total is the marked seconds of a plain array; one more span changes it by 0 to its own length', () => {
  const rnd = seeded(20260101);
  for (let i = 0; i < 200; i++) {
    const day = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), input = made(rnd, day), r = total({ day, ...input }), want = reference({ day, ...input });
    assert.equal(r.totalMs, want * 1000, `day ${day}`); assert.ok(addsUp(r), `day ${day}: the parts add up`);
    const from = at('00:00', day) / 1000, a = from + Math.floor(rnd() * 86400), extra = { id: `e${i}`, machine: 'mac9', source: 'mac-focus', from_at: a * 1000, to_at: (a + 1 + Math.floor(rnd() * 3000)) * 1000, name: i % 2 ? 'Group B' : null };
    const more = { ...input, spans: [...input.spans, extra] }, plus = total({ day, ...more }).totalMs, len = (Math.min(extra.to_at, (from + 86400) * 1000) - extra.from_at);
    assert.equal(plus, reference({ day, ...more }) * 1000, `day ${day} with one more`); assert.ok(plus - r.totalMs >= 0 && plus - r.totalMs <= len, `day ${day}: +${plus - r.totalMs} of at most ${len}`);
  }
});
test('MYT-T20 s11 20,000 spans and 5,000 moments in one day: the same equality', { timeout: 300000 }, () => {
  const rnd = seeded(77), day = DAY, from = at('00:00', day) / 1000, pick = (n) => Math.floor(rnd() * n), names = ['Group A', 'Group B', null, 'Side work'];
  const spans = Array.from({ length: 20000 }, (_, i) => { const a = from + pick(86000); return { id: `b${i}`, machine: ['mac', 'mac2'][pick(2)], source: 'mac-focus', from_at: a * 1000, to_at: (a + 30 + pick(300)) * 1000, name: names[pick(4)] }; });
  const messages = Array.from({ length: 5000 }, () => from + pick(86400)), input = { day, timers: [], spans, messages }, r = total(input);
  assert.equal(r.totalMs, reference(input) * 1000); assert.ok(addsUp(r)); assert.ok(r.totalMs <= 86400000);
});
