// LIM-T8 [sev:high] Dev Desk T-0248: GET /api/limits, the Limits panel read (steps 1 to 3 as the desk shows them).
// Owner words (2026-12-24, verbatim): "As soon as you hit the limit, let me know." and "Either we can access it from dev desk or
// from here via skill, let's say, but no need for us dedicatedly right now changing the account for now."
// What it proves (PLAN 10.2, A3): a GET writes nothing (register folder, tickets, panes, accounts); the owner sees the stop, a
// person who is not an owner sees counts and the step only; the live scan runs at most once per scanMs (floor 30 s), only on a call.
// LIM-T8 s1 two GETs from each viewer: listing, bytes and mtimes of the register folder equal; no ticket write; no switch or restart.
// LIM-T8 s2 the owner on the public listener: the answer keys, the open record, canSwitch true; canSwitch false elsewhere.
// LIM-T8 s3 a non-owner on the public listener: no session name, pane, ticket key, message line or slot in the answer.
// LIM-T8 s4 the live scan: none before a call; one per scanMs window; scanMs under 30 s is raised to 30 s.
// Seams (PLAN 10.2, C8): createLimits({ dir, exec, restarter, accounts, usageView, tickets, setTicket, now, scanMs, env }) from
// src/limits.mjs; createDeskServer(store, { limits }).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';

const PASS = 'made up words for a limits test';
const NOW = Date.parse('2026-12-24T18:00:00Z'); const H = 3600_000;
const LINE = "You've hit your Fable limit · resets Dec 25, 2:30pm (Asia/Kolkata). /model to switch models.";
const ID = 'LS-20261224-1759-7f3a';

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

async function call(base, path, headers = {}) {
  const r = await fetch(base + path, { headers, redirect: 'manual' }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: r.status, text, json };
}
async function listen(t, server) {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}

// Real store with one building ticket, real server on port 0; the tmux, crontab, accounts and restarter are stubs of this file.
// The fake tmux shows one Claude session whose pane holds the real limit line, so a scan has something to find.
async function rig(t, { scanMs = 30000 } = {}) {
  const top = mkdtempSync(join(tmpdir(), 'lim-t8-')); t.after(() => rmSync(top, { recursive: true, force: true }));
  const dir = join(top, 'limit-stops'); mkdirSync(dir, { mode: 0o700 });
  writeFileSync(join(dir, `${ID}.json`), JSON.stringify(record(), null, 2), { mode: 0o600 });
  writeFileSync(join(dir, `${ID}.message.md`), 'Usage limit hit: 1 session stopped on qserver. Same account kept.\n', { mode: 0o600 });
  const calls = { use: [], restart: [], scan: 0, exec: [], setTicket: [] };
  let clock = NOW;
  const accounts = {
    list: () => ['slotA', 'slotB'].map((name) => ({ name, active: name === 'slotA', plan: 'max', email: null, addedAt: null, signedIn: true })),
    liveNow: async () => ({ verified: true, email: null, masked: null, plan: 'max', slot: 'slotA', checkedAt: new Date(NOW).toISOString(), problem: null, current: 'slotA' }),
    useVerified: async (name) => { calls.use.push(name); return { name, verified: true }; },
    use: async (name) => { calls.use.push(`unverified:${name}`); return { name }; },
  };
  const restarter = { scan: async () => { calls.scan++; return { panes: [{ pane: '%12', session: 'desk1224', busy: false }] }; }, restart: async (o) => { calls.restart.push(o); return { dryRun: false, counts: {}, sessions: [] }; } };
  const exec = async (cmd, args = []) => {
    calls.exec.push([cmd, ...args]);
    if (cmd === 'crontab') return { code: 0, stdout: '', stderr: '' };
    if (cmd !== 'tmux') return { code: 127, stdout: '', stderr: 'not here' };
    if (args[0] === 'capture-pane') return { code: 0, stdout: `some work\n${LINE}\n`, stderr: '' };
    if (args[0] === 'list-panes') return { code: 0, stdout: '%12\tdesk1224\t/tmp/lim-t8/desk1224-docs\tclaude\n', stderr: '' }; // pane, session, folder, command
    if (args[0] === 'list-sessions') return { code: 0, stdout: 'desk1224\n', stderr: '' };
    return { code: 0, stdout: '', stderr: '' };
  };
  const config = { users: ['owner1', 'guest1', 'manager'], owners: ['owner1'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {}, limits: { on: true, dir, scanMs } };
  const store = openStore(':memory:', config); t.after(() => { try { store.close(); } catch { /* closed */ } });
  const key = store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'docs map', ownerWords: 'docs map', prompt: 'Do the docs map', repo: 'dev-desk', fields: { repeatCheck: 'clear' } }, 'owner1').key;
  const passcodes = openPasscodes(join(top, 'passcodes.json')); for (const u of ['owner1', 'guest1']) passcodes.set(u, PASS);
  const limits = (await import('../src/limits.mjs')).createLimits({ dir, exec, restarter, accounts, env: {},
    usageView: () => ({ now: NOW, limitPct: 91, accounts: [{ label: 'Desk', machine: 'Desk', fiveHour: { pct: 97, resetsAt: NOW + 2 * H }, week: { pct: 64, resetsAt: NOW + 100 * H }, at: NOW - 70_000, note: null }] }),
    tickets: () => store.list(), setTicket: (k, patch) => { calls.setTicket.push([k, patch]); }, now: () => clock, scanMs });
  const local = await listen(t, createDeskServer(store, { limits }));
  const pub = await listen(t, createDeskServer(store, { publicMode: true, passcodes, limits }));
  const jar = {};
  const get = async (where, user) => {
    if (where === 'local') return call(local, '/api/limits', { 'x-desk-user': user });
    if (!jar[user]) { const l = await fetch(`${pub}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user, passcode: PASS }) }); assert.equal(l.status, 200, `sign-in of ${user}`); jar[user] = l.headers.get('set-cookie').split(';')[0]; }
    return call(pub, '/api/limits', { cookie: jar[user] });
  };
  // The scan count: tmux list calls plus restarter scans, whichever way the desk lists the panes.
  const scans = () => calls.scan + calls.exec.filter(([c, a]) => c === 'tmux' && (a === 'list-sessions' || a === 'list-panes')).length;
  const folder = () => readdirSync(dir).sort().map((n) => { const p = join(dir, n); const s = statSync(p); return [n, s.mtimeMs, s.mode, readFileSync(p, 'utf8')]; });
  return { dir, key, store, calls, get, scans, folder, tick: (ms) => { clock += ms; } };
}

test('LIM-T8 s1 two GETs from each viewer write nothing: register folder, tickets, accounts, panes', async (t) => {
  const g = await rig(t);
  const folder = g.folder(); const tickets = JSON.stringify(g.store.list());
  for (const [where, user] of [['local', 'owner1'], ['local', 'manager'], ['public', 'owner1'], ['public', 'guest1']]) {
    for (let i = 0; i < 2; i++) { const r = await g.get(where, user); assert.equal(r.status, where === 'public' && user === 'guest1' ? 404 : 200, `${where} ${user}: ${r.text}`); } // a guest has no such route (T-0256)
    g.tick(31_000); // the next viewer gets a fresh scan, so a scan that writes would show here
  }
  assert.deepEqual(g.folder(), folder, 'same names, bytes, mode and mtime in the register folder');
  assert.equal(JSON.stringify(g.store.list()), tickets, 'no ticket changed');
  assert.deepEqual(g.calls.setTicket, [], 'no ticket write');
  assert.deepEqual(g.calls.use, [], 'no switch'); assert.deepEqual(g.calls.restart, [], 'no restart');
  const typed = g.calls.exec.filter(([c, a]) => c === 'tmux' && ['send-keys', 'kill-session', 'kill-pane', 'respawn-pane', 'kill-server'].includes(a));
  assert.deepEqual(typed, [], 'nothing typed into a pane');
  assert.deepEqual(g.calls.exec.filter(([c]) => !['tmux', 'crontab', 'git'].includes(c)), [], 'no other command than the reads tmux, crontab -l, git');
  assert.deepEqual(g.calls.exec.filter(([c, a]) => c === 'crontab' && a !== '-l'), [], 'crontab is only listed');
  assert.deepEqual(g.calls.exec.filter(([c, ...a]) => c === 'git' && a.some((x) => ['commit', 'push', 'checkout', 'reset', 'stash', 'add', 'rm', 'switch', 'restore', 'merge', 'rebase'].includes(x))), [], 'git only reads');
});

test('LIM-T8 s2 the owner on the public listener sees the stop; canSwitch only there', async (t) => {
  const g = await rig(t);
  const r = await g.get('public', 'owner1'); assert.equal(r.status, 200, r.text); const b = r.json;
  for (const k of ['now', 'usage', 'sessions', 'stopped', 'record', 'step', 'next', 'canSwitch']) assert.ok(k in b, `key ${k}`);
  assert.equal(b.now, NOW, 'the desk clock');
  assert.equal(b.record?.id, ID, 'the open record');
  assert.equal(typeof b.stopped, 'number'); assert.ok(b.stopped >= 1, 'at least the stopped session of the record');
  assert.ok(Number.isInteger(b.step) && b.step >= 1 && b.step <= 5, `step ${b.step}`);
  assert.equal(typeof b.next, 'string'); assert.ok(['Detect', 'Tell', 'Save', 'Switch', 'Resume'].some((w) => b.next.includes(w)), `next: ${b.next}`);
  assert.equal(b.canSwitch, true, 'owner on the public listener');
  assert.ok(r.text.includes('desk1224'), 'the owner sees the session');
  assert.equal((await g.get('public', 'guest1')).json?.canSwitch ?? false, false, 'not an owner');
  assert.equal((await g.get('local', 'owner1')).json?.canSwitch ?? false, false, 'the local listener cannot switch (C8)');
  for (const bad of [/@/, /\/home\//, /\/Users\//]) assert.doesNotMatch(r.text, bad, `no ${bad} in the answer`);
});

// Changed 26 Dec (T-0256, lead ruling): a guest of the public address gets nothing of the accounts, so no count either; the page then hides the card.
test('LIM-T8 s3 a non-owner on the public listener gets no such route; at the local address counts and the step only', async (t) => {
  const g = await rig(t);
  const no = await g.get('public', 'guest1'); assert.deepEqual([no.status, no.json], [404, { error: 'not_found' }]);
  const r = await g.get('local', 'guest1'); assert.equal(r.status, 200, r.text);
  assert.equal(typeof r.json.stopped, 'number', 'the count is there'); assert.ok(Number.isInteger(r.json.step), 'the step is there');
  for (const secret of ['desk1224', '%12', 'T-0241', g.key, 'Fable limit', 'feature/t-0241-docs', 'slotA', 'slotB', 'a1b2', 'desk1224-docs'])
    assert.ok(!r.text.includes(secret), `no ${secret} for a non-owner`);
  assert.ok(!Array.isArray(r.json.sessions) || r.json.sessions.length === 0, 'no session list');
});

test('LIM-T8 s4 the live scan: none before a call, at most one per scanMs, scanMs floor 30 s', async (t) => {
  const g = await rig(t, { scanMs: 30000 });
  assert.equal(g.scans(), 0, 'no scan before a viewer call');
  await g.get('public', 'owner1'); const one = g.scans(); assert.ok(one > 0, 'the first call scans');
  await Promise.all([g.get('public', 'owner1'), g.get('local', 'owner1'), g.get('public', 'guest1')]);
  assert.equal(g.scans(), one, 'calls inside the window use the kept scan');
  g.tick(29_000); await g.get('public', 'owner1'); assert.equal(g.scans(), one, 'still inside 30 s');
  g.tick(2_000); await g.get('public', 'owner1'); assert.ok(g.scans() > one, 'after 30 s a call scans again');

  const f = await rig(t, { scanMs: 1000 });
  await f.get('public', 'owner1'); const first = f.scans(); assert.ok(first > 0);
  f.tick(5_000); await f.get('public', 'owner1'); assert.equal(f.scans(), first, 'scanMs 1000 is raised to the 30 s floor');
});
