// NH-T7 [sev:high] Dev Desk T-0432 step NH: the log of the keepers (build prompt 4.5). Each POST to /api/keepers/switch writes exactly 1 line, also a refused one.
// s1 the result of each kind of press (done, already, refused, bad) and the fields of the line · s2 exactly 1 line for each POST, none for a GET
// s3 no text of the caller goes into the line · s4 the file: mode 600, append only, the listener named
// Each case is a real start of the desk on a scratch home. Mutant M4: no line for a refused press.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { keepersDesk, paused } from './fixtures/keepers-desk.mjs';

const KEYS = ['action', 'at', 'id', 'listener', 'result', 'who'];

test('NH-T7 s1 each press gives one line with its result and only the known fields', async (t) => {
  const d = await keepersDesk(t); let n = 0;
  const step = async (door, body, who, o, want) => {
    const r = await d.post(door, body, who, o); const lines = d.log(); assert.equal(lines.length, n + 1, `exactly 1 new line for ${JSON.stringify(body)} (status ${r.status})`); n = lines.length;
    const l = lines.at(-1); assert.deepEqual(Object.keys(l).sort(), KEYS); assert.match(l.at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/); assert.equal(l.listener, door);
    for (const [k, v] of Object.entries(want)) assert.deepEqual(l[k], v, `${k} of ${JSON.stringify(body)}`); return l;
  };
  await step('local', { id: 'alpha', action: 'pause' }, 'owner1', {}, { who: 'owner1', id: 'alpha', action: 'pause', result: 'done' });
  await step('public', { id: 'alpha', action: 'pause' }, 'owner1', {}, { who: 'owner1', id: 'alpha', action: 'pause', result: 'already' });
  await step('local', { id: 'alpha', action: 'play' }, 'owner1', {}, { id: 'alpha', action: 'play', result: 'done' });
  await step('public', { id: 'alpha', action: 'play' }, 'owner1', {}, { id: 'alpha', action: 'play', result: 'already' });
  await step('local', { id: 'gone', action: 'pause' }, 'owner1', {}, { id: 'gone', action: 'pause', result: 'bad' }); // 409 bad_flag
  await step('local', { id: 'zulu', action: 'pause' }, 'owner1', {}, { id: null, result: 'bad' }); // not a known id
  await step('public', { id: 'alpha', action: 'burn' }, 'owner1', {}, { action: null, result: 'bad' });
  await step('public', undefined, 'owner1', { raw: '{not json' }, { id: null, action: null, result: 'bad' });
  const v = await step('local', { id: 'alpha', action: 'pause' }, 'viewer1', {}, { who: 'viewer1', result: 'refused' }); assert.ok(v.id === null || v.id === 'alpha');
  const guest = await d.post('public', { id: 'alpha', action: 'pause' }, 'viewer1'); assert.ok([403, 404].includes(guest.status)); if (guest.status === 404) assert.equal(d.log().length, n, 'a public view user is stopped before the route: no line'); else n = d.log().length;
  await step('public', { id: 'alpha', action: 'pause' }, 'owner1', { origin: 'https://evil.example' }, { result: 'refused' }); // the public door; the local door's host check answers bad_host before the route
  assert.equal(d.flag('alpha') && paused((await d.rowsOf('local'))[0]), false, 'no refused press paused anything');
});

test('NH-T7 s2 a read writes no line; every POST writes exactly 1, in the order of the calls', async (t) => {
  const d = await keepersDesk(t);
  await d.get('local'); await d.get('public'); await d.rowsOf('local'); assert.equal(d.log().length, 0, 'GET writes no line');
  const bodies = [{ id: 'bravo', action: 'pause' }, { id: 'bravo', action: 'play' }, { id: 'alpha', action: 'pause' }, { id: 'alpha', action: 'play' }, { id: 'bravo', action: 'play' }];
  for (const b of bodies) await d.post('local', b);
  assert.deepEqual(d.log().map((l) => `${l.id}:${l.action}:${l.result}`), ['bravo:pause:done', 'bravo:play:done', 'alpha:pause:done', 'alpha:play:done', 'bravo:play:already']);
  await d.get('local'); assert.equal(d.log().length, bodies.length);
});

test('NH-T7 s3 no text of the caller goes into the line', async (t) => {
  const d = await keepersDesk(t);
  await d.post('local', { id: 'SNEAKY-ID', action: 'SNEAKY-ACT', note: 'SNEAKY-NOTE', who: 'SNEAKY-WHO', at: 'SNEAKY-AT' });
  await d.post('public', { id: 'zulu', action: 'pause', note: 'SNEAKY-NOTE' });
  await d.post('public', undefined, 'owner1', { raw: 'SNEAKY-RAW {' });
  await d.post('local', { id: 'SNEAKY-ID', action: 'pause' }, 'viewer1');
  await d.post('public', { id: 'alpha', action: 'pause', note: 'SNEAKY-NOTE', who: 'SNEAKY-WHO' }, 'owner1', { origin: 'https://SNEAKY-ORIGIN.example' });
  const text = d.logText(); assert.equal(d.log().length, 5, 'one line each'); assert.ok(!/SNEAKY|zulu|evil/i.test(text), 'the log holds nothing of the caller');
  for (const l of d.log()) { assert.ok(l.id === null || ['alpha', 'bravo', 'gone'].includes(l.id)); assert.ok(l.action === null || ['pause', 'play'].includes(l.action)); assert.ok(l.who === null || ['owner1', 'viewer1'].includes(l.who)); assert.ok(['done', 'already', 'refused', 'bad'].includes(l.result)); }
});

test('NH-T7 s4 the file has mode 600 and only grows', async (t) => {
  const d = await keepersDesk(t);
  await d.post('local', { id: 'alpha', action: 'pause' }); assert.equal(statSync(d.logFile).mode & 0o777, 0o600); const one = d.logText();
  await d.post('public', { id: 'alpha', action: 'play' }); await d.post('local', { id: 'zulu', action: 'play' }, 'viewer1');
  const all = d.logText(); assert.ok(all.startsWith(one), 'the first line is as it was'); assert.equal(all.split('\n').filter(Boolean).length, 3); assert.ok(all.endsWith('\n'), 'each line ends with a newline'); assert.equal(statSync(d.logFile).mode & 0o777, 0o600);
  assert.deepEqual(d.log().map((l) => l.listener), ['local', 'public', 'local']);
});
