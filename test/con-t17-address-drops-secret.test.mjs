// CON-T17 [sev:high] Dev Desk T-0425: the address of a connector cannot change while its secret stays.
// Owner words (lead, 1 Jan 2027, verbatim): "Given only to the local process that needs it": a token set for one login must not be sent to another.
// §1 change the login: the token is "not set", the sealed text is gone from the file, an audit row secret_dropped, the answer shows "not set"
// §2 change the gh folder (configDir): the same
// §3 change the name only: the token stays "set", the sealed text is the same bytes
// §4 the same change through an import: the same drop
// Red first: no route (404), so the add fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { startConnectorDesk, auditRows, marker } from './fixtures/connectors-desk.mjs';

const sealed = (d) => (JSON.parse(d.connectorFile()).connectors.flatMap((c) => Object.values(c.secrets ?? {}).map((s) => s.sealed)).filter(Boolean));
async function armed(t) { const d = await startConnectorDesk(); t.after(() => d.stop()); const a = await d.add({ kind: 'github', name: 'someone', login: 'someone' }); assert.equal(a.status, 200, `${a.status} ${a.text.slice(0, 100)}`);
  const id = a.json.connectors[0].id; assert.equal((await d.secret(id, 'token', marker())).status, 200); assert.equal(sealed(d).length, 1); return { d, id }; }

test('CON-T17 §1: a new login drops the token', async (t) => {
  const { d, id } = await armed(t); const r = await d.change(id, { kind: 'github', name: 'someone', login: 'someone2' }); assert.equal(r.status, 200);
  assert.equal(r.json.connectors[0].secrets.token, 'not set'); assert.deepEqual(sealed(d), [], 'the sealed text is gone from the file');
  assert.ok((await auditRows(d.board)).some((x) => x.action === 'secret_dropped' && x.connector === id && x.field === 'token'));
});
test('CON-T17 §2: a new gh folder drops the token', async (t) => {
  const { d, id } = await armed(t); const r = await d.change(id, { kind: 'github', name: 'someone', login: 'someone', configDir: join(d.home, 'gh-other') }); assert.equal(r.status, 200);
  assert.equal(r.json.connectors[0].secrets.token, 'not set'); assert.deepEqual(sealed(d), []);
});
test('CON-T17 §3: a new name only keeps the token, byte for byte', async (t) => {
  const { d, id } = await armed(t); const before = sealed(d); const r = await d.change(id, { kind: 'github', name: 'someone renamed', login: 'someone' }); assert.equal(r.status, 200);
  assert.equal(r.json.connectors[0].secrets.token, 'set'); assert.deepEqual(sealed(d), before); assert.ok(!(await auditRows(d.board)).some((x) => x.action === 'secret_dropped'));
});
test('CON-T17 §4: an import with another login drops it too', async (t) => {
  const { d } = await armed(t); const r = await d.import({ version: 1, connectors: [{ kind: 'github', name: 'someone', login: 'someone3', token: 'set later' }] }); assert.equal(r.status, 200, `${r.status} ${r.text.slice(0, 120)}`);
  assert.equal(r.json.changed.length, 1); assert.deepEqual(sealed(d), []); assert.equal((await d.list()).json.connectors[0].secrets.token, 'not set');
});
