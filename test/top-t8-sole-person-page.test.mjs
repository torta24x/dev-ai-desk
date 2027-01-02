// TOP-T8 [sev:high] Dev Desk T-0449 slice 2: a desk with one possible person has no "I am" picker; the page is that person.
// Owner words (2027-01-02, verbatim): "I am (name). So as of now, we can remove that. We don't have to have that feature."
// Contract W6: desk with 1 owner who is the 1 person, local door, sign-in off. Rows: kept name nothing / an agent name the desk knows / a name the desk dropped / the owner.
// Contract W1: "at most 1 ask to /api/people per page load from soleOf ... 0 for ever when me or viewer is there". W2: "No change event, no call of $('me').onchange ... the auto mark is set, not dropped."
// Contract W3: label hidden at boot and at each draw. W4: DeskBoard.sole() and chosen() true by the sole clause (also with a storage that throws).
// The real public/index.html and its module scripts on the wheel of test/helpers/clk-page.mjs, asks kept by test/helpers/who-page.mjs. Board fixtures carry me: null, as the local door does.
// TOP-T8 s1..s4 one test for each row of W6 · s5 the agent's board is never drawn and ready waits for the owner's board · s6 chosen() with a storage that throws.
// Mutants (each must turn it red): no swap; swap that fires change or drops the auto mark; chosen without the sole clause; label left shown; people asked at each board.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { whoPage } from './helpers/who-page.mjs';

const ONE = { owners: ['owner1'], users: ['owner1'], known: ['owner1', 'agent1'], people: ['owner1'] };
const asked = (w) => w.log.filter((a) => a.path === '/api/board' || a.path === '/api/people').map((a) => [a.path.slice(5), a.user ?? null]);
// The page may read the board again while it boots (a beat, a second load): the order of W6 is the start of the asks, and every ask after it is a board read as the owner.
const inOrder = (w, order) => { const a = asked(w); assert.deepEqual(a.slice(0, order.length), order, 'the asks, in order, with their x-desk-user'); assert.deepEqual(a.slice(order.length).filter(([p, u]) => p !== 'board' || u !== 'owner1'), [], 'after them only boards as the owner'); };
const ROWS = [
  ['s1 nothing kept', { 'desk-user': undefined }, [['board', ''], ['people', null], ['board', 'owner1']], { user: 'owner1', auto: '1' }],
  ['s2 an agent name the desk knows', { 'desk-user': 'agent1' }, [['board', 'agent1'], ['people', null], ['board', 'owner1']], { user: 'owner1', auto: '1' }],
  ['s3 a name the desk dropped', { 'desk-user': 'gone1' }, [['board', 'gone1'], ['people', null], ['board', 'owner1']], { user: 'owner1', auto: '1' }],
  ['s4 the owner kept', { 'desk-user': 'owner1' }, [['board', 'owner1'], ['people', null]], { user: 'owner1', auto: null }],
];
for (const [name, storage, order, after] of ROWS) test(`TOP-T8 ${name}: asks in order, one people ask over 2 later beats, label hidden, #me = owner, no change event, chosen() true`, async (t) => {
  const w = await whoPage(t, { storage, seed: ONE });
  inOrder(w, order);
  await w.beat(2); assert.equal(w.count(/people/), 1, 'people asked once, and not again over 2 later beats with a changed board');
  assert.ok(w.text().includes('Owner ticket rev2'), 'the later boards are drawn');
  assert.equal(w.log[0].hidden, true, 'the label is hidden at boot, at the first ask'); assert.equal(w.log.every((a) => a.hidden === true), true, `the label is hidden at each ask: ${w.log.map((a) => a.hidden)}`);
  assert.equal(w.hiddenSets.includes(false), false, 'the label is never shown, not for a moment'); assert.equal(w.label().hidden, true, 'hidden after each draw');
  assert.deepEqual(w.names(), ['owner1'], '#me has one option: the owner'); assert.equal(w.me().value, 'owner1');
  assert.equal(w.store('desk-user'), after.user, 'desk-user'); assert.equal(w.store('desk-user-auto'), after.auto, 'the auto mark: the page took the name, so it is set (row 4: never written)');
  if (name.startsWith('s4')) assert.deepEqual(w.writes, [], 'the owner kept: no write to storage'); else { assert.ok(w.writes.some(([k, v]) => k === 'desk-user' && v === 'owner1'), 'desk-user written'); assert.ok(w.writes.some(([k, v]) => k === 'desk-user-auto' && v === '1'), 'the auto mark written'); assert.equal(w.writes.some(([k]) => k === 'desk-user-auto-'), false); }
  assert.equal(w.changes.n, 0, 'no change event on #me, no call of a change handler');
  assert.equal(w.sole(), 'owner1', 'DeskBoard.sole()'); assert.equal(w.page.errors.length, 0, `page errors: ${w.page.errors.map(String)}`);
  assert.equal(w.mt?.chosen?.(), true, 'chosen() true: by the sole clause, with the auto mark set');
});

test('TOP-T8 s5 an agent name: its board is never on screen, ready stays open until the owner\'s board, every later ask is the owner', async (t) => {
  let release; const gate = new Promise((r) => { release = r; });
  const w = await whoPage(t, { storage: { 'desk-user': 'agent1' }, seed: { ...ONE, hold: { user: 'owner1', gate } } });
  inOrder(w, [['board', 'agent1'], ['people', null], ['board', 'owner1']]);
  assert.equal(w.text().includes('Agent-only ticket'), false, 'the agent board is not drawn'); assert.equal(await w.ready(), false, 'DeskBoard.ready is open');
  assert.equal(w.label().hidden, true, 'no picker while it waits');
  release(); await w.page.wheel.settle(); assert.equal(await w.ready(), true, 'ready after the owner board'); assert.ok(w.text().includes('Owner ticket'), 'the owner board is drawn'); assert.equal(w.text().includes('Agent-only ticket'), false, 'the agent board never was');
  await w.beat(); assert.deepEqual(w.log.filter((a) => a.path === '/api/board').slice(2).map((a) => a.user), w.log.filter((a) => a.path === '/api/board').slice(2).map(() => 'owner1'), 'each ask after the swap carries the owner');
  assert.equal(w.log.filter((a) => a.path === '/api/board').slice(2).length > 0, true);
});

test('TOP-T8 s6 chosen() is true with a storage that throws (the sole clause in the catch)', async (t) => {
  const w = await whoPage(t, { storage: { 'desk-user': 'agent1' }, seed: ONE }); assert.equal(w.sole(), 'owner1');
  w.page.storage.getItem = () => { throw new Error('storage is off'); };
  assert.equal(w.mt.chosen(), true, 'a throwing storage, the one person: chosen');
});
