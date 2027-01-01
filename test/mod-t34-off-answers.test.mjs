// MOD-T34 [sev:high] Dev Desk T-0425: CI, deploy line and usage off answer as the desk does today without them.
// Owner 2027-01-01: "Our own desk must answer the same before and after"; a module that is off is today's null path.
// s1 each route passes the gate and gives today's words; s2 a module that failed answers as off; s3 one kind owns each address
import test from 'node:test';
import assert from 'node:assert/strict';
import { claimsOf } from '../src/modules/contract.mjs';
import { openModules } from './mod-kit.mjs';
import { base, desk, withEnv } from './mod-w2-kit.mjs';
import { ciEnabled } from '../src/server.mjs';
import ci from '../src/modules/ci/index.mjs';
import deploy from '../src/modules/deploy/index.mjs';
import usage from '../src/modules/usage/index.mjs';

const DEFS = [ci, deploy, usage];
const OFF = [['GET', '/api/ci/runs', 200, { enabled: false, runs: [] }], ['GET', '/api/ci/runs/x', 404, { error: 'not_found' }], ['GET', '/api/ci/runs/x/log', 404, { error: 'not_found' }], ['GET', '/api/ci/runs/x/log/download', 404, { error: 'not_found' }], ['GET', '/api/ci', 404, { error: 'not_found' }],
  ['GET', '/api/pipeline', 200, { off: true }], ['GET', '/api/usage', 200, { off: true, orgs: [] }], ['POST', '/api/usage/refresh', 200, { off: true, orgs: [] }]];
const clean = (t) => { for (const k of ['DESK_PIPELINE', 'DESK_USAGE_ENV']) withEnv(t, k, undefined); };
async function same(t, b, mods) { const ask = await desk(t, b, mods.parts()); for (const [method, path, status, body] of OFF) { assert.equal(mods.gate(method, path), null, path); assert.deepEqual(await ask(method, path), { status, body }, path); } }

test('MOD-T34 s1 off: every address of the three gives the words of today', async (t) => { clean(t); const b = base(t); assert.equal(ciEnabled(b.config), false); const mods = openModules({ defs: DEFS, base: b }); await mods.startAll(); for (const d of DEFS) assert.equal(mods.state(d.kind), 'off'); await same(t, b, mods); });
test('MOD-T34 s2 failed: the same words', async (t) => { clean(t); const b = base(t); const mods = openModules({ defs: [deploy, usage], base: b, want: { deploy: true, usage: true } }); await mods.startAll(); for (const k of ['deploy', 'usage']) assert.equal(mods.state(k), 'failed'); await same(t, b, mods); });
test('MOD-T34 s3 each address belongs to one kind, and to no other address near it', () => {
  for (const [method, path] of OFF) assert.equal(claimsOf(DEFS, method, path).length, 1, path);
  for (const [method, path] of [['GET', '/api/cities'], ['GET', '/api/pipelines'], ['GET', '/api/usage/refresh'], ['GET', '/api/system/usage']]) assert.deepEqual(claimsOf(DEFS, method, path), [], path);
});
