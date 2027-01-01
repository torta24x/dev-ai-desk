// MOD-T32 [sev:high] Dev Desk T-0425: the use of your app is a module: no timer and no container child after stop.
// Owner 2027-01-01: every outside link of the desk is a module behind one interface; connect and disconnect on the page.
// s1 the def is taken; s2 legacy on three configs; s3 test() good and bad; s4 start, stop, start, nothing left; s5 the part; s6 a read in flight ends at stop with its container; s7 the env file is never read
import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineModule, PARTS } from '../src/modules/contract.mjs';
import { openModules, fakeExec, leftAfter, nothingLeft } from './mod-kit.mjs';
import { base, onPath, program, until, withEnv } from './mod-w2-kit.mjs';
import { marker } from './fixtures/connectors-desk.mjs';
import usage from '../src/modules/usage/index.mjs';

const ROW = JSON.stringify([{ orgId: 'org-1', company: 'Harbour', people: 2 }]);
function rig(t, body) {
  withEnv(t, 'DESK_USAGE_ENV', undefined); const b = base(t), secret = marker(), env = join(b.root, 'app.env'); writeFileSync(env, `DATABASE_URL=${secret}\n`);
  b.config.usage = { envFile: env, refreshMinutes: 180 }; const docker = body === undefined ? null : program(b.root, 'docker', body); if (docker) onPath(t, b.root); return { b, env, secret, docker };
}
const GOOD = `if (args[0] === 'run') { process.stdin.resume(); process.stdin.on('end', () => { console.log(${JSON.stringify(ROW)}); }); }`;
const HANGS = "if (args[0] === 'run') { process.stdin.resume(); hang(); }";

test('MOD-T32 s1 defineModule takes the def: two routes, usageTab, one job', () => {
  const d = defineModule(usage); assert.equal(d.kind, 'usage'); assert.deepEqual(d.tabs.map((x) => x.id), ['usageTab']); assert.equal(d.routes.length, 2); assert.ok(d.routes.every((r) => r.off === 'pass')); assert.equal(d.jobs.length, 1);
  assert.equal(d.fields.find((f) => f.key === 'envFile').type, 'path');
});

test('MOD-T32 s2 legacy: on when the env file is named and there; DESK_USAGE_ENV names it too', (t) => {
  const { b, env } = rig(t); assert.equal(usage.legacy({}, {}).on, false); assert.equal(usage.legacy({ usage: { envFile: join(b.root, 'gone.env') } }, {}).on, false); assert.equal(usage.legacy(b.config, {}).on, true);
  assert.deepEqual(usage.legacy(b.config, {}).values, { envFile: env, refreshMinutes: 180 });
  process.env.DESK_USAGE_ENV = env; assert.equal(usage.legacy({}, {}).on, true); assert.equal(usage.legacy({}, {}).values.envFile, env);
});

test('MOD-T32 s3 test(): the file and docker; what is wrong says what to do; docker is asked for its version only', async (t) => {
  const { b, env } = rig(t), good = fakeExec(); assert.deepEqual(await usage.test({ envFile: env }, { ...b, exec: good }), { ok: true }); assert.deepEqual(good.calls.map((c) => c.args[0]), ['version']);
  for (const [v, exec] of [[{}, good], [{ envFile: join(b.root, 'gone') }, good], [{ envFile: b.root }, good], [{ envFile: env, refreshMinutes: 0 }, good], [{ envFile: env }, fakeExec([[/^docker/, { code: 127 }]])]]) {
    const r = await usage.test(v, { ...b, exec }); assert.equal(r.ok, false, JSON.stringify(v)); assert.ok(r.why && r.fix);
  }
});

test('MOD-T32 s4 s5 start reads at once, stop, start again: nothing left, only the names of PARTS, the answer of today', async (t) => {
  const { b, env, secret, docker } = rig(t, GOOD); const mods = openModules({ defs: [usage], base: b });
  const left = await leftAfter(async () => {
    await mods.startAll(); assert.equal(mods.state('usage'), 'on'); assert.deepEqual(Object.keys(mods.part('usage')), PARTS.usage);
    await until('the first read', () => mods.part('usage').usage.view().readAt); const v = mods.part('usage').usage.view(); assert.equal(v.orgs[0].orgId, 'org-1'); assert.equal(v.refreshMinutes, 180); assert.equal(mods.list()[0].status.ok, true);
    await mods.disconnect('usage'); assert.equal(mods.part('usage'), null); await mods.connect('usage'); await mods.stopAll();
  });
  assert.equal(nothingLeft(left), null); assert.equal(docker.alive().length, 0);
  // s7: the file goes by its path; what is in it is in no argument, answer or line.
  const args = docker.calls().filter((c) => c.args[0] === 'run').map((c) => c.args); assert.ok(args.length && args.every((a) => a[a.indexOf('--env-file') + 1] === env)); assert.ok(!JSON.stringify([docker.calls(), b.lines, mods.list()]).includes(secret));
});

test('MOD-T32 s7 the module works with a file that the desk may not open', async (t) => {
  const { b, env } = rig(t, GOOD); chmodSync(env, 0o000); const mods = openModules({ defs: [usage], base: b }); await mods.startAll(); await until('the read', () => { const v = mods.part('usage').usage.view(); assert.equal(v.error, null); return v.readAt; }); await mods.stopAll();
});

test('MOD-T32 s6 stop in the middle of a read: the child ends, its container is taken away by name, no read after', async (t) => {
  const { b, docker } = rig(t, HANGS); const mods = openModules({ defs: [usage], base: b }); let held;
  const left = await leftAfter(async () => { await mods.startAll(); held = mods.part('usage').usage; await until('the read', () => docker.alive().length === 1); assert.equal((await mods.disconnect('usage')).ok, true); });
  assert.equal(nothingLeft(left), null); assert.equal(mods.state('usage'), 'off', JSON.stringify(mods.list())); assert.equal(docker.alive().length, 0, 'the docker child lives on');
  const run = docker.calls().find((c) => c.args[0] === 'run').args, name = run[run.indexOf('--name') + 1]; assert.ok(run.includes('--name'));
  assert.deepEqual(docker.calls().filter((c) => c.args[0] === 'rm').map((c) => c.args), [['rm', '-f', name]]);
  const n = docker.calls().length, v = held.view(); assert.deepEqual(await held.refresh(), v); assert.equal(docker.calls().length, n, 'a read after the stop');
});

test('MOD-T32 s4 no env file: failed, with what to do', async (t) => {
  const { b } = rig(t); b.config.usage = {}; const mods = openModules({ defs: [usage], base: b, want: { usage: true } }); await mods.startAll(); const row = mods.list()[0]; assert.equal(row.state, 'failed'); assert.ok(row.reason && row.fix);
});
