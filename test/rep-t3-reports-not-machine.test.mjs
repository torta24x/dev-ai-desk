// REP-T3 [sev:high] Dev Desk T-0205: reports.json in the inbox is a list of reports, never a machine.
// Owner words (2026-12-22, verbatim): "add thsi URL to dev desk , with other report based cron jobn URL in repot section on dev desk"
// REP-T3 s1 readInbox passes over reports.json without a warning; a backfill file of that name is refused and kept.
// REP-T3 s2 inboxMachines does not list it. s3 nor does the Machines page, also when the config names it.
// REP-T3 s4 no token may be set for it and the inbox door answers 404.
// REP-T3 s5 the reserved name and the file name cannot drift apart. s6 the other machines read as before (guard).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as C from '../src/collector.mjs';
import { openInbox } from '../src/inbox-api.mjs';
import { openSystem } from '../src/system-api.mjs';

const NOW = Date.now();
const MAC = { machine: 'mac', at: NOW, agents: [{ id: 'a1', session: 'a1', parent: null, kind: 'lead', project: 'demo', model: 'claude-opus-5-6', title: 'A made-up task', state: 'active', started: NOW - 1000, last: NOW }] };
// The second shape also holds an agents list, so only the name can keep it out.
const REPORTS = { reports: [{ id: 'a', name: 'A' }] }; const LIKE_A_MACHINE = { ...REPORTS, agents: [{ ...MAC.agents[0], id: 'r1', session: 'r1' }] };
function inbox(t, files) { const dir = mkdtempSync(join(tmpdir(), 'rep-t3-')); t.after(() => rmSync(dir, { recursive: true, force: true })); for (const [n, v] of Object.entries(files)) writeFileSync(join(dir, n), JSON.stringify(v)); return dir; }

test('REP-T3 s1 readInbox passes over reports.json: no rows, no warning, not consumed', (t) => {
  for (const reports of [REPORTS, LIKE_A_MACHINE]) {
    const got = C.readInbox(inbox(t, { 'mac.json': MAC, 'reports.json': reports }), NOW);
    assert.deepEqual(got.agents.map((a) => a.id), ['mac-a1']); assert.deepEqual(got.warnings, []); assert.deepEqual(got.consumed, []);
  }
});

test('REP-T3 s1 a backfill file named reports is refused with a warning and stays', (t) => {
  const f = 'reports.bf-20261222-1.json'; const dir = inbox(t, { 'mac.json': MAC, 'mac.bf-20261222-1.json': MAC, [f]: LIKE_A_MACHINE }); const got = C.readInbox(dir, NOW);
  assert.deepEqual(got.consumed, [join(dir, 'mac.bf-20261222-1.json')], 'the name shape is a real backfill name'); assert.ok(got.agents.every((a) => a.id === 'mac-a1'));
  assert.equal(got.warnings.length, 1); assert.match(got.warnings[0], /reports\.bf-.*not a machine name/); assert.ok(existsSync(join(dir, f)));
});

test('REP-T3 s2 inboxMachines lists the Mac only', (t) => {
  assert.deepEqual(C.inboxMachines(inbox(t, { 'mac.json': MAC, 'reports.json': REPORTS }), NOW).map((m) => m.name), ['mac']);
});

test('REP-T3 s3 the Machines page never shows it, also when the config names it', (t) => {
  const files = { 'mac.json': MAC, 'reports.json': REPORTS }; const view = (dir, machines) => openSystem({ config: { system: { name: 'qs1', ...(machines ? { machines } : {}) } }, inboxDir: dir, now: () => NOW, sampler: { sample: async () => ({ at: NOW }) }, setTimer: () => ({}), clearTimer: () => {} }).view().machines;
  const plain = inbox(t, { 'mac.json': MAC }); const both = inbox(t, files); const mac = (list) => { const { at, seenAt, ...rest } = list.find((m) => m.name === 'mac'); return rest; };
  for (const machines of [undefined, ['mac', 'reports']]) { const got = view(both, machines); assert.deepEqual(got.map((m) => m.name), ['qs1', 'mac'], String(machines)); assert.deepEqual(mac(got), mac(view(plain, ['mac']))); }
});

test('REP-T3 s4 no token can be set for it and the door answers 404', async (t) => {
  const dir = inbox(t, {}); const hash = 'ab'.repeat(32);
  assert.throws(() => openInbox({ dir, hashes: { reports: hash } }), /reports is reserved/); assert.throws(() => openInbox({ dir, hashes: { mac: hash }, old: { local: null, reporter: 'mac' } }), /reserved/, 'the older names stay reserved');
  assert.deepEqual(await openInbox({ dir, hashes: { 'other-box': hash } }).handle({ method: 'POST', headers: {} }, 'reports'), { status: 404, error: 'not_found' }); assert.deepEqual(readdirSync(dir), []);
});

test('REP-T3 s5 the reserved name is the name of the reports file', async () => {
  const R = await import('../src/reports.mjs').catch(() => null); assert.ok(R, 'src/reports.mjs exists and loads');
  assert.ok(C.NOT_MACHINES?.has(R.REPORTS_FILE.replace(/\.json$/, ''))); assert.match(R.REPORTS_FILE, /\.json$/); assert.ok(!C.NOT_MACHINES.has('mac'));
});

test('REP-T3 s6 guard: other machines read as before', (t) => {
  const got = C.readInbox(inbox(t, { 'mac.json': MAC, 'reports-2.json': { ...MAC, machine: 'reports-2' } }), NOW);
  assert.deepEqual(got.agents.map((a) => [a.id, a.machine, a.name, a.state]), [['mac-a1', 'mac', 'A made-up task', 'active'], ['reports-2-a1', 'reports-2', 'A made-up task', 'active']]);
});
