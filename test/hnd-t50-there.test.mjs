// HND-T50 [sev:critical] Dev Desk T-0247: a whole handover, from the start to the closed run, over a made-up world that lives through it.
// Owner words (verbatim): "saves all the information, let's say stops all the agents, pause all the agents rather ... goes on to starting everything back with a proper prompt and information"
// HND-T50 s1 every session is told once, writes its notes, is parked; the sign-in is saved; then the engine stops and asks the owner.
// HND-T50 s2 after the owner's word every session is back once: same conversation, folder and flags, its notes named, flow word set, HOLD gone, run closed.
// HND-T50 s3 the order: nothing leaves before all notes are there, the account changes when no Claude runs, the flow word is set before the first start, the first one comes back alone.
// HND-T50 s4 the lead does not leave while another session is still at work.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld } from './fixtures/handover/world-box.mjs';
import { cameBack, clean, closed, live, packetOf, ready } from './fixtures/handover/world-checks.mjs';

test('HND-T50 s1 to the owner step', async (t) => {
  const w = await makeWorld(t); let before = null, newest = null;
  w.onTold = () => { if (before) return; w.renew(); before = live(w); newest = w.liveToken(); assert.notEqual(w.slotToken('amber'), newest, 'renewed after the look had saved it'); };
  const v = await w.start(); ready(w, v);
  for (const n of ['oak', 'ash', 'elm']) { assert.equal(w.told.filter((m) => m.name === n && m.kind === 'pause').length, 1, `${n}: one pause message`); assert.match(packetOf(v, n), new RegExp(`count the pears of ${n}`)); }
  assert.equal(live(w), before, 'the live sign-in is not touched'); assert.equal(w.slotToken('amber'), newest, 'the renewed sign-in is saved'); assert.equal(w.flow(), 'advanced2', 'the flow word waits');
  assert.equal(w.opens.length, 0); assert.ok(v.card?.lines?.length, 'the owner step is written'); assert.ok(v.actions.includes('continue')); assert.ok(v.actions.includes('back_out')); assert.ok(!v.actions.includes('abort'));
  for (const s of w.sessions.values()) assert.equal(w.ran.filter((r) => r.name === s.name && r.line.startsWith(`# HANDOVER ${v.run.id} PARKED`)).length, 1, `${s.name}: the note in the window`);
  clean(w);
});
test('HND-T50 s2 all the way', async (t) => {
  const w = await makeWorld(t); const amber = w.liveToken(); ready(w, await w.start()); const v = await w.continue();
  cameBack(w, v, { account: 'beryl' }); closed(w, v, { flow: 'advanced3', account: 'beryl' }); assert.equal(w.slotToken('amber'), amber, 'the way back is kept'); assert.equal(w.count('pause'), 3);
  assert.deepEqual(v.progress.map((p) => [p.name, p.state, p.packet, p.marker, p.prefix]), ['ash', 'elm', 'oak'].map((n) => [n, 'back', 'own', true, true]));
  assert.ok(v.phases.every((p) => p.state === 'done'), 'every phase is done'); assert.deepEqual(v.actions, ['back']);
  for (const n of ['oak', 'ash', 'elm']) { const m = w.told.find((x) => x.name === n && x.kind === 'resume'); assert.match(m.text, /Account now: beryl\. Flow in force: advanced3\./); assert.match(w.transcript(n), new RegExp(`HANDOVER ${v.run.id} BACK ${n}`)); }
});
test('HND-T50 s3 the order of things', async (t) => {
  const w = await makeWorld(t); const story = []; let was = 'amber';
  w.onTold = (m) => story.push([m.kind, m.name]); w.onExit = (n) => { story.push(['exit', n]); assert.equal(w.liveAccount(), 'amber', 'no exit after the switch'); };
  w.onExec = () => { const a = w.liveAccount(); if (a !== was) { was = a; story.push(['switch', a]); assert.ok(w.noneUp(), 'the account changes while no Claude runs'); } }; w.onStart = (v) => story.push(['start', v.name]);
  await w.start(); const v = await w.continue(); closed(w, v, { flow: 'advanced3', account: 'beryl' });
  const kinds = story.map(([k]) => k), at = (k) => kinds.indexOf(k), last = (k) => kinds.lastIndexOf(k);
  assert.ok(last('pause') < at('exit'), 'all notes first'); assert.ok(last('exit') < at('switch')); assert.ok(at('switch') < at('start')); assert.equal(kinds.filter((k) => k === 'switch').length, 1);
  assert.deepEqual(story.filter(([k]) => k === 'exit').map(([, n]) => n), ['oak', 'ash', 'elm'], 'fewest programs first, the lead last');
  const starts = story.filter(([k]) => k === 'start').map(([, n]) => n); assert.notEqual(starts[0], 'elm', 'the first one is no lead'); assert.equal(starts[1], 'elm', 'then the lead');
  assert.ok(at('resume') < story.findIndex(([k, n]) => k === 'start' && n === starts[1]), 'the first one is told before the second starts'); assert.ok(w.opens.every((o) => o.flow === 'advanced3'), 'the flow word stands before the first start');
});
test('HND-T50 s4 the lead waits for the last of the others', async (t) => {
  const w = await makeWorld(t); const ash = w.sessions.get('ash'); w.onTold = (m) => { if (m.kind === 'pause' && m.name === 'ash') { w.later(5500, () => { ash.box = 'half a thought'; }); w.later(400_000, () => { ash.box = ''; }); } };
  ready(w, await w.start()); assert.deepEqual(w.exits, ['oak', 'ash', 'elm']); clean(w);
});
