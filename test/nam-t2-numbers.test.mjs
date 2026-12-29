// NAM-T2 [sev:high] Dev Desk T-0389 (D13): the number of an agent is per ticket and per letter, given in the order the agents started.
// Owner words (12-29, verbatim): "In the whole graph system where we're doing the agents definition, let's have them named. So a reviewer will
// have its own name, right? But have an initial. So R is for review, D for development, T is for testing, something of that sort,
// and have a generic name to them, agent, so that it is very clearly understandable."
// Real collect() over made-up chat files (test/fixtures/nam/tree.mjs). Ids run against the order of the starts on purpose.
// NAM-T2 s1 the sheet lines 1 to 4 · s2 equal start: by id · s3 D1 in two tickets · s4 the ticket of the words, not the team's
// NAM-T2 s5 words that name no role, a ticket the board does not know, and plans r1, r3, r4 are P1 to P3, not rounds
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tree, needNames, namesOf, tableRows, mac, macFile, NOW } from './helpers/nam-kit.mjs';
import { ROWS, EXPECT, NO_NAME, TICKET_OF, T0 } from './fixtures/nam/tree.mjs';

test('NAM-T2 s1 sheet lines 1 to 4: W1 P1 C1 X1, D1 D2 D3 by start and D10 for the rework, T1 to T7, R1 to R4', async (t) => {
  const w = await tree(t); needNames(w); const got = namesOf(w);
  for (const [id, name] of Object.entries(EXPECT)) assert.equal(got.get(id), name, `${id} (${ROWS.find((r) => r[0] === id)[1]})`);
  assert.deepEqual([got.get('zr1'), got.get('zq1'), got.get('zq2'), got.get('zc1')], ['W1', 'P1', 'C1', 'X1'], 'line 1');
  assert.deepEqual(['zb9', 'zb5', 'zb1'].map((i) => got.get(i)), ['D1', 'D2', 'D3'], 'line 2: three builds 30 ms apart, ids run the other way');
  assert.equal(got.get('zw1'), 'D10', 'line 2: the rework is the tenth dev agent of the ticket');
  assert.deepEqual(['zt7', 'zt6', 'zt5', 'zt4', 'zt2', 'zt9', 'zu1'].map((i) => got.get(i)), ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'], 'line 3: six writers, then the runner');
  assert.deepEqual(['zv3', 'zv2', 'zv1', 'zf1'].map((i) => got.get(i)), ['R1', 'R2', 'R3', 'R4'], 'line 4: three reviews, then the final');
  assert.equal(tableRows(w.dbs[1]).length, Object.keys(EXPECT).length, 'only the agents with a role are in the table');
});

test('NAM-T2 s2 equal start: the smaller id comes first, and the order of the ids alone is not the rule', async (t) => {
  const w = await tree(t); needNames(w); const got = namesOf(w);
  const a = ROWS.find((r) => r[0] === 'zt2'), b = ROWS.find((r) => r[0] === 'zt9'); assert.equal(a[2], b[2], 'the fixture holds a real equal start');
  assert.equal(got.get('zt2'), 'T5'); assert.equal(got.get('zt9'), 'T6');
  // the other pairs are not in id order: by id alone the three builds would read D1 = zb1
  assert.notEqual(got.get('zb1'), 'D1'); assert.equal(got.get('zb9'), 'D1');
  // and the same round again changes nothing
  await w.collectNew(); assert.equal(namesOf(w).get('zt2'), 'T5');
});

test('NAM-T2 s3 D1 in two tickets: the number is per ticket, and each row carries its ticket', async (t) => {
  const w = await tree(t); needNames(w); const names = w.nu.listNames(w.dbs[1]);
  assert.deepEqual([names.get('zb9')?.ticket, names.get('zb9')?.letter, names.get('zb9')?.n], ['T-0108', 'D', 1]);
  assert.deepEqual([names.get('zq3')?.ticket, names.get('zq3')?.letter, names.get('zq3')?.n], ['T-0326', 'D', 1]);
  assert.deepEqual([names.get('zp1')?.n, names.get('zq1')?.n], [1, 1], 'P1 in both tickets');
  for (const [id, n] of names) assert.equal(n.ticket, TICKET_OF(id), `${id}: the ticket is the one of the words`);
  assert.equal(names.get('zw1').role, 'rework'); assert.equal(names.get('zt7').role, 'test'); assert.equal(names.get('zu1').role, 'run');
});

test('NAM-T2 s4 the ticket of the words, not the team of the agent: a row of another machine', async (t) => {
  const w = await tree(t); needNames(w);
  // the machine file puts it in T-0108; its words say T-0326
  w.inbox('mac.json', macFile([mac('mx1', 'build T-0326: W2 words of another ticket', NOW - 3_600_000, { ticket: 'T-0108' })]), w.now); await w.collectNew();
  const names = w.nu.listNames(w.dbs[1]); const n = [...names].find(([, v]) => v.ticket === 'T-0326' && v.n === 2);
  assert.ok(n, 'the next free number of T-0326 is 2'); assert.equal(`${n[1].letter}${n[1].n}`, 'D2');
  assert.equal(names.get('zb9').n, 1, 'T-0108 is untouched'); assert.ok(![...names.values()].some((v) => v.ticket === 'T-0108' && v.letter === 'D' && v.n === 11), 'no D11 in T-0108');
});

test('NAM-T2 s5 no name for words that name no role or no known ticket; rounds are not numbers', async (t) => {
  const w = await tree(t); needNames(w); const got = namesOf(w);
  for (const id of NO_NAME) assert.equal(got.has(id), false, `${id}: ${ROWS.find((r) => r[0] === id)[1]}`);
  assert.equal(got.size, Object.keys(EXPECT).length, 'only the named ones: ops, explore, run T-0248 r3b, build T-205, an unknown ticket and the lead are out');
  assert.deepEqual(['zp1', 'zp3', 'zp4'].map((i) => got.get(i)), ['P1', 'P2', 'P3'], 'plan r1, r3, r4 read P1, P2, P3');
  assert.ok(![...got.keys()].includes('55555555-zzzz-4bbb-8ccc-00000000aaaa'), 'a plain lead has no name');
  void T0;
});
