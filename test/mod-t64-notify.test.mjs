// MOD-T64 [sev:high] Dev Desk T-0425: Notify as a module: one message for each event, and none after a disconnect.
// Owner words (2027-01-01, verbatim): "every link connects and disconnects"
// MOD-T64 s1 the def: no route, no timer, no file. s2 legacy on three configs. s3 Test sends the test message; no connector, no address and a refusal say why, never the address.
// MOD-T64 s4 on, off, on again: one call while on, none after, nothing left. s5 the part. s6 a message in flight: a stop waits for it, and one that hangs is ended.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, defineModule } from '../src/modules/contract.mjs';
import { fakeCtx, leftAfter, nothingLeft, openModules } from './mod-kit.mjs';
import { door, nap, until } from './fixtures/mod-chat-desk.mjs';
import notify from '../src/modules/notify/index.mjs';

const WEB = `https://hook.example.test/${'made-up-'.repeat(3)}`, TICKET = { key: 'T-0001', name: 'a made-up ticket' };
// The connectors store as the module reads it: one Notify connector, its address sealed.
const store = ({ there = true, state = 'set' } = {}) => ({ list: () => (there ? [{ id: 'c_000000000001', kind: 'notify', name: 'made-up' }] : []), secrets: { state: () => state, withSecret: async (id, field, fn) => fn(WEB) } });
// The network of this test: answer(url, options) -> a status
function net(t, answer = () => 200) { const real = globalThis.fetch, calls = []; globalThis.fetch = async (url, o) => { calls.push({ url, text: JSON.parse(o.body).text }); return { status: await answer(url, o), body: null }; }; t.after(() => { globalThis.fetch = real; }); return calls; }
const desk = (connectors) => { const base = fakeCtx({ connectors }); return { base, mods: openModules({ defs: [notify], base }) }; };

test('MOD-T64 s1 s2 the def and legacy', () => {
  const def = defineModule(notify); assert.deepEqual([def.kind, def.instances, def.routes, def.jobs, def.data, def.tabs], ['notify', 'many', [], [], [], []]);
  for (const config of [{}, { public: { enabled: false } }, { public: { enabled: true } }]) assert.deepEqual(notify.legacy(config, {}), { on: true, values: {} }, 'as today: always there, and quiet without a connector');
});
test('MOD-T64 s3 Test', async (t) => {
  let status = 200; const calls = net(t, () => status), ask = (o) => notify.test({}, desk(store(o)).base); assert.deepEqual(await ask(), { ok: true }); assert.deepEqual(calls, [{ url: WEB, text: 'Dev Desk: test message' }]);
  for (const [o, why] of [[{ there: false }, /no Notify connector/], [{ state: 'not set' }, /not set/], [{ state: 'again' }, /entered again/]]) { const r = await ask(o); assert.equal(r.ok, false); assert.match(r.why, why); assert.ok(r.fix); } assert.equal(calls.length, 1, 'no call without an address');
  status = 404; const r = await ask(); assert.equal(r.ok, false); assert.equal(r.why, 'refused'); assert.ok(!JSON.stringify(r).includes('hook.example')); assert.equal((await notify.test({}, desk(null).base)).ok, false);
});
test('MOD-T64 s4 s5 one call while on, none after', async (t) => {
  const calls = net(t); const left = await leftAfter(async () => {
    const { mods } = desk(store()); await mods.startAll(); const part = mods.part('notify'); assert.deepEqual(Object.keys(part), PARTS.notify); assert.equal(mods.list()[0].status.ok, true); await part.notify.waiting(TICKET); assert.deepEqual(calls.map((c) => c.text), ['T-0001 waits for the owner: a made-up ticket']);
    assert.equal((await mods.disconnect('notify')).ok, true); await part.notify.waiting(TICKET); assert.equal(calls.length, 1, 'also for somebody who still holds the part'); assert.equal(mods.parts().notify, null);
    await mods.connect('notify'); await mods.part('notify').notify.waiting(TICKET); assert.equal(calls.length, 2); await mods.stopAll(); assert.equal(mods.state('notify'), 'off');
  });
  assert.equal(nothingLeft(left), null); const { mods } = desk(store({ there: false })); await mods.startAll(); assert.match(mods.list()[0].status.note, /no Notify connector/); await mods.part('notify').notify.waiting(TICKET); assert.equal(calls.length, 2); await mods.stopAll();
});
test('MOD-T64 s6 a message in flight', async (t) => {
  await t.test('a stop waits for it', async (t) => {
    const d = door(), calls = net(t, async () => { await d.p; return 200; }), { mods } = desk(store()); await mods.startAll(); const sent = mods.part('notify').notify.waiting(TICKET); await until('the call', () => calls.length === 1);
    let off = false; const end = mods.disconnect('notify').then(() => { off = true; }); await nap(50); assert.equal(off, false); d.open(); await end; await sent; assert.equal(mods.state('notify'), 'off');
  });
  await t.test('one that hangs is ended', async (t) => {
    let ended = false; const calls = net(t, (url, o) => new Promise((_, no) => { o.signal.addEventListener('abort', () => { ended = true; no(new Error('ended')); }); })), { mods } = desk(store()); await mods.startAll(); const sent = mods.part('notify').notify.waiting(TICKET); await until('the call', () => calls.length === 1);
    const alive = setInterval(() => {}, 100); await mods.disconnect('notify'); clearInterval(alive); assert.equal(ended, true, 'the call does not outlive the module'); await sent; assert.equal(mods.state('notify'), 'off');
  });
});
