// LIM-T9 [sev:critical] Dev Desk T-0248: POST /api/limits/switch, the desk door of step 4 (change account).
// Owner words (2026-12-24, verbatim): "use the same account, continue using it ... As soon as you hit the limit, let me know.
// I'll ... reset the account for this." and "Either we can access it from dev desk or from here via skill, let's say, but no
// need for us dedicatedly right now changing the account for now."
// What it proves (check-r1 C1, C8): the switch answers only a signed-in owner on the public listener, from the desk's own page.
// LIM-T9 s1 the local listener refuses with 403 whatever x-desk-user says (the header hole of the old routes, FINDING 3).
// LIM-T9 s2 a signed-in person who is not an owner has no such route. s3 an owner from a foreign Origin (or not JSON) is refused.
// LIM-T9 s4 the owner: accounts.useVerified once with the slot, record.switch written, state switched. s5 a second press is refused.
// LIM-T9 s6 no_stop, unknown_slot, same_slot, rotate_on (crontab and env): each refused, useVerified never called, record unchanged.
// LIM-T9 s7 limits off: GET { off: true }, every POST 404, on both listeners; the module loads only when limits.on is exactly true.
// Seams (PLAN 10.2, C8): createLimits({ dir, exec, restarter, accounts, usageView, tickets, setTicket, now, scanMs, env }) from
// src/limits.mjs; createDeskServer(store, { limits }); limitsFromConfig(config, { load }) exported by src/server.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';
import { validateRecord } from '../src/limit-process.mjs';
import { DeskError } from '../src/store.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PASS = 'made up words for a limits test';
const NOW = Date.parse('2026-12-24T18:00:00Z'); const H = 3600_000;
const LINE = "You've hit your Fable limit · resets Dec 25, 2:30pm (Asia/Kolkata). /model to switch models.";
const ID = 'LS-20261224-1759-7f3a';
const ROTATE_CRON = '*/30 * * * * CC_WATCHDOG_ROTATE=1 $HOME/.local/bin/cc-watchdog >/dev/null 2>&1\n';

// One stop record of PLAN 6 (v1), state told: what the save and tell steps leave for step 4.
function record(more = {}) {
  return { v: 1, id: ID, machine: 'qserver', state: 'told', key: createHash('sha256').update('desk1224|usage-limit|model:Fable|Dec 25, 2:30pm').digest('hex'),
    kind: 'usage-limit', scope: 'model:Fable', detectedAt: NOW - 60_000, resetText: 'Dec 25, 2:30pm', resetTz: 'Asia/Kolkata', resetsAt: NOW + 15 * H,
    usage: { fiveHourPct: 97, weekPct: 64, fiveHourResetsAt: NOW + 2 * H, weekResetsAt: NOW + 100 * H, at: NOW - 70_000, note: null },
    account: { slot: 'slotA' },
    sessions: [{ session: 'desk1224', pane: '%12', dir: '~/code/my-ops/worktrees/desk1224-docs', branch: 'feature/t-0241-docs', head: '29641aa', dirty: 3, sessionId: null,
      paneCommand: 'claude', ticket: 'T-0241', line: LINE, agents: [{ id: 'a1b2', description: 'build T-0241: docs map' }], state: 'stopped', resume: null }],
    told: { at: NOW - 50_000, via: ['ticket', 'chat'], passes: 1 },
    gate: { codeHash: null, issuedAt: null, expiresAt: null, usedAt: null, door: null, relayedBy: null },
    switch: null, resume: null, log: [{ at: NOW - 60_000, step: 3, note: 'saved 1 session, 1 ticket' }], ...more };
}

async function call(base, method, path, { headers = {}, body } = {}) {
  const init = { method, headers: { ...headers }, redirect: 'manual' };
  if (body !== undefined) { init.body = typeof body === 'string' ? body : JSON.stringify(body); if (!('content-type' in init.headers)) init.headers['content-type'] = 'application/json'; }
  const r = await fetch(base + path, init); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, text, json };
}
async function listen(t, server) {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}

// A real store, the real server on port 0 (local and public listener), and stubs for accounts, restarter, tmux and crontab.
// Nothing here can reach a real account, pane or crontab: every outside call is a function of this file.
async function rig(t, { rec = record(), slots = ['slotA', 'slotB'], current = 'slotA', crontab = '', env = {}, limitsOn = true, useFails = null, held = () => null, useError = null } = {}) {
  const top = mkdtempSync(join(tmpdir(), 'lim-t9-')); t.after(() => rmSync(top, { recursive: true, force: true }));
  const dir = join(top, 'limit-stops'); mkdirSync(dir, { mode: 0o700 });
  const file = rec ? join(dir, `${rec.id}.json`) : null; if (rec) writeFileSync(file, JSON.stringify(rec, null, 2), { mode: 0o600 });
  const was = process.env.CC_WATCHDOG_ROTATE; delete process.env.CC_WATCHDOG_ROTATE; t.after(() => { if (was === undefined) delete process.env.CC_WATCHDOG_ROTATE; else process.env.CC_WATCHDOG_ROTATE = was; });
  const calls = { use: [], restart: [], exec: [], setTicket: [] };
  const opts = { useFails }; // s10b turns the failure off between presses
  const accounts = {
    list: () => slots.map((name) => ({ name, active: name === current, plan: 'max', email: null, addedAt: null, signedIn: true })),
    liveNow: async () => ({ verified: true, email: null, masked: null, plan: 'max', slot: current, checkedAt: new Date(NOW).toISOString(), problem: null, current }),
    useVerified: async (name, o = {}) => { if (typeof o.guard === 'function') o.guard(); if (useError) throw useError; calls.use.push(name); if (opts.useFails) throw Object.assign(new Error(`useVerified failed: ${opts.useFails}`), { code: opts.useFails }); return { name, active: true, plan: 'max', email: null, addedAt: null, signedIn: true, verified: true, live: { email: null, masked: null, plan: 'max', slot: name }, problem: null }; },
    use: async (name) => { calls.use.push(`unverified:${name}`); return { name, active: true }; }, // the unchecked switch: never the one to call
  };
  const restarter = {
    scan: async () => ({ panes: [{ pane: '%12', session: 'desk1224', busy: false }, { pane: '%13', session: 'other', busy: false }] }),
    restart: async (o) => { calls.restart.push(o); return { dryRun: o?.dryRun === true, counts: { restarted: 1, skipped_busy: 0, failed: 0 }, sessions: [{ pane: '%12', session: 'desk1224', result: 'restarted' }] }; },
  };
  const exec = async (cmd, args = []) => {
    calls.exec.push([cmd, ...args]);
    if (cmd === 'crontab') return { code: 0, stdout: crontab, stderr: '' };
    if (cmd === 'tmux') return { code: 0, stdout: args[0] === 'capture-pane' ? `${LINE}\n` : '', stderr: '' };
    return { code: 127, stdout: '', stderr: 'not here' };
  };
  const config = { users: ['owner1', 'guest1', 'manager'], owners: ['owner1'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {}, limits: { on: limitsOn, dir, scanMs: 30000 } };
  const store = openStore(':memory:', config); t.after(() => { try { store.close(); } catch { /* closed */ } });
  const passcodes = openPasscodes(join(top, 'passcodes.json')); for (const u of ['owner1', 'guest1']) passcodes.set(u, PASS);
  let limits = null;
  if (limitsOn) limits = (await import('../src/limits.mjs')).createLimits({ dir, exec, restarter, accounts, env, held,
    usageView: () => ({ now: NOW, limitPct: 91, accounts: [{ label: 'Desk', machine: 'Desk', fiveHour: { pct: 97, resetsAt: NOW + 2 * H }, week: { pct: 64, resetsAt: NOW + 100 * H }, at: NOW - 70_000, note: null }] }),
    tickets: () => store.list(), setTicket: (key, patch) => { calls.setTicket.push([key, patch]); }, now: () => NOW, scanMs: 30000 });
  const local = await listen(t, createDeskServer(store, limits ? { limits } : {}));
  const pub = await listen(t, createDeskServer(store, { publicMode: true, passcodes, ...(limits ? { limits } : {}) }));
  const jar = {};
  const as = async (where, user, method, path, body, headers = {}) => {
    if (where === 'local') return call(local, method, path, { headers: { 'x-desk-user': user, ...headers }, body });
    if (!jar[user]) { const l = await fetch(`${pub}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user, passcode: PASS }) }); assert.equal(l.status, 200, `sign-in of ${user}`); jar[user] = l.headers.get('set-cookie').split(';')[0]; }
    return call(pub, method, path, { headers: { cookie: jar[user], ...(method === 'POST' ? { origin: pub } : {}), ...headers }, body });
  };
  return { top, dir, file, calls, store, local, pub, as, bytes: () => (file ? readFileSync(file, 'utf8') : null), rec: () => JSON.parse(readFileSync(file, 'utf8')), opts };
}

const SWITCH = '/api/limits/switch';
const RESUME = '/api/limits/resume';

test('LIM-T9 s1 the local listener refuses switch and resume with 403, whatever x-desk-user says', async (t) => {
  const g = await rig(t, { rec: record({ state: 'switched', switch: { from: 'slotA', to: 'slotB', at: NOW - 1000, door: 'desk', verified: true, problem: null } }) });
  const before = g.bytes();
  for (const user of ['owner1', 'manager', 'guest1']) {
    for (const [path, body] of [[SWITCH, { stop: ID, slot: 'slotB' }], [RESUME, { stop: ID }]]) {
      const r = await g.as('local', user, 'POST', path, body); assert.equal(r.status, 403, `${user} ${path}: ${r.text}`);
    }
  }
  assert.deepEqual(g.calls.use, [], 'no switch ran'); assert.deepEqual(g.calls.restart, [], 'no restart ran'); assert.equal(g.bytes(), before, 'the record is unchanged');
});

test('LIM-T9 s2 a signed-in person who is not an owner has no such route on the public listener: 404 (T-0256)', async (t) => {
  const g = await rig(t); const before = g.bytes();
  const r = await g.as('public', 'guest1', 'POST', SWITCH, { stop: ID, slot: 'slotB' });
  assert.equal(r.status, 404, r.text); assert.deepEqual(g.calls.use, []); assert.equal(g.bytes(), before);
});

test('LIM-T9 s3 an owner from a foreign Origin, or with a body that is not JSON, is refused before anything runs', async (t) => {
  const g = await rig(t); const before = g.bytes();
  for (const h of [{ origin: 'https://evil.example' }, { origin: 'null' }, { 'content-type': 'text/plain' }]) {
    const r = await g.as('public', 'owner1', 'POST', SWITCH, { stop: ID, slot: 'slotB' }, h);
    assert.equal(r.status, 403, `${JSON.stringify(h)}: ${r.text}`);
  }
  assert.deepEqual(g.calls.use, []); assert.equal(g.bytes(), before);
});

test('LIM-T9 s4 the signed-in owner: useVerified once with the slot, record.switch written, state switched', async (t) => {
  const g = await rig(t);
  const r = await g.as('public', 'owner1', 'POST', SWITCH, { stop: ID, slot: 'slotB' });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(g.calls.use, ['slotB'], 'the profile-checked switch, once, with the asked slot');
  const rec = g.rec();
  assert.equal(rec.state, 'switched');
  assert.ok(rec.switch && typeof rec.switch === 'object', 'record.switch is written');
  assert.equal(rec.switch.from, 'slotA'); assert.equal(rec.switch.to, 'slotB'); assert.equal(rec.switch.door, 'desk'); assert.equal(rec.switch.verified, true);
  assert.equal(rec.switch.at, NOW, 'the time from the desk clock');
  assert.ok(rec.log.length > 1, 'the switch is in the log');
  assert.doesNotMatch(r.text, /@/, 'no email in the answer');
});

test('LIM-T9 s5 a second press on the same stop is refused: one switch per stop', async (t) => {
  const g = await rig(t);
  assert.equal((await g.as('public', 'owner1', 'POST', SWITCH, { stop: ID, slot: 'slotB' })).status, 200);
  const after = g.bytes();
  const r = await g.as('public', 'owner1', 'POST', SWITCH, { stop: ID, slot: 'slotB' });
  assert.notEqual(r.status, 200, r.text); assert.equal(r.json?.error, 'no_stop', r.text);
  assert.deepEqual(g.calls.use, ['slotB'], 'still one call'); assert.equal(g.bytes(), after);
});

test('LIM-T9 s6 every gate refusal: the code and its fix line, useVerified never called, the record unchanged', async (t) => {
  const cases = [
    ['no_stop (no such record)', {}, { stop: 'LS-20261224-1759-0000', slot: 'slotB' }, 'no_stop'],
    ['no_stop (record closed)', { rec: record({ state: 'closed' }) }, { stop: ID, slot: 'slotB' }, 'no_stop'],
    ['unknown_slot', {}, { stop: ID, slot: 'slotZ' }, 'unknown_slot'],
    ['same_slot', {}, { stop: ID, slot: 'slotA' }, 'same_slot'],
    ['rotate_on (crontab)', { crontab: ROTATE_CRON }, { stop: ID, slot: 'slotB' }, 'rotate_on'],
    ['rotate_on (env)', { env: { CC_WATCHDOG_ROTATE: '1' }, envToo: true }, { stop: ID, slot: 'slotB' }, 'rotate_on'],
  ];
  for (const [name, opts, body, code] of cases) {
    await t.test(name, async (tt) => {
      const { envToo, ...o } = opts; const g = await rig(tt, o); if (envToo) process.env.CC_WATCHDOG_ROTATE = '1'; // the desk may read its own env or the one it is given
      const before = g.bytes();
      const r = await g.as('public', 'owner1', 'POST', SWITCH, body);
      assert.ok(r.status >= 400 && r.status < 500, `${name}: status ${r.status} ${r.text}`);
      assert.equal(r.json?.error, code, r.text);
      assert.equal(typeof r.json?.fix, 'string', 'a fix line'); assert.ok(r.json.fix.length > 0);
      assert.deepEqual(g.calls.use, [], `${name}: no switch ran`); assert.equal(g.bytes(), before, `${name}: record unchanged`);
    });
  }
});

test('LIM-T9 s7 a bad body (no stop, a slot with other characters) is refused and runs nothing', async (t) => {
  const g = await rig(t); const before = g.bytes();
  for (const body of [{ slot: 'slotB' }, { stop: ID }, { stop: ID, slot: 'slotB; rm -rf x' }, { stop: '../../x', slot: 'slotB' }, '{broken']) {
    const r = await g.as('public', 'owner1', 'POST', SWITCH, body);
    assert.ok(r.status >= 400 && r.status < 500, `${JSON.stringify(body)}: ${r.status} ${r.text}`);
  }
  assert.deepEqual(g.calls.use, []); assert.equal(g.bytes(), before);
});

test('LIM-T9 s8 limits off: GET answers { off: true }, every POST is 404, on both listeners', async (t) => {
  const g = await rig(t, { limitsOn: false });
  for (const where of ['local', 'public']) {
    const r = await g.as(where, 'owner1', 'GET', '/api/limits'); assert.equal(r.status, 200, `${where}: ${r.text}`); assert.deepEqual(r.json, { off: true }, where);
    for (const path of [SWITCH, RESUME, '/api/limits/save']) { const p = await g.as(where, 'owner1', 'POST', path, { stop: ID, slot: 'slotB' }); assert.equal(p.status, 404, `${where} ${path}: ${p.text}`); }
  }
  assert.deepEqual(g.calls.use, []);
});

test('LIM-T9 s9 the limits module loads only when config.limits.on is exactly true', async () => {
  const server = await import('../src/server.mjs');
  assert.equal(typeof server.limitsFromConfig, 'function', 'src/server.mjs exports limitsFromConfig(config, { load })');
  for (const on of [false, 'true', 1, null, undefined]) {
    let loaded = 0; const load = async () => { loaded++; return { createLimits: () => ({ route: async () => null }) }; };
    const got = await server.limitsFromConfig({ limits: on === undefined ? {} : { on } }, { load });
    assert.equal(got, null, `on = ${JSON.stringify(on)}`); assert.equal(loaded, 0, `on = ${JSON.stringify(on)}: not loaded`);
  }
  let loaded = 0; const load = async () => { loaded++; return { createLimits: () => ({ route: async () => null }) }; };
  assert.equal(await server.limitsFromConfig({}, { load }), null, 'no limits block'); assert.equal(loaded, 0);
  assert.ok(await server.limitsFromConfig({ limits: { on: true } }, { load }), 'on true gives the limits'); assert.equal(loaded, 1, 'loaded once');
  const text = readFileSync(join(ROOT, 'src', 'server.mjs'), 'utf8');
  assert.doesNotMatch(text, /^\s*import\s[^;]*from\s+['"]\.\/limits(?:-api)?\.mjs['"]/m, 'no static import of the limits module');
});

// LIM-T9 s10 (N1, plan-r4): a failed desk switch must not wipe what an earlier switch left (usedAt, door, switch).
const PRIOR_SWITCH = { from: 'slotA', to: 'slotB', at: NOW - 1000, door: 'skill', verified: false, problem: 'not_verified' };
function usedRecord() {
  const base = record();
  return record({ gate: { ...base.gate, usedAt: 123, door: 'skill' }, switch: { ...PRIOR_SWITCH } });
}

test('LIM-T9 s10 a failed desk switch keeps gate.usedAt, gate.door and the earlier switch', async (t) => {
  const fixture = usedRecord();
  assert.deepEqual(validateRecord(fixture), [], 'the s10 fixture is a valid record');
  const g = await rig(t, { rec: fixture, current: 'slotB', useFails: 'profile_mismatch' });
  const r = await g.as('public', 'owner1', 'POST', SWITCH, { stop: ID, slot: 'slotA' });
  assert.equal(r.status, 409, r.text);
  assert.equal(r.json?.error, 'profile_mismatch', r.text);
  assert.equal(typeof r.json?.fix, 'string', 'a fix line'); assert.ok(r.json.fix.length > 0);
  assert.deepEqual(g.calls.use, ['slotA'], 'useVerified was called once');
  const rec = g.rec();
  assert.equal(rec.gate.usedAt, 123, 'gate.usedAt is kept');
  assert.equal(rec.gate.door, 'skill', 'gate.door is kept');
  assert.deepEqual(rec.switch, PRIOR_SWITCH, 'the earlier switch is kept');
  assert.ok(rec.log.some((l) => /switch refused/.test(l.note)), 'the refusal is in the log');
});

test('LIM-T9 s10b a failed desk switch on a fresh record leaves usedAt and switch null, then a retry switches', async (t) => {
  const g = await rig(t, { useFails: 'profile_mismatch' });
  const r = await g.as('public', 'owner1', 'POST', SWITCH, { stop: ID, slot: 'slotB' });
  assert.equal(r.status, 409, r.text); assert.equal(r.json?.error, 'profile_mismatch', r.text);
  let rec = g.rec();
  assert.equal(rec.gate.usedAt, null); assert.equal(rec.switch, null); assert.equal(rec.state, 'switch_asked');
  g.opts.useFails = null;
  const r2 = await g.as('public', 'owner1', 'POST', SWITCH, { stop: ID, slot: 'slotB' });
  assert.equal(r2.status, 200, r2.text); assert.equal(r2.json?.switched, true, r2.text);
  rec = g.rec();
  assert.equal(rec.state, 'switched'); assert.equal(rec.switch.to, 'slotB');
  assert.deepEqual(g.calls.use, ['slotB', 'slotB'], 'two presses, two calls');
});

// ---- r5 review findings F1 and F3 ----
const RUN = 'H-20261224-231500-a1b2';
test('LIM-T9 s11 F1 an open handover: the switch answers 409 handover_open before any record is written, no switch ran', async (t) => {
  const g = await rig(t, { held: () => RUN }); const before = g.bytes();
  const r = await g.as('public', 'owner1', 'POST', SWITCH, { stop: ID, slot: 'slotB' });
  assert.equal(r.status, 409, r.text); assert.equal(r.json?.error, 'handover_open', r.text);
  assert.match(r.json.message, /handover is open/); assert.ok(r.json.message.includes(RUN)); assert.equal(typeof r.json.reason, 'string');
  assert.deepEqual(g.calls.use, []); assert.equal(g.bytes(), before, 'the record is unchanged');
});

test('LIM-T9 s12 F1 a handover that opens while the switch waits: the guard under the lock refuses, record back as it was', async (t) => {
  let n = 0; const g = await rig(t, { held: () => (++n > 1 ? RUN : null) }); const before = g.rec();
  const r = await g.as('public', 'owner1', 'POST', SWITCH, { stop: ID, slot: 'slotB' });
  assert.equal(r.status, 409, r.text); assert.equal(r.json?.error, 'handover_open', r.text);
  assert.deepEqual(g.calls.use, [], 'no switch ran');
  const rec = g.rec(); assert.equal(rec.state, 'switch_asked'); assert.deepEqual(rec.gate, before.gate); assert.equal(rec.switch, null);
});

test('LIM-T9 s13 F3 a refusal of the account door keeps its own code, message and reason; any other error keeps the fixed text', async (t) => {
  for (const code of ['profile_unavailable', 'wrong_account', 'mismatch', 'switch_busy', 'handover_open']) {
    const g = await rig(t, { useError: new DeskError(code, `made-up words for ${code}`, `made-up reason for ${code}`) });
    const r = await g.as('public', 'owner1', 'POST', SWITCH, { stop: ID, slot: 'slotB' });
    assert.equal(r.status, 409, r.text); assert.equal(r.json?.error, code, r.text);
    assert.equal(r.json.message, `made-up words for ${code}`); assert.equal(r.json.reason, `made-up reason for ${code}`);
    assert.doesNotMatch(r.text, /@/, 'no email'); assert.doesNotMatch(r.text, /Nothing is known to be switched/);
  }
  const g = await rig(t, { useError: new Error('boom user@example.test') });
  const r = await g.as('public', 'owner1', 'POST', SWITCH, { stop: ID, slot: 'slotB' });
  assert.equal(r.json?.error, 'switch_failed', r.text); assert.match(r.json.message, /Nothing is known to be switched/); assert.doesNotMatch(r.text, /@|boom/);
});
