// MOD-T92 [sev:critical] Dev Desk T-0425: on a new install a public address does not open before the sign-in is on.
// Owner (ruling 5): "no sign-in on the own computer, but a public address does not open before the sign-in is on (only for new installs: our desk keeps today's behaviour)".
// s1 fresh and no sign-in: failed, with the fix; s2 only the plain true counts; s3 DESK_SIGNIN=off counts as off; s4 fresh with the sign-in: on;
// s5 not fresh: as today; s6 not told whether fresh: refused; s7 publicDoor is the same rule for the core; s8 Test says it too
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeCtx, openModules } from './mod-kit.mjs';
import def from '../src/modules/public/index.mjs';
import { publicDoor } from '../src/signin.mjs';

const PUB = { port: 4990, host: '127.0.0.1', url: 'https://desk.example.com' };
const open = async (config, fresh) => { const mods = openModules({ defs: [def], base: fakeCtx({ config: { public: PUB, ...config } }), want: { public: true }, fresh }); await mods.startAll(); return mods.list()[0]; };
const withWord = async (word, fn) => { const was = process.env.DESK_SIGNIN; if (word === undefined) delete process.env.DESK_SIGNIN; else process.env.DESK_SIGNIN = word; try { return await fn(); } finally { if (was === undefined) delete process.env.DESK_SIGNIN; else process.env.DESK_SIGNIN = was; } };
const closed = (row) => { assert.equal(row.state, 'failed'); assert.equal(row.reason, 'the sign-in is off'); assert.equal(row.fix, 'turn the sign-in on first'); };

test('MOD-T92 s1 a fresh desk with no sign-in: failed, and the row says what to do', () => withWord(undefined, async () => closed(await open({}, true))));
test('MOD-T92 s2 only the plain true is on', () => withWord(undefined, async () => { for (const signIn of [{ enabled: false }, { enabled: 'true' }, { enabled: 1 }, {}, null]) closed(await open({ signIn }, true)); closed(await open({ signin: { enabled: true } }, true)); }));
test('MOD-T92 s3 switched off for one start by DESK_SIGNIN: closed too', () => withWord('off', async () => closed(await open({ signIn: { enabled: true } }, true))));
test('MOD-T92 s4 a fresh desk with the sign-in on: on', () => withWord(undefined, async () => assert.equal((await open({ signIn: { enabled: true } }, true)).state, 'on')));
test('MOD-T92 s5 a desk that is not fresh: as today, with or without the sign-in', () => withWord(undefined, async () => { for (const c of [{}, { signIn: { enabled: false } }, { signIn: { enabled: true } }]) assert.equal((await open(c, false)).state, 'on'); }));
test('MOD-T92 s6 nobody said whether the desk is fresh: refused', () => withWord(undefined, async () => { for (const fresh of [undefined, null, 'false', 0]) await assert.rejects(async () => def.start({ ...fakeCtx({ config: { public: PUB } }), fresh }), /the sign-in is off/); }));
test('MOD-T92 s7 publicDoor, for the place that opens the listener: null = it may open', () => {
  const on = { signIn: { enabled: true } }, no = { why: 'the sign-in is off', fix: 'turn the sign-in on first' };
  assert.deepEqual(publicDoor({}, { fresh: true, env: {} }), no); assert.deepEqual(publicDoor({}, { env: {} }), no); assert.deepEqual(publicDoor(undefined, { fresh: true, env: {} }), no); assert.deepEqual(publicDoor(on, { fresh: true, env: { DESK_SIGNIN: 'off' } }), no);
  assert.equal(publicDoor(on, { fresh: true, env: {} }), null); assert.equal(publicDoor({}, { fresh: false, env: {} }), null);
});
test('MOD-T92 s8 Test on a fresh desk says it before it asks any address', () => withWord(undefined, async () => {
  const real = globalThis.fetch; let asked = 0; globalThis.fetch = async () => { asked++; return { status: 200 }; };
  try { assert.deepEqual(await def.test(PUB, { ...fakeCtx(), fresh: true }), { ok: false, why: 'the sign-in is off', fix: 'turn the sign-in on first' }); assert.equal(asked, 0); } finally { globalThis.fetch = real; }
}));
