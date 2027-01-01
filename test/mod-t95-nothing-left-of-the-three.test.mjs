// MOD-T95 [sev:high] Dev Desk T-0425: after start and stop of server, public and signin nothing of them lives: no timer, worker, child or listener.
// Owner: "connect and disconnect on the page".
// s1 on, off, on, off on one registry, with a Test between; s2 a Test that runs out of time leaves no timer
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeCtx, fakeExec, leftAfter, nothingLeft, openModules } from './mod-kit.mjs';
import server from '../src/modules/server/index.mjs';
import pub from '../src/modules/public/index.mjs';
import signin from '../src/modules/signin/index.mjs';

const DEFS = [server, pub, signin], box = { kind: 'server', name: 'build box', host: 'server.example.com' };
test('MOD-T95 s1 all three on and off twice, each tested while on: nothing is left', async () => {
  const real = globalThis.fetch; globalThis.fetch = async () => ({ status: 200 });
  const base = fakeCtx({ config: { connectors: [box], public: { port: 4990, url: 'https://desk.example.com' } }, connectors: { list: () => [box] } }), servers = () => process.getActiveResourcesInfo().filter((x) => x === 'TCPServerWrap').length, was = servers();
  try {
    const left = await leftAfter(async () => {
      const mods = openModules({ defs: DEFS, base });
      for (let i = 0; i < 2; i++) { await mods.startAll(); assert.deepEqual(mods.list().map((r) => r.state), ['on', 'on', 'on']); for (const d of DEFS) await d.test({ port: 4990, url: 'https://desk.example.com', ...(d === server ? { port: 22, host: 'server.example.com', url: undefined } : {}) }, { ...base, fresh: false }); await mods.stopAll(); assert.deepEqual(mods.list().map((r) => r.state), ['off', 'off', 'off']); }
    });
    assert.equal(nothingLeft(left), null); assert.equal(servers(), was, 'a listener is the work of the core');
  } finally { globalThis.fetch = real; }
});
test('MOD-T95 s2 a server that never answers: the Test ends and its timer with it', async () => {
  let end; const ctx = fakeCtx({ exec: fakeExec([[/^ssh /, () => new Promise((done) => { end = done; })]]), connectors: { list: () => [box] } });
  const left = await leftAfter(async () => { assert.equal((await server.test({}, ctx)).ok, false); end({}); }); assert.equal(nothingLeft(left), null);
});
