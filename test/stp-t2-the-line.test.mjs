// STP-T2 [sev:med] Dev Desk T-0245: the line of a stop, field by field.
// Owner words: none (a session finding).
// §1 every field in its place: clock time of the START, load, time since the start of the desk, stops, step, unnamed, gc
// §2 a stop with no mark says "steps none", and all of it is unnamed · §3 six steps at most; the others are not "unnamed"
// §4 a collection of the garbage has its own field and is not taken off the step it fell in
// §5 a mark that held a wait is told behind unnamed, never with more than unnamed itself
// Blocks are long and bounds are wide: a busy machine adds time, it never takes any away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { nap, until } from './helpers/frz-fixture.mjs';

const spin = (ms) => { const end = performance.now() + ms; while (performance.now() < end); };
const marks = async () => { try { return await import('../src/stop-marks.mjs'); } catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; assert.fail('src/stop-marks.mjs is there'); } };
const SHIFT = 5 * 3_600_000 + 7 * 60_000, DAY = 86_400_000; // a clock of its own: the line must use it
async function lineOf(t, work) {
  const { step } = await marks(), { startLoopLag } = await import('../src/loop-lag.mjs'); const lines = [];
  const lag = startLoopLag({ windowMs: 800, log: (l) => lines.push(l), load: () => 17.66, uptime: () => 512.4, clock: () => Date.now() + SHIFT }); t.after(lag.stop);
  await nap(50); lag.reset(); await nap(30); lines.length = 0; const at = Date.now() + SHIFT; work(step);
  await until('a line', () => lines.length); return { line: lines[0], at };
}
const LINE = /^main thread blocked for (\d+) ms in the last 0\.8 s; at (\d\d):(\d\d):(\d\d)\.(\d{3}); load 17\.7; up 512 s; stops (\d+); steps (none|[a-z][a-z -]* \d+(?:, [a-z][a-z -]* \d+)*); unnamed (\d+)(?: \(([a-z][a-z -]*), with a wait, (\d+)\))?; gc (\d+)$/;
const read = (line) => { const m = LINE.exec(line); assert.ok(m, `not the line: ${line}`); return { ms: +m[1], clock: ((+m[2] * 60 + +m[3]) * 60 + +m[4]) * 1000 + +m[5], stops: +m[6],
  steps: m[7] === 'none' ? [] : m[7].split(', ').map((s) => { const i = s.lastIndexOf(' '); return [s.slice(0, i), +s.slice(i + 1)]; }), unnamed: +m[8], waited: m[9] ? [m[9], +m[10]] : null, gc: +m[11] }; };
const ofDay = (ms) => { const d = new Date(ms); return ((d.getHours() * 60 + d.getMinutes()) * 60 + d.getSeconds()) * 1000 + d.getMilliseconds(); }; // local time

test('STP-T2 §1 a block of 400 ms in one step: every field', async (t) => {
  const { line, at } = await lineOf(t, (step) => step('a long step', () => spin(400))); const r = read(line);
  assert.ok(r.ms >= 395 && r.ms < 5000, line); assert.ok(r.stops >= 1 && r.stops < 10, line);
  assert.deepEqual(r.steps.map(([name]) => name), ['a long step']); assert.ok(r.steps[0][1] >= 399, line);
  assert.ok(r.unnamed < 200, `the step is taken off: ${line}`); assert.ok(Math.abs(r.ms - r.steps[0][1] - r.unnamed) <= 2, line);
  const off = Math.abs(r.clock - ofDay(at)); assert.ok(Math.min(off, DAY - off) < 200, `at is the start of the stop, on the clock given: ${line}, wanted ${new Date(at).toTimeString().slice(0, 8)}`);
});
test('STP-T2 §2 a block with no mark: steps none, all of it unnamed', async (t) => {
  const { line } = await lineOf(t, () => spin(300)); const r = read(line);
  assert.deepEqual(r.steps, []); assert.ok(r.ms >= 295, line); assert.equal(r.unnamed, r.ms); assert.equal(r.waited, null, line);
});
test('STP-T2 §3 eight steps: the six longest are told, the two others are not called unnamed', async (t) => {
  const { line } = await lineOf(t, (step) => { for (const [i, name] of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].entries()) step(name, () => spin(i < 6 ? 70 : 40)); }); const r = read(line);
  assert.equal(r.steps.length, 6, line); assert.deepEqual(r.steps.map(([, ms]) => ms), r.steps.map(([, ms]) => ms).sort((a, b) => b - a), 'longest first');
  const six = r.steps.reduce((n, [, ms]) => n + ms, 0); assert.ok(r.unnamed <= r.ms - six - 70, `two more steps of 40 ms had a name: ${line}`);
});
test('STP-T2 §4 a long collection inside a step: its own field, the step keeps its time', async (t) => {
  setFlagsFromString('--expose_gc'); const gc = runInNewContext('gc'); const heap = []; for (let i = 0; i < 800_000; i++) heap.push({ i, s: [i] });
  await nap(100); const { line } = await lineOf(t, (step) => step('with gc', () => { gc(); spin(300); })); const r = read(line);
  assert.equal(heap.length, 800_000); assert.ok(r.gc >= 10 && r.gc <= r.ms, line);
  assert.deepEqual(r.steps.map(([name]) => name), ['with gc']); assert.ok(r.steps[0][1] >= 299 + r.gc - 2, `the collection is part of the step too: ${line}`); assert.ok(Math.abs(r.ms - r.steps[0][1] - r.unnamed) <= 2, line);
});
test('STP-T2 §5 a mark that began before the stop: its name and its time inside the stop, behind unnamed', async (t) => {
  const { note } = await marks(), before = performance.now(); // lineOf waits first, so the mark began before the stop
  const { line } = await lineOf(t, () => { spin(300); note('collect sweep', before, performance.now()); }); const r = read(line);
  assert.deepEqual(r.steps, []); assert.equal(r.unnamed, r.ms); assert.equal(r.waited?.[0], 'collect sweep', line); assert.ok(r.waited[1] >= 299 && r.waited[1] <= r.unnamed, line);
});
test('STP-T2 §5 with a named step inside it, the wait is never more than unnamed', async (t) => {
  const { note } = await marks(), before = performance.now();
  const { line } = await lineOf(t, (step) => { step('a long step', () => spin(300)); spin(60); note('collect sweep', before, performance.now()); }); const r = read(line);
  assert.deepEqual(r.steps.map(([name]) => name), ['a long step']); assert.equal(r.waited?.[0], 'collect sweep', line); assert.ok(r.waited[1] >= 59 && r.waited[1] <= r.unnamed, line);
});
