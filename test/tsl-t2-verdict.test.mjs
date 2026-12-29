// TSL-T2 [sev:high] Dev Desk T-0391: the one verdict, made by the desk in the same write as the rows.
// Owner words (2026-12-29, verbatim): "make a documentation of before and after implementation. If they match of what is expected
// as an output, we close saying the testing has been successful. If not, then we continue iterating until the expected output
// has been matched in that case."
// TSL-T2 s1 the example ticket through the store, step by step: open, mismatch at once, matched only when one round holds every line.
// TSL-T2 s2 (mutant: matched counts y over all rounds) lines that were y in an older round do not count in the newest one.
// TSL-T2 s3 each row keeps the expected text of its moment, the user and the time; the history has the two actions and no free text.
// TSL-T2 s4 (R7) the verdict names the round that is open; one call may end a round and start the next, in order.
// TSL-T2 s5 verdictOf and adds() alone: the same words, and (R1) the badge is counted again: mutant adds() always true.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AGENT, L1, L2, L3, OWNER, SHEET, rig } from './helpers/tsl-fixture.mjs';

const K = 'T-0001';
const shape = (v) => ({ state: v.state, round: v.round, matched: v.matched, of: v.of, sheetRev: v.sheetRev, stuck: v.stuck });
const pic = (g, round, item) => g.shot(round, item);

test('TSL-T2 s1 the example: sheet -> open; item 2 n -> mismatch at once; round 1 full -> mismatch 2 of 3; round 2 -> matched 3 of 3', (t) => {
  const g = rig(t); g.makePics(); const key = g.ticket();
  assert.equal(g.verdict(key), undefined, 'no sheet, no verdict');
  g.sheet(key);
  assert.deepEqual(shape(g.need(key)), { state: 'open', round: 0, matched: 0, of: 3, sheetRev: 1, stuck: false });
  assert.deepEqual(g.sheetOf(key), SHEET, 'stored in the order sent');
  g.round(key, 1, { 1: 'y' }); assert.deepEqual(shape(g.need(key)), { state: 'open', round: 1, matched: 1, of: 3, sheetRev: 1, stuck: false });
  g.round(key, 1, { 2: 'n' }); assert.deepEqual(shape(g.need(key)), { state: 'mismatch', round: 1, matched: 1, of: 3, sheetRev: 1, stuck: false }, 'a first n shows at once');
  g.round(key, 1, { 3: 'y' }); assert.deepEqual(shape(g.need(key)), { state: 'mismatch', round: 1, matched: 2, of: 3, sheetRev: 1, stuck: false }, 'round 1 full: 2 of 3');
  g.round(key, 2, { 1: 'y', 2: 'y' }); assert.deepEqual(shape(g.need(key)), { state: 'open', round: 2, matched: 2, of: 3, sheetRev: 1, stuck: false }, 'round 2 half done: open, not matched');
  assert.notEqual(g.need(key).state, 'matched');
  g.round(key, 2, { 3: 'y' }); assert.deepEqual(shape(g.need(key)), { state: 'matched', round: 2, matched: 3, of: 3, sheetRev: 1, stuck: false });
  assert.equal(g.need(key).cleared, 2); assert.equal(g.runs(key).length, 6);
  assert.deepEqual(g.runs(key).map((r) => [r.round, r.item, r.match]), [[1, 1, 'y'], [1, 2, 'n'], [1, 3, 'y'], [2, 1, 'y'], [2, 2, 'y'], [2, 3, 'y']], 'oldest first');
});

test('TSL-T2 s2 (mutant: matched counts y over all rounds) round 2 with only line 2 as y, lines 1 and 3 y in round 1: open, 1 of 3, never matched', (t) => {
  const g = rig(t); g.makePics(); const key = g.example();
  g.round(key, 1, { 1: 'y', 2: 'n', 3: 'y' });
  g.round(key, 2, { 2: 'y' });
  assert.deepEqual(shape(g.need(key)), { state: 'open', round: 2, matched: 1, of: 3, sheetRev: 1, stuck: false });
  assert.notEqual(g.need(key).state, 'matched');
  g.round(key, 2, { 1: 'n' }); assert.deepEqual([g.need(key).state, g.need(key).matched], ['mismatch', 1], 'a fix that breaks line 1 shows');
  g.round(key, 2, { 3: 'y' }); assert.deepEqual([g.need(key).state, g.need(key).matched], ['mismatch', 2]);
});

test('TSL-T2 s2 a full round of y with one n is not matched; all y of one round is matched at once, in round 1 too', (t) => {
  const g = rig(t); g.makePics(); const a = g.example(); const b = g.example();
  g.round(a, 1, { 1: 'y', 2: 'y', 3: 'n' }); assert.equal(g.need(a).state, 'mismatch'); assert.equal(g.need(a).matched, 2);
  g.round(b, 1, { 1: 'y', 2: 'y', 3: 'y' }); assert.deepEqual(shape(g.need(b)), { state: 'matched', round: 1, matched: 3, of: 3, sheetRev: 1, stuck: false });
});

test('TSL-T2 s3 each row keeps the expected text of its moment, who wrote it and when; the history says sheet and runs, with no free text', (t) => {
  const g = rig(t); g.makePics(); const key = g.example(); const before = g.get(key).updatedAt;
  g.round(key, 1, { 1: 'y', 2: 'n' }, AGENT); g.round(key, 1, { 3: 'y' }, OWNER);
  const runs = g.runs(key);
  assert.deepEqual(runs.map((r) => r.expected), [L1, L2, L3]); assert.deepEqual(runs.map((r) => r.by), [AGENT, AGENT, OWNER]);
  for (const r of runs) { assert.ok(!Number.isNaN(Date.parse(r.at)), 'a time'); assert.deepEqual(Object.keys(r).sort(), ['actual', 'at', 'by', 'expected', 'item', 'match', 'round', 'sheetRev', ...('shot' in r ? ['shot'] : [])].sort()); }
  assert.equal(runs[1].shot, pic(g, 1, 2)); assert.ok(g.get(key).updatedAt > before, 'the ticket moved forward');
  const acts = g.get(key).history.map((h) => h.action); assert.deepEqual(acts.filter((a) => a !== 'created'), ['sheet', 'runs', 'runs']);
  assert.ok(!acts.includes('updated'), 'never an "updated" entry: the auto-move reads those as a person\'s edit');
  const [sheetLog, runsLog] = g.get(key).history.filter((h) => ['sheet', 'runs'].includes(h.action));
  assert.deepEqual(sheetLog.detail, { rev: 1, lines: 3, was: null }); assert.deepEqual(runsLog.detail, { rows: [{ round: 1, item: 1, match: 'y' }, { round: 1, item: 2, match: 'n' }] });
  assert.doesNotMatch(JSON.stringify(g.get(key).history.filter((h) => h.action === 'runs')), /seen|expected|png/, 'no free text in the history');
});

test('TSL-T2 s3 the verdict time stays while the state stays, and moves with the state', async (t) => {
  const g = rig(t); g.makePics(); const key = g.example(); const t0 = g.need(key).at;
  await new Promise((r) => setTimeout(r, 15)); g.round(key, 1, { 1: 'y' }); assert.equal(g.need(key).state, 'open'); assert.equal(g.need(key).at, t0, 'open stays open: same time');
  await new Promise((r) => setTimeout(r, 15)); g.round(key, 1, { 2: 'n' }); assert.equal(g.need(key).state, 'mismatch'); assert.ok(g.need(key).at > t0, 'a new state has a new time');
});

test('TSL-T2 s4 (R7) the verdict names the round that is open; one call may end round 1 and start round 2, in order', (t) => {
  const g = rig(t); g.makePics(); const key = g.example(); assert.equal(g.need(key).open, 1);
  g.round(key, 1, { 1: 'y', 2: 'n' }); assert.equal(g.need(key).open, 1, 'round 1 is not full');
  const rev = 1; const r = (round, item, match) => ({ round, item, sheetRev: rev, actual: `r${round} ${item}`, match, ...(match === 'y' ? { shot: pic(g, round, item) } : {}) });
  g.add(key, [r(1, 3, 'y'), r(2, 1, 'y')]); assert.equal(g.runs(key).length, 4); assert.equal(g.need(key).round, 2); assert.equal(g.need(key).open, 2);
  g.round(key, 2, { 2: 'y', 3: 'y' }); assert.equal(g.need(key).state, 'matched'); assert.equal(g.need(key).open, 3, 'a full round: the next one is open');
  const h = rig(t); h.makePics(); const k2 = h.example(); // wrong order inside one call: round 2 first, then round 1
  assert.throws(() => h.add(k2, [r(2, 1, 'y'), r(1, 1, 'y')]), (e) => e.code === 'bad_round' && /round 2 is not open; round 1 is/.test(e.message));
  assert.equal(h.runs(k2).length, 0, 'all or nothing');
});

test('TSL-T2 s5 verdictOf alone on the example: the same states, the time kept for a kept state', async () => {
  const { verdictOf } = await import('../src/test-loop.mjs');
  const run = (round, item, match, rev = 1) => ({ round, item, sheetRev: rev, expected: SHEET[item - 1].expected, actual: `seen ${item}`, match, ...(match === 'y' ? { shot: `/p/r${round}-${item}.png` } : {}), by: AGENT, at: 'x' });
  let v = verdictOf(SHEET, [], 1, null, 't0'); assert.deepEqual({ ...v }, { state: 'open', round: 0, open: 1, matched: 0, of: 3, sheetRev: 1, stuck: false, cleared: 0, at: 't0' });
  const runs = [run(1, 1, 'y'), run(1, 2, 'n'), run(1, 3, 'y')];
  v = verdictOf(SHEET, runs, 1, v, 't1'); assert.deepEqual([v.state, v.matched, v.at, v.open], ['mismatch', 2, 't1', 2]);
  v = verdictOf(SHEET, runs, 1, v, 't2'); assert.equal(v.at, 't1', 'same state: the earlier time');
  const more = [...runs, run(2, 1, 'y'), run(2, 2, 'y'), run(2, 3, 'y')];
  v = verdictOf(SHEET, more, 1, v, 't3'); assert.deepEqual([v.state, v.round, v.matched, v.cleared, v.at], ['matched', 2, 3, 2, 't3']);
  v = verdictOf(SHEET, more, 2, v, 't4'); assert.deepEqual([v.state, v.matched, v.cleared], ['open', 0, 2], 'rows of an older sheet do not count; cleared stays');
  const noShot = [{ ...run(1, 1, 'y'), shot: undefined }, run(1, 2, 'y'), run(1, 3, 'y')];
  assert.notEqual(verdictOf(SHEET, noShot, 1, null, 't').state, 'matched', 'a y with no picture does not count');
  assert.equal(verdictOf(SHEET, [{ ...run(1, 1, 'y'), actual: '  ' }, run(1, 2, 'y'), run(1, 3, 'y')], 1, null, 't').state === 'matched', false, 'a y with a blank seen text does not count');
});

test('TSL-T2 s5 (R1, mutant: adds() always true) the badge is counted again: only a verdict that adds up counts', async () => {
  const { adds } = await import('../src/test-loop.mjs'); const { verdictOf } = await import('../src/test-loop.mjs');
  const run = (round, item, match, over = {}) => ({ round, item, sheetRev: 1, expected: SHEET[item - 1].expected, actual: `seen ${item}`, match, shot: `/p/r${round}-${item}.png`, by: AGENT, at: 'x', ...over });
  const full = [run(2, 1, 'y'), run(2, 2, 'y'), run(2, 3, 'y')]; const verdict = verdictOf(SHEET, full, 1, null, 't');
  assert.equal(verdict.state, 'matched'); assert.equal(adds(SHEET, full, verdict), true);
  assert.equal(adds(SHEET, full, { ...verdict, state: 'mismatch' }), false, 'a verdict that does not say matched');
  assert.equal(adds(SHEET, full, { ...verdict, state: 'matched', round: 3 }), false, 'a typed matched verdict of a round with no rows');
  assert.equal(adds(SHEET, [], { ...verdict, state: 'matched' }), false, 'a typed matched verdict with no rows at all');
  assert.equal(adds(SHEET, full, { ...verdict, sheetRev: 2 }), false, 'rows of another sheet revision');
  assert.equal(adds([{ n: 1, expected: 'Reworded line' }, SHEET[1], SHEET[2]], full, verdict), false, 'a reworded line with old rows and the old revision');
  assert.equal(adds(SHEET, full.slice(0, 2), verdict), false, 'a line with no row');
  assert.equal(adds(SHEET, [full[0], full[1], run(2, 3, 'n')], verdict), false, 'a line whose row is an n');
  assert.equal(adds(SHEET, [full[0], full[1], run(2, 3, 'y', { shot: undefined })], verdict), false, 'a y with no picture');
  assert.equal(adds(SHEET, [full[0], full[1], run(2, 3, 'y', { actual: '' })], verdict), false, 'a y with no seen text');
  assert.equal(adds(SHEET, [full[0], full[1], run(2, 3, 'y', { expected: 'Another text' })], verdict), false, 'the row holds other text than the line of now');
  for (const bad of [null, undefined, 'matched', [], { state: 'matched' }]) assert.equal(adds(SHEET, full, bad), false, JSON.stringify(bad));
  assert.equal(adds(null, full, verdict), false); assert.equal(adds(SHEET, 'runs', verdict), false);
});
