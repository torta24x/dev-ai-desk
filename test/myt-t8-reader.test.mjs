// MYT-T8 [sev:critical] Dev Desk T-0429: the reader of transcripts (src/time-read.mjs, src/time-api.mjs tick()): what is a person's moment, where reading starts, what is a relay.
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents. So how much of time I've spent talking to Claude, managing Claude, answering questions on Artifact, that all need to be counted"
// MYT-T8 s1 lineMoment: the two kinds of a person's line give a moment; agent, sidechain, meta, summary, tool result, other origin give none; the text is dropped.
// MYT-T8 s2 a line that is no JSON throws nothing and no log or error holds a piece of it (R8). s3 first sight of an old file starts at its end; a file born after since from 0.
// MYT-T8 s4 a restart reads 0 new. s5 a half line waits and is taken when whole. s6 a 6 MB line with readBytes 4 MB IS taken (R3); a 17 MB line is skipped and counted.
// MYT-T8 s7 bytes per tick stay within readBytes but for one line. s8 a file cut shorter or replaced is read again from its start, nothing twice (fix 4 after the review; R14 said: from its new end).
// MYT-T8 s9 relay: a relay line 20 s before = relay 1; before hookSince or no relay log = unclear 2; a start of relayStarts = relay 1. s10 only a person's lines are counted.
// Mutants: includes('human') dropped; a shorter file read from its end; the byte budget checked inside a line; the relay window 20 s widened to 60 s; the text kept in the moment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isRelay, lineMoment, readStep, relayLines } from '../src/time-read.mjs';
import { SECRET, line, quiet, rig, uuid } from './fixtures/my-time/rig.mjs';
import { at, ms } from './fixtures/my-time/make.mjs';

const T = at('10:00'), RS = ['<pasted_content'];
const MB = 1024 * 1024;
const person = (o = {}) => line({ at: T, ...o });

test('MYT-T8 s1 lineMoment: a person\'s two line kinds give a moment with no text; every other kind gives none', () => {
  const u = uuid(); const a = lineMoment(person({ uid: u, text: `look at T-0412 ${SECRET}`, sessionId: 's9', cwd: '/work/alpha' }), { relayStarts: RS });
  assert.deepEqual(Object.keys(a).sort(), ['at', 'cwd', 'relayStart', 'sessionId', 'ticket', 'uuid']); assert.deepEqual([a.at, a.uuid, a.sessionId, a.cwd, a.ticket, a.relayStart], [T, u, 's9', '/work/alpha', 'T-0412', false]); assert.ok(!JSON.stringify(a).includes(SECRET), 'the text is dropped');
  const b = lineMoment(person({ kind: 'attachment', text: 'plain words' }), { relayStarts: RS }); assert.equal(b.at, T); assert.equal(b.ticket, null); assert.ok(lineMoment(person({ blocks: true }), { relayStarts: RS }), 'content as blocks');
  assert.ok(lineMoment(person().replace('"origin":{"kind":"human"}', '"origin": { "kind": "human" }'), { relayStarts: RS }), 'spaces in the JSON');
  const none = { 'agent origin': person({ origin: 'agent' }), 'task note': person({ origin: 'task-notification' }), 'no origin': person({ origin: null }), sidechain: person({ more: { isSidechain: true } }), meta: person({ more: { isMeta: true } }), summary: person({ more: { isCompactSummary: true } }),
    'tool result': JSON.stringify({ type: 'user', uuid: uuid(), sessionId: 's1', cwd: '/w', timestamp: new Date(T).toISOString(), origin: { kind: 'human' }, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: 'y' }] } }),
    assistant: JSON.stringify({ type: 'assistant', uuid: uuid(), sessionId: 's1', timestamp: new Date(T).toISOString(), message: { role: 'assistant', content: [{ type: 'text', text: 'hello human' }] } }),
    'attachment other origin': person({ kind: 'attachment', origin: 'agent' }), 'attachment meta': person({ kind: 'attachment', more: { attachment: { isMeta: true } } }) };
  for (const [name, text] of Object.entries(none)) assert.equal(lineMoment(text, { relayStarts: RS }), null, name);
});
test('MYT-T8 s1b the ticket is the first T-nnnn of the text (4 digits or more); a start of relayStarts sets relayStart', () => {
  assert.equal(lineMoment(person({ text: 'fix T-0412 then T-0413' }), { relayStarts: RS }).ticket, 'T-0412'); assert.equal(lineMoment(person({ text: 'fix T-12 now' }), { relayStarts: RS }).ticket, null); assert.equal(lineMoment(person({ text: 'aT-0412' }), { relayStarts: RS }).ticket, null);
  assert.equal(lineMoment(person({ text: '<pasted_content 1>' }), { relayStarts: RS }).relayStart, true); assert.equal(lineMoment(person({ text: 'say <pasted_content' }), { relayStarts: RS }).relayStart, false, 'a start, not a part');
  assert.equal(lineMoment(person({ text: 'WAKE up' }), { relayStarts: ['WAKE '] }).relayStart, true); assert.equal(lineMoment(person({ text: '<pasted_content 1>' }), { relayStarts: ['WAKE '] }).relayStart, false, 'the setting replaces the default');
});
test('MYT-T8 s2 a line that is no JSON throws nothing, and no log or error holds a piece of it (R8)', async () => {
  const bad = [`{"human" ${SECRET} oops`, `"human" ${SECRET}`, `{"origin":{"kind":"human"},"message":${SECRET}}`, '{"human":', `${SECRET} "human" {{`];
  const { out, value } = await quiet(() => bad.map((l) => { try { return lineMoment(l, { relayStarts: RS }); } catch (e) { return { threw: String(e.message) }; } }));
  for (const v of value) assert.equal(v, null, JSON.stringify(v)); assert.ok(!out.includes(SECRET) && !out.includes('oops'), 'console holds nothing of the line');
});
test('MYT-T8 s3 a file that is older than since starts at its end; a file born after since is read from 0', async (t) => {
  const old = await rig(t, { clock: Date.parse('2030-06-15T12:00:00Z') }); await old.setup([{ name: 'Group A', limitMin: 0, members: [{ kind: 'repo', name: 'alpha' }] }]);
  old.session('s1', null); old.write('s1', [person({ at: Date.parse('2030-06-15T11:00:00Z') }), person({ at: Date.parse('2030-06-15T11:01:00Z') })]); await old.ticks(2); assert.equal(old.count(await old.view()), 0, 'old lines are not read');
  old.clock.t = Date.parse('2030-06-15T13:00:00Z'); old.append('s1', [person({ at: Date.parse('2030-06-15T12:59:00Z') })]); await old.ticks(2); assert.equal(old.count(await old.view()), 1, 'a line added after the first sight is');
  const fresh = await rig(t, { clock: at('09:00') }); await fresh.setup([{ name: 'Group A', limitMin: 0, members: [{ kind: 'repo', name: 'alpha' }] }]); fresh.session('s1', null); fresh.write('s1', [person({ at: at('10:00') }), person({ at: at('10:01') }), person({ at: at('08:00') })]); fresh.clock.t = at('12:00'); await fresh.ticks(2);
  assert.equal(fresh.count(await fresh.view()), 2, 'both lines of the new file; the line older than since is not kept (R13)');
});
test('MYT-T8 s4 a restart reads 0 new and counts 0 twice', async (t) => {
  const r = await rig(t, { clock: at('09:00') }); await r.setup([{ name: 'Group A', limitMin: 0, members: [{ kind: 'repo', name: 'alpha' }] }]); r.session('s1', null); r.write('s1', [person({ at: at('10:00') }), person({ at: at('10:05') })]); r.clock.t = at('12:00'); await r.ticks(2);
  const before = await r.view(); assert.equal(r.count(before), 2); r.reopen(); await r.ticks(3); const after = await r.view(); assert.equal(r.count(after), 2); assert.equal(after.totalMs, before.totalMs);
  r.append('s1', [person({ at: at('10:08') })]); await r.ticks(2); assert.equal(r.count(await r.view()), 3);
});
test('MYT-T8 s5 a half line at the end waits, and is taken when it is whole (readStep gives moments, never text)', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'myt8-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const f = join(dir, 's.jsonl'); const U1 = uuid(), U2 = uuid(); const one = person({ text: 'first', uid: U1 }), two = person({ text: `second ${SECRET}`, uid: U2 });
  writeFileSync(f, `${one}\n${two.slice(0, 40)}`); const ids = (r) => r.lines.map((m) => m.uuid); const step = (cursor) => readStep({ file: f, cursor, budget: 4 * MB, relayStarts: RS });
  const a = await step({ ino: statSync(f).ino, pos: 0, skip: 0 }); assert.deepEqual(ids(a), [U1]); assert.equal(a.cursor.pos, Buffer.byteLength(one) + 1, 'the place stops after the last whole line'); assert.ok(!JSON.stringify(a).includes(SECRET));
  appendFileSync(f, `${two.slice(40)}\n`); const b = await step(a.cursor); assert.deepEqual(ids(b), [U2]); assert.equal(b.cursor.pos, statSync(f).size); assert.ok(!JSON.stringify(b).includes(SECRET), 'no text in a moment');
  const c = await step(b.cursor); assert.deepEqual(ids(c), []); assert.equal(c.bytes, 0);
});
test('MYT-T8 s6 a 6 MB line is taken with readBytes 4 MB (R3); a 17 MB line is skipped and counted; the line after it is read', async (t) => {
  const r = await rig(t, { clock: at('09:00'), myTime: { readBytes: 4194304 } }); await r.setup([{ name: 'Group A', limitMin: 0, members: [{ kind: 'repo', name: 'alpha' }] }]); r.clock.t = at('12:00');
  r.session('s1', null); r.write('big6', [person({ at: at('10:00'), text: 'x'.repeat(6 * MB) })]); r.write('big17', [person({ at: at('10:10'), text: 'y'.repeat(17 * MB) }), person({ at: at('10:20'), text: 'after the big line' })]);
  for (let i = 0; i < 12; i++) { await r.tick(); if ((await r.view()).notSeen.behindBytes === 0) break; }
  const v = await r.view(); assert.equal(v.notSeen.behindBytes, 0, 'the files are read to their end'); assert.equal(v.notSeen.skipped, 1, 'the 17 MB line is counted'); assert.equal(r.count(v), 2, 'the 6 MB line and the line after the big one'); assert.ok(v.totalMs > 0);
});
test('MYT-T8 s7 one tick reads about readBytes and no more (but for one line); the rest waits and is named in behindBytes', async (t) => {
  const r = await rig(t, { clock: at('09:00') }); await r.setup([{ name: 'Group A', limitMin: 0, members: [{ kind: 'repo', name: 'alpha' }] }]); r.clock.t = at('12:00');
  r.session('s1', null); r.write('s1', Array.from({ length: 40 }, (_, i) => person({ at: at('10:00') + i * 10000, text: String.fromCharCode(97 + (i % 26)).repeat(200 * 1024) })));
  await r.tick(); const v = await r.view(); const n = r.count(v); assert.ok(n >= 1 && n <= 22, `one tick took ${n} lines of 200 KB with a budget of 4 MB`); assert.ok(v.notSeen.behindBytes > 3 * MB, 'the rest waits'); assert.ok(Number.isInteger(v.notSeen.behindBytes));
  for (let i = 0; i < 6; i++) await r.tick(); assert.equal(r.count(await r.view()), 40); assert.equal((await r.view()).notSeen.behindBytes, 0);
});
test('MYT-T8 s8 a file cut shorter or replaced is read again from its start, and 0 lines are counted twice (fix 4)', async (t) => {
  const r = await rig(t, { clock: at('09:00') }); await r.setup([{ name: 'Group A', limitMin: 0, members: [{ kind: 'repo', name: 'alpha' }] }]); r.clock.t = at('12:00');
  const l = (min, text) => person({ at: at(`10:${String(min).padStart(2, '0')}`), text }); r.session('s1', null); r.write('s1', [l(0, 'aaaaaaaaaaaaaaaaaaaa'), l(1, 'bbbbbbbbbbbbbbbbbbbb'), l(2, 'cccccccccccccccccccc')]); await r.ticks(2); assert.equal(r.count(await r.view()), 3);
  const f = join(r.dirs.alpha, 's1.jsonl'); truncateSync(f, statSync(f).size - 30); await r.ticks(2); assert.equal(r.count(await r.view()), 3, 'cut shorter: read again, nothing twice'); r.append('s1', [l(5, 'dd')]); await r.ticks(2);
  const after = r.count(await r.view()); assert.ok(after === 4 || after === 3, 'the first piece after a cut may be half a line, and is dropped'); rmSync(f); r.write('s1', [l(10, 'new 1'), l(11, 'new 2'), l(12, 'new 3'), l(13, 'new 4')]); await r.ticks(2);
  assert.equal(r.count(await r.view()), after + 4, 'a replaced file: its four lines are new'); r.append('s1', [l(20, 'the next line')]); await r.ticks(2); assert.equal(r.count(await r.view()), after + 5);
});
// s9: one made-up session per case. tmux = the session's tmux address; installed = the seconds of the #installed line; relayAt = seconds of relay lines; text = the message.
async function relayCase(t, { tmux = null, known = true, relay = true, installed = '09:30', relayAt = [], text = 'hello', moment = '10:00:10', kind = 'user' } = {}) {
  const r = await rig(t, { clock: at('09:00'), relay }); await r.setup([{ name: 'Group A', limitMin: 0, members: [{ kind: 'repo', name: 'alpha' }] }]);
  if (known) r.session('s1', tmux); const sec = (hms) => Math.floor(at(hms) / 1000);
  if (relay) writeFileSync(r.files.relayLog, [installed ? `${sec(installed)} #installed` : null, ...relayAt.map((x) => `${typeof x === 'number' ? x : sec(x)} two words`)].filter(Boolean).join('\n') + '\n');
  r.write('s1', [person({ at: at(moment), text, sessionId: 's1', kind })]); r.clock.t = at('12:00'); await r.ticks(2); return r.view();
}
test('MYT-T8 s9 relay: a relay line within 20 s before is a relay; before the hook or with no relay log is unclear; a pasted start is a relay', async (t) => {
  const tm = 'two words:@1.%3'; const n = (v) => [v.notSeen.relay, v.notSeen.unclear, r0(v)]; const r0 = (v) => Math.round(v.totalMs / 1000);
  assert.deepEqual(n(await relayCase(t, { tmux: null })), [0, 0, 120], 'a session with no tmux name is the person');
  assert.deepEqual(n(await relayCase(t, { tmux: tm, relay: false })), [0, 1, 0], 'a tmux session and no relay log: unclear');
  assert.deepEqual(n(await relayCase(t, { tmux: tm, relayAt: ['10:00:00'] })), [1, 0, 0], 'a relay line 10 s before: relay');
  assert.deepEqual(n(await relayCase(t, { tmux: tm, relayAt: ['10:00:11'] })), [1, 0, 0], 'a relay line 1 s after: relay');
  assert.deepEqual(n(await relayCase(t, { tmux: tm, relayAt: ['09:59:30'] })), [0, 0, 120], 'a relay line 40 s before: the person');
  assert.deepEqual(n(await relayCase(t, { tmux: tm, relayAt: [] })), [0, 0, 120], 'the hook is there and saw nothing: the person');
  assert.deepEqual(n(await relayCase(t, { tmux: tm, moment: '09:10:00', installed: '09:30' })), [0, 1, 0], 'before the hook: unclear');
  assert.deepEqual(n(await relayCase(t, { tmux: null, text: '<pasted_content 1> more' })), [1, 0, 0], 'a pasted start is a relay whatever the session');
  assert.deepEqual(n(await relayCase(t, { tmux: tm, known: false })), [0, 1, 0], 'a session never seen: unclear');
  const other = await relayCase(t, { tmux: tm, relayAt: ['10:00:05'] }); assert.equal(other.notSeen.relayLog, true); assert.equal((await relayCase(t, { tmux: tm, relay: false })).notSeen.relayLog, false);
  assert.deepEqual(n(await relayCase(t, { tmux: tm, kind: 'attachment', installed: '09:00', relayAt: ['09:50:00'] })), [0, 1, 0], 'a queued message 10 minutes after a relay into its session: unclear (ruling)');
  assert.deepEqual(n(await relayCase(t, { tmux: tm, kind: 'attachment', installed: '09:00', relayAt: ['09:20:00'] })), [0, 0, 120], 'a queued message 40 minutes after a relay: the person');
  assert.deepEqual(n(await relayCase(t, { tmux: tm, kind: 'user', installed: '09:00', relayAt: ['09:50:00'] })), [0, 0, 120], 'a typed message keeps the 20 s window');
  assert.ok(isRelay && relayLines, 'the two helpers are exported');
});
test('MYT-T8 s9b isRelay: the same tmux name and a line time in [at - 20 s, at + 2 s]', () => {
  const sec = (ms) => Math.floor(ms / 1000); const relays = (x) => relayLines(`${sec(x)} two words\n`); const m = { at: T, session: 'two words' };
  assert.equal(Boolean(isRelay(m, relays(T - 19000))), true); assert.equal(Boolean(isRelay(m, relays(T - 25000))), false); assert.equal(Boolean(isRelay(m, relays(T + 1000))), true); assert.equal(Boolean(isRelay(m, relays(T + 5000))), false);
  assert.equal(Boolean(isRelay({ ...m, session: 'other words' }, relays(T - 5000))), false, 'another session'); assert.equal(relayLines(`${sec(T)} two words\n`)[0].session, 'two words', 'the name to the end of the line');
});
test('MYT-T8 s10 only a person\'s lines count: a mixed file of agent, sidechain, meta, summary, tool result and other origins gives 2 moments', async (t) => {
  const r = await rig(t, { clock: at('09:00') }); await r.setup([{ name: 'Group A', limitMin: 0, members: [{ kind: 'repo', name: 'alpha' }] }]);
  const asst = JSON.stringify({ type: 'assistant', uuid: uuid(), sessionId: 's1', timestamp: new Date(at('10:01')).toISOString(), message: { role: 'assistant', content: [{ type: 'text', text: 'human' }] } });
  r.session('s1', null); r.write('s1', [person({ at: at('10:00') }), asst, person({ at: at('10:02'), origin: 'agent' }), person({ at: at('10:03'), more: { isSidechain: true } }), person({ at: at('10:04'), more: { isMeta: true } }), person({ at: at('10:05'), origin: 'task-notification' }), `not json at all ${SECRET}`, person({ at: at('10:10'), kind: 'attachment' })]);
  const { out } = await quiet(async () => { r.clock.t = at('12:00'); await r.ticks(3); }); assert.equal(r.count(await r.view()), 2); assert.ok(!out.includes(SECRET) && !out.includes('not json'), 'no piece of a line in a log');
});
