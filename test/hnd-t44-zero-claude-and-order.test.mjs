// HND-T44 (T-0247; plan 2.5 "zero-claude proof", check 5): no Claude is left anywhere on the box, and the order of parking.
// Seam: openPark().zeroClaude() and .order(), made-up process table.
// Delta 2026-12-25 (rework3.md, ruling 1): s4 no longer holds 'bash -c "claude --resume"': such a line is about to become Claude (T75 s1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parkBox, open, tryPark, faults, U } from './fixtures/handover/park-box.mjs';
import { PLANTED } from './fixtures/handover/box.mjs';

const zero = async (w) => (await open(w)).park.zeroClaude();
const job = (w, argv = ['/usr/local/bin/nightjob', PLANTED.token]) => w.proc(1, argv, { own: true });

test('HND-T44 §1 none is left: none, after two looks at least 10 s apart', async (t) => {
  const w = parkBox(t); w.pane('spare'); const from = w.clock(), z = await zero(w); assert.equal(z.none, true); assert.deepEqual(z.left, []); assert.ok(w.clock() - from >= 10_000);
    assert.ok(w.calls.filter((c) => c[0] === 'ps').length >= 2);
});
const LEFT = {
  'in tmux': (w) => w.session('alder', 1).main,
  'outside tmux': (w) => w.proc(job(w).pid, ['/opt/node/bin/claude', '-p', PLANTED.prompt]),
  'stopped with Ctrl-Z': (w) => { const v = w.session('alder', 1); w.drop(v.main.pid); return w.proc(v.shell.pid, ['claude', '--resume', U(1)], { stat: 'T' }); },
  'a program named claude.exe': (w) => w.proc(job(w).pid, ['/opt/claude/bin/claude.exe', '--continue']),
  'node with the claude script': (w) => w.proc(job(w).pid, ['node', '/opt/node/bin/claude', '--continue']),
  'a background Claude': (w) => w.proc(1, ['/opt/node/bin/claude', 'daemon', 'run'], { own: true }),
  'a helper of the background': (w) => w.proc(1, ['claude', 'bg-spare'], { own: true }),
};
for (const [i, [name, make]] of Object.entries(LEFT).entries()) test(`HND-T44 §2.${i + 1} ${name}: found, with its number and the name of its parent`, async (t) => {
  const w = parkBox(t), p = make(w), z = await zero(w); assert.equal(z.none, false); assert.deepEqual(z.left.map((x) => x.pid), [p.pid]);
  assert.equal(z.left[0].parent, w.procs.get(p.ppid)?.comm ?? z.left[0].parent); assert.ok(typeof z.left[0].parent === 'string' && z.left[0].parent);
    for (const s of Object.values(PLANTED)) assert.ok(!JSON.stringify(z).includes(s)); assert.deepEqual(w.keys(), []); assert.deepEqual(w.signals, []);
});
test('HND-T44 §3 several: each one is named', async (t) => {
  const w = parkBox(t), a = LEFT['in tmux'](w), b = LEFT['outside tmux'](w), c = LEFT['a program named claude.exe'](w);
    assert.deepEqual((await zero(w)).left.map((x) => x.pid).sort(), [a.pid, b.pid, c.pid].sort());
});
test('HND-T44 §4 a program that only has the word claude in its line is no Claude', async (t) => {
  const w = parkBox(t); for (const a of [['npm', 'run', 'dev', '--', 'claude'], ['vim', 'claude.md'],
    ['tail', '-f', '/x/claude'], ['claude-usage', 'x'], ['node', '/x/claude.mjs']]) job(w, a);
    assert.deepEqual(await zero(w).then((z) => [z.none, z.left]), [true, []]);
});
test('HND-T44 §5 one that starts between the two looks is found', async (t) => {
  const w = parkBox(t); w.pane('spare'); let p = null; w.later(5000, () => { p = LEFT['outside tmux'](w); }); const z = await zero(w); assert.equal(z.none, false);
    assert.deepEqual(z.left.map((x) => x.pid), [p.pid]);
});
for (const [i, [name, answer]] of Object.entries({ 'gives an error': { code: 1, stdout: '', stderr: 'x' },
  'gives nothing': { code: 0, stdout: '', stderr: '' }, 'gives half a line': { code: 0, stdout: '  71',
  stderr: '' }, throws: null }).entries()) test(`HND-T44 §6.${i + 1} ps ${name}: that is no proof`, async (t) => {
  const w = parkBox(t), exec = w.box.exec; w.box.exec = async (cmd, ...x) => { if (cmd !== 'ps') return exec(cmd, ...x); if (!answer) throw new Error('no ps'); return answer; };
    const z = await zero(w); assert.equal(z.none, false); assert.deepEqual(z.left, []); assert.equal(z.unknown, true);
});
test('HND-T44 §7 ps works at the first look only: that is no proof', async (t) => {
  const w = parkBox(t), exec = w.box.exec; job(w); let n = 0; w.box.exec = async (cmd, ...x) => (cmd === 'ps' && ++n > 1 ? { code: 1, stdout: '', stderr: '' } : exec(cmd, ...x));
    assert.equal((await zero(w)).none, false);
});
const row = (name, kids) => ({ name, children: Array.from({ length: kids }, (_, i) => ({ pid: i, comm: 'x', ticks: 0, detached: false })) });
const names = (l) => l.map((s) => s.name);
test('HND-T44 §8 order: fewest children first, the last ones last in the order they were named', async (t) => {
  const { park } = await open(parkBox(t)), list = [row('elm', 9), row('desk', 0), row('birch', 2), row('lead', 1), row('alder', 2), row('cedar', 0)];
  assert.deepEqual(names(park.order(list, ['lead', 'desk'])), ['cedar', 'alder', 'birch', 'elm', 'lead', 'desk']);
    assert.deepEqual(names(list), ['elm', 'desk', 'birch', 'lead', 'alder', 'cedar'], 'the list handed in is not changed');
});
test('HND-T44 §9 order: the last ones come from the config; a name that is not there adds nobody; nobody is lost', async (t) => {
  const { park } = await open(parkBox(t), { config: { parkLast: ['desk', 'ghost'] } }); assert.deepEqual(names(park.order([row('desk',
    0), row('elm', 9), row('ash', 1)])), ['ash', 'elm', 'desk']); assert.deepEqual(park.order([]), []); assert.deepEqual(names(park.order([row('desk', 0)])), ['desk']);
});
test('HND-T44 §10 order: 9 before 10, by number and not by letters', async (t) => { const { park } = await open(parkBox(t)); assert.deepEqual(names(park.order([row('a',
  10), row('b', 9), row('c', 100)], [])), ['b', 'a', 'c']); });
test('HND-T44 §11 three sessions parked one after the other: zero Claude, each window with its shell, the others untouched', async (t) => {
  const w = parkBox(t), vs = [w.session('elm', 1, { work: 'helper' }), w.session('desk', 2), w.session('ash', 3, { work: 'helper' })], other = w.pane('tunnel', { cmd: 'cloudflared' });
    w.proc(other.pid, ['cloudflared']);
  const { park } = await open(w), order = park.order(vs.map((v) => v.row), ['desk']); assert.deepEqual(names(order), ['ash', 'elm', 'desk']); assert.equal((await zero(w)).none, false);
  for (const s of order) { const v = vs.find((x) => x.name === s.name), r = await tryPark(w, v); assert.equal(r.ok, true, r.text); }
  assert.equal((await zero(w)).none, true); assert.ok(vs.every((v) => v.pane.cmd === 'bash')); assert.deepEqual(w.signals, []); assert.equal(w.picks.length, 2);
    assert.ok(w.picks.every((p) => p === 'Exit and stop tasks')); assert.deepEqual(w.told, []); assert.equal(w.ran.length, 3);
});
