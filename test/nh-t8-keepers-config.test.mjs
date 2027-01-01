// NH-T8 [sev:high] Dev Desk T-0432 step NH: the keepers block of config.json (build prompt 4.1). A bad value stops the start with bad_config; a good one is read as written.
// s1 keepersOf: absent = null, a good block = checked rows with absolute flags · s2 each bad value of the table stops the start (keepersOf throws bad_config)
// s3 a real start ends for three of them, and a desk with a good block starts · s4 config.example.json has no keepers key; docs/config.md names each key
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, startWith } from './fixtures/keepers-desk.mjs';

const load = () => import('../src/keepers.mjs'); // in each case, so a missing file fails it by name
const row = (over = {}) => ({ id: 'alpha', label: 'Alpha keeper', flag: '/made/up/alpha/stopped', resumeHours: 24, ...over });
const block = (...rows) => ({ rows: rows.length ? rows : [row()] });
const HOME = '/made/up/home';

test('NH-T8 s1 keepersOf: no key is null, a good block comes back as written with absolute flags', async () => {
  const { keepersOf } = await load();
  assert.equal(keepersOf({}, { home: HOME }), null); assert.equal(keepersOf({ keepers: undefined }, { home: HOME }), null);
  const list = keepersOf({ keepers: block(row(), row({ id: 'b-2', label: 'Second', flag: '~/made/up/b/stopped', resumeHours: null })) }, { home: HOME }); assert.ok(Array.isArray(list), 'the checked rows'); assert.equal(list.length, 2);
  assert.equal(list[0].id, 'alpha'); assert.equal(list[0].flag, '/made/up/alpha/stopped'); assert.equal(list[0].resumeHours, 24);
  assert.equal(list[1].flag, `${HOME}/made/up/b/stopped`, '~/ is the home'); assert.equal(list[1].resumeHours, null);
  const twenty = Array.from({ length: 20 }, (_, i) => row({ id: `k${i}`, flag: `/made/up/${i}/stopped` })); assert.doesNotThrow(() => keepersOf({ keepers: { rows: twenty } }, { home: HOME }), '20 rows are the most');
  assert.doesNotThrow(() => keepersOf({ keepers: block(row({ label: 'x'.repeat(40), id: 'a'.padEnd(31, 'b') })) }, { home: HOME }), 'the limits themselves are good');
});

const BAD = {
  'keepers is a text': 'no', 'keepers is a list': [], 'keepers is null': null, 'an unknown key under keepers': { rows: [row()], extra: 1 }, 'no rows key': {},
  'rows is not a list': { rows: 'x' }, 'no row': { rows: [] }, '21 rows': { rows: Array.from({ length: 21 }, (_, i) => row({ id: `k${i}`, flag: `/made/up/${i}/stopped` })) },
  'a row that is not an object': { rows: ['alpha'] }, 'an unknown key in a row': block(row({ color: 'red' })),
  'two rows with one id': block(row(), row({ flag: '/made/up/other/stopped' })), 'two rows with one flag': block(row(), row({ id: 'b' })),
  'id with a capital': block(row({ id: 'Alpha' })), 'id with a space': block(row({ id: 'a b' })), 'id that starts with a digit': block(row({ id: '1a' })), 'id of 32 letters': block(row({ id: 'a'.repeat(32) })), 'id that is not text': block(row({ id: 5 })), 'no id': block(row({ id: undefined })),
  'empty label': block(row({ label: '' })), 'label of 41 letters': block(row({ label: 'x'.repeat(41) })), 'label with a control character': block(row({ label: 'a\u0007b' })), 'label that is not text': block(row({ label: 3 })),
  'relative flag': block(row({ flag: 'alpha/stopped' })), 'flag with ..': block(row({ flag: '/made/up/../stopped' })), 'flag with a NUL': block(row({ flag: '/made/up/a\0/stopped' })), 'no flag': block(row({ flag: undefined })), 'flag that is not text': block(row({ flag: 4 })),
  'resumeHours 0': block(row({ resumeHours: 0 })), 'resumeHours negative': block(row({ resumeHours: -1 })), 'resumeHours a text': block(row({ resumeHours: '24' })), 'resumeHours not a number': block(row({ resumeHours: NaN })),
};
test('NH-T8 s2 each bad value stops the start: keepersOf throws bad_config and names the key', async () => {
  const { keepersOf } = await load(); const wrongly = [];
  for (const [what, keepers] of Object.entries(BAD)) {
    try { keepersOf({ keepers }, { home: HOME }); wrongly.push(`${what}: no error`); } catch (e) { if (e.code !== 'bad_config') wrongly.push(`${what}: code ${e.code} ${String(e.message).slice(0, 80)}`); else if (!/keepers/.test(e.message)) wrongly.push(`${what}: the words do not name the key`); }
  }
  assert.deepEqual(wrongly, []);
});

test('NH-T8 s3 a real start ends for a bad block and the words name the key', async () => {
  for (const [what, keepers] of [['a text', BAD['keepers is a text']], ['one id twice', BAD['two rows with one id']], ['an unknown key', BAD['an unknown key under keepers']], ['a flag with ..', BAD['flag with ..']]]) {
    const r = await startWith(keepers); assert.equal(r.ended, true, `${what}: the desk must not start`); assert.notEqual(r.status, 0); assert.match(r.out, /keepers/, `${what}: the words name the key`); assert.doesNotMatch(r.out, /Dev-orch on http|Dev Desk on http/);
  }
});

test('NH-T8 s4 the example config has no keepers key; docs/config.md names each key', () => {
  const example = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8')); assert.ok(!('keepers' in example), 'off is the default');
  const doc = readFileSync(join(ROOT, 'docs', 'config.md'), 'utf8');
  for (const k of ['keepers', 'keepers.rows', 'id', 'label', 'flag', 'resumeHours']) assert.match(doc, new RegExp(`\\b${k.replace('.', '\\.')}\\b`), `docs/config.md says ${k}`);
  assert.match(doc, /keepers[\s\S]{0,400}(?:Pause|stopped)/, 'the table says what a keeper is');
  const safe = readFileSync(join(ROOT, 'SECURITY.md'), 'utf8'); assert.match(safe, /keepers?/i, 'SECURITY.md has a part on the keepers');
  assert.match(readFileSync(join(ROOT, 'docs', 'public-access.md'), 'utf8'), /keepers?/i, 'docs/public-access.md has a part on the keepers');
});
