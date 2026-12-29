// JCL-T7 [sev:high] Dev Desk T-0393 (D17): the auto-move leaves a closed issue in Done and a reopened one in Inbox.
// Owner words (2026-12-29, verbatim): "add a close path for answered junior issues"
// Kept (owner 2026-12-22, bmv-t10, bmv-t11): a move that a person took back is not made again.
// JCL-T7 s1 an agent is active on the ticket: after the close it stays Done, after the Reopen it stays Inbox with the mark "Moved back by <person>"; a restart forgets nothing
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rig } from './fixtures/bmv/desk.mjs';

test('JCL-T7 s1 with the auto-move on and an agent active, a closed issue stays Done and a reopened one stays Inbox', async (t) => {
  const g = await rig(t); const key = g.ticket({ category: 'Junior issue' }, { repeatCheck: 'clear', objective: 'Find why the lamp is dim', blocker: 'No access to the room', answer: 'B (design review)' });
  g.store.update(key, { agent: 'hand', model: 'sonnet', branch: 'work/lamp' }, 'manager'); g.store.move(key, 'ready', 'manager'); g.store.move(key, 'building', 'manager');
  g.agent(`build ${key}`, { branch: 'work/lamp' }); g.round(); assert.equal(g.status(key), 'building');
  g.store.move(key, 'done', 'pat', { door: 'close' }); assert.equal(g.status(key), 'done');
  for (let i = 0; i < 3; i++) g.round(); assert.equal(g.status(key), 'done', 'the auto-move leaves a closed issue'); assert.deepEqual(g.moves(key), [], 'auto made no move');
  g.auto = g.open(); g.round(); assert.equal(g.status(key), 'done', 'a restart forgets nothing');
  g.store.move(key, 'inbox', 'pat', { door: 'reopen' }); assert.equal(g.status(key), 'inbox');
  for (let i = 0; i < 3; i++) g.round(); assert.equal(g.status(key), 'inbox', 'a reopened issue is held, not started again'); assert.deepEqual(g.moves(key), []);
  assert.deepEqual([g.mark(key)?.code, g.mark(key)?.reason], ['person_hold', 'Moved back by pat']);
  g.auto = g.open(); g.round(); assert.equal(g.status(key), 'inbox', 'held over a restart');
  // the owner's own word ends it: pat moves it forward again
  g.store.move(key, 'ready', 'pat'); g.round(); assert.ok(['ready', 'building'].includes(g.status(key)));
});
