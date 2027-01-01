// MOD-T56 [sev:critical] Dev Desk T-0425: a sign-in that waits for its code, and a restart of sessions, are not cut by a switch on the Modules page.
// Owner words (2027-01-01, verbatim): "our login IDs ... anyone can start using it"
// s1 the real modules: CI and Repos restart neither claude nor sessions, so a waiting sign-in goes on; who restarts is said here
// s2 a Disconnect of claude or sessions is refused in words while a sign-in waits, and goes through when it is over
// s3 the same while sessions are being restarted
import { test } from 'node:test';
import assert from 'node:assert/strict';
import claude from '../src/modules/claude/index.mjs';
import { usersOf } from '../src/modules/contract.mjs';
import { findModules, openModules } from '../src/modules/registry.mjs';
import { openRestarter } from '../src/sessions.mjs';
import { command, lives, pids, sessions, system, world } from './fixtures/mod-claude-box.mjs';

const box = () => { const base = world(); base.config = { loginCommand: command(base.root) }; return base; };
test('MOD-T56 s1 who starts again', async () => {
  const { defs } = await findModules(), by = Object.fromEntries(['ci', 'repos', 'system', 'github', 'sessions', 'claude'].map((k) => [k, usersOf(defs, k).sort()])); assert.deepEqual(by, { ci: [], repos: ['chat', 'ci'], system: [], github: ['github-sync'], sessions: ['chat', 'claude', 'handover'], claude: ['handover'] });
});
test('MOD-T56 s2 a sign-in waits', async (t) => {
  const base = box(), m = openModules({ defs: [sessions({}), system({}), claude], base, want: { sessions: true, system: true, claude: true } }); await m.startAll(); t.after(() => m.stopAll()); assert.equal(m.state('claude'), 'on'); await m.part('claude').accounts.startLogin('gamma');
  for (const kind of ['claude', 'sessions']) assert.deepEqual(await m.disconnect(kind), { ok: false, code: 'busy', reason: 'a sign-in waits for its code' }, kind); assert.equal((await m.disconnect('system')).ok, true, 'this one restarts nobody'); assert.ok(lives(pids(base.root)[0]), 'the command still waits');
  await m.stopAll(); await m.startAll(); assert.equal((await m.disconnect('claude')).ok, true);
});
test('MOD-T56 s3 a restart of sessions runs', async () => {
  let go; const held = new Promise((r) => { go = r; }), r = openRestarter({ exec: async () => { await held; return { code: 1, stdout: '', stderr: '' }; }, projectsDir: '/made/up', sessionsDir: '/made/up' }); assert.equal(r.running(), false); const p = r.restart({}).catch(() => {}); assert.equal(r.running(), true); go(); await p; assert.equal(r.running(), false);
  const def = (await import('../src/modules/sessions/index.mjs')).default, text = def.start.toString(); assert.match(text, /busy: \(\) => \(restarter\.running\(\)/);
});
