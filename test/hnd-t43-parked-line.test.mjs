// HND-T43 (T-0247; check 2.5): after the exit one comment line goes into the bare shell. It goes only into an empty line of a shell
// that is in front, and it never runs as a command. Seam: park(row).act() and keys.shell(pane).look()/type(), made-up tmux.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parkBox, open, tryPark, faults, LINE } from './fixtures/handover/park-box.mjs';

// A pane whose Claude has ended; line = what stands on its shell line.
const bare = async (t, line = '') => { const w = parkBox(t), v = w.session('alder', 1); w.leave(v); await w.sleep(5000); v.line = line;
  return { w, v, sh: (await open(w)).keys.shell(v.pane.id) }; };

test('HND-T43 §1 the line stands in the window after the exit, once, and the shell line is empty again', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1), r = await tryPark(w, v); assert.equal(r.ok, true, r.text); assert.deepEqual(w.ran, [LINE]); assert.equal(v.line, '');
    assert.ok(LINE.startsWith('#')); assert.ok(w.screen(v).some((l) => l.includes(LINE))); assert.deepEqual(faults(w), []);
});
test('HND-T43 §2 the owner has begun to type in the shell: no line, his text stays, the session is still parked', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1); w.onLook = () => { if (!w.alive(v) && !v.line) v.line = 'git push origin'; }; const r = await tryPark(w, v);
  assert.equal(r.ok, true, r.text); assert.equal(r.probe, 'done'); assert.deepEqual(w.ran, []); assert.equal(v.line, 'git push origin');
});
test('HND-T43 §3 Claude is gone but another program is in front: that program gets no key, the session is parked', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1); w.onKey = (k) => { if (k.keys === 'Enter' && v.box === '/exit') { v.box = ''; w.leave(v, { to: 'vim' }); } };
  const r = await tryPark(w, v); assert.equal(v.pane.cmd, 'vim'); assert.ok(!v.poked); assert.ok(w.pressed.every((k) => k.front === 'claude')); assert.equal(r.probe, 'done');
    assert.equal(r.ok, true, r.text); assert.deepEqual(w.ran, []);
});
test('HND-T43 §4 copy mode in the bare shell: no key, the server lives, the session is parked', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1); w.onSleep = () => { if (!w.alive(v)) v.mode = 1; };
  const r = await tryPark(w, v); assert.deepEqual(faults(w), []); assert.deepEqual(w.ran, []); assert.equal(r.ok, true, r.text);
});
for (const [i, line] of ['rm -rf build', 'echo 5$', 'ls #', ' ',
  "echo 'x"].entries()) test(`HND-T43 §5.${i + 1} text on the shell line (${JSON.stringify(line)}): look says not empty, type sends nothing`, async (t) => {
  const { w, v, sh } = await bare(t, line); if (line.trim()) assert.equal((await sh.look()).empty, false); const r = await sh.type(LINE);
  if (line.trim()) { assert.equal(r.sent, false); assert.ok(r.code); assert.equal(v.line, line); } assert.deepEqual(faults(w), []);
});
test('HND-T43 §6 the shell waits for the end of a quote: that is no empty line', async (t) => {
  const { w, v, sh } = await bare(t); v.extra = ['user@host:~/code/orchard$ echo "a']; v.prompt = '> '; assert.equal((await sh.look()).empty, false);
    assert.equal((await sh.type(LINE)).sent, false); assert.deepEqual(w.keys(), []);
});
test('HND-T43 §7 an empty line: look says so, type sends one line', async (t) => {
  const { w, sh } = await bare(t); const l = await sh.look(); assert.equal(l.front, 'bash'); assert.equal(l.empty, true); assert.equal(l.mode, false); const r = await sh.type(LINE);
    assert.equal(r.sent, true); assert.deepEqual(w.ran, [LINE]);
});
test('HND-T43 §8 the shell keys never go into a Claude, also not into a stopped one behind the shell', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1), sh = (await open(w)).keys.shell(v.pane.id); assert.equal((await sh.type(LINE)).sent, false); assert.deepEqual(w.keys(), []);
  v.main.stat = 'T'; v.old = ['[1]+  Stopped   claude']; w.front(v, v.shell, 'bash'); assert.equal((await sh.type(LINE)).sent, false); assert.deepEqual(w.keys(), []);
});
test('HND-T43 §9 copy mode, or no tmux client: the shell gets no key', async (t) => {
  const { w, v, sh } = await bare(t); v.mode = 1; assert.equal((await sh.look()).mode, true); assert.equal((await sh.type(LINE)).sent, false); v.mode = 0; w.clients = 0;
    assert.equal((await sh.type(LINE)).sent, false); assert.deepEqual(w.keys(), []); assert.deepEqual(faults(w), []);
});
for (const [i, line] of ['# one\nrm -rf x', '# one\rrm -rf x', '# a\u0003', '',
  '# end;'].entries()) test(`HND-T43 §10.${i + 1} a line that could be more than one line (${JSON.stringify(line)}) is not typed`, async (t) => {
  const { w, sh } = await bare(t); const r = await sh.type(line); assert.equal(r.sent, false); assert.ok(r.code); assert.deepEqual(w.keys(), []);
});
test('HND-T43 §11 a parked line that is no comment never reaches the shell', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1), r = await tryPark(w, v, { line: 'HANDOVER parked, see the card' }).catch((e) => ({ ok: false, text: e.message }));
    assert.deepEqual(w.ran, []); assert.equal(v.line, ''); if (r.ok) assert.equal(w.alive(v), false);
});
test('HND-T43 §12 the owner types between the line and Enter: Enter is not pressed', async (t) => {
  const { w, v, sh } = await bare(t); w.onLook = () => { if (v.line === LINE) v.line = `${LINE}x`; }; const r = await sh.type(LINE); assert.equal(r.sent, false); assert.deepEqual(w.ran, []);
});
test('HND-T43 §13 without a parked line the shell gets no key at all', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1), r = await tryPark(w, v, { line: null }); assert.equal(r.ok, true, r.text); assert.deepEqual(w.keys(), ['/exit', 'Enter']);
});
test('HND-T43 §14 ssh is in front with an empty prompt of another machine: no key', async (t) => {
  const { w, v, sh } = await bare(t), p = w.proc(v.shell.pid, ['ssh', 'far']); w.front(v, p, 'ssh'); v.prompt = 'user@far:~$ ';
  assert.notEqual((await sh.look()).code, null); assert.equal((await sh.type(LINE)).sent, false); assert.deepEqual(w.keys(), []);
});
