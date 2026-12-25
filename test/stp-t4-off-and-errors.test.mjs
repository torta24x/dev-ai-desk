// STP-T4 [sev:high] Dev Desk T-0245: a mark changes nothing: off it costs no clock read, on it passes value and error through.
// Owner words: none (a session finding).
// §1 off: the value, the error, no read of the clock, no mark (the reporter on another machine, and every other test)
// §2 on: the value and the error are the same, and the mark of a step that threw is kept · §3 on: under 0.5 ms is no mark
// §4 startLoopLag turns the marks on; stop() turns them off, and no line comes any more
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nap } from './helpers/frz-fixture.mjs';

const spin = (ms) => { const end = performance.now() + ms; while (performance.now() < end); };
const load = async (t) => { let m; try { m = await import('../src/stop-marks.mjs'); } catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; assert.fail('src/stop-marks.mjs is there'); } m.marksOff(); t.after(m.marksOff); return m; };
const caught = (fn) => { try { fn(); } catch (e) { return e; } return null; };
const clockReads = (fn) => { const was = performance.now; let n = 0; performance.now = function () { n++; return was.call(performance); }; try { fn(); } finally { performance.now = was; } return n; };

test('STP-T4 §1 off: value and error pass, the clock is not read, no mark is kept', async (t) => {
  const { step, note, takeMarks } = await load(t), value = { a: 1 }, wrong = new Error('zz no'); let got, err;
  const reads = clockReads(() => { got = step('one', () => value); err = caught(() => step('two', () => { throw wrong; })); note('three', 0, 50); for (let i = 0; i < 1000; i++) step('four', () => i); });
  assert.equal(got, value); assert.equal(err, wrong); assert.equal(reads, 0); assert.deepEqual(takeMarks(), []);
  assert.equal(clockReads(() => performance.now()), 1, 'the counter counts');
});
test('STP-T4 §2 on: value and error pass, and a step that threw has its mark', async (t) => {
  const { step, marksOn, takeMarks } = await load(t), value = { a: 1 }, wrong = new Error('zz no'); marksOn();
  assert.equal(step('good one', () => { spin(3); return value; }), value); assert.equal(caught(() => step('bad one', () => { spin(3); throw wrong; })), wrong);
  const got = takeMarks(); assert.deepEqual(got.map(([name]) => name), ['good one', 'bad one']); for (const [name, from, to] of got) assert.ok(to - from >= 3 && to <= performance.now(), name); assert.ok(got[1][1] >= got[0][2]);
});
test('STP-T4 §3 on: a stretch under 0.5 ms is no mark; marksOn and marksOff empty the list', async (t) => {
  const { note, marksOn, marksOff, takeMarks } = await load(t); marksOn(); note('tiny', 10, 10.4); note('enough', 10, 10.5); assert.deepEqual(takeMarks(), [['enough', 10, 10.5]]);
  note('old', 0, 9); marksOn(); assert.deepEqual(takeMarks(), []); note('old', 0, 9); marksOff(); assert.deepEqual(takeMarks(), []);
});
test('STP-T4 §4 startLoopLag turns the marks on; after stop() they are off and no line comes', async (t) => {
  const { step, takeMarks } = await load(t), { startLoopLag } = await import('../src/loop-lag.mjs'); const lines = [];
  const lag = startLoopLag({ windowMs: 600, log: (l) => lines.push(l) }); t.after(lag.stop); takeMarks(); step('seen', () => spin(3)); assert.deepEqual(takeMarks().map(([name]) => name), ['seen']);
  step('never told', () => spin(200)); await nap(30); lines.length = 0; lag.stop(); step('after the end', () => spin(200)); assert.deepEqual(takeMarks(), []); await nap(1000); assert.deepEqual(lines, []);
});
