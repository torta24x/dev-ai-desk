// FLW-T49 [sev:high] Dev Desk T-0122 W1: GET /api/system, the three page assets, and models on /api/chainflow.
// Owner words (2026-12-13): "It need to also carry ... the system information like queue server, htop information every 30 seconds, Mac htop information every 30 seconds."
// FLW-T49 a  /api/system: this machine first, inbox machines by name, stale, noSystem, bad names skipped, no duplicate of itself, top cut, home folded.
// FLW-T49 b  people: unknown user 403; no system object gives off; public listener needs a session.
// FLW-T49 c  assets /system.js /system.css /tabs.js (red until W1 and W2 are both in).
// FLW-T49 d  /api/chainflow carries models.medium and models.advanced.
// FLW-T49 e  start() sets no timer and takes no sample; stop() is safe (T-0158 re-pin).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';
import { listAgents } from '../src/collector.mjs';
import { openChainFlow } from '../src/chain-flow.mjs';
import { openSystem } from '../src/system-api.mjs';

const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const NOW = 1_800_000_000_000;
const top = (n) => Array.from({ length: n }, (_, i) => ({ pid: i + 1, cpu: 50 - i, mem: 1, cmd: i === 0 ? '/home/someone/bin/tool --token=abc123secretvalue' : `proc${i}` }));
const SAMPLE = { at: NOW, cpu: 12.3, cores: 8, mem: { used: 8e9, total: 16e9 }, load: [1.1, 2.2, 3.3], top: top(30) };
const macBody = (withSystem = true) => ({ machine: 'mac', at: NOW, agents: [], ...(withSystem ? { system: { cpu: 5, cores: 4, mem: { used: 1e9, total: 8e9 }, load: [0.5, 0.6, 0.7], top: top(30) } } : {}) });
const aged = (file, ageS) => { const t = new Date(NOW - ageS * 1000); utimesSync(file, t, t); };
async function listen(t, server) {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}
function rig() {
  const inbox = mkdtempSync(join(tmpdir(), 'sys-api-'));
  const system = openSystem({ config: { system: { staleMs: 90000, topN: 10, name: 'qs1' } }, inboxDir: inbox, sampler: { sample: async () => SAMPLE }, now: () => NOW });
  return { inbox, system };
}
async function desk(t, serverOpts = {}) {
  const base = await listen(t, createDeskServer(openStore(':memory:', CONFIG), serverOpts));
  const call = async (path, user = 'owner') => { const res = await fetch(base + path, { headers: { 'x-desk-user': user } }); const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* not json */ } return { status: res.status, json, text, headers: res.headers }; };
  return { base, call };
}

test('FLW-T49 a /api/system: before the first sample this machine is noSystem; after it, this machine first then inbox machines by name', async (t) => {
  const r = rig();
  const d = await desk(t, { system: r.system });
  // Δ 2026-12-21 (T-0158, owner 12-21 "dev desk upgrade for mac , qserver status like htop , btop , pending" / "refresh rate should be 10s only when someone is watching the page also disaply current accpunt usage (claude)and details what has consume max token ,every 10s"):
  // GET /api/system is a viewer call and samples first, so "before" is read through ?peek=1; the bare row gains state and local (plan 7.2).
  const before = (await d.call('/api/system?peek=1')).json;
  assert.deepEqual(before.machines[0], { name: 'qs1', at: null, stale: true, noSystem: true, state: 'noSystem', local: true });
  await r.system.sample();
  writeFileSync(join(r.inbox, 'mac.json'), JSON.stringify(macBody())); aged(join(r.inbox, 'mac.json'), 10);
  writeFileSync(join(r.inbox, 'bare.json'), JSON.stringify(macBody(false))); aged(join(r.inbox, 'bare.json'), 10);
  const res = await d.call('/api/system');
  assert.equal(res.status, 200);
  assert.equal(res.json.refreshMs, 30000);
  assert.deepEqual(res.json.machines.map((m) => m.name), ['qs1', 'bare', 'mac']);
  const [qs, bare, mac] = res.json.machines;
  assert.deepEqual([qs.at, qs.stale, qs.cpu, qs.cores], [NOW, false, 12.3, 8]);
  assert.deepEqual(qs.mem, { used: 8e9, total: 16e9 }); assert.deepEqual(qs.load, [1.1, 2.2, 3.3]);
  assert.ok(qs.top.length <= 10, 'local top cut to topN');
  assert.deepEqual(Object.keys(qs.top[0]).sort(), ['cmd', 'cpu', 'mem', 'pid']);
  assert.equal(bare.noSystem, true); assert.equal(bare.stale, false);
  assert.equal(mac.stale, false); assert.equal(mac.top.length, 10, 'inbox top of 30 cut to 10');
  assert.ok(Math.abs(mac.at - (NOW - 10000)) < 2000, 'at is the file mtime');
  assert.equal(mac.top[0].cmd, 'tool');
  assert.doesNotMatch(JSON.stringify(res.json), /--token|abc123secretvalue|\/home|someone/);
});

test('FLW-T49 a /api/system: an inbox file older than staleMs is stale; Bad Name.json and a file named like this machine are not listed', async (t) => {
  const r = rig();
  const d = await desk(t, { system: r.system });
  await r.system.sample();
  writeFileSync(join(r.inbox, 'mac.json'), JSON.stringify(macBody())); aged(join(r.inbox, 'mac.json'), 200);
  writeFileSync(join(r.inbox, 'Bad Name.json'), JSON.stringify(macBody()));
  writeFileSync(join(r.inbox, 'qs1.json'), JSON.stringify(macBody()));
  writeFileSync(join(r.inbox, 'broken.json'), '{not json');
  const names = (await d.call('/api/system')).json.machines;
  assert.deepEqual(names.map((m) => m.name), ['qs1', 'mac']);
  assert.equal(names[1].stale, true);
});

test('FLW-T49 b people: an unknown user is 403; a server built without system says off; the public listener needs a session', async (t) => {
  const r = rig();
  const d = await desk(t, { system: r.system });
  assert.equal((await d.call('/api/system', 'stranger')).status, 403);
  const off = await desk(t);
  assert.deepEqual((await off.call('/api/system')).json, { off: true, machines: [] });

  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'desk-pass-')), 'passcodes.json'));
  passcodes.set('owner', 'correct horse battery');
  const base = await listen(t, createDeskServer(openStore(':memory:', CONFIG), { publicMode: true, passcodes, system: r.system }));
  assert.equal((await fetch(base + '/api/system', { redirect: 'manual' })).status, 401);
  assert.equal((await fetch(base + '/api/system', { redirect: 'manual', headers: { 'x-desk-user': 'owner' } })).status, 401);
  const login = await fetch(base + '/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: 'owner', passcode: 'correct horse battery' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(base + '/api/system', { headers: { cookie } })).status, 200);
});

test('FLW-T49 c assets: /system.js /system.css /tabs.js are served with the right type (red until W1 and W2 are both in)', async (t) => {
  const d = await desk(t);
  for (const [path, type] of [['/system.js', 'text/javascript'], ['/system.css', 'text/css'], ['/tabs.js', 'text/javascript']]) {
    const res = await d.call(path);
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get('content-type'), new RegExp('^' + type.replace('/', '\\/')), path);
  }
});

test('FLW-T49 d /api/chainflow carries models.medium and models.advanced next to what it had', async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'sys-flw-')); const inbox = join(tmp, 'inbox'); mkdirSync(inbox);
  const file = join(tmp, 'chain-flow'); writeFileSync(file, 'medium\n');
  const chainFlow = openChainFlow({ file, logFile: join(tmp, 'log.jsonl'), outboxFile: join(inbox, 'chain-flow'), inboxDir: inbox });
  const db = new DatabaseSync(':memory:'); listAgents(db);
  const d = await desk(t, { flow: { db, config: {}, chainFlow } });
  const res = await d.call('/api/chainflow');
  assert.equal(res.status, 200);
  assert.equal(res.json.flow, 'medium');
  assert.equal(res.json.models.medium.build, 'sonnet');
  assert.equal(res.json.models.advanced.build, 'opus');
  assert.equal(res.json.models.advanced.plan, 'fable');
});

// Δ 2026-12-21 (T-0158, owner 12-21 "dev desk upgrade for mac , qserver status like htop , btop , pending" / "refresh rate should be 10s only when someone is watching the page also disaply current accpunt usage (claude)and details what has consume max token ,every 10s"):
// nothing runs with no viewer, so start() no longer samples or sets a timer; the viewer call samples (SYS-T6 a).
test('FLW-T49 e timers: start() sets no timer and takes no sample; stop() is safe', async () => {
  const set = [], cleared = []; let samples = 0;
  const system = openSystem({ config: { system: { refreshMs: 30000 } }, inboxDir: null, sampler: { sample: async () => { samples += 1; return SAMPLE; } }, now: () => NOW,
    setTimer: (fn, ms) => { set.push([fn, ms]); return { id: 1 }; }, clearTimer: (h) => cleared.push(h) });
  system.start();
  assert.equal(set.length, 0, 'no timer');
  await new Promise((r) => setImmediate(r));
  assert.equal(samples, 0, 'no sample at start');
  assert.doesNotThrow(() => system.stop());
  assert.doesNotThrow(() => system.stop());
});

// FLW-T49 f (rework F6): an unchanged inbox file is parsed once; a changed mtime parses again.
test('FLW-T49 f /api/system parses an inbox file once while its mtime is unchanged', () => {
  const inbox = mkdtempSync(join(tmpdir(), 'sys-cache-'));
  const file = join(inbox, 'mac.json'); writeFileSync(file, JSON.stringify(macBody())); aged(file, 10);
  let reads = 0;
  const system = openSystem({ config: { system: { staleMs: 90000, topN: 10, name: 'qs1' } }, inboxDir: inbox, sampler: { sample: async () => SAMPLE }, now: () => NOW, readFile: (p) => { reads++; return readFileSync(p, 'utf8'); } });
  system.view(); system.view();
  assert.equal(reads, 1, 'second view served from cache');
  aged(file, 5);
  system.view();
  assert.equal(reads, 2, 'new mtime parses again');
  assert.equal(system.view().machines.find((m) => m.name === 'mac').top.length, 10);
});
