// ACS-T65 [sev:high] Dev Desk T-0431 part B: when a renewal is due: every 4 hours, never sooner after a switch, never past the end of the sign-in, one at a time, a tick never overlaps itself.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 dueOf on the rows of a real opener, with the clock given in: no lastOkAt = due; after a renewal not due for everyHours, then due; off, stopped and a sign-in that ended are never due.
// §2 (acceptance 2) three made-up days with a tick every 30 minutes and no person: every gap between two renewals is at least 4 hours, the count is right, the live one never renewed.
// §3 rest after leftLiveAt, never past the end, one at a time (busy), a tick never overlaps itself.
// Mutants that turn it red: the gap of everyHours dropped (§2); leftLiveAt not read (§3 rest); two renewals at once (§3 busy); a tick that starts before the last one ended (§3).
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DAY, HOUR, MIN, endProgram, hanging, ms, need, renewBox, started } from './helpers/renew-box.mjs';

const rowOf = (acc, name = 'b') => acc.list().find((r) => r.name === name);
const quiet = (e, acc, over = {}) => need('openRenewer')({ accounts: acc, cfg: e.cfg(over), log: () => {}, notice: () => {}, now: e.now, every: () => ({ unref() {} }) });

test('ACS-T65 §1 dueOf on real rows: the first time, after a renewal, off, stopped, ended', async (t) => {
  const e = await renewBox(t); const acc = e.renewer(); const cfg = e.cfg(); const due = need('dueOf');
  let d = due({ now: e.clock.t, row: rowOf(acc), cfg }); assert.equal(d.due, true, 'no lastOkAt: due'); assert.equal(typeof d.why, 'string');
  await acc.startRenewal('b'); await acc.settleRenewals({ wait: 30_000 }); const ok = ms(e.renewMeta('b').lastOkAt);
  for (const [after, want] of [[10 * MIN, false], [3 * HOUR, false], [4 * HOUR - 1000, false], [4 * HOUR, true], [9 * HOUR, true]]) { d = due({ now: ok + after, row: rowOf(acc), cfg }); assert.equal(d.due, want, `${after / MIN} minutes after`); if (!want) assert.equal(ms(d.nextAt), ok + 4 * HOUR, 'nextAt is when it is due'); }
  assert.equal(due({ now: ok + 9 * HOUR, row: rowOf(acc), cfg: e.cfg({ enabled: false }) }).due, false, 'off'); assert.equal(due({ now: ok + 9 * HOUR, row: rowOf(acc), cfg: e.cfg({ everyHours: 1 }) }).due, true, 'the setting is read');
  const live = due({ now: ok + 9 * HOUR, row: rowOf(acc, 'a'), cfg }); assert.equal(typeof live.due, 'boolean');
  e.plan('refuse'); for (const n of [1, 2, 3]) { e.clock.t = ok + (5 * n + 0) * HOUR + n * HOUR; await acc.startRenewal('b'); await acc.settleRenewals({ wait: 30_000 }); } assert.equal(e.renewMeta('b').stopped, 'failed'); assert.equal(due({ now: e.clock.t + 99 * HOUR, row: rowOf(acc), cfg }).due, false, 'stopped');
  const g = await renewBox(t); g.save('b', 'tok-b-slot', { refreshTokenExpiresAt: Date.now() - DAY }); const end = g.renewer(); assert.equal(due({ now: g.clock.t, row: rowOf(end), cfg: g.cfg() }).due, false, 'the sign-in ended'); assert.equal((await end.startRenewal('b')).code, 'ended'); assert.equal(g.runs(), 0);
});

test('ACS-T65 §2 three days with a tick every 30 minutes: the gaps, the count, and the live one is never renewed', async (t) => {
  const e = await renewBox(t); const acc = e.renewer(); const tick = quiet(e, acc); const oks = new Set(); const seenAt = [];
  for (let step = 0; step <= 144; step += 1) {
    await tick.tick(); await e.noProgram(); const ok = e.renewMeta('b')?.lastOkAt; if (ok && !oks.has(String(ok))) { oks.add(String(ok)); seenAt.push(ms(ok)); } e.clock.t += 30 * MIN;
  }
  await tick.tick(); assert.ok(seenAt.length >= 12 && seenAt.length <= 19, `${seenAt.length} renewals in 72 hours`); for (let i = 1; i < seenAt.length; i += 1) assert.ok(seenAt[i] - seenAt[i - 1] >= 4 * HOUR, `gap ${i}: ${(seenAt[i] - seenAt[i - 1]) / MIN} minutes`);
  assert.equal(e.renewMeta('a')?.lastOkAt ?? null, null, 'a is live: never renewed'); assert.equal(e.rmark('a'), null); assert.equal(e.renewMeta('b').fails, 0); assert.deepEqual(e.rfiles(), []);
  const dry = await e.acc.probeSlot('b'); assert.equal(dry.verified, true, 'after three days b still works'); assert.equal((await e.acc.useVerified('b')).verified, true);
});

test('ACS-T65 §3 rest after a switch, never past the end, one at a time, a tick that does not overlap', async (t) => {
  const e = await renewBox(t, { names: ['a', 'b', 'c'] }); await e.acc.useVerified('b'); const acc = e.renewer(); assert.equal((await acc.startRenewal('a')).code, 'rest', 'a left the live place just now'); assert.equal(rowOf(acc, 'a').renew.state, 'rest');
  e.clock.t += 29 * MIN; assert.equal((await acc.startRenewal('a')).code, 'rest'); e.clock.t += 2 * MIN; assert.ok(started(await acc.startRenewal('a')), 'after 30 minutes'); assert.equal((await e.renewer().startRenewal('c')).code, 'busy', 'one at a time'); await acc.settleRenewals({ wait: 30_000 });
  const f = await renewBox(t, { names: ['a', 'b', 'c'] }); f.plan('hang'); const g = f.renewer(); await hanging(f, g, 'b'); t.after(() => endProgram(f)); let runs = 0; const real = g.settleRenewals; g.settleRenewals = async (...a) => { runs += 1; await new Promise((r) => setTimeout(r, 300)); return real(...a); }; const tick = quiet(f, g);
  const both = await Promise.all([tick.tick(), tick.tick(), tick.tick()]); assert.equal(runs, 1, 'a tick does not start while the last one runs'); assert.equal(both.length, 3); assert.equal(f.runs(), 1, 'no second program');
});
