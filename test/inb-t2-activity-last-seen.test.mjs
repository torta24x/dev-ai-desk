// INB-T2 [sev:major] T-0143: Activity shows each reporting machine as a chip, with "last seen" when its file is stale.
// Owner 12-19: "missing tally dahshbaord agents running on ag server , no need to ahev acess but still the data need to be visbale her".
// Seams: collector.inboxMachines(inboxDir, now), GET /api/flow (flowRoute) machines block, public/flow.js machineChips().
// §1 inboxMachines lists each machine file with when it last arrived; stale after 3 min; skips batches, qserver, bad names
// §2 GET /api/flow carries the machines block from the inbox folder
// §3 a machine chip shows even with no agents; its label adds "last seen <ago>" only when stale
// §4 the Activity card hands the machines block to the chips
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PINNED_SITE } from './fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { mkdtempSync, writeFileSync, utimesSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inboxMachines } from '../src/collector.mjs';
import { flowRoute } from '../src/flowapi.mjs';
import * as F from '../public/flow.js';
globalThis.DeskSite = PINNED_SITE; // as index.html does with the board answer of our desk

const NOW = Date.parse('2026-12-19T10:00:00Z');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
function inbox() {
  const dir = mkdtempSync(join(tmpdir(), 'inb-t2-'));
  const put = (name, ageS) => { const p = join(dir, name); writeFileSync(p, '{"agents":[]}'); const t = new Date(NOW - ageS * 1000); utimesSync(p, t, t); };
  put('mac.json', 30); put('ag-server.json', 240); put('mac.bf-1-1.json', 10); put('qserver.json', 5); put('Bad Name.json', 5);
  writeFileSync(join(dir, 'chain-flow'), 'medium\n'); writeFileSync(join(dir, 'ag-server.json.part-abc'), '{}');
  return dir;
}

test('INB-T2 §1 inboxMachines: one row per machine file, stale after 3 min', () => {
  assert.deepEqual(inboxMachines(inbox(), NOW, { here: ['local', 'qserver'] }), [
    { name: 'ag-server', seenAt: NOW - 240_000, stale: true },
    { name: 'mac', seenAt: NOW - 30_000, stale: false },
  ]);
  assert.deepEqual(inboxMachines(join(tmpdir(), 'no-such-inbox-t2'), NOW), []);
});

test('INB-T2 §2 GET /api/flow carries the machines block', () => {
  const body = flowRoute({ db: null, config: { flow: { oldNames: { local: 'qserver' } } }, inboxDir: inbox(), now: () => NOW }, '/api/flow', new URLSearchParams());
  assert.deepEqual(body.machines.map((m) => [m.name, m.stale]), [['ag-server', true], ['mac', false]]);
  assert.deepEqual(flowRoute({ db: null, config: {}, now: () => NOW }, '/api/flow', new URLSearchParams()).machines, []);
});

test('INB-T2 §3 a machine chip shows with no agents; "last seen" only when stale', () => {
  const agents = [{ machine: null }, { machine: 'mac' }];
  const machines = [{ name: 'ag-server', seenAt: NOW - 240_000, stale: true }, { name: 'mac', seenAt: NOW - 30_000, stale: false }];
  assert.deepEqual(F.machineChips(agents, machines, NOW).map((c) => [c.value, c.label, c.count]), [
    [null, 'All', 2], ['qserver', 'QServer', 1], ['mac', 'Mac', 1], ['ag-server', 'Ag-server, last seen 4 min ago', 0]]);
  const fresh = [{ name: 'ag-server', seenAt: NOW - 20_000, stale: false }];
  assert.equal(F.machineChips([{ machine: 'ag-server' }], fresh, NOW).at(-1).label, 'Ag-server');
  assert.deepEqual(F.machineChips(agents).map((c) => c.label), ['All', 'QServer', 'Mac']); // no machines block: as before
});

test('INB-T2 §4 the Activity card hands the machines block to the chips', () => {
  const src = readFileSync(join(ROOT, 'public', 'activity.js'), 'utf8');
  assert.match(src, /F\.machineChips\(S\.agents, S\.flow\?\.machines\)/);
  assert.match(src, /F\.machineChips\(pool, S\.flow\?\.machines\)/);
});
