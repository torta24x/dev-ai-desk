// CON-T20 [sev:critical] Dev Desk T-0425: a secret comes in by POST /api/connectors/secret only; a hostile file is refused as a whole.
// Owner words (lead, 1 Jan 2027, verbatim): "The chat file desk-connectors.json holds "set later" for each secret. An import that carries a value in a secret field
// is refused, and the value is not echoed."
// §1 hostile files by import, import with dryRun and POST /api/connectors: a token in a name, a secret field with a value, a secret-like text, an unknown key,
//    __proto__, kind "constructor", a url with user:pass@, a url with a query: each refused as a whole, the place is named, the value is in no answer, the files are equal
// §2 a file of one good and one bad connector saves neither
// §3 "set later" and an absent secret are good; a good file imports (the control)
// §4 a hand-edited connectors.json with a clear value in a secret field: the connector is not used, the log holds no value, the row says so
// Red first: no route (404), so the control of §3 fails first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startConnectorDesk, marker, holds, sameTree } from './fixtures/connectors-desk.mjs';

const fake = () => `ghp_zzmark${marker().slice(7)}`;   // the SHAPE of a token with a made-up value
const cases = () => {
  const m = marker(), f = fake();
  return [
    ['a token in a name', { kind: 'repo', name: f, path: '/tmp/zz-none' }, 'connectors[0].name', 'looks_secret', f],
    ['a value in a secret field', { kind: 'github', name: 'someone', login: 'someone', token: m }, 'connectors[0].token', 'secret_in_file', m],
    ['a secret-like text in a path field', { kind: 'repo', name: 'my-app', path: '/tmp/zz-none', remote: f }, 'connectors[0].remote', 'looks_secret', f],
    ['an unknown key', { kind: 'repo', name: 'my-app', path: '/tmp/zz-none', note: m }, 'connectors[0].?', 'unknown_key', m],
    ['kind constructor', { kind: 'constructor', name: 'my-app', path: m }, 'connectors[0].kind', 'bad_kind', m],
    ['user:pass@ in a url', { kind: 'repo', name: 'my-app', url: `https://user:${m}@github.com/someone/my-app.git` }, 'connectors[0].url', 'bad_value', m],
    ['a query in a url', { kind: 'public', name: 'desk', url: `https://desk.example.com/?token=${m}` }, 'connectors[0].url', 'bad_value', m],
    ['a webhook address in a secret field', { kind: 'notify', name: 'phone', url: `https://hooks.example.com/${m}` }, 'connectors[0].url', 'secret_in_file', m],
  ];
};
const quiet = async (d, before, r, at, code, value, what) => {
  assert.ok(r.status === 400, `${what}: ${r.status} ${r.text.slice(0, 120)}`); assert.ok(!holds(r.text, value), `${what}: the answer echoes the value`);
  assert.ok(JSON.stringify(r.json).includes(at) && JSON.stringify(r.json).includes(code), `${what}: names ${at} ${code}: ${r.text.slice(0, 160)}`); assert.ok(!holds(d.out(), value), `${what}: the log holds the value`); assert.ok(sameTree(before, d.kept()), `${what}: a file changed`);
};

test('CON-T20 §1: hostile files: refused as a whole, by import, by dry run and by the add route', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop()); const before = d.kept();
  for (const [what, c, at, code, value] of cases()) {
    await quiet(d, before, await d.import({ version: 1, connectors: [c] }), at, code, value, `import ${what}`);
    await quiet(d, before, await d.import({ version: 1, connectors: [c] }, { dryRun: true }), at, code, value, `dry run ${what}`);
    const one = await d.add(c); assert.ok([400].includes(one.status), `add ${what}: ${one.status}`); assert.ok(['bad_connector', 'secret_here'].includes(one.json?.error), `add ${what}: ${one.json?.error}`); assert.ok(!holds(one.text, value) && sameTree(before, d.kept()));
  }
  const proto = await d.post('/api/connectors/import', `{"file":{"version":1,"connectors":[{"kind":"repo","name":"my-app","path":"/tmp/zz-none","__proto__":{"polluted":"yes"}}]},"dryRun":false,"passcode":"${'made up words of owner1'}"}`);
  assert.equal(proto.status, 400, `__proto__: ${proto.status} ${proto.text.slice(0, 120)}`); assert.ok(JSON.stringify(proto.json).includes('unknown_key')); assert.ok(sameTree(before, d.kept()));
  assert.equal((await d.list()).status, 200, 'and the desk still answers'); assert.ok(!/polluted/.test((await d.get('/api/board')).text));
  const file = await d.import({ version: 1, connectors: [{ kind: 'repo', name: 'a', path: '/tmp/zz-none' }], extra: 1 }); assert.equal(file.status, 400); assert.ok(JSON.stringify(file.json).includes('file.?')); 
  const ver = await d.import({ version: 2, connectors: [] }); assert.equal(ver.status, 400); assert.ok(JSON.stringify(ver.json).includes('bad_version'));
});

test('CON-T20 §2: one bad connector in the file: none is saved', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop()); const before = d.kept(); const bad = cases()[1];
  const r = await d.import({ version: 1, connectors: [{ kind: 'repo', name: 'good-one', path: '/tmp/zz-none' }, bad[1]] }); assert.equal(r.status, 400, `${r.status} ${r.text.slice(0, 120)}`); assert.ok(JSON.stringify(r.json).includes('connectors[1]'), 'the bad one is named by its place');
  assert.ok(sameTree(before, d.kept())); assert.deepEqual((await d.list()).json.connectors, []);
});

test('CON-T20 §3: "set later" and an absent secret are good', async (t) => {
  const d = await startConnectorDesk(); t.after(() => d.stop());
  const r = await d.import({ version: 1, connectors: [{ kind: 'github', name: 'someone', login: 'someone', token: 'set later' }, { kind: 'notify', name: 'phone', url: 'set later' }, { kind: 'repo', name: 'my-app', path: '/tmp/zz-none' }] });
  assert.equal(r.status, 200, `${r.status} ${r.text.slice(0, 160)}`); assert.equal(r.json.added.length, 3); const rows = (await d.list()).json.connectors; assert.equal(rows.find((c) => c.kind === 'github').secrets.token, 'not set');
});

test('CON-T20 §4: a hand-edited connectors.json with a clear secret: the connector is not used, nothing is echoed', async (t) => {
  const m = marker(); const row = { id: 'c_00000000000a', kind: 'github', name: 'someone', login: 'someone', token: m, addedAt: '2027-01-01T00:00:00.000Z', changedAt: '2027-01-01T00:00:00.000Z' };
  const d = await startConnectorDesk({ connectorsFile: { version: 1, desk: '0123456789abcdef0123456789abcdef', connectors: [row] } }); t.after(() => d.stop());
  assert.ok(!holds(d.out(), m), 'the log of the start holds the value'); assert.ok(/c_00000000000a/.test(d.out()) && /secret_in_file/.test(d.out()), `one line names the id and the code: ${d.out().slice(0, 300)}`);
  const a = await d.list(); assert.equal(a.status, 200, `${a.status}`); assert.ok(!holds(a.text, m), 'the answer holds the value'); const r = a.json.connectors[0]; assert.equal(r.live, false); assert.ok(JSON.stringify(r).includes('secret_in_file'));
  const t2 = await d.test(r.id); assert.ok(!holds(t2.text, m));
  assert.ok(d.fake.calls().every((c) => !c.env.GH_TOKEN), 'no child got the clear value as a token');
});
