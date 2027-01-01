// MOD-T54 [sev:high] Dev Desk T-0425: Claude off while handover is on: refused with the name; with the tick both go off; on again in order.
// Owner words (2026-12-24, verbatim): "starting everything back with a proper prompt and information"
// s1 refused, nothing changed · s2 with the tick both are off, handover first · s3 on again: handover alone is refused, Claude first, then handover
import { test } from 'node:test';
import assert from 'node:assert/strict';
import claude from '../src/modules/claude/index.mjs';
import handover from '../src/modules/handover/index.mjs';
import { openModules } from './mod-kit.mjs';
import { cliBox } from './hnd-engine-box.mjs';
import { sessions, system, world } from './fixtures/mod-claude-box.mjs';

test('MOD-T54 s1 to s3', async (t) => {
  const b = cliBox(t), was = { ...process.env }; Object.assign(process.env, b.env); t.after(() => { for (const k of Object.keys(b.env)) if (was[k] === undefined) delete process.env[k]; else process.env[k] = was[k]; });
  const base = world({ config: { loginCommand: ['true'], handover: { enabled: true } } }); const m = openModules({ defs: [handover, claude, sessions({}), system({})], base }); await m.startAll(); t.after(() => m.stopAll());
  const both = () => [m.state('claude'), m.state('handover')]; assert.deepEqual(both(), ['on', 'on'], JSON.stringify(m.list().map((x) => x.reason)));
  assert.deepEqual(await m.disconnect('claude'), { ok: false, code: 'needed_by', neededBy: ['handover'] }); assert.deepEqual(both(), ['on', 'on']); assert.ok(m.part('claude').accounts.list().length);
  assert.deepEqual((await m.disconnect('claude', { withDependents: true })).stopped, ['handover', 'claude']); assert.deepEqual(both(), ['off', 'off']); assert.equal(m.parts().handover, null); assert.equal(m.parts().accounts, null);
  assert.deepEqual((await m.connect('handover')).needs, ['claude']); assert.equal((await m.connect('claude')).ok, true); assert.equal((await m.connect('handover')).ok, true); assert.deepEqual(both(), ['on', 'on']);
  await m.disconnect('handover'); assert.deepEqual(both(), ['on', 'off'], 'handover alone leaves Claude on');
});
