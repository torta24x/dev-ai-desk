// MOD-T20 [sev:high] Dev Desk T-0425: the module "repos": what it says of itself, and its life.
// Owner words (lead, 1 Jan 2027, verbatim): "every outside link of the desk is a module behind one interface; connect and disconnect on the page"
// s1 the def is taken, its routes are those of today and let the null path answer. s2 on or off and values from an old config.json.
// s3 test() says which project is no git folder, by its name and not by its path. s4 start, stop, start again leaves nothing. s5 the part.
// s6 the page beats branches.enabled false of the file, and the row says which key to change.
// s7 a gh that hangs is killed by the stop, and the stop does not wait for its time limit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { PARTS, defineModule, claimsOf } from '../src/modules/contract.mjs';
import { openModules, fakeCtx, fakeExec, leftAfter, nothingLeft } from './mod-kit.mjs';
import { alive, pidOf, repoBox, until } from './mod-branches-box.mjs';
const def = (await import('../src/modules/repos/index.mjs').catch((e) => ({ default: { missing: e.message } }))).default;

test('MOD-T20 s1 the def', () => {
  assert.equal(def.missing, undefined); const d = defineModule(def); assert.equal(d.kind, 'repos'); assert.equal(d.instances, 'many'); assert.deepEqual(d.needs, []);
  for (const path of ['/api/branches', '/api/branches/shot', '/api/branches/events', '/api/branches/run']) {
    assert.deepEqual(claimsOf([d], 'GET', path), ['repos'], path); assert.equal(d.routes.find((r) => r.path.test(path)).off, 'pass', path);
  }
  assert.deepEqual(claimsOf([d], 'GET', '/api/branchesx'), []); assert.deepEqual(d.tabs.map((t) => t.id), ['brTab']);
});
test('MOD-T20 s2 an old config.json', () => {
  assert.equal(def.legacy({}, { branches: { enabled: true, refreshMs: 60000 } }).on, false, 'the example switches nothing on');
  assert.equal(def.legacy({ branches: { enabled: false } }, {}).on, false); assert.equal(def.legacy({ branches: { enabled: 'yes' } }, {}).on, false);
  const on = def.legacy({ branches: { enabled: true, refreshMs: 90000, repos: [{ name: 'a', dir: '/a' }] } }, { branches: { windowDays: 7 } });
  assert.equal(on.on, true); assert.deepEqual(on.values, { refreshMs: 90000 }, 'only what the file itself has, for the file wins over the page');
});
test('MOD-T20 s3 the test', async () => {
  const config = { branches: { repos: [{ name: 'alpha', dir: '/made/up/alpha' }, { name: 'beta', dir: '~/beta' }] } };
  const good = fakeExec([[/rev-parse/, { stdout: 'true\n' }]]); assert.deepEqual(await def.test({}, fakeCtx({ config, exec: good })), { ok: true }); assert.equal(good.count(/rev-parse/), 2);
  const bad = await def.test({}, fakeCtx({ config, exec: fakeExec([[/made\/up/, { stdout: 'true\n' }], [/rev-parse/, { code: 128, stderr: 'fatal: secret words' }]]) }));
  assert.equal(bad.ok, false); assert.match(bad.why, /beta/); assert.ok(bad.fix); assert.doesNotMatch(JSON.stringify(bad), /secret words|made\/up/);
  const none = await def.test({}, fakeCtx({ config, exec: fakeExec([[/git/, { code: 127 }]]) })); assert.equal(none.ok, false); assert.match(none.why, /git/);
  assert.deepEqual(await def.test({}, fakeCtx({ exec: fakeExec() })), { ok: true }, 'no project yet is no fault');
});
test('MOD-T20 s4 s5 its life', async (t) => {
  const box = repoBox(t); let names, seen;
  const left = await leftAfter(async () => {
    const m = openModules({ defs: [def], base: fakeCtx(box.base) }); await m.startAll(); assert.equal(m.state('repos'), 'on', m.list()[0].reason);
    names = Object.keys(m.part('repos')); await m.part('repos').branchesHold.now().branches.watch();
    assert.equal(m.list()[0].status.ok, true);
    const old = m.part('repos').branchesHold.now().branches; await m.disconnect('repos'); assert.equal(m.part('repos'), null); assert.equal(m.parts().branchesHold, null);
    const calls = old.calls(); old.look(); await old.watch(); assert.equal(old.calls(), calls, 'a reader that was stopped reads nothing'); await assert.rejects(async () => old.hub().run('git', ['--version']), 'its tools are shut too');
    assert.equal((await m.connect('repos')).ok, true); seen = (await m.part('repos').branchesHold.now().branches.watch()).repos.map((r) => r.name); await m.stopAll();
  });
  assert.equal(nothingLeft(left), null); assert.ok(names.every((n) => PARTS.repos.includes(n)) && names.length === PARTS.repos.length, names.join()); assert.deepEqual(seen, ['alpha']);
});
test('MOD-T20 s6 the page beats the file', async (t) => {
  const box = repoBox(t); box.base.config.branches.enabled = false; const m = openModules({ defs: [def], base: fakeCtx(box.base) }); await m.startAll(); assert.equal(m.state('repos'), 'off');
  await m.connect('repos'); t.after(() => m.stopAll()); const b = m.part('repos').branchesHold.now().branches; assert.equal(b.enabled, true); assert.ok((await b.watch()).repos[0].rows.some((r) => r.branch === 'feature/one'));
  assert.match(m.list()[0].status.note, /branches\.enabled/); assert.equal(box.base.config.branches.enabled, false, 'the config of the desk is not changed');
});
test('MOD-T20 s7 a hanging gh ends with the stop', async (t) => {
  const box = repoBox(t, { gh: 'hang' }); const m = openModules({ defs: [def], base: fakeCtx(box.base) }); await m.startAll();
  const b = m.part('repos').branchesHold.now().branches; b.look(); await until(() => existsSync(join(box.top, 'gh.pid'))); const pid = pidOf(box); assert.ok(alive(pid), 'gh runs');
  await m.disconnect('repos'); assert.equal(m.state('repos'), 'off', m.list()[0].reason); await until(() => !alive(pid)); assert.equal(b.view().reading, false);
});
