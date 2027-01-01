// ACS-T61 [sev:critical] Dev Desk T-0431 part B: while a name is renewed, Use on it is refused in plain words, Sign in again wins, and no wait of a renewal holds the accounts lock.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 (acceptance 10) Use, useVerified and probe on that name: renewing, the exact words and fix, nothing written; a plain opener (no renewal) refuses too, as the mark is looked at.
// §2 Use on another name works while b is renewed. §3 Sign in again during the renewal wins: the new sign-in stays, the late copy is filed in history (superseded).
// §4 (acceptance 14) the lock is free while settleRenewals({ wait }) waits for a program that hangs: a Use on another name passes, no switch_busy.
// Mutants that turn it red: refuse without the mark look (§1 plain opener); the wait moved under the lock (§4); settle inside probe (§1 probe writes nothing).
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bytes, tokenIn } from './helpers/accounts-two-box.mjs';
import { endProgram, hanging, renewBox } from './helpers/renew-box.mjs';

const WORDS = 'b is being renewed now; nothing was changed', FIX = 'Try again in a minute.';
const refused = async (work) => { try { await work(); } catch (e) { return e; } return null; };

test('ACS-T61 §1 Use on the name that is renewed: renewing, the exact words, nothing written', async (t) => {
  const e = await renewBox(t); const acc = e.renewer(); await hanging(e, acc); t.after(() => endProgram(e)); const before = e.picture(); const mark = JSON.stringify(e.rmark('b'));
  for (const [what, run] of [['use', (o) => o.use('b')], ['useVerified', (o) => o.useVerified('b')], ['useVerified listed', (o) => o.useVerified('b', { listed: true })]]) for (const [who, o] of [['the renewing opener', acc], ['a plain opener', e.acc], ['another opener with renewal', e.renewer()]]) {
    const x = await refused(() => run(o)); assert.ok(x, `${what} by ${who} is refused`); assert.deepEqual([x.code, x.message, x.reason], ['renewing', WORDS, FIX], `${what} by ${who}`);
  }
  const p = await e.acc.probeSlot('b'); assert.equal(p.verified, false); assert.equal(p.code, 'renewing'); assert.equal(e.picture(), before, 'nothing in the accounts folder changed'); assert.equal(JSON.stringify(e.rmark('b')), mark); assert.equal(e.runs(), 1);
});

test('ACS-T61 §2 Use on another name works while b is renewed', async (t) => {
  const e = await renewBox(t, { names: ['a', 'b', 'c'] }); const acc = e.renewer(); await hanging(e, acc); t.after(() => endProgram(e)); const r = await e.acc.useVerified('c'); assert.equal(r.verified, true); assert.equal(tokenIn(e.live).startsWith('tok-c-'), true); assert.equal(e.current(), 'c');
  assert.ok(e.renewMeta('a')?.leftLiveAt, 'a left the live place'); assert.equal((await acc.useVerified('a')).verified, true); assert.equal(e.runs(), 1, 'the program was not touched'); assert.equal(e.rmark('b').name, 'b');
});

test('ACS-T61 §3 Sign in again during the renewal wins; the late copy is filed in history', async (t) => {
  const e = await renewBox(t); e.plan('slow:2500'); const acc = e.renewer(); assert.ok((await acc.startRenewal('b')).code); const before = e.tokens();
  const saved = await e.press('b', 'b/b/n1'); assert.equal(saved.name, 'b'); assert.equal(tokenIn(e.slot('b')), 'tok-b-n1', 'the person signed in: the new sign-in is in the slot at once'); assert.deepEqual(e.past('b'), ['tok-b-slot']);
  const done = await acc.settleRenewals({ wait: 30_000 }); assert.deepEqual(done.map((x) => [x.name, x.code]), [['b', 'superseded']]); assert.equal(tokenIn(e.slot('b')), 'tok-b-n1', 'the late copy never replaces it');
  assert.deepEqual(e.past('b'), ['tok-b-r1', 'tok-b-slot'], 'the late copy is in history with the first one'); assert.deepEqual(e.rfiles(), []); assert.deepEqual(e.lost(before), []); assert.equal((await e.acc.useVerified('b')).verified, true); assert.equal(tokenIn(e.live), 'tok-b-n1');
});

test('ACS-T61 §4 the lock is free while a settle waits for a program that hangs', async (t) => {
  const e = await renewBox(t, { names: ['a', 'b', 'c'] }); const acc = e.renewer(); await hanging(e, acc); t.after(() => endProgram(e)); let over = false; const waiting = acc.settleRenewals({ wait: 120_000 }).then((x) => { over = true; return x; });
  await new Promise((r) => setTimeout(r, 1500)); const r = await e.acc.useVerified('c'); assert.equal(r.verified, true, 'no switch_busy'); assert.equal(over, false, 'the settle is still waiting'); assert.equal(tokenIn(e.live).startsWith('tok-c-'), true);
  const back = await e.renewer().useVerified('a'); assert.equal(back.verified, true); assert.equal(over, false); await endProgram(e); const done = await waiting; assert.deepEqual(done.map((x) => [x.name, x.code]), [['b', 'unchanged']]);
});
