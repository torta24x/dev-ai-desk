// MOD-T55 [sev:critical] Dev Desk T-0425: after Claude goes off there is no sign-in command, no folder of a sign-in and no timer.
// Owner words (2027-01-01, verbatim): "our login IDs ... anyone can start using it"
// s1 a sign-in that waits for its code · s2 one that has given no link yet: its caller is told · s3 a call that comes late starts nothing · s4 a switch in flight ends and changes nothing
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import claude from '../src/modules/claude/index.mjs';
import { leftAfter, nothingLeft, openModules } from './mod-kit.mjs';
import { picture } from './hnd-engine-box.mjs';
import { command, lives, loginFolders, pids, sessions, system, until, world } from './fixtures/mod-claude-box.mjs';

const open = (base) => openModules({ defs: [sessions({}), system({}), claude], base });
function box(more) { const base = world(); base.config = { loginCommand: command(base.root, more) }; return base; }

test('MOD-T55 s1 a sign-in that waits is gone with the module', async () => {
  const base = box(), m = open(base), was = loginFolders();
  const left = await leftAfter(async () => { await m.startAll(); const r = await m.part('claude').accounts.startLogin('gamma'); assert.match(r.url, /^https/); assert.equal(loginFolders().length, was.length + 1); assert.ok(lives(pids(base.root)[0])); assert.equal(m.part('claude').accounts.waiting(), 1); await m.stopAll(); }); // 2027-01-01 (T-0425): the end of the desk; a Disconnect is refused then, MOD-T56
  assert.equal(nothingLeft(left), null); assert.deepEqual(loginFolders(), was); assert.ok(!lives(pids(base.root)[0])); assert.equal(m.state('claude'), 'off');
});
test('MOD-T55 s2 one with no link yet: the caller is told and nothing is left', async () => {
  const base = box({ slow: true }), m = open(base), was = loginFolders();
  const left = await leftAfter(async () => { await m.startAll(); const wait = m.part('claude').accounts.startLogin('gamma').then(() => null, (e) => e.code); await until('the command', () => pids(base.root).length); await m.stopAll(); assert.equal(await wait, 'no_link'); });
  assert.equal(nothingLeft(left), null); assert.deepEqual(loginFolders(), was); assert.ok(!lives(pids(base.root)[0])); assert.equal(m.state('claude'), 'off');
});
test('MOD-T55 s3 a call that comes after the stop starts nothing', async () => {
  const base = box(), m = open(base); await m.startAll(); const { accounts } = m.part('claude'); await m.disconnect('claude'); assert.throws(() => accounts.startLogin('gamma'), { code: 'module_off' }); assert.deepEqual(pids(base.root), []);
});
test('MOD-T55 s4 a switch that waits for an answer ends at once and changes nothing', async (t) => {
  const real = globalThis.fetch; t.after(() => { globalThis.fetch = real; }); let asked = 0;
  globalThis.fetch = (_u, { signal }) => { asked += 1; return new Promise((_, no) => { if (signal.aborted) return no(signal.reason); signal.addEventListener('abort', () => no(signal.reason), { once: true }); }); };
  const base = box(), cred = (n) => JSON.stringify({ claudeAiOauth: { accessToken: `made-up-${n}`, expiresAt: 4e12 } }); writeFileSync(base.site.credentialsFile, cred('live'), { mode: 0o600 }); writeFileSync(join(base.site.accountsDir, 'beta.json'), cred('beta'), { mode: 0o600 });
  const m = open(base); await m.startAll(); const before = picture(base.site.accountsDir, (p) => p.includes('.switch.lock')), wait = m.part('claude').accounts.useVerified('beta').then(() => null, (e) => e.code); await until('the question', () => asked > 0);
  assert.equal((await m.disconnect('claude')).ok, true); assert.equal(m.state('claude'), 'off', m.list().at(-1).reason); assert.ok(await wait); assert.deepEqual(picture(base.site.accountsDir), before);
});
