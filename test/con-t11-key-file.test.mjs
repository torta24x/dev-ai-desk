// CON-T11 (T-0425, [sev: critical]): "Take the maximum security route." (owner) The key file is private and lies apart from what it opens.
// s1 32 bytes, 0600, in a folder 0700 · s2 never inside the repo or the data folder, also through a link · s3 one that others can read, a link or a wrong size is refused with its fix
// s4 a lost key: "again", nothing is made at an opening; the next set makes a key and keeps the old file aside
import assert from 'node:assert/strict';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { keyDirOf, openConnectors } from '../src/connectors.mjs';

function rig(keys = (top) => join(top, 'keys')) {
  const top = mkdtempSync(join(tmpdir(), 'con11-')), dataDir = join(top, 'data'), root = join(top, 'repo'), keyDir = keys(top); for (const d of [dataDir, root]) mkdirSync(d);
  const open = () => openConnectors({ dataDir, keyDir, root, home: top, log: () => {} }), c = open(), { id } = c.add({ kind: 'github', name: 'a', login: 'a' });
  return { top, dataDir, root, keyDir, open, c, id, key: () => join(keyDir, readdirSync(keyDir)[0]) };
}
test('s1 the key file and its folder', () => {
  const x = rig(); x.c.secrets.set(x.id, 'token', 'value'); const desk = JSON.parse(readFileSync(x.c.file, 'utf8')).desk;
  assert.deepEqual(readdirSync(x.keyDir), [desk]); const st = lstatSync(x.key()); assert.equal(st.mode & 0o777, 0o600); assert.equal(st.size, 32); assert.equal(statSync(x.keyDir).mode & 0o777, 0o700);
  const before = readFileSync(x.key()); x.c.secrets.set(x.id, 'token', 'other'); assert.deepEqual(readFileSync(x.key()), before, 'one key for all');
  assert.equal(keyDirOf({ HOME: '/home/someone' }), '/home/someone/.config/dev-desk/connector-keys'); assert.equal(keyDirOf({ HOME: '/home/someone', DESK_KEY_DIR: '/opt/keys' }), '/opt/keys');
});
test('s2 a key folder inside the repo or the data folder is refused', () => {
  for (const keys of [(t) => join(t, 'repo', 'keys'), (t) => join(t, 'data', 'a', 'b'), (t) => join(t, 'data'), (t) => { symlinkSync(join(t, 'data'), join(t, 'link')); return join(t, 'link', 'keys'); }]) {
    const x = rig(keys); assert.throws(() => x.c.secrets.set(x.id, 'token', 'value'), { code: 'key_place' }); assert.equal(x.c.secrets.state(x.id, 'token'), 'not set');
  }
  const near = rig((t) => join(t, 'database')); near.c.secrets.set(near.id, 'token', 'value'); // only the start of the name is the same
});
test('s3 a key file that is not private is refused', () => {
  const cases = [['644', (x) => chmodSync(x.key(), 0o644), 'chmod 600 '], ['640', (x) => chmodSync(x.key(), 0o640), 'chmod 600 '], ['folder', (x) => chmodSync(x.keyDir, 0o777), 'chmod 700 '],
    ['short', (x) => writeFileSync(x.key(), 'short'), 'chmod 600 '], ['link', (x) => { const k = x.key(), to = join(x.top, 'moved'); renameSync(k, to); symlinkSync(to, k); }, 'chmod 600 ']];
  for (const [what, harm, fix] of cases) {
    const x = rig(); x.c.secrets.set(x.id, 'token', 'value'); harm(x); const unsafe = (e) => e.code === 'key_unsafe' && e.reason.startsWith(fix);
    assert.throws(() => x.c.secrets.withSecret(x.id, 'token', () => assert.fail('no value')), unsafe, what); assert.throws(() => x.c.secrets.set(x.id, 'token', 'new'), unsafe, what); assert.equal(x.c.secrets.state(x.id, 'token'), 'again');
  }
});
test('s4 a lost key', () => {
  const x = rig(); x.c.secrets.set(x.id, 'token', 'value'); const hook = x.c.add({ kind: 'notify', name: 'phone' }).id; x.c.secrets.set(hook, 'url', 'https://hook.example.com/x'); rmSync(x.key());
  const c = x.open(); assert.equal(c.count(), 2); assert.deepEqual([c.secrets.state(x.id, 'token'), c.secrets.state(hook, 'url')], ['again', 'again']); assert.deepEqual(readdirSync(x.keyDir), [], 'no key is made by looking'); assert.throws(() => c.secrets.withSecret(x.id, 'token', () => 1), { code: 'again' });
  c.secrets.set(x.id, 'token', 'new'); assert.equal(c.secrets.withSecret(x.id, 'token', (v) => v), 'new'); assert.equal(c.secrets.state(hook, 'url'), 'again'); assert.equal(readdirSync(x.dataDir).filter((f) => f.includes('.bad-')).length, 1); assert.equal(JSON.parse(readFileSync(c.file, 'utf8')).connectors[1].secrets.url.sealed, undefined);
  assert.equal(x.open().secrets.state(x.id, 'token'), 'set'); assert.ok(existsSync(c.file));
});
