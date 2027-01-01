// NH-T5 [sev:critical] Dev Desk T-0432 step NH: who may read and press the keepers, on both listeners (build prompt 4.4,).
// Owner words (verbatim): "As we are not working independently, we need my constant support. Why is that so?"
// s1 keepers off: the answers are { off: true } and 404, and no file is made · s2 an owner reads the rows on both doors; the flag path never leaves the desk
// s3 a person who is not an owner, a view user, an agent, a name that is not known, nobody: refused, flag untouched · s4 another origin: refused, flag untouched
// s5 bad input: 400 and 404 · s6 an owner pauses and plays on both doors
// Each case is a real start of the desk (node src/server.mjs) on a scratch home. Mutant M2: the owner check of POST /api/keepers/switch is taken out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { ALPHA_LABEL, keepersDesk, look, paused } from './fixtures/keepers-desk.mjs';

const DOORS = ['local', 'public'];
const ROW_KEYS = ['canSwitch', 'id', 'label', 'since', 'state']; // door ruling: id, label, state, since, canSwitch and nothing else
const untouched = (d) => ['alpha', 'bravo', 'gone'].every((id) => look(d.flag(id)) === null) && !existsSync(d.flags + '/no-such-folder');

test('NH-T5 s1 keepers off: GET says off, POST is 404, nothing is written', async (t) => {
  const d = await keepersDesk(t, { keepers: null });
  for (const door of DOORS) {
    const g = await d.get(door); assert.equal(g.status, 200, `${door} GET`); assert.deepEqual(g.json, { off: true });
    const p = await d.post(door, { id: 'alpha', action: 'pause' }); assert.equal(p.status, 404, `${door} POST`); assert.equal(p.json?.error, 'not_found');
  }
  assert.ok(untouched(d)); assert.deepEqual(d.log(), [], 'off: no log line');
  assert.equal((await d.call('local', 'GET', '/api/board')).status, 200, 'the rest of the desk answers as before');
});

test('NH-T5 s2 an owner reads the rows on both doors; the flag path never leaves the desk', async (t) => {
  const d = await keepersDesk(t);
  for (const door of DOORS) {
    const g = await d.get(door); assert.equal(g.status, 200, `${door} GET`);
    assert.deepEqual(g.json.rows.map((r) => r.id), ['alpha', 'bravo', 'gone'], 'the order of the config');
    for (const r of g.json.rows) { assert.deepEqual(Object.keys(r).sort(), ROW_KEYS, 'the fields of list()'); assert.equal(paused(r), false); assert.equal(r.since, null); }
    assert.equal(g.json.rows[0].label, ALPHA_LABEL);
    assert.ok(!g.text.includes(d.flags) && !/stopped/.test(g.text), 'no path in the answer');
  }
  assert.ok(untouched(d), 'a read writes nothing');
});

test('NH-T5 s3 not an owner: refused on both doors, and the flag stays as it was', async (t) => {
  const d = await keepersDesk(t);
  for (const door of DOORS) for (const who of ['viewer1', 'agent1']) {
    if (door === 'public' && who === 'agent1') continue; // an agent has no passcode, so no session on the public door
    const g = await d.get(door, who); const guestDoor = door === 'public'; assert.ok(guestDoor ? [403, 404].includes(g.status) : g.status === 403, `${door} ${who} GET ${g.status}`); if (g.status === 403) assert.equal(g.json?.error, 'owner_only'); // the public door's guest check may answer 404 first (GVW-T9) assert.ok(!g.text.includes(d.flags));
    const p = await d.post(door, { id: 'alpha', action: 'pause' }, who); assert.ok(guestDoor ? [403, 404].includes(p.status) : p.status === 403, `${door} ${who} POST ${p.status}`); if (p.status === 403) assert.equal(p.json?.error, 'owner_only');
  }
  // A name the desk does not know, and nobody: on the local door a header, on the public door a session that does not exist.
  for (const who of ['zz', null]) for (const door of DOORS) {
    const g = await d.get(door, who, door === 'public' ? { headers: { cookie: 'desk_x=' + 'z'.repeat(48) } } : {}); assert.ok([401, 403].includes(g.status), `${door} ${who} GET ${g.status}`); assert.ok(!g.text.includes(d.flags));
    const p = await d.post(door, { id: 'alpha', action: 'pause' }, who, door === 'public' ? { headers: { cookie: 'desk_x=' + 'z'.repeat(48) } } : {}); assert.ok([401, 403].includes(p.status), `${door} ${who} POST ${p.status}`);
  }
  // A forged name header on the public door is no sign-in.
  const forged = await d.call('public', 'POST', '/api/keepers/switch', { who: null, headers: { 'x-desk-user': 'owner1' }, body: { id: 'alpha', action: 'pause' } }); assert.ok([401, 403].includes(forged.status), `forged ${forged.status}`);
  assert.ok(untouched(d), 'no flag was made');
});

test('NH-T5 s4 another origin, or none: refused with bad_origin, flag untouched', async (t) => {
  const d = await keepersDesk(t);
  for (const door of DOORS) {
    const other = await d.post(door, { id: 'alpha', action: 'pause' }, 'owner1', { origin: 'https://evil.example' }); assert.equal(other.status, 403, `${door} other origin`); assert.ok(door === 'local' ? ['bad_origin', 'bad_host'].includes(other.json?.error) : other.json?.error === 'bad_origin', `${door} ${other.text}`); // the local door's host check may answer first: bad_host
    const none = await d.post(door, { id: 'alpha', action: 'pause' }, 'owner1', { own: false, headers: { 'content-type': 'application/json' } }); assert.equal(none.status, 403, `${door} no origin`); assert.ok(['bad_origin', 'bad_host'].includes(none.json?.error), `${door} ${none.text}`);
  }
  assert.ok(untouched(d));
});

test('NH-T5 s5 bad input: 400 for a shape that is wrong, 404 for an id that is right in shape but not in the list', async (t) => {
  const d = await keepersDesk(t);
  const bad = [{ id: 'alpha', action: 'burn' }, { id: 'alpha' }, { action: 'pause' }, { id: 42, action: 'pause' }, { id: '../alpha', action: 'pause' }, { id: 'Alpha Keeper', action: 'pause' }, { id: null, action: 'play' }, { id: 'alpha', action: ['pause'] }, []];
  for (const door of DOORS) {
    for (const body of bad) { const r = await d.post(door, body); assert.equal(r.status, 400, `${door} ${JSON.stringify(body)} -> ${r.status}`); assert.equal(r.json?.error, 'bad_input'); }
    const raw = await d.post(door, undefined, 'owner1', { raw: '{not json' }); assert.equal(raw.status, 400, `${door} raw`);
    const unknown = await d.post(door, { id: 'zulu', action: 'pause' }); assert.equal(unknown.status, 404, `${door} unknown id`); assert.equal(unknown.json?.error, 'not_found');
  }
  assert.ok(untouched(d), 'no flag was made by a bad call');
});

test('NH-T5 s6 an owner pauses and plays on both doors', async (t) => {
  const d = await keepersDesk(t);
  for (const [door, id] of [['local', 'alpha'], ['public', 'bravo']]) {
    const p = await d.post(door, { id, action: 'pause' }); assert.equal(p.status, 200, `${door} pause ${p.text}`);
    const row = p.json.rows.find((r) => r.id === id); assert.equal(paused(row), true); assert.match(row.since, /^\d{4}-\d\d-\d\dT/);
    assert.equal(look(d.flag(id))?.kind, 'file', `${door} the flag is there`); assert.ok(!p.text.includes(d.flags));
    assert.deepEqual(readdirSync(d.flags + '/' + id), ['stopped']);
    const back = await d.post(door, { id, action: 'play' }); assert.equal(back.status, 200, `${door} play`); assert.equal(paused(back.json.rows.find((r) => r.id === id)), false); assert.equal(look(d.flag(id)), null, `${door} the flag is gone`);
  }
});
