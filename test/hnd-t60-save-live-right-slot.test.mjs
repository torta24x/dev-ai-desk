// HND-T60 [sev:critical] T-0247 part 4. saveLive files the live sign-in into the right slot and puts nothing live.
// Owner: "build a system to safley and completed move requried context to new account and back".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lstatSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { box, bytes, cred, outcome, tokenIn } from './hnd-t60-signin-box.mjs';

test('HND-T60 a confirmed save copies the whole live file into its slot and says so', async (t) => {
  const e = await box(t); const now = cred('tok-a-renewed'); e.putLive(now);
  assert.deepEqual(await e.acc.saveLive({ expect: 'a' }), { slot: 'a', verified: true, code: null });
  assert.equal(bytes(e.slot('a')), now);
  assert.equal(statSync(e.slot('a')).mode & 0o777, 0o600);
  assert.equal(e.history('a').length, 1, 'the copy it replaced is kept');
  assert.equal(tokenIn(join(e.slots, e.history('a')[0])), 'tok-a-new');
  assert.deepEqual(e.names(), ['a', 'b']);
  assert.notEqual(e.meta('a').unverified, true);
});

test('HND-T60 a save leaves the live file, the current mark and the other slot as they were', async (t) => {
  const e = await box(t); e.putLive(cred('tok-a-renewed'));
  const live = bytes(e.live); const st = lstatSync(e.live); const b = bytes(e.slot('b')); const bMeta = JSON.stringify(e.meta('b'));
  await e.acc.saveLive({ expect: 'a' });
  const after = lstatSync(e.live);
  assert.deepEqual([bytes(e.live), after.ino, after.mtimeMs], [live, st.ino, st.mtimeMs], 'the live file is not written again');
  assert.deepEqual([e.current(), bytes(e.slot('b')), JSON.stringify(e.meta('b'))], ['a', b, bMeta]);
  assert.deepEqual(e.litter(), []);
});

test('HND-T60 saving the same sign-in twice adds no second copy', async (t) => {
  const e = await box(t); e.putLive(cred('tok-a-renewed'));
  await e.acc.saveLive({ expect: 'a' }); await e.acc.saveLive({ expect: 'a' });
  assert.equal(e.history('a').length, 1);
});

test('HND-T60 a confirmed save writes the account ids of a slot that had none', async (t) => {
  const e = await box(t); writeFileSync(join(e.slots, 'a.meta'), JSON.stringify({ email: 'a***@example.com' })); writeFileSync(e.slot('a'), bytes(e.live));
  assert.deepEqual(await e.acc.saveLive({ expect: 'a' }), { slot: 'a', verified: true, code: null });
  assert.equal(e.meta('a').ids.some((i) => i.startsWith('u:')), true);
});

test('HND-T60 no live sign-in, an unreadable one, a linked slot or a wrong name saves nothing', async (t) => {
  for (const [what, spoil, expect] of [
    ['no live file', (e) => rmSync(e.live), 'a'], ['no tokens', (e) => e.putLive('{"claudeAiOauth":{}}'), 'a'], ['not JSON', (e) => e.putLive('half a fi'), 'a'],
    ['a linked slot', (e) => { rmSync(e.slot('a')); symlinkSync(e.slot('b'), e.slot('a')); }, 'a'], ['a path as name', () => {}, '../a']]) {
    for (const unverifiedOk of [false, true]) {
      if (what === 'a linked slot' && !unverifiedOk) continue; // a confirmed save may use a new slot; it is checked below
      const e = await box(t); spoil(e); const before = e.everything();
      const o = await outcome(() => e.acc.saveLive({ expect, unverifiedOk }));
      assert.equal(o.refused, true, `${what}, unverifiedOk ${unverifiedOk}`); assert.equal(e.everything(), before, `${what}, unverifiedOk ${unverifiedOk}`);
    }
  }
  const e = await box(t); rmSync(e.slot('a')); symlinkSync(e.slot('b'), e.slot('a')); const b = readFileSync(e.slot('b'), 'latin1');
  await outcome(() => e.acc.saveLive({ expect: 'a' }));
  assert.equal(bytes(e.slot('b')), b, 'nothing is written through a link');
});

test('HND-T60 a live file that changes while Anthropic is asked is not filed on the old answer', async (t) => {
  const e = await box(t); const before = [bytes(e.slot('a')), bytes(e.slot('b'))];
  e.profile.hold(); const work = outcome(() => e.acc.saveLive({ expect: 'a', unverifiedOk: true }));
  while (e.profile.asked.length < 1) await new Promise((r) => setTimeout(r, 10));
  e.putLive(cred('tok-b-other')); e.profile.letGo(); await work;
  assert.equal(bytes(e.slot('a')), before[0], 'the sign-in of b never lands under a');
  assert.equal(e.current(), 'a');
});
