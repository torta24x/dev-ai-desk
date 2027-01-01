// ACS-T57 [sev:critical] Dev Desk T-0431 part B: a saved sign-in that is not live is renewed on time, and the live one is never written or renewed.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 (acceptance 1) a renewal of b: slot new, old sign-in once in history, the live file and .current equal byte for byte and not written; meta holds dates and counts only.
// §2 (acceptance 3) after a switch the roles change: leftLiveAt is written also by an opener with no renewal, and the other fields of renew stay.
// §3 (acceptance 3) the live one is never renewed: by mark, by ids (two names of one account), with no .current, and a twin slot blocks both names.
// §4 `.renew` is never a name: not in list(), not in allNames(), also while a mark and its folder are there.
// Mutants that turn it red: the slot written before the history copy is kept (§1 history); the live file written by the renewal (§1 bytes); no look at ids for the live one (§3); .renew read as a slot (§4).
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { bytes, tokenHash, tokenIn } from './helpers/accounts-two-box.mjs';
import { HOUR, endProgram, hanging, ms, renewBox, started } from './helpers/renew-box.mjs';

const still = (e) => ({ live: bytes(e.live), current: bytes(join(e.slots, '.current')), lv: statSync(e.live).mtimeMs, cu: statSync(join(e.slots, '.current')).mtimeMs, ino: statSync(e.live).ino });

test('ACS-T57 §1 b is renewed: new slot, the old one once in history, live and .current untouched', async (t) => {
  const e = await renewBox(t); const was = still(e); const acc = e.renewer(); const before = e.tokens();
  const r = await acc.startRenewal('b'); assert.ok(started(r), JSON.stringify(r)); assert.deepEqual(acc.renewals().map((x) => x.name), ['b']);
  const done = await acc.settleRenewals({ wait: 30_000 }); assert.deepEqual(done.map((x) => [x.name, x.code]), [['b', 'renewed']]); assert.equal(typeof done[0].seconds, 'number');
  assert.equal(tokenIn(e.slot('b')), 'tok-b-r1'); assert.deepEqual(e.past('b'), ['tok-b-slot'], 'the old sign-in is kept once'); assert.deepEqual(e.lost(before), []);
  assert.deepEqual(still(e), was, 'live file and .current: same bytes, same time, same file'); assert.deepEqual(e.rfiles(), [], 'nothing left of the renewal'); assert.equal(acc.renewals().length, 0);
  const m = e.renewMeta('b'); assert.equal(m.fails, 0); assert.ok(!m.stopped); assert.ok(Number.isFinite(ms(m.lastOkAt))); assert.ok(ms(m.lastOkAt) >= e.clock.t - 5000); assert.deepEqual(e.names(), ['a', 'b']);
  assert.equal(e.meta('b').token, tokenHash('tok-b-r1'), 'the meta names the new sign-in'); assert.equal((await e.acc.useVerified('b')).verified, true); assert.equal(tokenIn(e.live), 'tok-b-r1');
});

test('ACS-T57 §2 the roles change after a switch; leftLiveAt is written also with no renewal, and the rest of renew stays', async (t) => {
  const e = await renewBox(t); const on = e.renewer(); await on.startRenewal('b'); await on.settleRenewals({ wait: 30_000 }); const lastOk = e.renewMeta('b').lastOkAt; assert.ok(lastOk);
  const t0 = Date.now(); await e.acc.useVerified('b'); const left = e.renewMeta('a')?.leftLiveAt; assert.ok(left && ms(left) >= t0 - 2000 && ms(left) <= Date.now() + 2000, `a left at ${left}`); assert.equal(e.renewMeta('b').leftLiveAt ?? null, null);
  assert.equal(e.renewMeta('b').lastOkAt, lastOk, 'lastOkAt of b stays'); assert.ok(e.meta('a').ids.length > 0 && e.meta('a').token, 'the other keys of the meta stay');
  await e.acc.useVerified('a'); assert.ok(ms(e.renewMeta('b').leftLiveAt) >= t0 - 2000); assert.equal(e.renewMeta('b').lastOkAt, lastOk, 'still there after the second switch');
  const acc = e.renewer(); assert.equal((await acc.startRenewal('a')).code, 'live', 'a is live again'); assert.equal((await acc.startRenewal('b')).code, 'rest', 'b left the live place a moment ago'); assert.deepEqual(e.rfiles(), []);
  e.clock.t += 5 * HOUR; e.plan('ok'); const r = await acc.startRenewal('b'); assert.ok(started(r), `after 5 hours: ${JSON.stringify(r)}`);
});

test('ACS-T57 §3 the live one is never renewed: the mark, the ids, no .current, a twin', async (t) => {
  const e = await renewBox(t, { names: ['a', 'b', 'a2', 'c'] }); e.copyOf('a', 'a2', 'tok-a-twin'); const acc = e.renewer(); const seen = () => e.runs();
  assert.equal((await acc.startRenewal('a')).code, 'live', 'by the mark'); assert.equal((await acc.startRenewal('a2')).code, 'live', 'two names of one account: the twin of the live one');
  rmSync(join(e.slots, '.current')); assert.equal((await acc.startRenewal('a')).code, 'live', 'no .current: by the ids'); assert.equal((await acc.startRenewal('a2')).code, 'live', 'no .current: the twin by the ids'); assert.equal(seen(), 0); assert.deepEqual(e.rfiles(), []);
  e.mark('a\n'); e.save('c', 'tok-b-slot'); assert.equal((await acc.startRenewal('b')).code, 'twin', 'another slot holds the same tokens'); assert.equal((await acc.startRenewal('c')).code, 'twin'); assert.equal(seen(), 0); assert.deepEqual(e.rfiles(), []);
});

test('ACS-T57 §4 .renew is never a name, also while a mark and its folder are there', async (t) => {
  const e = await renewBox(t); const acc = e.renewer(); await hanging(e, acc); assert.ok(e.rfiles().length > 0, 'the folder is there'); t.after(() => endProgram(e));
  for (const open of [acc, e.open(), e.open({ only: null })]) { assert.ok(!open.list().some((r) => r.name.includes('renew')), JSON.stringify(open.list().map((r) => r.name))); assert.ok(!open.allNames().some((n) => n.includes('renew') || n.endsWith('.mark')), open.allNames().join()); }
  assert.deepEqual(e.shown(acc), ['a', 'b']); assert.equal(e.open({ only: null }).allNames().includes('b'), true); assert.ok(readFileSync(join(e.rdir, 'b.mark'), 'utf8').length > 0);
});
