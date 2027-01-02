// TOP-T9 [sev:high] Dev Desk T-0449 slice 2: the null cases. The "I am" picker stays, and the page does what it did before slice 2, unless the desk has ONE possible person.
// Owner words (2027-01-02, verbatim): "I am (name). So as of now, we can remove that. We don't have to have that feature."
// Contract W1: a name only when me and viewer are falsy, config.owners is exactly 1 name, the persons list (GET /api/people users) is exactly 1 name, and they are equal. Every other case: null.
// Contract W1: /api/people is asked only when people is not known, me and viewer are absent, owners is 1 name, and no ask of this load failed; a failed ask (throw, slow, no JSON, no users array) is not asked again in this load.
// Contract W6 last note: "Desk with 2 owners, or 1 owner + 1 more person, or the owner is also on agents, or the people ask failed: picker shown, kept name kept, auto rule as today, 1 people ask at most. Answer with me or viewer: as today, 0 people asks."
// Contract W3: label shown at any draw that is not viewer and not sole; W4: chosen() false with the auto mark on a desk with a choice; DeskBoard.sole() null.
// Board fixtures carry me: null (local door). Each test: one case. The real page on the wheel of clk-page.mjs; asks kept by who-page.mjs.
// TOP-T9 s1 two owners · s2 owner plus person2 (kept stays; auto mark: chosen false; hand pick: mark dropped, chosen true) · s3 owner also on agents · s4 owners and people name different persons
// s5..s8 the people ask fails (throws, no JSON, no users array, never answers) · s9 me is a name · s10 viewer · s11 a later board with 2 owners on a sole desk.
// Mutants (each must turn it red): rule reads config.owners only; rule reads people only; people asked when me or viewer is there; `'me' in answer` as the test; a failed ask asked again; people ask outside the time limit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { whoPage } from './helpers/who-page.mjs';

const keep = (w) => assert.deepEqual(w.writes, [], 'no write to storage'); const shown = (w) => { assert.equal(w.label().hidden, false, 'the label is shown after the draw'); assert.equal(w.hiddenSets.at(-1), false, 'the last write to the flag shows it'); };
const none = (w) => { assert.equal(w.sole() ?? null, null, 'DeskBoard.sole() is null'); assert.equal(w.changes.n, 0, 'no change event'); assert.equal(w.page.errors.length, 0, `page errors: ${w.page.errors.map(String)}`); };

test('TOP-T9 s1 two owners: no people ask, picker shown, kept name kept, nothing written', async (t) => {
  const w = await whoPage(t, { storage: { 'desk-user': 'owner1' }, seed: { owners: ['owner1', 'owner2'], users: ['owner1', 'owner2'], known: ['owner1', 'owner2'], people: ['owner1'] } });
  await w.beat(2); assert.equal(w.count(/people/), 0, 'two owners: people are not asked'); shown(w); keep(w); none(w); assert.equal(w.me().value, 'owner1');
  assert.deepEqual(w.log.filter((a) => a.path === '/api/board').map((a) => a.user).filter((u) => u !== 'owner1'), [], 'every board read as the kept name');
});

const TWO = { owners: ['owner1'], users: ['owner1', 'person2'], known: ['owner1', 'person2'], people: ['owner1', 'person2'] };
test('TOP-T9 s2 one owner and person2: kept person2 stays person2, picker shown, 0 writes', async (t) => {
  const w = await whoPage(t, { storage: { 'desk-user': 'person2' }, seed: TWO });
  await w.beat(2); assert.equal(w.count(/board/) > 0, true); assert.deepEqual(w.log.filter((a) => a.path === '/api/board').map((a) => a.user), w.log.filter((a) => a.path === '/api/board').map(() => 'person2'), 'every board read as person2');
  assert.ok(w.count(/people/) <= 1, 'one people ask at most'); shown(w); keep(w); none(w); assert.equal(w.store('desk-user'), 'person2'); assert.equal(w.me().value, 'person2'); assert.ok(w.text().includes('Owner ticket') === false, 'the owner board is not read');
});
test('TOP-T9 s2 with the auto mark: chosen() is false (a name the page took on a desk with a choice)', async (t) => {
  const w = await whoPage(t, { storage: { 'desk-user': 'person2', 'desk-user-auto': '1' }, seed: TWO }); await w.beat(); shown(w); keep(w); none(w);
  assert.equal(w.mt.chosen(), false, 'chosen() false');
});
test('TOP-T9 s2 a hand pick on that desk: the mark is dropped, chosen() is true', async (t) => {
  const w = await whoPage(t, { storage: { 'desk-user': 'person2', 'desk-user-auto': '1' }, seed: TWO }); await w.beat();
  w.me().append(Object.assign(w.page.doc.createElement('option'), { value: 'owner1', textContent: 'owner1' })); // the person picks the other name in the list
  w.me().value = 'owner1'; w.page.b.fire(w.me(), 'change'); await w.page.wheel.settle();
  assert.equal(w.store('desk-user'), 'owner1'); assert.equal(w.store('desk-user-auto'), null, 'the auto mark is dropped'); assert.equal(w.mt.chosen(), true, 'chosen() true after a hand pick'); assert.equal(w.changes.n > 0, true, 'the page heard the hand pick'); shown(w); assert.equal(w.sole() ?? null, null);
});

test('TOP-T9 s3 the owner is also on agents (people come without him): picker shown, nothing written', async (t) => {
  const w = await whoPage(t, { storage: { 'desk-user': 'owner1' }, seed: { owners: ['owner1'], users: ['owner1'], agents: ['owner1'], known: ['owner1'], people: [] } });
  await w.beat(2); assert.equal(w.count(/people/), 1); shown(w); keep(w); none(w);
});

test('TOP-T9 s4 owners and people name different persons: picker shown, kept person stays', async (t) => {
  const w = await whoPage(t, { storage: { 'desk-user': 'person2' }, seed: { owners: ['owner1'], users: ['owner1', 'person2'], known: ['owner1', 'person2'], people: ['person2'] } });
  await w.beat(2); assert.equal(w.count(/people/), 1); assert.equal(w.me().value, 'person2'); shown(w); keep(w); none(w);
  assert.deepEqual(w.log.filter((a) => a.path === '/api/board').map((a) => a.user).filter((u) => u !== 'person2'), [], 'the boards are read as person2');
});

const FAIL = { owners: ['owner1'], users: ['owner1'], known: ['owner1', 'agent1'], people: ['owner1'] };
for (const [id, mode] of [['s5 the people ask throws', 'throw'], ['s6 the people answer is no JSON', 'text'], ['s7 the people answer has no users array', 'nousers']]) test(`TOP-T9 ${id}: board drawn as the kept name, picker shown, 1 ask over 2 more changed boards`, async (t) => {
  const w = await whoPage(t, { storage: { 'desk-user': 'agent1' }, seed: { ...FAIL, peopleMode: mode } });
  assert.ok(w.text().includes('Agent-only ticket'), 'the board is drawn as the kept name'); await w.beat(2); assert.equal(w.count(/people/), 1, 'one people ask only'); assert.ok(w.text().includes('Agent-only ticket rev2'), 'later boards are drawn');
  shown(w); keep(w); none(w); assert.equal(w.me().value, 'agent1'); assert.deepEqual(w.log.filter((a) => a.path === '/api/board').map((a) => a.user).filter((u) => u !== 'agent1'), []);
});
test('TOP-T9 s8 the people ask never answers: the read\'s time limit ends it, board drawn as the kept name, 1 ask over 2 more changed boards', async (t) => {
  const w = await whoPage(t, { storage: { 'desk-user': 'agent1' }, seed: { ...FAIL, peopleMode: 'hang' } });
  await w.page.wheel.pass(60_000); assert.ok(w.text().includes('Agent-only ticket'), 'the time limit ended the ask: the board is drawn'); await w.beat(2); assert.equal(w.count(/people/), 1, 'one people ask only');
  assert.ok(w.text().includes('Agent-only ticket rev2')); shown(w); keep(w); none(w); assert.equal(w.me().value, 'agent1');
});

test('TOP-T9 s9 the answer has me = a name (public door): no people ask, select disabled, label shown', async (t) => {
  const w = await whoPage(t, { storage: { 'desk-user': 'owner1' }, seed: { ...FAIL, me: 'owner1', known: ['owner1'] } });
  await w.beat(2); assert.equal(w.count(/people/), 0, 'me is there: 0 people asks'); assert.equal(w.me().disabled, true, 'select disabled'); shown(w); keep(w); none(w);
});
test('TOP-T9 s10 the answer has viewer (sign-in on): no people ask, label hidden (as today)', async (t) => {
  const w = await whoPage(t, { storage: { 'desk-user': 'owner1' }, seed: { ...FAIL, known: ['owner1'], me: 'viewer1', viewer: { name: 'viewer1', kind: 'view', guest: false } } });
  await w.beat(2); assert.equal(w.count(/people/), 0, 'viewer is there: 0 people asks'); assert.equal(w.label().hidden, true, 'label hidden'); assert.equal(w.sole() ?? null, null); keep(w);
});

test('TOP-T9 s11 a later board with 2 owners on a sole desk: label shown at that draw, 0 new people asks, sole() null', async (t) => {
  const w = await whoPage(t, { storage: { 'desk-user': 'owner1' }, seed: { owners: ['owner1'], users: ['owner1'], known: ['owner1', 'owner2'], people: ['owner1'] } });
  assert.equal(w.label().hidden, true); assert.equal(w.sole(), 'owner1'); assert.equal(w.count(/people/), 1);
  Object.assign(w.s, { owners: ['owner1', 'owner2'], users: ['owner1', 'owner2'] }); await w.beat();
  assert.equal(w.label().hidden, false, 'shown at that draw'); assert.equal(w.count(/people/), 1, '0 new people asks'); assert.equal(w.sole() ?? null, null); assert.equal(w.page.errors.length, 0);
});
