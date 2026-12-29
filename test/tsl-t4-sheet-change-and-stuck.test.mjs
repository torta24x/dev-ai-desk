// TSL-T4 [sev:critical] Dev Desk T-0391: a sheet that changes after a match cannot keep the badge; a ticket that fails again and again asks the owner.
// Owner words (2026-12-29, verbatim): "If they match of what is expected as an output, we close saying the testing has been successful.
// If not, then we continue iterating until the expected output has been matched in that case."
// TSL-T4 s1 a reworded line after a full match: revision 2, open, the 6 old rows with their old text, the next round is 3, round 2 is refused.
// TSL-T4 s2 who may change the sheet: an agent may reword, add, not take a line out once a run exists; an owner may; two writes from one base.
// TSL-T4 s3 a retry with the same content writes nothing; null with runs is refused; null with no runs takes the sheet off.
// TSL-T4 s4 the rounds: the open one only, 3 while 2 is open is refused with 2 named; at most 10.
// TSL-T4 s5 stuck: false in rounds 1 to 3, true at the first n of round 4, kept by a sheet change, off by a full match (cleared), off after a reword, on again at a new n.
// Mutants: stuck starts at round 5 (s5) / cleared is not kept (s5) / an agent may take a line out (s2) / the sheet change opens no new round (s1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AGENT, AGENT2, L1, L2, L3, OWNER, SHEET, rig, refused } from './helpers/tsl-fixture.mjs';

const K = 'T-0001';
const reword = (list, n, text) => list.map((l) => (l.n === n ? { n, expected: text } : l));

test('TSL-T4 s1 reword after a full match: rev 2, open, no badge data, the 6 old rows keep their old text, the next round is 3, round 2 is refused', (t) => {
  const g = rig(t); g.makePics(); const key = g.example();
  g.round(key, 1, { 1: 'y', 2: 'n', 3: 'y' }); g.round(key, 2, { 1: 'y', 2: 'y', 3: 'y' }); assert.equal(g.need(key).state, 'matched');
  const NEW = 'Add with a name puts one row in the list and the count reads 5';
  g.store.update(key, { sheetBase: 1, fields: { expectedSheet: reword(SHEET, 2, NEW) } }, AGENT);
  const v = g.need(key); assert.deepEqual([v.state, v.sheetRev, v.matched, v.of, v.round], ['open', 2, 0, 3, 2], 'open at once; rows of the old sheet count for nothing');
  assert.equal(v.open, 3, 'the next round is 3'); assert.notEqual(v.state, 'matched');
  assert.equal(g.runs(key).length, 6, 'the rows stay'); assert.equal(g.runs(key)[4].expected, L2, 'with the text they had'); assert.equal(g.sheetOf(key)[1].expected, NEW);
  const last = g.get(key).history.filter((h) => h.action === 'sheet').at(-1); assert.equal(last.detail.rev, 2); assert.deepEqual(last.detail.was, SHEET, 'the old list is kept in the history');
  refused(g, key, () => g.add(key, [{ round: 2, item: 1, sheetRev: 2, actual: 'again', match: 'y', shot: g.shot(2, 1) }]), 'run_exists');
  refused(g, key, () => g.add(key, [{ round: 2, item: 2, sheetRev: 1, actual: 'old sheet', match: 'y', shot: g.shot(2, 2) }]), 'run_exists');
  refused(g, key, () => g.add(key, [{ round: 2, item: 2, sheetRev: 2, actual: 'new', match: 'y', shot: g.shot(2, 2) }]), 'run_exists', 'round 2 line 2 is recorded; a correction goes in the next round');
  const fresh = rig(t); fresh.makePics(); const k2 = fresh.example(); fresh.round(k2, 1, { 1: 'y', 2: 'y', 3: 'y' });
  fresh.store.update(k2, { sheetBase: 1, fields: { expectedSheet: reword(SHEET, 2, NEW) } }, AGENT);
  refused(fresh, k2, () => fresh.add(k2, [{ round: 1, item: 1, sheetRev: 2, actual: 'x', match: 'y', shot: fresh.shot(1, 1) }]), 'run_exists');
  refused(fresh, k2, () => fresh.add(k2, [{ round: 3, item: 1, sheetRev: 2, actual: 'x', match: 'y', shot: fresh.shot(3, 1) }]), 'bad_round', 'round 3 is not open; round 2 is');
  fresh.round(k2, 2, { 1: 'y', 2: 'y', 3: 'y' }); assert.deepEqual([fresh.need(k2).state, fresh.need(k2).round, fresh.need(k2).sheetRev], ['matched', 2, 2], 'a full new round on the new sheet matches again');
});

test('TSL-T4 s1 (mutant: a sheet change opens no new round) after a half round, a reworded sheet starts the next round, and a round never holds two sheets', (t) => {
  const g = rig(t); g.makePics(); const key = g.example();
  g.round(key, 1, { 1: 'y', 2: 'y' }); g.store.update(key, { sheetBase: 1, fields: { expectedSheet: reword(SHEET, 3, 'Add with no name shows the words Name is needed') } }, AGENT);
  assert.equal(g.need(key).open, 2); assert.equal(g.need(key).state, 'open');
  refused(g, key, () => g.add(key, [{ round: 1, item: 3, sheetRev: 2, actual: 'x', match: 'y', shot: g.shot(1, 3) }]), 'bad_round', 'round 1 is not open; round 2 is');
  g.round(key, 2, { 1: 'y', 2: 'y', 3: 'y' }); assert.deepEqual([g.need(key).state, g.need(key).round], ['matched', 2]);
  assert.deepEqual(g.runs(key).filter((r) => r.round === 1).map((r) => r.sheetRev), [1, 1]); assert.deepEqual(g.runs(key).filter((r) => r.round === 2).map((r) => r.sheetRev), [2, 2, 2]);
});

test('TSL-T4 s2 (mutant: an agent may take a line out) an agent cannot take a line out once a run exists, an owner can; an agent may add and reword', (t) => {
  const g = rig(t); g.makePics(); const key = g.example(); g.round(key, 1, { 1: 'y', 2: 'n' });
  refused(g, key, () => g.store.update(key, { sheetBase: 1, fields: { expectedSheet: SHEET.slice(0, 2) } }, AGENT), 'owner_only', `only an owner takes a line out once a run exists, not ${AGENT}`, 'Owner takes lines out');
  refused(g, key, () => g.store.update(key, { sheetBase: 1, fields: { expectedSheet: [SHEET[0], SHEET[2]] } }, AGENT2), 'owner_only', undefined, 'Owner takes lines out'); // the failing line itself
  g.store.update(key, { sheetBase: 1, fields: { expectedSheet: [...reword(SHEET, 1, 'The Add button stands at the right of the filter'), { n: 4, expected: 'A fourth line the agent adds' }] } }, AGENT);
  assert.deepEqual([g.need(key).sheetRev, g.need(key).of], [2, 4], 'reword and add are allowed to an agent'); assert.equal(g.runs(key).length, 2);
  g.store.update(key, { sheetBase: 2, fields: { expectedSheet: g.sheetOf(key).filter((l) => l.n !== 2) } }, OWNER);
  assert.deepEqual([g.need(key).sheetRev, g.need(key).of, g.need(key).state], [3, 3, 'open'], 'an owner takes line 2 (the failing one) out'); assert.equal(g.runs(key).length, 2, 'its row stays');
  const before = rig(t); before.ticket(); before.sheet(K); before.sheet(K, SHEET.slice(0, 2));
  assert.equal(before.need(K).of, 2, 'with no run, an agent may take a line out');
});

test('TSL-T4 s2 two writes from one base: the second is stale_sheet and the first stands', (t) => {
  const g = rig(t); const key = g.example();
  const first = reword(SHEET, 1, 'The Add button stands left of the filter'); const second = reword(SHEET, 1, 'The Add button stands under the filter');
  g.store.update(key, { sheetBase: 1, fields: { expectedSheet: first } }, AGENT);
  refused(g, key, () => g.store.update(key, { sheetBase: 1, fields: { expectedSheet: second } }, AGENT2), 'stale_sheet', `${key}'s sheet changed since you read it; read it and make the change again`, 'Sheet changed, reload');
  assert.deepEqual(g.sheetOf(key), first); assert.equal(g.need(key).sheetRev, 2);
  refused(g, key, () => g.store.update(key, { sheetBase: 0, fields: { expectedSheet: second } }, AGENT), 'stale_sheet');
});

test('TSL-T4 s3 the same content again writes nothing: same revision, same history, same time', (t) => {
  const g = rig(t); const key = g.example(); const before = JSON.stringify(g.get(key));
  const again = g.store.update(key, { sheetBase: 0, fields: { expectedSheet: JSON.parse(JSON.stringify(SHEET)) } }, AGENT2);
  assert.equal(again.key, key); assert.equal(JSON.stringify(g.get(key)), before, 'a retry is safe, whatever base it names'); assert.equal(g.need(key).sheetRev, 1);
  g.store.update(key, { sheetBase: 1, fields: { expectedSheet: SHEET } }, AGENT); assert.equal(JSON.stringify(g.get(key)), before);
});

test('TSL-T4 s3 null: refused while runs exist, takes the sheet and verdict off when there are none, writes nothing with no sheet', (t) => {
  const g = rig(t); g.makePics(); const key = g.example(); g.round(key, 1, { 1: 'y' });
  refused(g, key, () => g.store.update(key, { sheetBase: 1, fields: { expectedSheet: null } }, OWNER), 'bad_value', 'fields.expectedSheet stays while runs exist', 'Runs exist');
  const h = rig(t); const k2 = h.example(); h.store.update(k2, { sheetBase: 1, fields: { expectedSheet: null } }, AGENT);
  assert.equal(h.sheetOf(k2), undefined); assert.equal(h.verdict(k2), undefined); assert.equal(h.runs(k2).length, 0);
  const none = rig(t); const k3 = none.ticket(); const before = JSON.stringify(none.get(k3)); none.store.update(k3, { sheetBase: 0, fields: { expectedSheet: null } }, AGENT);
  assert.equal(JSON.stringify(none.get(k3)), before, 'no sheet: nothing is written');
  h.store.update(k2, { sheetBase: 0, fields: { expectedSheet: SHEET } }, AGENT); assert.equal(h.need(k2).sheetRev, 1, 'a sheet taken off starts again at revision 1');
});

test('TSL-T4 s4 round 3 while 2 is open names round 2; at most 10 rounds', (t) => {
  const g = rig(t); g.makePics(); const key = g.example(); g.round(key, 1, { 1: 'y', 2: 'n', 3: 'y' }); g.round(key, 2, { 1: 'y' });
  refused(g, key, () => g.add(key, [{ round: 3, item: 1, sheetRev: 1, actual: 'x', match: 'n' }]), 'bad_round', 'round 3 is not open; round 2 is', 'Not the open round');
  const h = rig(t); h.makePics(); const k2 = h.ticket(); h.sheet(k2, [{ n: 1, expected: 'One line only' }]);
  for (let r = 1; r <= 10; r++) h.round(k2, r, { 1: r === 10 ? 'y' : 'n' });
  assert.equal(h.runs(k2).length, 10); assert.equal(h.need(k2).state, 'matched', 'round 10 may match');
  refused(h, k2, () => h.add(k2, [{ round: 11, item: 1, sheetRev: 1, actual: 'x', match: 'n' }]), 'bad_round', 'at most 10 rounds; split the work into a new ticket');
});

test('TSL-T4 s5 stuck (mutant: starts at round 5; mutant: cleared is not kept): rounds 1 to 3 no, round 4 yes, kept by a sheet change, off by a match, off after a reword, on at a new n', (t) => {
  const g = rig(t); g.makePics(); const key = g.ticket(); const TWO = [{ n: 1, expected: 'Line one reads as agreed' }, { n: 2, expected: 'Line two reads as agreed' }]; g.sheet(key, TWO);
  const stuck = () => g.need(key).stuck; const failing = (r) => g.round(key, r, { 1: 'n', 2: 'y' });
  for (const r of [1, 2, 3]) { failing(r); assert.equal(stuck(), false, `an n in round ${r} does not ask the owner`); }
  g.round(key, 4, { 2: 'y' }); assert.equal(stuck(), false, 'no n in round 4 yet'); g.round(key, 4, { 1: 'n' }); assert.equal(stuck(), true, 'the first n of round 4');
  assert.equal(g.need(key).state, 'mismatch');
  g.store.update(key, { sheetBase: 1, fields: { expectedSheet: reword(TWO, 2, 'Line two now reads as the owner agreed') } }, AGENT);
  assert.equal(g.need(key).state, 'open'); assert.equal(stuck(), true, 'a sheet change clears nothing');
  g.round(key, 5, { 1: 'y', 2: 'y' }); assert.deepEqual([g.need(key).state, stuck(), g.need(key).cleared], ['matched', false, 5], 'a full match clears the rounds up to it');
  g.store.update(key, { sheetBase: 2, fields: { expectedSheet: reword(g.sheetOf(key), 1, 'Line one now reads as the owner agreed') } }, AGENT);
  assert.deepEqual([g.need(key).state, stuck(), g.need(key).cleared], ['open', false, 5], 'a reword after the match does not ask for a fault that was fixed');
  g.round(key, 6, { 1: 'n', 2: 'y' }); assert.equal(stuck(), true, 'a new n in round 6');
  g.round(key, 7, { 1: 'y', 2: 'y' }); assert.equal(stuck(), false); assert.equal(g.need(key).cleared, 7);
});

test('TSL-T4 s5 an n with a sheet that is reworded in round 4 or later, with no later match, stays stuck; a ticket below round 4 never is', (t) => {
  const g = rig(t); g.makePics(); const key = g.ticket(); g.sheet(key, [{ n: 1, expected: 'Only line of the sheet' }]);
  for (let r = 1; r <= 3; r++) g.round(key, r, { 1: 'n' });
  g.store.update(key, { sheetBase: 1, fields: { expectedSheet: [{ n: 1, expected: 'Only line, said another way' }] } }, AGENT); assert.equal(g.need(key).stuck, false);
  g.round(key, 4, { 1: 'n' }); assert.equal(g.need(key).stuck, true);
  for (let r = 5; r <= 6; r++) { g.store.update(key, { sheetBase: g.need(key).sheetRev, fields: { expectedSheet: [{ n: 1, expected: `Only line, said again ${r}` }] } }, AGENT); assert.equal(g.need(key).stuck, true, `reworded in round ${r - 1}`); g.round(key, r, { 1: 'n' }); }
});
