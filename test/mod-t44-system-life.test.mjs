// MOD-T44 [sev:high] Dev Desk T-0425: the numbers of this machine as a module.
// Owner words (2027-01-01, verbatim): "as of now the dev desk is ... in hard way connected to our Q server, our Mac, our login IDs ... anyone can start using it"
// §1 the def · §2 legacy of three configs · §3 test(): good values, bad ones · §4 on, off, on, off: nothing left, a sample in flight is waited for · §5 the part · §6 pending with the CI off and on · §7 off: the quiet answer of today
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimOf, defineModule } from '../src/modules/contract.mjs';
import def from '../src/modules/system/index.mjs';
import { openSystem } from '../src/system-api.mjs';
import { leftAfter, nothingLeft } from './mod-kit.mjs';
import { desk, serve } from './helpers/mod-sessions-kit.mjs';

const ci = (asked = { n: 0 }) => ({ asked, def: { kind: 'ci', label: 'CI', legacy: () => ({ on: true, values: {} }), test: async () => ({ ok: true }), start: async () => ({ stop: async () => {}, status: () => ({ ok: true }), part: { ci: { list: async () => { asked.n++; return { runs: [{ state: 'queued' }, { state: 'queued' }, { state: 'passed' }] }; } } } }) } });
test('MOD-T44 §1 the def: uses ci, on by itself, two addresses, not the one of the Claude usage', () => {
  const d = defineModule(def); assert.equal(d.kind, 'system'); assert.deepEqual(d.uses, ['ci']); assert.equal(d.byDefault, 'on'); assert.deepEqual(d.tabs.map((x) => x.id), ['sysTab']); assert.deepEqual(d.jobs, []);
  assert.deepEqual(claimOf([d], 'GET', '/api/system'), { kind: 'system', off: null }); assert.deepEqual(claimOf([d], 'POST', '/api/system/refresh'), { kind: 'system', off: null }); assert.equal(claimOf([d], 'GET', '/api/system/usage'), null);
});
test('MOD-T44 §2 legacy: on for each config of today; values only from the config', () => {
  assert.deepEqual(def.legacy({}, { system: { refreshMs: 10000 } }), { on: true, values: {} }); assert.deepEqual(def.legacy({ system: { name: null, claudeUsage: true } }, {}), { on: true, values: {} });
  assert.deepEqual(def.legacy({ system: { name: 'Box 1', refreshMs: 5000, loadLimit: 4, machines: ['m1'] } }, {}).values, { name: 'Box 1', refreshMs: 5000, loadLimit: 4, machines: ['m1'] });
});
test('MOD-T44 §3 test(): no value is good; a bad one says which and how to mend it; nothing is run', async (t) => {
  const d = desk(t); assert.deepEqual(await def.test({}, d), { ok: true }); assert.deepEqual(await def.test({ name: 'Box 1', refreshMs: 5000, loadLimit: 4, machines: ['m1'] }, d), { ok: true });
  for (const bad of [{ refreshMs: 'soon' }, { refreshMs: 500 }, { loadLimit: 0 }, { machines: ['a b'] }, { machines: 'm1' }]) { const r = await def.test(bad, d); assert.equal(r.ok, false, JSON.stringify(bad)); assert.ok(r.why && r.fix); } assert.equal(d.exec.calls.length, 0);
});
test('MOD-T44 §4 on, off, on, off: nothing is left, also with a sample in flight', async (t) => {
  const d = desk(t); const left = await leftAfter(async () => {
    const m = d.modules([def]); for (const n of [1, 2]) { assert.equal((await m.connect('system')).ok, true); const { system } = m.part('system'); let done = false; const seen = system.watch().then((v) => { done = true; return v; }); await new Promise(setImmediate); await m.disconnect('system'); assert.equal(m.state('system'), 'off'); assert.equal(done || (await Promise.race([seen.then(() => true), new Promise((r) => setImmediate(() => r(false)))])), true, `${n}: the stop waited for the sample`); }
  }); assert.equal(nothingLeft(left), null);
});
test('MOD-T44 §4 after stop() nobody samples, whoever still holds it', async () => {
  let n = 0; const s = openSystem({ config: {}, sampler: { sample: async () => { n++; return null; } } }); await s.watch(); assert.equal(n, 1); await s.stop(); await s.watch(); await s.refresh(s.view().machines[0].name); assert.equal(n, 1);
});
test('MOD-T44 §5 §6 the part is system only; pending counts the queued runs while the CI is on and the tickets always', async (t) => {
  const d = desk(t), c = ci(), m = d.modules([def, c.def], { want: { ci: false } }); d.store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Made-up ticket', ownerWords: 'made-up words', fields: { blocker: 'waits for load' } }, 'owner1');
  await m.startAll(); assert.deepEqual(Object.keys(m.part('system')), ['system']); const was = m.part('system').system; assert.deepEqual([(await was.watch()).pending.ci, (await was.watch()).pending.ticketN], [null, 1]); assert.equal(c.asked.n, 0);
  assert.deepEqual((await m.connect('ci')).again, ['system']); const now = m.part('system').system; assert.notEqual(now, was, 'started again with the CI'); assert.deepEqual((await now.watch()).pending.ci, { queued: 2 });
  await m.disconnect('ci'); const asked = c.asked.n; assert.equal((await m.part('system').system.watch()).pending.ci, null); assert.equal(c.asked.n, asked);
});
test('MOD-T44 §5 a value of the page is used, the file wins over it', async (t) => {
  const a = desk(t), m = a.modules([def], { values: { system: { name: 'Page box', refreshMs: 5000 } } }); await m.startAll(); const v = m.part('system').system.view(); assert.equal(v.machines[0].name, 'Page box'); assert.equal(v.refreshMs, 5000);
  const b = desk(t, { config: { system: { name: 'File box' } } }), x = b.modules([def], { values: { system: { name: 'Page box' } } }); await x.startAll(); assert.equal(x.part('system').system.view().machines[0].name, 'File box');
});
test('MOD-T44 §7 off: 200 and nothing, as today', async (t) => {
  const d = desk(t), m = d.modules([def]); await m.connect('system'); await m.disconnect('system'); const ask = await serve(d, m.parts()); assert.deepEqual(await ask('/api/system'), { status: 200, body: { off: true, machines: [] } }); assert.deepEqual(await ask('/api/system/refresh', { method: 'POST' }), { status: 200, body: { off: true, machines: [] } });
});
