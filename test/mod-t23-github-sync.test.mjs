// MOD-T23 [sev:high] Dev Desk T-0425: the module "github-sync": the beat ends with it, and no round runs after the stop.
// Owner words (lead, 1 Jan 2027, verbatim): "every outside link of the desk is a module behind one interface; connect and disconnect on the page"
// s1 the def and its route. s2 on or off from an old config.json. s3 test(): a bad key by its name, an account that is not signed in by its login.
// s4 its life: rounds come; after the stop none does; start again goes on with the same file; nothing is left. s5 the part.
// s6 a gh that hangs in a round: the stop ends within its time, the child is gone, and the next call of that round never starts.
// s7 accounts come from the GitHub connectors when config.json names none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { PARTS, LIMITS, claimsOf, defineModule } from '../src/modules/contract.mjs';
import { ghSyncAnswer } from '../src/gh-sync-start.mjs';
import { openModules, fakeCtx, fakeExec, leftAfter, nothingLeft } from './mod-kit.mjs';
import { alive, ghOnPath, until } from './mod-branches-box.mjs';
import { readFileSync } from 'node:fs';
const def = (await import('../src/modules/github-sync/index.mjs').catch((e) => ({ default: { missing: e.message } }))).default;
const GOOD = { enabled: true, mode: 'read', board: 'My board', accounts: [{ login: 'someone' }], repos: [], newAfter: '2026-12-31T00:00:00Z', pollSeconds: 30 };
function base(more = {}) { const b = fakeCtx({ config: { githubSync: { ...GOOD } }, store: { list: () => [] }, ...more }); mkdirSync(b.dataDir, { recursive: true }); return b; }
// The shortest beat of the config is 30 s: here a rest of 30 s is one of 20 ms.
function quick(t) { const real = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, ms === 30_000 ? 20 : ms, ...a); t.after(() => { globalThis.setTimeout = real; }); }

test('MOD-T23 s1 the def', () => {
  assert.equal(def.missing, undefined); const d = defineModule(def); assert.equal(d.kind, 'github-sync'); assert.deepEqual(d.uses, ['github']); assert.deepEqual(claimsOf([d], 'GET', '/api/gh-sync'), ['github-sync']); assert.equal(d.routes[0].off, 'pass'); assert.equal(d.jobs.length, 1);
});
test('MOD-T23 s2 an old config.json', () => {
  assert.equal(def.legacy({}, {}).on, false); assert.equal(def.legacy({ githubSync: { ...GOOD, enabled: false } }, {}).on, false); const on = def.legacy({ githubSync: GOOD }, {});
  assert.equal(on.on, true); assert.deepEqual(on.values, { mode: 'read', board: 'My board', repos: [], newAfter: GOOD.newAfter, pollSeconds: 30 });
});
test('MOD-T23 s3 the test', async () => {
  const good = base({ exec: fakeExec([[/api user/, { stdout: 'someone\n' }]]) }); assert.deepEqual(await def.test({}, good), { ok: true });
  const odd = base({ config: { githubSync: { ...GOOD, mode: 'hush' } } }), bad = await def.test({}, odd); assert.equal(bad.ok, false); assert.match(bad.why, /githubSync\.mode/); assert.doesNotMatch(bad.why, /hush/); assert.equal(odd.exec.count(), 0);
  const out = await def.test({}, base({ exec: fakeExec([[/api user/, { code: 4, stderr: 'gh auth login' }]]) })); assert.equal(out.why, 'someone: signed out'); assert.ok(out.fix);
});
test('MOD-T23 s4 s5 its life', async (t) => {
  const gh = ghOnPath(t); quick(t); const b = base(); let names;
  const left = await leftAfter(async () => {
    const m = openModules({ defs: [def], base: b }); await m.startAll(); assert.equal(m.state('github-sync'), 'on', m.list()[0].reason); names = Object.keys(m.part('github-sync'));
    const sync = m.part('github-sync').ghSync; await until(() => gh.calls() >= 2 && sync.status().at); assert.equal(ghSyncAnswer(sync, { isOwner: true }).accounts[0].state, 'ok'); assert.equal(m.list()[0].status.ok, true);
    await m.disconnect('github-sync'); assert.deepEqual(ghSyncAnswer(m.parts().ghSync, { isOwner: true }), { off: true }); const n = gh.calls(), at = sync.status().at;
    await sync.round(); await new Promise((r) => { setTimeout(r, 200); }); assert.equal(gh.calls(), n, 'no call after the stop'); assert.equal(sync.status().at, at, 'no round after the stop');
    assert.equal((await m.connect('github-sync')).ok, true, m.list()[0].reason); const again = m.part('github-sync').ghSync; await until(() => again.status().at); assert.ok(gh.calls() > n); await m.stopAll(); assert.equal(m.state('github-sync'), 'off');
  });
  // no Delete data: the file holds which ticket is which issue. Without it the next start in write mode makes every issue a second time.
  assert.deepEqual(def.data, [], 'the pairs of tickets and issues are never offered for deletion');
  assert.equal(nothingLeft(left), null); assert.deepEqual(names, PARTS['github-sync']); assert.ok(existsSync(join(b.dataDir, 'gh-sync.sqlite')));
});
test('MOD-T23 s6 a gh that hangs', async (t) => {
  const gh = ghOnPath(t); gh.hang(); quick(t); const m = openModules({ defs: [def], base: base() }); await m.startAll(); await until(() => existsSync(join(gh.top, 'gh.pid'))); const pid = Number(readFileSync(join(gh.top, 'gh.pid'), 'utf8'));
  await m.disconnect('github-sync'); assert.equal(m.state('github-sync'), 'off', `${m.list()[0].reason}: within ${LIMITS.stopMs} ms`); await until(() => !alive(pid)); assert.equal(gh.calls(), 1, 'the round was cut, it asked nothing more');
});
test('MOD-T23 s7 the accounts of the connectors', async (t) => {
  ghOnPath(t, { login: 'ann' }); quick(t); const rows = [{ id: 'c_1', kind: 'github', name: 'mine', login: 'ann' }], { accounts: _none, ...rest } = GOOD;
  const m = openModules({ defs: [def], base: base({ config: { githubSync: rest }, connectors: { count: () => 1, list: () => rows } }) }); await m.startAll(); t.after(() => m.stopAll()); assert.equal(m.state('github-sync'), 'on', m.list()[0].reason);
  const sync = m.part('github-sync').ghSync; await until(() => sync.status().at); assert.deepEqual(sync.status().accounts, [{ login: 'ann', state: 'ok' }]);
});
