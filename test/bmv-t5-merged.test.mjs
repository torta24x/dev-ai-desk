// BMV-T5 [sev:high] Dev Desk T-0214: a merged pull request moves its ticket to Review, then to Waiting on you.
// Owner words (2026-12-22, verbatim): "major ambigity , there are 18 agnt running in activity but in barod there is only 1 task in review , are we failing to add task while wortking /retro"
// BMV-T5 s1 no proof: it stays in Review and says so. s2 proof: it waits on the owner. s3 Done stays the owner's.
// BMV-T5 s4 two open tickets on one branch: neither moves. s5 no agent needs to run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rig, PROOF } from './fixtures/bmv/desk.mjs';

const since = { since: '2020-01-01T00:00:00.000Z' };
test('BMV-T5 s1 merged, no proof: Review, "Proof not recorded"; the proof comes: Waiting on you, mark gone', async (t) => {
  const g = await rig(t, { merged: [], auto: since }); const key = g.at('building'); g.merged.push(g.pr(g.get(key).branch)); g.round();
  assert.equal(g.status(key), 'review'); assert.deepEqual(g.moves(key), ['building>review']); assert.equal(g.mark(key).code, 'no_proof'); assert.equal(g.mark(key).reason, 'Proof not recorded'); assert.equal(g.mark(key).to, 'waiting_owner');
  g.store.update(key, { fields: { checks: PROOF.checks } }, 'manager'); g.round(); assert.equal(g.status(key), 'review', 'one of four is not enough');
  g.store.update(key, { fields: PROOF }, 'manager'); g.round(); assert.equal(g.status(key), 'waiting_owner'); assert.equal(g.mark(key), null); assert.deepEqual(g.moves(key), ['building>review', 'review>waiting_owner']);
});
test('BMV-T5 s2 s3 merged with proof: both steps in one round, and never Done', async (t) => {
  const g = await rig(t, { merged: [], auto: since }); const key = g.at('building', {}, PROOF); g.merged.push(g.pr(g.get(key).branch)); for (let i = 0; i < 3; i++) g.round();
  assert.equal(g.status(key), 'waiting_owner'); assert.deepEqual(g.moves(key), ['building>review', 'review>waiting_owner']); assert.equal(g.get(key).endedAt, null);
});
test('BMV-T5 s4 two open tickets hold the branch: no move, "Branch shared with T-x"; one leaves: the other goes on', async (t) => {
  const g = await rig(t, { merged: [], auto: since }); const a = g.at('building', { branch: 'work/both' }); const b = g.at('review', { branch: 'work/both' }); g.merged.push(g.pr('work/both', { mergedAt: Date.now() + 1000 })); g.round();
  const x = g.still(a, 'building', 'shared_branch'); assert.equal(x.fields.autoMove.reason, `Branch shared with ${b}`); assert.equal(g.status(b), 'review'); assert.deepEqual(g.moves(b), []);
  g.store.update(b, { branch: 'work/other' }, 'manager'); g.round(); assert.equal(g.status(a), 'review');
});
test('BMV-T5 s5 a pull request of another repo or another branch moves nothing', async (t) => {
  const g = await rig(t, { merged: [], auto: since }); const key = g.at('building'); g.merged.push(g.pr(g.get(key).branch, { repo: 'beta' }), g.pr('work/else')); g.round(); g.still(key, 'building');
});
test('BMV-T5 s1 the fill of a start never writes a branch that another open ticket holds', async (t) => {
  const g = await rig(t, { merged: [], auto: since }); const other = g.at('building', { branch: 'work/both' }); const key = g.ticket(); g.agent(`build ${key}`, { branch: 'work/both' }); g.round();
  assert.equal(g.get(key).branch, null); assert.notEqual(g.status(key), 'building'); assert.ok(g.mark(key), 'the card says why'); assert.equal(g.status(other), 'building');
});
