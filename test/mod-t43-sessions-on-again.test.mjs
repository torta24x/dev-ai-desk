// MOD-T43 [sev:high] Dev Desk T-0425: Claude sessions on again, the agents are back.
// Owner words (2027-01-01, verbatim): "as of now the dev desk is ... in hard way connected to our Q server, our Mac, our login IDs ... anyone can start using it"
// §1 off and on: the rows of before stand there at once, a session that came while it was off joins them, the chain flow and the activity answer again
import { test } from 'node:test';
import assert from 'node:assert/strict';
import def from '../src/modules/sessions/index.mjs';
import { desk, serve, sid, until } from './helpers/mod-sessions-kit.mjs';

test('MOD-T43 §1 on, off, on: the old agents at once, the new one after a round', async (t) => {
  const d = desk(t); d.session(1); const m = d.modules([def]); await m.connect('sessions'); await until('the first agent', () => d.agents() === 1); await m.disconnect('sessions');
  assert.deepEqual((await (await serve(d, m.parts()))('/api/flow/agents?state=all')).body, []); d.session(2); assert.equal(d.agents(), 1, 'nobody looks while it is off');
  assert.equal((await m.connect('sessions')).ok, true); const ask = await serve(d, m.parts()); const ids = async () => (await ask('/api/flow/agents?state=all')).body.map((a) => a.id).sort(); assert.ok((await ids()).includes(sid(1)), 'kept in the database');
  await until('both agents', async () => (await ids()).length === 2); assert.deepEqual(await ids(), [sid(1), sid(2)]); await m.part('sessions').activityReader.ready(); await m.part('sessions').activityReader.refresh();
  assert.equal((await ask('/api/activity')).body.sessions.length, 2); assert.equal((await ask('/api/chainflow')).status, 200); await until('the figure', async () => /2/.test((await ask('/api/flow')).body.summary.figure?.text ?? ''));
});
