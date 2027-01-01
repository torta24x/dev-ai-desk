// NH-T17 [sev:critical] Dev Desk T-0432 step NH, door ruling: a keeper with "phone": false is paused at the local door only.
// s1 Pause at the public door is refused (403), the flag is not made; at the local door it works · s2 a keeper with no "phone" key, or phone true, works at both
// s3 "phone" must be true or false: any other value stops the start. Made-up keepers only. Mutant: the public door ignores phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { flagFolder, keepersDesk, look, PASS } from './fixtures/keepers-desk.mjs';
import { mkdirSync } from 'node:fs';

async function desk(t) {
  const dir = flagFolder(t); mkdirSync(join(dir, 'watcher')); mkdirSync(join(dir, 'open'));
  const rows = [{ id: 'watcher', label: 'Watcher keeper', flag: join(dir, 'watcher', 'stopped'), resumeHours: null, phone: false },
    { id: 'open', label: 'Open keeper', flag: join(dir, 'open', 'stopped'), resumeHours: null }, { id: 'yes', label: 'Yes keeper', flag: join(dir, 'alpha', 'stopped'), resumeHours: null, phone: true }];
  const d = await keepersDesk(t, { keepers: { rows } }); return { d, file: (id) => join(dir, id === 'yes' ? 'alpha' : id, 'stopped') };
}

test('NH-T17 s1 a keeper with phone false: no Pause at the public door, Pause at the local door', async (t) => {
  const { d, file } = await desk(t);
  const r = await d.post('public', { id: 'watcher', state: 'pause' }); assert.equal(r.status, 403, `${r.status} ${r.text}`); assert.equal(look(file('watcher')), null, 'the flag is not made');
  const again = await d.post('public', { id: 'watcher', state: 'pause', passcode: PASS('owner1') }, 'owner1', { headers: { 'x-desk-user': 'owner1' } }); assert.equal(again.status, 403, 'a forged name header does not make the public door local'); assert.equal(look(file('watcher')), null);
  const local = await d.post('local', { id: 'watcher', state: 'pause' }); assert.equal(local.status, 200, local.text); assert.equal(look(file('watcher')).kind, 'file', 'the local door pauses it');
  assert.ok(!r.text.includes(d.flags), 'no path in the refusal');
});

test('NH-T17 s2 a keeper with no phone key, or phone true, works at both doors', async (t) => {
  const { d, file } = await desk(t);
  for (const [door, id] of [['public', 'open'], ['local', 'open'], ['public', 'yes'], ['local', 'yes']]) {
    const p = await d.post(door, { id, state: 'pause' }); assert.equal(p.status, 200, `${door} ${id} ${p.text}`); assert.equal(look(file(id)).kind, 'file');
    const b = await d.post(door, { id, state: 'play' }); assert.equal(b.status, 200, `${door} ${id} play`); assert.equal(look(file(id)), null);
  }
});

test('NH-T17 s3 phone must be true or false', async () => {
  const { keepersOf } = await import('../src/keepers.mjs'); const row = (phone) => ({ id: 'alpha', label: 'Alpha keeper', flag: '/made/up/alpha/stopped', resumeHours: null, phone });
  assert.doesNotThrow(() => keepersOf({ keepers: { rows: [row(false)] } }, { home: '/made/up/home' })); assert.doesNotThrow(() => keepersOf({ keepers: { rows: [row(true)] } }, { home: '/made/up/home' }));
  for (const bad of ['no', 'false', 0, 1, null, [], {}]) assert.throws(() => keepersOf({ keepers: { rows: [row(bad)] } }, { home: '/made/up/home' }), (e) => e.code === 'bad_config' && /keepers/.test(e.message), `phone ${JSON.stringify(bad)}`);
});
