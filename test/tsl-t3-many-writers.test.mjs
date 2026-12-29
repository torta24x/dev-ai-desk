// TSL-T3 [sev:critical] Dev Desk T-0391: no run is lost when several testers write at the same moment.
// Owner words (2026-12-29, verbatim): "launch multiple windows of Playwright and test these things parallelly, and make a documentation
// of before and after implementation. If they match of what is expected as an output, we close saying the testing has been successful."
// R8 (check r1): both children must write DIFFERENT lines, else the second only repeats the first and a lost row is never seen.
// TSL-T3 s1 two child processes, each its own store on ONE file, 40 tickets of 6 lines: A adds lines 1 to 3, B lines 4 to 6, one call a row,
//   at one start time, in a tight loop: 6 rows on each ticket, none lost, the verdict right (matched 6 of 6, round 1).
// TSL-T3 s2 a sheet write and run writes from two processes at once keep both. s3 one good and one bad row: nothing stored.
// TSL-T3 s4 the same row twice: 200 and one row. s5 the same line with another text: run_exists, the first row stays.
// Mutants: testRuns = the new rows only (s1, s4) / the row is read before the transaction (s1: red in 3 of 3 runs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from '../src/store.mjs';
import { AGENT, AGENT2, CONFIG, cleanEnv, rig, refused } from './helpers/tsl-fixture.mjs';

const STORE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'store.mjs');
const SIX = Array.from({ length: 6 }, (_, i) => ({ n: i + 1, expected: `Line ${i + 1} of the made up lamp list reads as agreed` }));
const TICKETS = 40;

// The child: opens its own store on the shared file, waits for the start time, then adds its lines to every ticket, one call a row.
const CHILD = `
import { openStore } from ${JSON.stringify('file://' + STORE)};
const [file, who, lines, startAt, tickets, pics, config] = process.argv.slice(1);
const store = openStore(file, JSON.parse(config));
const items = lines.split(',').map(Number); const wait = Number(startAt);
while (Date.now() < wait) { /* one start time for both children */ }
let retried = 0, lost = 0;
for (let k = 1; k <= Number(tickets); k++) for (const item of items) {
  const row = { round: 1, item, sheetRev: 1, actual: 'seen by ' + who + ' on line ' + item, match: 'y', shot: pics + '/r1-' + item + '.png' };
  for (let tries = 0; ; tries++) {
    try { store.update('T-' + String(k).padStart(4, '0'), { addRuns: [row] }, who); break; }
    catch (e) { if (/locked|busy/i.test(e.message) && tries < 20) { retried++; continue; } lost++; console.error(who, k, item, e.code ?? '', e.message); break; }
  }
}
console.log(JSON.stringify({ who, retried, lost })); store.close();
`;

const child = (g, script, who, items, startAt, tickets = TICKETS) => new Promise((resolve) => {
  const p = spawn(process.execPath, ['--no-warnings', '--input-type=module', '-e', script, g.file, who, items.join(','), String(startAt), String(tickets), g.pics, JSON.stringify(CONFIG)],
    { env: cleanEnv() });
  let out = '', err = ''; p.stdout.on('data', (c) => (out += c)); p.stderr.on('data', (c) => (err += c));
  p.on('exit', (status) => resolve({ status, out, err }));
});

function many(t, n = TICKETS) {
  const g = rig(t); g.makePics(1, 6);
  for (let i = 0; i < n; i++) { const key = g.ticket({ name: `Lamp list ${i}` }); g.sheet(key, SIX); }
  return g;
}

test('TSL-T3 s1 two processes add different lines to 40 tickets at one start: 6 rows each, none lost, the verdict right', async (t) => {
  const g = many(t); const start = Date.now() + 600;
  const [a, b] = await Promise.all([child(g, CHILD, AGENT, [1, 2, 3], start), child(g, CHILD, AGENT2, [4, 5, 6], start)]);
  assert.equal(a.status, 0, a.err); assert.equal(b.status, 0, b.err);
  assert.deepEqual([JSON.parse(a.out).lost, JSON.parse(b.out).lost], [0, 0], `a write was refused for good: ${a.err}${b.err}`);
  const wrong = [];
  for (let k = 1; k <= TICKETS; k++) {
    const key = 'T-' + String(k).padStart(4, '0'); const runs = g.runs(key); const v = g.verdict(key);
    if (runs.length !== 6) wrong.push(`${key}: ${runs.length} rows`);
    else if (runs.map((r) => r.item).sort().join() !== '1,2,3,4,5,6') wrong.push(`${key}: items ${runs.map((r) => r.item)}`);
    else if (!v || v.state !== 'matched' || v.matched !== 6 || v.of !== 6 || v.round !== 1) wrong.push(`${key}: verdict ${JSON.stringify(v)}`);
    else if (new Set(runs.map((r) => r.by)).size !== 2) wrong.push(`${key}: not both writers`);
  }
  assert.equal(wrong.length, 0, `${wrong.length} tickets wrong:\n${wrong.slice(0, 10).join('\n')}`);
});

test('TSL-T3 s2 a sheet write from one process and run writes from another: the runs on the new sheet are kept, none is lost', async (t) => {
  const g = rig(t); g.makePics(2, 6); const key = g.ticket(); g.sheet(key, SIX.slice(0, 3));
  const other = openStore(g.file, CONFIG); t.after(() => other.close());
  other.update(key, { addRuns: [{ round: 1, item: 1, sheetRev: 1, actual: 'seen on rev 1', match: 'y', shot: g.shot(1, 1) }] }, AGENT2);
  g.store.update(key, { sheetBase: 1, fields: { expectedSheet: SIX } }, AGENT);
  assert.throws(() => other.update(key, { addRuns: [{ round: 2, item: 2, sheetRev: 1, actual: 'seen on rev 1', match: 'y', shot: g.shot(2, 2) }] }, AGENT2), (e) => e.code === 'stale_sheet', 'a run on the old sheet is refused');
  other.update(key, { addRuns: [{ round: 2, item: 2, sheetRev: 2, actual: 'seen on rev 2', match: 'y', shot: g.shot(2, 2) }] }, AGENT2);
  assert.deepEqual(g.runs(key).map((r) => [r.round, r.item, r.sheetRev]), [[1, 1, 1], [2, 2, 2]], 'both stay, each with its own sheet');
  assert.equal(g.need(key).sheetRev, 2); assert.equal(g.sheetOf(key).length, 6);
});

test('TSL-T3 s3 one good row and one bad row: nothing is stored, the good one is not kept either', (t) => {
  const g = rig(t); g.makePics(1, 6); const key = g.ticket(); g.sheet(key, SIX.slice(0, 3));
  const good = { round: 1, item: 1, sheetRev: 1, actual: 'seen it', match: 'y', shot: g.shot(1, 1) };
  refused(g, key, () => g.add(key, [good, { ...good, item: 2, match: 'maybe' }]), 'bad_value', 'addRuns row 2: match is y or n');
  assert.equal(g.runs(key).length, 0);
});

test('TSL-T3 s4 (mutant: testRuns = the new rows only) the same row twice: 200, one row; rows of earlier calls stay', (t) => {
  const g = rig(t); g.makePics(1, 6); const key = g.ticket(); g.sheet(key, SIX.slice(0, 3));
  const row = (item) => ({ round: 1, item, sheetRev: 1, actual: `seen line ${item}`, match: 'y', shot: g.shot(1, item) });
  g.add(key, [row(1)]); g.add(key, [row(2)]);
  const before = JSON.stringify(g.get(key)); const again = g.add(key, [row(1)]);
  assert.equal(again.key, key, 'the retry is answered with the ticket'); assert.equal(JSON.stringify(g.get(key)), before, 'the retry writes nothing: no row, no history, no time');
  assert.equal(g.runs(key).length, 2); g.add(key, [row(1), row(3)]); assert.deepEqual(g.runs(key).map((r) => r.item), [1, 2, 3], 'a retry beside a new row: the new row only is added');
  assert.deepEqual(g.runs(key).map((r) => r.actual), ['seen line 1', 'seen line 2', 'seen line 3'], 'the first rows are as they were');
});

test('TSL-T3 s5 (mutant: run_exists off, the later row wins) the same line again with another text or match: run_exists, the first row stays', (t) => {
  const g = rig(t); g.makePics(2, 6); const key = g.ticket(); g.sheet(key, SIX.slice(0, 3));
  const row = { round: 1, item: 1, sheetRev: 1, actual: 'seen that it fails', match: 'n' }; g.add(key, [row]);
  for (const other of [{ actual: 'seen that it works' }, { match: 'y', shot: g.shot(1, 1) }, { actual: 'seen that it fails', shot: g.shot(1, 1) }]) {
    refused(g, key, () => g.add(key, [{ ...row, ...other }]), 'run_exists', 'round 1 line 1 is recorded; a correction goes in the next round', 'Already recorded');
    assert.equal(g.runs(key)[0].match, 'n'); assert.equal(g.runs(key)[0].actual, 'seen that it fails');
  }
  assert.equal(g.need(key).state, 'mismatch', 'a later y could not take the n away');
  refused(g, key, () => g.add(key, [{ round: 1, item: 2, sheetRev: 1, actual: 'ok', match: 'y', shot: g.shot(1, 2) }, { ...row, match: 'y', shot: g.shot(1, 1) }]), 'run_exists');
  assert.equal(g.runs(key).length, 1, 'all or nothing');
});
