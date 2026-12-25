// HND-T81 [sev:critical] Dev Desk T-0247: the WHOLE machine stops in the middle of a run: the engine, the tmux server and every (stand-in) Claude are gone, the files stay.
// Owner words (verbatim): "a better process where we can initiate it either via dev desk or otherwise. Think about it very carefully" ; the box did stop three times on 2026-12-25.
// Ruling (rework4): then the test's person does only what the page or the papers say. Bad = a session lost, opened twice, a sign-in lost, the HOLD left at an end, or a person with no next step.
// HND-T81 s1 forth: a stop at each state, then Continue
// HND-T81 s2 abort: a stop before the first exit and then Abort, and a stop while it aborts
// HND-T81 s3 back out: a stop and then Back out, and a stop while it goes back
// HND-T81 s4 the stop hurts the sign-in files, or a sign-in dies meanwhile: a sign-in by hand is heard wherever it is asked for
// HND-T81 s5 no machine stop, but one session that cannot answer: it never keeps the others down
// HND-T81 s7 one that does not start any more after the stop: the end names it, and the lines that are shown start it
// HND-T81 s6 the papers of an open run say what stays off until its end
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeWorld, TWO } from './fixtures/handover/world-box.mjs';
import { person, trueEnd } from './fixtures/handover/world-person.mjs';

const FAST = { sessions: TWO, config: { pollSec: 20, idleQuietSec: 40, markerMin: 2, strayWaitMin: 1, packetMin: 2, pauseDeliverMin: 2, idleWaitMin: 3,
  tmuxStart: '/home/made-up/desk-boot/start.sh', keeperStart: '/home/made-up/tmux-keeper/keep.sh' } }, NUL = Buffer.alloc(400);
const cut = async (w, at, go) => { w.power = true; w.dieAt = at; const v = await go(); assert.equal(w.stops, 1, `the machine stopped at "${at}"; seen: ${w.ticks?.slice(-3)}`); return v; };
async function end(t, w, v, o, account) {
  const p = await person(w, v, o); t.diagnostic(p.story.join(' ')); assert.deepEqual(p.bad, []);
  if (account) assert.equal(w.liveAccount(), account, 'the account at the end'); for (const n of w.sessions.keys()) assert.match(w.transcript(n), /counted/, `${n}: its conversation is whole`); return p.v;
}
const opts = { timeout: 180_000 };
// ---- s1
const FIRST = ['state SNAPSHOT', 'state HELD', 'state PAUSING', 'line oak pause intent', 'line oak pause done', 'state PACKETS_OK', 'state PARKING', 'line oak exit done', 'state PARKED', 'state FROM_SAVED'];
const SECOND = ['state SWITCHING', 'line swap done', 'state SWITCHED', 'state RESUMING', 'line oak start intent', 'line oak start done', 'line oak prompt done', 'line elm start done', 'state VERIFYING'];
// Ruling of 2026-12-25: before the look nothing was touched and no session is known to the run, so it closes by itself and says that.
test('HND-T81 s1 forth: state PREFLIGHT', opts, async (t) => { const w = await makeWorld(t, FAST); const v = await end(t, w, await cut(w, 'state PREFLIGHT #1', () => w.start()), {}, 'amber'); assert.equal(v.run.state, 'ABORTED'); assert.ok(v.checks.some((c) => c.code === 'stopped_before_look')); assert.equal(w.hold(), false); });
for (const at of FIRST) test(`HND-T81 s1 forth: ${at}`, opts, async (t) => { const w = await makeWorld(t, FAST); const v = await end(t, w, await cut(w, `${at} #1`, () => w.start()), {}, 'beryl'); assert.equal(v.run.state, 'CLOSED'); });
test('HND-T81 s1 forth: at rest, at the owner step (case A)', opts, async (t) => { const w = await makeWorld(t, FAST); await w.start(); w.machineStop(); const v = await end(t, w, await w.view(), {}, 'beryl'); assert.equal(v.run.state, 'CLOSED'); });
for (const at of SECOND) test(`HND-T81 s1 forth: ${at}`, opts, async (t) => { const w = await makeWorld(t, FAST); await w.start(); const v = await end(t, w, await cut(w, `${at} #1`, () => w.continue()), {}, 'beryl'); assert.equal(v.run.state, 'CLOSED'); });
// ---- s2
for (const at of ['state HELD', 'state PAUSING', 'line oak pause done', 'state PACKETS_OK', 'state PARKING']) test(`HND-T81 s2 ${at}, then Abort${at.includes('pause') ? ' (case B)' : ''}`, opts, async (t) => {
  const w = await makeWorld(t, FAST); await end(t, w, await cut(w, `${at} #1`, () => w.start()), { then: 'abort' }, 'amber'); });
for (const at of ['line oak cancel intent', 'line oak cancel done', 'line elm cancel done']) test(`HND-T81 s2 while it aborts: ${at}`, opts, async (t) => {
  const w = await makeWorld(t, FAST); w.mute.add('elm pause'); await w.start(); const v = await end(t, w, await cut(w, `${at} #1`, () => w.abort()), {}, 'amber'); assert.equal(v.run.state, 'ABORTED'); });
// ---- s3
for (const at of ['line oak exit done', 'state PARKED', 'state FROM_SAVED']) test(`HND-T81 s3 ${at}, then Back out`, opts, async (t) => {
  const w = await makeWorld(t, FAST); const v = await end(t, w, await cut(w, `${at} #1`, () => w.start()), { then: 'backOut' }, 'amber'); assert.equal(v.run.state, 'BACKED_OUT'); });
test('HND-T81 s3 at the owner step, then Back out', opts, async (t) => { const w = await makeWorld(t, FAST); await w.start(); w.machineStop(); const v = await end(t, w, await w.view(), { then: 'backOut' }, 'amber'); assert.equal(v.run.state, 'BACKED_OUT'); });
for (const at of ['state SWITCHING', 'state SWITCHED', 'state RESUMING']) test(`HND-T81 s3 ${at}, then Back out`, opts, async (t) => {
  const w = await makeWorld(t, FAST); await w.start(); const v = await end(t, w, await cut(w, `${at} #1`, () => w.continue()), { then: 'backOut' }, 'amber'); assert.equal(v.run.state, 'BACKED_OUT'); });
for (const at of ['state RESUMING', 'line oak start done', 'line oak prompt done', 'line elm start done', 'state VERIFYING']) test(`HND-T81 s3 while it goes back: ${at}`, opts, async (t) => {
  const w = await makeWorld(t, FAST); await w.start(); const v = await end(t, w, await cut(w, `${at} #1`, () => w.backOut()), {}, 'amber'); assert.equal(v.run.state, 'BACKED_OUT'); });
test('HND-T81 s3 one was never ended: it goes back beside it', opts, async (t) => {
  const w = await makeWorld(t, FAST); w.refuseExit.add('elm'); await w.start(); w.hand('elm', 'Esc'); const v = await end(t, w, await cut(w, 'line oak start done #1', () => w.backOut()), {}, 'amber'); assert.equal(v.run.state, 'BACKED_OUT'); });
// ---- s4. A power cut can leave a file that was just written with zero bytes only.
const swapCut = async (t, hurt) => { const w = await makeWorld(t, FAST); await w.start(); const v = await cut(w, 'line swap done #1', () => w.continue()); hurt(w); return [w, v]; };
test('HND-T81 s4 the live sign-in is zero bytes, TO is good (case D)', opts, async (t) => { const [w, v] = await swapCut(t, (x) => writeFileSync(x.live, NUL)); await end(t, w, v, {}); });
test('HND-T81 s4 the live sign-in is zero bytes, both accounts are dead (case E)', opts, async (t) => { const [w, v] = await swapCut(t, (x) => { writeFileSync(x.live, NUL); for (const a of ['amber', 'beryl']) { x.dead.add(a); delete x.newest[a]; } }); await end(t, w, v, {}, 'coral'); });
test('HND-T81 s4 the slot of FROM is zero bytes, then Back out (case F)', opts, async (t) => {
  const w = await makeWorld(t, FAST); await w.start(); const v = await cut(w, 'state SWITCHED #1', () => w.continue()); writeFileSync(join(w.slots, 'amber.json'), NUL); delete w.newest.amber; await end(t, w, v, { then: 'backOut' }); });
test('HND-T81 s4 FROM is dead, then Back out (case G)', opts, async (t) => { const w = await makeWorld(t, FAST); await w.start(); const v = await cut(w, 'state SWITCHED #1', () => w.continue()); w.dead.add('amber'); delete w.newest.amber; await end(t, w, v, { then: 'backOut' }); });
// ---- s5
test('HND-T81 s5 from an account at its limit, Back out: nobody can answer, all are up (case H)', opts, async (t) => {
  const w = await makeWorld(t, { ...FAST, limit: true }); await w.start({ fromAtLimit: true }); const v = await end(t, w, await w.backOut(), {}, 'amber'); assert.equal(v.run.state, 'BACKED_OUT'); });
test('HND-T81 s5 the answer was on its way when the machine stopped (case C)', opts, async (t) => {
  const w = await makeWorld(t, FAST); await w.start(); w.onTold = (m) => { if (m.kind === 'resume' && !w.stops && !w.power) { w.power = true; w.child.kill('SIGKILL'); } }; const v = await w.continue(); assert.equal(w.stops, 1); w.onTold = null; const last = await end(t, w, v, {}, 'beryl'); assert.equal(last.run.state, 'CLOSED'); });
// ---- s6
test('HND-T81 s6 the card says what stays off', opts, async (t) => {
  const w = await makeWorld(t, FAST); const v = await w.start(), card = readFileSync(join(v.run.dir, 'CARD.txt'), 'utf8'); assert.match(card, /watchdog/i); assert.match(card, /boot|start of the machine|machine starts/i); assert.match(card, /until (?:this|the) run (?:ends|has ended)/i); });
// ---- s7. At every end each shown line is read by a real bash (person() does it for all cases above too).
for (const [at, go] of [['state HELD', 'abort'], ['line oak pause done', 'abort']]) test(`HND-T81 s7 ${at}, then Abort, and elm does not start`, opts, async (t) => {
  const w = await makeWorld(t, FAST); await cut(w, `${at} #1`, () => w.start()); w.typeInShell(w.config.tmuxStart); w.typeInShell(w.config.keeperStart); w.noStart.add('elm'); const v = await w[go](); assert.equal(v.run.state, 'ABORTED'); assert.ok(w.up('oak')); assert.ok(!w.up('elm'));
  assert.deepEqual(trueEnd(w, v, { mend: () => w.noStart.clear() }), []); assert.deepEqual(w.faults(), []); });
