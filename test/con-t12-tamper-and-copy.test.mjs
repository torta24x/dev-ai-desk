// CON-T12 (T-0425, [sev: critical]): "Take the maximum security route." (owner) A sealed text that was changed or copied does not open.
// s1 one changed byte of nonce, text or tag · s2 copied to another connector, another field, another desk · s3 a cut or foreign form · s4 a clear value in the file is not used
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { seal, unseal } from '../src/connector-secrets.mjs';
import { openConnectors } from '../src/connectors.mjs';

function rig() {
  const top = mkdtempSync(join(tmpdir(), 'con12-')), dataDir = join(top, 'data'); mkdirSync(dataDir); const log = [];
  const open = () => openConnectors({ dataDir, keyDir: join(top, 'keys'), root: join(top, 'repo'), home: top, log: (m) => log.push(m) }), c = open(), a = c.add({ kind: 'github', name: 'a', login: 'a' }).id, b = c.add({ kind: 'github', name: 'b', login: 'b' }).id;
  c.secrets.set(a, 'token', 'value of a'); c.secrets.set(b, 'token', 'value of b'); const edit = (fn) => { const d = JSON.parse(readFileSync(c.file, 'utf8')); fn(d); writeFileSync(c.file, JSON.stringify(d)); return open(); };
  return { a, b, c, edit, log };
}
const never = (c, id) => { assert.equal(c.secrets.state(id, 'token'), 'again'); assert.throws(() => c.secrets.withSecret(id, 'token', () => assert.fail('a value came out')), { code: 'again' }); };
test('s1 each part is guarded', () => {
  for (const part of [1, 2, 3]) for (const at of ['first', 'last']) { const x = rig(); never(x.edit((d) => { const s = d.connectors[0].secrets.token, p = s.sealed.split('.'), raw = Buffer.from(p[part], 'base64url'); raw[at === 'first' ? 0 : raw.length - 1] ^= 1; p[part] = raw.toString('base64url'); s.sealed = p.join('.'); }), x.a); }
});
test('s2 a copied text does not open', () => {
  let x = rig(); let c = x.edit((d) => { d.connectors[1].secrets = structuredClone(d.connectors[0].secrets); }); never(c, x.b); assert.equal(c.secrets.withSecret(x.a, 'token', (v) => v), 'value of a');
  const key = Buffer.alloc(32, 7), at = { desk: 'd1', id: 'c_1', field: 'token' }, sealed = seal(key, at, 'value'); assert.equal(unseal(key, at, sealed), 'value');
  for (const other of [{ desk: 'd2' }, { id: 'c_2' }, { field: 'url' }]) assert.equal(unseal(key, { ...at, ...other }, sealed), null); assert.equal(unseal(Buffer.alloc(32, 8), at, sealed), null); assert.notEqual(seal(key, at, 'value'), sealed, 'a new nonce each time');
});
test('s3 no other form opens', () => {
  const key = Buffer.alloc(32, 7), at = { desk: 'd', id: 'i', field: 'f' }, s = seal(key, at, 'value'), [v, n, t, g] = s.split('.');
  for (const bad of ['', null, 'v1', `v2.${n}.${t}.${g}`, `${v}.${n}.${t}`, `${s}.x`, `${v}.${n}.${t}.${g.slice(0, 8)}`, `${v}.${n}..${g}`, `${v}.${n}.${t}.${g}=`]) assert.equal(unseal(key, at, bad), null, String(bad).slice(0, 20));
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', twin = g.slice(0, -1) + A[A.indexOf(g.at(-1)) ^ 1]; assert.deepEqual(Buffer.from(twin, 'base64url'), Buffer.from(g, 'base64url')); assert.equal(unseal(key, at, `${v}.${n}.${t}.${twin}`), null, 'another spelling of the same bytes');
});
test('s4 a clear value in the file is not used, and not said', () => {
  for (const put of [(r) => { r.secrets.token = 'MARKER'; }, (r) => { r.token = 'MARKER'; }, (r) => { r.secrets.token = { store: 'file', sealed: 'MARKER' }; }]) {
    const x = rig(), c = x.edit((d) => put(d.connectors[0])); assert.equal(c.count(), 1); const v = c.view({}), row = v.connectors[0]; assert.equal(row.unused, 'secret_in_file'); assert.match(row.test.fix, /make a new secret/); assert.ok(!JSON.stringify([v, x.log]).includes('MARKER')); assert.match(x.log[0], /^connectors: 1 connector is not used \(c_[0-9a-f]{12}: secret_in_file\)$/);
    c.remove(x.a); assert.equal(c.view({}).connectors.length, 1);
  }
});
