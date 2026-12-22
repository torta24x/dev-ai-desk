// REP-T1 [sev:high] Dev Desk T-0205: the reader of <inbox>/reports.json (src/reports.mjs).
// Owner words (2026-12-22, verbatim): "add thsi URL to dev desk , with other report based cron jobn URL in repot section on dev desk"
// REP-T1 s1 a good file: its rows in file order, exactly the 7 shown keys.
// REP-T1 s2 missing, unreadable, bad JSON, wrong shape or too big: no reports, no throw, no path in the answer.
// REP-T1 s3 a row with a bad id or name goes, the good rows stay; a second row with the same id goes; at most 200 rows.
// REP-T1 s4 safeUrl: http and https only; a row with a bad url stays with url null.
// REP-T1 s5 job, note, updatedAt and unknown keys never leave the reader.
// REP-T1 s6 a changed file shows on the next call.
// REP-T1 s7 a wrong optional field is null, never a cut or guessed text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const R = await import('../src/reports.mjs').catch((e) => ({ missing: e.message }));
const KEYS = ['id', 'lastPublished', 'name', 'schedule', 'share', 'url', 'what'];
const row = (id, more = {}) => ({ id, name: `Report ${id}`, what: `What ${id} shows`, url: `https://example.test/${id}`, schedule: 'every day 07:00', lastPublished: '2026-12-22', share: 'owner', ...more });

function box(t) {
  assert.equal(R.missing, undefined, 'src/reports.mjs exists and loads');
  const dir = mkdtempSync(join(tmpdir(), 'rep-t1-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'reports.json');
  return { dir, file, put: (v) => writeFileSync(file, typeof v === 'string' ? v : JSON.stringify(v)), read: () => R.readReports(file), rows: (list) => { writeFileSync(file, JSON.stringify({ reports: list })); return R.readReports(file).reports; } };
}

test('REP-T1 s1 a good file gives its rows in file order with exactly the 7 keys', (t) => {
  const b = box(t); assert.equal(R.REPORTS_FILE, 'reports.json');
  const list = [row('zulu'), row('alpha', { share: 'public' }), row('mike.2_x-1')];
  assert.deepEqual(b.rows(list), list);
  for (const r of b.read().reports) assert.deepEqual(Object.keys(r).sort(), KEYS);
  assert.deepEqual(Object.keys(b.read()), ['reports']);
});

test('REP-T1 s2 a missing, unreadable, broken, wrong or too big file gives no reports, no throw and no path', (t) => {
  const b = box(t); const none = (what, got) => { assert.deepEqual(got, { reports: [] }, what); assert.ok(!JSON.stringify(got).includes(b.dir), `${what}: no path`); };
  none('no file', b.read()); none('null', R.readReports(null)); none('undefined', R.readReports(undefined));
  mkdirSync(join(b.dir, 'folder.json')); none('a folder', R.readReports(join(b.dir, 'folder.json')));
  for (const [what, v] of [['empty', ''], ['bad JSON', '{"reports": ['], ['null in the file', 'null'], ['a list', [row('a')]], ['a text', '"x"'], ['no reports key', {}], ['reports null', { reports: null }], ['reports an object', { reports: { a: row('a') } }], ['reports a text', { reports: 'abc' }]]) { b.put(v); none(what, b.read()); }
});

test('REP-T1 s2 262144 bytes is read, one byte more is not', (t) => {
  const b = box(t); const text = JSON.stringify({ reports: [row('a')] });
  b.put(text.padEnd(262144, ' ')); assert.equal(b.read().reports.length, 1, 'at the limit');
  b.put(text.padEnd(262145, ' ')); assert.deepEqual(b.read(), { reports: [] }, 'over the limit');
});

test('REP-T1 s3 bad rows go and the good ones stay', (t) => {
  const b = box(t); const { name, ...noName } = row('no-name'); const { id, ...noId } = row('x');
  const bad = { 'no name': noName, 'name a number': row('n1', { name: 7 }), 'name blank': row('n2', { name: '   ' }), 'name 121 long': row('n3', { name: 'n'.repeat(121) }), 'name on two lines': row('n4', { name: 'one\ntwo' }), 'name with a control character': row('n5', { name: 'a\u0007b' }), 'name with a direction mark': row('n6', { name: 'a\u202eb' }), 'name with a hidden space': row('n7', { name: 'a\u200bb' }),
    'no id': noId, 'id with a space': row('a b'), 'id a number': row(5), 'id empty': row(''), 'id 61 long': row('i'.repeat(61)), 'id with a slash': row('../a'), 'null': null, 'a text': 'row', 'a number': 4, 'a list': [row('q')] };
  for (const [what, r] of Object.entries(bad)) assert.deepEqual(b.rows([row('first'), r, row('last')]).map((x) => x.id), ['first', 'last'], what);
  const edge = b.rows([row('i'.repeat(60), { name: `  ${'n'.repeat(120)}  ` })]); assert.equal(edge[0]?.name, 'n'.repeat(120), 'the longest id and name stay, trimmed');
});

test('REP-T1 s3 a second row with the same id goes; at most 200 rows', (t) => {
  const b = box(t);
  assert.deepEqual(b.rows([row('a', { name: 'First' }), row('b'), row('a', { name: 'Second' })]).map((r) => r.name), ['First', 'Report b']);
  const many = b.rows(Array.from({ length: 203 }, (_, i) => row(`r${i}`))); assert.equal(many.length, 200); assert.equal(many[199].id, 'r199');
});

// The same table as REP-T4 s6 (the page has its own copy of the rule).
const PASS = [['https://example.test/a', 'https://example.test/a'], ['http://example.test/a?b=1#c', 'http://example.test/a?b=1#c'], ['HTTPS://EXAMPLE.TEST/a', 'https://example.test/a'], [`https://example.test/${'a'.repeat(479)}`, `https://example.test/${'a'.repeat(479)}`]];
const REFUSE = ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', '\tjavascript:alert(1)', 'data:text/html,x', 'file:///etc/hosts', 'vbscript:x', 'blob:https://example.test/x', 'ftp://example.test/a', '//example.test/a', '/a', 'example.test/a', 'https://', '', ' https://example.test', 'https://example.test\n', 'https://example.test/a b', 'https://example.test/\u0000a', 'https://example.test/\u009fa', 'https://example.test/\u200ba', 'https://example.test/\u202ea', 'https://example.test/\u2066a',
  'https://user:pass@example.com/', 'https://u@example.com/', `https://example.test/${'a'.repeat(480)}`, 7, null, undefined, {}, ['https://example.test/a']];

test('REP-T1 s4 safeUrl passes http and https only, as the parsed address', () => {
  assert.equal(R.missing, undefined, 'src/reports.mjs exists and loads'); assert.equal(PASS[3][0].length, 500);
  for (const [u, want] of PASS) assert.equal(R.safeUrl(u), want, u);
  for (const u of REFUSE) assert.equal(R.safeUrl(u), null, JSON.stringify(u));
});

test('REP-T1 s4 a row with a bad url stays, with its name and url null', (t) => {
  const b = box(t);
  for (const url of REFUSE) { const got = b.rows([row('a', { url })]); assert.equal(got.length, 1, JSON.stringify(url)); assert.equal(got[0].name, 'Report a'); assert.equal(got[0].url, null, JSON.stringify(url)); }
  assert.equal(b.rows([row('a', { url: 'HTTPS://EXAMPLE.TEST/a' })])[0].url, 'https://example.test/a');
});

test('REP-T1 s5 job, note, updatedAt and unknown keys never leave the reader', (t) => {
  const b = box(t); b.put({ updatedAt: 'PLANTED-TOP', owner: 'PLANTED-TOP', reports: [row('a', { job: 'PLANTED-JOB', note: 'PLANTED-NOTE', updatedAt: 'PLANTED-AT', extra: 'PLANTED-EXTRA' })] });
  const got = b.read(); assert.equal(got.reports.length, 1); assert.deepEqual(Object.keys(got), ['reports']); assert.deepEqual(Object.keys(got.reports[0]).sort(), KEYS); assert.ok(!JSON.stringify(got).includes('PLANTED'));
});

test('REP-T1 s6 a changed file shows on the next call', (t) => {
  const b = box(t); assert.equal(b.rows([row('a')]).length, 1);
  b.put({ reports: [row('b'), row('c')] }); assert.deepEqual(b.read().reports.map((r) => r.id), ['b', 'c']);
  rmSync(b.file); assert.deepEqual(b.read(), { reports: [] });
});

test('REP-T1 s7 a wrong optional field is null, a good one is trimmed', (t) => {
  const b = box(t); const one = (more) => b.rows([row('a', more)])[0];
  const bad = { what: [undefined, 5, '', '  ', 'w'.repeat(301), 'one\ntwo', 'a\u0007b'], schedule: [undefined, 5, '', 's'.repeat(121), 'one\ntwo', 'a\u0007b'], lastPublished: [undefined, 20261222, '2026-1-2', '22-12-2026', '2026-12-22T07:00', 'today'], share: [undefined, 'Public', 'all', true, ''] };
  for (const [key, list] of Object.entries(bad)) for (const v of list) { const got = one({ [key]: v }); assert.equal(got[key], null, `${key} ${JSON.stringify(v)}`); assert.equal(got.name, 'Report a'); assert.deepEqual(Object.keys(got).sort(), KEYS); }
  assert.equal(one({ what: ` ${'w'.repeat(300)} ` }).what, 'w'.repeat(300)); assert.equal(one({ schedule: ` ${'s'.repeat(120)} ` }).schedule, 's'.repeat(120)); assert.equal(one({ share: 'public' }).share, 'public');
});
