// MOD-T82 [sev:high] Dev Desk T-0425: the reports as a module; off leaves the files of the runner byte for byte.
// Owner words (reports): "it should not end until being explicitly asked for".
// s1 the def. s2 legacy: on as today, whatever the config says. s3 test() good and bad. s4 life, nothing left. s5 the part.
// s6 connect and disconnect write nothing in the folder, and the row says that the runner goes on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PARTS, claimOf, defineModule } from '../src/modules/contract.mjs';
import { fakeCtx, leftAfter, nothingLeft, openModules } from './mod-kit.mjs';

const load = async () => (await import('../src/modules/reports/index.mjs')).default;
function desk(text = '{ "reports": [ { "id": "daily", "name": "Daily" } ] }\n') { const base = fakeCtx(); mkdirSync(base.inboxDir, { recursive: true }); if (text !== null) writeFileSync(join(base.inboxDir, 'reports.json'), text); return base; }
const all = (dir) => readdirSync(dir).sort().map((f) => [f, readFileSync(join(dir, f), 'utf8'), statSync(join(dir, f)).mtimeMs]);

test('MOD-T82 s1 defineModule takes the def', async () => {
  const d = defineModule(await load()); assert.equal(d.kind, 'reports'); assert.deepEqual(d.tabs.map((t) => t.id), ['repTab']); assert.deepEqual([d.jobs.length, d.data.length], [0, 0]);
  assert.deepEqual(claimOf([d], 'GET', '/api/reports'), { kind: 'reports', off: null }); assert.deepEqual(claimOf([d], 'POST', '/api/reports/switch'), { kind: 'reports', off: null });
});
test('MOD-T82 s2 on for each old config, off on a new desk', async () => {
  const d = await load(); for (const c of [{}, { flow: {} }, { flow: { inboxDir: '/made/up' } }]) assert.equal(d.legacy(c, {}).on, true);
  const mods = openModules({ defs: [d], base: desk(), fresh: true }); await mods.startAll(); assert.equal(mods.state('reports'), 'off');
});
test('MOD-T82 s3 the test', async () => {
  const d = await load(); assert.deepEqual(await d.test({}, desk()), { ok: true });
  for (const text of [null, '{ broken', '[]', '{}']) { const r = await d.test({}, desk(text)); assert.equal(r.ok, false, String(text)); assert.ok(r.why && r.fix); assert.ok(!r.why.includes('/')); }
});
test('MOD-T82 s4 start, stop, start again leaves nothing', async () => {
  const d = await load(), left = await leftAfter(async () => { const mods = openModules({ defs: [d], base: desk() }); await mods.startAll(); await mods.disconnect('reports'); await mods.connect('reports'); assert.equal(mods.state('reports'), 'on'); await mods.stopAll(); });
  assert.equal(nothingLeft(left), null);
});
test('MOD-T82 s5 the part is the file, also while it is not there yet', async () => {
  for (const base of [desk(), desk(null)]) { const mods = openModules({ defs: [await load()], base }); await mods.startAll(); assert.deepEqual(Object.keys(mods.part('reports')), PARTS.reports); assert.equal(mods.parts().reportsFile, join(base.inboxDir, 'reports.json')); await mods.stopAll(); }
});
test('MOD-T82 s6 off and on write nothing; the runner goes on', async () => {
  const base = desk(); writeFileSync(join(base.inboxDir, 'reports-switch.json'), '{"daily":{"paused":true}}'); writeFileSync(join(base.inboxDir, 'reports-runs.json'), '{}'); const was = all(base.inboxDir);
  const mods = openModules({ defs: [await load()], base }); await mods.startAll(); assert.match(mods.list()[0].status.note, /runner is a process of its own/);
  await mods.disconnect('reports'); assert.equal(mods.parts().reportsFile, null); assert.deepEqual(all(base.inboxDir), was); await mods.connect('reports'); await mods.stopAll(); assert.deepEqual(all(base.inboxDir), was);
});
