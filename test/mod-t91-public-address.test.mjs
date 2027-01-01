// MOD-T91 [sev:critical] Dev Desk T-0425: the module "public": the second listener. The core opens it at the start, so a choice counts from the next start.
// Owner: "connect and disconnect on the page"; our own desk answers the same before and after.
// s1 the def; s2 legacy; s3 test() good and bad; s4 start, stop, start; s5 no part; s6 the row says "at the next start"
import test from 'node:test';
import assert from 'node:assert/strict';
import { defineModule } from '../src/modules/contract.mjs';
import { fakeCtx, leftAfter, nothingLeft, openModules } from './mod-kit.mjs';
import def from '../src/modules/public/index.mjs';

const URL1 = 'https://desk.example.com', PUB = { port: 4990, host: '127.0.0.1', url: URL1, secureCookie: true, sessionHours: 12 };
async function look(values, { config = {}, answer = async () => ({ status: 200 }), fresh = false } = {}) {
  const real = globalThis.fetch, asked = []; globalThis.fetch = async (u) => { asked.push(String(u)); return answer(); };
  try { return { r: await def.test(values, { ...fakeCtx({ config }), fresh }), asked }; } finally { globalThis.fetch = real; }
}
test('MOD-T91 s1 defineModule takes the def: live false, not fixed', () => { const d = defineModule(def); assert.equal(d.kind, 'public'); assert.equal(d.live, false); assert.equal(d.fixed, false); assert.equal(d.instances, 'many'); });
test('MOD-T91 s2 legacy: on when config.public is set, with the values of the file', () => {
  for (const c of [{}, { public: null }, { public: false }]) assert.equal(def.legacy(c, {}).on, false);
  const on = def.legacy({ public: PUB }, {}); assert.equal(on.on, true); assert.deepEqual(on.values, PUB);
  assert.equal(def.legacy({ public: {} }, {}).on, true, 'as the start of today: an empty block is set');
});
test('MOD-T91 s3 test(): good, and each bad one', async () => {
  const good = await look(PUB); assert.deepEqual(good.r, { ok: true }); assert.deepEqual(good.asked, [`${URL1}/login`]);
  for (const [values, opts, why] of [[{ url: URL1 }, {}, /^port missing$/], [{}, {}, /^port missing$/], [{ ...PUB, port: 4991 }, { config: { port: 4991 } }, /desk's own/], [{ ...PUB, port: 70000 }, {}, /port/],
    [{ ...PUB, url: 'http://desk.example.com' }, {}, /not https/], [PUB, { answer: async () => ({ status: 502 }) }, /no answer/], [PUB, { answer: async () => { throw new Error('x'); } }, /no answer/]]) {
    const { r } = await look(values, opts); assert.equal(r.ok, false, JSON.stringify(values)); assert.match(r.why, why); assert.ok(r.fix);
  }
});
test('MOD-T91 s3b without an address only this machine is asked, and never another host', async () => {
  const { url: _u, ...here } = PUB; const a = await look(here); assert.deepEqual(a.r, { ok: true }); assert.deepEqual(a.asked, ['http://127.0.0.1:4990/login']);
  const b = await look({ ...here, host: '192.0.2.7' }); assert.equal(b.r.ok, false); assert.deepEqual(b.asked, []); assert.match(b.r.why, /no address/);
});
test('MOD-T91 s3c the port of config.json wins over the one that is typed', async () => {
  const { r } = await look({ ...PUB, port: 4990 }, { config: { port: 4991, public: { port: 4991 } } }); assert.match(r.why, /desk's own/);
});
test('MOD-T91 s4 start, stop, start again leaves nothing and opens no listener', async () => {
  const base = fakeCtx({ config: { public: PUB } });
  const left = await leftAfter(async () => { const mods = openModules({ defs: [def], base }); await mods.startAll(); assert.equal(mods.state('public'), 'on'); assert.equal((await mods.disconnect('public')).ok, true); assert.equal((await mods.connect('public')).ok, true); await mods.stopAll(); });
  assert.equal(nothingLeft(left), null); assert.equal(base.exec.count(), 0);
});
test('MOD-T91 s5 it gives no part, route, tab, timer or data', async () => {
  const d = defineModule(def); for (const k of ['routes', 'tabs', 'jobs', 'data', 'secrets']) assert.deepEqual([...d[k]], [], k);
  assert.equal((await def.start({ ...fakeCtx({ config: { public: PUB } }), fresh: false })).part ?? null, null);
});
test('MOD-T91 s6 the row says that the choice counts from the next start; a missing port is said, and does not fail a desk of today', async () => {
  const rowOf = async (config) => { const mods = openModules({ defs: [def], base: fakeCtx({ config }) }); await mods.startAll(); return mods.list()[0]; };
  const row = await rowOf({ public: PUB }); assert.equal(row.live, false); assert.equal(row.status.ok, true); assert.match(row.status.note, /next start/); assert.match(def.about, /next start/);
  const no = await rowOf({ public: {} }); assert.equal(no.state, 'on'); assert.equal(no.status.ok, false); assert.equal(no.status.why, 'port missing'); assert.ok(no.status.fix);
  const own = await rowOf({ port: 4990, public: PUB }); assert.match(own.status.why, /desk's own/);
});
