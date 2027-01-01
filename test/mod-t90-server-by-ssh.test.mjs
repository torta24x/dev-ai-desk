// MOD-T90 [sev:high] Dev Desk T-0425: the module "server": its rows are the Server connectors, and Test is the ssh look.
// Owner: "connect and disconnect on the page"; "every outside link of the desk is a module behind one interface".
// s1 the def; s2 legacy; s3 test() good and bad; s4 start, stop, start; s5 no part, route, tab or timer; s6 one ssh child for each server, as an argument list
import test from 'node:test';
import assert from 'node:assert/strict';
import { defineModule, LIMITS } from '../src/modules/contract.mjs';
import { fakeCtx, fakeExec, leftAfter, nothingLeft, openModules } from './mod-kit.mjs';
import def from '../src/modules/server/index.mjs';

const SHA = 'a1b2c3d4e5'.repeat(4);
const box = { kind: 'server', name: 'build box', host: 'server.example.com', port: 2222, user: 'someone', keyPath: '~/.ssh/id_desk' };
const storeOf = (...rows) => ({ list: () => rows });
const ask = (answers, values = {}, rows = [box]) => { const ctx = fakeCtx({ exec: fakeExec(answers), connectors: storeOf(...rows) }); return def.test(values, ctx).then((r) => ({ r, ctx })); };

test('MOD-T90 s1 defineModule takes the def: many rows, live, no need', () => {
  const d = defineModule(def); assert.equal(d.kind, 'server'); assert.equal(d.instances, 'many'); assert.equal(d.live, true); assert.equal(d.fixed, false); assert.deepEqual([d.needs, d.uses], [[], []]);
});
test('MOD-T90 s2 legacy: on only when a Server connector is there', () => {
  assert.equal(def.legacy({}, {}).on, false); assert.equal(def.legacy({ connectors: [] }, {}).on, false);
  assert.equal(def.legacy({ connectors: [{ kind: 'repo', name: 'my-app' }] }, {}).on, false); assert.equal(def.legacy({ connectors: [box] }, {}).on, true);
  assert.equal(def.legacy({ connectors: 'words' }, {}).on, false);
});
test('MOD-T90 s3 test(): good, and each bad one with its own why and fix', async () => {
  assert.deepEqual((await ask([])).r, { ok: true });
  assert.deepEqual((await ask([[/ cat /, { stdout: `${SHA}\n` }]], {}, [{ ...box, deployFile: '/srv/app/last-sha' }])).r, { ok: true });
  for (const [answer, why, fix, more = {}] of [
    [{ code: 255, stderr: 'someone@server.example.com: Permission denied (publickey).' }, /key refused/, /user and the key file/],
    [{ code: 255, stderr: 'Host key verification failed.' }, /host key not known/, /ssh -p 2222 someone@server\.example\.com/],
    [{ code: 255, stderr: 'ssh: connect to host server.example.com port 2222: Connection timed out' }, /timeout/, /host and the port/],
    [{ code: 127, stderr: 'not found' }, /no ssh/, /Install OpenSSH/],
    [{ code: 255, stderr: 'Permission denied (publickey).' }, /key refused/, /key file/, { deployFile: '/srv/app/last-sha' }],
    [{ code: 1, stderr: 'cat: no such file' }, /no commit in that file/, /40 signs/, { deployFile: '/srv/app/last-sha' }],
    [{ code: 0, stdout: 'words' }, /no commit in that file/, /40 signs/, { deployFile: '/srv/app/last-sha' }]]) {
    const { r } = await ask([[/^ssh /, answer]], {}, [{ ...box, ...more }]); assert.equal(r.ok, false); assert.match(r.why, why); assert.match(r.fix, fix); assert.match(r.why, /build box/, 'the row that is bad is named');
  }
  const none = (await ask([], {}, [])).r; assert.equal(none.ok, false); assert.match(none.why, /no server/); assert.match(none.fix, /Connectors/);
  const noStore = await def.test({}, fakeCtx()); assert.equal(noStore.ok, false);
});
test('MOD-T90 s3b values of one server are looked at alone; a value that is no host is refused before any child', async () => {
  const one = await ask([], { host: 'other.example.com' }); assert.deepEqual(one.r, { ok: true }); assert.match(one.ctx.exec.calls[0].line, /other\.example\.com/); assert.equal(one.ctx.exec.count(), 1);
  for (const v of [{ host: '-oProxyCommand=x' }, { host: 'a b' }, { host: 'server.example.com', port: '22;x' }, { host: 'server.example.com', user: '-x' }, { host: 'server.example.com', deployFile: '/srv/../x' }, { port: 22 }]) {
    const { r, ctx } = await ask([], v); assert.equal(r.ok, false, JSON.stringify(v)); assert.match(r.why, /^server\.(host|port|user|deployFile): (bad_value|missing)$/, 'the field is named, not the value'); assert.ok(r.fix); assert.equal(ctx.exec.count(), 0, 'no child for a bad value');
  }
});
test('MOD-T90 s4 start, stop, start again leaves nothing, and the status counts the servers', async () => {
  const left = await leftAfter(async () => {
    const mods = openModules({ defs: [def], base: fakeCtx({ config: { connectors: [box] }, connectors: storeOf(box) }) });
    await mods.startAll(); assert.equal(mods.state('server'), 'on'); assert.match(mods.list()[0].status.note, /^1 server$/);
    assert.equal((await mods.disconnect('server')).ok, true); assert.equal(mods.state('server'), 'off'); assert.equal((await mods.connect('server')).ok, true); await mods.stopAll();
  });
  assert.equal(nothingLeft(left), null);
});
test('MOD-T90 s5 it has no part, no route, no tab, no timer and no data', async () => {
  const d = defineModule(def); for (const k of ['routes', 'tabs', 'jobs', 'data', 'secrets', 'fields']) assert.deepEqual([...d[k]], [], k);
  const ctx = fakeCtx(); assert.equal((await def.start(ctx)).part ?? null, null); assert.equal(ctx.exec.count(), 0, 'a start asks no server');
});
test('MOD-T90 s6 one child for each server, all at the same time, never a shell, and the answer comes within the test time', async () => {
  const rows = ['a', 'b', 'c'].map((n) => ({ ...box, name: n, host: `${n}.example.com`, deployFile: '/srv/app/last-sha' })); let open = 0, most = 0;
  const { r, ctx } = await ask([[/^ssh /, async () => { open++; most = Math.max(most, open); await new Promise((done) => setImmediate(done)); open--; return { stdout: SHA }; }]], {}, rows);
  assert.deepEqual(r, { ok: true }); assert.equal(ctx.exec.count(), 3, 'a second child could outlive the test'); assert.equal(most, 3);
  const { cmd, args } = ctx.exec.calls[0]; assert.equal(cmd, 'ssh'); assert.ok(args.includes('BatchMode=yes') && args.includes('--') && args.includes(`${ctx.home}/.ssh/id_desk`), args.join(' '));
  let end; const from = Date.now(), slow = ask([[/^ssh /, () => new Promise((done) => { end = done; })]]); const late = (await slow).r; end({});
  assert.match(late.why, /timeout/); assert.ok(Date.now() - from < LIMITS.testMs, 'the contract gives a test 10 s');
});
