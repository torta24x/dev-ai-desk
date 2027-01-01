// MOD-T83 [sev:high] Dev Desk T-0425: the switches of the reports work again after disconnect and connect.
// Owner words (reports): "a pause and play button to it, so that if I pause it, it should stop reproducing them".
// s1 pause, disconnect (empty list, 404, nothing written), connect: still paused, and play works.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDeskServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';
import { fakeCtx, openModules } from './mod-kit.mjs';

const CONFIG = { users: ['owner1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {} };
async function ask(parts, method, path, body) {
  const store = openStore(':memory:', CONFIG), server = createDeskServer(store, parts); await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers: { 'x-desk-user': 'owner1', 'content-type': 'application/json' }, body: body && JSON.stringify(body) }), json = await r.json();
  server.closeAllConnections(); await new Promise((ok) => server.close(ok)); store.close(); return [r.status, json];
}

test('MOD-T83 s1 pause holds over a disconnect, play works after', async () => {
  const d = (await import('../src/modules/reports/index.mjs')).default, base = fakeCtx(); mkdirSync(base.inboxDir, { recursive: true });
  writeFileSync(join(base.inboxDir, 'reports.json'), JSON.stringify({ reports: [{ id: 'daily', name: 'Daily', cron: '0 8 * * *' }] }));
  const kept = () => readFileSync(join(base.inboxDir, 'reports-switch.json'), 'utf8'), mods = openModules({ defs: [d], base }); await mods.startAll();
  const press = (action) => ask(mods.parts(), 'POST', '/api/reports/switch', { id: 'daily', action }), paused = async () => (await ask(mods.parts(), 'GET', '/api/reports'))[1].reports[0]?.paused;
  assert.equal((await press('pause'))[0], 200); assert.equal(await paused(), true); const was = kept();
  await mods.disconnect('reports'); assert.deepEqual(await ask(mods.parts(), 'GET', '/api/reports'), [200, { reports: [] }]); assert.equal((await press('play'))[0], 404); assert.equal(kept(), was);
  await mods.connect('reports'); assert.equal(await paused(), true); assert.equal((await press('play'))[0], 200); assert.equal(await paused(), false); await mods.stopAll();
});
