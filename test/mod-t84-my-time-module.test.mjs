// MOD-T84 [sev:high] Dev Desk T-0425: my time (T-0429) as a module, the proof of the generic way.
// Owner words: every outside link of the desk is a module; connect and disconnect on the page.
// s1 the def, with the addresses of today and the generic ones. s2 legacy on three configs. s3 without its code: a plain reason, never a crash.
// s4 test() good and bad. s5 start, stop, start again, nothing left. s6 handle: the keeper reads, others are refused, off is 404.
// s7 a change needs the headers of the request. s8 the values of the page reach it; the names of the data files are true.
// s4 to s8 need src/time-api.mjs (T-0429); they are skipped, in words, until it is there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { GENERIC, claimOf, claimsOf, defineModule } from '../src/modules/contract.mjs';
import { fakeCtx, leftAfter, nothingLeft, openModules } from './mod-kit.mjs';

const load = async () => (await import('../src/modules/mytime/index.mjs')).default;
const there = existsSync(new URL('../src/time-api.mjs', import.meta.url)), needs = { skip: there ? false : 'src/time-api.mjs (T-0429) is not in this tree yet' };
function desk(config = {}) {
  const base = fakeCtx(); mkdirSync(base.dataDir, { recursive: true, mode: 0o700 }); mkdirSync(base.inboxDir, { recursive: true }); mkdirSync(join(base.home, 'projects'), { recursive: true });
  return { ...base, config: { users: ['owner1', 'owner2', 'agent1'], owners: ['owner1', 'owner2'], agents: ['agent1'], ...config }, site: { projectsDir: join(base.home, 'projects'), sessionsDir: join(base.home, 'sessions') }, store: { kept: () => [] } };
}
const call = (d, over = {}) => d.handle({ method: 'GET', path: '/api/m/mytime', query: new URLSearchParams(), who: 'owner1', isOwner: true, body: null, ...over });

test('MOD-T84 s1 defineModule takes the def', async () => {
  const d = defineModule(await load()); assert.equal(d.kind, 'mytime'); assert.equal(d.byDefault, 'off'); assert.deepEqual(d.tabs.map((t) => [t.id, t.view]), [['mtTab', 'my-time']]);
  for (const [m, p] of [['GET', '/api/my-time'], ['GET', '/api/my-time/bar'], ['POST', '/api/my-time/timer'], ['POST', '/api/my-time/moment']]) assert.deepEqual(claimOf([d], m, p), { kind: 'mytime', off: null }, p);
  assert.ok(GENERIC.test('/api/m/mytime/bar')); assert.deepEqual(claimsOf([d], 'GET', '/api/m/mytime/bar'), ['mytime']); assert.equal(claimOf([d], 'GET', '/api/m/mytime/bar').off.status, 404);
});
test('MOD-T84 s2 on only when the config says true', async () => {
  const d = await load(); for (const [c, on] of [[{}, false], [{ myTime: { enabled: false } }, false], [{ myTime: { enabled: 'yes' } }, false], [{ myTime: { enabled: true, tickMs: 5000 } }, true]]) assert.equal(d.legacy(c, {}).on, on, JSON.stringify(c));
  assert.equal(d.legacy({ myTime: { tickMs: 5000 } }).values.tickMs, 5000);
});
test('MOD-T84 s3 without its code the row says so', { skip: there ? 'its code is in' : false }, async () => {
  const d = await load(), mods = openModules({ defs: [d], base: desk(), want: { mytime: true } }); await mods.startAll(); const r = mods.list()[0];
  assert.equal(r.state, 'failed'); assert.equal(r.reason, 'the code of my time is not in this version of the desk'); assert.ok(r.fix); assert.equal((await d.test({}, desk())).ok, false);
});
test('MOD-T84 s4 the test', needs, async () => {
  const d = await load(); assert.deepEqual(await d.test({}, desk()), { ok: true }); assert.deepEqual(await d.test({ person: 'owner2' }, desk()), { ok: true });
  const bad = await d.test({ person: 'nobody1' }, desk()); assert.equal(bad.ok, false); assert.ok(bad.fix); assert.ok(!bad.why.includes('nobody1'));
  const base = desk(); await d.test({}, base); assert.equal(existsSync(join(base.dataDir, 'my-time.sqlite')), false, 'a test writes nothing');
});
test('MOD-T84 s5 start, stop, start again leaves nothing', needs, async () => {
  const d = await load(), left = await leftAfter(async () => {
    const mods = openModules({ defs: [d], base: desk(), want: { mytime: true } }); await mods.startAll(); assert.equal(mods.state('mytime'), 'on', mods.list()[0].reason);
    const old = mods.part('mytime').myTime; await mods.disconnect('mytime');
    await assert.rejects(old.route({ method: 'GET', path: '/api/my-time', query: new URLSearchParams(), who: 'owner1' }), /not open/, 'its data file is closed');
    await mods.connect('mytime'); assert.equal(mods.state('mytime'), 'on'); await mods.stopAll();
  }); assert.equal(nothingLeft(left), null);
  const bad = openModules({ defs: [d], base: desk(), want: { mytime: true }, values: { mytime: { person: 'nobody1' } } }); await bad.startAll(); assert.equal(bad.state('mytime'), 'failed'); assert.ok(bad.list()[0].fix);
});
test('MOD-T84 s6 the generic routes', needs, async () => {
  const d = await load(), mods = openModules({ defs: [d], base: desk(), want: { mytime: true } }); await mods.startAll(); assert.equal(mods.gate('GET', '/api/m/mytime'), null);
  const r = await call(d); assert.deepEqual([r.status, r.body.on], [200, true]); assert.equal((await call(d, { path: '/api/m/mytime/bar' })).status, 200);
  const old = await mods.part('mytime').myTime.route({ method: 'GET', path: '/api/my-time/bar', query: new URLSearchParams(), who: 'owner1' }); assert.equal(old.status, 200, 'the same one answers the address of today');
  const no = await call(d, { who: 'owner2' }); assert.deepEqual([no.status, no.body.error], [403, 'owner_only']); assert.equal((await call(d, { path: '/api/m/mytime/nothing' })).status, 404);
  assert.equal((await call(d, { query: new URLSearchParams('day=x') })).status, 400);
  await mods.disconnect('mytime'); assert.equal(mods.gate('GET', '/api/m/mytime').status, 404); assert.equal((await call(d)).status, 404, 'a late call answers 404');
});
test('MOD-T84 s7 a change needs the headers of the request', needs, async () => {
  const d = await load(), mods = openModules({ defs: [d], base: desk(), want: { mytime: true } }); await mods.startAll(); const groups = { rev: (await call(d)).body.rev, groups: [{ name: 'One', limitMin: 60, members: [] }] };
  const post = (headers) => call(d, { method: 'POST', path: '/api/m/mytime/groups', body: groups, headers });
  assert.equal((await post(undefined)).status, 403); assert.equal((await post({ 'content-type': 'application/json', host: 'desk.test', origin: 'https://other.test' })).status, 403);
  const ok = await post({ 'content-type': 'application/json', host: 'desk.test' }); assert.equal(ok.status, 200, JSON.stringify(ok.body)); assert.equal(ok.body.groups[0].name, 'One');
  assert.equal((await call(d, { method: 'POST', path: '/api/m/mytime/moment', headers: { 'content-type': 'application/json' }, body: {} })).status, 404, 'an answer is handed in on the address of today only');
  await mods.stopAll();
});
test('MOD-T84 s8 the values of the page; the data files', needs, async () => {
  const d = await load(), base = desk(), mods = openModules({ defs: [d], base, want: { mytime: true }, values: { mytime: { person: 'owner2' } } }); await mods.startAll();
  assert.equal((await call(d, { who: 'owner2' })).status, 200); assert.equal((await call(d)).status, 403); assert.ok(existsSync(join(base.dataDir, d.data[0]))); await mods.stopAll();
  assert.equal(d.data[0], (await import('../src/time-contract.mjs')).FILE);
});
