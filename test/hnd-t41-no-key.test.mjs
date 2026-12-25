// HND-T41 (T-0247; plan 2.5, spike "Draft in the box"): when it is not sure that an idle Claude with an empty box is in front, not
// one key is pressed. Seam: openPark().park(row).act() and keys.claude(pane).exit(), made-up tmux.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parkBox, open, tryPark, faults, MENU, U } from './fixtures/handover/park-box.mjs';

const WORKING = '✻ Baking… (12s · esc to interrupt)';
const HELPER = '✻ Waiting for 1 background agent to finish'; // the file says busy for a helper alone, too
const CASES = {
  'a draft in the box': (w, v) => { v.box = 'half a thought'; },
  'a draft of two lines': (w, v) => { v.box = 'one\ntwo'; },
  'a draft whose second line only has text': (w, v) => { v.box = '\ntwo'; },
  'a draft that ends in /exit': (w, v) => { v.box = 'my draft/exit'; },
  'a turn is running': (w, v) => { v.talk = [...v.talk, WORKING]; w.setStatus(v, 'busy'); },
  'a turn is running, the file is late and says idle': (w, v) => { v.talk = [...v.talk, WORKING]; },
  'the file says busy and there is no helper': (w, v) => { v.talk = [...v.talk, '· Baking…']; w.setStatus(v, 'busy'); },
  'a helper runs and a turn too': (w, v) => { v.talk = [...v.talk, HELPER, '', '· Baking…']; w.setStatus(v, 'busy'); },
  'a helper runs and there is a draft': (w, v) => { v.talk = [...v.talk, HELPER, '']; w.setStatus(v, 'busy'); v.box = 'half a thought'; },
  'a question is open': (w, v) => { v.asked = ['Do you want to proceed?', ' ❯ 1. Yes', '   2. No', '', ' Esc to cancel']; w.setStatus(v, 'waiting', { waitingFor: 'permission prompt' }); },
  'a question is open, the file says idle': (w, v) => { v.asked = ['Do you want to proceed?', ' ❯ 1. Yes', '   2. No', '', ' Esc to cancel']; },
  'a list to pick from is open': (w, v) => { v.asked = ['Which one?', ' ❯ 1. First', '   2. Second', '', ' Enter to select']; w.setStatus(v, 'waiting', { waitingFor: 'input needed' }); },
  'copy mode': (w, v) => { v.mode = 1; },
  'no tmux client is attached': (w) => { w.clients = 0; },
  'the pane is dead': (w, v) => { v.dead = 1; },
  'the pane takes no input': (w, v) => { v.off = 1; },
  'Claude is stopped with Ctrl-Z': (w, v) => { v.main.stat = 'T'; v.old = ['[1]+  Stopped   claude']; w.front(v, v.shell, 'bash'); },
  'an editor that Claude opened is in front': (w, v) => { const p = w.proc(v.main.pid, ['vim', 'x']); v.screenNow = ['~', '~']; w.front(v, p, 'vim'); },
  'another Claude is now in the pane': (w, v) => { const old = v.main; w.drop(old.pid); v.main = w.proc(v.shell.pid, ['/opt/node/bin/claude', '--resume', U(9)], { stat: 'Sl+' });
    w.front(v, v.main, 'claude'); w.setStatus(v, 'idle', { sessionId: U(9) }); },
  'the screen cannot be read': (w) => { w.screenFails = true; },
  'the session file is gone': (w, v) => { w.file(`${w.sessionsDir}/${v.main.pid}.json`, ''); },
  'the session file names another conversation': (w, v) => { w.setStatus(v, 'idle', { sessionId: U(9) }); },
  'tmux gives no answer': (w) => { w.tmuxUp = false; },
};
for (const [i, [name, set]] of Object.entries(CASES).entries()) test(`HND-T41 §1.${i + 1} ${name}: not one key`, async (t) => {
  const w = parkBox(t), v = w.session('alder', 1); set(w, v); const before = v.box, r = await tryPark(w, v);
  assert.deepEqual(w.keys(), []); assert.equal(v.box, before); assert.deepEqual(faults(w), []);
  if (name !== 'another Claude is now in the pane') { assert.equal(r.ok, false); assert.equal(r.state, 'PARK_STUCK'); assert.match(r.text, /alder/); assert.notEqual(r.probe, 'done'); }
});
test('HND-T41 §2 Claude is the first program of the window: no key, or its window would close', async (t) => {
  const w = parkBox(t), v = w.session('quince', 3, { root: true }), r = await tryPark(w, v);
  assert.deepEqual(w.keys(), []); assert.equal(r.ok, false); assert.equal(r.code, 'root_claude'); assert.ok(w.alive(v));
});
test('HND-T41 §3 somebody types while /exit stands in the box: Enter is not pressed', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1); w.onLook = () => { if (v.box === '/exit') v.box = '/exit wait, not yet'; };
  const r = await tryPark(w, v); assert.equal(r.ok, false); assert.deepEqual(w.keys(), ['/exit']); assert.ok(w.alive(v)); assert.deepEqual(faults(w), []);
});
test('HND-T41 §4 somebody scrolls (copy mode) while /exit stands in the box: no key more, the server lives', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1); w.onLook = () => { if (v.box === '/exit') v.mode = 1; };
  const r = await tryPark(w, v); assert.equal(r.ok, false); assert.deepEqual(faults(w), []); assert.deepEqual(w.keys(), ['/exit']);
});
test('HND-T41 §5 copy mode over the open exit menu: nothing is picked', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1, { work: 'helper' }); w.onLook = () => { if (v.menu) v.mode = 1; };
  const r = await tryPark(w, v); assert.equal(r.ok, false); assert.deepEqual(faults(w), []); assert.deepEqual(w.picks, []);
});
test('HND-T41 §6 the last tmux client leaves while /exit stands in the box: no key more', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1); w.onLook = () => { if (v.box === '/exit') w.clients = 0; };
  const r = await tryPark(w, v); assert.equal(r.ok, false); assert.deepEqual(w.keys(), ['/exit']);
});
test('HND-T41 §7 the key module by itself answers stuck with a reason, for a pane named by its row', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1, { draft: 'half a thought' }), { keys } = await open(w), r = await keys.claude(v.row).exit();
  assert.equal(r.state, 'stuck'); assert.ok(r.code); assert.deepEqual(w.keys(), []);
});
test('HND-T41 §8 with a menu open, exit() of the key module says menu and picks nothing', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1, { work: 'both' }), { keys } = await open(w), r = await keys.claude(v.row).exit();
  assert.equal(r.state, 'menu'); assert.deepEqual(w.picks, []); assert.ok(w.alive(v)); assert.deepEqual(faults(w), []);
});
// A second try finds /exit in the box, or the menu open. It goes on only when both belong to the Claude of the record.
for (const [i, work] of ['', 'shell'].entries()) test(`HND-T41 §9.${i + 1} ${work ? 'the exit menu' : '/exit in the box'} of another conversation: not one key`, async (t) => {
  const w = parkBox(t), v = w.session('alder', 1, { work }); w.setStatus(v, 'idle', { sessionId: U(9) });
  if (work) v.menu = MENU.shell; else v.box = '/exit'; const r = await tryPark(w, v);
  assert.equal(r.ok, false); assert.deepEqual(w.keys(), []); assert.ok(w.alive(v));
});
test('HND-T41 §10 the Claude of the record is stopped and another one is in front, with /exit in its box: not one key', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1, { draft: '/exit' }), other = w.proc(v.shell.pid, ['/opt/node/bin/claude', '--resume', U(9)], { stat: 'Sl+' });
  v.main.stat = 'T'; w.front(v, other, 'claude'); const r = await tryPark(w, v); assert.equal(r.ok, false); assert.deepEqual(w.keys(), []);
});
test('HND-T41 §11 the key module says stuck, never gone, while the process lives', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1); v.exits = false; const { keys } = await open(w);
  assert.deepEqual(await keys.claude(v.row).exit(), { state: 'stuck', code: 'exit_slow' }); assert.ok(w.alive(v));
});
