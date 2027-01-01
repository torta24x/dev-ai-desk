// MYT-T27 [sev:critical] Dev Desk T-0429 round 2, after the review: what may take kept focus away, bars that come back, slots side by side, and who owns a row (src/time-*.mjs).
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents."
// MYT-T27 s1 no away data = empty. s2 note.first: a new store of the other machine takes nothing away. s3 a bar that was not reached for a while opens again with no second line; closed by the person = stays closed.
// MYT-T27 s4 slots of several tickets in one window lie one after the other. s5 an unknown ticket is dropped; 20,000 page rows at most. s6 100 names in a file; no format characters.
// MYT-T27 s7 a new time keeper gets nothing of the other one. s8 an old group name is not free. s9 the docs say what the collector of the slots must do.
// Mutants: empty only for windows 0; first ignored; a withdrawn bar closed for good; every slot at the start of its window; no cap in the window; no look at the tickets; no count of the rows; the names not counted; no floor for a new keeper; the old name taken by a new group.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { minutes } from '../src/time-calc.mjs';
import { GROUP_SENT, focusFile } from '../src/time-contract.mjs';
import { line, rig } from './fixtures/my-time/rig.mjs';
import { A, addsUp, at, groupMs, ms, settings } from './fixtures/my-time/make.mjs';
import { GB as B, NOW, TR, fileBody, row, sent, slotNo, slotRow } from './fixtures/my-time/focus.mjs';

const D = '2026-12-30', D1 = '2026-12-29', P = '/api/my-time';
const GA = { name: 'Group A', limitMin: 0, members: [{ kind: 'repo', name: 'alpha' }] }, GB = { name: 'Group B', limitMin: 100, members: [{ kind: 'repo', name: 'beta-app' }] };
const TICKETS = [{ key: 'T-0001', repo: 'beta-app' }, { key: 'T-0002', repo: 'alpha' }, { key: 'T-0003', repo: 'alpha' }];
const mk = async (t, clock, o = {}) => { const r = await rig(t, { clock, tickets: TICKETS, ...o }); await r.setup([GA, GB], { dayStart: '00:00', ...o.set }); return r; };
const note = (t, o = {}) => ({ windows: 9, titled: 9, lastWindow: t / 1000 - 5, lastAway: t / 1000 - 5, ...o });
const put = (r, name, body) => { const f = join(r.dirs.inbox, name); writeFileSync(f, JSON.stringify(body)); utimesSync(f, new Date(r.clock.t), new Date(r.clock.t)); };
const drop = (r, spans, o = {}) => put(r, 'mac.focus', fileBody({ at: r.clock.t, note: note(r.clock.t, o.note), hours: o.hours ?? 48, spans }));
const used = async (r, name, day = null, who = 'owner1') => (await r.get(P, { who, query: day ? `day=${day}` : '' })).body.groups.find((g) => g.name === name).usedMs / 60000;
const post = (r, ticket, slots) => r.post(`${P}/slots`, { ticket, slots }, { who: 'bot1' });
const save = async (r, fn) => { const v = await r.view(); return r.post(`${P}/groups`, { rev: v.rev, groups: fn(v.setup.groups) }); };

test('MYT-T27 s1 a file with no word of the away watcher is empty: the kept spans stay', async (t) => {
  assert.equal(focusFile(fileBody({ note: { ...fileBody().note, lastAway: null } }), 'mac', NOW).empty, true); assert.equal(focusFile(fileBody(), 'mac', NOW).empty, false);
  const r = await mk(t, at('12:00', D)); drop(r, [sent('Group B', '10:00', '11:30', D), sent('Group B', '10:00', '12:00', D1)]); await r.ticks(2); r.clock.t = at('12:05', D); drop(r, [], { note: { lastAway: null } }); await r.ticks(2);
  assert.deepEqual([await used(r, 'Group B'), await used(r, 'Group B', D1)], [90, 120]); assert.equal((await r.view()).notSeen.focus[0].why, 'away');
});
test('MYT-T27 s2 note.first: a store that begins at 12:03 replaces only from 12:03 on; null or no key = the whole window; 72 hours', async (t) => {
  const f = (first, o = {}) => focusFile(fileBody({ hours: 72, note: { ...fileBody().note, first }, spans: [sent('Group A', '10:00', '10:30')], ...o }), 'mac', NOW), edge = NOW - 72 * 3600000;
  assert.equal(f(null).window.from, edge); assert.equal(f(edge / 1000 - 60).window.from, edge); assert.equal(f(at('09:00') / 1000).window.from, at('09:00')); assert.deepEqual(f(at('10:10') / 1000).spans, [{ from: at('10:10'), to: at('10:30'), name: 'Group A' }]); for (const bad of ['x', 1.5, -1]) assert.equal(f(bad).fault, 'note', String(bad));
  const r = await mk(t, at('12:00', D)); drop(r, [sent('Group B', '10:00', '11:30', D), sent('Group B', '10:00', '12:00', D1)], { hours: 72 }); await r.ticks(2);
  r.clock.t = at('12:10', D); drop(r, [sent('Group B', '12:03', '12:10', D)], { hours: 72, note: { first: at('12:03', D) / 1000 } }); await r.ticks(2); assert.deepEqual([await used(r, 'Group B'), await used(r, 'Group B', D1)], [97, 120]);
  r.clock.t = at('12:20', D); drop(r, [], { hours: 72, note: { first: at('12:03', D) / 1000 } }); await r.ticks(2); assert.deepEqual([await used(r, 'Group B'), await used(r, 'Group B', D1)], [90, 120], 'from there on the file is the truth');
  r.clock.t = at('12:21', D); drop(r, [], { note: { first: at('12:30', D) / 1000 } }); await r.ticks(2); assert.equal(await used(r, 'Group B'), 90, 'a start after the file itself: nothing to replace');
});
test('MYT-T27 s3 a bar that was not reached for a while opens again, with one line in the file; closed by the person it stays closed', async (t) => {
  const r = await mk(t, at('09:21', D), { warn: true }), bars = async () => (await r.get(`${P}/bar`)).body.bars.map((b) => b.stage), lines = () => (existsSync(r.files.warnFile) ? readFileSync(r.files.warnFile, 'utf8').trim().split('\n').length : 0);
  const to = async (end) => { r.clock.t += 60000; drop(r, [sent('Group B', '06:00', end, D)]); await r.ticks(2); return bars(); };
  assert.deepEqual(await to('07:21'), ['p80']); assert.equal(lines(), 1); assert.deepEqual(await to('07:18'), []); assert.deepEqual(await to('07:28'), ['p80'], 'reached again'); assert.equal(lines(), 1, 'no second line');
  assert.equal((await r.post(`${P}/dismiss`, { group: r.ids['Group B'], stage: 'p80' })).status, 200); assert.deepEqual(await bars(), []); await to('07:10'); assert.deepEqual(await to('07:28'), [], 'he closed it at this stage'); assert.deepEqual(await to('07:40'), ['p100']); assert.equal(lines(), 2);
  assert.deepEqual(await to('07:30'), []); r.reopen(); assert.deepEqual(await to('07:41'), ['p100'], 'after a restart too'); assert.equal(lines(), 2);
  const q = await mk(t, at('09:21', D), { warn: true }); drop(q, [sent('Group B', '06:00', '07:45', D)]); await q.ticks(2); q.clock.t += 60000; drop(q, [sent('Group B', '06:00', '07:25', D)]); await q.ticks(2); assert.deepEqual((await q.view()).bars.map((b) => b.stage), ['p80'], 'two stages at once, then only the lower one is reached'); assert.equal(readFileSync(q.files.warnFile, 'utf8').trim().split('\n').length, 1);
});
test('MYT-T27 s4 slots of several tickets in one window lie one after the other, by name, up to its end', async (t) => {
  const run = (spans, o = {}) => { const r = minutes({ day: D, now: at('23:30', D), moments: [], manual: [], groups: [A, B], settings: settings({ dayStart: '00:00' }), ticketRepo: { ...TR, 'T-0002': 'alpha', 'T-0003': 'alpha' }, spans, ...o }); assert.ok(addsUp(r)); return r; };
  let r = run([slotRow('T-0002', '10:00', 5, D), slotRow('T-0001', '10:00', 5, D)]); assert.deepEqual([groupMs(r, A), groupMs(r, B), r.totalMs], [ms(2.5), ms(2.5), ms(5)]); const p = r.groups[0].parts[0]; assert.deepEqual([p.name, p.n, p.first, p.last], ['T-0002', 1, at('10:02:30', D), at('10:05', D)]);
  r = run([slotRow('T-0001', '10:00', 8, D), slotRow('T-0002', '10:00', 8, D), slotRow('T-0003', '10:00', 8, D), slotRow('T-0002', '10:05', 2, D)]); assert.deepEqual([groupMs(r, B), groupMs(r, A), r.totalMs], [ms(4), ms(2), ms(6)], 'never over 5 min in a window; the next window is its own');
  r = run([slotRow('T-0001', '10:00', 4, D), slotRow('T-0002', '10:00', 4, D), row('Group A', '10:01', '10:03', { day: D })]); assert.deepEqual([groupMs(r, B), groupMs(r, A), r.totalMs], [ms(1), ms(3), ms(4)], 'the focus still cuts both');
  const q = await mk(t, at('21:00', D)), n = slotNo('20:00', D); for (const k of ['T-0001', 'T-0002']) assert.equal((await post(q, k, [[n, 5]])).body.added, 1); assert.equal((await q.view()).totalMs, ms(5));
  // the day start stands inside a window: the piece behind it belongs to the new day
  const e = await mk(t, at('21:00', D), { set: { dayStart: '04:02' } }), w = slotNo('04:00', D); await post(e, 'T-0001', [[w, 4]]); await post(e, 'T-0002', [[w, 4]]); await e.ticks(2); assert.equal((await e.view()).totalMs, ms(2)); assert.equal((await e.view()).week.at(-2).usedMs, ms(2));
  await post(e, 'T-0003', [[slotNo('04:00', D1), 3]]); await post(e, 'T-0001', [[slotNo('04:00', D1), 4]]); await e.ticks(2); assert.equal((await e.view()).week.at(-2).usedMs, ms(1.5 + 2), 'the moved piece is counted again in its own day');
});
test('MYT-T27 s5 a ticket that the desk does not have is dropped and counted; over 20,000 kept rows the whole call is refused, a longer slot is not', async (t) => {
  const r = await mk(t, at('12:00', D)), n = slotNo('11:00', D); assert.deepEqual((await post(r, 'T-0777', [[n, 5], [n - 1, 5]])).body, { ok: true, added: 0, changed: 0, dropped: 2 }); assert.equal((await r.view()).totalMs, 0); assert.equal((await post(r, 'T-0777', [[n, 11]])).status, 400, 'a wrong shape is still refused'); assert.equal((await post(r, 'T-0001', [[n, 5]])).body.added, 1);
  const db = new DatabaseSync(join(r.dirs.data, 'my-time.sqlite')), add = db.prepare("INSERT INTO spans (id, person, machine, source, from_at, to_at, name) VALUES (?,?,'local','page',?,?,'T-0001')"); db.exec('BEGIN'); for (let i = 0; i < 19998; i++) add.run(`x${i}`, 'owner1', at('00:00', D1) + i, at('00:00', D1) + i + 1); for (let i = 0; i < 50; i++) add.run(`y${i}`, 'owner2', 1e12, 1e12 + 1); db.exec('COMMIT'); const rows = () => db.prepare("SELECT count(*) AS n FROM spans WHERE person = 'owner1' AND source = 'page'").get().n;
  const x = await post(r, 'T-0002', [[n, 5], [n - 1, 5]]); assert.deepEqual([x.status, x.code], [400, 'bad_time']); assert.match(x.body.message, /20000/); assert.equal(rows(), 19999, 'nothing of it is kept');
  assert.equal((await post(r, 'T-0002', [[n, 5]])).body.added, 1, 'number 20,000'); assert.equal((await post(r, 'T-0002', [[n - 1, 5]])).status, 400); assert.equal((await post(r, 'T-0001', [[n, 6]])).body.changed, 1); db.close();
});
test('MYT-T27 s6 100 different names in one file, not 101; a name with a format character is refused', () => {
  const file = (n) => focusFile(fileBody({ spans: Array.from({ length: 300 }, (_, i) => ({ group: i % 3 ? `name ${i % n}` : null, start: at('08:00') / 1000 + i, seconds: 1 })) }), 'mac', NOW), many = (n) => focusFile(fileBody({ spans: [...Array.from({ length: n }, (_, i) => ({ group: `name ${i}`, start: at('08:00') / 1000 + i, seconds: 1 })), { group: null, start: at('09:00') / 1000, seconds: 1 }] }), 'mac', NOW);
  assert.equal(file(50).fault, undefined); assert.equal(many(100).fault, undefined, '100, and the spans with no name'); assert.equal(many(101).fault, 'count');
  for (const c of [0x202e, 0x200b, 0xfeff]) { const name = `Group${String.fromCodePoint(c)}A`; assert.equal(GROUP_SENT(name), false); assert.equal(focusFile(fileBody({ spans: [sent(name, '10:00', '10:30')] }), 'mac', NOW).fault, 'value'); }
});
test('MYT-T27 s7 a new time keeper: no row, no file and no slot from before him; Delete takes only his own; the first one finds his rows again', async (t) => {
  const r = await mk(t, at('12:00', D)), moments = () => put(r, 'mac.moments', { machine: 'mac', at: r.clock.t, moments: [{ id: '00000000000000a1', at: at('11:50', D), kind: 'message', session: null, repo: 'alpha', ticket: null }, ...(r.clock.t > at('12:30', D) ? [{ id: '00000000000000a2', at: at('12:30', D), kind: 'message', session: null, repo: 'alpha', ticket: null }] : [])] });
  drop(r, [sent('Group B', '10:00', '11:30', D)]); moments(); await r.ticks(2); const first = (await r.view()).totalMs; assert.equal(first, ms(92)); const reopen = (who) => { r.svc.close(); r.config.myTime.person = who; r.open(); };
  r.session('s1', null); r.write('s1', [line({ at: at('11:58', D), cwd: '/work/alpha' })]);
  reopen('owner2'); await r.ticks(2); const two = async () => (await r.get(P, { who: 'owner2' })).body; let v = await two(); assert.equal(v.totalMs, 0, JSON.stringify(v.other.parts)); assert.deepEqual([v.names.repos, v.since], [[], at('12:00', D)]); assert.equal((await r.get(P)).status, 403);
  r.clock.t = at('12:40', D); drop(r, [sent('Group B', '10:00', '11:30', D), sent('Group B', '11:50', '12:10', D)]); moments(); assert.deepEqual((await post(r, 'T-0001', [[slotNo('11:50', D), 10], [slotNo('12:20', D), 10]])).body, { ok: true, added: 1, changed: 0, dropped: 1 }); await r.ticks(2); v = await two(); assert.equal(v.totalMs, ms(10 + 5 + 2), '12:00-12:10, the slot of 12:20, the message of 12:30');
  reopen('owner2'); await r.ticks(2); assert.equal((await two()).totalMs, ms(17), 'the same keeper again: no new floor'); assert.equal((await two()).since, at('12:00', D));
  assert.equal((await r.post(`${P}/delete`, { sure: 'delete' }, { who: 'owner2' })).body.totalMs, 0); reopen('owner1'); await r.ticks(2); assert.equal((await r.view()).totalMs, first, 'his own rows, nothing of the other one');
});
test('MYT-T27 s8 a name that a group had is not free while its focus is kept there: refused, with the group that holds it', async (t) => {
  const r = await mk(t, at('12:00', D)); drop(r, [sent('Group B', '10:00', '11:30', D)]); await r.ticks(2);
  const both = await save(r, (g) => [g[0], { ...g[1], name: 'Work B' }, { name: 'group-b', limitMin: 0, members: [] }]); assert.deepEqual([both.status, both.code], [400, 'twice']); assert.match(both.body.message, /group-b.*Work B/, 'in one save');
  assert.equal((await save(r, (g) => [g[0], { ...g[1], name: 'Work B' }])).status, 200); assert.equal(await used(r, 'Work B'), 90);
  const a = await save(r, (g) => [...g, { name: 'Group B', limitMin: 0, members: [] }]); assert.deepEqual([a.status, a.code], [400, 'twice']); assert.match(a.body.message, /Group B.*Work B/); assert.equal((await save(r, (g) => [{ ...g[0], name: 'Group B' }, g[1]])).code, 'twice'); assert.equal(await used(r, 'Work B'), 90);
  assert.equal((await save(r, (g) => [g[0], { ...g[1], name: 'Group B' }])).status, 200, 'the holder may have it back'); assert.equal((await save(r, (g) => [g[0], { ...g[1], name: 'Work B' }])).status, 200);
  assert.equal((await save(r, (g) => [g[0], { ...g[1], members: g[1].members.filter((m) => m.kind !== 'name') }])).status, 200); assert.equal((await save(r, (g) => [...g, { name: 'Group B', limitMin: 0, members: [] }])).status, 200, 'free when the part is out'); assert.equal(await used(r, 'Group B'), 90);
  const free = await save(r, (g) => [{ ...g[0], members: [...g[0].members, { kind: 'name', name: 'Group B' }] }, g[1], g[2]]); assert.equal(free.status, 200, 'a group that has its name already is not refused for a part of another one'); assert.equal(await used(r, 'Group B'), 90);
});
test('MYT-T27 s9 the docs: what the collector of the slots does, what stays on disk after Delete, the key first', () => {
  const doc = readFileSync(new URL('../docs/my-time.md', import.meta.url), 'utf8'); assert.match(doc, /`first`/); assert.match(doc, /adds? up[^.]*(ticket and slot|ticket, slot)[^.]*10 beats/i); assert.match(doc, /never[^.]*document text[^.]*shell/i); assert.match(doc, /after "?Delete"?[^.]*72 hours/i); assert.match(doc, /one after the other/);
});
