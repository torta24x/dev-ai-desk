// NH-T15 [sev:critical] Dev Desk T-0432 step NH, door ruling: the desk passcode on EACH change of a keeper (as openDoor does for modules).
// s1 no passcode, an empty one, a wrong one, the passcode of another person: refused, flag untouched, on both doors
// s2 the body is checked before the passcode (a bad body with a wrong passcode is 400, not 401) · s3 5 wrong tries lock for 15 minutes: the right one is refused too
// s4 the right passcode acts, on both doors, for Pause and for Play, each time (no passcode kept from the press before)
// Each case is a real start of the desk on a scratch home. Mutant: the passcode check is taken out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepersDesk, look, PASS } from './fixtures/keepers-desk.mjs';

const REFUSED = [401, 403, 429];
const bodies = { 'no passcode': { id: 'alpha', state: 'pause', passcode: undefined }, 'an empty passcode': { id: 'alpha', state: 'pause', passcode: '' }, 'a wrong passcode': { id: 'alpha', state: 'pause', passcode: 'not the made up words' },
  'the passcode of another person': { id: 'alpha', state: 'pause', passcode: PASS('viewer1') }, 'a passcode that is no text': { id: 'alpha', state: 'pause', passcode: 1234 } };

test('NH-T15 s1 no passcode or a wrong one is refused on both doors; the flag stays away', async (t) => {
  for (const door of ['local', 'public']) {
    const d = await keepersDesk(t);
    for (const [what, body] of Object.entries(bodies)) {
      const r = await d.post(door, body); assert.ok(REFUSED.includes(r.status), `${door} ${what}: ${r.status} ${r.text}`); assert.ok(!r.text.includes('not the made up words'), 'the wrong words are not sent back');
      assert.equal(look(d.flag('alpha')), null, `${door} ${what}: no flag`);
    }
    // A flag that is there is not removed by a Play with no passcode either.
    await d.post(door, { id: 'bravo', state: 'pause' }); assert.equal(look(d.flag('bravo')).kind, 'file');
    const r = await d.post(door, { id: 'bravo', state: 'play', passcode: undefined }); assert.ok(REFUSED.includes(r.status), `${door} play with no passcode: ${r.status}`); assert.equal(look(d.flag('bravo')).kind, 'file', 'Play needs the passcode too');
  }
});

test('NH-T15 s2 the body is checked before the passcode', async (t) => {
  const d = await keepersDesk(t);
  for (const door of ['local', 'public']) { const r = await d.post(door, { id: 'alpha', state: 'burn', passcode: 'not the made up words' }); assert.equal(r.status, 400, `${door} ${r.text}`); }
  // and so a bad body does not count as a wrong try: 6 bad bodies later the right passcode still acts
  for (let i = 0; i < 6; i++) await d.post('local', { id: 'alpha', state: 'burn', passcode: 'wrong words ' + i });
  const ok = await d.post('local', { id: 'alpha', state: 'pause' }); assert.equal(ok.status, 200, ok.text);
});

test('NH-T15 s3 5 wrong tries lock for 15 minutes, the right passcode too', async (t) => {
  for (const door of ['local', 'public']) {
    const d = await keepersDesk(t);
    for (let i = 0; i < 5; i++) { const r = await d.post(door, { id: 'alpha', state: 'pause', passcode: 'wrong words ' + i }); assert.ok(REFUSED.includes(r.status), `${door} try ${i}: ${r.status}`); }
    const right = await d.post(door, { id: 'alpha', state: 'pause' }); assert.ok(REFUSED.includes(right.status), `${door} the right passcode after 5 wrong: ${right.status}`); assert.equal(look(d.flag('alpha')), null, 'locked: no flag');
    const again = await d.post(door, { id: 'bravo', state: 'pause' }); assert.ok(REFUSED.includes(again.status), 'the lock holds for another keeper too'); assert.equal(look(d.flag('bravo')), null);
  }
});

test('NH-T15 s4 the right passcode acts each time, on both doors', async (t) => {
  for (const door of ['local', 'public']) {
    const d = await keepersDesk(t);
    for (const [state, kind] of [['pause', 'file'], ['play', null], ['pause', 'file'], ['play', null]]) {
      const r = await d.post(door, { id: 'alpha', state, passcode: PASS('owner1') }); assert.equal(r.status, 200, `${door} ${state} ${r.text}`); assert.equal(look(d.flag('alpha'))?.kind ?? null, kind);
    }
    for (let i = 0; i < 3; i++) await d.post(door, { id: 'alpha', state: 'pause', passcode: 'wrong words ' + i });
    const still = await d.post(door, { id: 'alpha', state: 'pause' }); assert.equal(still.status, 200, 'three wrong tries do not lock'); 
  }
});

// Final r1 item 7 (L3, lead ruling: the stricter default): the keepers count the wrong tries in the same file as the modules door,
// so a person gets 5 wrong passcodes in 15 minutes over both doors together, not 5 at each.
test('NH-T15 s6 3 wrong at the modules door and 2 wrong at the keepers lock both doors', async (t) => {
  const d = await keepersDesk(t);
  const mod = (passcode) => d.call('local', 'POST', '/api/modules/system/disconnect', { body: { passcode } });
  for (let i = 0; i < 3; i++) { const r = await mod('wrong words ' + i); assert.equal(r.status, 401, `modules try ${i}: ${r.status} ${r.text}`); }
  for (let i = 0; i < 2; i++) { const r = await d.post('local', { id: 'alpha', state: 'pause', passcode: 'wrong words k' + i }); assert.equal(r.status, 401, `keepers try ${i}: ${r.status} ${r.text}`); }
  const k = await d.post('local', { id: 'alpha', state: 'pause' }); assert.equal(k.status, 429, `the keepers door, right passcode after 5 wrong in all: ${k.status} ${k.text}`); assert.equal(look(d.flag('alpha')), null, 'locked: no flag');
  const m = await mod(PASS('owner1')); assert.equal(m.status, 429, `the modules door, right passcode: ${m.status} ${m.text}`);
});
