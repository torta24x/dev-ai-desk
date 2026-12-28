// SYS-T13 [sev:high] Dev Desk T-0171 TW2: POST /api/system/refresh, the refresh-<machine> stamp, the row's refresh key, 60 s defaults.
// Owner words (2026-12-21): "use public ip only for qserver information transmission, make this as a service on mac to check and send
// at lower frequency lets say 1 min with manual refresh option on dev desk, also make the qserver and mac system information 50% smaller
// in height and 30% by width to accommodate account usage information to the right"
// Contract: t0171-plan-r1.md 4.2 + t0171-check-r1.md A1, A2, A4, A9 and prompt 2 (amendments win).
// SYS-T13 a  refresh('mac'): refresh-mac holds the integer now, one line; no .part left; the answer's mac row carries
//            refresh { askedAt, pending true, timedOut false } and keeps its numbers and state; the name is case-blind.
// SYS-T13 b  a mac.sys with mtime >= askedAt answers it: no refresh key; one ms older: key still there.
// SYS-T13 c  after refreshWaitMs: pending false, timedOut true; default 45000; floor 15000.
// SYS-T13 d  the local name: a forced sample inside the cache window; a second call inside 2 s adds none; one in flight shared;
//            no stamp file.
// SYS-T13 e  "../x", "MAC;rm", a name not in the inbox: not_found; the folder listing is unchanged.
// SYS-T13 f  a second ask inside 5 s keeps the stamp; one after 5 s rewrites it.
// SYS-T13 g  routes on a real createDeskServer (listen 0): GET /api/system/refresh 404; POST 200; no system = off; foreign Origin 403.
// SYS-T13 h  readInbox, inboxMachines and the System rows list no machine for refresh-mac.
// SYS-T13 i  defaults (A1, A9): refreshMs fallback 30000; config.example refreshMs 10000, sysStaleMs 150000, refreshWaitMs 45000;
//            makeSampler gets maxGapMs 60000 at refreshMs 10000 and 150000 at 60000; a mac.sys 100 s old is live; bare waiting
//            ends by 30 s.
// SYS-T13 j  the owner gets 200 on the public listener, a guest 404 and no stamp (T-0256); no session 401; foreign Origin on the local one 403.
// SYS-T13 k  (A2) only the numbers file answers: a mac.json with no system block after the stamp does not; a mac.sys does;
//            an old-reporter mac.json WITH a system block does.
// SYS-T13 l  (A4) the key ends at askedAt + max(sysStaleMs, refreshWaitMs + 60000): "no answer" shows for 60 s at least, and not for ever.
// SYS-T13 o  (Δ 2026-12-22 (T-0171 review r2)) a foreign Origin, or a body that is not JSON, is 403 and writes nothing, on both listeners, as for POST /api/layout.
// SYS-T13 m  body { machine: 5 }, { machine: {} }, {} and a 21-char name: 404; the folder is unchanged.
// SYS-T13 n  (review finding 4) a local name over 20 chars ("QServer build machine 1", 23) refreshes itself: 200, a forced
//            sample, no stamp, exact and case-folded; a 21-char name that is not the local name is still 404 and writes nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, existsSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';
import { readInbox, inboxMachines } from '../src/collector.mjs';
import { openSystem, systemRoute } from '../src/system-api.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// person2 = a second person, not an owner and not an agent (an agent cannot sign in).
const CONFIG = { users: ['owner1', 'manager', 'person2'], owners: ['owner1'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const NOW = 1_800_000_000_000;
const S = 1000;
const top = (n) => Array.from({ length: n }, (_, i) => ({ pid: i + 1, cpu: 50 - i, mem: 1, cmd: `proc${i}` }));
const SAMPLE = { at: NOW, cpu: 12.3, cores: 8, mem: { used: 8e9, total: 16e9 }, load: [1.1, 2.2, 3.3], top: top(5) };
const sys = (cpu, cores = 4) => ({ cpu, cores, mem: { used: 1e9, total: 8e9 }, load: [0.5, 0.6, 0.7], top: top(3) });
const at = (file, ms) => { const d = new Date(ms); utimesSync(file, d, d); return file; };
const putJson = (dir, m, mtime, system = null) => at((writeFileSync(join(dir, `${m}.json`), JSON.stringify({ machine: m, at: mtime, agents: [], ...(system ? { system } : {}) })), join(dir, `${m}.json`)), mtime);
const putSys = (dir, m, mtime, system = sys(77, 6)) => at((writeFileSync(join(dir, `${m}.sys`), JSON.stringify({ machine: m, at: mtime, system, usage: [] })), join(dir, `${m}.sys`)), mtime);
const row = (view, name) => view.machines.find((x) => x.name === name);
const listing = (dir) => readdirSync(dir).sort();
const stampFile = (dir, m = 'mac') => join(dir, `refresh-${m}`);

function rig({ cfg = {}, openOpts = {} } = {}) {
  const inbox = mkdtempSync(join(tmpdir(), 'sys-t13-'));
  const clock = { t: NOW };
  const counts = { samples: 0 };
  let gate = null; // a promise the sampler waits on, to hold a sample in flight
  const system = openSystem({
    config: { system: { name: 'qs1', staleMs: 90000, sysStaleMs: 150000, refreshMs: 10000, ...cfg } },
    inboxDir: inbox,
    sampler: { sample: async () => { counts.samples += 1; if (gate) await gate; return { ...SAMPLE, at: clock.t }; } },
    now: () => clock.t,
    ...openOpts,
  });
  return { inbox, clock, counts, system, hold() { let open; gate = new Promise((r) => { open = r; }); return () => { gate = null; open(); }; } };
}
const notFound = (p, msg) => assert.rejects(p, (e) => e?.code === 'not_found', msg);

async function listen(t, server) {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}
async function desk(t, opts = {}) {
  const base = await listen(t, createDeskServer(openStore(':memory:', CONFIG), opts));
  const call = async (path, { method = 'GET', user = 'owner1', body, headers = {} } = {}) => {
    const res = await fetch(base + path, { method, headers: { 'x-desk-user': user, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
      ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: res.status, json, text };
  };
  return { base, call };
}

// ---------- a ----------
test('SYS-T13 a refresh("mac"): refresh-mac holds the integer now on one line; no .part; the row is pending and keeps numbers and state', async () => {
  const r = rig();
  putJson(r.inbox, 'mac', NOW - 10 * S);
  putSys(r.inbox, 'mac', NOW - 5 * S);
  const answer = await r.system.refresh('mac');
  assert.equal(readFileSync(stampFile(r.inbox), 'utf8').trim(), String(NOW), 'stamp = the desk clock in ms');
  assert.match(readFileSync(stampFile(r.inbox), 'utf8'), /^\d+\n?$/, 'one integer line');
  assert.deepEqual(listing(r.inbox).filter((f) => f.endsWith('.part')), [], 'written aside, then renamed');
  const m = row(answer, 'mac');
  assert.deepEqual(m.refresh, { askedAt: NOW, pending: true, timedOut: false }, 'answer = view() with the key');
  assert.equal(m.state, 'live', 'refresh is not a state');
  assert.equal(m.cpu, 77, 'numbers kept');
  assert.equal(row(answer, 'qs1').refresh, undefined, 'the local row never carries the key');
  assert.deepEqual(row(r.system.view(), 'mac').refresh, { askedAt: NOW, pending: true, timedOut: false }, 'a later view shows it too');
});

test('SYS-T13 a the machine name is case-blind: "Mac" writes refresh-mac', async () => {
  const r = rig();
  putJson(r.inbox, 'mac', NOW - 10 * S);
  await r.system.refresh('Mac');
  assert.equal(existsSync(stampFile(r.inbox)), true);
  assert.equal(existsSync(join(r.inbox, 'refresh-Mac')), false);
});

// ---------- b ----------
test('SYS-T13 b a mac.sys with mtime equal to askedAt answers the ask (no key); one ms older does not', async () => {
  const r = rig();
  putSys(r.inbox, 'mac', NOW - 5 * S);
  await r.system.refresh('mac');
  r.clock.t = NOW + 2 * S;
  putSys(r.inbox, 'mac', NOW - 1);
  assert.equal(row(r.system.view(), 'mac').refresh?.pending, true, 'a .sys written before the ask does not answer it');
  putSys(r.inbox, 'mac', NOW, sys(33, 6));
  const m = row(r.system.view(), 'mac');
  assert.equal('refresh' in m, false, 'mtime >= askedAt answers');
  assert.equal(m.cpu, 33, 'the new numbers show');
});

// ---------- c ----------
test('SYS-T13 c after refreshWaitMs (default 45000) the key says timedOut true, pending false; at 45000 still pending', async () => {
  const r = rig();
  putJson(r.inbox, 'mac', NOW - 10 * S);
  await r.system.refresh('mac');
  r.clock.t = NOW + 45000;
  assert.deepEqual(row(r.system.view(), 'mac').refresh, { askedAt: NOW, pending: true, timedOut: false });
  r.clock.t = NOW + 45001;
  assert.deepEqual(row(r.system.view(), 'mac').refresh, { askedAt: NOW, pending: false, timedOut: true });
});

test('SYS-T13 c config refreshWaitMs 1000 is floored to 15000; 20000 is taken as is', async () => {
  const a = rig({ cfg: { refreshWaitMs: 1000 } });
  putJson(a.inbox, 'mac', NOW - 10 * S);
  await a.system.refresh('mac');
  a.clock.t = NOW + 14 * S;
  assert.equal(row(a.system.view(), 'mac').refresh.pending, true, 'floor 15000, not 1000');
  a.clock.t = NOW + 16 * S;
  assert.equal(row(a.system.view(), 'mac').refresh.timedOut, true, 'past the 15000 floor');
  const b = rig({ cfg: { refreshWaitMs: 20000 } });
  putJson(b.inbox, 'mac', NOW - 10 * S);
  await b.system.refresh('mac');
  b.clock.t = NOW + 19 * S;
  assert.equal(row(b.system.view(), 'mac').refresh.pending, true);
  b.clock.t = NOW + 21 * S;
  assert.equal(row(b.system.view(), 'mac').refresh.timedOut, true);
});

// ---------- d ----------
test('SYS-T13 d the local name: a forced sample inside the cache window; a second ask inside 2 s adds none; after 2 s one more; no stamp', async () => {
  const r = rig();
  await r.system.watch();
  assert.equal(r.counts.samples, 1);
  r.clock.t = NOW + 5 * S; // inside refreshMs 10000: a viewer call would read the cache
  await r.system.watch();
  assert.equal(r.counts.samples, 1, 'cache served to a viewer');
  const v = await r.system.refresh('qs1');
  assert.equal(r.counts.samples, 2, 'Refresh forces a sample');
  assert.equal(row(v, 'qs1').at, NOW + 5 * S, 'the answer carries the new sample');
  r.clock.t = NOW + 6 * S;
  await r.system.refresh('QS1');
  assert.equal(r.counts.samples, 2, 'case-blind; a forced sample under 2 s old is reused');
  r.clock.t = NOW + 8 * S;
  await r.system.refresh('qs1');
  assert.equal(r.counts.samples, 3, '3 s after the last forced sample: a new one');
  assert.deepEqual(listing(r.inbox).filter((f) => f.startsWith('refresh')), [], 'the local machine never gets a stamp');
});

test('SYS-T13 d two asks at once share the one sample in flight', async () => {
  const r = rig();
  const release = r.hold();
  const p = Promise.all([r.system.refresh('qs1'), r.system.refresh('qs1')]);
  await new Promise((res) => setImmediate(res));
  release();
  await p;
  assert.equal(r.counts.samples, 1);
});

// ---------- e ----------
test('SYS-T13 e "../x", "MAC;rm", "x/../mac", "" and a name not in the inbox: not_found; the folder listing is unchanged', async () => {
  const r = rig();
  putJson(r.inbox, 'mac', NOW - 10 * S);
  const before = listing(r.inbox);
  for (const bad of ['../x', 'MAC;rm', 'mac;rm', 'x/../mac', '', 'mac ', 'mac.sys', 'nosuch']) await notFound(r.system.refresh(bad), JSON.stringify(bad));
  assert.deepEqual(listing(r.inbox), before, 'nothing written');
});

// ---------- f ----------
test('SYS-T13 f a second ask inside 5 s keeps the stamp; one 5 s or more later rewrites it', async () => {
  const r = rig();
  putJson(r.inbox, 'mac', NOW - 10 * S);
  await r.system.refresh('mac');
  r.clock.t = NOW + 4 * S;
  await r.system.refresh('mac');
  assert.equal(readFileSync(stampFile(r.inbox), 'utf8').trim(), String(NOW), 'kept inside 5 s');
  r.clock.t = NOW + 6 * S;
  await r.system.refresh('mac');
  assert.equal(readFileSync(stampFile(r.inbox), 'utf8').trim(), String(NOW + 6 * S), 'rewritten after 5 s');
});

// ---------- g ----------
test('SYS-T13 g routes: GET /api/system/refresh 404; POST { machine } 200 with the view; the stamp is on disk', async (t) => {
  const r = rig();
  putJson(r.inbox, 'mac', NOW - 10 * S);
  const d = await desk(t, { system: r.system });
  assert.equal((await d.call('/api/system/refresh')).status, 404, 'GET is not a route');
  assert.equal(existsSync(stampFile(r.inbox)), false);
  const res = await d.call('/api/system/refresh', { method: 'POST', body: { machine: 'mac' } });
  assert.equal(res.status, 200);
  assert.deepEqual(row(res.json, 'mac').refresh, { askedAt: NOW, pending: true, timedOut: false });
  assert.equal(readFileSync(stampFile(r.inbox), 'utf8').trim(), String(NOW));
});

test('SYS-T13 g no system: POST answers { off: true, machines: [] } (server and systemRoute)', async (t) => {
  const d = await desk(t);
  const res = await d.call('/api/system/refresh', { method: 'POST', body: { machine: 'mac' } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.json, { off: true, machines: [] });
  assert.deepEqual(await systemRoute({ method: 'POST', path: '/api/system/refresh', body: { machine: 'mac' }, system: null }), { off: true, machines: [] });
  await assert.rejects(systemRoute({ method: 'GET', path: '/api/system/refresh', system: rig().system }), (e) => e?.code === 'not_found');
});

test('SYS-T13 g a POST with a foreign Origin on the local listener is 403 and writes nothing', async (t) => {
  const r = rig();
  putJson(r.inbox, 'mac', NOW - 10 * S);
  const before = listing(r.inbox);
  const d = await desk(t, { system: r.system });
  const res = await d.call('/api/system/refresh', { method: 'POST', body: { machine: 'mac' }, headers: { origin: 'http://elsewhere.example' } });
  assert.equal(res.status, 403);
  assert.deepEqual(listing(r.inbox), before);
});

// ---------- h ----------
test('SYS-T13 h a stamp file is no machine: readInbox, inboxMachines and the System rows skip refresh-mac', async () => {
  const r = rig();
  putJson(r.inbox, 'mac', NOW - 10 * S);
  await r.system.refresh('mac');
  assert.equal(existsSync(stampFile(r.inbox)), true, 'the stamp exists');
  const ib = readInbox(r.inbox, NOW);
  assert.equal(ib.warnings.some((w) => w.includes('refresh')), false, 'not even a warning');
  assert.equal(ib.agents.some((a) => String(a.machine).includes('refresh')), false);
  assert.deepEqual(inboxMachines(r.inbox, NOW).map((m) => m.name), ['mac']);
  assert.deepEqual(r.system.view().machines.map((m) => m.name), ['qs1', 'mac']);
  assert.equal(r.system.accounts().length, 0);
});

// ---------- i ----------
test('SYS-T13 i defaults: refreshMs fallback stays 30000; config.example holds refreshMs 10000, sysStaleMs 150000, refreshWaitMs 45000', () => {
  assert.equal(openSystem({ config: {}, sampler: { sample: async () => SAMPLE } }).view().refreshMs, 30000);
  const cfg = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8')).system;
  assert.equal(cfg.refreshMs, 10000, 'A1: the desk poll stays 10 s');
  assert.equal(cfg.sysStaleMs, 150000);
  assert.equal(cfg.refreshWaitMs, 45000);
});

test('SYS-T13 i makeSampler gets maxGapMs 60000 at refreshMs 10000 and 150000 at refreshMs 60000, with topN and procN', () => {
  const got = [];
  const makeSampler = (o) => { got.push(o); return { sample: async () => SAMPLE }; };
  openSystem({ config: { system: { refreshMs: 10000, topN: 7, procN: 12 } }, makeSampler, now: () => NOW });
  openSystem({ config: { system: { refreshMs: 60000 } }, makeSampler, now: () => NOW });
  assert.equal(got.length, 2);
  assert.equal(got[0].maxGapMs, 60000);
  assert.equal(got[0].topN, 7); assert.equal(got[0].procN, 12);
  assert.equal(got[1].maxGapMs, 150000);
});

test('SYS-T13 i with no sysStaleMs set a mac.sys 100 s old is live; 160 s old is offline', () => {
  const view = (ageMs) => {
    const inbox = mkdtempSync(join(tmpdir(), 'sys-t13-i-'));
    putSys(inbox, 'mac', NOW - ageMs);
    return row(openSystem({ config: { system: { name: 'qs1', refreshMs: 10000 } }, inboxDir: inbox, sampler: { sample: async () => SAMPLE }, now: () => NOW }).view(), 'mac');
  };
  assert.equal(view(100 * S).state, 'live', 'fallback sysStaleMs 150000');
  assert.equal(view(160 * S).state, 'offline');
});

test('SYS-T13 i bare "waiting" ends by 30 s of a watch, though sysStaleMs is 150000', async () => {
  const inbox = mkdtempSync(join(tmpdir(), 'sys-t13-w-'));
  const clock = { t: NOW };
  const system = openSystem({ config: { system: { name: 'qs1', refreshMs: 10000, machines: ['mac'] } }, inboxDir: inbox, sampler: { sample: async () => SAMPLE }, now: () => clock.t });
  putJson(inbox, 'mac', NOW - 5 * S);
  await system.watch();
  clock.t = NOW + 29 * S; putJson(inbox, 'mac', clock.t - 5 * S);
  assert.equal(row(system.view(), 'mac').state, 'waiting');
  clock.t = NOW + 31 * S; putJson(inbox, 'mac', clock.t - 5 * S);
  assert.equal(row(system.view(), 'mac').state, 'noSystem', 'rule 3 window = min(sysStaleMs, 30000)');
});

// ---------- j ----------
test('SYS-T13 j public listener: no session 401 and no stamp; a guest 404 and no stamp; the owner gets 200 and the stamp', async (t) => {
  const r = rig();
  putJson(r.inbox, 'mac', NOW - 10 * S);
  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'sys-t13-pass-')), 'passcodes.json'));
  passcodes.set('person2', 'second person passcode');
  const base = await listen(t, createDeskServer(openStore(':memory:', CONFIG), { publicMode: true, passcodes, system: r.system }));
  const post = (headers = {}) => fetch(base + '/api/system/refresh', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ machine: 'mac' }) });
  assert.equal((await post()).status, 401);
  assert.equal((await post({ 'x-desk-user': 'owner1' })).status, 401, 'the header is not believed on the public listener');
  assert.equal(existsSync(stampFile(r.inbox)), false);
  passcodes.set('owner1', 'made up owner passcode');
  const signIn = async (user, passcode) => { const login = await fetch(base + '/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user, passcode }) }); assert.equal(login.status, 200); return login.headers.get('set-cookie').split(';')[0]; };
  // Delta 2026-12-26 (T-0256): lead ruling, shown to the owner with question S1: a guest may not refresh a machine (it was: any signed-in person, N3).
  assert.equal((await post({ cookie: await signIn('person2', 'second person passcode') })).status, 404, 'a guest');
  assert.equal(existsSync(stampFile(r.inbox)), false);
  const res = await post({ cookie: await signIn('owner1', 'made up owner passcode') });
  assert.equal(res.status, 200, 'the owner');
  assert.equal(existsSync(stampFile(r.inbox)), true);
});

test('SYS-T13 j local listener: a non-owner user 200; an unknown user 403; a foreign Origin 403', async (t) => {
  const r = rig();
  putJson(r.inbox, 'mac', NOW - 10 * S);
  const d = await desk(t, { system: r.system });
  assert.equal((await d.call('/api/system/refresh', { method: 'POST', user: 'stranger', body: { machine: 'mac' } })).status, 403);
  assert.equal((await d.call('/api/system/refresh', { method: 'POST', user: 'person2', body: { machine: 'mac' }, headers: { origin: 'http://evil.example' } })).status, 403);
  assert.equal(existsSync(stampFile(r.inbox)), false);
  assert.equal((await d.call('/api/system/refresh', { method: 'POST', user: 'person2', body: { machine: 'mac' } })).status, 200);
  assert.equal(existsSync(stampFile(r.inbox)), true);
});

// ---------- k ----------
test('SYS-T13 k (A2) a mac.json with no system block after the stamp does not answer; a mac.sys after it does', async () => {
  const r = rig();
  putJson(r.inbox, 'mac', NOW - 10 * S);
  putSys(r.inbox, 'mac', NOW - 5 * S);
  await r.system.refresh('mac');
  r.clock.t = NOW + 3 * S;
  putJson(r.inbox, 'mac', NOW + 1 * S); // the 60 s agents push lands: no system block
  let m = row(r.system.view(), 'mac');
  assert.equal(m.refresh?.pending, true, 'the agents file is not the numbers file');
  assert.equal(m.refresh?.askedAt, NOW);
  assert.equal(m.cpu, 77, 'old .sys numbers still shown');
  putSys(r.inbox, 'mac', NOW + 2 * S, sys(41, 6));
  m = row(r.system.view(), 'mac');
  assert.equal('refresh' in m, false, 'the .sys answers');
  assert.equal(m.cpu, 41);
});

test('SYS-T13 k (A2) an old reporter: a mac.json WITH a system block after the stamp answers it', async () => {
  const r = rig();
  putJson(r.inbox, 'mac', NOW - 10 * S, sys(5));
  await r.system.refresh('mac');
  r.clock.t = NOW + 3 * S;
  assert.equal(row(r.system.view(), 'mac').refresh?.pending, true);
  putJson(r.inbox, 'mac', NOW + 1 * S, sys(6));
  const m = row(r.system.view(), 'mac');
  assert.equal('refresh' in m, false);
  assert.equal(m.cpu, 6);
});

test('SYS-T13 k a stamp file that is not digits only gives no key', async () => {
  const r = rig();
  putJson(r.inbox, 'mac', NOW - 10 * S);
  writeFileSync(stampFile(r.inbox), 'soon\n');
  assert.equal('refresh' in row(r.system.view(), 'mac'), false);
});

// ---------- l ----------
test('SYS-T13 l (A4) the key ends at askedAt + max(sysStaleMs, refreshWaitMs + 60000): sysStaleMs 150000 wins', async () => {
  const r = rig({ cfg: { sysStaleMs: 150000, refreshWaitMs: 45000 } });
  putJson(r.inbox, 'mac', NOW - 10 * S);
  await r.system.refresh('mac');
  r.clock.t = NOW + 150000;
  assert.equal(row(r.system.view(), 'mac').refresh?.timedOut, true, 'still "no answer" at the edge');
  r.clock.t = NOW + 150001;
  assert.equal('refresh' in row(r.system.view(), 'mac'), false, 'no answer is not for ever');
});

test('SYS-T13 l (A4) sysStaleMs 30000, refreshWaitMs 45000: "no answer" shows for 60 s after the wait', async () => {
  const r = rig({ cfg: { sysStaleMs: 30000, refreshWaitMs: 45000 } });
  putJson(r.inbox, 'mac', NOW - 10 * S);
  await r.system.refresh('mac');
  r.clock.t = NOW + 45000;
  assert.equal(row(r.system.view(), 'mac').refresh?.pending, true);
  // Δ 2026-12-22 (T-0171 review r2): old = the key was gone at 45001, so "no answer" never showed.
  for (const ms of [45001, 105000]) { r.clock.t = NOW + ms; const k = row(r.system.view(), 'mac').refresh; assert.deepEqual([k?.pending, k?.timedOut], [false, true], `no answer at ${ms}`); }
  r.clock.t = NOW + 105001;
  assert.equal('refresh' in row(r.system.view(), 'mac'), false);
});

// ---------- m ----------
test('SYS-T13 m body { machine: 5 }, { machine: {} }, {}, a 21-char name: 404 and the folder is unchanged', async (t) => {
  const r = rig();
  const long = 'a'.repeat(21);
  putJson(r.inbox, 'mac', NOW - 10 * S);
  putJson(r.inbox, 'a'.repeat(20), NOW - 10 * S);
  const before = listing(r.inbox);
  const d = await desk(t, { system: r.system });
  for (const body of [{ machine: 5 }, { machine: {} }, {}, { machine: long }, { machine: ['mac'] }, { machine: null }]) {
    assert.equal((await d.call('/api/system/refresh', { method: 'POST', body })).status, 404, JSON.stringify(body));
  }
  // Δ 2026-12-22 (T-0171 review r2): the check of POST /api/layout wants JSON; old = 404 also with no content type.
  assert.equal((await d.call('/api/system/refresh', { method: 'POST', headers: { 'content-type': 'application/json' } })).status, 404, 'no body at all');
  assert.equal((await d.call('/api/system/refresh', { method: 'POST' })).status, 403, 'no body and no content type');
  assert.deepEqual(listing(r.inbox), before);
  for (const bad of [5, {}, undefined, null, long, ['mac']]) await notFound(r.system.refresh(bad), String(bad));
  assert.deepEqual(listing(r.inbox), before);
});

// ---------- n ----------
// Δ 2026-12-21 (T-0171, review finding 4): the 1 to 20 char gate is for inbox names only; the local name may be longer.
test('SYS-T13 n a 23-char local name refreshes itself: 200, a forced sample, no stamp; exact and case-folded', async (t) => {
  const LOCAL = 'QServer build machine 1';
  assert.equal(LOCAL.length, 23);
  const r = rig({ cfg: { name: LOCAL } });
  putJson(r.inbox, 'mac', NOW - 10 * S);
  const before = listing(r.inbox);
  const d = await desk(t, { system: r.system });
  const res = await d.call('/api/system/refresh', { method: 'POST', body: { machine: LOCAL } });
  assert.equal(res.status, 200, 'its own Refresh is not "no such machine"');
  assert.equal(r.counts.samples, 1, 'a forced local sample');
  assert.equal(res.json.machines[0].name, LOCAL);
  assert.equal(res.json.machines[0].cpu, 12.3, 'the answer carries the sample');
  r.clock.t = NOW + 3 * S; // past the 2 s reuse
  const folded = await d.call('/api/system/refresh', { method: 'POST', body: { machine: LOCAL.toLowerCase() } });
  assert.equal(folded.status, 200, 'case-folded');
  assert.equal(r.counts.samples, 2);
  r.clock.t = NOW + 6 * S;
  await r.system.refresh(LOCAL.toUpperCase());
  assert.equal(r.counts.samples, 3, 'direct call, upper case');
  assert.deepEqual(listing(r.inbox), before, 'no stamp for the local machine');
});

test('SYS-T13 n a 21-char name that is not the local name is still 404 and writes nothing', async (t) => {
  const r = rig({ cfg: { name: 'QServer build machine 1' } });
  putJson(r.inbox, 'mac', NOW - 10 * S);
  putJson(r.inbox, 'b'.repeat(20), NOW - 10 * S);
  const before = listing(r.inbox);
  const d = await desk(t, { system: r.system });
  for (const name of ['b'.repeat(21), 'QServer build machin', 'QServer build machine 12']) {
    assert.equal((await d.call('/api/system/refresh', { method: 'POST', body: { machine: name } })).status, 404, name);
  }
  await notFound(r.system.refresh('b'.repeat(21)));
  assert.equal(r.counts.samples, 0, 'no sample for a foreign name');
  assert.deepEqual(listing(r.inbox), before);
});

// ---------- o ----------
test('SYS-T13 o a foreign Origin or a body that is not JSON is 403 on both listeners, with a valid sign-in too; the own page gets 200', async (t) => {
  const r = rig(); putJson(r.inbox, 'mac', NOW - 10 * S);
  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'sys-t13-pass-')), 'passcodes.json')); passcodes.set('owner1', 'made up owner passcode');
  // Delta 2026-12-26 (T-0256): lead ruling, shown to the owner with question S1: a guest may not refresh a machine, so the owner signs in on the public listener here.
  const open = await listen(t, createDeskServer(openStore(':memory:', CONFIG), { publicMode: true, passcodes, system: r.system })); const local = await listen(t, createDeskServer(openStore(':memory:', CONFIG), { system: r.system }));
  const login = await fetch(open + '/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: 'owner1', passcode: 'made up owner passcode' }) }); const cookie = login.headers.get('set-cookie').split(';')[0];
  for (const [side, base, who] of [['public', open, { cookie }], ['local', local, { 'x-desk-user': 'person2' }]]) {
    const post = async (h) => (await fetch(base + '/api/system/refresh', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', ...who, ...h }, body: JSON.stringify({ machine: 'mac' }) })).status;
    const before = listing(r.inbox);
    for (const origin of ['http://elsewhere.example', 'https://elsewhere.example', 'null']) assert.equal(await post({ origin }), 403, `${side}: ${origin}`);
    assert.equal(await post({ 'content-type': 'text/plain' }), 403, `${side}: a plain form post`); assert.deepEqual(listing(r.inbox), before, `${side}: nothing written`);
    assert.equal(await post({ origin: base }), 200, `${side}: the own page`); assert.equal(await post({}), 200, `${side}: no Origin`);
  }
});
