// CON-T15 [sev:critical] Dev Desk T-0425: each change wants the passcode again; nothing changes without it.
// Owner words (lead, 1 Jan 2027, verbatim): "To set, change or remove one: the desk passcode is typed again."
// §1 missing, wrong, and the passcode of owner2 in the name of owner1: refused (bad_passcode 401), on add, remove, secret, import; bytes equal
// §2 five wrong tries, then the 6th call (even a right passcode) is locked (429); the lock holds for every route
// §3 six wrong tries in the name of owner1 do not lock owner2
// §4 an owner with no passcode at all: 409 no_passcode, with the command as the fix; nothing saved
// §5 two changes need two passcodes (nothing is remembered); a test (no passcode) and a list still work
// §6 the tries file holds time and name only; never a passcode
// Red first: no route (404) so the control (a right passcode changes) fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { startConnectorDesk, PASS, sameTree } from './fixtures/connectors-desk.mjs';

const REPO = { kind: 'repo', name: 'my-app', path: '/tmp/zz-none' };
async function withOne(t, o) { const d = await startConnectorDesk(o); t.after(() => d.stop()); const a = await d.add(REPO); assert.equal(a.status, 200, `control: a right passcode adds: ${a.status} ${a.text.slice(0, 100)}`); return { d, id: a.json.connectors[0].id }; }
const changes = (d, id) => [['add', (p) => d.add({ ...REPO, name: 'second' }, { passcode: p })], ['remove', (p) => d.remove(id, { passcode: p })], ['secret', (p) => d.secret(id, 'token', 'zzmark-x', { passcode: p })],
  ['unsecret', (p) => d.unsecret(id, 'token', { passcode: p })], ['import', (p) => d.import({ version: 1, connectors: [{ kind: 'public', name: 'desk', url: 'https://desk.example.com' }] }, { passcode: p })]];

test('CON-T15 §1: missing, wrong, or another owner\'s passcode: refused, nothing changes', async (t) => {
  const { d, id } = await withOne(t); const before = d.connectorFile();
  for (const [what, call] of changes(d, id)) for (const p of ['', 'wrong words of owner1', PASS('owner2'), 7, null]) {
    rmSync(join(d.board, 'connector-tries.log'), { force: true }); const r = await call(p); assert.equal(r.status, 401, `${what} with ${JSON.stringify(p)}: ${r.status} ${r.text.slice(0, 80)}`); assert.equal(r.json.error, 'bad_passcode');
  }
  assert.ok(before === d.connectorFile(), 'the files are equal');
});

test('CON-T15 §2: five wrong ones lock the door for every route, also for the right passcode', async (t) => {
  const { d, id } = await withOne(t); const before = d.connectorFile();
  for (let i = 0; i < 5; i++) assert.equal((await d.remove(id, { passcode: `wrong words ${i}` })).status, 401);
  for (const [what, call] of changes(d, id)) { const r = await call(PASS('owner1')); assert.equal(r.status, 429, `${what} after 5 wrong: ${r.status}`); assert.equal(r.json.error, 'locked'); assert.match(r.json.fix ?? r.json.message ?? '', /15 minutes/); }
  assert.ok(before === d.connectorFile(), 'locked: nothing changed');
});

test('CON-T15 §3: six wrong tries in the name of owner1 do not lock owner2', async (t) => {
  const { d } = await withOne(t); for (let i = 0; i < 6; i++) await d.add({ ...REPO, name: `x${i}` }, { passcode: `wrong words ${i}` });
  assert.equal((await d.add({ ...REPO, name: 'by-owner1' })).status, 429, 'owner1 is locked');
  const ok = await d.add({ ...REPO, name: 'by-owner2' }, { who: 'owner2' }); assert.equal(ok.status, 200, `owner2: ${ok.status} ${ok.text.slice(0, 100)}`);
});

test('CON-T15 §4: no passcode set at all: no_passcode and nothing saved', async (t) => {
  const d = await startConnectorDesk({ people: ['owner2', 'viewer1'] }); t.after(() => d.stop());
  for (const p of [PASS('owner1'), '', undefined]) { const r = await d.add(REPO, { who: 'owner1', passcode: p }); assert.equal(r.status, 409, `${r.status} ${r.text.slice(0, 100)}`); assert.equal(r.json.error, 'no_passcode'); assert.match(r.json.fix ?? r.json.message ?? '', /node src\/passcode\.mjs/); }
  assert.equal(d.connectorFile(), null); assert.equal((await d.list({ who: 'owner1' })).status, 200, 'reading is not a change');
});

test('CON-T15 §5: two changes need two passcodes; a test and a list need none', async (t) => {
  const { d, id } = await withOne(t);
  assert.equal((await d.add({ ...REPO, name: 'b' })).status, 200); assert.equal((await d.add({ ...REPO, name: 'c' }, { passcode: '' })).status, 401, 'the second one without a passcode');
  assert.equal((await d.list()).status, 200); assert.notEqual((await d.test(id)).status, 401, 'a test asks for no passcode');
});

test('CON-T15 §6: the tries file holds time and name, never a passcode', async (t) => {
  const { d } = await withOne(t); assert.ok(!existsSync(join(d.board, 'connector-tries.log')), 'no tries file before the first wrong one');
  await d.add({ ...REPO, name: 'x' }, { passcode: 'wrong words of owner1 zzz' }); await d.add({ ...REPO, name: 'y' }, { passcode: 'wrong words of owner1 zzz' });
  const text = readFileSync(join(d.board, 'connector-tries.log'), 'utf8'); const lines = text.split('\n').filter(Boolean);
  assert.equal(lines.length, 2); for (const l of lines) assert.match(l, /^\d{4}-\d\d-\d\dT[\d:.]+Z owner1$/); assert.ok(!text.includes('zzz') && !text.includes(PASS('owner1')));
});
