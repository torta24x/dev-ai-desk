// CON-T13 [sev:critical] Dev Desk T-0425: a secret is write-only: set or not set, never a value, a part of it, or its length.
// Owner words (lead, 1 Jan 2027, verbatim): "Write-only in the page: it shows "set" or "not set", never the value, not a part of it, not its length.
// No answer of any route holds it, for an owner neither."
// §1 markers of 1, 20 and 4096 bytes: no answer of the 7 routes, before or after, holds the marker, its spellings or 8 signs of it; the secret answer is { id, field, state }
// §2 the answers of the three runs have the same byte length (no length leaks); a row shows only "set", "not set" or "again"; no sealed, store, key path or length key
// §3 sealed texts: 1 and 20 bytes give files of the same size (blocks of 256), 4096 gives a larger one, and the file holds no marker
// §4 the page source: a password input with autocomplete off, no name, not in a form; no localStorage, sessionStorage or console call
// Dev Desk T-0448 (changed ask; owner words verbatim: "connect and have a sub window and a sub window that keeps the process sequential. Rather than showing it like this. And even if you want to show it like this after it has been connected, I would want it to be side by side, not one on the left corner and the other on the right corner. That doesn't make a lot of sense. It's very difficult to correlate whether a module has been linked or not."): §4 holds public/connectors.js AND public/connect-walk.js (C11: storage, console and form: each file alone; password and autocomplete: the two together).
// Red first: no route (404), so the first status check of §1 fails; §4 fails on a missing public/connectors.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { startConnectorDesk, marker, markerOf, holds, PASS, ROOT } from './fixtures/connectors-desk.mjs';

const windows = (text, m, n = 8) => { for (let i = 0; i + n <= m.length; i++) if (m.length > n && text.includes(m.slice(i, i + n)) && i >= 'zzmark-'.length) return m.slice(i, i + n); return null; };
const norm = (text) => text.replace(/c_[0-9a-f]{12}/g, 'c_ID').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, 'TIME').replace(/"ms":\d+/g, '"ms":0').replace(/\b1\d{12}\b/g, 'EPOCH');

async function run(value, t) {
  const d = await startConnectorDesk(); t.after(() => d.stop()); const texts = [];
  const note = (r, what) => { texts.push([what, r.text]); return r; };
  const a = note(await d.add({ kind: 'github', name: 'someone', login: 'someone' }), 'add'); assert.equal(a.status, 200, `add: ${a.status} ${a.text.slice(0, 120)}`); const id = a.json.connectors[0].id;
  note(await d.list(), 'list before'); note(await d.get('/api/connectors/prompt'), 'prompt');
  const s = note(await d.secret(id, 'token', value), 'secret'); assert.equal(s.status, 200, `set: ${s.status} ${s.text.slice(0, 120)}`);
  assert.deepEqual(s.json, { id, field: 'token', state: 'set' }, 'the answer is id, field, state and nothing else');
  note(await d.list(), 'list after'); note(await d.test(id), 'test'); note(await d.import({ version: 1, connectors: [{ kind: 'github', name: 'someone', login: 'someone', token: 'set later' }] }, { dryRun: true }), 'import');
  const list = (await d.list()).json; assert.equal(list.connectors[0].secrets.token, 'set');
  const file = d.connectorFile(); return { d, id, texts, file, list };
}

test('CON-T13 §1 §2 §3: three sizes: no value, no part, no length in any answer, and the file is padded', async (t) => {
  const runs = []; for (const n of [1, 20, 4096]) runs.push({ n, value: n === 1 ? 'q' : markerOf(n), ...(await run(n === 1 ? 'q' : markerOf(n), t)) });
  for (const r of runs.filter((x) => x.n > 1)) {
    for (const [what, text] of r.texts) { assert.ok(!holds(text, r.value), `${what}: holds the value of ${r.n} bytes`); assert.equal(windows(text, r.value), null, `${what}: holds a part of the value`); }
    assert.ok(!holds(r.file, r.value), 'connectors.json holds the value'); assert.ok(!holds(r.d.out(), r.value), 'the log holds the value');
  }
  const forbidden = /"(sealed|store|nonce|length|bytes|keyDir)"\s*:/;
  for (const r of runs) for (const [what, text] of r.texts) { assert.ok(!forbidden.test(text), `${what}: a key that shows the store`); assert.ok(!/v1\.[A-Za-z0-9_-]{16,}\./.test(text), `${what}: sealed text`); assert.ok(!text.includes(r.d.keyDir), `${what}: the key path`); }
  const lens = runs.map((r) => r.texts.map(([w, x]) => `${w}:${Buffer.byteLength(norm(x))}`).join(' ')); assert.equal(lens[0], lens[1], `answers of 1 and 20 bytes differ in size:\n${lens[0]}\n${lens[1]}`); assert.equal(lens[1], lens[2], `answers of 20 and 4096 bytes differ in size:\n${lens[1]}\n${lens[2]}`);
  const size = (r) => Buffer.byteLength(r.file); assert.equal(size(runs[0]), size(runs[1]), 'a 1 byte and a 20 byte secret: the same file size (padding)'); assert.ok(size(runs[2]) > size(runs[1]) + 3000, 'a 4096 byte secret fills more blocks');
});

test('CON-T13 §1: a row of the list shows "set" / "not set" and the secret answer for a removal says "not set"', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop()); const a = await d.add({ kind: 'github', name: 'someone', login: 'someone' }); assert.equal(a.status, 200); const id = a.json.connectors[0].id;
  assert.equal(a.json.connectors[0].secrets.token, 'not set'); const m = marker(); assert.equal((await d.secret(id, 'token', m)).json.state, 'set');
  const u = await d.unsecret(id, 'token'); assert.equal(u.status, 200); assert.deepEqual(u.json, { id, field: 'token', state: 'not set' }); assert.ok(!holds(u.text, m));
  for (const bad of ['', 'a\u0000b', 'z'.repeat(4097)]) { const r = await d.secret(id, 'token', bad); assert.equal(r.status, 400, `a value of ${bad.length} signs`); assert.equal(r.json.error, 'bad_secret'); }
  assert.equal((await d.secret(id, 'name', m)).json.error, 'no_field'); assert.equal((await d.secret('c_ffffffffffff', 'token', m)).json.error, 'no_connector');
});

test('CON-T13 §4: the page holds no copy of a secret: password input, autocomplete off, no form, no storage, no console (connectors.js and connect-walk.js)', () => {
  const files = ['public/connectors.js', 'public/connect-walk.js'].map((p) => join(ROOT, p)); for (const f of files) assert.ok(existsSync(f), `${f} must exist`); const srcs = files.map((f) => readFileSync(f, 'utf8')), both = srcs.join('\n');
  assert.match(both, /type\s*[:=]\s*['"]password['"]|type=["']password["']/); assert.match(both, /autocomplete\s*[:=]\s*['"]off['"]|autocomplete=["']off["']/);
  for (const [i, src] of srcs.entries()) { const name = files[i].split('/').at(-1); assert.ok(!/localStorage|sessionStorage|indexedDB|document\.cookie/.test(src), `${name}: no page storage`); assert.ok(!/console\.(log|info|warn|error|debug)/.test(src), `${name}: no console call`); assert.ok(!/<form[\s>]|createElement\(['"]form['"]\)/.test(src), `${name}: the secret input is not in a form`); }
});
