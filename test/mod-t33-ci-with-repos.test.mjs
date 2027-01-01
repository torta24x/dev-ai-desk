// MOD-T33 [sev:high] Dev Desk T-0425: CI with repos off and on: the registry starts it again, so it never holds the hub of a reader that stopped.
// Owner 2027-01-01: every outside link of the desk is a module behind one interface; connect and disconnect on the page.
// s1 repos off: the GitHub side is off, the runs of this machine stay; s2 repos on: ci starts again and reads GitHub; s3 off again; s4 the token of a connector
import test from 'node:test';
import assert from 'node:assert/strict';
import { openModules, leftAfter, nothingLeft } from './mod-kit.mjs';
import { base, program, reposDef, until } from './mod-w2-kit.mjs';
import ci from '../src/modules/ci/index.mjs';

const RATE = "console.log(JSON.stringify({ resources: { core: { limit: 5000, remaining: 0, reset: 1 } } }));";

test('MOD-T33 s1 s2 s3 the hub is null, then there, then null; ci is another one each time', async (t) => {
  const b = base(t, { ci: { enabled: true } }), gh = program(b.root, 'gh', RATE);
  const hub = () => ({ repos: [{ name: 'harbour', github: 'acme/harbour', dir: b.root }], run: null, gh: gh.file, env: { PATH: process.env.PATH, HOME: b.home }, prOf: () => null });
  const mods = openModules({ defs: [ci, reposDef(hub)], base: b });
  const left = await leftAfter(async () => {
    await mods.startAll(); assert.equal(mods.state('repos'), 'off'); const first = mods.part('ci').ci; await first.github.watch(); assert.deepEqual(first.github.state(), { state: 'off' }); assert.deepEqual((await first.list()).runs, []); assert.equal(gh.calls().length, 0);
    assert.deepEqual((await mods.connect('repos')).again, ['ci']); const second = mods.part('ci').ci; assert.notEqual(second, first);
    await second.github.watch(); await until('a gh call', () => gh.calls().length > 0); assert.notEqual(second.github.state().state, 'off');
    assert.deepEqual((await mods.disconnect('repos')).again, ['ci']); const third = mods.part('ci').ci; assert.notEqual(third, second); await third.github.watch(); assert.deepEqual(third.github.state(), { state: 'off' });
    await mods.stopAll();
  });
  assert.equal(nothingLeft(left), null); assert.equal(gh.alive().length, 0);
});

test('MOD-T33 s4 a repo whose connector holds a token: gh gets it in its environment, for its folder only', async (t) => {
  const b = base(t, { ci: { enabled: true } }), asked = [], gh = program(b.root, 'gh', `fs.writeFileSync(${JSON.stringify(b.root)} + '/had', String(Boolean(process.env.GH_TOKEN))); ${RATE}`);
  b.connectors = { count: () => 1, tokenFor: (dir) => { asked.push(dir); return { id: 'c1', field: 'token' }; }, secrets: { withSecret: async (id, field, f) => f(`made-up-${id}-${field}`) } };
  const hub = () => ({ repos: [{ name: 'harbour', github: 'acme/harbour', dir: b.root }], run: null, gh: gh.file, env: { PATH: process.env.PATH, HOME: b.home }, prOf: () => null });
  const mods = openModules({ defs: [reposDef(hub), ci], base: b, want: { repos: true } }); await mods.startAll(); await mods.part('ci').ci.github.watch(); await mods.stopAll();
  const { readFileSync } = await import('node:fs'); const { join } = await import('node:path'); assert.deepEqual([...new Set(asked)], [b.root]); assert.equal(readFileSync(join(b.root, 'had'), 'utf8'), 'true'); assert.ok(!JSON.stringify(gh.calls()).includes('made-up'));
});
