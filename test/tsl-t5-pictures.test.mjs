// TSL-T5 [sev:high] Dev Desk T-0391: the before-and-after picture of each run is listed on the ticket by the same write, and only the newest one of each line.
// Owner words (2026-12-29, verbatim): "make a documentation of before and after implementation. If they match of what is expected
// as an output, we close saying the testing has been successful."
// TSL-T5 s1 a text in beforeAfter becomes a list with the text first, then the run pictures by line number; an object stays first.
// TSL-T5 s2 (mutant: old pictures are not taken out) after round 2 only the round 2 pictures are listed; round 1 rows keep their paths.
// TSL-T5 s3 a line with no picture in the newest round keeps the picture of its newest round that had one.
// TSL-T5 s4 none before and no shot: the key is not made. s5 a hand-listed picture stays; the route's number of a run picture is right
//   also when other keys list pictures before it (shotPaths of src/ticket-shots.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AGENT, OWNER, rig } from './helpers/tsl-fixture.mjs';

const K = 'T-0001';
const ba = (g) => g.get(K).fields.beforeAfter;

test('TSL-T5 s1 a text becomes a list with the text first, then the run pictures by line; the list is kept by a retry', (t) => {
  const g = rig(t); g.makePics(); g.ticket(); g.sheet(K); g.store.update(K, { fields: { beforeAfter: 'Before: the lamp list has no Add button' } }, OWNER);
  g.round(K, 1, { 3: 'y' }); assert.deepEqual(ba(g), ['Before: the lamp list has no Add button', g.shot(1, 3)]);
  g.round(K, 1, { 1: 'y', 2: 'n' }); assert.deepEqual(ba(g), ['Before: the lamp list has no Add button', g.shot(1, 3), g.shot(1, 1), g.shot(1, 2)], 'what was listed stays; each new one is appended by line number');
  const keep = JSON.stringify(g.get(K).fields); g.add(K, [{ round: 1, item: 1, sheetRev: 1, actual: 'r1 line 1 as expected', match: 'y', shot: g.shot(1, 1) }]); assert.equal(JSON.stringify(g.get(K).fields), keep, 'a retry changes nothing');
});

test('TSL-T5 s1 an object in beforeAfter stays first; a list of hand pictures keeps its order', (t) => {
  const g = rig(t); g.makePics(); g.ticket(); g.sheet(K); const obj = { before: 'old lamp list', after: 'new lamp list' };
  g.store.update(K, { fields: { beforeAfter: obj } }, OWNER); g.round(K, 1, { 1: 'y' }); assert.deepEqual(ba(g), [obj, g.shot(1, 1)]);
  const h = rig(t); h.makePics(); h.ticket(); h.sheet(K); h.store.update(K, { fields: { beforeAfter: ['/hand/zz-b.png', 'a words entry', '/hand/zz-a.png'] } }, OWNER);
  h.round(K, 1, { 2: 'y', 1: 'y' }); assert.deepEqual(ba(h), ['/hand/zz-b.png', 'a words entry', '/hand/zz-a.png', h.shot(1, 1), h.shot(1, 2)]);
});

test('TSL-T5 s2 (mutant: old pictures are not taken out) after round 2 only the round 2 pictures are listed; round 1 rows keep their paths', (t) => {
  const g = rig(t); g.makePics(); g.ticket(); g.sheet(K); g.store.update(K, { fields: { beforeAfter: 'Before text' } }, OWNER);
  g.round(K, 1, { 1: 'y', 2: 'n', 3: 'y' }); assert.deepEqual(ba(g), ['Before text', g.shot(1, 1), g.shot(1, 2), g.shot(1, 3)]);
  g.round(K, 2, { 1: 'y', 2: 'y', 3: 'y' });
  assert.deepEqual(ba(g), ['Before text', g.shot(2, 1), g.shot(2, 2), g.shot(2, 3)], 'the list shows the newest pictures only');
  assert.deepEqual(g.runs(K).filter((r) => r.round === 1).map((r) => r.shot), [g.shot(1, 1), g.shot(1, 2), g.shot(1, 3)], 'the old rows keep their paths');
  assert.ok(ba(g).length <= 4); assert.ok(!ba(g).includes(g.shot(1, 1)));
});

test('TSL-T5 s3 a line with no picture in the newest round keeps the picture of its newest round that had one', (t) => {
  const g = rig(t); g.makePics(); g.ticket(); g.sheet(K);
  g.round(K, 1, { 1: 'y', 2: 'n', 3: 'y' });
  g.add(K, [{ round: 2, item: 1, sheetRev: 1, actual: 'seen 1 fails now', match: 'n' }]); // an n with no picture
  g.add(K, [{ round: 2, item: 2, sheetRev: 1, actual: 'seen 2 ok', match: 'y', shot: g.shot(2, 2) }]);
  assert.deepEqual(ba(g), [g.shot(1, 1), g.shot(1, 3), g.shot(2, 2)], 'line 1 and line 3 keep round 1; line 2 is now round 2 and is appended');
});

test('TSL-T5 s4 none before and no shot: the key is not made; one picture later makes it', (t) => {
  const g = rig(t); g.makePics(); g.ticket(); g.sheet(K);
  g.add(K, [{ round: 1, item: 1, sheetRev: 1, actual: 'seen 1 wrong', match: 'n' }]); assert.equal('beforeAfter' in g.get(K).fields, false, 'no shot, no key');
  g.add(K, [{ round: 1, item: 2, sheetRev: 1, actual: 'seen 2 wrong', match: 'n', shot: g.shot(1, 2) }]); assert.deepEqual(ba(g), [g.shot(1, 2)]);
});

test('TSL-T5 s5 shotPaths gives a run picture its number also when other keys list pictures before it', async (t) => {
  const { shotPaths } = await import('../src/ticket-shots.mjs');
  const g = rig(t); g.makePics(); g.ticket(); g.sheet(K);
  g.store.update(K, { fields: { shots: ['/hand/zz-one.png', '/hand/zz-two.png'], liveShots: ['/hand/zz-live.png'], screenshots: ['/hand/zz-late.png'] } }, OWNER);
  g.round(K, 1, { 1: 'y', 3: 'y' }); const files = shotPaths(g.get(K), '/home/zz');
  assert.deepEqual(files, ['/hand/zz-live.png', '/hand/zz-one.png', '/hand/zz-two.png', g.shot(1, 1), g.shot(1, 3), '/hand/zz-late.png'], 'the six keys in their order');
  assert.equal(files.indexOf(g.shot(1, 3)), 4, 'the number the page asks for is the number of the file in the list');
  g.round(K, 1, { 2: 'y' }); g.round(K, 2, { 1: 'y', 2: 'y', 3: 'y' }); g.round(K, 3, { 1: 'y' });
  const later = shotPaths(g.get(K), '/home/zz'); assert.ok(!later.includes(g.shot(1, 1)) && !later.includes(g.shot(2, 1)), 'an old run picture has no number any more');
  assert.equal(later.filter((f) => f.includes('/pics/')).length, 3, 'at most one picture a line');
});
