// MOD-T81 [sev:high] Dev Desk T-0425: docs disconnected = the off answers of today.
// Owner words: our own desk must answer the same before and after.
// s1 on, off, on again, each against a desk made without docs. s2 the team names stay until a restart, and the row says so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDeskServer } from '../src/server.mjs';
import { setTeamNames, whoOf } from '../src/flow-chain.mjs';
import { openStore } from '../src/store.mjs';
import { fakeCtx, openModules } from './mod-kit.mjs';

const load = async () => (await import('../src/modules/docs/index.mjs')).default;
const CONFIG = { users: ['owner1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {} };
const ASKS = ['/api/docs', '/api/docs/map', '/api/docs/file?id=f_0123456789ab', '/api/docs/flows', '/api/docs/graphs', '/api/docs/graph?id=x', '/api/docs/names'];
function made() {
  const base = fakeCtx(), root = join(base.home, 'atlas'); mkdirSync(root, { recursive: true });
  writeFileSync(join(root, 'ATLAS.md'), '# Marlowe - the manager\n'); writeFileSync(join(root, 'team-dev.md'), '# Dev team: Juno\n');
  return { ...base, config: { ...CONFIG, docs: { enabled: true, homes: [{ id: 'atlas', label: 'Atlas', kind: 'rule', root, include: ['*.md'] }] } } };
}
async function answers(parts) {
  const store = openStore(':memory:', CONFIG), server = createDeskServer(store, parts); await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const out = []; for (const a of ASKS) { const r = await fetch(`http://127.0.0.1:${server.address().port}${a}`, { headers: { 'x-desk-user': 'owner1' } }); out.push([a, r.status, await r.json()]); }
  server.closeAllConnections(); await new Promise((r) => server.close(r)); store.close(); return out;
}

test('MOD-T81 s1 off answers as a desk with no docs', async (t) => {
  t.after(() => setTeamNames(null));
  const mods = openModules({ defs: [await load()], base: made() }), none = await answers({}); await mods.startAll();
  assert.deepEqual(none[0], ['/api/docs', 200, { on: false }]); for (const r of none.slice(1, 6)) assert.deepEqual([r[1], r[2].error], [404, 'docs_off'], r[0]);
  const on = await answers(mods.parts()); assert.equal(on[0][2].on, true); assert.equal(on[1][1], 200);
  await mods.disconnect('docs'); assert.deepEqual(await answers(mods.parts()), none);
  for (const a of ASKS) assert.equal(mods.gate('GET', a.split('?')[0]), null, 'the gate lets the null path of today answer');
  await mods.connect('docs'); assert.equal((await answers(mods.parts()))[0][2].on, true); await mods.stopAll();
});

test('MOD-T81 s2 the team names of the docs, and the note about them', async (t) => {
  t.after(() => setTeamNames(null)); const name = () => whoOf({ letter: 'D', n: 2, ticket: 'T-0404' }, { description: 'build T-0404: x' }).name;
  setTeamNames(null); assert.equal(name(), 'D2 Dev agent');
  const mods = openModules({ defs: [await load()], base: made() }); await mods.startAll();
  assert.equal(name(), 'Juno D2 Dev'); assert.match(mods.list()[0].status.note, /team names stay until the desk restarts/);
  await mods.disconnect('docs'); assert.equal(name(), 'Juno D2 Dev', 'as the note says'); await mods.stopAll();
});
