// SYS-T17 [sev:high] Dev Desk T-0171 TW2: the Refresh round trip, desk + Mac reporter + real sh, in one tmp inbox.
// Owner words (2026-12-21): "use public ip only for qserver information transmission, make this as a service on mac to check and send
// at lower frequency lets say 1 min with manual refresh option on dev desk, also make the qserver and mac system information 50% smaller
// in height and 30% by width to accommodate account usage information to the right"
// Contract: t0171-plan-r1.md 4.1, 4.2 + t0171-check-r1.md A2, A3 and prompts 1, 2.
// The desk is openSystem on a tmp inbox with the REAL clock (the stamp is compared with real file mtimes). The reporter is
// runLoops; its ssh runs each command under real sh on this box (no network); only the reporter's clock and sleep are faked.
// SYS-T17 a  refresh('mac') between two reporter ticks: the next tick (10 s) pushes mac.sys; the row's refresh key clears.
// SYS-T17 b  a stamp written between two ticks is served by the next tick, once: 3 more checks push nothing; served = the stamp.
// SYS-T17 c  no stamp: one push at start, checks every 10 s with empty input, the next push at 60 s; no refresh key on the row.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import * as R from '../src/mac-reporter.mjs';
import { openSystem } from '../src/system-api.mjs';

const START = Date.parse('2026-12-21T10:00:00Z'); // the reporter's fake clock only
const S = 1000;
const top = (n) => Array.from({ length: n }, (_, i) => ({ pid: i + 1, cpu: 40 - i, mem: 1, cmd: `proc${i}` }));
// Kernel file times use a coarse clock (a few ms behind Date.now): a short real pause keeps "stamp, then push" in that order
// on disk, as the seconds of a real ssh round trip do.
const pause = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const flush = async () => { for (let i = 0; i < 100; i++) await new Promise((r) => setImmediate(r)); };

function fakeClock(start) {
  let t = start; const timers = [];
  return {
    now: () => t,
    sleep: (ms, signal) => new Promise((resolve) => {
      if (signal?.aborted) { resolve(); return; }
      const tm = { at: t + Math.max(0, Number(ms) || 0), r: resolve };
      timers.push(tm);
      signal?.addEventListener('abort', () => { const i = timers.indexOf(tm); if (i >= 0) timers.splice(i, 1); resolve(); }, { once: true });
    }),
    async advance(ms) {
      const end = t + ms;
      await flush();
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        if (!timers.length || timers[0].at > end) break;
        const next = timers.shift(); t = next.at; next.r(); await flush();
      }
      t = end; await flush();
    },
  };
}

function roundTrip() {
  const root = mkdtempSync(join(tmpdir(), 'sys-t17-'));
  const inbox = join(root, 'inbox'); mkdirSync(inbox);
  const clock = fakeClock(START);
  const calls = [];
  // The desk side of ssh: the reporter's own command text, run by sh in the tmp folder, stdin = the payload.
  const ssh = (command, { input = '' } = {}) => {
    const r = spawnSync('sh', ['-c', command], { cwd: root, input, encoding: 'utf8' });
    calls.push({ command, input, at: clock.now() });
    return Promise.resolve({ err: r.status === 0 ? null : `sh exit ${r.status}: ${String(r.stderr).trim()}`, out: String(r.stdout ?? '').slice(0, 256) });
  };
  const sampler = { sample: async () => ({ at: clock.now(), cpu: 7.5, cores: 4, mem: { used: 1e9, total: 8e9 }, load: [0.5, 0.6, 0.7], top: top(3) }) };
  const desk = openSystem({ config: { system: { name: 'qs1', refreshMs: 10000, staleMs: 90000, sysStaleMs: 150000, refreshWaitMs: 45000, machines: ['mac'] } },
    inboxDir: inbox, sampler: { sample: async () => null } }); // real Date.now
  const logs = [];
  const handle = R.runLoops({ ssh, now: clock.now, sleep: clock.sleep, sampler, snapshot: async () => ({ machine: 'mac', at: clock.now(), agents: [] }),
    readUsage: async () => [], log: (...m) => logs.push(m.join(' ')),
    opts: { machine: 'mac', host: 'h', inbox, every: 60_000, sysEvery: 10_000, sysPush: 60_000, flowFile: null, projectsDir: root, tasksDir: root } });
  const sysPushes = () => calls.filter((c) => c.command.includes('/mac.sys.part'));
  const checks = () => calls.filter((c) => !c.command.includes('cat >') && c.command.includes('refresh-mac'));
  const mac = () => desk.view().machines.find((m) => m.name === 'mac');
  return { root, inbox, clock, calls, desk, handle, logs, sysPushes, checks, mac, stop: () => handle.stop() };
}

// ---------- a ----------
test('SYS-T17 a refresh("mac") then one reporter tick: mac.sys lands and the row leaves pending', async (t) => {
  const r = roundTrip(); t.after(r.stop);
  await r.clock.advance(0);
  assert.equal(r.sysPushes().length, 1, 'the first .sys push goes at start');
  assert.equal(existsSync(join(r.inbox, 'mac.sys')), true);
  await pause();
  await r.desk.refresh('mac');
  const askedAt = Number(readFileSync(join(r.inbox, 'refresh-mac'), 'utf8').trim());
  assert.ok(Number.isFinite(askedAt) && Math.abs(askedAt - Date.now()) < 5000, 'stamp = the desk real clock in ms');
  assert.deepEqual(r.mac().refresh, { askedAt, pending: true, timedOut: false }, 'waiting for Mac');
  await pause();
  await r.clock.advance(10 * S);
  assert.equal(r.sysPushes().length, 2, 'the 10 s check saw the stamp and pushed at once');
  const pushCmd = r.sysPushes()[1].command;
  assert.ok(pushCmd.indexOf('refresh-mac') < pushCmd.indexOf('cat >'), 'the push reads the stamp before it writes');
  const m = r.mac();
  assert.equal('refresh' in m, false, 'answered: no refresh key');
  assert.equal(m.state, 'live');
  assert.equal(m.cpu, 7.5, 'the pushed numbers show');
});

// ---------- b ----------
test('SYS-T17 b a stamp written between two ticks is served by the next tick, once', async (t) => {
  const r = roundTrip(); t.after(r.stop);
  await r.clock.advance(0);
  await r.clock.advance(10 * S); // tick 1: a check, nothing to serve
  assert.equal(r.sysPushes().length, 1);
  assert.equal(r.checks().length, 1);
  await pause();
  await r.desk.refresh('mac');
  const askedAt = Number(readFileSync(join(r.inbox, 'refresh-mac'), 'utf8').trim());
  await pause();
  await r.clock.advance(10 * S); // tick 2 serves it
  assert.equal(r.sysPushes().length, 2);
  assert.equal(r.handle.state().served, askedAt, 'served = the stamp');
  await r.clock.advance(30 * S); // ticks 3, 4, 5: the same stamp never pushes again
  assert.equal(r.sysPushes().length, 2, 'served once');
  assert.equal(r.checks().length, 5, 'checks went on every 10 s (ticks 1 to 5)');
  for (const c of r.checks()) assert.equal(c.input, '', 'a check carries no payload');
  assert.equal('refresh' in r.mac(), false);
});

// ---------- c ----------
test('SYS-T17 c no stamp: one push at start, checks every 10 s, the next push at 60 s; no refresh key on the row', async (t) => {
  const r = roundTrip(); t.after(r.stop);
  await r.clock.advance(0);
  assert.equal(r.sysPushes().length, 1);
  await r.clock.advance(50 * S);
  assert.equal(r.sysPushes().length, 1, 'no push between 0 and 50 s');
  assert.equal(r.checks().length, 5, 'one check per 10 s');
  for (const c of r.checks()) assert.equal(c.input, '', 'a check carries no payload');
  await r.clock.advance(10 * S);
  assert.equal(r.sysPushes().length, 2, 'the 60 s push');
  assert.equal(r.sysPushes()[1].at - r.sysPushes()[0].at, 60 * S);
  assert.equal(existsSync(join(r.inbox, 'refresh-mac')), false);
  const m = r.mac();
  assert.equal('refresh' in m, false);
  assert.equal(m.state, 'live');
  assert.equal(r.logs.some((l) => /failed/.test(l)), false, r.logs.join('\n'));
});
