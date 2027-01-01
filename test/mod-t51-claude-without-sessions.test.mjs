// MOD-T51 [sev:high] Dev Desk T-0425: Claude accounts with the sessions module off: each route answers, a restart of a session is refused in words.
// Owner words (2027-01-01, verbatim): "anyone can start using it"
// s1 every accounts, limits and usage route answers, none is a fault of the desk · s2 a restart of sessions is refused with a fix · s3 sessions on again gives the restarter back
import { test } from 'node:test';
import assert from 'node:assert/strict';
import def from '../src/modules/claude/index.mjs';
import { openModules } from './mod-kit.mjs';
import { command, pids, serve, sessions, system, until, world } from './fixtures/mod-claude-box.mjs';

const config = (dir) => ({ loginCommand: command(dir), limits: { on: true }, system: { claudeUsage: true } });
const restarter = { scan: async () => ({ panes: [], mark: 'from sessions' }), restart: async () => ({ sessions: [] }) };
async function desk(t) { const base = world(); base.config = config(base.root); const m = openModules({ defs: [sessions({ restarter }), system({}), def], base }); await m.startAll(); t.after(() => m.stopAll()); return { m, base }; }

test('MOD-T51 s1 every route answers while sessions is off', async (t) => {
  const { m, base } = await desk(t); assert.deepEqual((await m.disconnect('sessions')).again, ['claude']); assert.equal(m.state('claude'), 'on'); const call = await serve(t, m);
  const got = {}; for (const [method, path, body] of [['GET', '/api/accounts'], ['GET', '/api/accounts/live'], ['GET', '/api/limits'], ['GET', '/api/system/usage'], ['GET', '/api/accounts/sessions'], ['POST', '/api/accounts/restart-sessions', {}],
    ['POST', '/api/accounts/nobody/use', {}], ['POST', '/api/limits/save', {}], ['POST', '/api/limits/switch', {}], ['POST', '/api/limits/resume', {}], ['POST', '/api/accounts/login', { name: 'gamma' }]]) { const r = await call(method, path, body); got[path] = r; assert.ok(r.status < 500, `${path}: ${r.status} ${JSON.stringify(r)}`); }
  for (const p of ['/api/accounts', '/api/accounts/live', '/api/limits', '/api/system/usage', '/api/accounts/login']) assert.equal(got[p].status, 200, p);
  assert.ok(Array.isArray(got['/api/system/usage'].accounts)); assert.ok(!('off' in got['/api/limits']));
  await until('the sign-in command', () => pids(base.root).length === 1);
  const code = await call('POST', `/api/accounts/login/${'0'.repeat(8)}-0000-0000-0000-${'0'.repeat(12)}/code`, { code: 'x' }); assert.equal(code.error, 'no_login');
});
test('MOD-T51 s2 a restart is refused in words, at both doors', async (t) => {
  const { m } = await desk(t); await m.disconnect('sessions'); const call = await serve(t, m);
  for (const r of [await call('GET', '/api/accounts/sessions'), await call('POST', '/api/accounts/restart-sessions', {})]) { assert.equal(r.status, 409); assert.equal(r.error, 'no_tmux'); assert.ok(r.reason); }
});
test('MOD-T51 s3 with sessions on again the restarter is back', async (t) => {
  const { m } = await desk(t); await m.disconnect('sessions'); await m.connect('sessions'); const call = await serve(t, m); assert.equal((await call('GET', '/api/accounts/sessions')).mark, 'from sessions');
});
