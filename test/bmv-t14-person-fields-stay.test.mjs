// BMV-T14 [sev:critical] Dev Desk T-0214: what a person or the manager set is not written over.
// Owner words (2026-12-22, verbatim): "major ambigity , there are 18 agnt running in activity but in barod there is only 1 task in review , are we failing to add task while wortking /retro"
// BMV-T14 s1 a field with text stays. s2 a field that an edit emptied stays empty. s3 the mark is the desk's own to write.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rig } from './fixtures/bmv/desk.mjs';

test('BMV-T14 s1 agent, model, branch and prompt with text stay as they are', async (t) => {
  const g = await rig(t); const key = g.ticket({ prompt: 'Mine' }); const mine = { agent: 'casey', model: 'opus', branch: 'work/mine' }; g.store.update(key, mine, 'pat'); g.agent(`build ${key}`, { branch: 'work/other', model: 'sonnet' }); g.agent(`plan ${key} r1`, { state: 'ended', prompt: 'Planned' }); g.round();
  const x = g.get(key); assert.equal(x.status, 'building'); assert.deepEqual([x.agent, x.model, x.branch, x.prompt], ['casey', 'opus', 'work/mine', 'Mine']); assert.ok(!x.history.some((h) => h.who === 'auto' && h.action !== 'moved'), 'auto wrote nothing');
});
test('BMV-T14 s1 only the blank ones are filled', async (t) => { const g = await rig(t); const key = g.ticket(); g.store.update(key, { model: 'opus' }, 'pat'); g.agent(`build ${key}`, { branch: 'work/a', model: 'sonnet' }); g.round(); const x = g.get(key); assert.deepEqual([x.agent, x.model, x.branch], [`build ${key}`, 'opus', 'work/a']); });
for (const who of ['pat', 'manager']) test(`BMV-T14 s2 a branch that ${who} emptied stays empty, and the card says what is missing`, async (t) => {
  const g = await rig(t); const key = g.ticket(); g.store.update(key, { branch: 'work/old' }, who); g.store.update(key, { branch: '' }, who); g.agent(`build ${key}`, { branch: 'work/a' }); g.round(); const x = g.get(key); assert.equal(x.branch, ''); assert.notEqual(x.status, 'building'); assert.equal(x.fields.autoMove.code, 'not_assigned');
});
test('BMV-T14 s2 a prompt that a person emptied is not taken from the plan agent', async (t) => { const g = await rig(t); const key = g.ticket(); g.store.update(key, { prompt: null }, 'pat'); g.agent(`plan ${key} r1`, { state: 'ended', prompt: 'Planned' }); g.agent(`build ${key}`, { branch: 'work/a' }); g.round(); assert.equal(g.get(key).prompt, null); assert.equal(g.status(key), 'inbox'); assert.equal(g.mark(key).code, 'no_prompt'); });
test('BMV-T14 s3 nobody writes the mark by an edit or on a new ticket; only an agent user by autoNote', async (t) => {
  const g = await rig(t); const key = g.ticket(); const mark = { code: 'no_prompt', reason: 'Needs a prompt', to: 'ready' }; for (const who of ['pat', 'manager']) for (const v of [mark, null]) assert.throws(() => g.store.update(key, { fields: { autoMove: v } }, who), { code: 'bad_value' });
  assert.throws(() => g.store.autoNote(key, mark, 'pat'), { code: 'agent_only' }); assert.throws(() => g.store.autoNote(key, mark, 'nobody')); assert.equal(g.mark(key), null); assert.equal(g.get(g.ticket({}, { autoMove: mark })).fields.autoMove, undefined, 'a new ticket');
  g.store.autoNote(key, mark, 'auto'); const x = g.get(key); assert.equal(x.fields.autoMove.code, 'no_prompt'); assert.ok(x.fields.autoMove.at); g.store.autoNote(key, null, 'auto'); g.store.autoNote(key, null, 'auto'); assert.equal(g.mark(key), null); assert.equal(g.refusals(key).length, 1, 'taking it off is no row');
  g.store.autoNote(key, mark, 'auto'); assert.equal(g.refusals(key).length, 1, 'the same refusal again is no new row');
});
test('BMV-T14 s1 what auto filled for the first agent stays when a newer agent comes', async (t) => {
  const g = await rig(t); const key = g.ticket(); g.agent(`build ${key} one`, { model: 'opus', started: Date.now() - 9e5 }); g.round(); assert.equal(g.status(key), 'ready'); g.agent(`build ${key} two`, { model: 'sonnet', branch: 'work/a', started: Date.now() - 1e5 }); g.round();
  const x = g.get(key); assert.deepEqual([x.agent, x.model, x.branch, x.status], [`build ${key} one`, 'opus', 'work/a', 'building']);
});
