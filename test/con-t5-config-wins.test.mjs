// CON-T5 (T-0425, [sev: high]): "everything should be connected in a structured fashion" (owner). What config.json says stays, and today's ssh call stays.
// s1 without user, port and key file the ssh argument list is the one of before, sign for sign; with them each is an argument of its own · s2 a hostile value never reaches ssh
// s5 branches.enabled false: the row names it and does not say live · s6 "start the desk again" for a repo only when the config has a list of folders
// s3 a repo of config.json with the same name wins, and the row says so · s4 a sign-in folder that others can write in is not used
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { sshArgs, sshSha } from '../src/branch-read.mjs';
import { openConnectors } from '../src/connectors.mjs';
import { overlay } from '../src/connectors-contract.mjs';

const SHA = 'a1'.repeat(20), TODAY = ['-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '--', 'server.example.com', 'cat', '/srv/app/last-sha'];
const ask = async (more) => { const calls = []; const sha = await sshSha({ run: async (...a) => { calls.push(a); return `${SHA}\n`; }, dir: '/x', env: { A: '1' } }, { host: 'server.example.com', path: '/srv/app/last-sha', ...more }); return { sha, calls }; };
test('s1 the argument list', async () => {
  const today = await ask({}); assert.equal(today.sha, SHA); assert.deepEqual(today.calls, [['ssh', TODAY, { cwd: '/x', env: { A: '1' }, timeoutMs: 20000, maxBytes: 4096 }]]); assert.deepEqual((await ask({ user: null, port: null, keyPath: null })).calls[0][1], TODAY);
  assert.deepEqual((await ask({ user: 'someone', port: 2222, keyPath: '/home/user/my keys/.ssh/id' })).calls[0][1], ['-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-p', '2222', '-l', 'someone', '-i', '/home/user/my keys/.ssh/id', '-o', 'IdentitiesOnly=yes', '--', 'server.example.com', 'cat', '/srv/app/last-sha']);
  assert.deepEqual(sshArgs({ host: 'h' }, ['true']).slice(-3), ['--', 'h', 'true']);
});
test('s2 a hostile value is refused before ssh', async () => {
  for (const bad of [{ host: '-oProxyCommand=x' }, { user: '-l' }, { user: 'a b' }, { port: '22' }, { port: 0 }, { keyPath: '-F/x' }, { keyPath: 'x/y' }, { keyPath: '/a/../b' }, { keyPath: '~/x' }, { path: '/a b' }]) await assert.rejects(ask(bad), { why: 'bad config' }, JSON.stringify(bad));
});
const rig = () => { const top = mkdtempSync(join(tmpdir(), 'con5-')), dataDir = join(top, 'data'); mkdirSync(dataDir); return { top, c: openConnectors({ dataDir, keyDir: join(top, 'keys'), root: join(top, 'repo'), home: top, log: () => {} }) }; };
test('s3 the row of config.json wins', () => {
  const { c } = rig(), config = { users: [], branches: { enabled: true, repos: [{ name: 'my app', dir: '/first' }] } }; c.add({ kind: 'repo', name: 'my-app', path: '/second' }); c.add({ kind: 'repo', name: 'other', path: '/third' });
  const out = overlay(config, c.list()); assert.deepEqual(out.branches.repos.map((r) => r.dir), ['/first', '/third']); assert.deepEqual(c.view(config).connectors.map((r) => r.fromConfig), [['branches.repos'], []]);
});
test('s4 an unsafe sign-in folder gives nothing', () => {
  const { top, c } = rig(), dir = join(top, 'work'); mkdirSync(dir, { mode: 0o700 }); chmodSync(dir, 0o700); c.add({ kind: 'claude', name: 'main', configDir: '~/work' }); c.add({ kind: 'github', name: 'g', login: 'g', configDir: dir }); c.add({ kind: 'repo', name: 'r', path: '/r', github: 'g/r' });
  const good = overlay({}, c.list()); assert.equal(good.paths.claudeDir, '~/work'); assert.equal(good.branches.repos[0].ghDir, dir);
  for (const mode of [0o770, 0o707]) { chmodSync(dir, mode); const out = overlay({}, c.list()); assert.equal(out.paths, undefined); assert.equal(out.branches.repos[0].ghDir, undefined); assert.deepEqual(c.view({}).connectors.map((r) => r.test?.fix ?? null), ['chmod go-w ~/work', `chmod go-w ${dir}`, null]); }
});
test('s5 branches.enabled false wins over a repo, and the row says so', () => {
  const { c } = rig(); c.add({ kind: 'repo', name: 'my-app', path: '/first' }); c.add({ kind: 'repo', name: 'by-url', url: 'https://github.com/someone/other.git' });
  const of = (config) => c.view(config).connectors.map((r) => [r.fromConfig, r.live]);
  assert.deepEqual(of({ branches: { enabled: false } }), [[['branches.enabled'], false], [[], true]]); assert.deepEqual(of({ branches: { enabled: true } }), [[[], true], [[], true]]); assert.deepEqual(of({}), [[[], true], [[], true]]);
  // 2027-01-01 (T-0425): with the modules it is the state of the repos module that counts, not the word of the file
  const now = (config, reposOn) => c.view(config, { reposOn }).connectors.map((r) => [r.fromConfig, r.live]); assert.deepEqual(now({ branches: { enabled: false } }, true), [[[], true], [[], true]]); assert.deepEqual(now({ branches: { enabled: true } }, false), [[['branches.enabled'], false], [[], true]]);
});
test('s6 a repo asks for a start only when the config names folders, and only while the folders differ', () => {
  const { top, c } = rig(), says = (config) => c.view(config).restart; const a = c.add({ kind: 'repo', name: 'my-app', path: '~/my-app' });
  assert.equal(says({}), false); assert.equal(says({ repos: null }), false); assert.equal(says({ repos: ['/other'] }), true); assert.equal(says({ repos: [`${top}/my-app/`] }), false, 'that folder is in the list already, in other words');
  c.change(a.id, { kind: 'repo', name: 'my-app', path: '~/my-app', dev: 'dev' }); assert.equal(says({ repos: ['/other'] }), true); c.remove(a.id); assert.equal(says({ repos: ['/other'] }), false, 'all is as at the start');
});
