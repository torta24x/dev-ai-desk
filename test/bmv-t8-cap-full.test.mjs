// BMV-T8 [sev:high] Dev Desk T-0214: the cap on Building holds for auto-move too.
// Owner words (2026-12-22, verbatim): "major ambigity , there are 18 agnt running in activity but in barod there is only 1 task in review , are we failing to add task while wortking /retro"
// BMV-T8 s1 full: the ticket waits in Ready and says so. s2 a place frees: the next round takes it, the mark is gone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rig } from './fixtures/bmv/desk.mjs';

test('BMV-T8 cap full: Ready, "Builders at capacity"; then a place frees', async (t) => {
  const g = await rig(t, { config: { maxBuilding: 1 } }); const busy = g.at('building'); const key = g.ticket(); g.agent(`build ${key}`, { branch: 'work/one' }); g.round(); g.round();
  assert.equal(g.status(key), 'ready'); assert.deepEqual(g.moves(key), ['inbox>ready']); assert.equal(g.mark(key).code, 'at_capacity'); assert.equal(g.mark(key).reason, 'Builders at capacity'); assert.equal(g.mark(key).to, 'building'); assert.equal(g.refusals(key).length, 1);
  g.store.move(busy, 'review', 'manager'); g.round(); assert.equal(g.status(key), 'building'); assert.equal(g.mark(key), null);
});
test('BMV-T8 two tickets, one place: one starts, the other waits', async (t) => {
  const g = await rig(t, { config: { maxBuilding: 1 } }); const a = g.ticket(); const b = g.ticket(); g.agent(`build ${a}`, { branch: 'work/a', started: Date.now() - 9e5 }); g.agent(`build ${b}`, { branch: 'work/b', started: Date.now() - 1e5 }); g.round();
  assert.equal(g.status(a), 'building', 'the agent that began first'); assert.equal(g.status(b), 'ready'); assert.equal(g.mark(b).code, 'at_capacity');
});
