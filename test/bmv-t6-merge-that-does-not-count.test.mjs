// BMV-T6 [sev:high] Dev Desk T-0214: merges that do not count.
// Owner words (2026-12-22, verbatim): "major ambigity , there are 18 agnt running in activity but in barod there is only 1 task in review , are we failing to add task while wortking /retro"
// BMV-T6 s1 into a stack branch. s2 before auto-move was on. s3 the reader is off. s4 a shared branch.
// BMV-T6 s5 a merge older than the ticket's newest move into Building: the ticket was opened again after it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rig, PROOF, H } from './fixtures/bmv/desk.mjs';

const since = { since: '2020-01-01T00:00:00.000Z' };
async function none(t, more, opts = { merged: [], auto: since }, at = {}) { const g = await rig(t, opts); const key = g.at('building', at, PROOF); g.merged?.push(g.pr(g.get(key).branch, more)); g.round(); g.round(); g.still(key, 'building'); return g; }
test('BMV-T6 s1 a merge into another work branch moves nothing', (t) => none(t, { base: 'work/stack-1' }));
test('BMV-T6 s2 a merge before the first round with the mode on moves nothing; one after it does', async (t) => {
  const g = await rig(t, { merged: [] }); const key = g.at('building', {}, PROOF); const branch = g.get(key).branch;
  // merged after the ticket went to Building, but before auto-move is switched on
  delete g.memory.onAt; g.merged.push(g.pr(branch, { mergedAt: Date.now() + 1000 })); g.auto = g.open({ now: () => Date.now() + H }); g.round(); g.still(key, 'building');
  g.auto = g.open({ now: () => Date.now() + 9 * H }); g.round(); g.still(key, 'building'); // a restart keeps the first time
  g.merged[0].mergedAt = Date.now() + 2 * H; g.round(); assert.equal(g.status(key), 'waiting_owner');
});
test('BMV-T6 s2 config since wins over the first round', async (t) => { const g = await rig(t, { merged: [], auto: { since: new Date(Date.now() + H).toISOString() } }); const key = g.at('building'); g.merged.push(g.pr(g.get(key).branch)); g.round(); g.still(key, 'building'); });
test('BMV-T6 s3 no reader: no move and no error', async (t) => { const g = await none(t, {}, { merged: null, auto: since }); assert.deepEqual(g.said, []); });
test('BMV-T6 s4 a ticket on dev or main is never matched by it', async (t) => { for (const branch of ['dev', 'main']) await none(t, { branch }, undefined, { branch }); });
test('BMV-T6 s5 a merge from before the newest move into Building does not count', async (t) => {
  const g = await rig(t, { merged: [], auto: since }); const key = g.at('review', {}, PROOF); g.store.move(key, 'building', 'manager'); g.store.move(key, 'review', 'manager'); g.merged.push(g.pr(g.get(key).branch, { mergedAt: Date.now() - H })); g.round(); g.still(key, 'review');
  g.merged.push(g.pr(g.get(key).branch, { number: 8, head: 'b'.repeat(40) })); g.round(); assert.equal(g.status(key), 'waiting_owner');
});
