// MOD-T25 [sev:high] Dev Desk T-0425: repos, github and github-sync together, each in its work, leave nothing behind after the stop of all.
// Owner words (lead, 1 Jan 2027, verbatim): "every outside link of the desk is a module behind one interface; connect and disconnect on the page"
// s1 a reader in a round and a board sync in a round: after stopAll no timer, no worker, no gh child, and no call to gh comes later.
// s2 github off and on again starts its user, the board sync, again, and leaves the branches alone.
// The children of execFile are not seen by leftAfter (it stands in for spawn only), so the pid of each gh is looked at here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openModules, fakeCtx, leftAfter, nothingLeft } from './mod-kit.mjs';
import { alive, ghOnPath, pidOf, repoBox, until } from './mod-branches-box.mjs';
const defs = (await Promise.all(['repos', 'github', 'github-sync'].map((k) => import(`../src/modules/${k}/index.mjs`)))).map((m) => m.default);
const SYNC = { enabled: true, mode: 'read', board: 'My board', accounts: [{ login: 'someone' }], repos: [], newAfter: '2026-12-31T00:00:00Z', pollSeconds: 30 };
function desk(t, gh) {
  const real = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, ms === 30_000 ? 20 : ms, ...a); t.after(() => { globalThis.setTimeout = real; }); // the rest of the beat, made short
  const box = repoBox(t, { gh }); box.base.config.githubSync = SYNC; box.base.store.list = () => []; return box;
}
const on = (m) => m.list().filter((r) => r.state === 'on').map((r) => r.kind).sort();

test('MOD-T25 s1 all three in their work', async (t) => {
  const hub = ghOnPath(t), box = desk(t, 'hang'); hub.hang(); let pids;
  const left = await leftAfter(async () => {
    const m = openModules({ defs, base: fakeCtx(box.base) }); await m.startAll(); assert.deepEqual(on(m), ['github', 'github-sync', 'repos']);
    m.part('repos').branchesHold.now().branches.look(); await until(() => existsSync(join(box.top, 'gh.pid')) && existsSync(join(hub.top, 'gh.pid'))); pids = [pidOf(box), Number(readFileSync(join(hub.top, 'gh.pid'), 'utf8'))]; assert.ok(pids.every(alive));
    await m.stopAll(); assert.deepEqual(m.list().map((r) => [r.state, r.reason]), [['off', null], ['off', null], ['off', null]]);
  });
  assert.equal(nothingLeft(left), null); await until(() => !pids.some(alive)); const n = hub.calls(); await new Promise((r) => { setTimeout(r, 200); }); assert.equal(hub.calls(), n);
});
test('MOD-T25 s2 github off and on', async (t) => {
  const hub = ghOnPath(t), box = desk(t, 'fail'), m = openModules({ defs, base: fakeCtx(box.base) }); await m.startAll(); t.after(() => m.stopAll());
  const sync = m.part('github-sync').ghSync, reader = m.part('repos').branchesHold.now().branches; await until(() => sync.status().at);
  assert.deepEqual((await m.disconnect('github')).again, ['github-sync']); assert.deepEqual(on(m), ['github-sync', 'repos']); assert.notEqual(m.part('github-sync').ghSync, sync);
  await m.connect('github'); assert.deepEqual(on(m), ['github', 'github-sync', 'repos']); assert.equal(m.part('repos').branchesHold.now().branches, reader); const now = m.part('github-sync').ghSync; await until(() => now.status().at); assert.ok(hub.calls() > 0);
});
