// HND-T64 [sev:critical] T-0247 part 4. probeSlot says whether a saved sign-in works, and no answer, error or log carries a token or address.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOUR, SECRET, aged, box, cred, other, outcome, until, words } from './hnd-t60-signin-box.mjs';

test('HND-T64 a working slot: confirmed, with the minutes it has left, live untouched', async (t) => {
  const e = await box(t); writeFileSync(e.slot('b'), cred('tok-b-new', { expiresAt: Date.now() + 90 * 60_000 })); const live = readFileSync(e.live, 'utf8');
  const r = await e.acc.probeSlot('b');
  assert.deepEqual(Object.keys(r).sort(), 'code minutesLeft signInEndsAt verified'.split(' ')); // the date: 2027-01-01 (T-0431)
  assert.deepEqual([r.verified, r.code], [true, null]); assert.ok(r.minutesLeft >= 85 && r.minutesLeft <= 90, String(r.minutesLeft));
  assert.deepEqual([e.profile.asked, readFileSync(e.live, 'utf8'), e.current()], [['tok-b-new'], live, 'a']);
});

test('HND-T64 a slot that cannot be confirmed says why, and is not changed', async (t) => {
  for (const [what, text, want] of [['expired', cred('tok-b-new', { expiresAt: Date.now() - HOUR }), 'token_expired'], ['Anthropic down', cred('tok-down-1'), 'profile_failed'],
      ['another account', cred('tok-c'), null],
      ['same address, another id', cred('tok-b-uother'), null]]) {
    const e = await box(t); writeFileSync(e.slot('b'), text); const before = e.everything();
    const r = await e.acc.probeSlot('b');
    assert.equal(r.verified, false, what); assert.equal(typeof r.code, 'string', what); if (want) assert.equal(r.code, want, what);
    assert.equal(e.everything(), before, what);
    if (what === 'expired') { assert.deepEqual(e.profile.asked, [], 'not sent'); assert.ok(!(r.minutesLeft > 0)); }
  }
  const e = await box(t); const o = await outcome(() => e.acc.probeSlot('nobody')); assert.equal(o.code, 'no_account');
});

test('HND-T64 no token and no address in any answer, error, printed line, lock or note', async (t) => {
  const said = [];
  const real = { log: console.log, error: console.error, warn: console.warn, info: console.info }; const heard = (...a) => said.push(['console', a.map(String).join(' ')]);
  Object.assign(console, { log: heard, error: heard, warn: heard, info: heard }); t.after(() => Object.assign(console, real));
  for (const [tok, more] of [['tok-a-renewed', {}], ['tok-b-hand', {}], ['tok-zed', {}], ['tok-down-1', {}], ['tok-a-late', { expiresAt: Date.now() - HOUR }]]) {
    const e = await box(t); aged(e); e.putLive(cred(tok, more)); writeFileSync(e.slot('b'), cred(tok === 'tok-zed' ? 'tok-c' : 'tok-b-new'));
    for (const [what, work] of [['save', () => e.acc.saveLive({ expect: 'a' })],
      ['save in doubt', () => e.acc.saveLive({ expect: 'a', unverifiedOk: true })],
      ['look a', () => e.acc.probeSlot('a')], ['look b', () => e.acc.probeSlot('b')],
     
      ['is', async () => ({ is: await e.acc.liveIs('a') })], ['sign in as other', () => e.signIn('a', 'c/c')],
      ['use', () => e.acc.use('b', { savedFrom: 'a' })]]) said.push([`${tok} ${what}`, words(await outcome(work))]);
    for (const f of readdirSync(e.slots).filter((x) => !x.includes('.json'))) said.push([`${tok} ${f}`, readFileSync(join(e.slots, f), 'utf8').replaceAll(/\b\w\*\*\*@example\.com/g, '')]);
  }
  Object.assign(console, real);
  assert.ok(said.length > 40); for (const [what, text] of said) assert.doesNotMatch(text, SECRET, what);
});

test('HND-T64 the lock file and a second process print none either', async (t) => {
  const e = await box(t); e.profile.hold(); const p = other(t, e, `await acc.use('b');`);
  await until('the other process asks', () => e.profile.asked.length === 1);
  assert.equal(existsSync(e.lock), true); assert.doesNotMatch(readFileSync(e.lock, 'utf8'), SECRET);
  e.profile.letGo(); assert.doesNotMatch((await p.end).text, SECRET);
});
