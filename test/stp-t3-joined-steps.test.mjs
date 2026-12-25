// STP-T3 [sev:med] Dev Desk T-0245: steps with no turn of the timers between them are one stop; with a turn they are not.
// Owner words: none (a session finding).
// §1 three steps in one go = one line that names all three · §2 the same three with a timer between = no line
// §3 two stops in a window: the longer one is told, both are counted, and the next window starts at none
// §4 each beat takes the marks away: nothing is kept for a window
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nap, until } from './helpers/frz-fixture.mjs';

const spin = (ms) => { const end = performance.now() + ms; while (performance.now() < end); };
const marks = async () => { try { return await import('../src/stop-marks.mjs'); } catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; assert.fail('src/stop-marks.mjs is there'); } };
async function start(t, options) {
  const m = await marks(), { startLoopLag } = await import('../src/loop-lag.mjs'); const lines = [];
  const lag = startLoopLag({ log: (l) => lines.push(l), ...options }); t.after(lag.stop); await nap(50); lag.reset(); await nap(30); lines.length = 0; return { ...m, lag, lines };
}
const NAMES = ['first step', 'second step', 'third step'];

test('STP-T3 §1 three steps of 200 ms in one go: one stop, three names', async (t) => {
  const { step, lines } = await start(t, { windowMs: 1500, limitMs: 400 }); for (const name of NAMES) step(name, () => spin(200));
  await until('a line', () => lines.length); assert.equal(lines.length, 1);
  assert.ok(Number(/blocked for (\d+) ms/.exec(lines[0])[1]) >= 595, lines[0]); for (const name of NAMES) assert.match(lines[0], new RegExp(`[ ,]${name} (?:19\\d|[2-9]\\d\\d|\\d{4,})[,;]`));
});
test('STP-T3 §2 three steps of 300 ms with a wait of 25 ms between: no line', async (t) => { // one is 300 and all three are 900: with 700 a busy machine may add over 300 to one of them
  const { step, lines, lag } = await start(t, { windowMs: 1500, limitMs: 700 }); for (const name of NAMES) { step(name, () => spin(300)); await nap(25); }
  assert.ok(lag.max() >= 295, `each one is a wait of its own: ${lag.max()}`); await nap(2000); assert.deepEqual(lines, []);
});
test('STP-T3 §3 200 ms, a wait, 400 ms: the second is told, two stops counted; the next window is empty', async (t) => {
  const { step, lines } = await start(t, { windowMs: 1500, limitMs: 150 }); step('short one', () => spin(200)); await nap(25); step('long one', () => spin(400));
  await until('a line', () => lines.length); assert.match(lines[0], /; steps long one \d+;/); assert.doesNotMatch(lines[0], /short one/);
  const n = Number(/; stops (\d+);/.exec(lines[0])[1]); assert.ok(n >= 2 && n <= 6, lines[0]); // more than 2: the machine's own
  lines.length = 0; await nap(50); step('later one', () => spin(300)); await until('a second line', () => lines.length);
  assert.match(lines[0], /; steps later one \d+;/); assert.ok(Number(/; stops (\d+);/.exec(lines[0])[1]) < n + 1, `counted from none again: ${lines[0]}`);
});
test('STP-T3 §4 a quiet beat takes the marks away too', async (t) => {
  const { step, takeMarks } = await start(t, { windowMs: 60_000 }); let left = null;
  for (let i = 0; i < 20; i++) step('small one', () => spin(2)); assert.equal(takeMarks().length, 20, 'takeMarks gives the marks'); assert.equal(takeMarks().length, 0, 'and empties the list');
  for (let i = 0; i < 20; i++) step('small one', () => spin(2)); await until('the beat has emptied the list', async () => { await nap(20); left = takeMarks().length; return left === 0 || left; });
  assert.equal(left, 0, 'marks of quiet beats are kept');
});
