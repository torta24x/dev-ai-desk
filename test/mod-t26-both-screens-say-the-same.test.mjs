// MOD-T26 [sev:high] Dev Desk T-0425: a real desk whose config.json keeps Branches off: Connect on the page wins, and Modules and Connectors say the same.
// Owner words (2027-01-01, verbatim): "connect and disconnect on the page".
// s1 off by the file: both screens say off and where to press; after Connect both say on, and the branches answer; the file is not changed
// s2 the last Repo connector goes: Branches answers enabled false, as the desk of today; a new one shows without a start; Disconnect: both say off again
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PASS, startConnectorDesk } from './fixtures/connectors-desk.mjs';
import { row } from './fixtures/modules-desk.mjs';

test('MOD-T26 s1 s2 both screens, one truth', { timeout: 180000 }, async (t) => {
  const d = await startConnectorDesk({ withPublic: false, config: { branches: { enabled: false } } }); t.after(() => d.stop()); const file = readFileSync(d.configFile, 'utf8');
  const repo = (name) => { const dir = join(d.home, name); mkdirSync(dir); const git = (...a) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: dir }); git('init', '-q'); git('symbolic-ref', 'HEAD', 'refs/heads/dev'); git('commit', '-q', '--allow-empty', '-m', 'start'); return { kind: 'repo', name, path: dir, dev: 'dev' }; };
  const look = async () => { const m = row((await d.get('/api/modules')).json.modules, 'repos'), c = (await d.list()).json.connectors[0], b = (await d.get('/api/branches')).json; return { state: m.state, reason: m.reason, live: c?.live, said: c?.fromConfig, enabled: b.enabled, repos: (b.repos ?? []).map((r) => r.name) }; };
  const until = async (ok, what) => { for (const end = Date.now() + 30_000; ;) { const v = await look(); if (ok(v)) return v; assert.ok(Date.now() < end, `${what}: ${JSON.stringify(v)}`); await new Promise((r) => setTimeout(r, 50)); } };
  const press = async (verb) => { const r = await d.post(`/api/modules/repos/${verb}`, { passcode: PASS('owner1') }); assert.equal(r.status, 200, r.text); return r.json; };
  const added = (await d.add(repo('first'))).json.connectors[0]; const off = await look(); assert.deepEqual([off.state, off.live, off.said, off.enabled], ['off', false, ['branches.enabled'], false]); assert.match(off.reason, /branches\.enabled false/);
  assert.equal((await press('connect')).state, 'on'); const on = await until((v) => v.repos.includes('first'), 'the first'); assert.deepEqual([on.state, on.reason, on.live, on.said, on.enabled], ['on', null, true, [], true]); assert.equal(readFileSync(d.configFile, 'utf8'), file);
  await d.remove(added.id); const none = await until((v) => v.enabled === false, 'none left'); assert.deepEqual([none.state, none.repos], ['on', []]); await d.add(repo('second')); await until((v) => v.repos.includes('second'), 'the second');
  await press('disconnect'); const end = await look(); assert.deepEqual([end.state, end.live, end.said, end.enabled], ['off', false, ['branches.enabled'], false]);
});
