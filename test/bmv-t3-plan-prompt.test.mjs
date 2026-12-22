// BMV-T3 [sev:high] Dev Desk T-0214: a blank prompt is taken from the plan agent, or the card says it needs one.
// Owner words (2026-12-22, verbatim): "major ambigity , there are 18 agnt running in activity but in barod there is only 1 task in review , are we failing to add task while wortking /retro"
// BMV-T3 s1 the longest prompt of the ticket's plan agents, in any state. s2 none: no move. s3 a prompt that is there stays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rig, MIN, CONFIG } from './fixtures/bmv/desk.mjs';
import { listAgents } from '../src/collector.mjs';

test('BMV-T3 s1 the longest plan prompt is taken, not the newest, also when its agent has ended; where it came from is kept', async (t) => {
  const g = await rig(t); const key = g.ticket({ prompt: null }); const at = Date.now();
  g.agent(`plan ${key} r1: first`, { state: 'ended', prompt: 'Plan round one', started: at - 60 * MIN, last: at - 55 * MIN }); g.agent(`Plan ${key} r2: second`, { state: 'ended', prompt: 'Plan round two, the whole of it with every step', started: at - 40 * MIN, last: at - 39 * MIN });
  g.agent(`plan ${key} r3: small`, { state: 'ended', prompt: 'One line more', started: at - 30 * MIN, last: at - 29 * MIN });
  g.agent(`check ${key} r2`, { state: 'ended', prompt: 'Check the plan ' + 'very well '.repeat(20), started: at - 20 * MIN }); g.agent('plan T-9999 r1', { state: 'ended', prompt: 'Another ticket ' + 'at length '.repeat(20), started: at - 10 * MIN });
  g.agent(`build ${key}`, { branch: 'work/one', prompt: 'The build order', started: at - 2 * MIN }); g.round();
  const x = g.get(key); assert.equal(x.prompt, 'Plan round two, the whole of it with every step'); assert.equal(x.status, 'building'); assert.equal(x.fields.promptFrom.by, 'auto'); assert.ok(x.fields.promptFrom.at); assert.match(String(x.fields.promptFrom.agent), /r2/);
});
test('BMV-T3 s1 a plan agent known by its description counts', async (t) => {
  const g = await rig(t); const key = g.ticket({ prompt: null }); g.agent('sunny-otter', { description: `plan ${key} r1: words`, state: 'ended', prompt: 'From the description' }); g.agent(`build ${key}`, { branch: 'work/one' });
  g.round(); assert.equal(g.get(key).prompt, 'From the description');
});
test('BMV-T3 s2 no plan agent: no move, "Needs a prompt", nothing taken from the build agent', async (t) => {
  const g = await rig(t); const key = g.ticket({ prompt: null }); g.agent(`build ${key}`, { branch: 'work/one', prompt: 'The build order' }); g.round();
  const x = g.still(key, 'inbox', 'no_prompt'); assert.equal(x.fields.autoMove.reason, 'Needs a prompt'); assert.equal(x.prompt, null); assert.equal(x.fields.promptFrom, undefined);
});
test('BMV-T3 s2 a plan agent whose prompt is blank counts as none', async (t) => {
  const g = await rig(t); const key = g.ticket({ prompt: null }); g.agent(`plan ${key} r1`, { state: 'ended', prompt: '  \n ' }); g.agent(`build ${key}`, { branch: 'work/one' }); g.round(); g.still(key, 'inbox', 'no_prompt');
});
test('BMV-T3 s3 a prompt that is there stays', async (t) => {
  const g = await rig(t); const key = g.ticket({ prompt: 'Mine' }); g.agent(`plan ${key} r1`, { state: 'ended', prompt: 'Planned' }); g.agent(`build ${key}`, { branch: 'work/one' }); g.round();
  assert.equal(g.get(key).prompt, 'Mine'); assert.equal(g.get(key).fields.promptFrom, undefined); assert.equal(g.status(key), 'building');
});
test('BMV-T3 s4 all agents on record are read only for a ticket that needs a prompt', async (t) => {
  let asked = 0; let db; const g = await rig(t, { lists: { all: (q = {}) => { asked++; return listAgents(db, { ...(typeof q === 'string' ? { ticket: q } : q), state: 'all', config: CONFIG }); } } }); db = g.db;
  const key = g.ticket(); g.agent(`build ${key}`, { branch: 'work/one' }); for (let i = 0; i < 3; i++) g.round(); assert.equal(asked, 0);
});
