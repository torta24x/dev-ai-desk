// DCD-T3 [sev:high] Dev Desk T-0450: the register reader (src/decisions.mjs): reads only when the file changed, never throws, keeps the last good rows, lets out only the row shape.
// Owner words (2027-01-02, verbatim): "when the ticket says it's blocked, it should have its artifact page inside the ticket itself so that I can click on the ticket go to the artifact page and make the required decision done that, and also waiting should be on that."
// DCD-T3 s1 no file key: [] and no stat. s2 no file there. s3 a stat each call, a read only for a new size or time. s4 the real fs, default arguments.
// DCD-T3 s5 each failure (half-written, over max, not a list, stat error): the last good rows and ONE log line with no path and no content.
// DCD-T3 s6 the row shape: no private key comes out. s7 bad keys, bad rows, open, archived, notice, limits (200 rows, 100 keys, 160 characters).
// Planted faults and the assert that catches each one:
//  drop the stat compare (read at every call)             -> s3 "3 calls, 1 read"
//  return [] on a broken file in place of the last good   -> s5 each failure keeps the rows
//  spread the raw row into the output                     -> s6 no private mark, only the eight keys
//  read before the size check                             -> s5 over max: reads stays as it was
//  log the path or the content                            -> s5 the log line holds neither marker
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FILE, PRIVATE, ROW_KEYS, addr, clean, fakeFs, json, lineLog, rawRow, reader } from './helpers/dcd-kit.mjs';

clean();
const list = (...rows) => JSON.stringify(rows);
const open = async (o = {}) => { const { pagesReader } = await reader(); const f = fakeFs(); const l = lineLog(); return { ...f, ...l, r: pagesReader({ file: FILE, fs: f.fs, log: l.log, ...o }) }; };
const GOOD = list(rawRow({ url: addr('g1'), tickets: ['T-0001'] }));

test('DCD-T3 s1 no file key: [] each time and no stat call at all', async () => {
  const { pagesReader } = await reader(); const f = fakeFs(); f.put(GOOD); const l = lineLog(); const r = pagesReader({ fs: f.fs, log: l.log });
  for (let i = 0; i < 3; i++) assert.deepEqual(r.rows(), []); assert.equal(f.st.stats, 0, 'no stat'); assert.equal(f.st.reads, 0, 'no read');
});

test('DCD-T3 s2 the file is not there: [] and no throw, also at the next call', async () => {
  const { r, st, lines } = await open(); assert.deepEqual(r.rows(), []); assert.deepEqual(r.rows(), []); assert.ok(st.stats >= 2, 'a stat at each call'); assert.equal(st.reads, 0); assert.ok(lines.length >= 1, 'a line in the log');
});

test('DCD-T3 s3 a stat at each call; a read only for a new size or a new time', async () => {
  const { r, st, put } = await open(); put(GOOD);
  const a = r.rows(); assert.equal(a.length, 1); r.rows(); r.rows(); assert.equal(st.stats, 3, 'a stat at each call'); assert.equal(st.reads, 1, '3 calls with no change = 1 read');
  put(JSON.stringify([rawRow({ url: addr('g2'), tickets: ['T-0002'] }), rawRow({ url: addr('g3'), tickets: ['T-0003'] })]));
  const b = r.rows(); assert.equal(b.length, 2, 'a new size is seen at the next call, with the same time stamp'); assert.equal(st.reads, 2);
  r.rows(); assert.equal(st.reads, 2, 'no change, no read');
  const same = st.content.replace('g2', 'g7'); assert.equal(same.length, st.content.length); put(same, { mtimeMs: 2000 });
  const c = r.rows(); assert.equal(st.reads, 3, 'a new time with the same size is read too'); assert.equal(c.length, 2); assert.ok(JSON.stringify(c).includes('g7'));
  put(st.content, { mtimeMs: 2000 }); r.rows(); assert.equal(st.reads, 3, 'same size, same time: not read');
  assert.deepEqual(json(r.rows()), json(c), 'the same rows again');
});

test('DCD-T3 s4 the real fs, the default arguments: a file of the test own folder', async (t) => {
  const { pagesReader } = await reader(); const dir = mkdtempSync(join(tmpdir(), 'dcd-rd-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'pages.json'); const lines = []; const realLog = console.error; console.error = (...a) => lines.push(a.join(' ')); t.after(() => { console.error = realLog; });
  const r = pagesReader({ file }); assert.deepEqual(r.rows(), [], 'no file there'); writeFileSync(file, GOOD); assert.equal(r.rows().length, 1);
  writeFileSync(file, list(rawRow({ tickets: ['T-0001'] }), rawRow({ url: addr('g9'), tickets: ['T-0002'] }))); assert.equal(r.rows().length, 2, 'a new size is seen');
});

const FAILS = {
  'half-written': (f) => f.put('[{"url": "zzcontentmark", "tic'), 'not JSON at all': (f) => f.put('zzcontentmark is no json'), 'not a list': (f) => f.put('{"zzcontentmark": 1}'),
  'over max, by the stat': (f) => f.put('[]', { size: 5000 }), 'a stat error': (f) => { f.st.statError = Object.assign(new Error(`EIO, stat '${FILE}'`), { code: 'EIO' }); },
};
for (const [what, breakIt] of Object.entries(FAILS)) {
  test(`DCD-T3 s5 ${what}: the last good rows, one log line, no path and no content`, async () => {
    const x = await open({ max: 1000 }); x.put(GOOD); const good = json(x.r.rows()); assert.equal(good.length, 1); assert.equal(x.lines.length, 0, 'a good read logs nothing');
    const reads = x.st.reads; breakIt(x); let got; assert.doesNotThrow(() => { got = x.r.rows(); }); assert.deepEqual(json(got), good, 'the last good rows');
    if (what.startsWith('over max')) assert.equal(x.st.reads, reads, 'the size is checked from the stat, before any read');
    assert.equal(x.lines.length, 1, 'one log line'); const line = x.lines[0]; for (const bad of ['zzpathmark', 'pages-register', 'zzcontentmark', '/made-up']) assert.ok(!line.includes(bad), `the line holds no ${bad}: ${line}`);
    if (what !== 'a stat error') { x.r.rows(); x.r.rows(); assert.equal(x.lines.length, 1, 'the same size again: no second line'); }
  });
}

test('DCD-T3 s5b before any good read a failure gives []; a new broken size gives a second line; a good file heals', async () => {
  const x = await open(); x.put('[{"url"'); assert.deepEqual(x.r.rows(), [], '[] before the first good read'); assert.equal(x.lines.length, 1);
  x.put('[{"url", "zzmore"'); assert.deepEqual(x.r.rows(), []); assert.equal(x.lines.length, 2, 'a new (time, size) pair = a new line');
  x.put(GOOD); assert.equal(x.r.rows().length, 1, 'a good file is read again'); x.put('{"a":1}'); assert.equal(x.r.rows().length, 1, 'the good rows stay'); assert.equal(x.lines.length, 3);
  const big = await open({ max: 50 }); big.put(GOOD); assert.deepEqual(big.r.rows(), [], 'over max at the first read: [] and no read'); assert.equal(big.st.reads, 0);
});

test('DCD-T3 s6 only the row shape comes out: none of the private keys', async () => {
  const x = await open(); x.put(list(rawRow({ zzextra: 'zzextramark', archivedAt: '2027-01-01T09:00:00.000Z' }))); const [row] = json(x.r.rows());
  for (const k of Object.keys(row)) assert.ok(ROW_KEYS.includes(k), `no such key in a row: ${k}`);
  for (const k of ['url', 'archived', 'notice', 'open', 'tickets', 'answered']) assert.ok(k in row, `a row has ${k}`);
  for (const [k, mark] of Object.entries(PRIVATE)) { assert.ok(!(k in row), k); assert.ok(!JSON.stringify(row).includes(mark), mark); } assert.ok(!JSON.stringify(row).includes('zzextramark'));
  assert.deepEqual([row.url, row.title, row.archived, row.notice, row.open, row.archivedAt], [addr('pg1'), 'Made-up page', false, false, 5, '2027-01-01T09:00:00.000Z']);
  assert.deepEqual(row.tickets, [{ key: 'T-0001' }, { key: 'T-0007' }], 'plain texts become { key }'); assert.deepEqual(row.answered, []);
});

test('DCD-T3 s7 bad keys and rows are left out and the rest stays; open, archived, notice, limits', async () => {
  const x = await open();
  const bad = ['T-0001', 'bad', 'T-1234567890', 'T-', 't-0002', 5, null, { key: 'T-0002', open: 2, question: 'Which?' }, { key: 'x' }, { key: 'T-0003', open: -1 }, { key: 'T-0004', open: 1.5 }, { key: 'T-0005', open: '3' }, { key: 'T-123456789' }];
  x.put(JSON.stringify([rawRow({ tickets: bad, answered: ['T-0010', { key: 'T-0011', at: '2027-01-01T09:00:00.000Z' }, { key: 'nope' }, 7] }), 5, null, 'text', [], rawRow({ url: addr('g2'), tickets: ['T-0020'], archived: 'true', kind: 'notice', open: 0 }),
    rawRow({ url: addr('g3'), tickets: [], archived: true, kind: 'question', open: 'many' }), rawRow({ url: addr('g4'), tickets: [], open: -3 }), rawRow({ url: addr('g5'), tickets: [], open: 2.5 })]));
  const rows = json(x.r.rows()); assert.equal(rows.length, 5, 'bad rows left out, good rows stay');
  assert.deepEqual(rows[0].tickets, [{ key: 'T-0001' }, { key: 'T-0002', open: 2, question: 'Which?' }, { key: 'T-0003' }, { key: 'T-0004' }, { key: 'T-0005' }, { key: 'T-123456789' }], 'a bad key is left out, a bad own open is left off');
  assert.deepEqual(rows[0].answered, [{ key: 'T-0010' }, { key: 'T-0011', at: '2027-01-01T09:00:00.000Z' }]);
  assert.deepEqual([rows[1].archived, rows[1].notice, rows[1].open], [false, true, 0], 'archived is === true; notice is kind === notice; open 0 is kept');
  assert.deepEqual([rows[2].archived, rows[2].notice, rows[2].open], [true, false, null], 'open that is no number is null');
  assert.equal(rows[3].open, null); assert.equal(rows[4].open, null);
  const y = await open(); y.put(JSON.stringify([rawRow({ title: 't'.repeat(300), tickets: [{ key: 'T-0001', question: 'q'.repeat(300) }] })])); const [r0] = json(y.r.rows());
  assert.equal(r0.title.length, 160); assert.equal(r0.tickets[0].question.length, 160);
  const z = await open(); z.put(JSON.stringify(Array.from({ length: 201 }, (_, i) => rawRow({ url: addr(`n${i}`), tickets: ['T-0001'] })))); assert.equal(z.r.rows().length, 200, '201 rows give 200');
  const w = await open({ max: 1e6 }); w.put(JSON.stringify([rawRow({ tickets: Array.from({ length: 101 }, (_, i) => `T-${i + 1}`), answered: Array.from({ length: 101 }, (_, i) => `T-${i + 1}`) })])); const [k] = json(w.r.rows());
  assert.equal(k.tickets.length, 100, '101 keys give 100'); assert.equal(k.answered.length, 100);
});
