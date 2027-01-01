// MOD-T50 [sev:high] Dev Desk T-0425: the Claude module (accounts, usage, limits): its def and its life.
// Owner words (2027-01-01, verbatim): "as of now the dev desk is ... in hard way connected to our Q server, our Mac, our login IDs ... anyone can start using it"
// s1 defineModule takes the def · s2 legacy on three configs, and a desk with only usage or limits · s3 test() good and bad, and it changes nothing
// s4 start, stop, start again, nothing left · s5 the part has only names of PARTS, and what today's desk opens · s6 after stop an old part does no more, and work in flight has ended
// s7 connected on the page with no word in the config: the command of the example, and the folder of the page
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import def from '../src/modules/claude/index.mjs';
import { PARTS, defineModule } from '../src/modules/contract.mjs';
import { fakeExec, leftAfter, nothingLeft, openModules } from './mod-kit.mjs';
import { sessions, system, until, world } from './fixtures/mod-claude-box.mjs';

const ALL = { loginCommand: ['true'], limits: { on: true }, system: { claudeUsage: true, name: 'Box' } };
const open = (base, more = {}) => openModules({ defs: [sessions({}), system({}), def], base, ...more });

test('MOD-T50 s1 the def is taken, and says what it uses', () => {
  const d = defineModule(def); assert.equal(d.kind, 'claude'); assert.deepEqual([d.uses, d.needs, d.instances], [['sessions', 'system'], [], 'many']);
  assert.ok(d.routes.length && d.routes.every((r) => r.off === 'pass')); assert.deepEqual(d.tabs.map((x) => x.id), ['accBtn']);
});
test('MOD-T50 s2 legacy: absent, off, on', () => {
  const on = (c) => def.legacy(c, {}).on;
  assert.deepEqual([on({}), on({ loginCommand: null, limits: { on: false }, system: { claudeUsage: false } }), on({ loginCommand: ['x'] })], [false, false, true]);
  assert.deepEqual([on({ limits: { on: true } }), on({ system: { claudeUsage: true } }), on({ limits: { on: 'yes' } })], [true, true, false], 'usage and limits run today with no sign-in command');
  assert.equal(on({ handover: { enabled: true } }), true, 'the handover needs it, also with no sign-in command'); assert.equal(def.legacy({ paths: { claudeDir: '/srv/c' } }, {}).values.claudeDir, '/srv/c');
});
test('MOD-T50 s3 test(): the folder and the program, each in words', async () => {
  const base = world(), ctx = { ...base }, bad = { ...base, exec: fakeExec([[/^claude /, { code: 127 }]]) };
  assert.deepEqual(await def.test({}, ctx), { ok: true });
  const no = await def.test({}, bad); assert.equal(no.ok, false); assert.match(no.why, /program/); assert.ok(no.fix);
  rmSync(base.site.claudeDir, { recursive: true }); const gone = await def.test({}, ctx); assert.equal(gone.ok, false); assert.match(gone.why, /folder/); assert.ok(gone.fix); assert.ok(!existsSync(base.site.claudeDir), 'the test makes nothing');
});
test('MOD-T50 s4 start, stop, start again: nothing is left', async () => {
  const m = open(world({ config: ALL }));
  const left = await leftAfter(async () => { await m.startAll(); assert.equal(m.state('claude'), 'on', m.list().find((x) => x.kind === 'claude').reason); assert.equal((await m.disconnect('claude')).ok, true); assert.equal(m.state('claude'), 'off'); assert.equal((await m.connect('claude')).ok, true); await m.stopAll(); });
  assert.equal(nothingLeft(left), null);
});
test('MOD-T50 s5 the part is what today\'s desk opens', async () => {
  const m = open(world({ config: ALL })); await m.startAll(); const p = m.part('claude');
  assert.deepEqual(Object.keys(p).sort(), [...PARTS.claude].sort()); assert.deepEqual(p.accounts.list().map((a) => a.name), ['alpha', 'beta']);
  assert.equal(typeof p.limits.route, 'function'); assert.deepEqual(p.claudeUsage.view().accounts, []); assert.equal(m.list().find((x) => x.kind === 'claude').status.ok, true); await m.stopAll();
  const only = open(world({ config: { limits: { on: true } } })); await only.startAll(); const o = only.part('claude'); assert.equal(o.accounts, null, 'no sign-in command, no accounts, as today'); assert.equal(o.claudeUsage, null); assert.ok(o.limits); await only.stopAll();
});
test('MOD-T50 s6 a stop waits for the look in flight, and an old part does no more', async () => {
  let go; const gate = new Promise((r) => { go = r; }), exec = fakeExec([[/list-panes/, async () => { await gate; return { code: 0, stdout: '%1\ta\t/x\tclaude\n' }; }]]);
  const m = open(world({ config: ALL, exec })); await m.startAll(); const p = m.part('claude'), look = p.limits.route({ method: 'GET', path: '/api/limits' });
  await until('the look', () => exec.count(/list-panes/) === 1); let over = false; const end = m.disconnect('claude').then(() => { over = true; });
  await new Promise((r) => setImmediate(r)); assert.equal(over, false, 'the look is still on'); go(); await end; assert.equal((await look).status, 200); const n = exec.calls.length;
  for (const call of [() => p.accounts.list(), () => p.accounts.startLogin('alpha'), () => p.limits.route({ method: 'GET', path: '/api/limits' }), () => p.claudeUsage.watch()]) assert.throws(call, { code: 'module_off' });
  assert.equal(exec.calls.length, n); await m.stopAll();
});
test('MOD-T50 s7 connected on the page: the command of the example, the folder of the page', async () => {
  const base = world({ more: { example: { loginCommand: ['true'] } } }), c = join(base.root, 'other'), a = join(base.root, 'saved'); mkdirSync(c); mkdirSync(a); writeFileSync(join(a, 'gamma.json'), '{}');
  const m = open(base, { values: { claude: { claudeDir: c, accountsDir: a, limits: true } } }); await m.startAll(); assert.equal(m.state('claude'), 'off'); await m.connect('claude');
  assert.deepEqual(m.part('claude').accounts.list().map((x) => x.name), ['gamma']); assert.ok(m.part('claude').limits); assert.equal(m.part('claude').claudeUsage, null); await m.stopAll();
});
