// CON-T16 [sev:high] Dev Desk T-0425: each change leaves one audit row: who, when, which connector, what. Never a value.
// Owner words (lead, 1 Jan 2027, verbatim): "An audit row for each change: who, when, which connector, what (set, changed, removed), never the value."
// §1 no table before the first change; then one row for each of add, change, remove, secret_set, secret_changed, secret_removed, secret_dropped, import
// §2 a row names the id (never the name), the person, the door; no column holds the marker, a spelling of it, or a number equal to its length
// §3 a refused try has a row (who, code, ok 0); 20 refused tries by one name with one code in one minute make one row
// §4 GET /api/connectors gives the last 20 rows
// Red first: no route (404), so the first add fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startConnectorDesk, auditRows, marker, holds, PASS } from './fixtures/connectors-desk.mjs';

test('CON-T16 §1 §2: each kind of change has its row and no row holds a value', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop()); const m = marker();
  assert.equal(await auditRows(d.board), null, 'no table before the first change'); await d.list(); assert.equal(await auditRows(d.board), null, 'a read makes none');
  const a = await d.add({ kind: 'github', name: 'someone', login: 'someone' }); assert.equal(a.status, 200, `${a.status} ${a.text.slice(0, 100)}`); const id = a.json.connectors[0].id;
  await d.change(id, { kind: 'github', name: 'someone-else', login: 'someone' });
  await d.secret(id, 'token', m); await d.secret(id, 'token', `${m}-two`);
  await d.change(id, { kind: 'github', name: 'someone-else', login: 'someone2' }); // the address changes: the secret is dropped
  await d.secret(id, 'token', m); await d.unsecret(id, 'token');
  await d.import({ version: 1, connectors: [{ kind: 'public', name: 'desk', url: 'https://desk.example.com' }] });
  await d.remove(id);
  const rows = await auditRows(d.board); assert.ok(rows, 'the table exists');
  for (const action of ['add', 'change', 'remove', 'secret_set', 'secret_changed', 'secret_removed', 'secret_dropped', 'import']) assert.ok(rows.some((r) => r.action === action && r.ok === 1), `a row for ${action}: ${rows.map((r) => r.action)}`);
  for (const r of rows) { assert.equal(r.who, 'owner1'); assert.equal(r.door, 'local'); assert.match(r.at, /^\d{4}-\d\d-\d\dT/); if (r.connector) assert.match(r.connector, /^c_[0-9a-f]{12}$/, 'the id, never the name'); }
  assert.ok(!holds(JSON.stringify(rows), m), 'a row holds the marker'); assert.ok(!JSON.stringify(rows).includes('someone-else'), 'a row holds a name');
  for (const r of rows) for (const v of Object.values(r)) assert.ok(v !== m.length && v !== String(m.length), `a column equals the length of the secret: ${v}`);
  assert.equal(rows.filter((r) => r.action === 'secret_set').length, 2);
});

test('CON-T16 §3: a refused try has a row; 20 of one name and code make one', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop());
  assert.equal((await d.add({ kind: 'repo', name: 'x', path: '/tmp/zz-none' }, { passcode: 'wrong words of owner1' })).status, 401);
  let rows = await auditRows(d.board); assert.ok(rows?.some((r) => r.ok === 0 && r.who === 'owner1' && r.reason === 'bad_passcode'), 'a wrong passcode has a row');
  const d2 = await startConnectorDesk(); t.after(() => d2.stop());
  for (let i = 0; i < 20; i++) await d2.add({ kind: 'repo', name: `x${i}`, path: '/tmp/zz-none' }, { passcode: `wrong words ${i}` });
  rows = await auditRows(d2.board); const by = (code) => rows.filter((r) => r.who === 'owner1' && r.reason === code);
  assert.equal(by('bad_passcode').length, 1, `20 wrong tries: ${by('bad_passcode').length} rows`); assert.ok(by('locked').length <= 1, 'the lock: at most one row'); assert.ok(rows.length <= 2);
});

test('CON-T16 §4: the page gets the last 20 rows', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop()); let last;
  for (let i = 0; i < 23; i++) { last = await d.add({ kind: 'repo', name: `app-${i}`, path: '/tmp/zz-none' }); assert.equal(last.status, 200, `add ${i}: ${last.status}`); }
  const a = (await d.list()).json.audit; assert.equal(a.length, 20); const newest = last.json.connectors.find((c) => c.name === 'app-22').id;
  assert.ok(a.some((r) => r.connector === newest), 'the newest row is in'); assert.ok(a.every((r) => !('value' in r)));
});
