// HND-T85 [sev:critical] Dev Desk T-0247: what a run says at its end is true. The six cases of the second final (rework5).
// Law: "at EVERY end (CLOSED, ABORTED, BACKED_OUT) the page, the shell and the card name each session that is not living, with lines that can be typed as they stand. Done only when all are living."
// HND-T85 s1 one ended by itself beside a neighbour of the same folder that runs with --continue: it is not taken for open
// HND-T85 s2 the lines of one that is not back: one command each, typed as they stand they start it
// HND-T85 s3 forth: one that is not open cannot be accepted; one that ends after it was accepted is named, and the end does not say Done
// HND-T85 s4 a HOLD that cannot be read belongs to the open run: written again, gone at the end; one that cannot be repaired is named with its right place
// HND-T85 s5 one that ends soon after each start: two starts, then the owner; the others go on
// HND-T85 s6 the live sign-in is unusable at an abort or a back out: the saved one is put back, or the end does not say that the account is still there
// HND-T85 s7 after "as live" the mark .current is the live account
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { nowOf } from '../public/handover-now.js';
import { makeWorld, THREE, TWO } from './fixtures/handover/world-box.mjs';
import { said, trueEnd, typable } from './fixtures/handover/world-person.mjs';
import { told, waits } from './fixtures/handover/world-checks.mjs';

const FAST = { sessions: TWO, config: { pollSec: 20, idleQuietSec: 40, markerMin: 2, strayWaitMin: 1, packetMin: 2, pauseDeliverMin: 2, idleWaitMin: 3,
  tmuxStart: '/home/made-up/desk-boot/start.sh', keeperStart: '/home/made-up/tmux-keeper/keep.sh' } }, opts = { timeout: 200_000 }, NUL = Buffer.alloc(300);
const fine = (w, v, o) => { assert.deepEqual(trueEnd(w, v, o), [], told(v)); assert.deepEqual(w.faults(), []); };
const row = (v, name) => v.progress.find((p) => p.name === name);

for (const flag of ['--continue', '-c']) test(`HND-T85 s1 a neighbour with ${flag}`, opts, async (t) => {
  const w = await makeWorld(t, { ...FAST, sessions: THREE }); w.mute.add('elm pause'); const ash = w.sessions.get('ash'), p = w.b.procs.get(ash.main.pid); p.argv = ['/opt/node/bin/claude', flag]; writeFileSync(join(w.b.procDir, String(p.pid), 'cmdline'), `${p.argv.join('\0')}\0`); ash.args = [];
  await w.start(); w.die('elm'); const v = await w.abort(); assert.equal(v.run.state, 'ABORTED', told(v)); assert.equal(w.opens.filter((o) => o.name === 'ash').length, 0, 'the neighbour is left alone'); fine(w, v); assert.ok(w.up('elm'));
});
test('HND-T85 s2 the lines', opts, async (t) => {
  const w = await makeWorld(t, FAST); w.mute.add('elm pause'); await w.start(); w.machineStop(); w.keeperUp(); w.noStart.add('elm'); const v = await w.abort(); assert.equal(v.run.state, 'ABORTED', told(v)); assert.deepEqual(v.options.notBack.map((x) => x.name), ['elm']);
  fine(w, v, { mend: () => w.noStart.clear() });
});
test('HND-T85 s2 the reader of lines sees what is glued', () => {
  for (const l of ["tmux new-session -d -s elm 'exec bash -l' ; then in that window: cd /a && claude --resume x", 'cd /a && claude --resume x - then continue', "cd '/a && claude"]) assert.ok(typable(l), l);
  for (const l of ["tmux new-session -d -s elm -c '/a; then b' 'exec bash -l'", "cd '/a - then b' && claude --resume x --model 'opus[1m]'"]) assert.equal(typable(l), null, l);
});
test('HND-T85 s3 one that never started is not fine', opts, async (t) => {
  const w = await makeWorld(t, { ...FAST, sessions: THREE }); await w.start(); w.noStart.add('oak'); w.noStart.add('elm'); let v = await w.continue(); waits(v); const down = ['ash', 'elm', 'oak'].filter((n) => !w.up(n)); assert.ok(down.length);
  for (const n of down) { assert.ok(!row(v, n).actions.includes('accept'), `${n} is not open: ${told(v)}`); await assert.rejects(w.session({ name: n, action: 'accept' }), (e) => e.code === 'not_now'); }
  if (v.actions.includes('accept_all')) { v = await w.order((e, who) => e.acceptAll(null, who)); assert.ok(!v.run.closedAt || down.every((n) => w.up(n)), `it does not end over their heads: ${nowOf(v).what}`); }
  w.noStart.clear(); for (let i = 0; i < 4 && !v.run.closedAt; i++) v = await w.continue(); assert.equal(v.run.state, 'CLOSED', told(v)); fine(w, v); assert.match(nowOf(v).what, /^Done/);
});
for (const go of ['continue', 'backOut']) test(`HND-T85 s3 accepted, then it ended: ${go}`, opts, async (t) => {
  const w = await makeWorld(t, FAST); w.mute.add('elm resume'); await w.start(); let v = await w[go](); waits(v); assert.ok(w.up('elm')); assert.ok(row(v, 'elm').actions.includes('accept'), told(v));
  w.onExec = () => { w.onExec = null; w.die('elm'); }; v = await w.session({ name: 'elm', action: 'accept' }); for (let i = 0; i < 2 && !v.run.closedAt; i++) v = await w.continue();
  assert.equal(v.run.state, go === 'continue' ? 'CLOSED' : 'BACKED_OUT', told(v)); assert.match(nowOf(v).what + said(v).join(' '), w.up('elm') ? /./ : /\belm\b/); fine(w, v);
});
const HOLD = (w) => join(w.runsDir, 'HOLD');
for (const [what, text] of [['empty', ''], ['cut off', 'H-2026'], ['zero bytes', NUL]]) test(`HND-T85 s4 the HOLD is ${what}`, opts, async (t) => {
  const w = await makeWorld(t, FAST); await w.start(); writeFileSync(HOLD(w), text); let seen = null; w.onStart = () => { seen ??= readFileSync(HOLD(w), 'utf8').trim(); }; const v = await w.continue(); assert.equal(v.run.state, 'CLOSED', told(v)); assert.equal(seen, v.run.id, 'it is written again before the first start'); fine(w, v);
});
test('HND-T85 s4 close, with a HOLD that cannot be read', opts, async (t) => {
  const w = await makeWorld(t, FAST); await w.start(); writeFileSync(HOLD(w), ''); const db = new DatabaseSync(w.file); db.prepare('UPDATE handover_runs SET contract = 0 WHERE id = ?').run(w.runId); db.close();
  const v = await w.order((e, who) => e.close(null, who)); assert.equal(v.run.state, 'ABORTED', told(v)); w.keeperUp(); if (existsSync(HOLD(w))) assert.ok(said(v).some((x) => x.includes(HOLD(w))), 'it stays and nobody says so'); fine(w, v);
});
test('HND-T85 s4 a HOLD that cannot be repaired is named with its place', opts, async (t) => {
  const w = await makeWorld(t, FAST); await w.start(); rmSync(HOLD(w)); mkdirSync(HOLD(w)); let v = await w.continue(); waits(v); assert.ok(said(v).some((x) => x.includes(HOLD(w))), `${HOLD(w)} is not in: ${v.waiting.words} ${v.waiting.fix}`); assert.equal(w.opens.length, 0);
  rmSync(HOLD(w), { recursive: true }); v = await w.continue(); if (!v.run.closedAt) v = await w.continue(); assert.equal(v.run.state, 'CLOSED', told(v)); fine(w, v);
});
test('HND-T85 s5 it ends soon after each start', opts, async (t) => {
  const w = await makeWorld(t, { ...FAST, sessions: THREE }); await w.start(); let sick = true, ends = 0; w.onTold = (m) => { if (sick && m.kind === 'resume' && m.name === 'elm') w.later(1500, () => { if (w.up('elm')) { sick = ++ends < 6; w.die('elm'); } }); };
  let v = await w.continue(); const n = w.opens.filter((o) => o.name === 'elm').length; assert.equal(n, 2, `two starts, not ${n}`); waits(v, 'not_started'); assert.ok(v.waiting.names.includes('elm')); for (const x of ['oak', 'ash']) assert.equal(row(v, x).state, 'back', `${x} goes on: ${told(v)}`);
  sick = false; v = await w.continue(); assert.equal(v.run.state, 'CLOSED', told(v)); fine(w, v);
});
for (const go of ['abort', 'backOut']) test(`HND-T85 s6 ${go}, the live sign-in is unusable, the saved one is good`, opts, async (t) => {
  const w = await makeWorld(t, FAST); if (go === 'abort') w.mute.add('elm pause'); await w.start(); w.machineStop(); w.keeperUp(); writeFileSync(w.live, NUL); const v = await w[go]();
  assert.ok(v.run.closedAt, told(v)); assert.equal(w.liveAccount(), 'amber'); assert.ok(w.opens.length && w.opens.every((o) => o.token === w.newest.amber), 'each one starts with a sign-in that works'); fine(w, v); assert.ok(said(v).some((x) => /sign-in/i.test(x) && /amber/.test(x)), `it is said: ${said(v).join(' | ')}`);
});
test('HND-T85 s6 abort, neither the live nor the saved one works', opts, async (t) => {
  const w = await makeWorld(t, FAST); w.mute.add('elm pause'); await w.start(); w.machineStop(); w.keeperUp(); writeFileSync(w.live, NUL); writeFileSync(join(w.slots, 'amber.json'), NUL); delete w.newest.amber; const v = await w.abort();
  assert.doesNotMatch(nowOf(v).what, /still amber/); assert.ok(said(v).some((x) => /claude \/login|[Ss]ign in/.test(x)), `he is told to sign in: ${said(v).join(' | ')}`); if (v.run.closedAt) assert.equal(w.hold(), false);
});
test('HND-T85 s7 the mark of the live account', opts, async (t) => {
  const w = await makeWorld(t, FAST); await w.start(); let n = 0; w.onStart = () => { if (++n === 2) w.dead.add(w.liveToken()); }; await w.continue(); w.login('amber'); let v = await w.continue({ asLive: true }); if (!v.run.closedAt) v = await w.continue();
  assert.ok(v.run.closedAt, told(v)); const mark = readFileSync(join(w.slots, '.current'), 'utf8').trim(); assert.equal(w.liveAccount(), 'amber'); assert.ok(mark === '' || w.slotToken(mark) === w.liveToken(), `.current says ${mark}`);
});
