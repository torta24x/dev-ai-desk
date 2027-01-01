// MOD-T24 [sev:high] Dev Desk T-0425: Branches off and on again gives the same rows, and off answers as a desk without Branches does today.
// Owner words (lead, 1 Jan 2027, verbatim): "Our own desk must answer the same before and after."
// s1 the answer of GET /api/branches through the module = the one of a reader that src/branches.mjs opens by itself. s2 off: { enabled: false, repos: [] }. s3 on again: the same rows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { branchesRoute } from '../src/branches-api.mjs';
import { openBranches } from '../src/branches.mjs';
import { openModules, fakeCtx } from './mod-kit.mjs';
import { repoBox } from './mod-branches-box.mjs';
const def = (await import('../src/modules/repos/index.mjs')).default;
const ask = async (branches) => (await branchesRoute({ method: 'GET', path: '/api/branches', query: new URLSearchParams(), branches, isOwner: true })).body;
// What moves by the clock alone is left out: the time of the answer and of each read.
const still = (v) => JSON.parse(JSON.stringify(v, (k, x) => (['now', 'at', 'fetchedAt'].includes(k) && (typeof x === 'number' || x === null) ? 0 : x)));

test('MOD-T24 off and on', async (t) => {
  const box = repoBox(t, { repos: { alpha: ['feature/one', 'feature/two'], beta: ['fix/three'] } }), other = join(box.top, 'other'); mkdirSync(other);
  const plain = openBranches({ ...box.base, dataDir: other, tickets: () => [] }), today = still(await ask(plain)); assert.equal(today.repos.length, 2); assert.ok(today.repos.every((r) => r.read.git.ok));
  assert.ok(today.repos.flatMap((r) => r.rows).some((r) => r.branch === 'fix/three'));
  const m = openModules({ defs: [def], base: fakeCtx(box.base) }); t.after(() => m.stopAll()); await m.startAll(); const now = () => m.parts().branchesHold?.now().branches ?? null;
  assert.deepEqual(still(await ask(now())), today, 's1');
  await m.disconnect('repos'); assert.deepEqual(await ask(now()), { enabled: false, repos: [] }, 's2'); assert.equal(m.gate('GET', '/api/branches'), null, 'the null path of today answers');
  await m.connect('repos'); assert.deepEqual(still(await ask(now())), today, 's3');
});
