// STP-T5 [sev:high] Dev Desk T-0245: a collector round tells its parts to the note it is given, and gives the same result.
// Owner words: none (a session finding). Lead's rule: a stale value is worse than a pause.
// §1 the five phases, the last part and the checkpoint are told, with fixed names and true times
// §2 the answer and every row of the three tables are the same with a note and without, in a first and in a quiet round
// §3 collector.mjs does not import the marks: it is copied to another machine as one of a few named files
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { world, newCollector, same, rowsOf, said, NOW, S, HOUR, P1 } from './helpers/pse-fixture.mjs';

const NAMES = ['checkpoint', 'collect inbox', 'collect proc', 'collect store', 'collect sweep', 'collect tickets', 'last part'];

test('STP-T5 §1 a round tells its seven parts, each with its start and end', async (t) => {
  const w = await world(t), seen = [], from = performance.now(); await w.collectNew({ note: (...a) => { seen.push(a); } }); const to = performance.now();
  assert.deepEqual([...new Set(seen.map(([name]) => name))].sort(), NAMES);
  for (const [name, a, b, ...more] of seen) { assert.ok(a >= from && b >= a && b <= to, `${name}: ${a} to ${b}, the round was ${from} to ${to}`); assert.deepEqual(more, []); }
  const last = seen.filter(([name]) => name === 'last part'), log = seen.filter(([name]) => name === 'checkpoint'); assert.equal(last.length, 1); assert.equal(log.length, 1); assert.ok(log[0][1] >= last[0][2], 'the checkpoint comes after the last part');
});
test('STP-T5 §2 the same answer and the same rows with a note and without', async (t) => {
  const w = await world(t), plain = await newCollector(); const bare = ({ ms, ...r }) => JSON.parse(JSON.stringify(r).replaceAll('inbox-old', 'inbox').replaceAll('inbox-new', 'inbox'));
  for (const label of ['first', 'quiet', 'grown']) {
    if (label === 'grown') w.add(P1, [said('m9', NOW - HOUR, { text: 'one more', input: 77 })], w.now - S);
    let told = 0; const a = await plain.collect(w.opts(0)), b = await w.collectNew({ note: () => { told++; } }); assert.ok(told >= NAMES.length, `${label}: the note was called`);
    same(`${label}: collect()`, bare(a), bare(b)); for (const table of ['flow_agent', 'flow_task', 'flow_snapshot']) same(`${label}: ${table}`, rowsOf(w.dbs[0], table), rowsOf(w.dbs[1], table));
    assert.ok(rowsOf(w.dbs[1], 'flow_agent').length >= 9, 'the tree is really read'); w.now += 30 * S;
  }
});
test('STP-T5 §3 collector.mjs does not import the marks, and takes a note', () => {
  const text = readFileSync(new URL('../src/collector.mjs', import.meta.url), 'utf8'); assert.doesNotMatch(text, /stop-marks/); assert.match(text, /\bnote = null\b/);
});
