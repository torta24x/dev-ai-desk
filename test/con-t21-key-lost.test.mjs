// CON-T21 [sev:high] Dev Desk T-0425: a lost key file never stops the desk and never makes a new key by itself.
// Owner words (lead, 1 Jan 2027, verbatim): "At rest: the OS keychain when there is one, else AES-256-GCM with a key from a 0600 file outside the repo".
// §1 the key file is removed: the desk starts, the settings stay, each secret says "again" (must be entered again), no key file is made at start or by a read or a test
// §2 the next set makes a new key (32 bytes, 0600, folder 0700), the old connectors.json is set aside, the other old secrets stay "again"
// §3 a key file that others can read: "key_unsafe" with "chmod 600" as the fix; the desk starts; a set is refused; nothing is repaired by the desk
// Red first: no route (404), so the add fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, statSync, rmSync, chmodSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startConnectorDesk, marker } from './fixtures/connectors-desk.mjs';

const keyFiles = (d) => { try { return readdirSync(d.keyDir); } catch { return []; } };
async function two(t) { const d = await startConnectorDesk(); t.after(() => d.stop()); const ids = [];
  for (const [name, login] of [['one', 'someone'], ['two', 'someone2']]) { const a = await d.add({ kind: 'github', name, login }); assert.equal(a.status, 200, `${a.status} ${a.text.slice(0, 100)}`); ids.push(a.json.connectors.at(-1).id); assert.equal((await d.secret(ids.at(-1), 'token', marker())).status, 200); }
  assert.equal(keyFiles(d).length, 1, 'one key file after the first set'); return { d, ids }; }
const states = async (d) => Object.fromEntries((await d.list()).json.connectors.map((c) => [c.name, c.secrets.token]));

test('CON-T21 §1: no key file: the desk starts, settings stay, secrets say "again", no key is made', async (t) => {
  const { d } = await two(t); assert.deepEqual(await states(d), { one: 'set', two: 'set' }); await d.halt(); rmSync(d.keyDir, { recursive: true, force: true }); await d.start();
  const list = await d.list(); assert.equal(list.status, 200); assert.deepEqual(await states(d), { one: 'again', two: 'again' }); assert.deepEqual(list.json.connectors.map((c) => c.login), ['someone', 'someone2']);
  assert.ok(!list.json.connectors.some((c) => c.secrets.token === 'not set'), 'not "not set": it was set, and must be entered again');
  const tr = await d.test(list.json.connectors[0].id); assert.equal(tr.status, 200); assert.deepEqual(keyFiles(d), [], 'a read and a test make no key');
});

test('CON-T21 §2: the next set makes a new key and sets the old file aside', async (t) => {
  const { d, ids } = await two(t); const old = d.connectorFile(); await d.halt(); rmSync(d.keyDir, { recursive: true, force: true }); await d.start();
  const m = marker(); const s = await d.secret(ids[0], 'token', m); assert.equal(s.status, 200, `${s.status} ${s.text.slice(0, 120)}`); assert.deepEqual(s.json, { id: ids[0], field: 'token', state: 'set' });
  const keys = keyFiles(d); assert.equal(keys.length, 1); const file = join(d.keyDir, keys[0]); assert.equal(statSync(file).size, 32); assert.equal(statSync(file).mode & 0o777, 0o600); assert.equal(statSync(d.keyDir).mode & 0o777, 0o700);
  assert.deepEqual(await states(d), { one: 'set', two: 'again' }, 'the other secret stays "again": its text is of no use any more');
  const aside = readdirSync(d.board).filter((f) => /^connectors\.json\./.test(f)); assert.ok(aside.length >= 1, `the old file is set aside: ${readdirSync(d.board)}`); assert.equal(readFileSync(join(d.board, aside[0]), 'utf8'), old, 'byte for byte');
  await d.restart(); assert.deepEqual(await states(d), { one: 'set', two: 'again' }, 'and it holds after a start');
});

test('CON-T21 §3: a key file that others can read: key_unsafe with a chmod fix; the desk does not repair it', async (t) => {
  const { d, ids } = await two(t); const file = join(d.keyDir, keyFiles(d)[0]); chmodSync(file, 0o644);
  await d.restart(); const list = await d.list(); assert.equal(list.status, 200, 'it starts');
  const s = await d.secret(ids[0], 'token', marker()); assert.equal(s.status, 409); assert.equal(s.json.error, 'key_unsafe'); assert.match(`${s.json.fix ?? ''} ${s.json.message ?? ''}`, /chmod 600/);
  assert.equal(statSync(file).mode & 0o777, 0o644, 'the desk did not change the mode'); assert.ok(!['set'].includes((await states(d)).one), 'an unsafe key opens nothing');
  rmSync(file); await d.restart(); const inside = await d.secret(ids[0], 'token', marker()); assert.equal(inside.status, 200);
});
