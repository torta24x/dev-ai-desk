// OWM-T3 [sev:high] Dev Desk T-0447 slice 2: which ticket a message belongs to (counts(tickets) of src/owner-words.mjs).
// Owner words (brief-2 line 3, words 1, verbatim): "In the dev desk, we have the activity. In activity, the start is owner as, right? Rather than owner as, it should be the repo. Name, right, in a very short box. A repo name and then the following content. And if possible, we can have all the repo name as one. So for example, there are 10 chains working on the same repo. It should have one box as repo and then spanning into all 10 chain first prompt and then all the successive messages in front of it."
// §1 T-1 and T-2 named: both count; T-447 is T-0447; the same number twice counts once for that message. Mutant: only the first number of a message is taken.
// §2 a number that is not on the board, no number, a lower case t-0447: none; "T-12" inside "T-123" is not T-0012; xT-0447 and T-0447x are none. Mutant: the \b dropped from the number rule.
// §3 6 numbers named: the first 5 different ones. Mutant: no limit of 5 (or the limit taken over the repeats).
// §4 a block before the ticket's created time is not counted; createdAt as ISO text and as a number. Mutant: the created-time check dropped (or only for one of the two shapes).
// §5 counts() asks the io for nothing, and gives only tickets with n > 0. Mutant: counts() reads the folder again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOW, HOUR, block, put, iso, spyIo, openReader, tk } from './helpers/owm.mjs';

const DAY = '2027-01-02';
const board = [tk('T-0001'), tk('T-0002'), tk('T-0003'), tk('T-0004'), tk('T-0005'), tk('T-0006'), tk('T-0012'), tk('T-0447')];
const world = async (t, texts, o = {}) => { const spy = spyIo(); const { ow, dir } = await openReader(t, { io: spy.io }); put(dir, DAY, ...texts.map((text) => block({ text }))); await ow.refresh(); return { ow, spy }; };

test('OWM-T3 §1 T-1 and T-2 named = both; T-447 = T-0447', async (t) => {
  const { ow } = await world(t, ['T-1 and T-2 together', 'the same T-2 T-2 T-2 again', 'look at T-447 now']);
  assert.deepEqual(ow.counts(board), { 'T-0001': 1, 'T-0002': 2, 'T-0447': 1 });
});

test('OWM-T3 §2 a number not on the board, no number, T-12 inside T-123, glued letters: none', async (t) => {
  const { ow } = await world(t, ['T-9999 is not on the board', 'no number in this one', 'see T-123 for it', 'xT-0447 glued before', 'T-0447x glued after', 'abcT-1 again', 'lower case t-0447 and t-1', 'T- and T-x and T 447']);
  assert.deepEqual(ow.counts(board), {});
  const { ow: two } = await world(t, ['(T-0447) in brackets', 'T-0447. a full stop', 'T-0447, a comma', 'T-0447\nnext line']);
  assert.deepEqual(two.counts(board), { 'T-0447': 4 });
});

test('OWM-T3 §3 six numbers: the first five different ones', async (t) => {
  const { ow } = await world(t, ['T-1 T-2 T-3 T-4 T-5 T-6', 'T-1 T-1 T-1 T-2 T-3 T-4 T-5 T-6 again']);
  assert.deepEqual(ow.counts(board), { 'T-0001': 2, 'T-0002': 2, 'T-0003': 2, 'T-0004': 2, 'T-0005': 2 });
});

test('OWM-T3 §4 a block before the ticket was made is not counted, createdAt as text and as a number', async (t) => {
  const { ow, dir } = await openReader(t);
  put(dir, DAY, block({ at: iso(NOW - 2 * HOUR), text: 'T-0447 before the ticket was made' }), block({ at: iso(NOW - 30 * 60_000), text: 'T-0447 after' }), block({ at: iso(NOW - 3 * HOUR), text: 'T-0001 before too' }));
  await ow.refresh();
  for (const [name, at] of [['ISO text', iso(NOW - HOUR)], ['a number', NOW - HOUR], ['ISO text with an offset', '2027-01-02T13:30:00+05:30']]) {
    assert.deepEqual(ow.counts([tk('T-0447', at), tk('T-0001', at)]), { 'T-0447': 1 }, name);
  }
  assert.deepEqual(ow.counts([tk('T-0447', NOW - 5 * HOUR), tk('T-0001', NOW - 5 * HOUR)]), { 'T-0001': 1, 'T-0447': 2 }, 'a ticket made earlier counts both');
});

test('OWM-T3 §5 counts() asks the io for nothing and lists only tickets with n > 0', async (t) => {
  const { ow, spy } = await world(t, ['T-0447 one', 'T-0447 two']); spy.reset();
  const c = ow.counts(board); const c2 = ow.counts(board);
  assert.equal(spy.total(), 0, 'no readdir, lstat, open or read'); assert.deepEqual(c, { 'T-0447': 2 }); assert.deepEqual(c2, c);
  assert.ok(!('T-0001' in c), 'no zero');
});
