// NH-T19 [sev:critical] Dev Desk T-0432 step NH, door ruling: GET /api/keepers answers id, label, state and since, and nothing else.
// s1 the keys of each row; no path, no command, no folder name, at both doors · s2 the same after a Pause · s3 view users and agents get 403 at both doors, and see nothing
// Each case is a real start of the desk on a scratch home.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepersDesk, paused } from './fixtures/keepers-desk.mjs';

const KEYS = ['canSwitch', 'id', 'label', 'since', 'state'];
const clean = (d, text) => { assert.ok(!text.includes(d.flags), 'no path'); assert.ok(!/stopped|command|cmd|flag|resumeHours|\/made|\/tmp/i.test(text), `a word of the config in: ${text.slice(0, 160)}`); };

test('NH-T19 s1 each row holds id, label, state and since; no path, no command', async (t) => {
  const d = await keepersDesk(t);
  for (const door of ['local', 'public']) {
    const g = await d.get(door); assert.equal(g.status, 200); assert.deepEqual(Object.keys(g.json).sort(), ['rows'], 'the answer holds rows and nothing else');
    assert.deepEqual(g.json.rows.map((r) => r.id), ['alpha', 'bravo', 'gone']);
    for (const r of g.json.rows) { assert.deepEqual(Object.keys(r).sort(), KEYS, `${door} ${r.id}`); assert.equal(typeof r.state, 'string'); assert.equal(paused(r), false); assert.equal(r.since, null); assert.equal(typeof r.label, 'string'); }
    clean(d, g.text);
  }
});

test('NH-T19 s2 after a Pause the row says so and gives the time; still nothing else', async (t) => {
  const d = await keepersDesk(t); await d.post('local', { id: 'alpha', state: 'pause' });
  for (const door of ['local', 'public']) {
    const g = await d.get(door); const a = g.json.rows.find((r) => r.id === 'alpha'); const b = g.json.rows.find((r) => r.id === 'bravo');
    assert.deepEqual(Object.keys(a).sort(), KEYS); assert.equal(paused(a), true); assert.match(a.since, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/); assert.equal(paused(b), false); assert.notEqual(a.state, b.state); clean(d, g.text);
  }
  const p = await d.post('public', { id: 'bravo', state: 'pause' }); assert.equal(p.status, 200, p.text); for (const r of p.json.rows) assert.deepEqual(Object.keys(r).sort(), KEYS, 'the answer of a press holds the same rows'); clean(d, p.text);
});

test('NH-T19 s3 view users and agents get 403 at both doors', async (t) => {
  const d = await keepersDesk(t);
  for (const door of ['local', 'public']) {
    const v = await d.get(door, 'viewer1'); assert.ok(door === 'public' ? [403, 404].includes(v.status) : v.status === 403, `${door} viewer1 ${v.status}`); if (v.status === 403) assert.equal(v.json?.error, 'owner_only'); // the public guest check may answer 404 first (GVW-T9) assert.ok(!v.json?.rows); clean(d, v.text);
  }
  const a = await d.get('local', 'agent1'); assert.equal(a.status, 403, 'agent1 local'); assert.ok(!a.json?.rows); clean(d, a.text);
  const pub = await d.call('public', 'GET', '/api/keepers', { who: null, headers: { 'x-desk-user': 'agent1' } }); assert.ok([401, 403].includes(pub.status), `a forged agent name on the public door: ${pub.status}`); assert.ok(!pub.json?.rows);
  for (const door of ['local', 'public']) { const p = await d.post(door, { id: 'alpha', state: 'pause' }, 'viewer1'); assert.ok(door === 'public' ? [403, 404].includes(p.status) : p.status === 403, `${door} viewer1 POST ${p.status}`); }
});
