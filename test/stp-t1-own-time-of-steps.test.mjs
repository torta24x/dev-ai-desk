// STP-T1 [sev:med] Dev Desk T-0245: stepsOf gives each named step its own time inside one stop of the main thread.
// Owner words: none (a session finding).
// A mark is [name, start, end]; marks come in the order of their end, so a child stands before its parent.
// §1 a child is taken off its parent · §2 two children, and a child of a child · §3 one name many times is one sum
// §4 the same stretch noted twice is told once · §5 a mark that began before the stop is dropped · §6 longest first
// §7 the longest dropped mark that still ran inside the stop is told apart, with its time inside the stop only
import { test } from 'node:test';
import assert from 'node:assert/strict';

const stepsOf = async (marks, from = 0) => { const f = (await import('../src/loop-lag.mjs')).stepsOf; assert.equal(typeof f, 'function', 'src/loop-lag.mjs exports stepsOf'); return f(marks, from); };

test('STP-T1 §1 a child inside a parent: each has its own time only', async () => {
  assert.deepEqual(await stepsOf([['gzip', 130, 210], ['send', 100, 230]], 100), [['gzip', 80], ['send', 50]]);
});
test('STP-T1 §2 two children, then a child of a child', async () => {
  assert.deepEqual(await stepsOf([['one', 10, 30], ['two', 40, 70], ['all', 0, 100]]), [['all', 50], ['two', 30], ['one', 20]]);
  assert.deepEqual(await stepsOf([['low', 20, 25], ['mid', 10, 50], ['top', 0, 100]]), [['top', 60], ['mid', 35], ['low', 5]], 'the low one is taken off the mid one, not off the top one again');
});
test('STP-T1 §2 steps side by side take nothing off each other', async () => {
  assert.deepEqual(await stepsOf([['a', 0, 60], ['b', 60, 100]]), [['a', 60], ['b', 40]]);
});
test('STP-T1 §3 one name many times is one sum', async () => {
  assert.deepEqual(await stepsOf([['page', 0, 30], ['sort', 30, 70], ['page', 70, 100]]), [['page', 60], ['sort', 40]]);
});
test('STP-T1 §4 the same stretch noted twice is told once', async () => {
  assert.deepEqual(await stepsOf([['last part', 5, 135], ['last part', 5, 135]]), [['last part', 130]]);
});
test('STP-T1 §5 a mark that began before the stop is dropped: it held a wait', async () => {
  assert.deepEqual(await stepsOf([['collect sweep', 60, 200], ['send', 200, 240]], 100), [['send', 40]]);
  assert.deepEqual(await stepsOf([['send', 100, 140]], 100), [['send', 40]], 'one that began with the stop stays');
});
test('STP-T1 §7 the longest dropped mark, its time inside the stop only; none is null', async () => {
  const { waitedIn } = await import('../src/loop-lag.mjs'); assert.equal(typeof waitedIn, 'function', 'src/loop-lag.mjs exports waitedIn');
  assert.deepEqual(waitedIn([['collect sweep', 60, 131], ['send', 131, 190]], 100, 200), ['collect sweep', 31], 'not the 71 of the whole mark');
  assert.deepEqual(waitedIn([['collect inbox', 10, 120], ['collect sweep', 90, 150]], 100, 200), ['collect sweep', 50], 'the longest inside the stop, not the longest of all');
  assert.deepEqual(waitedIn([['collect sweep', 60, 260]], 100, 200), ['collect sweep', 100], 'never past the end of the stop');
  assert.equal(waitedIn([['send', 100, 140]], 100, 200), null, 'one that began with the stop is a step'); assert.equal(waitedIn([['collect sweep', 60, 100]], 100, 200), null, 'it ended before the stop');
  assert.equal(waitedIn([], 100, 200), null);
});
test('STP-T1 §6 longest first; no mark, no step', async () => {
  assert.deepEqual((await stepsOf([['a', 0, 10], ['b', 10, 60], ['c', 60, 90]])).map(([name]) => name), ['b', 'c', 'a']);
  assert.deepEqual(await stepsOf([]), []);
});
