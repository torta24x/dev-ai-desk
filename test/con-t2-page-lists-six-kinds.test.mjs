// CON-T2 [sev:high] Dev Desk T-0425: Settings > Connectors lists the six kinds; with none saved it says so and shows a checklist.
// Owner words (lead, 1 Jan 2027, verbatim): "Each: add, test connection, remove, status dot, like Claude's connector list."
// "It ends on the Connectors page with zero connectors and a first-run checklist."
// §1 GET /api/connectors for an owner: the 6 kinds in order, only Public URL and Notify optional, no connectors, a checklist of 5
// §2 each kind names its fields (a secret field is marked, never valued); no secret key of a kind is a plain field
// §3 asking makes nothing: no connectors.json, no key folder, no audit table, no tries file (A6)
// §4 the page address /settings/connectors serves the board page to an owner on this machine
// Red first: the route does not exist (404 not_found), so §1 to §4 fail on the first status check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { startConnectorDesk, auditRows } from './fixtures/connectors-desk.mjs';

const ORDER = ['server', 'repo', 'github', 'claude', 'public', 'notify'];

test('CON-T2 §1: six kinds in order, two optional, none saved, a checklist of five', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop());
  const r = await d.list(); assert.equal(r.status, 200, `GET /api/connectors: ${r.status} ${r.text.slice(0, 120)}`);
  const a = r.json; assert.equal(a.on, true); assert.equal(a.version, 1);
  const kinds = Array.isArray(a.kinds) ? a.kinds : Object.entries(a.kinds).map(([id, k]) => ({ id, ...k }));
  const idOf = (k) => k.id ?? k.kind; assert.deepEqual(kinds.map(idOf), ORDER);
  assert.deepEqual(kinds.filter((k) => k.optional).map(idOf), ['public', 'notify']);
  for (const k of kinds) assert.ok(typeof k.label === 'string' && k.label.length > 0 && Array.isArray(k.fields) && k.fields.length > 0, `${idOf(k)} has a label and fields`);
  assert.deepEqual(kinds.map((k) => k.label), ['Server', 'Repo', 'GitHub', 'Claude account', 'Public URL', 'Notify']);
  assert.deepEqual(a.connectors, []);
  assert.equal(a.checklist.length, 5);
  assert.deepEqual(a.checklist.filter((c) => c.kind).map((c) => c.kind), ['server', 'repo', 'github', 'claude']);
  assert.ok(a.checklist.some((c) => c.id === 'passcode' && c.done === true), 'the owner has a passcode: that item is done');
  for (const c of a.checklist.filter((x) => x.kind)) assert.equal(c.done, false, `${c.kind} is not done with no connector`);
  assert.equal(a.broken ?? null, null); assert.equal(a.restart, false);
});

test('CON-T2 §2: the fields of each kind are named; the secret fields are marked and hold no value', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop());
  const a = (await d.list()).json; const kinds = Array.isArray(a.kinds) ? a.kinds : Object.entries(a.kinds).map(([id, k]) => ({ id, ...k }));
  const by = Object.fromEntries(kinds.map((k) => [k.id ?? k.kind, k]));
  assert.ok(by.server.fields.some((f) => f.key === 'host' && f.required === true));
  assert.ok(by.github.fields.some((f) => f.key === 'token' && f.secret === true));
  assert.ok(by.notify.fields.some((f) => f.key === 'url' && f.secret === true), 'the webhook address is a secret');
  for (const k of kinds) for (const f of k.fields) assert.ok(!('value' in f) && !('default' in f && f.secret), `${k.id} ${f.key}: a field holds no value`);
  assert.ok(!by.server.fields.some((f) => f.secret), 'a Server has no secret field in v1 (the key is a path)');
});

test('CON-T2 §3: asking for the list writes nothing', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop());
  const before = Object.keys(d.files()); const ok = await d.list(); assert.equal(ok.status, 200);
  await d.get('/api/connectors/prompt');
  assert.equal(d.connectorFile(), null, 'connectors.json is made by the first change only');
  assert.ok(!existsSync(d.keyDir) || readdirSync(d.keyDir).length === 0, 'no key before the first secret');
  assert.ok(!existsSync(join(d.board, 'connector-tries.log')));
  assert.equal(await auditRows(d.board), null, 'no audit table before the first change');
  assert.deepEqual(Object.keys(d.files()).filter((k) => /connector/.test(k)), before.filter((k) => /connector/.test(k)));
});

test('CON-T2 §4: /settings/connectors is the board page for an owner on this machine', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop());
  const r = await d.get('/settings/connectors'); assert.equal(r.status, 200, `the page address: ${r.status}`);
  assert.match(r.headers['content-type'], /text\/html/); assert.match(r.text, /<main|<body/i);
  const root = await d.get('/'); assert.equal(r.text, root.text, 'one page file serves every address');
});
