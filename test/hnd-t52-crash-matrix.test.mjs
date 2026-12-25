// HND-T52 [sev:critical] Dev Desk T-0247: the crash matrix. The engine process gets SIGKILL after every journal line and every change of state, and
// before and after every effect outside (a key, a paste, a file put in place), each in a world of its own; the service starts it again and the run goes on.
// Plan 1: "CRASH MATRIX: kill after every step of a full run, continue, end state equal, zero double starts, zero repeated messages"
// HND-T52 s1 the way to the owner step · s2 the way from the owner's word to the closed run · s3 a kill at each of many points of one run, one after the other
// HND-T52 s4 the text of the pause, the resume and the cancel is never sent a second time after a restart, also when the kill fell between the sending and its record
// HND-T52 s5 a file the engine writes carries the time of the made-up world, however fast the machine is: notes put in place just before a kill are not old after it
// For each point: the same end, no text typed twice, no conversation opened twice, no sign-in lost. Where only a person can tell
// (a key was on its way), the engine stops with its code, the person does what the fix says, and the end is the same. HND_ONE=<text> runs only the points that hold it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld, TWO } from './fixtures/handover/world-box.mjs';
import { cameBack, closed, told } from './fixtures/handover/world-checks.mjs';

const AT_ONCE = Number(process.env.HND_AT_ONCE ?? 3), ONE = process.env.HND_ONE;
// Only between the first byte and the proof that it was sent may the engine need a person.
const PERSON = /(?:load-buffer|paste-buffer|send-keys)|line (?:pause|prompt|start|exit) \w+ intent|line \d+ \w+ (?:pause|prompt|start|exit) intent|line \d+ (?:pause|prompt|start|exit) \w+ intent/;
const holder = () => { const after = []; return { after: (fn) => after.push(fn), end: async () => { for (const f of after.reverse()) await f(); } }; };

// The person: goes by the code and by what he sees in the window, and gives the order the fix names.
async function person(w, v) {
  const asked = []; let continued = v.actions.includes('continue') && v.waiting?.code === 'owner_continue';
  for (let i = 0; i < 8 && !v.run.closedAt; i++) {
    if (!v.waiting) { asked.push('no word'); v = await w.continue(); continue; }
    if (v.waiting.code === 'owner_continue') { continued = true; v = await w.continue(); continue; }
    asked.push(v.waiting.code); let done = false;
    for (const n of v.waiting.names ?? []) { const s = w.sessions.get(n); if (!s) continue;
      const row = v.progress.find((p) => p.name === n), text = s.box; if (text && text !== '/exit') { w.hand(n, 'Enter'); if (row.actions.includes('accept')) { v = await w.session({ name: n, action: 'accept' }); done = true; } }
      else if (s.line) w.hand(n, 'clear');
      else if (row?.actions.includes('send_again')) { const kind = v.run.state === 'PAUSING' ? 'pause' : 'resume'; const got = w.told.some((m) => m.name === n && m.kind === kind); v = await w.session({ name: n, action: got ? 'accept' : 'send_again' }); done = true; }
      if (done) break; }
    if (!done) v = await w.continue();
  }
  return { v, asked, continued };
}
async function world(fn, more = {}) { const t = holder(); try { return await fn(await makeWorld(t, { sessions: TWO, config: { pollSec: 20, idleQuietSec: 40 }, ...more })); } finally { await t.end(); } }
// The points of a run where nothing goes wrong.
const points = (half) => world(async (w) => { await w.start(); const a = w.ticks; if (half === 1) return a; await w.continue(); return w.ticks; });

async function cut(half, at, more) {
  return world(async (w) => {
    let v; if (half === 1) { w.dieAt = at; v = await w.start(); } else { await w.start(); w.dieAt = at; v = await w.continue(); }
    assert.equal(w.crashes, 1, `the engine was killed once, not ${w.crashes ?? 0} times`); const p = await person(w, v); v = p.v; assert.equal(v.run.state, 'CLOSED', `${p.asked} ${told(v)}`);
    cameBack(w, v, { account: 'beryl' }); closed(w, v, { flow: 'advanced3', account: 'beryl' }); assert.equal(w.count('pause'), 2, 'each session paused once');
    for (const s of w.sessions.values()) { const lines = w.ran.filter((r) => r.name === s.name); assert.equal(lines.filter((r) => !r.line.startsWith('#')).length, 1, `${s.name}: one start line`); assert.ok(lines.filter((r) => r.line.startsWith('#')).length <= 1, `${s.name}: one note at most`); }
    assert.equal(w.exits.length, 2, 'each session left once'); if (p.asked.length) assert.match(at, PERSON, `a person was needed (${p.asked}) where the engine can tell by itself`);
    return p.asked;
  }, more);
}
async function matrix(t, half) {
  let all = await points(half); assert.ok(all.length > 40, `only ${all.length} points were seen`); assert.equal(new Set(all).size, all.length);
  for (const k of half === 1 ? ['pause', 'exit', 'save_from'] : ['swap', 'flow', 'start', 'prompt']) assert.ok(all.some((x) => x.startsWith('line') && x.includes(k)), `the journal has ${k}`);
  if (ONE) all = all.filter((x) => x.includes(ONE)); assert.ok(all.length, `no point holds ${ONE}`); const bad = [], needed = []; let next = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (next < all.length) { const at = all[next++]; try { const asked = await cut(half, at); if (asked.length) needed.push(`${at}: ${asked}`); } catch (e) { bad.push(`${at}\n     ${String(e.message).split('\n').slice(0, 12).join(' ').slice(0, 900)}`); } } }));
  t.diagnostic(`${all.length} points, ${bad.length} bad, a person was needed at ${needed.length}`); for (const x of needed) t.diagnostic(x); assert.deepEqual(bad, [], `${bad.length} of ${all.length} points`);
}
test('HND-T52 s1 killed on the way to the owner step', { timeout: 3_600_000 }, (t) => matrix(t, 1));
test('HND-T52 s2 killed on the way back to work', { timeout: 3_600_000 }, (t) => matrix(t, 2));
test('HND-T52 s3 killed again and again', { timeout: 600_000 }, async (t) => {
  // Each new engine is killed after its first journal line that says done, up to the end.
  const w = await makeWorld(t); const cutNext = () => { w.dieAt = 'any done'; }; cutNext(); w.onRestart = () => { w.unit.tries = 0; cutNext(); };
  let v = await w.start(); cutNext(); const p = await person(w, v); v = p.v; assert.ok(w.crashes >= 12, `${w.crashes} kills`); assert.deepEqual(p.asked, [], 'no person is needed'); cameBack(w, v, { account: 'beryl' }); closed(w, v, { flow: 'advanced3', account: 'beryl' }); assert.equal(w.count('pause'), 3); t.diagnostic(`${w.crashes} kills in one run`);
});
const waysTo = { // brings the run to the moment where this text is sent; gives the state after it
  pause: (w) => w.start(), resume: async (w) => { await w.start(); return w.continue(); }, cancel: async (w) => { w.mute.add('elm pause'); await w.start(); return w.abort(); } };
for (const kind of ['pause', 'resume', 'cancel']) test(`HND-T52 s4 ${kind}: sent, killed before it is written down`, { timeout: 600_000 }, (t) => world(async (w) => {
  let killed = null; w.onTold = (m) => { if (m.kind === kind && !killed) { killed = m; w.child.kill('SIGKILL'); } };
  let v = await waysTo[kind](w); assert.ok(killed); assert.equal(w.crashes, 1); const steps = v.steps.filter((l) => l.session === killed.name && l.step === { pause: 'pause', resume: 'prompt', cancel: 'cancel' }[kind]);
  assert.equal(steps[0]?.what, 'intent', 'the journal had the intent before the first byte'); assert.equal(steps.filter((l) => l.what === 'intent').length, 1, 'and it is never sent again by itself');
  const p = await person(w, v); v = p.v; assert.ok(v.run.closedAt, `${p.asked} ${told(v)}`); t.diagnostic(`a person was asked: ${p.asked.join(', ') || 'no'}`);
  for (const s of w.sessions.values()) { assert.equal(w.told.filter((m) => m.kind === kind && m.name === s.name).length, 1, `${s.name}: ${kind} once`); assert.equal(w.pressed.filter((x) => x.paste && x.name === s.name && x.keys === w.told.find((m) => m.kind === kind && m.name === s.name).text).length, 1, `${s.name}: pasted once`); }
  assert.deepEqual(w.bad, []);
}));
for (const kind of ['pause', 'resume', 'cancel']) test(`HND-T52 s4 ${kind}: killed after the intent, before the first byte`, { timeout: 600_000 }, (t) => world(async (w) => {
  // Ruling of 2026-12-25: the box is empty at rest and the conversation holds no such text, so it surely never went in: it is sent, once.
  const step = { pause: 'pause', resume: 'prompt', cancel: 'cancel' }[kind]; const arm = () => { w.dieAt = `intent ${step}`; };
  let v; if (kind === 'pause') { arm(); v = await w.start(); } else { if (kind === 'cancel') w.mute.add('elm pause'); await w.start(); arm(); v = await (kind === 'resume' ? w.continue() : w.abort()); }
  assert.equal(w.crashes, 1); const one = v.steps.find((l) => l.step === step && l.what === 'intent').session; assert.equal(w.told.filter((m) => m.kind === kind && m.name === one).length, 1, `sent once: ${told(v)}`); assert.equal(v.run.state, { pause: 'READY', resume: 'CLOSED', cancel: 'ABORTED' }[kind], told(v)); assert.ok(!v.checks.concat(v.waiting ?? []).some((c) => ['not_confirmed', 'cancel_not_delivered', 'pilot_failed'].includes(c.code)), told(v)); assert.deepEqual(w.bad, []); t.diagnostic(`${one}: ${v.waiting?.code ?? v.run.state}`);
}));
// Δ 2026-12-26 (T-0247): in the test box s1 was red at these two points. The clock of the world runs ahead of the clock of the machine, and the notes had the time of
// the machine: on a fast disk that is before the pause. Here the world is an hour ahead, so it does not hang on the speed of the machine.
for (const name of ['elm', 'oak']) test(`HND-T52 s5 ${name}: notes in place, killed, and the clock of the world is ahead`, { timeout: 600_000 }, async () => {
  assert.deepEqual(await cut(1, `after rename runs/RUN/packets/${name}.md #1`, { aheadMs: 3_600_000 }), [], 'no person is needed');
});
