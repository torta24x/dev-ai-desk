// BMV-T11 [sev:critical] Dev Desk T-0214: agents that come and go do not move tickets to and fro.
// Owner words (2026-12-22, verbatim): "major ambigity , there are 18 agnt running in activity but in barod there is only 1 task in review , are we failing to add task while wortking /retro"
// BMV-T11 s1 quiet for 90 s and active again, or a restart: no more moves. s2 paused, review, waiting, done and duplicate
// tickets are not touched by a running agent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { rig } from './fixtures/bmv/desk.mjs';

test('BMV-T11 s1 quiet and back over six rounds and two restarts: the two first moves only', async (t) => {
  const g = await rig(t); const key = g.ticket(); const id = g.agent(`build ${key}`, { branch: 'work/one' }); g.round(); const n = g.get(key).history.length;
  for (let i = 0; i < 6; i++) { g.setAgent(id, i % 2 ? 'active' : 'ended'); if (i % 3 === 2) g.auto = g.open(); g.round(); assert.equal(g.status(key), 'building'); } assert.deepEqual(g.moves(key), ['inbox>ready', 'ready>building']); assert.equal(g.get(key).history.length, n);
});
test('BMV-T11 s2 a running agent moves no ticket out of Paused, Review, Waiting on you, Done or Repeat', async (t) => {
  const g = await rig(t, { config: { pauseDir: null } }); g.cfg.pauseDir = join(g.dir, 'pause'); mkdirSync(g.cfg.pauseDir); const all = {};
  const p = g.at('building'); const file = `${p}-1.md`; writeFileSync(join(g.cfg.pauseDir, file), 'saved work'); g.store.update(p, { fields: { pauseFile: `data/pause/${file}` } }, 'manager'); g.store.move(p, 'paused', 'manager'); all[p] = 'paused';
  for (const s of ['review', 'waiting_owner', 'done']) all[g.at(s)] = s; const d = g.ticket(); g.store.move(d, 'duplicate', 'pat', { duplicateOf: p }); all[d] = 'duplicate';
  for (const k of Object.keys(all)) g.agent(`build ${k}`, { branch: `work/${k}` }); const before = Object.keys(all).map((k) => g.get(k)); g.round(); g.round(); for (const [k, s] of Object.entries(all)) assert.equal(g.status(k), s); assert.deepEqual(Object.keys(all).map((k) => g.get(k)), before, 'not one field or history row changed'); assert.deepEqual(g.said, [], 'and no error hides behind it');
});
