// ACS-T60 [sev:critical] Dev Desk T-0431 part B: a renewal that goes wrong loses nothing, says a code, and tries again later, never sooner than the backoff.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 (acceptance 9) each case as C4 and C5: unchanged, limit after a good renewal (renewed), no profile answer (renewed_unverified), another account (kept once, slot untouched, stopped), a cut copy.
// §2 a program that does not end: the look at the copy comes before the signal (a copy that is new is filed as renewed, else timeout).
// §3 backoff 15, 30, 60 minutes, not due before it; stopped at 3; fails and lastOkAt survive a later switch.
// §4 a full disk at S2 (disk, nothing left) and at F4 (mark and folder stay, the next settle files it, one history copy).
// Mutants that turn it red: F0 order swapped (§1 unchanged and other account); the signal before the look (§2); the folder removed before F4 (§4); backoff of 15 always (§3).
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bytes, tokenHash, tokenIn } from './helpers/accounts-two-box.mjs';
import { FILE_ONLY, HOUR, MIN, desk, endProgram, hanging, ms, renewBox, started } from './helpers/renew-box.mjs';

const settle = async (acc) => (await acc.settleRenewals({ wait: 30_000 })).map((x) => x.code);
async function once(e, acc, mode, more = {}) { e.plan(mode, more); const r = await acc.startRenewal('b'); assert.ok(started(r), `${mode}: ${JSON.stringify(r)}`); return settle(acc); }

test('ACS-T60 §1 the program changes nothing: unchanged, the slot never written, one failure counted', async (t) => {
  const e = await renewBox(t); const acc = e.renewer(); const was = bytes(e.slot('b')); const before = e.tokens();
  assert.deepEqual(await once(e, acc, 'refuse'), ['unchanged']); assert.equal(bytes(e.slot('b')), was); assert.deepEqual(e.history('b'), []); assert.deepEqual(e.rfiles(), []); assert.deepEqual(e.lost(before), []);
  const m = e.renewMeta('b'); assert.equal(m.fails, 1); assert.ok(!m.stopped); assert.equal(ms(m.nextAt), e.clock.t + 15 * MIN);
});

test('ACS-T60 §1 the limit comes after a good renewal: the program ends with 1 and the copy is new, so it is renewed', async (t) => {
  const e = await renewBox(t); const acc = e.renewer(); assert.deepEqual(await once(e, acc, 'limit'), ['renewed']); assert.equal(tokenIn(e.slot('b')), 'tok-b-r1'); assert.deepEqual(e.past('b'), ['tok-b-slot']); assert.equal(e.renewMeta('b').fails, 0);
});

test('ACS-T60 §1 Anthropic gives no answer for the new copy: renewed_unverified, filed with a mark', async (t) => {
  const e = await renewBox(t); const acc = e.renewer(); assert.deepEqual(await once(e, acc, 'ok', { access: 'tok-down-r1', refresh: 'ref-down-r1' }), ['renewed_unverified']);
  assert.equal(tokenIn(e.slot('b')), 'tok-down-r1'); assert.deepEqual(e.past('b'), ['tok-b-slot']); assert.equal(e.meta('b').unverified, true); assert.equal(e.meta('b').token, tokenHash('tok-down-r1')); assert.ok(e.renewMeta('b').lastOkAt);
});

test('ACS-T60 §1 the copy is another account: kept once as before-desk-, the slot untouched, stopped', async (t) => {
  const e = await renewBox(t); const acc = e.renewer(); const was = bytes(e.slot('b')); const before = e.tokens(); assert.deepEqual(await once(e, acc, 'other'), ['other_account']);
  assert.equal(bytes(e.slot('b')), was, 'the slot of b is not written'); assert.deepEqual(e.history('b'), []); assert.equal(e.kept().length, 1); assert.equal(tokenIn(e.slot(e.kept()[0])), 'tok-c-other'); assert.deepEqual(e.rfiles(), []); assert.deepEqual(e.lost(before), []);
  assert.equal(e.renewMeta('b').stopped, 'other_account'); assert.equal((await acc.startRenewal('b')).code, 'stopped'); assert.deepEqual(e.shown(acc), ['a', 'b'], 'no name is added');
});

test('ACS-T60 §1 a cut copy: copy_cut, the slot never written, a failure counted', async (t) => {
  const e = await renewBox(t); const acc = e.renewer(); const was = bytes(e.slot('b')); assert.deepEqual(await once(e, acc, 'cut'), ['copy_cut']); assert.equal(bytes(e.slot('b')), was); assert.deepEqual(e.history('b'), []); assert.deepEqual(e.rfiles(), []); assert.equal(e.renewMeta('b').fails, 1);
});

test('ACS-T60 §2 a program that does not end: overdue, the copy is looked at first', async (t) => {
  const e = await renewBox(t); const acc = e.renewer(); await hanging(e, acc); t.after(() => endProgram(e)); assert.deepEqual(await acc.settleRenewals({ wait: 0 }), [], 'not overdue: renewing'); assert.equal(e.programs().length, 1);
  e.clock.t += 121_000; const done = await acc.settleRenewals({ wait: 0 }); assert.deepEqual(done.map((x) => [x.name, x.code]), [['b', 'timeout']]); await e.noProgram(); assert.deepEqual(e.rfiles(), []); assert.equal(tokenIn(e.slot('b')), 'tok-b-slot');
  const f = await renewBox(t); const again = f.renewer(); await hanging(f, again, 'b', { renewFirst: true }); f.clock.t += 121_000; const late = await again.settleRenewals({ wait: 0 });
  assert.deepEqual(late.map((x) => [x.name, x.code]), [['b', 'renewed']], 'the copy is new: it is filed, not counted as a timeout'); await f.noProgram(); assert.equal(tokenIn(f.slot('b')), 'tok-b-r1'); assert.deepEqual(f.past('b'), ['tok-b-slot']); assert.equal(f.renewMeta('b').fails, 0);
});

test('ACS-T60 §3 backoff 15, 30, 60 minutes; not due before it; stopped at 3; fails and lastOkAt survive a later switch', async (t) => {
  const e = await renewBox(t); const acc = e.renewer(); assert.deepEqual(await once(e, acc, 'ok'), ['renewed']); const ok = e.renewMeta('b').lastOkAt; assert.ok(ok);
  e.clock.t += 5 * HOUR; for (const [fails, wait] of [[1, 15], [2, 30], [3, 60]]) {
    const at = e.clock.t; assert.deepEqual(await once(e, acc, 'refuse'), ['unchanged']); const m = e.renewMeta('b'); assert.equal(m.fails, fails); assert.equal(e.renewMeta('b').lastOkAt, ok);
    if (fails < 3) { assert.equal(ms(m.nextAt), at + wait * MIN, `after ${fails}: next try in ${wait} minutes`); assert.equal((await acc.startRenewal('b')).code, 'not_due'); e.clock.t = at + wait * MIN - 1000; assert.equal((await acc.startRenewal('b')).code, 'not_due'); e.clock.t = at + wait * MIN + 1000; }
    else assert.equal(m.stopped, 'failed');
  }
  e.clock.t += 2 * HOUR; assert.equal((await acc.startRenewal('b')).code, 'stopped'); e.clock.t += 24 * HOUR; assert.equal((await acc.startRenewal('b')).code, 'stopped', 'stopped stays until somebody signs in again'); assert.deepEqual(e.rfiles(), []);
  await e.acc.useVerified('b'); await e.acc.useVerified('a'); const m = e.renewMeta('b'); assert.deepEqual([m.fails, m.stopped, m.lastOkAt], [3, 'failed', ok], 'a switch only adds leftLiveAt'); assert.ok(m.leftLiveAt);
});

test('ACS-T60 §4 a full disk at S2: code disk, nothing left, no program', async (t) => {
  const e = await renewBox(t); const end = await desk(t, e, `tell({ start: await acc.startRenewal('b') });`, { space: true }).end; assert.equal(end.lines.find((l) => l.start)?.start.code, 'disk', end.text); assert.deepEqual(e.rfiles(), []); assert.equal(e.runs(), 0); assert.equal(tokenIn(e.slot('b')), 'tok-b-slot');
});

test('ACS-T60 §4 a full disk at F4: mark and folder stay, the next settle files it, one history copy', async (t) => {
  const e = await renewBox(t); e.plan('ok'); const before = e.tokens(); const first = await desk(t, e, `tell({ start: await acc.startRenewal('b') }); let code = null; try { await acc.settleRenewals({ wait: 30000 }); } catch (x) { code = x.code ?? 'error'; } tell({ settled: true, code });`, { failRename: '/b.json' }).end;
  assert.ok(first.lines.some((l) => l.settled), first.text); assert.equal(tokenIn(e.slot('b')), 'tok-b-slot', 'the slot is as it was'); assert.ok(e.rfiles().some((f) => f.endsWith('b.mark')) && e.rfiles().some((f) => f.startsWith('b/')), `mark and folder stay: ${e.rfiles()}`);
  const next = await desk(t, e, FILE_ONLY).end; assert.deepEqual(next.lines.find((l) => l.settle)?.settle.map((x) => x.code), ['renewed'], next.text); assert.equal(tokenIn(e.slot('b')), 'tok-b-r1'); assert.deepEqual(e.past('b'), ['tok-b-slot'], 'one copy, not two'); assert.deepEqual(e.rfiles(), []); assert.deepEqual(e.lost(before), []);
});
