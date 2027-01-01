// MYT-T19 [sev:critical] Dev Desk T-0429 round 2: the contract of the focus file, the words of the page, the slots body and the group of a span (src/time-contract.mjs, section 8).
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents."
// MYT-T19 s1 focusFile: the file of plan 1.1 is taken. s2 each fault word. s3 the window edge, at and now. s4 empty with windows 0. s5 focusWhy: each word with its since.
// MYT-T19 s6 slotsBody: each refusal, dropped, beats to minutes. s7 spanGroup: each way to a group, and the order of R41.
// Mutants: a sixth key let through; 'local' as a machine; at 6 min ahead taken; at below lastAt taken; clock check dropped; 20,001 spans taken; a span end after now; window cut dropped; the words of focusWhy in another order; beats to minutes wrong; spanGroup exact match only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { focusFile, focusWhy, slotsBody, spanGroup, idSlot, SLOT_MS } from '../src/time-contract.mjs';
import { A, B, at, ms } from './fixtures/my-time/make.mjs';
import { NOW, fileBody, sent } from './fixtures/my-time/focus.mjs';

const take = (o, over = {}, { machine = 'mac', now = NOW, ...opt } = {}) => focusFile(o, machine, now, opt);

test('MYT-T19 s1 the file of plan 1.1 is taken: spans in ms, window, note', () => {
  const r = take(fileBody({ spans: [sent('Group A', '10:00', '10:30'), sent(null, '11:00', '11:10')] }));
  assert.equal(r.fault, undefined); assert.equal(r.at, NOW); assert.deepEqual(r.window, { from: NOW - 48 * 3600000, to: NOW });
  assert.deepEqual(r.spans, [{ from: at('10:00'), to: at('10:30'), name: 'Group A' }, { from: at('11:00'), to: at('11:10'), name: null }]);
  assert.deepEqual(r.note, { windows: 812, titled: 812, lastWindow: NOW / 1000 - 10, lastAway: NOW / 1000 - 15 }); assert.equal(r.empty, false);
  assert.equal(take(fileBody({ spans: [sent('  Group A ', '10:00', '10:30')] })).spans[0].name, 'Group A', 'the name is trimmed');
  assert.equal(take(fileBody({ spans: [sent('x'.repeat(60), '10:00', '10:30')] })).fault, undefined, '60 characters');
  assert.deepEqual(take(fileBody({ spans: [sent(null, '11:00', '11:10'), sent('Group A', '10:00', '10:30')] })).spans.map((s) => s.from), [at('10:00'), at('11:00')], 'sorted by from');
  const edge = take(fileBody({ at: NOW + 5 * 60000 })); assert.equal(edge.fault, undefined, 'at exactly 5 min ahead is taken');
  assert.equal(take(fileBody(), {}, { arrived: NOW + 5 * 60000 - 0 }).fault, undefined, 'at exactly 5 min before arrived is taken');
  assert.equal(take(fileBody(), {}, { lastAt: NOW }).fault, undefined, 'lastAt equal is taken');
  assert.equal(take(fileBody({ hours: 72 })).fault, undefined); assert.equal(take(fileBody({ hours: 1 })).fault, undefined);
  assert.equal(take(fileBody({ note: { windows: 0, titled: 0, lastWindow: null, lastAway: null }, spans: [] })).fault, undefined, 'null times in the note');
  const twenty = Array.from({ length: 20000 }, (_, i) => ({ group: 'Group A', start: NOW / 1000 - 40000 + i, seconds: 1 })); assert.equal(take(fileBody({ spans: twenty })).fault, undefined, '20,000 spans are taken');
});
test('MYT-T19 s2 each fault: the word, and the spans are not read', () => {
  const cases = {
    shape: [{ ...fileBody(), title: 'ZQ-CANARY-7731 wage list' }, (() => { const b = fileBody(); delete b.note; return b; })(), null, [], 'text'],
    machine: [fileBody({ machine: 'beta' }), fileBody({ machine: 'local' }, {}), fileBody({ machine: 'Mac' })],
    source: [fileBody({ source: 'page' }), fileBody({ source: undefined })],
    time: [fileBody({ at: NOW + 6 * 60000 }), fileBody({ hours: 0 }), fileBody({ hours: 73 }), fileBody({ hours: 1.5 }), fileBody({ at: 1.5 }), fileBody({ at: '1798800000000' })],
    note: [fileBody({ note: { ...fileBody().note, extra: 1 } }), fileBody({ note: { ...fileBody().note, windows: -1 } }), fileBody({ note: { ...fileBody().note, titled: 1.5 } }), fileBody({ note: { ...fileBody().note, lastAway: 'x' } }), fileBody({ note: null }), fileBody({ note: { windows: 1, titled: 1, lastWindow: 1 } })],
    count: [fileBody({ spans: Array.from({ length: 20001 }, (_, i) => ({ group: 'Group A', start: NOW / 1000 - 40000 + i, seconds: 1 })) }), fileBody({ spans: 'none' })],
    value: [fileBody({ spans: [{ ...sent('Group A', '10:00', '10:30'), app: 'x' }] }), fileBody({ spans: [sent('   ', '10:00', '10:30')] }), fileBody({ spans: [sent('x'.repeat(61), '10:00', '10:30')] }),
      fileBody({ spans: [sent('Group\u0007A', '10:00', '10:30')] }), fileBody({ spans: [{ group: 'Group A', start: at('10:00') / 1000, seconds: 0 }] }), fileBody({ spans: [{ group: 'Group A', start: at('10:00') / 1000, seconds: 48 * 3600 + 1 }] }),
      fileBody({ spans: [{ group: 'Group A', start: 1.5, seconds: 60 }] }), fileBody({ spans: [{ group: 7, start: at('10:00') / 1000, seconds: 60 }] }), fileBody({ spans: ['text'] }), fileBody({ spans: [{ group: 'Group A', start: at('10:00') / 1000 }] })],
  };
  for (const [word, list] of Object.entries(cases)) list.forEach((o, i) => { const r = take(o); assert.equal(r.fault, word, `${word} #${i}: ${JSON.stringify(r).slice(0, 120)}`); assert.equal(r.spans, undefined, `${word} #${i}: nothing is taken`); });
  assert.equal(take(fileBody(), {}, { arrived: NOW + 6 * 60000 }).fault, 'clock', 'at 6 min before it arrived'); assert.equal(take(fileBody(), {}, { arrived: NOW + 6 * 60000 + 1 }).fault, 'clock');
  assert.equal(take(fileBody(), {}, { arrived: NOW + 24 * 3600000 }).fault, 'clock');
  assert.equal(take(fileBody(), {}, { lastAt: NOW + 1 }).fault, 'old', 'at below lastAt'); assert.equal(take(fileBody(), {}, { lastAt: NOW + 3600000 }).fault, 'old');
  assert.equal(take(fileBody(), {}, { machine: 'other' }).fault, 'machine', 'a name that is not the name of the file');
  for (const bad of ['local', 'Mac', 'a'.repeat(21), 'x y', '']) assert.equal(take(fileBody({ machine: bad }), {}, { machine: bad }).fault, 'machine', `file name "${bad}"`);
});
test('MYT-T19 s3 a span over the window edge is cut, one before it is dropped, none ends after at or now', () => {
  const T = at('18:00'), w = (spans, o = {}) => take(fileBody({ at: T, hours: 2, spans, ...o }), {}, { now: T, ...o.opt });
  const r = w([sent('Group A', '15:30', '16:30'), sent('Group B', '15:00', '15:30'), sent('Group A', '15:00', '16:00'), sent('Group A', '17:50', '18:30')]);
  assert.equal(r.fault, undefined); assert.deepEqual(r.window, { from: at('16:00'), to: T });
  assert.deepEqual(r.spans, [{ from: at('16:00'), to: at('16:30'), name: 'Group A' }, { from: at('17:50'), to: T, name: 'Group A' }], 'cut at the window start and at at; the one that ends at the edge is dropped');
  const ahead = take(fileBody({ at: T + 3 * 60000, hours: 2, spans: [sent('Group A', '17:50', '18:10')] }), {}, { now: T });
  assert.equal(ahead.fault, undefined); assert.deepEqual(ahead.spans, [{ from: at('17:50'), to: T, name: 'Group A' }], 'no piece after now');
  const future = take(fileBody({ at: T + 3 * 60000, hours: 2, spans: [sent('Group A', '18:01', '18:02')] }), {}, { now: T }); assert.equal(future.fault, undefined); assert.deepEqual(future.spans, [], 'a span after now is dropped, not a fault');
  for (const s of take(fileBody({ at: T, hours: 72, spans: [sent('Group A', '10:00', '10:30')] }), {}, { now: T }).spans) assert.ok(s.to <= T && s.from >= T - 72 * 3600000);
});
test('MYT-T19 s4 a file with windows 0 is empty', () => {
  const r = take(fileBody({ note: { windows: 0, titled: 0, lastWindow: null, lastAway: null }, spans: [] })); assert.equal(r.empty, true); assert.deepEqual(r.spans, []); assert.equal(r.note.windows, 0);
  assert.equal(take(fileBody()).empty, false);
});
test('MYT-T19 s5 focusWhy: each word with its since, in the order of the contract', () => {
  const T = NOW, note = (o = {}) => ({ windows: 5, titled: 5, lastWindow: T / 1000 - 30, lastAway: T / 1000 - 30, ...o }), why = (x, now = T) => focusWhy(x, now);
  assert.deepEqual(why({}), { why: 'file', since: null }, 'no file yet'); assert.deepEqual(why({ at: T }), { why: 'file', since: null }, 'no note');
  assert.deepEqual(why({ at: T, note: note(), fault: 'json' }), { why: 'json', since: T }); assert.deepEqual(why({ at: null, note: null, fault: 'clock' }), { why: 'clock', since: null });
  assert.deepEqual(why({ at: T - 4 * 60000, note: note() }), { why: 'file', since: T - 4 * 60000 }, '4 minutes old'); assert.equal(why({ at: T - 2 * 60000, note: note() }).why, null, '2 minutes old is fresh');
  assert.deepEqual(why({ at: T, note: note({ windows: 0 }) }), { why: 'windows', since: T }); assert.deepEqual(why({ at: T, note: note({ titled: 0 }) }), { why: 'titles', since: T });
  assert.deepEqual(why({ at: T, note: note({ windows: 0, titled: 0, lastAway: null }) }), { why: 'windows', since: T }, 'windows before titles before away');
  assert.deepEqual(why({ at: T, note: note({ titled: 0, lastAway: null }) }), { why: 'titles', since: T });
  assert.deepEqual(why({ at: T, note: note({ lastAway: null }) }), { why: 'away', since: T }, 'no away time at all');
  assert.deepEqual(why({ at: T, note: note({ lastAway: T / 1000 - 601 }) }), { why: 'away', since: (T / 1000 - 601) * 1000 }, '601 s');
  assert.equal(why({ at: T, note: note({ lastAway: T / 1000 - 600 }) }).why, null, '600 s is still fine');
  assert.deepEqual(why({ at: T, note: note({ lastWindow: null }) }), { why: 'window', since: T }); assert.deepEqual(why({ at: T, note: note({ lastWindow: T / 1000 - 700 }) }), { why: 'window', since: (T / 1000 - 700) * 1000 });
  assert.equal(why({ at: T, note: note({ lastWindow: null, lastAway: null }) }).why, 'away', 'away before window');
  assert.deepEqual(why({ at: T, note: note() }), { why: null, since: null });
});
test('MYT-T19 s6 slotsBody: each refusal, the dropped, beats to minutes', () => {
  const N = NOW, slot = Math.floor(N / SLOT_MS), ok = (slots, floor) => slotsBody({ ticket: 'T-0001', slots }, N, floor), no = (b) => assert.throws(() => slotsBody(b, N, 0), (e) => e.code === 'bad_time', JSON.stringify(b).slice(0, 80));
  const r = ok([[slot - 1, 7], [slot - 2, 10]]); assert.equal(r.ticket, 'T-0001'); assert.equal(r.dropped, 0);
  assert.deepEqual(r.spans.map((s) => [s.from, s.to, s.name, s.id]), [[(slot - 1) * SLOT_MS, (slot - 1) * SLOT_MS + 3.5 * 60000, 'T-0001', idSlot('T-0001', slot - 1)], [(slot - 2) * SLOT_MS, (slot - 2) * SLOT_MS + 5 * 60000, 'T-0001', idSlot('T-0001', slot - 2)]], '7 beats = 3.5 min, 10 = 5 min');
  assert.equal(ok([[slot - 1, 1]]).spans[0].to - ok([[slot - 1, 1]]).spans[0].from, 30000);
  no({ ticket: 'T-0001', slots: [[slot, 1]], extra: 1 }); no({ slots: [[slot, 1]] }); no({ ticket: 't-1', slots: [[slot, 1]] }); no({ ticket: 'T-', slots: [[slot, 1]] }); no({ ticket: 'T-0001', slots: [] }); no({ ticket: 'T-0001', slots: 'x' });
  no({ ticket: 'T-0001', slots: Array.from({ length: 289 }, (_, i) => [slot - 1 - i, 1]) }); assert.equal(ok(Array.from({ length: 288 }, (_, i) => [slot - 1 - i, 1])).spans.length + ok(Array.from({ length: 288 }, (_, i) => [slot - 1 - i, 1])).dropped, 288);
  for (const p of [[slot], [slot, 1, 2], ['x', 1], [slot, 0], [slot, 11], [slot, 1.5], [-1, 1], [slot + 0.5, 1], [slot, '3'], 'x']) no({ ticket: 'T-0001', slots: [p] });
  no({ ticket: 'T-0001', slots: [[slot - 1, 2], [slot - 1, 3]] });
  const d = ok([[slot + 1, 2], [slot - 1, 2]]); assert.equal(d.dropped, 1, 'a slot in the future'); assert.equal(d.spans.length, 1);
  assert.equal(ok([[slot, 2]]).dropped, 0, 'the slot that starts now'); const old = slot - 168 * 12; assert.equal(ok([[old, 2], [old - 1, 2]]).dropped, 1, 'over 168 h'); assert.equal(ok([[old, 2], [old - 1, 2]]).spans[0].from, old * SLOT_MS);
  const f = ok([[slot - 12, 2], [slot - 13, 2]], (slot - 12) * SLOT_MS); assert.equal(f.dropped, 1, 'before the floor'); assert.equal(f.spans.length, 1); assert.equal(f.spans[0].from, (slot - 12) * SLOT_MS);
  assert.equal(ok([[slot - 1, 2]], 0).dropped, 0);
});
test('MYT-T19 s7 spanGroup: by group name, repo, session, free part, ticket, repo of the ticket; null; the order of R41', () => {
  const G = (id, name, members) => ({ id, name, limitMin: 0, members }), ga = G('g0000000a', 'Group A', [{ kind: 'repo', name: 'alpha' }]), gb = G('g0000000b', 'Group B', [{ kind: 'repo', name: 'beta-app' }, { kind: 'ticket', name: 'T-0001' }]);
  const gs = G('g0000000c', 'Group C', [{ kind: 'session', name: 'work-1' }]), gn = G('g0000000d', 'Group D', [{ kind: 'name', name: 'Side work' }]), groups = [ga, gb, gs, gn], ticketRepo = { 'T-0001': 'beta-app', 'T-0002': 'alpha', 'T-0003': 'nowhere' };
  const f = (name, g = groups, t = ticketRepo) => spanGroup(name, { groups: g, ticketRepo: t });
  assert.equal(f('Group A'), ga.id, 'group name'); assert.equal(f('group-a'), ga.id, 'key of the name'); assert.equal(f('alpha'), ga.id, 'repo'); assert.equal(f('work 1'), gs.id, 'session'); assert.equal(f('Side work'), gn.id, 'free part'); assert.equal(f('side-work'), gn.id);
  assert.equal(f('Beta App'), gb.id); assert.equal(f('beta_app'), gb.id); assert.equal(f('T-0001'), gb.id, 'its ticket member'); assert.equal(f('T-0002'), ga.id, 'the repo of the ticket'); assert.equal(f('T-0003'), null); assert.equal(f('T-0009'), null);
  assert.equal(f(null), null); assert.equal(f(''), null); assert.equal(f('   '), null); assert.equal(f(7), null); assert.equal(f('nothing here'), null);
  const same = G('g0000000e', 'alpha', []); assert.equal(f('alpha', [ga, same]), same.id, 'R41: the group name before the repo'); assert.equal(f('alpha', [same, ga]), same.id);
  const both = G('g0000000f', 'Other', [{ kind: 'session', name: 'alpha' }]); assert.equal(f('alpha', [both, ga]), ga.id, 'repo before session'); assert.equal(f('alpha', [G('g0000000g', 'Z', [{ kind: 'name', name: 'alpha' }]), both]), both.id, 'session before a free part');
  assert.equal(f('T-0001', [G('g0000000h', 'Only repo', [{ kind: 'repo', name: 'beta-app' }])]), 'g0000000h', 'no ticket member: the repo of the ticket');
});
