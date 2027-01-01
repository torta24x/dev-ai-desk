// MOD-T21 [sev:high] Dev Desk T-0425: another list of projects gives another reader, and only one reader at a time writes branches-state.json.
// Owner words (lead, 1 Jan 2027, verbatim): "every outside link of the desk is a module behind one interface; connect and disconnect on the page"
// s1 reopen() with a project added: the new one shows, the old reader was at rest first and starts nothing any more.
// s2 while the old reader is in a round, reopen() answers soon and the swap waits for the end of that round.
// s4 the last project goes: null, so the page answers as a desk with no Branches (enabled false); one comes: a reader again. The rule of today.
// s3 a disconnect in the middle of a swap: it ends, and no reader opens behind it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openModules, fakeCtx, leftAfter, nothingLeft } from './mod-kit.mjs';
import { alive, gitRepo, pidOf, repoBox, until } from './mod-branches-box.mjs';
const def = (await import('../src/modules/repos/index.mjs')).default;
const now = (m) => m.part('repos').branchesHold.now().branches, names = (v) => v.repos.map((r) => r.name).sort();

test('MOD-T21 s1 a project comes', async (t) => {
  const box = repoBox(t), base = fakeCtx(box.base), m = openModules({ defs: [def], base }); await m.startAll(); t.after(() => m.stopAll());
  const old = now(m); await old.watch(); base.config.branches.repos = [...box.rows, { name: 'beta', dir: gitRepo(box.top, 'beta', ['feature/two']), dev: 'dev' }];
  assert.equal(await m.part('repos').reopen(), true); assert.notEqual(now(m), old); assert.deepEqual(names(await now(m).watch()), ['alpha', 'beta']);
  await now(m).idle(); const state = readFileSync(join(box.base.dataDir, 'branches-state.json'), 'utf8'), calls = old.calls(); assert.match(state, /beta/);
  await assert.rejects(async () => old.hub().run('git', ['--version']), { why: 'stopped' }, 'the old reader is shut, not only at rest');
  old.look(); await old.watch(); await old.idle(); assert.equal(old.calls(), calls); assert.equal(readFileSync(join(box.base.dataDir, 'branches-state.json'), 'utf8'), state);
});
test('MOD-T21 s2 the old round ends first', async (t) => {
  const box = repoBox(t, { gh: 'hang' }), m = openModules({ defs: [def], base: fakeCtx(box.base) }); await m.startAll(); t.after(() => m.stopAll());
  const old = now(m); old.look(); await until(() => existsSync(join(box.top, 'gh.pid'))); const pid = pidOf(box);
  assert.equal(await m.part('repos').reopen(), false, 'it goes on behind the answer'); assert.equal(now(m), old); assert.ok(alive(pid), 'a reopen does not cut a round'); assert.equal(old.view().reading, true);
  writeFileSync(box.base.config.branches.gh, '#!/bin/sh\nexit 1\n', { mode: 0o755 }); process.kill(pid, 'SIGKILL'); // the call ends, and the rest of the round
  await until(() => now(m) !== old); assert.equal(old.view().reading, false);
});
test('MOD-T21 s3 a disconnect in the middle', async (t) => {
  const box = repoBox(t, { gh: 'hang' });
  const left = await leftAfter(async () => {
    const m = openModules({ defs: [def], base: fakeCtx(box.base) }); await m.startAll(); now(m).look(); await until(() => existsSync(join(box.top, 'gh.pid'))); const pid = pidOf(box), part = m.part('repos');
    const going = part.reopen(); await m.disconnect('repos'); assert.equal(m.state('repos'), 'off', m.list()[0].reason); await going; await until(() => !alive(pid));
    rmSync(join(box.top, 'gh.pid'), { force: true }); const last = part.branchesHold.now().branches; last.look(); await last.watch(); await part.reopen(); assert.equal(part.branchesHold.now().branches, last, 'a part that somebody kept opens no reader'); assert.equal(existsSync(join(box.top, 'gh.pid')), false);
  });
  assert.equal(nothingLeft(left), null);
});
test('MOD-T21 s4 no project left', async (t) => {
  const box = repoBox(t), base = fakeCtx(box.base), m = openModules({ defs: [def], base, want: { repos: true } }); await m.startAll(); t.after(() => m.stopAll()); assert.ok(now(m));
  const rows = base.config.branches; delete base.config.branches; await m.part('repos').reopen(); assert.equal(now(m), null); assert.match(m.list()[0].status.note, /no project yet/);
  base.config.branches = { ...rows, enabled: false }; await m.part('repos').reopen(); assert.ok(now(m), 'connected on the page: a false of the file does not hide the projects'); base.config.branches = { enabled: true, repos: [] }; assert.ok(now(m), 'on in the file with an empty list: as today');
});
