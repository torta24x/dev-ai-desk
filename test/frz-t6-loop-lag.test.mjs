// FRZ-T6 [sev:med] Dev Desk T-0215: a blocked main thread leaves one log line with its figure.
// Owner words: none (a session finding).
// §1 a block over the 100 ms limit = one line with the figure and "scan running"; a quiet window = no line.
// §2 a block made by another timer of the same length (the flow collector's) is not lost at the window's end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nap } from './helpers/frz-fixture.mjs';

const block = (ms) => { const end = performance.now() + ms; while (performance.now() < end); };
const load = async () => { try { return (await import('../src/loop-lag.mjs')).startLoopLag; } catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; assert.fail('src/loop-lag.mjs is there'); } };
const run = async (t, options) => { const lines = []; const lag = (await load())({ log: (...a) => lines.push(a.join(' ')), ...options }); t.after(lag.stop); await nap(50); lag.reset(); await nap(30); return { lines, lag }; };

for (const on of [true, false]) test(`FRZ-T6 §1 a block of 300 ms: one line with the figure, scan running ${on ? 'yes' : 'no'}`, async (t) => {
  const { lines, lag } = await run(t, { windowMs: 800, scanRunning: () => on });
  block(300); await nap(30); assert.ok(lag.max() >= 295, `max() says ${lag.max()}`); await nap(700);
  assert.equal(lines.length, 1); const ms = Number(/blocked for (\d+) ms/.exec(lines[0])?.[1]); assert.ok(ms >= 295 && ms < 2000, lines[0]); assert.match(lines[0], on ? /scan running: yes$/ : /scan running: no$/);
});
test('FRZ-T6 §1 the limit without an option is 100 ms: a block of 150 ms is told', async (t) => {
  const { lines } = await run(t, { windowMs: 500 }); block(150); await nap(600); assert.ok(lines.length >= 1);
});
test('FRZ-T6 §1 the figure starts again with each window; a quiet one says nothing', async (t) => {
  const { lines } = await run(t, { windowMs: 700, limitMs: 400 }); block(500); await nap(2400); // 400: a busy machine is no block
  assert.equal(lines.length, 1, lines.join(' / '));
});
// The collector runs on a timer of the same 30 s, started right after this one: its block comes in the very pass that
// ends the window, before the tool's first tick after a reset.
test('FRZ-T6 §2 a block by a timer of the same length, right after the window ends, is told', async (t) => {
  const { lines } = await run(t, { windowMs: 500 }); const same = (await load())({ windowMs: 500, limitMs: 200, log: (l) => lines.push('B ' + l) }); t.after(same.stop);
  lines.length = 0; const job = setInterval(() => block(300), 500); t.after(() => clearInterval(job)); await nap(2200);
  assert.ok(lines.some((l) => l.startsWith('B ')), 'three blocks of 300 ms, and no line');
});
test('FRZ-T6 §1 stop() ends the lines', async (t) => {
  const { lines, lag } = await run(t, { windowMs: 800 }); block(300); await nap(30); lag.stop(); await nap(1000); assert.equal(lines.length, 0);
});
