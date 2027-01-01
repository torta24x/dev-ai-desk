// MOD-T93 [sev:critical] Dev Desk T-0425: the module "signin" is a setting: shown with its status, never disconnected.
// Owner: "connect and disconnect on the page"; the check: the sign-in parts are core and are never stopped.
// s1 the def; s2 legacy; s3 test() good and bad; s4 disconnect answers fixed, start and stop leave nothing; s5 no part; s6 the status is the one of config.json, and no file is made
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { defineModule } from '../src/modules/contract.mjs';
import { fakeCtx, leftAfter, nothingLeft, openModules } from './mod-kit.mjs';
import def from '../src/modules/signin/index.mjs';

const WHO = { users: ['owner1', 'viewer1'], owners: ['owner1'], agents: [] }, ON = { ...WHO, signIn: { enabled: true } };
const pass = (...names) => ({ has: (n) => names.includes(n) });
const rowOf = async (config, { values, passcodes = pass('owner1'), fresh = false } = {}) => { const mods = openModules({ defs: [def], base: fakeCtx({ config, passcodes }), values: { signin: values }, fresh }); await mods.startAll(); return mods.list()[0]; };
const quiet = async (fn) => { const was = process.env.DESK_SIGNIN; delete process.env.DESK_SIGNIN; try { return await fn(); } finally { if (was !== undefined) process.env.DESK_SIGNIN = was; } };

test('MOD-T93 s1 defineModule takes the def: fixed', () => { const d = defineModule(def); assert.equal(d.kind, 'signin'); assert.equal(d.fixed, true); assert.deepEqual(d.fields.map((f) => [f.key, f.configKey]), [['enabled', 'signIn.enabled']]); });
test('MOD-T93 s2 legacy: always on as a module; the value is the one of the file, and only a plain true or false', () => {
  assert.deepEqual(def.legacy({}, {}), { on: true, values: {} }); assert.deepEqual(def.legacy({ signIn: { enabled: false } }, {}), { on: true, values: { enabled: false } }); assert.deepEqual(def.legacy({ signIn: { enabled: true } }, {}), { on: true, values: { enabled: true } });
  assert.deepEqual(def.legacy({ signIn: { enabled: 'true' } }, {}), { on: true, values: {} });
});
test('MOD-T93 s3 test(): good with the switch on and an owner who has a passcode; else why and fix', () => quiet(async () => {
  const look = (config, passcodes) => def.test({}, fakeCtx({ config, passcodes })); assert.deepEqual(await look(ON, pass('owner1')), { ok: true });
  for (const [c, p, why, fix] of [[WHO, pass('owner1'), /sign-in is off/, /signIn\.enabled/], [ON, pass(), /no owner has a passcode/, /passcode\.mjs/], [ON, pass('viewer1'), /no owner has a passcode/, /passcode\.mjs/], [ON, null, /no owner has a passcode/, /passcode\.mjs/],
    [ON, { has: () => { throw new Error('zz'); } }, /no owner has a passcode/, /passcode\.mjs/], [{ ...WHO, signIn: { enabled: 'true' } }, pass('owner1'), /true or false/, /quotes/], [{ ...WHO, signin: { enabled: true } }, pass('owner1'), /signIn/, /signIn/]]) {
    const r = await look(c, p); assert.equal(r.ok, false); assert.match(r.why, why); assert.match(r.fix, fix); }
}));
test('MOD-T93 s4 disconnect answers code fixed, also with the tick, and the sign-in stays on; nothing is left', () => quiet(async () => {
  const left = await leftAfter(async () => {
    const mods = openModules({ defs: [def], base: fakeCtx({ config: ON, passcodes: pass('owner1') }), want: { signin: false } }); await mods.startAll(); assert.equal(mods.state('signin'), 'on', 'a wish in modules.json does not take it away');
    for (const o of [{}, { withDependents: true }]) assert.deepEqual(await mods.disconnect('signin', o), { ok: false, code: 'fixed' }); assert.equal(mods.state('signin'), 'on'); await mods.stopAll(); await mods.startAll(); await mods.stopAll();
  }); assert.equal(nothingLeft(left), null);
}));
test('MOD-T93 s5 it gives no part, route, tab, timer or data, and calls nothing of the core at its stop', async () => {
  const d = defineModule(def); for (const k of ['routes', 'tabs', 'jobs', 'data', 'secrets', 'needs', 'uses']) assert.deepEqual([...d[k]], [], k);
  const got = await def.start(fakeCtx({ config: ON, passcodes: pass('owner1') })); assert.equal(got.part ?? null, null); await got.stop();
});
test('MOD-T93 s6 the status: on, off as a choice, and off by DESK_SIGNIN; a value of the page never says on while the desk is open', async () => {
  await quiet(async () => {
    assert.deepEqual((await rowOf(ON)).status, { ok: true, note: 'on' }); assert.deepEqual((await rowOf(WHO)).status, { ok: true, note: 'off' }); assert.deepEqual((await rowOf(WHO, { fresh: true })).status, { ok: true, note: 'off' });
    assert.deepEqual((await rowOf(WHO, { values: { enabled: true } })).status, { ok: true, note: 'off' }); assert.equal((await rowOf(ON, { passcodes: pass() })).status.ok, false);
    const ctx = fakeCtx({ config: ON, passcodes: pass('owner1') }); await (await def.start(ctx)).stop(); assert.equal(existsSync(ctx.dataDir), false, 'no second sessions file, no folder'); assert.deepEqual(ctx.lines, []);
    process.env.DESK_SIGNIN = 'off'; try { const s = (await rowOf(ON)).status; assert.equal(s.ok, false); assert.match(s.why, /DESK_SIGNIN/); assert.ok(s.fix); } finally { delete process.env.DESK_SIGNIN; }
  });
});
