// MOD-T70 [sev:high] Dev Desk T-0425: the module "machines": the def and its life.
// Owner words (2027-01-01, verbatim): "as of now the dev desk is ... in hard way connected to our Q server, our Mac, our login IDs ... anyone can start using it"
// s1 defineModule takes the def · s2 legacy on three configs · s3 test() good and bad, and it changes nothing · s4 start, stop, start again, nothing left
// s5 the part has only names of PARTS · s6 a bad row fails this module only and its reason names no value; a token that a Server row gave after the start of the desk counts at the next connect
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import def from '../src/modules/machines/index.mjs';
import { PARTS, claimsOf, defineModule } from '../src/modules/contract.mjs';
import { fakeCtx, leftAfter, nothingLeft, openModules } from './mod-kit.mjs';

const HASH = createHash('sha256').update('zz-made-up-token-of-a-test').digest('hex');
const ON = { inbox: { tokenHashes: { 'box-a': HASH }, perMinute: 9 }, public: { url: 'https://desk.example.com' } };
const base = (config, more = {}) => fakeCtx({ config, site: { machine: { id: 'local', label: 'This machine' } }, ...more });

test('MOD-T70 s1 the def', () => {
  const d = defineModule(def); assert.equal(d.kind, 'machines'); assert.deepEqual([d.needs, d.uses, d.jobs, d.tabs], [[], [], [], []]);
  assert.deepEqual(claimsOf([d], 'POST', '/api/inbox/box-a'), ['machines']); assert.deepEqual(claimsOf([d], 'GET', '/api/inbox/box-a'), []); assert.equal(d.routes[0].off, 'pass');
  assert.deepEqual(d.data, [], 'the inbox folder also holds files of other modules: its name is never given to delete data');
});
test('MOD-T70 s2 legacy: absent, off, on', () => {
  assert.equal(def.legacy({}, {}).on, false); assert.equal(def.legacy({ inbox: { tokenHashes: {} } }, {}).on, false); assert.equal(def.legacy({ inbox: null }, {}).on, false);
  const r = def.legacy(ON, {}); assert.equal(r.on, true); assert.deepEqual(r.values, { perMinute: 9, address: 'https://desk.example.com' }); assert.ok(!JSON.stringify(r).includes(HASH));
});
test('MOD-T70 s3 test()', async () => {
  const ask = (config, values = {}) => { const ctx = base(config); return Promise.resolve(def.test({ ...def.legacy(config, {}).values, ...values }, ctx)).then((r) => { assert.equal(existsSync(ctx.inboxDir), false, 'it writes nothing'); assert.equal(ctx.exec.calls.length, 0); return r; }); };
  assert.deepEqual(await ask(ON), { ok: true });
  for (const r of [await ask({}), await ask({ inbox: { tokenHashes: { 'box-a': 'zz-a-pasted-token' } } }), await ask(ON, { address: 'http://desk.example.com' }), await ask(ON, { address: 'no address' })]) { assert.equal(r.ok, false); assert.ok(r.why && r.fix); assert.doesNotMatch(JSON.stringify(r), /zz-a-pasted/); }
});
test('MOD-T70 s4 s5 start, stop, start again, nothing left', async () => {
  const b = base(ON); let m;
  const left = await leftAfter(async () => {
    m = openModules({ defs: [def], base: b }); await m.startAll(); assert.equal(m.state('machines'), 'on');
    const first = m.part('machines'); assert.ok(Object.keys(first).every((k) => PARTS.machines.includes(k))); assert.equal(m.parts(true).inbox.on, true); assert.equal(m.parts(false).inbox, null, 'never on the local listener');
    assert.equal((await m.disconnect('machines')).ok, true); assert.equal(m.parts(true).inbox, null); assert.equal(first.inbox.on, false, 'who still holds the old door finds it closed');
    await m.connect('machines'); assert.equal(m.parts(true).inbox.on, true); assert.notEqual(m.part('machines').inbox, first.inbox); await m.stopAll();
  });
  assert.equal(nothingLeft(left), null);
});
test('MOD-T70 s6 a bad row, no row, and a row that came later', async () => {
  const bad = openModules({ defs: [def], base: base({ inbox: { tokenHashes: { 'box-a': 'zz-a-pasted-token' } } }) }); await bad.startAll();
  const [row] = bad.list(); assert.equal(row.state, 'failed'); assert.ok(row.reason && row.fix); assert.doesNotMatch(JSON.stringify(row), /zz-a-pasted/);
  const rows = [], b = base({}, { connectors: { list: () => rows } }), m = openModules({ defs: [def], base: b, want: { machines: true } }); await m.startAll();
  assert.equal(m.state('machines'), 'on'); assert.equal(m.list()[0].status.ok, false); assert.equal(m.part('machines').inbox.on, false);
  rows.push({ id: 'c_000000000001', kind: 'server', name: 'box', host: 'server.example.com', machine: 'box-b', inboxHash: HASH });
  await m.disconnect('machines'); await m.connect('machines'); assert.equal(m.part('machines').inbox.on, true); assert.equal(m.list()[0].status.ok, true); assert.deepEqual(b.config, {}, 'the config of the desk is not changed');
});
