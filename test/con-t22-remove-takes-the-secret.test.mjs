// CON-T22 [sev:high] Dev Desk T-0425: remove deletes the secret too.
// Owner words (lead, 1 Jan 2027, verbatim): "Write-only ... To set, change or remove one: the desk passcode is typed again."
// §1 remove a connector: no sealed text, no id, no name is left in connectors.json or in a temp file; the marker is in no file of the data folder or the key folder
// §2 remove only the secret: the connector stays, the sealed text goes, the state is "not set", an audit row secret_removed
// §3 the sealed text of a removed connector does not come back from an older file: after a restart the list is empty
// Keychain: cut today (verdict R14): every secret says store "file"; this test holds the sealed text only.
// Red first: no route (404), so the add fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startConnectorDesk, marker, holds, auditRows, tree } from './fixtures/connectors-desk.mjs';

async function armed(t) { const d = await startConnectorDesk(); t.after(() => d.stop()); const m = marker(); const a = await d.add({ kind: 'github', name: 'someone', login: 'someone' }); assert.equal(a.status, 200, `${a.status} ${a.text.slice(0, 100)}`);
  const id = a.json.connectors[0].id; assert.equal((await d.secret(id, 'token', m)).status, 200); const file = JSON.parse(d.connectorFile()); assert.equal(file.connectors[0].secrets.token.store, 'file', 'store "file" (no keychain today)'); assert.match(file.connectors[0].secrets.token.sealed, /^v1\./); return { d, id, m }; }

test('CON-T22 §1: remove takes the sealed text with it', async (t) => {
  const { d, id, m } = await armed(t); const r = await d.remove(id); assert.equal(r.status, 200);
  const text = d.connectorFile(); assert.ok(text === null || (!/sealed|v1\./.test(text) && !text.includes(id)), `connectors.json after remove: ${text}`);
  for (const [k, v] of Object.entries(tree(d.board, d.keyDir))) { assert.ok(!holds(v, m), `${k} holds the marker`); assert.ok(!/\.tmp$|\.new$|~$/.test(k) || !v.toString().includes('v1.'), `${k}: a temp file keeps a sealed text`); }
  assert.ok(!holds(d.out(), m));
});

test('CON-T22 §2: remove only the secret', async (t) => {
  const { d, id } = await armed(t); const r = await d.unsecret(id, 'token'); assert.equal(r.status, 200); assert.equal(r.json.state, 'not set');
  const file = JSON.parse(d.connectorFile()); assert.equal(file.connectors.length, 1); assert.ok(!JSON.stringify(file).includes('sealed'), 'no sealed text left');
  assert.ok((await auditRows(d.board)).some((x) => x.action === 'secret_removed' && x.connector === id && x.ok === 1));
  assert.equal((await d.list()).json.connectors[0].secrets.token, 'not set');
});

test('CON-T22 §3: after a restart the removed connector is gone', async (t) => {
  const { d, id } = await armed(t); assert.equal((await d.remove(id)).status, 200); await d.restart(); assert.deepEqual((await d.list()).json.connectors, []);
});
