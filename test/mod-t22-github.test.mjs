// MOD-T22 [sev:high] Dev Desk T-0425: the module "github": the sign-ins at GitHub, kept as connectors. No part, no route, no secret of its own.
// Owner words (lead, 1 Jan 2027, verbatim): "every outside link of the desk is a module behind one interface; connect and disconnect on the page"
// s1 the def. s2 on by an old config.json that reads GitHub. s3 test() is the one of the connector: the right login, the wrong one, signed out, no gh, no connector.
// s4 a token goes to gh by its environment only: never in an argument, a value, an answer or a line of the log. s5 its life leaves nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defineModule } from '../src/modules/contract.mjs';
import { openModules, fakeCtx, fakeExec, leftAfter, nothingLeft } from './mod-kit.mjs';
import { marker } from './fixtures/connectors-desk.mjs';
const def = (await import('../src/modules/github/index.mjs').catch((e) => ({ default: { missing: e.message } }))).default;
const store = (rows, token = null) => ({ count: () => rows.length, list: () => rows, secrets: { state: () => (token ? 'set' : 'not set'), withSecret: async (_id, _field, f) => f(token) } });
const ann = { id: 'c_1', kind: 'github', name: 'mine', login: 'ann' }, repo = { id: 'c_2', kind: 'repo', name: 'x', path: '/x' };

test('MOD-T22 s1 the def', () => { assert.equal(def.missing, undefined); const d = defineModule(def); assert.equal(d.kind, 'github'); assert.equal(d.instances, 'many'); assert.equal(d.routes.length + d.tabs.length + d.secrets.length + d.fields.length, 0); });
test('MOD-T22 s2 an old config.json', () => {
  assert.equal(def.legacy({}, {}).on, false); assert.equal(def.legacy({ branches: { enabled: true, repos: [{ name: 'a', dir: '/a' }] } }, {}).on, false); assert.equal(def.legacy({ branches: { enabled: false, repos: [{ github: 'ann/one' }] } }, {}).on, false);
  assert.equal(def.legacy({ branches: { enabled: true, repos: [null, { github: 'ann/one' }] } }, {}).on, true); assert.deepEqual(def.legacy({ githubSync: { enabled: true } }, {}), { on: true, values: {} });
});
test('MOD-T22 s3 the test', async () => {
  const ask = (answer, rows = [repo, ann]) => def.test({}, fakeCtx({ connectors: store(rows), exec: fakeExec([[/api user/, answer]]) }));
  assert.deepEqual(await ask({ stdout: 'Ann\n' }), { ok: true }); const other = await ask({ stdout: 'bob\n' }); assert.equal(other.ok, false); assert.equal(other.why, 'mine: wrong account'); assert.ok(other.fix);
  assert.equal((await ask({ code: 4, stderr: 'To get started with GitHub CLI, please run:  gh auth login' })).why, 'mine: signed out'); assert.equal((await ask({ code: 127, stderr: 'spawn gh ENOENT' })).why, 'mine: no gh');
  assert.deepEqual(await ask({ stdout: 'bob\n' }, []), { ok: true }, 'no connector: the sign-in of gh on this machine'); assert.equal((await ask({ code: 4 }, [])).why, 'signed out');
});
test('MOD-T22 s4 the token', async () => {
  const token = marker(), exec = fakeExec([[/api user/, (_c, _a, o) => (o.env?.GH_TOKEN === token ? { stdout: 'ann\n' } : { code: 4, stderr: 'gh auth login' })]]), base = fakeCtx({ connectors: store([ann], token), exec });
  const got = await def.test({}, base), m = openModules({ defs: [def], base }); await m.connect('github'); assert.deepEqual(got, { ok: true });
  assert.ok(!JSON.stringify([got, m.list(), base.lines, exec.calls]).includes(token)); await m.stopAll();
});
test('MOD-T22 s5 its life', async () => {
  const base = fakeCtx({ connectors: store([ann, repo]) });
  const left = await leftAfter(async () => { const m = openModules({ defs: [def], base }); assert.equal((await m.connect('github')).ok, true); assert.equal(m.part('github'), null); assert.match(m.list()[0].status.note, /^1 /); await m.disconnect('github'); assert.equal((await m.connect('github')).ok, true); await m.stopAll(); assert.equal(m.state('github'), 'off'); });
  assert.equal(nothingLeft(left), null); assert.equal(base.exec.count(), 0, 'a start asks GitHub nothing');
});
