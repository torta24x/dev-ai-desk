// SYS-T6 [sev:high] Dev Desk T-0158 W2: GET /api/system samples only for a viewer, peek, the watching flag, machine states, pending, loadLimit, the usage route and its security.
// Owner words (2026-12-21): "dev desk upgrade for mac , qserver status like htop , btop , pending"
// Owner words (2026-12-21): "refresh rate should be 10s only when someone is watching the page also disaply current accpunt usage (claude)and details what has consume max token ,every 10s"
// SYS-T6 a  no viewer, no sample: start() then 60 s of fake clock = 0 samples; one viewer call samples once; a second inside refreshMs does not; one sample in flight.
// SYS-T6 b  peek: no sample, no flag, last known state; the bare local row is exactly the six keys; watching true only within 30 s of a viewer call.
// SYS-T6 c  the watching flag <inbox>/watching: touched by a viewer call, at most once per 5 s; no inbox = no touch, no throw.
// SYS-T6 d  the five machine state rules of plan 7.3 with fixed clocks; every row with no numbers carries noSystem true.
// SYS-T6 e  system.machines filter; unset = every inbox machine.
// SYS-T6 f  pending: 2 queued CI runs + 1 open ticket blocked on load; a done ticket and a "payload" blocker do not count.
// SYS-T6 g  loadLimit: system.loadLimit, else ci.loadLimit, else 18; ceiling = loadLimit locally, cores for others.
// SYS-T6 h  config.example.json system block (plan 7.6), one docs/config.md row per key, staleMs still 90000, code defaults kept.
// SYS-T6 i  routes through createDeskServer: public without session 401; POST 404; planted token never in a body or console.error; no email or uuid; off answer; readAccountUsage never throws.
// SYS-T6 j  fix r1 (reviews 12-21): sampledAt and pending stamped at read START (a 300 ms sample still refreshes every 10 s);
//            C1 watch window max(30, ceil(2*refreshMs/1000)+5) s written into <inbox>/watching and used by watching and sysStaleMs;
//            C2 a .json with a system block newer than a left-over .sys wins; C3 a stale .sys account row keeps its numbers, stale true;
//            usageFromConfig: the Claude usage handle only when system.claudeUsage is exactly true; docs/config.md notes C1 and floors.
// SYS-T6 k  rework r1 (final S1): the desk's own row is never offline or stale on a peek of an old cache; it keeps its numbers
//            and its age; an equally old remote (mac) row is still offline.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, statSync, existsSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../src/store.mjs';
import { createDeskServer, usageFromConfig } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';
import { listAgents } from '../src/collector.mjs';
import { openSystem, createPending } from '../src/system-api.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const NOW = 1_800_000_000_000;
const S = 1000;
// Built by concatenation so the OSS scanner sees no secret-shaped literal.
const TOKEN = 'planted' + '-TOKEN-' + 'q7w6e5r4t3y2';
const UUID = '0f1e2d3c' + '-4b5a-6978-8a9b-' + '0c1d2e3f4a5b';
// The real usage address, from parts (C4 refuses any other host); every call goes to an injected fake fetch, never the network.
const USAGE_URL = 'https://' + 'api.anthropic' + '.com/api/oauth/usage';
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const top = (n) => Array.from({ length: n }, (_, i) => ({ pid: i + 1, cpu: 50 - i, mem: 1, cmd: `proc${i}` }));
const SAMPLE = { at: NOW, cpu: 12.3, cores: 8, mem: { used: 8e9, total: 16e9 }, load: [1.1, 2.2, 3.3], top: top(5) };
const sys = (cpu, cores = 4) => ({ cpu, cores, mem: { used: 1e9, total: 8e9 }, load: [0.5, 0.6, 0.7], top: top(3) });
const aged = (file, ageMs, base = NOW) => { const t = new Date(base - ageMs); utimesSync(file, t, t); };
const putJson = (dir, machine, { system = null, ageMs = 10 * S, base = NOW } = {}) => {
  const f = join(dir, `${machine}.json`);
  writeFileSync(f, JSON.stringify({ machine, at: base, agents: [], ...(system ? { system } : {}) })); aged(f, ageMs, base); return f;
};
const putSys = (dir, machine, { system, ageMs = 5 * S, base = NOW, usage = [] } = {}) => {
  const f = join(dir, `${machine}.sys`);
  writeFileSync(f, JSON.stringify({ machine, at: base - ageMs, system, usage })); aged(f, ageMs, base); return f;
};
const tick = () => new Promise((r) => setImmediate(r));

// A clock the test moves, a sampler that counts, and timers that are only recorded.
function rig({ cfg = {}, inbox = mkdtempSync(join(tmpdir(), 'sys-t6-')), noInbox = false, extra = {} } = {}) {
  const clock = { t: NOW };
  const counts = { samples: 0 };
  const timers = [];
  const system = openSystem({
    config: { ...extra, system: { name: 'qs1', staleMs: 90000, sysStaleMs: 30000, refreshMs: 10000, ...cfg } },
    inboxDir: noInbox ? null : inbox,
    sampler: { sample: async () => { counts.samples += 1; return { ...SAMPLE, at: clock.t }; } },
    now: () => clock.t,
    setTimer: (fn, ms) => { timers.push({ fn, ms }); return { id: timers.length }; },
    clearTimer: () => {},
    ...extra.openOpts,
  });
  return { inbox, clock, counts, timers, system };
}
const row = (view, name) => view.machines.find((m) => m.name === name);
const noNumbersHaveNoSystem = (view) => {
  for (const m of view.machines) if (!('cpu' in m)) assert.equal(m.noSystem, true, `${m.name} (${m.state}) has no numbers, so noSystem is true`);
};

async function listen(t, server) {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}
async function desk(t, opts = {}) {
  const base = await listen(t, createDeskServer(openStore(':memory:', CONFIG), opts));
  const call = async (path, { method = 'GET', user = 'owner' } = {}) => {
    const res = await fetch(base + path, { method, headers: { 'x-desk-user': user } });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: res.status, json, text };
  };
  return { base, call };
}

// ---------- a ----------
test('SYS-T6 a start() then 60 s of fake clock: the sampler is called 0 times and no timer is set', async () => {
  const r = rig();
  r.system.start();
  for (let i = 0; i < 60; i++) { r.clock.t += S; for (const tm of r.timers) await tm.fn(); await tick(); }
  r.system.view(); r.system.view();
  assert.equal(r.timers.length, 0, 'start() registers no timer');
  assert.equal(r.counts.samples, 0, 'no viewer for 60 s = no sample');
  r.system.stop();
});

test('SYS-T6 a one viewer call samples once; a second inside refreshMs does not; after refreshMs it samples again', async () => {
  const r = rig();
  const v1 = await r.system.watch();
  assert.equal(r.counts.samples, 1);
  assert.equal(v1.watching, true);
  assert.equal(row(v1, 'qs1').cpu, 12.3);
  r.clock.t += 5 * S;
  await r.system.watch();
  assert.equal(r.counts.samples, 1, 'cache younger than refreshMs is served');
  r.clock.t += 6 * S;
  await r.system.watch();
  assert.equal(r.counts.samples, 2, 'cache older than refreshMs samples');
});

test('SYS-T6 a two viewer calls at once start one sample only', async () => {
  const r = rig();
  await Promise.all([r.system.watch(), r.system.watch(), r.system.watch()]);
  assert.equal(r.counts.samples, 1);
});

test('SYS-T6 a through the route: GET /api/system samples, GET /api/system?peek=1 does not', async (t) => {
  const r = rig();
  const d = await desk(t, { system: r.system });
  const peek = await d.call('/api/system?peek=1');
  assert.equal(peek.status, 200);
  assert.equal(r.counts.samples, 0, 'peek never samples');
  const viewer = await d.call('/api/system');
  assert.equal(viewer.status, 200);
  assert.equal(r.counts.samples, 1, 'a viewer call samples');
  assert.equal(viewer.json.watching, true);
  assert.equal(viewer.json.refreshMs, 10000);
});

// ---------- b ----------
test('SYS-T6 b peek before any sample: the bare local row is exactly the six keys; no sample, no flag', async () => {
  const r = rig();
  const v = r.system.view();
  assert.deepEqual(v.machines[0], { name: 'qs1', at: null, stale: true, noSystem: true, state: 'noSystem', local: true });
  assert.equal(v.watching, false, 'no viewer call yet');
  assert.equal(r.counts.samples, 0);
  assert.equal(existsSync(join(r.inbox, 'watching')), false, 'peek never touches the flag');
});

test('SYS-T6 b peek keeps the last known state and never resamples a stale cache; watching ends 30 s after the last viewer call', async () => {
  const r = rig();
  await r.system.watch();
  const at = row(r.system.view(), 'qs1').at;
  r.clock.t += 20 * S;
  const p1 = r.system.view();
  assert.equal(r.counts.samples, 1, 'peek with a cache older than refreshMs does not sample');
  assert.equal(row(p1, 'qs1').at, at, 'last known numbers');
  assert.equal(row(p1, 'qs1').cpu, 12.3);
  assert.equal(row(p1, 'qs1').state, 'live');
  assert.equal(p1.watching, true, 'viewer 20 s ago');
  r.clock.t += 11 * S;
  assert.equal(r.system.view().watching, false, 'viewer 31 s ago');
});

test('SYS-T6 k peek of a local cache older than staleMs: the local row stays live with its numbers and age; an equally old mac row is offline', async () => {
  const r = rig();
  await r.system.watch();
  const at = row(r.system.view(), 'qs1').at;
  r.clock.t += 120 * S; // nobody watched for 2 min: cache is 120 s old, staleMs 90 s
  putJson(r.inbox, 'mac', { system: sys(5), ageMs: 120 * S, base: r.clock.t });
  const v = r.system.view();
  assert.equal(r.counts.samples, 1, 'peek does not sample');
  const qs = row(v, 'qs1');
  assert.equal(qs.state, 'live', 'the desk answered this call: never offline');
  assert.equal(qs.stale, false, 'the local row is never stale');
  assert.equal(qs.at, at, 'keeps its age'); assert.equal(qs.seenAt, at);
  assert.equal(qs.cpu, 12.3, 'keeps its numbers');
  assert.equal(row(v, 'mac').state, 'offline', 'remote rule unchanged');
  assert.equal(row(v, 'mac').stale, true);
});

// ---------- c ----------
test('SYS-T6 c a viewer call touches <inbox>/watching, at most once per 5 s', async () => {
  const r = rig();
  const flag = join(r.inbox, 'watching');
  await r.system.watch();
  assert.equal(existsSync(flag), true, 'first viewer call creates the flag');
  const OLD = new Date(1_000_000_000_000);
  utimesSync(flag, OLD, OLD);
  r.clock.t += 2 * S;
  await r.system.watch();
  assert.equal(statSync(flag).mtimeMs, OLD.getTime(), 'second call inside 5 s does not touch');
  r.clock.t += 4 * S;
  await r.system.watch();
  assert.notEqual(statSync(flag).mtimeMs, OLD.getTime(), 'a call 6 s after the touch touches again');
});

test('SYS-T6 c no inboxDir: a viewer call works and touches nothing', async () => {
  const r = rig({ noInbox: true });
  const v = await r.system.watch();
  assert.equal(v.machines.length, 1);
  assert.equal(r.counts.samples, 1);
});

// ---------- d ----------
test('SYS-T6 d rule 1: an old reporter (.json with a system block, no .sys) is live inside staleMs, offline after', async () => {
  const r = rig();
  putJson(r.inbox, 'mac', { system: sys(5), ageMs: 10 * S });
  let v = r.system.view();
  assert.equal(row(v, 'mac').state, 'live'); assert.equal(row(v, 'mac').cpu, 5); assert.equal(row(v, 'mac').local, false);
  assert.equal(row(v, 'mac').stale, false);
  putJson(r.inbox, 'mac', { system: sys(5), ageMs: 200 * S });
  v = r.system.view();
  assert.equal(row(v, 'mac').state, 'offline'); assert.equal(row(v, 'mac').stale, true);
  noNumbersHaveNoSystem(v);
});

test('SYS-T6 d rule 2: a .sys file inside sysStaleMs is live, numbers from the .sys', async () => {
  const r = rig();
  putJson(r.inbox, 'mac', { ageMs: 10 * S });
  putSys(r.inbox, 'mac', { system: sys(77, 6), ageMs: 10 * S });
  const v = r.system.view();
  const m = row(v, 'mac');
  assert.equal(m.state, 'live'); assert.equal(m.cpu, 77); assert.equal(m.cores, 6); assert.equal(m.stale, false);
  assert.equal(m.ceiling, 6, 'a remote ceiling is its cores');
  noNumbersHaveNoSystem(v);
});

test('SYS-T6 d rule 3: a machine named in system.machines with no .sys says waiting for the first 30 s of a watch', async () => {
  const r = rig({ cfg: { machines: ['mac'] } });
  putJson(r.inbox, 'mac', { ageMs: 5 * S });
  await r.system.watch();
  r.clock.t += 10 * S;
  putJson(r.inbox, 'mac', { ageMs: 5 * S, base: r.clock.t });
  const v = await r.system.watch();
  const m = row(v, 'mac');
  assert.equal(m.state, 'waiting');
  assert.equal(m.noSystem, true);
  assert.equal('cpu' in m, false);
  noNumbersHaveNoSystem(v);
});

test('SYS-T6 d rule 3 guard: an unlisted machine with no .sys never says waiting (goes to noSystem)', async () => {
  const r = rig();
  putJson(r.inbox, 'bare', { ageMs: 5 * S });
  await r.system.watch();
  r.clock.t += 10 * S;
  putJson(r.inbox, 'bare', { ageMs: 5 * S, base: r.clock.t });
  const v = await r.system.watch();
  const b = row(v, 'bare');
  assert.notEqual(b.state, 'waiting');
  assert.equal(b.state, 'noSystem');
  noNumbersHaveNoSystem(v);
});

test('SYS-T6 d rule 4: no .sys, a fresh .json with no system block, no watch = noSystem, not stale', async () => {
  const r = rig({ cfg: { machines: ['mac'] } });
  putJson(r.inbox, 'mac', { ageMs: 10 * S });
  const v = r.system.view();
  const m = row(v, 'mac');
  assert.equal(m.state, 'noSystem'); assert.equal(m.noSystem, true); assert.equal(m.stale, false);
  noNumbersHaveNoSystem(v);
});

test('SYS-T6 d rule 5: a .sys 31 s old after 30 s of watching is offline with seenAt and keeps its last numbers', async () => {
  const r = rig({ cfg: { machines: ['mac'] } });
  const T0 = NOW;
  putJson(r.inbox, 'mac', { ageMs: 200 * S });
  const sysFile = putSys(r.inbox, 'mac', { system: sys(77, 6), ageMs: 1 * S, base: T0 });
  await r.system.watch(); // the watch begins at T0
  for (const step of [10, 20, 30]) { r.clock.t = T0 + step * S; await r.system.watch(); }
  const v = r.system.view();
  const m = row(v, 'mac');
  assert.equal(m.state, 'offline');
  assert.equal(m.stale, true);
  assert.equal(m.seenAt, statSync(sysFile).mtimeMs, 'seenAt = newest mtime of .sys and .json');
  assert.equal(m.cpu, 77, 'last .sys numbers stay');
  noNumbersHaveNoSystem(v);
});

test('SYS-T6 d rule 5 with no numbers at all: an old bare .json is offline and carries noSystem', async () => {
  const r = rig();
  putJson(r.inbox, 'bare', { ageMs: 200 * S });
  const v = r.system.view();
  assert.equal(row(v, 'bare').state, 'offline');
  assert.equal(row(v, 'bare').noSystem, true);
  noNumbersHaveNoSystem(v);
});

// ---------- e ----------
test('SYS-T6 e system.machines ["mac"] shows only this machine and mac; unset shows every inbox machine', async () => {
  const a = rig({ cfg: { machines: ['mac'] } });
  for (const n of ['mac', 'ag1', 'box']) putJson(a.inbox, n, { system: sys(3) });
  assert.deepEqual(a.system.view().machines.map((m) => m.name), ['qs1', 'mac']);
  const b = rig();
  for (const n of ['mac', 'ag1', 'box']) putJson(b.inbox, n, { system: sys(3) });
  assert.deepEqual(b.system.view().machines.map((m) => m.name), ['qs1', 'ag1', 'box', 'mac']);
});

// ---------- f ----------
const fakeCi = (states) => ({ list: async () => ({ runs: states.map((state, i) => ({ id: `r${i}`, state })), skipped: [] }) });
const TICKETS = [
  { key: 'T-0001', name: 'Waits on load', status: 'ready', fields: { blocker: 'QServer load over 18' } },
  { key: 'T-0002', name: 'Done and was on load', status: 'done', fields: { blocker: 'load too high' } },
  { key: 'T-0003', name: 'Payload issue', status: 'building', fields: { blocker: 'payload too big' } },
  { key: 'T-0004', name: 'No blocker', status: 'inbox', fields: {} },
];
// createPending returns { view, refresh }: refresh() reads the sources (cached), view() gives the last counts.
const readPending = async (p) => { await p.refresh(); return p.view(); };

test('SYS-T6 f createPending: 2 queued CI runs + 1 open load ticket = total 3; done and "payload" do not count', async () => {
  const p = await readPending(createPending({ ci: fakeCi(['queued', 'queued', 'running', 'passed']), tickets: () => TICKETS }));
  assert.equal(p.total, 3);
  assert.deepEqual(p.ci, { queued: 2 });
  assert.deepEqual(p.tickets, [{ key: 'T-0001', name: 'Waits on load' }]);
  assert.equal(p.ticketN, 1);
});

test('SYS-T6 f createPending with nothing given is the empty shape', async () => {
  assert.deepEqual(await readPending(createPending({})), { total: 0, ci: null, tickets: [], ticketN: 0 });
});

test('SYS-T6 f the viewer answer carries pending (wired through openSystem)', async () => {
  const pending = createPending({ ci: fakeCi(['queued', 'queued']), tickets: () => TICKETS });
  const r = rig({ extra: { openOpts: { pending } } });
  const v = await r.system.watch();
  assert.equal(v.pending.total, 3);
  assert.equal(v.pending.ticketN, 1);
});

// ---------- g ----------
test('SYS-T6 g loadLimit: system.loadLimit wins, else ci.loadLimit, else 18; the local ceiling is loadLimit', async () => {
  const lim = (config) => openSystem({ config, sampler: { sample: async () => SAMPLE }, now: () => NOW }).view().loadLimit;
  assert.equal(lim({ system: { loadLimit: 12 }, ci: { loadLimit: 20 } }), 12);
  assert.equal(lim({ ci: { loadLimit: 20 } }), 20);
  assert.equal(lim({}), 18);
  const r = rig({ cfg: { loadLimit: 12 } });
  putJson(r.inbox, 'mac', { system: sys(5, 4) });
  const v = await r.system.watch();
  assert.equal(row(v, 'qs1').ceiling, 12);
  assert.equal(row(v, 'qs1').local, true);
  assert.equal(row(v, 'mac').ceiling, 4);
});

// ---------- h ----------
// Δ 2026-12-21 (T-0171, owner: "check and send at lower frequency lets say 1 min with manual refresh option on dev desk"): re-pin,
// sysStaleMs 30000 -> 150000 (a 60 s Mac push must stay live) and new refreshWaitMs 45000 (Refresh "no answer" after 45 s).
const BLOCK = { refreshMs: 10000, topN: 10, procN: 15, staleMs: 90000, sysStaleMs: 150000, refreshWaitMs: 45000, name: null, loadLimit: 18,
  claudeUsage: false, usageMs: 60000, usageLimitPct: 91,
  usageUrl: 'https://' + 'api.anthropic' + '.com/api/oauth/usage', relayMeterFile: null }; // T-0425 (plan 4b, config.example.json): machines left the example; absent = every machine that reports, as in the code

test('SYS-T6 h config.example.json system block is plan 7.6; staleMs still 90000; code defaults kept', () => {
  const cfg = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8'));
  assert.deepEqual(cfg.system, BLOCK);
  assert.equal(cfg.system.staleMs, 90000);
  const v = openSystem({ config: {} }).view();
  assert.equal(v.refreshMs, 30000); assert.equal(v.procN, 25);
});

test('SYS-T6 h docs/config.md has one row per system key; the machines row says unset = every inbox machine', () => {
  const md = readFileSync(join(ROOT, 'docs', 'config.md'), 'utf8');
  const sec = md.slice(md.indexOf('## system'), md.indexOf('\n## ', md.indexOf('## system') + 3));
  for (const k of Object.keys(BLOCK)) assert.match(sec, new RegExp(`^\\| (system\\.)?${k} \\|`, 'm'), `row for ${k}`);
  const machines = sec.split('\n').find((l) => /^\| (system\.)?machines \|/.test(l));
  assert.match(machines, /unset = every inbox machine/);
});

// ---------- i ----------
async function usageRig({ fetchImpl } = {}) {
  const { createClaudeUsage } = await import('../src/claude-usage.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'sys-t6-usage-'));
  const credentialsFile = join(dir, 'credentials.json');
  writeFileSync(credentialsFile, JSON.stringify({ claudeAiOauth: { accessToken: TOKEN, refreshToken: TOKEN + '-r', expiresAt: NOW + 3600 * S, subscriptionType: 'max' } }));
  const activityDir = mkdtempSync(join(tmpdir(), 'sys-t6-act-'));
  const flowDb = new DatabaseSync(':memory:'); listAgents(flowDb);
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (fetchImpl) return fetchImpl(url, init);
    const reset = new Date(NOW + 3600 * S).toISOString();
    return new Response(JSON.stringify({ five_hour: { utilization: 42, resets_at: reset }, seven_day: { utilization: 63, resets_at: reset },
      account: { email: 'someone@example.com', uuid: UUID, token: TOKEN } }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  // A Mac .sys whose usage rows carry extras that must be dropped (cleanAccounts).
  const r = rig();
  putSys(r.inbox, 'mac', { system: sys(9), ageMs: 2 * S, usage: [{ label: 'Mac', machine: 'mac', fiveHour: { pct: 10, resetsAt: null }, week: null, at: NOW, note: null,
    email: 'someone@example.com', uuid: UUID, token: TOKEN }] });
  const claudeUsage = createClaudeUsage({ credentialsFile, label: 'Desk', machine: 'Desk', usageMs: 60000, limitPct: 91,
    usageUrl: USAGE_URL, activityDir, repos: null, flowDb, relayMeterFile: null, fetch, remoteAccounts: () => r.system.accounts(), now: () => r.clock.t });
  return { claudeUsage, calls, r };
}
function captureConsole(t) {
  const seen = [];
  const orig = { error: console.error, warn: console.warn, log: console.log };
  for (const k of Object.keys(orig)) console[k] = (...a) => { seen.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); };
  t.after(() => Object.assign(console, orig));
  return seen;
}

test('SYS-T6 i usage off: a desk with no claudeUsage answers { off: true, accounts: [] }', async (t) => {
  const d = await desk(t, { system: rig().system });
  const res = await d.call('/api/system/usage');
  assert.equal(res.status, 200);
  assert.deepEqual(res.json, { off: true, accounts: [] });
});

test('SYS-T6 i POST /api/system and POST /api/system/usage are 404', async (t) => {
  const r = rig();
  const d = await desk(t, { system: r.system });
  assert.equal((await d.call('/api/system', { method: 'POST' })).status, 404);
  assert.equal((await d.call('/api/system/usage', { method: 'POST' })).status, 404);
  assert.equal(r.counts.samples, 0, 'a POST never samples');
});

test('SYS-T6 i public listener with no session: 401 on /api/system and /api/system/usage; nothing sampled, no upstream call', async (t) => {
  const { claudeUsage, calls, r } = await usageRig();
  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'sys-t6-pass-')), 'passcodes.json'));
  passcodes.set('owner', 'correct horse battery');
  const base = await listen(t, createDeskServer(openStore(':memory:', CONFIG), { publicMode: true, passcodes, system: r.system, claudeUsage }));
  for (const p of ['/api/system', '/api/system/usage', '/api/system?peek=1']) {
    assert.equal((await fetch(base + p, { redirect: 'manual' })).status, 401, p);
    assert.equal((await fetch(base + p, { redirect: 'manual', headers: { 'x-desk-user': 'owner' } })).status, 401, `${p} header ignored`);
  }
  assert.equal(r.counts.samples, 0);
  assert.equal(calls.length, 0);
  const login = await fetch(base + '/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: 'owner', passcode: 'correct horse battery' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(base + '/api/system/usage', { headers: { cookie } })).status, 200, 'signed in = 200');
});

test('SYS-T6 i a planted token is never in the /api/system or /api/system/usage body nor in console output; no email, no uuid', async (t) => {
  const seen = captureConsole(t);
  const { claudeUsage, calls, r } = await usageRig();
  const d = await desk(t, { system: r.system, claudeUsage });
  const usage = await d.call('/api/system/usage');
  const machines = await d.call('/api/system');
  assert.equal(usage.status, 200); assert.equal(machines.status, 200);
  assert.equal(calls.length, 1, 'exactly one upstream call (to the fake fetch): the token was really in play');
  assert.equal(calls[0].url, USAGE_URL);
  assert.ok(Array.isArray(usage.json.accounts) && usage.json.accounts.length >= 1, 'accounts listed');
  for (const [name, body] of [['usage', usage.text], ['system', machines.text]]) {
    assert.equal(body.includes(TOKEN), false, `${name} body has no token`);
    assert.equal(body.includes('@'), false, `${name} body has no @`);
    assert.doesNotMatch(body, UUID_RE, `${name} body has no uuid`);
  }
  for (const line of seen) assert.equal(line.includes(TOKEN), false, 'console output has no token');
});

test('SYS-T6 i an upstream error that holds the token reaches neither the body nor console.error', async (t) => {
  const seen = captureConsole(t);
  const { claudeUsage, calls, r } = await usageRig({ fetchImpl: async () => { throw new Error(`upstream refused Bearer ${TOKEN}`); } });
  const d = await desk(t, { system: r.system, claudeUsage });
  const usage = await d.call('/api/system/usage');
  assert.equal(usage.status, 200);
  assert.equal(calls.length, 1, 'the failing fake upstream was really called');
  assert.equal(usage.text.includes(TOKEN), false);
  for (const line of seen) assert.equal(line.includes(TOKEN), false, 'console output has no token');
});

test('SYS-T6 i readAccountUsage never throws: throwing, rejecting, hanging, junk, no fetch, no token', async () => {
  const { readAccountUsage } = await import('../src/claude-usage-read.mjs');
  const oauth = { accessToken: TOKEN, expiresAt: NOW + 3600 * S };
  const base = { oauth, url: USAGE_URL, now: () => NOW, label: 'Desk', machine: 'Desk', timeoutMs: 50 };
  const hang = (_u, init = {}) => new Promise((_, rej) => {
    const timer = setTimeout(() => rej(new Error('fake hang ended')), 1000);
    init.signal?.addEventListener('abort', () => { clearTimeout(timer); rej(init.signal.reason ?? new Error('aborted')); });
  });
  let noFetchCalls = 0;
  const cases = [
    ['fetch throws', { fetch: async () => { throw new Error(`boom ${TOKEN}`); } }],
    ['fetch throws a non-Error', { fetch: async () => { throw 'plain string'; } }], // eslint-disable-line no-throw-literal
    ['fetch hangs', { fetch: hang }],
    ['body is not JSON', { fetch: async () => new Response('<html>no</html>', { status: 200 }) }],
    ['status 500', { fetch: async () => new Response('{}', { status: 500 }) }],
    ['no fetch', { fetch: undefined }],
    ['no oauth', { oauth: null, fetch: async () => { noFetchCalls += 1; return new Response('{}'); } }],
    ['expired', { oauth: { accessToken: TOKEN, expiresAt: NOW - S }, fetch: async () => { noFetchCalls += 1; return new Response('{}'); } }],
  ];
  for (const [name, over] of cases) {
    let out;
    await assert.doesNotReject(async () => { out = await readAccountUsage({ ...base, ...over }); }, name);
    assert.ok(out && typeof out === 'object', `${name}: a row`);
    assert.equal(typeof out.note, 'string', `${name}: a note`);
    assert.equal(JSON.stringify(out).includes(TOKEN), false, `${name}: no token in the row`);
  }
  assert.equal(noFetchCalls, 0, 'no or expired token sends nothing');
});

// ---------- j (fix r1) ----------
// A sampler that takes 300 ms of the fake clock, as a real /proc walk does.
const slowRig = (cfg = {}) => {
  const counts = { samples: 0 };
  const r = rig({ cfg, extra: { openOpts: { sampler: { sample: async () => { counts.samples += 1; const at = r.clock.t; r.clock.t += 300; return { ...SAMPLE, at }; } } } } });
  r.counts = counts;
  return r;
};

test('SYS-T6 j a 300 ms sample: a viewer every 10 s gets a fresh sample every 10 s (sampledAt = sample start)', async () => {
  const r = slowRig();
  const T0 = r.clock.t;
  for (let i = 0; i < 4; i++) { r.clock.t = T0 + i * 10 * S; await r.system.watch(); }
  assert.equal(r.counts.samples, 4, 'one sample per 10 s tick, not one per 20 s');
  r.clock.t = T0 + 3 * 10 * S + 5 * S;
  await r.system.watch();
  assert.equal(r.counts.samples, 4, 'a call 5 s after the last still reads the cache');
});

test('SYS-T6 j createPending: a 300 ms read still refreshes on every 10 s call (stamp at read start)', async () => {
  const clock = { t: NOW };
  let reads = 0;
  const ci = { list: async () => { reads += 1; clock.t += 300; return { runs: [] }; } };
  const p = createPending({ ci, now: () => clock.t, everyMs: 10000 });
  for (let i = 0; i < 3; i++) { clock.t = NOW + i * 10 * S; await p.refresh(); }
  assert.equal(reads, 3);
  clock.t = NOW + 2 * 10 * S + 5 * S;
  await p.refresh();
  assert.equal(reads, 3, 'a call 5 s after the last read uses the cache');
});

test('SYS-T6 j C1 the watching flag holds the window in seconds: 30 at refreshMs 10000, 65 at refreshMs 30000', async () => {
  const a = rig();
  await a.system.watch();
  assert.equal(readFileSync(join(a.inbox, 'watching'), 'utf8').trim(), '30');
  const b = rig({ cfg: { refreshMs: 30000 } });
  await b.system.watch();
  assert.equal(readFileSync(join(b.inbox, 'watching'), 'utf8').trim(), '65');
  assert.match(readFileSync(join(b.inbox, 'watching'), 'utf8'), /^\d+\n?$/, 'one integer line');
});

test('SYS-T6 j C1 at refreshMs 30000 a viewer 60 s ago still counts as watching; 66 s ago does not; no new watch at 60 s', async () => {
  const r = rig({ cfg: { refreshMs: 30000, machines: ['mac'] } });
  await r.system.watch();
  r.clock.t += 60 * S;
  assert.equal(r.system.view().watching, true, 'inside the 65 s window');
  r.clock.t += 6 * S;
  assert.equal(r.system.view().watching, false, 'past the 65 s window');
});

test('SYS-T6 j C1 effective sysStaleMs = max(sysStaleMs, window): a 40 s old .sys is live at refreshMs 30000, offline at 10000', async () => {
  const a = rig({ cfg: { refreshMs: 30000 } });
  putSys(a.inbox, 'mac', { system: sys(44), ageMs: 40 * S });
  assert.equal(row(a.system.view(), 'mac').state, 'live');
  const b = rig({ cfg: { refreshMs: 10000 } });
  putSys(b.inbox, 'mac', { system: sys(44), ageMs: 40 * S });
  assert.equal(row(b.system.view(), 'mac').state, 'offline');
});

test('SYS-T6 j C2 a left-over .sys never hides fresher .json numbers: the newer .json system block wins', async () => {
  const r = rig({ cfg: { machines: ['mac'] } });
  putSys(r.inbox, 'mac', { system: sys(77, 6), ageMs: 200 * S });
  putJson(r.inbox, 'mac', { system: sys(5, 4), ageMs: 5 * S });
  await r.system.watch();
  const m = row(r.system.view(), 'mac');
  assert.equal(m.state, 'live');
  assert.equal(m.cpu, 5, 'numbers from the fresh .json');
  assert.equal(m.cores, 4);
});

test('SYS-T6 j C2 a .sys newer than the .json still wins (no fallback when the .sys is the fresher file)', async () => {
  const r = rig();
  putJson(r.inbox, 'mac', { system: sys(5, 4), ageMs: 20 * S });
  putSys(r.inbox, 'mac', { system: sys(77, 6), ageMs: 5 * S });
  assert.equal(row(r.system.view(), 'mac').cpu, 77);
});

const usageRow = (pct) => ({ label: 'Mac', machine: 'mac', fiveHour: { pct, resetsAt: null }, week: { pct: 50, resetsAt: null }, at: NOW - 40 * S, note: null });

test('SYS-T6 j C3 an account row from a .sys older than the effective sysStaleMs keeps its percent and carries stale true and at', async () => {
  const r = rig();
  putSys(r.inbox, 'mac', { system: sys(9), ageMs: 40 * S, usage: [usageRow(95)] });
  const [a] = r.system.accounts();
  assert.equal(a.stale, true);
  assert.equal(a.fiveHour.pct, 95, 'percent kept');
  assert.equal(typeof a.at, 'number');
});

test('SYS-T6 j C3 a fresh .sys account row is not stale', async () => {
  const r = rig();
  putSys(r.inbox, 'mac', { system: sys(9), ageMs: 5 * S, usage: [usageRow(20)] });
  const [a] = r.system.accounts();
  assert.notEqual(a.stale, true);
  assert.equal(a.fiveHour.pct, 20);
});

test('SYS-T6 j C3 at refreshMs 30000 a 40 s old .sys account row is still fresh (effective window 65 s)', async () => {
  const r = rig({ cfg: { refreshMs: 30000 } });
  putSys(r.inbox, 'mac', { system: sys(9), ageMs: 40 * S, usage: [usageRow(20)] });
  assert.notEqual(r.system.accounts()[0].stale, true);
});

test('SYS-T6 j usageFromConfig: the usage handle only when system.claudeUsage is exactly true', async () => {
  let loads = 0;
  const load = async () => { loads += 1; return { createClaudeUsage: (opts) => ({ opts }) }; };
  const deps = { load, flow: { credentialsFile: '/nowhere/credentials.json' }, activityDir: null, flowDb: null, system: { accounts: () => [] } };
  for (const v of [undefined, false, 'true', 1, null, {}, 'yes']) {
    const cfg = v === undefined ? {} : { system: { claudeUsage: v } };
    assert.equal(await usageFromConfig(cfg, deps), null, `claudeUsage ${JSON.stringify(v)} = off`);
  }
  assert.equal(await usageFromConfig({}, deps), null, 'no system block = off');
  assert.equal(loads, 0, 'the module is not even loaded when off');
  const on = await usageFromConfig({ system: { claudeUsage: true } }, deps);
  assert.ok(on && on.opts, 'exactly true = on');
  assert.equal(loads, 1);
  assert.equal(on.opts.label, 'Desk', 'no name = the word Desk');
  assert.equal(on.opts.credentialsFile, '/nowhere/credentials.json');
  const timed = await usageFromConfig({ system: { claudeUsage: true, refreshMs: 15000 } }, deps);
  assert.equal(timed.opts.refreshMs, 15000, 'refreshMs reaches createClaudeUsage (C6 top-token cache)');
  const named = await usageFromConfig({ system: { claudeUsage: true, name: 'Build box' } }, deps);
  assert.equal(named.opts.label, 'Build box');
  assert.equal(named.opts.machine, 'Build-box');
});

test('SYS-T6 j docs/config.md notes the watch window (C1) and the floors', () => {
  const md = readFileSync(join(ROOT, 'docs', 'config.md'), 'utf8');
  const sec = md.slice(md.indexOf('## system'), md.indexOf('\n## ', md.indexOf('## system') + 3));
  assert.match(sec, /max\(30, ceil\(2 \* refreshMs \/ 1000\) \+ 5\)/, 'the window formula');
  assert.match(sec, /watching/, 'the flag file is named');
  const line = (k) => sec.split('\n').find((l) => new RegExp(`^\\| (system\\.)?${k} \\|`).test(l));
  assert.match(line('usageMs'), /Minimum 30000/);
  assert.match(line('sysStaleMs'), /watch window/);
  assert.match(line('usageUrl'), /https/);
  assert.match(line('usageUrl'), /api\.anthropic\.com/);
});
