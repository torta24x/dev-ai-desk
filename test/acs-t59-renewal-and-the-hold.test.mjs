// ACS-T59 [sev:critical] Dev Desk T-0431 part B: nothing is renewed while a handover holds the machine, while nobody knows who is live, or while an old session runs.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 (acceptance 4) HOLD there = held; HOLD written after the mark (between S1 and S4) = held, folder and mark gone; nothing is left on the disk and no program ran.
// §2 live unknown (no live file, an answer of 500, a live file with no sign-in) or nobody signed in = live; old sessions = old_sessions, asked with the time of the last switch.
// §3 an opener with no starter never starts and never signals an overdue program. §4 a mark with pid null is in renewals() with pids [].
// Mutants that turn it red: S4 left out (§1 second case); the look at held() left out (§1 first); live unknown read as "another account" (§2); a signal from an opener with no starter (§3).
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { aliveOf, clean, desk, endProgram, hanging, ms, renewBox } from './helpers/renew-box.mjs';
import { cred } from './helpers/accounts-two-box.mjs';

const nothing = (e) => { assert.deepEqual(e.rfiles(), [], 'nothing is left on the disk'); assert.equal(e.runs(), 0, 'no program ran'); };

test('ACS-T59 §1 HOLD there = held; HOLD written between S1 and S4 = held, with folder and mark gone', async (t) => {
  const e = await renewBox(t); e.held = 'H-20270101-020000-a1b2'; const acc = e.renewer(); assert.equal((await acc.startRenewal('b')).code, 'held'); nothing(e);
  const late = await renewBox(t); const open = late.renewer({}, { held: () => (existsSync(late.rdir) && late.rfiles().some((f) => f.endsWith('.mark')) ? 'H-20270101-020000-a1b2' : null) });
  assert.equal((await open.startRenewal('b')).code, 'held', 'the mark was written, then HOLD was seen'); nothing(late); assert.equal(open.renewals().length, 0);
});

test('ACS-T59 §2 nobody signed in, or the live one is not known: live, and nothing started', async (t) => {
  for (const [what, change] of [['no live file', (e) => rmSync(e.live)], ['an answer of 500', (e) => e.putLive(cred('tok-down-x'))], ['a live file with no sign-in', (e) => e.putLive('{}')], ['a live file that is cut', (e) => e.putLive('{"claudeAiOauth":{"accessToken":"tok-a-li')]]) {
    const e = await renewBox(t); change(e); const acc = e.renewer(); assert.equal((await acc.startRenewal('b')).code, 'live', what); nothing(e);
  }
});

test('ACS-T59 §2 an old session: old_sessions, asked with the time of the last switch, or of .current when there was none', async (t) => {
  const e = await renewBox(t); e.old = 2; const acc = e.renewer(); assert.equal((await acc.startRenewal('b')).code, 'old_sessions'); nothing(e); assert.ok(e.oldCalls.length >= 1);
  assert.ok(Math.abs(e.oldCalls[0][0] - statSync(join(e.slots, '.current')).mtimeMs) <= 1000, `asked since ${e.oldCalls[0][0]}`);
  e.old = null; e.oldCalls.length = 0; assert.equal((await acc.startRenewal('b')).code, 'old_sessions', 'cannot tell = not started'); nothing(e);
  const t0 = Date.now(); await e.acc.useVerified('b'); await e.acc.useVerified('a'); e.oldCalls.length = 0; e.old = 1; e.clock.t += 6 * 3_600_000; await acc.startRenewal('b');
  assert.ok(e.oldCalls.length >= 1 && Math.abs(e.oldCalls[0][0] - ms(e.renewMeta('b').leftLiveAt)) <= 1000 && e.oldCalls[0][0] >= t0 - 2000, `asked since ${e.oldCalls[0]?.[0]}, left at ${e.renewMeta('b').leftLiveAt}`); nothing(e);
});

test('ACS-T59 §3 an opener with no starter never starts, and never signals an overdue program', async (t) => {
  const e = await renewBox(t); const bare = e.open({ renew: e.cfg(), held: () => null, oldClaudes: async () => 0, now: e.now }); assert.equal((await bare.startRenewal('b')).code, 'off'); nothing(e);
  const starter = e.renewer(); await hanging(e, starter); t.after(() => endProgram(e)); const pid = e.programs()[0]; const mark = JSON.stringify(e.rmark('b'));
  const later = e.open({ renew: e.cfg(), held: () => null, oldClaudes: async () => 0, now: () => e.clock.t + 3_600_000 }); const done = await later.settleRenewals({ wait: 0 });
  assert.deepEqual(done.filter((x) => x.name === 'b'), [], 'it is still renewing'); assert.ok(aliveOf(pid), 'not signalled'); assert.equal(JSON.stringify(e.rmark('b')), mark, 'the mark is as it was'); assert.deepEqual(later.renewals().map((r) => r.name), ['b']);
  await assert.rejects(later.useVerified('b'), { code: 'renewing' }); assert.ok(aliveOf(pid));
});

test('ACS-T59 §4 a mark with pid null is in renewals() with no pids, and a start with no program behind it is still renewing', async (t) => {
  const { spawnAt } = await clean(t); const e = await renewBox(t); e.plan('ok'); const end = await desk(t, e, `tell({ start: await acc.startRenewal('b') });`, { die: spawnAt }).end; assert.equal(end.signal, 'SIGKILL', end.text);
  assert.equal(e.rmark('b').pid, null); assert.equal(e.runs(), 0, 'no program was started'); const acc = e.renewer(); const list = acc.renewals(); assert.deepEqual(list.map((r) => [r.name, r.pids]), [['b', []]]); assert.ok(list[0].since !== undefined);
  await assert.rejects(acc.useVerified('b'), { code: 'renewing' }); assert.equal((await e.renewer().startRenewal('b')).code, 'busy', 'one mark, one at a time');
});
