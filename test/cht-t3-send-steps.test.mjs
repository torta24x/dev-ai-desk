// CHT-T3 [sev:critical] Dev Desk T-0210: the order of a send, and that a change at any step ends it with nothing more typed.
// Owner words (verbatim): "add option to prompt from there to take action"
// CHT-T3 s1 the order: look, 400 ms, look, written down as sending, load, guard, paste, look, guard, Enter.
// CHT-T3 s2 a change between the two looks: zero bytes, stays queued.
// CHT-T3 s3 a change after the second look but before the paste: zero bytes, stopped.
// CHT-T3 s4 a change after the paste: no Enter, stopped.
// CHT-T3 s5 one sender per pane on this machine; an old lock is taken over, a fresh one never.
// CHT-T3 s6 tmux says no at a step; an Enter without an answer is not confirmed and not pressed again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCREEN, box, simPane } from './fixtures/chat/pane-sim.mjs';

const none = (x, name) => assert.deepEqual(x.keys(), [], `${name}: zero send-keys and zero paste calls`);
const CHANGES = [['copy mode', (w) => { w.info.mode = '1'; }], ['pane died', (w) => { w.info.dead = '1'; }], ['input off', (w) => { w.info.off = '1'; }], ['a shell came in front', (w) => { w.info.command = 'bash'; w.stat[4242].tpgid = 4100; }], ['another program group, same name', (w) => { w.stat[4242].tpgid = 9; }], ['suspended', (w) => { w.stat[4242].state = 'T'; }], ['process gone', (w) => { delete w.stat[4242]; }], ['pid used again', (w) => { w.stat[4242].start = '1'; }], ['the pane moved', (w) => { w.info.where = 'two:@3.%7'; }], ['session file gone', (w) => { w.file = null; }], ['tmux gives no answer', (w) => { w.display = { code: 1, stdout: '' }; }], ['tmux answers nonsense', (w) => { w.display = { code: 0, stdout: 'huh' }; }]];

test('CHT-T3 s1 the steps come in this order and only once', async (t) => {
  const x = await simPane(t); assert.deepEqual(await x.send(), { state: 'sent', why: null }); const o = x.order; const i = (w, from = 0) => o.indexOf(w, from); const looks = o.map((v, n) => (v === 'capture-pane' ? n : -1)).filter((n) => n >= 0);
  assert.ok(looks[0] < i('sleep 400') && i('sleep 400') < looks[1] && looks[1] < i('SENDING') && i('SENDING') < i('load-buffer') && i('load-buffer') < i('paste-buffer') && i('paste-buffer') < looks[2] && looks[2] < i('Enter'), o.join(' > '));
  assert.equal(o[i('paste-buffer') - 1], 'display-message', 'the guard is the last thing before the paste'); assert.equal(o[i('Enter') - 1], 'display-message', 'and before Enter'); assert.equal(x.keys().length, 2); assert.equal(x.sending(), 1);
});
test('CHT-T3 s2 something changed between the two looks: nothing typed, tried again later', async (t) => {
  const more = [['a menu', (w) => { w.screen = SCREEN.asking; }], ['a person types', (w) => { w.screen = SCREEN.draft; }], ['new output with an empty box', (w) => { w.screen = ['one more line', ...SCREEN.idle]; }], ['a turn ran in between', (w) => { w.file.statusUpdatedAt = 6; }], ['busy', (w) => { w.file.status = 'busy'; }]];
  for (const [name, fn] of [...CHANGES, ...more]) { const x = await simPane(t); x.on('sleep', 1, fn); const r = await x.send(); assert.equal(r.state, 'queued', name); none(x, name); assert.equal(x.sending(), 0, name); }
});
test('CHT-T3 s3 something changed after the second look: the guard stops the paste', async (t) => {
  for (const [name, fn] of CHANGES) { const x = await simPane(t); x.on('load-buffer', 1, fn); const r = await x.send(); assert.equal(r.state, 'stopped', name); assert.ok(r.why, name); none(x, name); assert.ok(x.calls.some((c) => c.args[0] === 'delete-buffer'), `${name}: the text does not stay in tmux`); }
});
test('CHT-T3 s4 something changed after the paste: no Enter', async (t) => {
  const more = [['a menu opened', (w) => { w.screen = SCREEN.asking; }], ['a menu over our text', (w) => { w.screen = [' Do you want to proceed?', ...box('From the desk, owner1, P-0007:\nhello')]; }], ['the text is not in the box', (w) => { w.screen = SCREEN.idle; w.showPaste = false; }], ['a person had typed first', (w) => { w.screen = [...box('git push From the desk, owner1, P-0007:\nhello')]; }], ['another prompt is in the box', (w) => { w.screen = [...box('From the desk, owner1, P-0006:\nhello')]; }], ['the frame is gone', (w) => { w.screen = ['\u276f From the desk, owner1, P-0007:']; }], ['no screen', (w) => { w.capture = { code: 1, stdout: '' }; }]];
  for (const [name, fn] of [...CHANGES, ...more]) for (const at of more.some((m) => m[0] === name) ? [3] : ['guard']) { const x = await simPane(t); if (at === 'guard') x.on('capture-pane', 3, fn); else x.on('capture-pane', at, fn); const r = await x.send(); assert.equal(r.state, 'stopped', name); assert.deepEqual([x.pastes(), x.pressed()], [1, []], `${name}: pasted once, no Enter`); }
  const long = await simPane(t); long.on('capture-pane', 3, (w) => { w.screen = box('[Pasted text #1 +199 lines]'); }); assert.equal((await long.send()).state, 'sent', 'the sign Claude shows for a long paste counts');
});
test('CHT-T3 s5 a second desk that holds the pane keeps this one silent; its lock is left alone', async (t) => {
  const probe = await simPane(t); let name = null; probe.on('load-buffer', 1, () => { [name] = readdirSync(probe.lockDir); }); await probe.send(); assert.ok(name, 'a lock file is there while sending'); assert.deepEqual(readdirSync(probe.lockDir), [], 'and gone after');
  const x = await simPane(t); const file = join(x.lockDir, name); writeFileSync(file, '1 other-desk\n'); const r = await x.send(); assert.equal(r.state, 'queued'); none(x, 'locked'); await x.pane.stop(x.session); none(x, 'locked, Stop'); assert.deepEqual(readdirSync(x.lockDir), [name], 'the other desk still has its lock');
  const old = new Date(Date.now() - 61_000); utimesSync(file, old, old); assert.equal((await x.send()).state, 'sent', 'a lock over 60 s old is taken over');
  const y = await simPane(t); y.on('load-buffer', 1, () => writeFileSync(join(y.lockDir, name), '1 other-desk\n')); assert.equal((await y.send()).state, 'stopped', 'the lock was taken away in the middle'); none(y, 'lock lost');
  const z = await simPane(t); const both = await Promise.all([z.send(), z.send()]); assert.equal(both.filter((q) => q.state === 'sent').length, 1, 'two at once: one goes'); assert.equal(z.pastes(), 1);
});
test('CHT-T3 s6 tmux refuses a step', async (t) => {
  for (const load of [{ code: 1 }, new Error('x')]) { const x = await simPane(t, { load }); assert.equal((await x.send()).state, 'stopped'); none(x, 'load failed'); }
  const p = await simPane(t, { paste: { code: 1 } }); assert.equal((await p.send()).state, 'stopped'); assert.deepEqual(p.pressed(), [], 'no Enter after a failed paste');
  const e = await simPane(t, { enter: { code: 1 } }); assert.equal((await e.send()).state, 'not_confirmed'); assert.deepEqual(e.pressed(), ['Enter'], 'once, never again');
});
