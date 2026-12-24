// HND-T62 [sev:critical] T-0247 part 4. liveIs compares whole files and tells the truth after a crash between the swap and its record.
// Check 3: "liveIs(name) -> boolean: whole-file bytes of the live file equal that slot's bytes. It is the probe for FROM_SAVED and for SWITCHING."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { box, bytes, cred, json, other, tokenIn } from './hnd-t60-signin-box.mjs';

test('HND-T62 true only for the slot whose whole file is live, without asking anyone', async (t) => {
  const e = await box(t);
  assert.deepEqual([await e.acc.liveIs('a'), await e.acc.liveIs('b')], [true, false]);
  const same = json(e.slot('a')).claudeAiOauth;
  for (const [what, text] of [['another refresh token', JSON.stringify({ claudeAiOauth: { ...same, refreshToken: 'ref-new' } })],
    ['another expiry', JSON.stringify({ claudeAiOauth: { ...same, expiresAt: same.expiresAt + 1 } })], ['one more byte', bytes(e.slot('a')) + '\n'], ['cut short', bytes(e.slot('a')).slice(0, -1)]]) {
    e.putLive(text); assert.equal(await e.acc.liveIs('a'), false, what);
  }
  assert.deepEqual(e.profile.asked, []);
});

test('HND-T62 any doubt is false: no live file, no slot, two missing files, a linked slot, empty files', async (t) => {
  const e = await box(t);
  const live = bytes(e.live); assert.equal(await e.acc.liveIs('nobody'), false);
  rmSync(e.live); assert.equal(await e.acc.liveIs('a'), false, 'no live file, a whole slot'); e.putLive(live);
  rmSync(e.slot('b')); symlinkSync(e.live, e.slot('b')); assert.equal(await e.acc.liveIs('b'), false, 'a link to the live file is not a saved copy');
  writeFileSync(e.slot('a'), ''); e.putLive(''); assert.equal(await e.acc.liveIs('a'), false, 'two empty files hold no sign-in');
  rmSync(e.live); assert.equal(await e.acc.liveIs('a'), false); assert.equal(await e.acc.liveIs('nobody'), false);
});

test('HND-T62 killed after the file was swapped, before it was recorded: liveIs names the account that is live', async (t) => {
  const e = await box(t);
  const end = await other(t, e, `await acc.use('b', { savedFrom: 'a' });`, { dieBefore: '.current' }).end;
  assert.equal(end.signal, 'SIGKILL'); assert.equal(e.current(), 'a', 'the record is behind');
  const next = e.open();
  assert.deepEqual([await next.liveIs('a'), await next.liveIs('b')], [false, true]);
  await next.use('b', { savedFrom: 'b' }); assert.deepEqual([e.current(), tokenIn(e.live)], ['b', 'tok-b-new']); // carries on, the left lock does not block
});

test('HND-T62 killed before each write of a switch: both sign-ins are whole, and the switch can be done again', async (t) => {
  const steps = await (async () => { const e = await box(t); e.putLive(cred('tok-a-renewed')); const end = await other(t, e, `await acc.use('b');`).end; return end.lines.at(-1).renames; })();
  assert.ok(steps >= 4, `a switch has several writes (${steps})`);
  for (let n = 1; n <= steps; n += 1) {
    const e = await box(t); e.putLive(cred('tok-a-renewed'));
    assert.equal((await other(t, e, `await acc.use('b');`, { dieAtRename: n }).end).signal, 'SIGKILL', `step ${n}`);
    assert.ok(['tok-a-renewed', 'tok-b-new'].includes(tokenIn(e.live)), `step ${n}: live is whole`);
    assert.equal(tokenIn(e.slot('b')), 'tok-b-new', `step ${n}`); assert.ok([tokenIn(e.slot('a')), tokenIn(e.live)].includes('tok-a-renewed'), `step ${n}: the newest sign-in of a is not lost`);
    const next = e.open(); await next.use('b'); assert.deepEqual([tokenIn(e.live), tokenIn(e.slot('a')), e.current()], ['tok-b-new', 'tok-a-renewed', 'b'], `step ${n}`);
  }
});
