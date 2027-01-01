// PSE-T11 [sev:high] Dev Desk T-0237: a read of the tickets for Branches and its agent steps reads only the tickets that changed.
// Owner words (T-0237, in the ticket): the desk must not stop while others wait. Found 29 Dec on the live desk: each answer of Branches read all 388 tickets
// with their pictures, 70 to 110 ms on the one thread, about once a minute.
// s1 store.kept() gives what store.list() gives, after a new ticket, a change, a move, a sheet and a delete by hand (mutant: the stamp is not compared)
// s2 an unchanged ticket is the same object and its text is not parsed again (mutant: all are shaped each time); nothing changed = the same list
// s3 a caller cannot change what the next one gets: ticket and fields are frozen (mutant: no freeze)
// s4 server.mjs gives kept() to Branches, its steps, CI's tickets and the pending count, never list() (mutant: list() back in one of them)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startText } from './helpers/start-text.mjs'; // 2027-01-01 (T-0425): the start lies in server.mjs and in the modules
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../src/store.mjs';

const config = { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], maxBuilding: 5, similarAt: 0.9, models: {} };
function desk() {
  const file = join(mkdtempSync(join(tmpdir(), 'pse11-')), 'desk.sqlite'); const store = openStore(file, config);
  const add = (name) => store.createTicket({ version: 'V', category: 'C', feature: 'F', name, ownerWords: `words of ${name}`, prompt: 'p', repo: 'lamp' }, 'owner1').key;
  return { store, file, keys: ['first lamp', 'second shelf', 'third door'].map(add), add };
}
const plain = (x) => JSON.parse(JSON.stringify(x));

test('PSE-T11 s1 the kept tickets are always those of the list', () => {
  const { store, file, keys, add } = desk(); const same = (what) => assert.deepEqual(plain(store.kept()), plain(store.list()), what); same('at first');
  add('fourth window'); same('a new ticket'); store.update(keys[0], { branch: 'feature/zz-one', fields: { note: 'one' } }, 'agent1'); same('a change'); store.update(keys[0], { fields: { note: 'two' } }, 'agent1'); store.update(keys[0], { fields: { note: 'three' } }, 'agent1'); same('two changes in a row');
  store.update(keys[1], { fields: { repeatCheck: 'clear' } }, 'agent1'); store.move(keys[1], 'ready', 'agent1'); same('a move'); store.update(keys[2], { sheetBase: 0, fields: { expectedSheet: [{ n: 1, expected: 'the door closes' }] } }, 'owner1'); same('a sheet');
  const db = new DatabaseSync(file); db.exec('PRAGMA foreign_keys=OFF'); db.prepare('DELETE FROM tickets WHERE id=?').run(Number(keys[2].slice(2))); db.close(); same('one is gone');
});

test('PSE-T11 s2 only a changed ticket is read again', () => {
  const { store, keys } = desk(); const a = store.kept(); assert.equal(store.kept(), a, 'nothing changed: the same list');
  const parse = JSON.parse; let texts = 0; JSON.parse = (...x) => { texts += 1; return parse(...x); };
  try { store.kept(); assert.equal(texts, 0, 'no text is parsed'); } finally { JSON.parse = parse; }
  store.update(keys[1], { fields: { note: 'new' } }, 'agent1'); const b = store.kept(); assert.notEqual(b, a);
  assert.deepEqual(b.map((t, i) => t === a[i]), [true, false, true], 'the two others are the same objects'); assert.equal(b[1].fields.note, 'new');
});

test('PSE-T11 s3 nobody can change a kept ticket', () => {
  const { store } = desk(); const [t] = store.kept(); assert.throws(() => { t.name = 'x'; }, TypeError); assert.throws(() => { t.fields.x = 1; }, TypeError); assert.throws(() => { store.kept().push(1); }, TypeError);
});

test('PSE-T11 s4 the readers that only look take the kept tickets', () => {
  const src = startText().split('\n');
  for (const [what, word] of [['pending', 'createPending('], ['branches', 'openBranches({'], ['steps', 'openBranchSteps({']]) { const line = src.find((l) => l.includes(word)); assert.ok(line, what); assert.match(line, /tickets: \(\) => store\??\.kept\(\)|[{,] tickets,/, what); assert.doesNotMatch(line, /store\??\.list\(\)/, what); }
  // 2027-01-01 (T-0425): in the repos module both take the name `tickets`, and it is the kept list, asked for and not copied
  const repos = readFileSync(new URL('../src/modules/repos/index.mjs', import.meta.url), 'utf8'); assert.deepEqual(repos.match(/\btickets = [^;]*/g), ['tickets = () => ctx.store?.kept() ?? []']);
});
