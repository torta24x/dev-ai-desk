// MOD-T94 [sev:critical] Dev Desk T-0425: no secret of a Server or Public connector, or of the sign-in, in a status, a test answer or a log.
// Owner: secrets are entered in the browser only; they are never in values, a log, an argument, an answer or an error.
// s1 a server that says the secret back; s2 a secret typed in a wrong field; s3 an address with a secret in it; s4 a real store beside a webhook secret; s5 a passcode file whose error holds one
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { openConnectors } from '../src/connectors.mjs';
import { holds, marker } from './fixtures/connectors-desk.mjs';
import { fakeCtx, fakeExec, openModules } from './mod-kit.mjs';
import server from '../src/modules/server/index.mjs';
import pub from '../src/modules/public/index.mjs';
import signin from '../src/modules/signin/index.mjs';

const box = { kind: 'server', name: 'build box', host: 'server.example.com' };
const none = (m, what) => assert.equal(holds(JSON.stringify(what), m), false, 'the marker is there');
const withFetch = async (f, fn) => { const real = globalThis.fetch; globalThis.fetch = f; try { return await fn(); } finally { globalThis.fetch = real; } };

test('MOD-T94 s1 the text of the other machine is never in the answer or the log', async () => {
  const m = marker();
  for (const a of [{ code: 255, stderr: `Permission denied ${m}` }, { code: 1, stderr: m }, { code: 0, stdout: m }, () => { throw new Error(m); }]) {
    const ctx = fakeCtx({ exec: fakeExec([[/^ssh /, a]]), connectors: { list: () => [{ ...box, deployFile: '/srv/app/last-sha' }] } }); const r = await server.test({}, ctx); assert.equal(r.ok, false); none(m, [r, ctx.lines]);
  }
});
test('MOD-T94 s2 a secret typed into a field that is none: refused, not said back, not given to a child', async () => {
  const m = marker(), ctx = fakeCtx(); for (const v of [{ host: 'server.example.com', user: m }, { host: `${m} x` }, { host: 'server.example.com', keyPath: m }, { host: 'server.example.com', port: m }]) { const r = await server.test(v, ctx); assert.equal(r.ok, false); none(m, [r, ctx.lines]); }
  assert.equal(ctx.exec.count(), 0);
});
test('MOD-T94 s3 an address that carries a secret is refused, asked nowhere, and not among the values', async () => {
  const m = marker(); let asked = 0;
  await withFetch(async (u) => { asked++; throw new Error(String(u)); }, async () => {
    for (const url of [`https://someone:${m}@desk.example.com`, `https://desk.example.com/?t=${m}`, `https://desk.example.com/#${m}`]) {
      const config = { public: { port: 4990, url } }, ctx = { ...fakeCtx({ config }), fresh: false }; none(m, pub.legacy(config, {})); none(m, [await pub.test({ port: 4990, url }, ctx), ctx.lines]);
      const mods = openModules({ defs: [pub], base: fakeCtx({ config }) }); await mods.startAll(); assert.equal(mods.state('public'), 'on', 'the desk of today starts all the same'); none(m, mods.list());
    }
    assert.equal(asked, 0);
    const ctx = { ...fakeCtx(), fresh: false }, r = await pub.test({ port: 4990, url: 'https://desk.example.com' }, ctx); assert.match(r.why, /no answer/); assert.equal(asked, 1);
  });
});
test('MOD-T94 s4 a real store with a webhook secret beside the server: nothing of it in the three rows, the tests or the arguments', async () => {
  const m = marker(), base = fakeCtx(), store = openConnectors({ dataDir: base.dataDir, keyDir: join(base.root, 'keys'), root: join(base.root, 'repo'), home: base.home, log: base.log });
  store.add(box); const hook = store.add({ kind: 'notify', name: 'hook' }); store.setSecret(hook.id, 'url', `https://hooks.example.com/${m}`);
  const at = { ...base, connectors: store, config: { connectors: store.list(), public: { port: 4990 } } }, mods = openModules({ defs: [server, pub, signin], base: at }); await mods.startAll();
  const r = await server.test({}, at); assert.deepEqual(r, { ok: true }); none(m, [mods.list(), r, base.lines, base.exec.calls]); await mods.stopAll();
});
test('MOD-T94 s5 a passcode file that cannot be read: its text is not in the status', async () => {
  const m = marker(), base = fakeCtx({ config: { users: ['owner1'], owners: ['owner1'], signIn: { enabled: true } }, passcodes: { has: () => { throw new Error(m); } } });
  const mods = openModules({ defs: [signin], base }); await mods.startAll(); assert.equal(mods.list()[0].status.ok, false); none(m, [mods.list(), await signin.test({}, base), base.lines]);
});
