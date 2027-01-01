// MOD-T45 [sev:high] Dev Desk T-0425: the auto-move with the repos off and on.
// Owner words (2027-01-01, verbatim): "as of now the dev desk is ... in hard way connected to our Q server, our Mac, our login IDs ... anyone can start using it"
// §1 repos off: the round runs and nobody asks a reader · §2 repos on: sessions go on, and the next round asks for merges, and for one look · §3 repos off again: no more questions
// §4 the mode is read again from the config file, so a switch needs no restart · §5 sessions off: no round of the auto-move
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { writeFileSync } from 'node:fs';
import def from '../src/modules/sessions/index.mjs';
import { desk, fakeRepos, until } from './helpers/mod-sessions-kit.mjs';

const rounds = async (m, n = 2) => { const { flow } = m.part('sessions'), from = flow.status().runs; await until(`${n} rounds`, () => flow.status().runs >= from + n); };
test('MOD-T45 auto-move: repos off, on, off; the mode of the file; sessions off', async (t) => {
  const d = desk(t, { config: { autoMove: { mode: 'on', user: 'auto', since: '2020-01-01T00:00:00Z' } } }); d.session(1); const { key } = d.store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Made-up ticket', ownerWords: 'made-up words', prompt: 'made-up prompt' }, 'owner1');
  const raw = new DatabaseSync(d.dbFile, { timeout: 5000 }); raw.prepare("UPDATE tickets SET status = 'building', branch = 'work/made-up' WHERE id = ?").run(Number(key.slice(2))); raw.close();
  const repos = fakeRepos(), m = d.modules([def, repos.def], { want: { repos: false } }); await m.startAll(); assert.equal(m.state('sessions'), 'on', m.list().map((x) => x.reason).join()); const mode = () => m.part('sessions').autoMove.status();
  await rounds(m); assert.equal(mode().mode, 'on'); assert.ok(mode().last, 'a round of the auto-move ran'); assert.equal(mode().last.error, undefined); assert.deepEqual([repos.asked.merged, repos.asked.look], [0, 0]);
  const was = m.part('sessions'); assert.deepEqual((await m.connect('repos')).again, []); assert.equal(m.part('sessions'), was, 'the same one: nothing was cut'); await rounds(m); assert.ok(repos.asked.merged >= 1, 'the merges are asked for'); assert.equal(repos.asked.look, 1, 'one look in the time between two looks');
  await m.disconnect('repos'); const n = { ...repos.asked }; await rounds(m); assert.deepEqual(repos.asked, n); assert.ok(mode().last);
  writeFileSync(d.configFile, JSON.stringify({ ...d.config, autoMove: { mode: 'off' } })); await rounds(m); assert.equal(mode().mode, 'off');
  writeFileSync(d.configFile, JSON.stringify({ ...d.config, autoMove: { mode: 'report' } })); await rounds(m); assert.equal(mode().mode, 'report'); const held = m.part('sessions').autoMove; await m.disconnect('sessions'); const last = held.status().last.at;
  let beats = 0; const beat = setInterval(() => { beats++; }, 100); await until('four beats', () => beats >= 4); clearInterval(beat); assert.equal(held.status().last.at, last);
});
