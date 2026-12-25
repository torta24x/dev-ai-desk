// HND-T37 [sev:critical] Dev Desk T-0247: a handover message goes in once or not at all.
// Owner words (verbatim): "goes on to starting everything back with a proper prompt and information"
// HND-T37 s1 sent once: one paste, one Enter; the same number again types nothing.
// HND-T37 s2 busy, waiting, a draft, copy mode, a gone session: queued, with the reason, zero bytes; later it goes.
// HND-T37 s3 not confirmed is never sent again.
// HND-T37 s4 a stop after the paste is neither sent nor queued, and nothing is typed again.
// HND-T37 s5 what may not be typed is refused before tmux is asked to type.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCREEN, load, paneSim } from './fixtures/chat/pane-sim.mjs';

const TEXT = 'HANDOVER H-20261224-231500-a1b2: pause.\n1. Finish the tool call.\n2. Write the packet.', N = 900001;
async function rig(t, over = {}) {
  const sim = paneSim(t, over); const { openChatPane } = await load('src/chat-pane.mjs'); const { openTalk } = await load('src/handover-talk.mjs');
  const config = { startedBy: 'owner1', lockDir: sim.lockDir }; const pane = openChatPane(sim.options); const talk = openTalk({ pane, config });
  // A row of the snapshot, as the engine hands it over: claudePid, not pid.
  const session = { name: 'one', pane: sim.w.pane, panePid: 4100, claudePid: sim.w.pid, procStart: '777', sessionId: sim.w.sessionId, cwd: '/x' };
  const got = []; sim.w.onEnter = (text) => got.push(text);
  return { ...sim, got, session, say: (o = {}) => talk.say({ session, text: TEXT, n: N, startedBy: 'owner1', ...o }) };
}
const enters = (x) => x.pressed().filter((k) => k === 'Enter').length;

test('HND-T37 s1 sent once', { timeout: 60_000 }, async (t) => {
  const x = await rig(t); assert.equal((await x.say()).state, 'sent');
  assert.deepEqual(x.got, [`From the desk, owner1, P-${N}:\n${TEXT}`], 'the header names who started it, then the text as it is');
  assert.deepEqual([x.pastes(), x.pressed()], [1, ['Enter']]);
  await x.say(); await x.say(); assert.deepEqual([x.pastes(), enters(x)], [1, 1], 'the same number again types nothing');
  assert.equal((await x.say({ n: N + 1, text: 'resume' })).state, 'sent'); assert.deepEqual([x.pastes(), enters(x)], [2, 2], 'another number is another message');
  const y = await rig(t); await Promise.all([y.say(), y.say()]); assert.deepEqual([y.pastes(), enters(y)], [1, 1], 'two calls at one moment');
  await y.say(); assert.deepEqual([y.pastes(), enters(y)], [1, 1], 'and a third call after them');
});
test('HND-T37 s2 queued', { timeout: 60_000 }, async (t) => {
  const cases = [['busy', (w) => { w.file.status = 'busy'; }, (w) => { w.file.status = 'idle'; }], ['waiting', (w) => { w.file.status = 'waiting'; }, (w) => { w.file.status = 'idle'; }],
    ['waiting', (w) => { w.screen = SCREEN.asking; }, (w) => { w.screen = SCREEN.idle; }], ['draft', (w) => { w.screen = SCREEN.draft; }, (w) => { w.screen = SCREEN.idle; }],
    ['copy_mode', (w) => { w.info.mode = '1'; }, (w) => { w.info.mode = '0'; }], ['busy', (w) => { w.screen = SCREEN.busyHint; }, (w) => { w.screen = SCREEN.idle; }],
    ['not_running', (w) => { w.info.command = 'bash'; }, (w) => { w.info.command = 'claude'; }]];
  for (const [why, on, off] of cases) {
    const x = await rig(t); on(x.w); const r = await x.say(); assert.deepEqual([r.state, r.why], ['queued', why]);
    assert.deepEqual(x.keys(), [], `${why}: zero bytes`); assert.equal(x.calls.some((c) => c.args[0] === 'load-buffer'), false, `${why}: no text in tmux`);
    off(x.w); assert.equal((await x.say()).state, 'sent', `${why}: later it goes`); assert.deepEqual([x.pastes(), enters(x)], [1, 1]);
  }
  const x = await rig(t, { load: { code: 1 } }); assert.equal((await x.say()).state, 'queued', 'tmux did not take the text'); assert.deepEqual(x.keys(), []);
  x.w.load = { code: 0 }; assert.equal((await x.say()).state, 'sent'); assert.deepEqual([x.pastes(), enters(x)], [1, 1]);
});
test('HND-T37 s3 not confirmed', { timeout: 60_000 }, async (t) => {
  for (const enter of [{ code: 1 }, new Error('timeout')]) {
    const x = await rig(t, { enter }); const r = await x.say(); assert.equal(r.state, 'not_confirmed'); assert.ok(r.why, 'says why');
    x.w.enter = { code: 0 }; x.w.screen = SCREEN.idle; const keys = x.keys().length;
    for (let i = 0; i < 3; i++) assert.equal((await x.say()).state, 'not_confirmed', 'the answer stays'); assert.equal(x.keys().length, keys, 'never sent again');
  }
});
test('HND-T37 s4 stopped after the paste', { timeout: 60_000 }, async (t) => {
  const cases = [
    ['a menu opens', (x) => { x.on('paste-buffer', 1, (w) => { w.screen = SCREEN.asking; }); }],
    ['the paste is not seen', (x) => { x.w.showPaste = false; }],
    ['copy mode after the paste', (x) => { x.on('paste-buffer', 1, (w) => { w.info.mode = '1'; }); }]];
  for (const [name, plan] of cases) {
    const x = await rig(t); plan(x); const r = await x.say(); assert.equal(x.pastes(), 1, name); assert.equal(enters(x), 0, `${name}: no Enter`);
    assert.ok(['not_confirmed', 'refused'].includes(r.state), `${name}: ${r.state} would be tried again or believed`); assert.ok(r.why, `${name}: says why`);
    x.w.screen = SCREEN.idle; x.w.info.mode = '0'; x.w.showPaste = true; const s = await x.say(); assert.equal(x.pastes(), 1, `${name}: no second paste`); assert.notEqual(s.state, 'sent', name);
  }
});
test('HND-T37 s5 refused', { timeout: 60_000 }, async (t) => {
  const bad = [
    ['no text', { text: '' }], ['only spaces', { text: ' \n ' }], ['not a text', { text: null }],
    ['a number of the desk chat', { n: 7 }], ['a longer one', { n: 5000 }], ['the last one under the edge', { n: 899999 }],
    ['no number', { n: undefined }], ['a broken number', { n: 900001.5 }]];
  for (const [name, o] of bad) {
    const x = await rig(t); const r = await x.say(o); assert.equal(r?.state, 'refused', name); assert.ok(r.why, `${name}: says why`); assert.deepEqual(x.keys(), [], name);
  }
  const edge = await rig(t); assert.equal((await edge.say({ n: 900000 })).state, 'sent', 'the first number of the run');
  assert.deepEqual(edge.got, [`From the desk, owner1, P-900000:\n${TEXT}`]);
  // Signs that would act as keys, or that the pane would change: the text comes in as it is, or not at all.
  for (const text of ['a\x1b[201~\rb', 'stop\x03', 'one\ttwo', 'a\u200bb', 'one\n\n\n\n\ntwo', 'one\r\ntwo']) {
    const x = await rig(t); const r = await x.say({ text }); const name = JSON.stringify(text);
    if (r.state === 'sent') assert.deepEqual(x.got, [`From the desk, owner1, P-${N}:\n${text}`], `${name}: changed on the way and still called sent`);
    else { assert.equal(r.state, 'refused', name); assert.deepEqual(x.keys(), [], name); }
  }
});
