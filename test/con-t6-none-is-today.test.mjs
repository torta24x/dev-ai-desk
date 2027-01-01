// CON-T6 [sev:critical] Dev Desk T-0425: with no connector, the desk is the desk of today; a bad file never stops the start.
// Owner words (lead, 1 Jan 2027, verbatim): "Our own desk keeps working: ... no behaviour change."
// §1 a real start with no connectors.json: no connector file, no key folder, no table, no line about connectors; the same files and lines as with an empty list
// §2 a connectors.json that cannot be used (bad JSON, wrong version, no list): it starts, one line names the file and a code, every other answer is as before
// §3 a file whose connectors each carry a bad value: it starts; each bad connector is not used; one line names an id and a code and never a value
// §4 a bad connector gives nothing to the readers (the good one next to it does)
// Red first: §1 passes on a desk with no connector code at all (it is the red line of A6) but the empty-list and the route checks fail; §2 to §4 fail at GET /api/connectors (404).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { rmSync } from 'node:fs';
import { startConnectorDesk, gitFolder, scratch } from './fixtures/connectors-desk.mjs';

const quiet = (name) => !/-(wal|shm|journal)$/.test(name) && !/^activity-last|^chain-flow-log/.test(name);
const filesOf = (d) => readdirSync(d.board).filter(quiet).sort();
const lineWords = (d) => d.out().split('\n').filter((l) => /sign-in|sign in|Dev-orch on|public listener|connector/i.test(l)).map((l) => l.replaceAll(String(d.L), '<port>').replaceAll(String(d.P), '<port>').replaceAll(d.dir, '<dir>')).sort();
const boardKeys = async (d) => { const r = await d.get('/api/board'); return { status: r.status, keys: Object.keys(r.json ?? {}).sort(), tickets: r.json?.tickets?.length }; };

test('CON-T6 §1: no connectors.json: no file, no key folder, no line; an empty list makes only its own file', async (t) => {
  const none = await startConnectorDesk(); t.after(() => none.stop());
  assert.equal(none.connectorFile(), null); assert.ok(!existsSync(none.keyDir), 'no key folder'); assert.ok(!existsSync(join(none.board, 'connector-tries.log')));
  assert.ok(filesOf(none).every((f) => !/connector/.test(f)), `files: ${filesOf(none)}`); assert.ok(!/connector/i.test(none.out()), `a line about connectors: ${none.out()}`);
  const list = await none.list(); assert.equal(list.status, 200, 'the route answers for an owner with nothing saved'); assert.equal(none.connectorFile(), null, 'and it writes nothing');
  const empty = await startConnectorDesk({ connectorsFile: { version: 1, connectors: [] } }); t.after(() => empty.stop());
  assert.ok(!/connector/i.test(empty.out()), `an empty list logs nothing: ${empty.out()}`); assert.ok(!existsSync(empty.keyDir));
  assert.deepEqual(filesOf(empty).filter((f) => f !== 'connectors.json'), filesOf(none), 'the same files');
  assert.deepEqual(lineWords(empty), lineWords(none)); assert.deepEqual(await boardKeys(empty), await boardKeys(none));
});

for (const [name, text, code] of [['not JSON', '{ nope', 'bad_json'], ['wrong version', '{"version":2,"connectors":[]}', 'bad_version'], ['no list', '{"version":1,"connectors":{}}', 'bad_file']]) {
  test(`CON-T6 §2: a connectors.json that is ${name}: the desk starts, one line, a change is refused`, async (t) => {
    const base = await startConnectorDesk(); t.after(() => base.stop());
    const d = await startConnectorDesk({ connectorsFile: text }); t.after(() => d.stop());
    const lines = d.out().split('\n').filter((l) => /connectors/.test(l)); assert.equal(lines.length, 1, `one line: ${lines.join(' | ')}`);
    assert.ok(lines[0].includes(join(d.board, 'connectors.json')) && lines[0].includes(code), `the line names the file and ${code}: ${lines[0]}`);
    assert.ok(!lines[0].includes(text), 'no text of the file'); assert.deepEqual(await boardKeys(d), await boardKeys(base));
    const a = (await d.list()); assert.equal(a.status, 200); assert.equal(a.json.broken?.code, code);
    const bytes = d.connectorFile(); const c = await d.add({ kind: 'repo', name: 'my-app', path: '/tmp/zz-none' }); assert.equal(c.status, 409); assert.equal(c.json.error, 'connectors_broken');
    assert.equal(d.connectorFile(), bytes, 'nothing written');
  });
}

test('CON-T6 §3 §4: each bad value: the desk starts, that connector is not used, one line names an id and a code and no value', async (t) => {
  const area = scratch(); t.after(() => rmSync(area, { recursive: true, force: true })); const dir = await gitFolder(join(area, 'good-app'), { branches: [] });
  const shared = join(area, 'wide'); mkdirSync(shared); chmodSync(shared, 0o777); const hash = 'a'.repeat(64);
  const row = (n, c) => ({ id: `c_00000000000${n}`, addedAt: '2027-01-01T00:00:00.000Z', changedAt: '2027-01-01T00:00:00.000Z', ...c });
  const rows = [row(1, { kind: 'server', name: 'host-dash', host: '-oProxyCommand=touch-zz' }), row(2, { kind: 'server', name: 'reserved-name', host: 'server.example.com', machine: 'reports', inboxHash: hash }),
    row(3, { kind: 'repo', name: 'my app!', path: dir }), row(4, { kind: 'repo', name: 'dots', path: dir, dev: 'a..b' }), row(5, { kind: 'claude', name: 'wide-open', configDir: shared }),
    row(6, { kind: 'server', name: 'key-up', host: 'server.example.com', keyPath: '/home/someone/../other/key' }), row(7, { kind: 'repo', name: 'good-app', path: dir })];
  const want = { 1: 'bad_value', 2: 'reserved_machine', 3: 'bad_name', 4: 'bad_value', 5: 'unsafe_folder', 6: 'bad_value' };
  const d = await startConnectorDesk({ connectorsFile: { version: 1, desk: '0123456789abcdef0123456789abcdef', connectors: rows } }); t.after(() => d.stop());
  const lines = d.out().split('\n').filter((l) => /connector/i.test(l));
  for (const [n, code] of Object.entries(want)) { const id = `c_00000000000${n}`; const mine = lines.filter((l) => l.includes(id)); assert.ok(mine.length >= 1, `a line names ${id}: ${lines.join(' | ')}`); assert.ok(mine.some((l) => l.includes(code)), `${id}: ${code} in ${mine.join(' | ')}`); }
  assert.ok(!lines.some((l) => l.includes('c_000000000007')), 'the good one is not named');
  for (const secretish of ['-oProxyCommand', 'my app!', 'a..b', hash]) assert.ok(!d.out().includes(secretish), `a line holds the value ${secretish}`);
  const a = await d.list(); assert.equal(a.status, 200);
  for (const [n, code] of Object.entries(want)) { const r = a.json.connectors.find((c) => c.id === `c_00000000000${n}`); assert.ok(r, `row ${n} is shown`); assert.ok(JSON.stringify(r.test ?? r).includes(code) || JSON.stringify(r).includes(code), `row ${n} shows ${code}`); }
  assert.equal(a.json.connectors.find((c) => c.id === 'c_000000000007').live, true);
  const b = await until(d); assert.ok(b.includes('good-app'), 'the good repo is read'); for (const bad of ['my app!', 'dots', 'host-dash']) assert.ok(!b.includes(bad), `${bad} reaches Branches`);
});
async function until(d) { const end = Date.now() + 20000; let x = ''; while (Date.now() < end) { x = (await d.get('/api/branches')).text; if (x.includes('good-app')) return x; await new Promise((ok) => setTimeout(ok, 400)); } return x; }
