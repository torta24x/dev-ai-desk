// NH-T16 [sev:critical] Dev Desk T-0432 step NH, door ruling: the body of POST /api/keepers/switch is exactly { id, state, passcode }.
// s1 a field other than id, state and passcode is refused (400 bad_input), also the old word "action", a path, a command · s2 a state other than pause or play is refused
// s3 a missing id or state, a body that is no object · s4 nothing is written by a refused body; the body is judged before the passcode
// Each case is a real start of the desk on a scratch home. Mutant: an unknown field is let through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { keepersDesk, look, PASS } from './fixtures/keepers-desk.mjs';

const GOOD = { id: 'alpha', state: 'pause', passcode: PASS('owner1') };
const raw = (d, door, obj, who = 'owner1') => d.post(door, undefined, who, { raw: JSON.stringify(obj) });
const quiet = (d) => ['alpha', 'bravo'].every((i) => look(d.flag(i)) === null) && readdirSync(d.flags).sort().join() === 'alpha,bravo';

test('NH-T16 s1 any field other than id, state and passcode is refused', async (t) => {
  const d = await keepersDesk(t);
  const extra = [{ action: 'pause' }, { note: 'words' }, { flag: join(d.flags, 'evil') }, { path: '/tmp/x' }, { cmd: 'touch x' }, { who: 'owner2' }, { also: [] }, { resumeHours: 1 }, { listener: 'local' }, { id2: 'bravo' }, { passcodes: 'x' }, { __proto__x: 1 }];
  for (const door of ['local', 'public']) for (const more of extra) {
    const r = await raw(d, door, { ...GOOD, ...more }); assert.equal(r.status, 400, `${door} ${Object.keys(more)} -> ${r.status} ${r.text}`); assert.equal(r.json?.error, 'bad_input');
  }
  const old = await raw(d, 'local', { id: 'alpha', action: 'pause', passcode: PASS('owner1') }); assert.equal(old.status, 400, 'the old word "action" stands for nothing'); assert.ok(quiet(d)); assert.ok(!existsSync(join(d.flags, 'evil')));
});

test('NH-T16 s2 a state other than pause or play is refused', async (t) => {
  const d = await keepersDesk(t);
  for (const state of ['stop', 'start', 'Pause', 'PLAY', ' pause', 'pause ', 'paused', 'running', '', 5, null, true, ['pause'], { x: 1 }]) {
    for (const door of ['local', 'public']) { const r = await raw(d, door, { ...GOOD, state }); assert.equal(r.status, 400, `${door} ${JSON.stringify(state)} -> ${r.status}`); assert.equal(r.json?.error, 'bad_input'); }
  }
  assert.ok(quiet(d));
});

test('NH-T16 s3 a missing field or a body that is no object is refused', async (t) => {
  const d = await keepersDesk(t);
  for (const door of ['local', 'public']) {
    for (const obj of [{ state: 'pause', passcode: PASS('owner1') }, { id: 'alpha', passcode: PASS('owner1') }, {}, [], 'text', 7, null, [GOOD]]) { const r = await raw(d, door, obj); assert.equal(r.status, 400, `${door} ${JSON.stringify(obj).slice(0, 40)} -> ${r.status}`); }
    const broken = await d.post(door, undefined, 'owner1', { raw: '{"id":' }); assert.equal(broken.status, 400); const empty = await d.post(door, undefined, 'owner1', { raw: '' }); assert.equal(empty.status, 400);
  }
  assert.ok(quiet(d));
});

test('NH-T16 s4 the body is judged before the passcode: a bad body with a wrong passcode is 400', async (t) => {
  const d = await keepersDesk(t);
  for (const door of ['local', 'public']) {
    assert.equal((await raw(d, door, { id: 'alpha', state: 'burn', passcode: 'wrong words' })).status, 400); assert.equal((await raw(d, door, { id: 'alpha', state: 'pause', passcode: 'wrong words', extra: 1 })).status, 400);
  }
  const ok = await raw(d, 'local', GOOD); assert.equal(ok.status, 200, ok.text); assert.equal(look(d.flag('alpha')).kind, 'file', 'the good body works');
});
