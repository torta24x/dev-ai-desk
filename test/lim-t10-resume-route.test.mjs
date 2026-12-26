// LIM-T10 [sev:high] Dev Desk T-0248: POST /api/limits/resume, the desk door of step 5 (resume the SAME sessions).
// Owner words (2026-12-24, verbatim): "use the same account, continue using it ... As soon as you hit the limit, let me know.
// I'll ... reset the account for this." and "We just want the process to be built, the entire process in a very structured way."
// What it proves (PLAN 9, 10.2, C8): only the signed-in owner on the public listener resumes; the restarter gets only the panes of
// the stop record, never forced, whatever the body asks; the report is written to record.resume; a dry run changes nothing.
// LIM-T10 s1 local listener 403 (any x-desk-user); s2 public non-owner 403; s3 owner: record panes only, force false, record.resume
// LIM-T10 s4 dry run: dryRun passed on, record unchanged; s5 no such stop: refused, no restart; s6 bad dryRun type: refused.
// Seams (PLAN 10.2, C8): createLimits({ dir, exec, restarter, accounts, usageView, tickets, setTicket, now, scanMs, env }) from
// src/limits.mjs; createDeskServer(store, { limits }); restarter.restart({ panes, force, dryRun }) of src/sessions.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';

const PASS = 'made up words for a limits test';
const NOW = Date.parse('2026-12-24T18:00:00Z'); const H = 3600_000;
const LINE = "You've hit your Fable limit · resets Dec 25, 2:30pm (Asia/Kolkata). /model to switch models.";
const ID = 'LS-20261224-1759-7f3a';
const SWITCHED = { from: 'slotA', to: 'slotB', at: NOW - 60_000, door: 'desk', verified: true, problem: null };

// A stop record of PLAN 6 (v1) after step 4: the owner switched on the desk; one stopped session on pane %12.
function record(more = {}) {
  return { v: 1, id: ID, machine: 'qserver', state: 'switched', key: createHash('sha256').update('desk1224|usage-limit|model:Fable|Dec 25, 2:30pm').digest('hex'),
    kind: 'usage-limit', scope: 'model:Fable', detectedAt: NOW - 10 * 60_000, resetText: 'Dec 25, 2:30pm', resetTz: 'Asia/Kolkata', resetsAt: NOW + 15 * H,
    usage: { fiveHourPct: 97, weekPct: 64, fiveHourResetsAt: NOW + 2 * H, weekResetsAt: NOW + 100 * H, at: NOW - 70_000, note: null },
    account: { slot: 'slotA' },
    sessions: [{ session: 'desk1224', pane: '%12', dir: '~/code/my-ops/worktrees/desk1224-docs', branch: 'feature/t-0241-docs', head: '29641aa', dirty: 3, sessionId: null,
      paneCommand: 'claude', ticket: 'T-0241', line: LINE, agents: [{ id: 'a1b2', description: 'build T-0241: docs map' }], state: 'stopped', resume: null }],
    told: { at: NOW - 9 * 60_000, via: ['ticket', 'chat'], passes: 1 },
    gate: { codeHash: null, issuedAt: null, expiresAt: null, usedAt: null, door: 'desk', relayedBy: null },
    switch: SWITCHED, resume: null, log: [{ at: NOW - 10 * 60_000, step: 3, note: 'saved 1 session, 1 ticket' }, { at: NOW - 60_000, step: 4, note: 'switched slotA to slotB' }], ...more };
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

// Real store and server on port 0; the restarter, accounts, tmux and crontab are stubs of this file (no real pane is touched).
// The restarter scan knows two panes: %12 (in the record) and %13 (not in it).
async function rig(t, { rec = record(), held = () => null, results = null } = {}) {
  const top = mkdtempSync(join(tmpdir(), 'lim-t10-')); t.after(() => rmSync(top, { recursive: true, force: true }));
  const dir = join(top, 'limit-stops'); mkdirSync(dir, { mode: 0o700 });
  const file = join(dir, `${ID}.json`); if (rec) writeFileSync(file, JSON.stringify(rec, null, 2), { mode: 0o600 });
  const calls = { use: [], restart: [], exec: [] };
  const accounts = {
    list: () => ['slotA', 'slotB'].map((name) => ({ name, active: name === 'slotB', plan: 'max', email: null, addedAt: null, signedIn: true })),
    liveNow: async () => ({ verified: true, email: null, masked: null, plan: 'max', slot: 'slotB', checkedAt: new Date(NOW).toISOString(), problem: null, current: 'slotB' }),
    useVerified: async (name) => { calls.use.push(name); return { name, verified: true, live: { slot: name }, problem: null }; },
    use: async (name) => { calls.use.push(`unverified:${name}`); return { name }; },
  };
  const restarter = {
    scan: async () => ({ panes: [{ pane: '%12', session: 'desk1224', busy: false }, { pane: '%13', session: 'other', busy: false }] }),
    restart: async (o) => {
      calls.restart.push(o);
      if (results) return { sessions: o.panes.map((pane) => ({ pane, session: pane, result: results[pane] ?? 'restarted' })) };
      const panes = Array.isArray(o?.panes) ? o.panes : ['%12', '%13'];
      return { dryRun: o?.dryRun === true, counts: { restarted: panes.length, skipped_busy: 0, failed: 0 }, sessions: panes.map((pane) => ({ pane, session: pane === '%12' ? 'desk1224' : 'other', result: 'restarted' })) };
    },
  };
  const exec = async (cmd, args = []) => { calls.exec.push([cmd, ...args]); if (cmd === 'crontab') return { code: 0, stdout: '', stderr: '' }; if (cmd === 'tmux') return { code: 0, stdout: '', stderr: '' }; return { code: 127, stdout: '', stderr: 'not here' }; };
  const config = { users: ['owner1', 'guest1', 'manager'], owners: ['owner1'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {}, limits: { on: true, dir, scanMs: 30000 } };
  const store = openStore(':memory:', config); t.after(() => { try { store.close(); } catch { /* closed */ } });
  const passcodes = openPasscodes(join(top, 'passcodes.json')); for (const u of ['owner1', 'guest1']) passcodes.set(u, PASS);
  const limits = (await import('../src/limits.mjs')).createLimits({ dir, exec, restarter, accounts, env: {}, held,
    usageView: () => ({ now: NOW, limitPct: 91, accounts: [] }), tickets: () => store.list(), setTicket: () => {}, now: () => NOW, scanMs: 30000 });
  const local = await listen(t, createDeskServer(store, { limits }));
  const pub = await listen(t, createDeskServer(store, { publicMode: true, passcodes, limits }));
  const jar = {};
  const as = async (where, user, body, headers = {}) => {
    if (where === 'local') return call(local, 'POST', '/api/limits/resume', { headers: { 'x-desk-user': user, ...headers }, body });
    if (!jar[user]) { const l = await fetch(`${pub}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user, passcode: PASS }) }); assert.equal(l.status, 200, `sign-in of ${user}`); jar[user] = l.headers.get('set-cookie').split(';')[0]; }
    return call(pub, 'POST', '/api/limits/resume', { headers: { cookie: jar[user], origin: pub, ...headers }, body });
  };
  return { calls, as, bytes: () => readFileSync(file, 'utf8'), rec: () => JSON.parse(readFileSync(file, 'utf8')) };
}

test('LIM-T10 s1 the local listener refuses resume with 403, whatever x-desk-user says', async (t) => {
  const g = await rig(t); const before = g.bytes();
  for (const user of ['owner1', 'manager', 'guest1']) { const r = await g.as('local', user, { stop: ID }); assert.equal(r.status, 403, `${user}: ${r.text}`); }
  assert.deepEqual(g.calls.restart, [], 'no restart'); assert.equal(g.bytes(), before);
});

test('LIM-T10 s2 a signed-in person who is not an owner has no such route: 404 (T-0256)', async (t) => {
  const g = await rig(t); const before = g.bytes();
  const r = await g.as('public', 'guest1', { stop: ID }); assert.equal(r.status, 404, r.text);
  assert.deepEqual(g.calls.restart, []); assert.equal(g.bytes(), before);
});

test('LIM-T10 s3 the owner: the restarter gets only the record panes, never forced; the report goes into record.resume', async (t) => {
  const g = await rig(t);
  const r = await g.as('public', 'owner1', { stop: ID, panes: ['%13', '%99'], force: true });
  assert.equal(r.status, 200, r.text);
  assert.equal(g.calls.restart.length, 1, 'one restart call');
  const o = g.calls.restart[0];
  assert.deepEqual(o.panes, ['%12'], 'only the panes of the stop record, not the ones the body names');
  assert.equal(o.force, false, 'a busy pane is never forced from the desk');
  assert.notEqual(o.dryRun, true, 'a real run');
  assert.deepEqual(g.calls.use, [], 'resume never switches');
  const rec = g.rec();
  assert.ok(rec.resume && typeof rec.resume === 'object', 'record.resume is written');
  assert.equal(rec.resume.at, NOW);
  assert.ok(Array.isArray(rec.resume.results) && rec.resume.results.length === 1, 'one result per record session');
  assert.equal(rec.resume.results[0].pane, '%12'); assert.equal(rec.resume.results[0].session, 'desk1224');
  assert.equal(typeof rec.resume.results[0].result, 'string');
  assert.ok(['running', 'still_stopped', 'skipped_busy', 'manual', 'failed'].includes(rec.resume.results[0].result), rec.resume.results[0].result);
  assert.ok(!JSON.stringify(rec).includes('%13'), 'the other pane is in no part of the record');
});

test('LIM-T10 s4 a dry run passes dryRun on and changes nothing', async (t) => {
  const g = await rig(t); const before = g.bytes();
  const r = await g.as('public', 'owner1', { stop: ID, dryRun: true });
  assert.equal(r.status, 200, r.text);
  assert.equal(g.calls.restart.length, 1); assert.equal(g.calls.restart[0].dryRun, true); assert.deepEqual(g.calls.restart[0].panes, ['%12']); assert.equal(g.calls.restart[0].force, false);
  assert.equal(g.bytes(), before, 'a dry run writes nothing');
});

test('LIM-T10 s5 no such stop: refused, no restart', async (t) => {
  const g = await rig(t);
  const r = await g.as('public', 'owner1', { stop: 'LS-20261224-1759-0000' });
  assert.ok(r.status >= 400 && r.status < 500, `${r.status} ${r.text}`); assert.ok(['no_stop', 'not_found'].includes(r.json?.error), r.text);
  assert.equal(typeof r.json?.fix, 'string', 'a fix line');
  assert.deepEqual(g.calls.restart, []);
});

test('LIM-T10 s7 no switch and the reset time not passed: refused, no restart (PLAN 9)', async (t) => {
  const g = await rig(t, { rec: record({ state: 'told', switch: null, resetsAt: NOW + 15 * H }) }); const before = g.bytes();
  const r = await g.as('public', 'owner1', { stop: ID });
  assert.ok(r.status >= 400 && r.status < 500, `${r.status} ${r.text}`); assert.deepEqual(g.calls.restart, []); assert.equal(g.bytes(), before);
});

test('LIM-T10 s6 a bad body (no stop, dryRun not true or false, a path in stop) is refused, no restart', async (t) => {
  const g = await rig(t); const before = g.bytes();
  for (const body of [{}, { stop: ID, dryRun: 'yes' }, { stop: '../../x' }, '{broken']) {
    const r = await g.as('public', 'owner1', body); assert.ok(r.status >= 400 && r.status < 500, `${JSON.stringify(body)}: ${r.status} ${r.text}`);
  }
  assert.deepEqual(g.calls.restart, []); assert.equal(g.bytes(), before);
});

// ---- r5 review findings F1 and F4 ----
test('LIM-T10 s8 F1 an open handover: resume and its dry run answer 409 handover_open, no restart, record unchanged', async (t) => {
  const g = await rig(t, { held: () => 'H-20261224-231500-a1b2' }); const before = g.bytes();
  for (const body of [{ stop: ID }, { stop: ID, dryRun: true }]) {
    const r = await g.as('public', 'owner1', body); assert.equal(r.status, 409, r.text); assert.equal(r.json?.error, 'handover_open', r.text);
  }
  assert.deepEqual(g.calls.restart, []); assert.equal(g.bytes(), before);
});

test('LIM-T10 s9 F4 two panes, one back: state stays switched, a second Resume restarts only the pane that does not run yet', async (t) => {
  const two = record({ sessions: [record().sessions[0], { ...record().sessions[0], session: 'desk2', pane: '%14', ticket: null }] });
  const results = { '%14': 'failed' }; const g = await rig(t, { rec: two, results });
  const a = await g.as('public', 'owner1', { stop: ID }); assert.equal(a.status, 200, a.text);
  assert.notEqual(g.rec().state, 'resumed', 'one of two is not resumed');
  results['%14'] = 'restarted';
  const b = await g.as('public', 'owner1', { stop: ID }); assert.equal(b.status, 200, b.text);
  assert.deepEqual(g.calls.restart[1].panes, ['%14'], 'only the pane that did not run');
  assert.equal(g.rec().state, 'resumed', 'all running now');
});
