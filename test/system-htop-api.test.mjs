// SYS-T2 [sev:high] Dev Desk T-0134 W1: GET /api/system carries the htop-style fields, bounded, and config.system.procN.
// Owner words (2026-12-14): "We needed to have a dedicated page for monitoring htop from Mac and on Q server onto this as a dedicated button. Taking inspiration from AC ERP design aspect, that is still missing."
// SYS-T2 a  the answer carries now and procN; local and inbox machines carry perCore, swap, uptime, tasks, procs.
// SYS-T2 b  bounds over the wire: 80 procs cut to 50, 2000 cores dropped, no secret or home path leaks.
// SYS-T2 c  config.system.procN through view(): 5 stays, 99 and 0 and "x" give 25.
// SYS-T2 d  an old inbox payload answers a machine with only the old keys; refreshMs still 30000 without config.
// SYS-T2 e  config.example.json system block (T-0158 re-pin, plan 7.6: refreshMs 10000, procN 15, staleMs still 90000); code default stays 30000.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openSystem } from '../src/system-api.mjs';

const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const NOW = 1_800_000_000_000;
const row = (i, o = {}) => ({ pid: i + 1, user: 'tester', state: 'S', cpu: 50 - (i % 50), mem: 1.5, rss: 4096 * (i + 1), time: 60 + i, cmd: i === 0 ? '/home/someone/bin/tool --token=abc123secretvalue' : `proc${i}`, ...o });
const top = (n) => Array.from({ length: n }, (_, i) => ({ pid: i + 1, cpu: 50 - i, mem: 1, cmd: `proc${i}` }));
const NEW = (nProcs = 3, nCores = 2) => ({ perCore: Array.from({ length: nCores }, (_, i) => (i * 10) % 100), swap: { used: 100, total: 400 }, uptime: 93784, tasks: 612, procs: Array.from({ length: nProcs }, (_, i) => row(i)) });
const SAMPLE = { at: NOW, cpu: 12.3, cores: 2, mem: { used: 8e9, total: 16e9 }, load: [1.1, 2.2, 3.3], top: top(30), ...NEW() };
const aged = (file, ageS) => { const t = new Date(NOW - ageS * 1000); utimesSync(file, t, t); };
const mac = (system) => JSON.stringify({ machine: 'mac', at: NOW, agents: [], system });
async function desk(t, system) {
  const server = createDeskServer(openStore(':memory:', CONFIG), { system });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  return { get: async () => (await fetch(base + '/api/system', { headers: { 'x-desk-user': 'owner' } })).json() };
}
function rig(cfg = { staleMs: 90000, topN: 10, name: 'qs1' }, sample = SAMPLE) {
  const inbox = mkdtempSync(join(tmpdir(), 'sys-htop-api-'));
  return { inbox, system: openSystem({ config: { system: cfg }, inboxDir: inbox, sampler: { sample: async () => sample }, now: () => NOW }) };
}
const put = (r, system, age = 10) => { const f = join(r.inbox, 'mac.json'); writeFileSync(f, mac(system)); aged(f, age); };

test('SYS-T2 a /api/system carries now and procN; local and inbox machines carry the new fields', async (t) => {
  const r = rig(); const d = await desk(t, r.system);
  await r.system.sample();
  put(r, { cpu: 5, cores: 2, mem: { used: 1e9, total: 8e9 }, load: [0.5, 0.6, 0.7], top: top(5), ...NEW(4, 3) });
  const res = await d.get();
  assert.equal(res.now, NOW);
  assert.equal(res.procN, 25);
  const [qs, m] = res.machines;
  assert.equal(qs.name, 'qs1'); assert.equal(m.name, 'mac');
  assert.deepEqual(qs.perCore, [0, 10]);
  assert.deepEqual(qs.swap, { used: 100, total: 400 });
  assert.equal(qs.uptime, 93784); assert.equal(qs.tasks, 612);
  assert.equal(qs.procs.length, 3);
  assert.deepEqual(qs.procs[1], { pid: 2, user: 'tester', state: 'S', cpu: 49, mem: 1.5, rss: 8192, time: 61, cmd: 'proc1' });
  assert.deepEqual(m.perCore, [0, 10, 20]);
  assert.equal(m.procs.length, 4);
  assert.equal(m.tasks, 612);
});

test('SYS-T2 b bounds over the wire: an inbox file with 80 procs and 2000 cores answers 50 procs and no perCore; nothing secret leaks', async (t) => {
  const r = rig(); const d = await desk(t, r.system);
  await r.system.sample();
  put(r, { cpu: 5, cores: 2, mem: { used: 1e9, total: 8e9 }, load: [0.5, 0.6, 0.7], top: top(5), ...NEW(80, 2000) });
  const res = await d.get();
  const m = res.machines.find((x) => x.name === 'mac');
  assert.equal(m.procs.length, 50);
  assert.equal('perCore' in m, false);
  assert.doesNotMatch(JSON.stringify(res), /--token|abc123secretvalue|\/home|\/Users|someone/);
});

test('SYS-T2 c config.system.procN: 5 gives 5; 99, 0 and "x" give 25; unset gives 25', () => {
  const procN = (v) => rig({ procN: v, name: 'qs1' }).system.view().procN;
  assert.equal(procN(5), 5);
  assert.equal(procN(25), 25);
  assert.equal(procN(99), 25);
  assert.equal(procN(0), 25);
  assert.equal(procN('x'), 25);
  assert.equal(procN(undefined), 25);
  assert.equal(procN(7.9), 7);
});

test('SYS-T2 c view() carries now = the injected clock', () => {
  assert.equal(rig().system.view().now, NOW);
});

test('SYS-T2 d (guard) an old inbox payload answers a machine with only the old keys; refreshMs without config is 30000', async () => {
  const r = rig(); await r.system.sample();
  put(r, { cpu: 5, cores: 2, mem: { used: 1e9, total: 8e9 }, load: [0.5, 0.6, 0.7], top: top(5) });
  const v = r.system.view();
  // Δ 2026-12-21 (T-0158, owner 12-21 "dev desk upgrade for mac , qserver status like htop , btop , pending" / "refresh rate should be 10s only when someone is watching the page also disaply current accpunt usage (claude)and details what has consume max token ,every 10s"):
  // every row now also carries ceiling, local, seenAt and state (plan 7.2); the old keys stay.
  assert.deepEqual(Object.keys(v.machines.find((x) => x.name === 'mac')).sort(), ['at', 'ceiling', 'cores', 'cpu', 'load', 'local', 'mem', 'name', 'seenAt', 'stale', 'state', 'top']);
  assert.equal(v.refreshMs, 30000);
  assert.equal(openSystem({ config: {} }).view().refreshMs, 30000);
});

// Δ 2026-12-21 (T-0158, owner 12-21 "dev desk upgrade for mac , qserver status like htop , btop , pending" / "refresh rate should be 10s only when someone is watching the page also disaply current accpunt usage (claude)and details what has consume max token ,every 10s"):
// the example block becomes plan 7.6 (10 s refresh, Machines tab keys, Claude usage keys); staleMs stays 90000.
test('SYS-T2 e config.example.json system block is plan 7.6 (staleMs still 90000); the code default stays 30000', () => {
  const cfg = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'config.example.json'), 'utf8'));
  // Δ 2026-12-21 (T-0171, owner: "check and send at lower frequency lets say 1 min with manual refresh option on dev desk"): re-pin,
  // sysStaleMs 30000 -> 150000 (a 60 s Mac push must stay live) and new refreshWaitMs 45000; refreshMs 10000 kept (A1).
  // T-0425 (plan 4b, config.example.json): machines left the example; absent = every machine that reports, as in the code.
  assert.deepEqual(cfg.system, { refreshMs: 10000, topN: 10, procN: 15, staleMs: 90000, sysStaleMs: 150000, refreshWaitMs: 45000, name: null, loadLimit: 18,
    claudeUsage: false, usageMs: 60000, usageLimitPct: 91, usageUrl: 'https://' + 'api.anthropic' + '.com/api/oauth/usage', relayMeterFile: null });
  assert.equal(openSystem({ config: {} }).view().refreshMs, 30000);
});
