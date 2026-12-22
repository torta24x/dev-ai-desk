// BMV-T10 [sev:critical] Dev Desk T-0214: a move that a person took back is not made again.
// Owner words (2026-12-22, verbatim): "major ambigity , there are 18 agnt running in activity but in barod there is only 1 task in review , are we failing to add task while wortking /retro"
// BMV-T10 s1 taken back by a person or by the manager: held, over a restart. s2 what ends the hold: a step forward by anybody
// but auto, or another agent that starts on the ticket after it. s3 a step forward does not hold. s4 the same for a merge.
// BMV-T10 s5 Paused to Ready is a step back too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { rig, PROOF, MIN } from './fixtures/bmv/desk.mjs';

for (const who of ['pat', 'manager']) test(`BMV-T10 s1 ${who} takes it back: held, also after a restart; the card says who`, async (t) => {
  const g = await rig(t); const key = g.ticket(); g.agent(`build ${key}`, { branch: 'work/one' }); g.round(); assert.equal(g.status(key), 'building'); g.store.move(key, 'ready', who);
  for (let i = 0; i < 3; i++) g.round(); assert.equal(g.status(key), 'ready'); assert.equal(g.moves(key).length, 2); assert.deepEqual([g.mark(key).code, g.mark(key).reason], ['person_hold', `Moved back by ${who}`]); assert.equal(g.refusals(key).length, 1);
  g.auto = g.open(); g.round(); assert.equal(g.status(key), 'ready', 'a restart forgets nothing'); g.store.move(key, 'inbox', who); g.round(); assert.equal(g.status(key), 'inbox', 'all the way back'); assert.equal(g.mark(key).code, 'person_hold');
});
test('BMV-T10 s2 a step forward by a person or the manager ends the hold', async (t) => {
  for (const who of ['pat', 'manager']) { const g = await rig(t); const key = g.ticket(); g.agent(`build ${key}`, { branch: 'work/one' }); g.round(); g.store.move(key, 'ready', 'pat'); g.store.move(key, 'inbox', 'pat'); g.round(); assert.equal(g.status(key), 'inbox'); g.store.move(key, 'ready', who); g.round(); assert.equal(g.status(key), 'building', who); assert.equal(g.mark(key), null); }
});
test('BMV-T10 s2 another agent that starts after it ends the hold; one from before, a planner, a helper of an old agent, or the same name again does not', async (t) => {
  const g = await rig(t); const key = g.ticket(); g.agent(`build ${key}`, { branch: 'work/one' }); g.round(); g.store.move(key, 'ready', 'pat'); const later = Date.now() + 5000;
  g.agent(`test ${key} before`, { started: Date.now() - MIN }); g.agent(`plan ${key} r9`, { started: later }); g.agent('build T-9999', { started: later }); g.agent(`run ${key} for the builder`, { parent: `build-${key}`, started: later }); g.agent(`build ${key}`, { id: 'again', started: later }); g.round(); assert.equal(g.status(key), 'ready'); assert.equal(g.mark(key).code, 'person_hold');
  const last = g.agent('sunny otter', { state: 'ended', description: `rework ${key}: words`, started: later }); g.setAgent(last, 'active'); g.round(); assert.equal(g.status(key), 'building'); assert.equal(g.mark(key), null);
});
test('BMV-T10 s2 a new agent by its name ends it too', async (t) => { const g = await rig(t); const key = g.ticket(); g.agent(`build ${key}`, { branch: 'work/one' }); g.round(); g.store.move(key, 'ready', 'pat'); g.round(); assert.equal(g.status(key), 'ready'); g.agent(`run ${key} again`, { started: Date.now() + 5000 }); g.round(); assert.equal(g.status(key), 'building'); });
test('BMV-T10 s5 paused to ready by the manager: held', async (t) => {
  const g = await rig(t); g.cfg.pauseDir = join(g.dir, 'pause'); mkdirSync(g.cfg.pauseDir); const key = g.at('building'); writeFileSync(join(g.cfg.pauseDir, `${key}-1.md`), 'saved work'); g.store.update(key, { fields: { pauseFile: `data/pause/${key}-1.md` } }, 'manager'); g.store.move(key, 'paused', 'manager'); g.store.move(key, 'ready', 'manager');
  g.agent(`build ${key}`); g.round(); g.still(key, 'ready', 'person_hold');
});
test('BMV-T10 s3 a person moved it from Inbox to Ready: auto goes on', async (t) => { const g = await rig(t); const key = g.ticket(); g.store.move(key, 'ready', 'pat'); g.agent(`build ${key}`, { branch: 'work/one' }); g.round(); assert.equal(g.status(key), 'building'); });
test('BMV-T10 s4 a person sends it back from Review: a later merge does not move it', async (t) => {
  const g = await rig(t, { merged: [], auto: { since: '2020-01-01T00:00:00Z' } }); const key = g.at('review', {}, PROOF); g.store.move(key, 'building', 'pat'); g.merged.push(g.pr(g.get(key).branch)); g.round(); assert.equal(g.status(key), 'building'); assert.equal(g.mark(key).code, 'person_hold');
});
