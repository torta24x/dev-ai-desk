// HND-T63 [sev:critical] T-0247 part 4. The question to Anthropic is skipped only for exactly the saved live bytes.
// Check 3: "switchTo skips the profile question only when liveIs(<the run's from>) is true (bytes, the FROM slot only), never on a meta token."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOUR, aged, box, bytes, cred, json, outcome, tokenIn } from './hnd-t60-signin-box.mjs';

const late = { expiresAt: Date.now() - HOUR };

test('HND-T63 the saved sign-in is live: switched without a question, nothing filed twice', async (t) => {
  const e = await box(t); const a = bytes(e.slot('a')); const meta = JSON.stringify(e.meta('a')); const from = Date.now();
  const r = await e.acc.use('b', { savedFrom: 'a' }); const to = Date.now(), { renew, ...facts } = e.meta('a');
  assert.deepEqual([r.name, r.active, e.current(), bytes(e.live) === bytes(e.slot('b'))], ['b', true, 'b', true]);
  assert.deepEqual([e.profile.asked, bytes(e.slot('a')), JSON.stringify(facts), e.history('a'), e.names()], [[], a, meta, [], ['a', 'b']]);
  // 2027-01-01 (T-0431, D4): the one new fact is when it stopped being live.
  assert.deepEqual(Object.keys(renew), ['leftLiveAt']); const at = Date.parse(renew.leftLiveAt); assert.ok(at >= from && at <= to, renew.leftLiveAt);
});

test('HND-T63 an expired live sign-in that was saved no longer blocks the switch', async (t) => {
  for (const door of ['use', 'useVerified']) {
    const e = await box(t); aged(e); e.putLive(cred('tok-a-late', late)); await e.acc.saveLive({ expect: 'a', unverifiedOk: true });
    const r = await e.acc[door]('b', { savedFrom: 'a' });
    assert.deepEqual([tokenIn(e.live), tokenIn(e.slot('a')), e.current()], ['tok-b-new', 'tok-a-late', 'b'], door);
    assert.equal(e.profile.asked.includes('tok-a-late'), false, door);
    if (door === 'useVerified') assert.deepEqual([r.verified, r.live.slot], [true, 'b']);
  }
});

test('HND-T63 an expired live sign-in still blocks every other switch', async (t) => {
  for (const [what, options, spoil] of [['no savedFrom', undefined, () => {}], ['an empty one', {}, () => {}], ['null', { savedFrom: null }, () => {}],
    ['another slot named', { savedFrom: 'b' }, () => {}],
    ['a slot that is not there', { savedFrom: 'nobody' }, () => {}],
    ['one byte differs', { savedFrom: 'a' }, (e) => e.putLive(bytes(e.live) + ' ')],
    ['same access token, renewed refresh token', { savedFrom: 'a' }, (e) => e.putLive(JSON.stringify({ claudeAiOauth: { ...json(e.live).claudeAiOauth, refreshToken: 'ref-other' } }))],
    ['only the note says so', { savedFrom: 'a' }, (e) => writeFileSync(e.slot('a'), cred('tok-a-older', late))]]) {
    for (const door of ['use', 'useVerified']) {
      const e = await box(t); aged(e); e.putLive(cred('tok-a-late', late)); await e.acc.saveLive({ expect: 'a', unverifiedOk: true }); spoil(e); const before = e.everything();
      const o = await outcome(() => e.acc[door]('b', options));
      assert.deepEqual([o.refused, o.code, e.everything() === before], [true, 'profile_unavailable', true], `${what}, ${door}`);
    }
  }
});

test('HND-T63 live bytes that are not the saved ones are asked about and filed as before', async (t) => {
  for (const options of [undefined, { savedFrom: 'a' }, { savedFrom: 'b' }]) {
    const e = await box(t); e.putLive(cred('tok-a-renewed'));
    await e.acc.use('b', options);
    assert.deepEqual([e.profile.asked, tokenIn(e.slot('a')), tokenIn(e.live)], [['tok-a-renewed'], 'tok-a-renewed', 'tok-b-new'], JSON.stringify(options));
  }
  const e = await box(t); await e.acc.use('b'); assert.deepEqual(e.profile.asked, ['tok-a-new'], 'the plain switch still asks');
});

test('HND-T63 the skip lifts only the question, not the other refusals', async (t) => {
  const e = await box(t); const o = await outcome(() => e.acc.use('nobody', { savedFrom: 'a' })); assert.equal(o.code, 'no_account');
  writeFileSync(e.slot('b'), bytes(e.slot('a'))); writeFileSync(join(e.slots, '.current'), 'a\n'); const before = e.everything();
  assert.equal((await outcome(() => e.acc.use('b', { savedFrom: 'a' }))).code, 'wrong_account'); assert.equal(e.everything(), before);
});
