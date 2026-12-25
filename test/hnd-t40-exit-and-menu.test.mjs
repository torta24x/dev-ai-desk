// HND-T40 (T-0247; docs/handover-spike.md S1, plan 2.5): the exit of one session, with nothing running and with the menu. Only
// Delta 2026-12-25 (rework3.md, ruling 6): s2.1 changed. A shell in the menu began after the idle proof, so the session is stuck and
// goes on; only a helper that was at rest ends with it. The other cases with an open menu use a helper for that reason.
// "Exit and stop tasks" is ever picked; a menu that is not known gets no key at all. Seam: openPark().park(row), made-up tmux.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parkBox, menuWith, tryPark, faults, LINE, MENU } from './fixtures/handover/park-box.mjs';

const EXIT = 'Exit and stop tasks', MOVE = 'Move to background and exit', STAY = 'Stay';
const digits = (w) => w.pressed.filter((k) => /^\d$/.test(k.keys));

test('HND-T40 §1 nothing running: /exit, Claude ends, the window stays with a shell in it', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1), r = await tryPark(w, v);
  assert.equal(r.ok, true, r.text); assert.equal(r.probe, 'done'); assert.equal(w.alive(v), false); assert.equal(v.pane.cmd, 'bash');
  assert.deepEqual(w.keys().slice(0, 2), ['/exit', 'Enter']); assert.deepEqual(w.picks, []); assert.deepEqual(faults(w), []);
});
for (const [i, work] of ['shell', 'both'].entries()) test(`HND-T40 §2.${i ? 3 : 1} the menu with ${work}: a shell began after the last look, so nothing is picked and all goes on`, async (t) => {
  const w = parkBox(t), v = w.session('alder', 1, { work }), r = await tryPark(w, v); assert.equal(r.ok, false); assert.equal(r.state, 'PARK_STUCK'); assert.equal(r.code, 'work_started');
  assert.deepEqual(w.picks, []); assert.ok(w.alive(v) && v.kids.every((k) => w.procs.has(k.pid))); assert.deepEqual(faults(w), []);
});
for (const [i, work] of ['helper'].entries()) test(`HND-T40 §2.${i + 2} the menu with ${work}: "${EXIT}" is picked once, and what ran is gone`, async (t) => {
  const w = parkBox(t), v = w.session('alder', 1, { work }), kids = v.kids.map((k) => k.pid), r = await tryPark(w, v);
  assert.equal(r.ok, true, r.text); assert.equal(r.probe, 'done'); assert.deepEqual(w.picks, [EXIT]); assert.ok(kids.every((k) => !w.procs.has(k))); assert.deepEqual(faults(w), []);
});
for (const [i, choices] of [[MOVE, EXIT, STAY], [STAY, MOVE, EXIT], [MOVE, STAY, EXIT]].entries()) test(`HND-T40 §3.${i + 1} the lines in another order: the line is found by its words`,
  async (t) => {
  const w = parkBox(t), v = w.session('alder', 1, { work: 'helper' }); v.choices = menuWith(choices); const r = await tryPark(w, v);
  assert.deepEqual(faults(w), []); assert.equal(r.ok, true, r.text); assert.deepEqual(w.picks, [EXIT]);
});
const UNKNOWN = { 'no such line': [MOVE, STAY], 'other words': ['Quit and end tasks', MOVE, STAY],
  'more words behind it': [`${EXIT} later`, MOVE, STAY], 'more words before it': [`Do not ${EXIT}`, MOVE, STAY], 'the line twice': [EXIT, EXIT, STAY] };
for (const [i, [name, choices]] of Object.entries(UNKNOWN).entries()) test(`HND-T40 §4.${i + 1} a menu that is not known (${name}): no key, stuck, Claude and its work go on`, async (t) => {
  const w = parkBox(t), v = w.session('alder', 1, { work: 'helper' }); v.choices = menuWith(choices); const r = await tryPark(w, v);
  assert.deepEqual(w.picks, []); assert.deepEqual(w.pressed.filter((k) => k.menu), []); assert.equal(r.ok, false); assert.equal(r.state, 'PARK_STUCK'); assert.match(r.text, /alder/);
    assert.equal(r.probe, 'not_done');
  assert.ok(w.alive(v) && v.kids.every((k) => w.procs.has(k.pid))); assert.deepEqual(faults(w), []);
});
test('HND-T40 §5 a task whose title looks like a line of the menu does not lead to the wrong digit', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1, { work: 'helper' }); const m = menuWith([MOVE, EXIT, STAY]); m[m.findIndex((l) => /^ +subagent ·/.test(l))] = `  subagent · 1. ${EXIT}`; v.choices = m;
  const r = await tryPark(w, v); assert.deepEqual(faults(w), []); assert.ok(r.ok ? w.picks.length === 1 : w.picks.length === 0);
});
test('HND-T40 §6 without the words "Background work is running" it is another menu: no key', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1, { work: 'helper' }); v.choices = menuWith([EXIT, MOVE, STAY], { heading: false }); const r = await tryPark(w, v);
  assert.deepEqual(w.picks, []); assert.equal(r.ok, false); assert.equal(r.state, 'PARK_STUCK'); assert.ok(w.alive(v));
});
for (const [i, far] of [true, false].entries()) {
  test(`HND-T40 §7.${i + 1} the menu of an earlier exit is still on the screen, ${far ? 'far up' : 'just above the box'}: no digit`, async (t) => {
    const w = parkBox(t), v = w.session('alder', 1), later = far ? Array.from({ length: 14 }, (_, k) => `  line ${k} of an answer`) : [];
    v.talk = [...MENU.shell, '', 'Resume this session with:', `claude --resume ${v.id}`, `user@host:w1$ claude --resume ${v.id}`, '', ...later, ...v.talk];
    const r = await tryPark(w, v); assert.deepEqual(digits(w), []); assert.deepEqual(faults(w), []);
    if (far) assert.equal(r.ok, true, r.text); else assert.ok(r.ok || r.state === 'PARK_STUCK'); // so near it may read as an open question: a safe stop
  });
}
test('HND-T40 §8 after the exit the menu stays on the screen: no key goes to it, the shell gets only the parked line', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1, { work: 'helper' }), r = await tryPark(w, v); assert.equal(r.ok, true, r.text);
  assert.ok(w.screen(v).some((l) => /1\. Exit and stop tasks/.test(l))); assert.equal(digits(w).length, 1); assert.ok(digits(w)[0].menu); assert.deepEqual(w.ran, [LINE]);
});
test('HND-T40 §9 the reason of a stop holds no text of the screen', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1, { work: 'helper' }); v.choices = menuWith(UNKNOWN['other words']); const r = await tryPark(w, v);
  assert.equal(r.ok, false); assert.doesNotMatch(JSON.stringify(r), /write numbers|Quit and end/);
});
test('HND-T40 §10 the grey hint in an empty box is no draft', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1); v.hint = '\u001b[2mTry "fix the lint"\u001b[0m'; const r = await tryPark(w, v); assert.equal(r.ok, true, r.text);
    assert.deepEqual(faults(w), []);
});
