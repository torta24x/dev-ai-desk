// HND-T61 [sev:critical] T-0247 part 4. A save Anthropic did not confirm is allowed only when asked for, only for a slot with ids, and is marked.
// Check 3: "saveLive, profile names another account: file it under its true home". Never under the expected name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOUR, aged, box, bytes, cred, outcome, tokenIn } from './hnd-t60-signin-box.mjs';

const DOUBTS = [['Anthropic answers with an error', 'tok-down-1', {}], ['the token is refused', 'odd-1', {}],
      ['the sign-in has expired', 'tok-a-late', { expiresAt: Date.now() - HOUR }], ['no expiry is given', 'tok-a-late', { expiresAt: null }]];

test('HND-T61 in doubt and not allowed: refused, nothing written', async (t) => {
  for (const [what, tok, more] of DOUBTS) {
    const e = await box(t); e.putLive(cred(tok, more)); const before = e.everything();
    const o = await outcome(() => e.acc.saveLive({ expect: 'a' }));
    assert.deepEqual([o.refused, typeof o.code, e.everything() === before], [true, 'string', true], what);
  }
});

test('HND-T61 in doubt and allowed: the bytes are saved, marked as not confirmed, ids and history kept', async (t) => {
  for (const [what, tok, more] of DOUBTS) {
    const e = await box(t); aged(e); const ids = e.meta('a').ids; const now = cred(tok, more); e.putLive(now);
    const r = await e.acc.saveLive({ expect: 'a', unverifiedOk: true });
    assert.deepEqual([r.slot, r.verified, typeof r.code], ['a', false, 'string'], what);
    assert.deepEqual([bytes(e.slot('a')), bytes(e.live), e.current()], [now, now, 'a'], what);
    assert.deepEqual([e.meta('a').unverified, e.meta('a').ids], [true, ids], what);
    assert.deepEqual(e.history('a').map((f) => tokenIn(join(e.slots, f))), ['tok-a-new'], what);
  }
});

test('HND-T61 an expired token is never sent, allowed or not', async (t) => {
  const e = await box(t); e.putLive(cred('tok-a-late', { expiresAt: Date.now() - HOUR })); e.profile.asked.length = 0;
  await outcome(() => e.acc.saveLive({ expect: 'a' })); await outcome(() => e.acc.saveLive({ expect: 'a', unverifiedOk: true }));
  assert.deepEqual(e.profile.asked, []);
});

test('HND-T61 only true allows a save in doubt', async (t) => {
  const e = await box(t); e.putLive(cred('tok-down-1')); const before = e.everything();
  for (const unverifiedOk of ['no', 1, {}]) assert.equal((await outcome(() => e.acc.saveLive({ expect: 'a', unverifiedOk }))).refused, true, String(unverifiedOk));
  assert.equal(e.everything(), before);
});

test('HND-T61 a slot without ids, or no slot, takes no save in doubt', async (t) => {
  for (const [what, spoil] of [['empty ids', (e) => writeFileSync(join(e.slots, 'a.meta'), '{"ids":[]}')], ['no meta', (e) => rmSync(join(e.slots, 'a.meta'))],
    ['broken meta', (e) => writeFileSync(join(e.slots, 'a.meta'), '{"ids":')], ['no slot', (e) => { rmSync(join(e.slots, 'a.meta')); rmSync(e.slot('a')); }]]) {
    const e = await box(t); spoil(e); e.putLive(cred('tok-down-1')); const before = e.everything();
    const o = await outcome(() => e.acc.saveLive({ expect: 'a', unverifiedOk: true }));
    assert.deepEqual([o.refused, e.everything() === before], [true, true], what);
  }
});

test('HND-T61 in doubt, but the bytes are the ones slot b holds: never filed under a', async (t) => {
  const e = await box(t); aged(e); const late = cred('tok-b-late', { expiresAt: Date.now() - HOUR });
  writeFileSync(e.slot('b'), late); e.putLive(late); const a = bytes(e.slot('a')); // another tool put b live by hand
  await outcome(() => e.acc.saveLive({ expect: 'a', unverifiedOk: true }));
  assert.deepEqual([bytes(e.slot('a')), bytes(e.slot('b'))], [a, late]);
});

test('HND-T61 a later confirmed save, or a confirmed look at the slot, takes the mark away', async (t) => {
  for (const how of ['save', 'look']) {
    const e = await box(t); const gone = e.open({ profileUrl: 'http://127.0.0.1:9/x' });
    const r = await gone.saveLive({ expect: 'a', unverifiedOk: true });
    assert.deepEqual([r.slot, r.verified, e.meta('a').unverified], ['a', false, true]);
    if (how === 'save') await e.acc.saveLive({ expect: 'a' }); else assert.equal((await e.acc.probeSlot('a')).verified, true);
    assert.notEqual(e.meta('a').unverified, true, how);
  }
});

test('HND-T61 the live sign-in is b, a was expected: filed under b, a untouched, and it says so', async (t) => {
  for (const unverifiedOk of [false, true]) {
    const e = await box(t); const now = cred('tok-b-hand'); e.putLive(now); const a = bytes(e.slot('a')); const meta = JSON.stringify(e.meta('a'));
    const r = await e.acc.saveLive({ expect: 'a', unverifiedOk });
    assert.deepEqual([r.slot, r.verified, typeof r.code], ['b', true, 'string']);
    assert.deepEqual([bytes(e.slot('b')), bytes(e.slot('a')), JSON.stringify(e.meta('a')), bytes(e.live), e.current()], [now, a, meta, now, 'a']);
  }
});

test('HND-T61 same address, another account id, or an account never seen: a slot of its own', async (t) => {
  for (const tok of ['tok-a-uother', 'tok-zed']) {
    const e = await box(t); const now = cred(tok); e.putLive(now); const old = [bytes(e.slot('a')), bytes(e.slot('b'))];
    const r = await e.acc.saveLive({ expect: 'a', unverifiedOk: true });
    assert.match(r.slot, /^before-desk-/, tok); assert.deepEqual([r.verified, typeof r.code], [true, 'string'], tok);
    assert.deepEqual([bytes(e.slot(r.slot)), bytes(e.slot('a')), bytes(e.slot('b'))], [now, ...old], tok);
  }
});
