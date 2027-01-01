// A made-up run for the parts of the handover that meet a renewal (HND-T98, HND-T99): the run object r that handover-rest.mjs and handover-signin.mjs take,
// with made-up accounts, a clock that the nap moves, and a log of what the engine did. Nothing real is read or signalled. A helper, never a test.
import './no-real-home.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { STEPS } from '../../src/handover-contract.mjs';
import assert from 'node:assert/strict';

const RENEW_PID = 4_242_001, OTHER_PID = 4_242_002;
export { RENEW_PID, OTHER_PID };
export function world(t, { left, renewals = () => [{ name: 'beta', pids: [RENEW_PID], since: new Date().toISOString() }], useVerified = async () => ({ verified: true }), probeSlot = async () => ({ verified: true, minutesLeft: 300, signInEndsAt: null, code: null }) }) {
  const dir = mkdtempSync(join(tmpdir(), 'hnd-t98-')); t.after(() => rmSync(dir, { recursive: true, force: true })); let now = 0; const log = []; let liveTo = false;
  const accounts = { probeSlot: async (n) => { log.push(['probe', n]); return probeSlot(n); }, renewals, startRenewal: async () => assert.fail('the engine never starts a renewal'), settleRenewals: async (o) => { log.push(['settle', o ?? null]); return []; }, liveIs: (n) => (n === 'beta' ? liveTo : true),
    useVerified: async (...a) => { log.push(['useVerified']); const r = await useVerified(...a); liveTo = true; return r; }, use: async () => assert.fail('no way back was wanted'), saveLive: async () => assert.fail('nothing to save'), liveNow: async () => ({ verified: true, slot: 'beta', problem: null }) };
  const r = { accounts, box: { now: () => now, exec: async () => ({ code: 1, stdout: '', stderr: '' }), procDir: join(dir, 'proc'), claudeDir: dir }, config: { strayWaitMin: 2, pollSec: 5 }, sessions: [], from: () => 'alpha', to: () => 'beta',
    tools: { park: { zeroClaude: async () => { const l = left(now); return { none: l.length === 0, left: l }; } } }, goOn: () => log.push(['goOn']), wait: (code, names) => log.push(['wait', code, names ?? null]), nap: async () => { now += 5000; }, state: (s) => log.push(['state', s]),
    effect: async (step, s, probe, run) => { assert.equal(step, STEPS.SWAP); if ((await probe()) !== 'done') await run(); }, last: () => undefined, line: () => {}, row: () => ({}), keep: () => {}, check: (...a) => log.push(['check', ...a]), facts: () => ({ go: true }) };
  return { r, log, now: () => now };
}
export const sent = []; const realKill = process.kill;
export const noSignals = (t) => { sent.length = 0; process.kill = (pid, sig) => { sent.push([pid, sig]); if (pid === RENEW_PID || pid === OTHER_PID) return true; return realKill(pid, sig); }; t.after(() => { process.kill = realKill; }); };
export const lefts = (...pids) => pids.map((pid) => ({ pid, parent: 'made-up' }));

