// HND-T74 [sev:critical] Dev Desk T-0247: after a crash the engine goes on by itself only where the screen shows exactly its own text.
// Ruling of 2026-12-25 (three server stops in one day): a person is asked only where the engine truly cannot know. HND-T52 has the cases where
// it goes on; here is the other side: one letter more or less, and it presses nothing.
// HND-T74 s1 /exit in the box: whole = it leaves; with more text, or never typed by the run = no key
// HND-T74 s2 the start line: whole = one Enter; shorter or longer = no key, no session opened
// HND-T74 s3 a message: another text in the box = no key and nothing sent; the owner is asked and "send again" works also while the run verifies
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld, TWO } from './fixtures/handover/world-box.mjs';
import { cameBack, closed, ready, told } from './fixtures/handover/world-checks.mjs';

const FAST = { sessions: TWO, config: { pollSec: 20, idleQuietSec: 40 } };
// Kills the engine at that tick; change = what the screen holds when the next engine comes.
async function cut(t, half, at, change) { const w = await makeWorld(t, FAST); if (half === 2) ready(w, await w.start()); w.dieAt = at; w.onRestart = () => { change?.(w); w.keysThen = w.pressed.length; }; const v = half === 2 ? await w.continue() : await w.start(); assert.equal(w.crashes, 1, 'killed once'); return { w, v }; }
const keysTo = (w, name) => w.pressed.slice(w.keysThen).filter((p) => p.name === name);

const EXIT = 'after send-keys -t %1 -l /exit #1';
test('HND-T74 s1 the whole /exit', async (t) => { const { w, v } = await cut(t, 1, EXIT); ready(w, v); assert.equal(w.exits.length, 2); assert.equal(w.pressed.filter((p) => p.name === 'oak' && p.keys === '/exit').length, 1, 'typed once'); });
for (const more of ['/exit now', '/exi', 'x/exit', '/exit\n/exit']) test(`HND-T74 s1 ${JSON.stringify(more)} is not ours`, async (t) => {
  const { w, v } = await cut(t, 1, EXIT, (x) => { x.sessions.get('oak').box = more; }); assert.equal(v.run.state, 'PARKING', told(v)); assert.equal(v.waiting.code, 'draft_open'); assert.ok(w.up('oak')); assert.deepEqual(keysTo(w, 'oak'), [], 'no key'); assert.equal(w.sessions.get('oak').box, more);
});
test('HND-T74 s1 a /exit that the owner typed before the run ended anybody is a draft', async (t) => {
  const w = await makeWorld(t, FAST); w.mute.add('elm pause'); await w.start(); w.sessions.get('oak').box = '/exit'; const v = await w.session({ name: 'elm', action: 'snapshot_only' }); assert.equal(v.waiting?.code, 'draft_open', told(v)); assert.ok(w.up('oak')); assert.equal(w.sessions.get('oak').box, '/exit');
});

const lineOf = (w) => w.sessions.get('oak');
const startPoint = async (t) => { const w = await makeWorld(t, FAST); await w.start(); await w.continue(); return w.ticks.find((x) => /^after send-keys -t %1 -l cd /.test(x)); };
test('HND-T74 s2 the start line', async (t) => {
  const at = await startPoint(t); assert.ok(at);
  await t.test('whole: one Enter', async (s) => { const { w, v } = await cut(s, 2, at); cameBack(w, v, { account: 'beryl' }); closed(w, v, { flow: 'advanced3', account: 'beryl' }); assert.equal(w.pressed.filter((p) => p.name === 'oak' && p.keys.startsWith('cd ')).length, 1, 'typed once'); });
  for (const [what, change] of [['one letter shorter', (l) => l.slice(0, -1)], ['one word more', (l) => `${l} --more`], ['something in front', (l) => `true; ${l}`]]) await t.test(`${what}: no key`, async (s) => {
    const { w, v } = await cut(s, 2, at, (x) => { lineOf(x).line = change(lineOf(x).line); }); assert.equal(v.waiting?.code, 'pilot_failed', told(v)); assert.deepEqual(v.waiting.names, ['oak'], 'the session is named, and only it'); assert.match(v.waiting.words, /cannot tell whether it was started/); assert.deepEqual(keysTo(w, 'oak'), []); assert.equal(w.opens.length, 0);
  });
});

test('HND-T74 s3 another text stands in the box', async (t) => {
  const { w, v } = await cut(t, 2, 'line elm prompt intent #1', (x) => { x.sessions.get('elm').box = 'half a thought'; });
  assert.equal(v.waiting?.code, 'marker_missing', told(v)); assert.equal(v.run.state, 'VERIFYING'); assert.deepEqual(keysTo(w, 'elm'), []); assert.equal(w.told.filter((m) => m.name === 'elm' && m.kind === 'resume').length, 0);
  w.hand('elm', 'clear'); assert.ok(v.progress.find((p) => p.name === 'elm').actions.includes('send_again')); const end = await w.session({ name: 'elm', action: 'send_again' }); cameBack(w, end, { account: 'beryl' }); closed(w, end, { flow: 'advanced3', account: 'beryl' });
});
test('HND-T74 s3 a short message that stands whole in the box gets its Enter', async (t) => {
  const w = await makeWorld(t, FAST); w.mute.add('elm pause'); await w.start(); w.onExec = (cmd, a) => { if (cmd === 'tmux' && a[0] === 'paste-buffer' && !w.cutOnce) { w.cutOnce = true; w.cutNext = true; } else if (w.cutNext && a[0] === 'capture-pane') { w.cutNext = false; w.child.kill('SIGKILL'); } };
  const v = await w.abort(); assert.equal(w.crashes, 1); assert.equal(v.run.state, 'ABORTED', told(v)); assert.equal(w.count('cancel'), 2); assert.equal(w.pressed.filter((p) => p.paste && /^HANDOVER \S+: cancelled/m.test(p.keys)).length, 2, 'pasted once each'); assert.deepEqual(w.bad, []); assert.ok(!v.checks.some((c) => c.code === 'cancel_not_delivered'), told(v));
});
