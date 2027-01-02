// OWM-T2 [sev:high] Dev Desk T-0447 slice 2 (R3, R4, R5): the reader keeps what it read, reads only the new tail, holds its limits, and keeps no text.
// Owner words (brief-2 line 3, words 1, verbatim): "In the dev desk, we have the activity. In activity, the start is owner as, right? Rather than owner as, it should be the repo. Name, right, in a very short box. A repo name and then the following content. And if possible, we can have all the repo name as one. So for example, there are 10 chains working on the same repo. It should have one box as repo and then spanning into all 10 chain first prompt and then all the successive messages in front of it."
// §1 a grown file is read from doneTo only (the spy io counts the bytes asked). Mutant: doneTo ignored (the scan always starts at 0).
// §2 a file that grows between two pieces of one scan: nothing past the size at open is read; the next refresh takes the rest; no block twice. Mutant: the read goes on to the end of the file, not the size at open.
// §3 a block and a letter of 2, 3 and 4 bytes cut by the piece limit (limits.piece small) read whole, for each piece size. Mutant: each piece decoded alone as text.
// §4 a shrunk file is read from 0; same size and a new mtime: from 0; a file gone: its rows go. Mutants: only the size is compared; the rows of a gone file stay.
// §5 fileBytes: the rest waits and over is 1; a JSON line over lineBytes is bad and the scan goes on. Mutants: fileBytes ignored; lineBytes ignored.
// §6 stats(), refresh(), counts() and every value before read() hold no word of a fixture text. Mutant: the text kept in the index.
// §7 a broken JSON line throws nothing and no console call carries a word of it (R4). Mutant: the error of JSON.parse logged.
// §8 two refresh() at once make one scan. Mutant: no guard against a second scan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openOwnerWords } from '../src/owner-words.mjs';
import { NOW, tmp, TICKETS, BEGIN, END, block, raw, reply, put, add, bump, spyIo, openReader, messagesOf, totalOf, watchConsole, WORDS, uid } from './helpers/owm.mjs';
import { statSync, unlinkSync, writeFileSync } from 'node:fs';

const DAY = '2027-01-02';
const many = (n, from = 1) => Array.from({ length: n }, (_, i) => block({ uuid: uid('m'), text: `T-0447 ${WORDS(from + i)} line of the big file ${from + i}` }) + reply(`reply ${from + i}, a line that is a reply of an agent, long enough to count`)).join('');

test('OWM-T2 §1 a grown file is read from doneTo only', async (t) => {
  const spy = spyIo(); const { ow, dir } = await openReader(t, { io: spy.io, limits: { piece: 256 } });
  const file = put(dir, DAY, many(60)); const size = statSync(file).size; assert.ok(size > 15_000);
  await ow.refresh(); assert.equal(await totalOf(ow), 60); assert.ok(spy.calls.asked >= size * 0.9, 'the first scan reads the file');
  spy.reset(); const grow = block({ uuid: uid('g'), text: `T-0447 ${WORDS(99)} the new one` }); add(file, grow); const growth = Buffer.byteLength(grow);
  await ow.refresh(); const asked = spy.calls.asked; // before read(): it reads each block again at its place
  assert.equal(await totalOf(ow), 61);
  assert.ok(asked >= growth, 'the new tail is read'); assert.ok(asked <= growth + 2 * 256, `asked ${asked} bytes for ${growth} new ones`);
  spy.reset(); await ow.refresh(); assert.ok(spy.calls.asked <= 2 * 256, 'nothing new: no read of the file');
});

test('OWM-T2 §2 a file that grows between two pieces: nothing past the size at open is read, the next refresh takes the rest, no block twice', async (t) => {
  let file = null, done = false, grown = null;
  const spy = spyIo({ afterRead: (path, nth) => { if (!done && nth === 1) { done = true; add(path, grown); } } });
  const { ow, dir } = await openReader(t, { io: spy.io, limits: { piece: 128 } });
  grown = block({ uuid: uid('w'), text: `T-0447 ${WORDS(7)} written during the scan` });
  file = put(dir, DAY, many(3)); const open = statSync(file).size;
  await ow.refresh(); assert.equal(done, true, 'the file grew while it was read');
  const got = Object.values(spy.calls.gotBy).reduce((a, b) => a + b, 0); assert.ok(got <= open, `read ${got} bytes, the size at open was ${open}`);
  assert.equal(await totalOf(ow), 3, 'the block written during the scan is not in this scan');
  await ow.refresh(); const texts = await messagesOf(ow); assert.equal(texts.length, 4); assert.equal(new Set(texts).size, 4, 'no block twice'); assert.ok(texts.at(-1).includes(WORDS(7)));
  await ow.refresh(); assert.equal(await totalOf(ow), 4); assert.equal(ow.stats().good, 4);
});

test('OWM-T2 §3 a block and a letter of 2, 3 and 4 bytes cut by the piece limit read whole, for each piece size', async (t) => {
  const odd = 'café ☕ \u{1F600} T-0447 end'; // 2, 3 and 4 bytes; written as raw UTF-8 in the JSON line (a writer that does not escape)
  const parts = [reply('an agent line with é and € and \u{1F600} in it'), block({ uuid: 'cut-uuid-01', text: `T-0447 ${odd}` }, { ascii: false }), reply('ééé'), block({ uuid: 'cut-uuid-02', text: 'T-0447 plain ascii text' }), reply(), block({ uuid: 'cut-uuid-03', text: 'T-0447 escaped é \u{1F600}' })];
  const want = [`T-0447 ${odd}`, 'T-0447 plain ascii text', 'T-0447 escaped é \u{1F600}'];
  for (const piece of [2, 3, 5, 7, 11, 16, 33, 64, 100, 257, 4096]) {
    const { ow, dir } = await openReader(t, { limits: { piece } }); put(dir, DAY, ...parts); await ow.refresh();
    assert.deepEqual(await messagesOf(ow), want, `piece ${piece}`); assert.equal(ow.stats().good, 3, `piece ${piece}`); assert.equal(ow.stats().bad, 0, `piece ${piece}`);
  }
});

test('OWM-T2 §4 a shrunk file is read from 0, a new mtime at the same size from 0, a file gone takes its rows', async (t) => {
  const { ow, dir } = await openReader(t);
  const file = put(dir, DAY, block({ uuid: 'shrink-a001', text: 'T-0447 old one' }), block({ uuid: 'shrink-a002', text: 'T-0447 old two' }), block({ uuid: 'shrink-a003', text: 'T-0447 old three' }));
  await ow.refresh(); assert.equal(await totalOf(ow), 3);
  const padded = 'T-0447 new only, with more words so that the next two writes are smaller than this one'; writeFileSync(file, block({ uuid: 'shrink-b001', text: padded })); await ow.refresh(); assert.deepEqual(await messagesOf(ow), [padded], 'shrunk: from 0');
  const a = block({ uuid: 'same-size-a1', text: 'T-0447 aaaa bbbb' }), b = block({ uuid: 'same-size-b2', text: 'T-0447 cccc dddd' }); assert.equal(a.length, b.length);
  writeFileSync(file, a); bump(file, 20_000); await ow.refresh(); assert.deepEqual(await messagesOf(ow), ['T-0447 aaaa bbbb']);
  writeFileSync(file, b); bump(file, 40_000); await ow.refresh(); assert.deepEqual(await messagesOf(ow), ['T-0447 cccc dddd'], 'same size, new mtime: from 0');
  unlinkSync(file); await ow.refresh(); assert.deepEqual(ow.counts(TICKETS), {}, 'a file gone: its rows go'); assert.equal(await totalOf(ow), 0);
});

test('OWM-T2 §5 fileBytes: the rest waits and over is 1; a JSON line over lineBytes is bad, the scan goes on', async (t) => {
  const b = (n) => block({ uuid: `limit-uuid${n}`, text: `T-0447 block ${n}` }); const one = Buffer.byteLength(b(1));
  const { ow, dir } = await openReader(t, { limits: { fileBytes: one * 2 + 10 } }); put(dir, DAY, b(1), b(2), b(3), b(4));
  await ow.refresh(); const n = await totalOf(ow); assert.ok(n >= 1 && n <= 2, `${n} blocks inside the first ${one * 2 + 10} bytes`); assert.equal(ow.stats().over, 1);
  const { ow: two, dir: d2 } = await openReader(t, { limits: { lineBytes: 2000 } });
  put(d2, DAY, block({ uuid: 'line-over-001', text: `T-0447 ${'long line '.repeat(400)}` }), block({ uuid: 'line-ok-00001', text: 'T-0447 short after the long one' }));
  await two.refresh(); assert.equal(two.stats().bad, 1); assert.equal(two.stats().good, 1); assert.deepEqual(await messagesOf(two), ['T-0447 short after the long one']);
});

test('OWM-T2 §6 stats(), refresh() and counts() hold no word of a fixture text', async (t) => {
  const { ow, dir } = await openReader(t); put(dir, DAY, many(8), block({ text: 'T-0447 zzsecretseven in a block' }), raw(BEGIN, '{"v":1,"uuid":"abcdefgh","at":"zzsecretbad", oops zzsecretjson', END));
  const fromRefresh = await ow.refresh(); await ow.refresh();
  for (const [what, v] of [['refresh()', fromRefresh], ['stats()', ow.stats()], ['counts()', ow.counts(TICKETS)]]) {
    const s = JSON.stringify(v) ?? ''; assert.ok(!/zzword|zzsecret|line of the big file/.test(s), `${what}: ${s.slice(0, 200)}`);
  }
  assert.deepEqual(Object.keys(ow.stats()).sort(), ['bad', 'files', 'good', 'over', 'scans']);
  assert.equal(ow.counts(TICKETS)['T-0447'], 9);
});

test('OWM-T2 §7 a broken JSON line throws nothing and no console call carries a word of it', async (t) => {
  const seen = watchConsole(t); const errors = []; const w = (e) => errors.push(e); process.on('warning', w); t.after(() => process.off('warning', w));
  const { ow, dir } = await openReader(t);
  put(dir, DAY, raw(BEGIN, '{"v":1,"uuid":"zzbrokenuuid1","text":"zzbrokenword and T-0447', END), raw(BEGIN, 'zzbrokenword2 not json at all', END), block({ text: 'T-0447 the good one' }));
  await assert.doesNotReject(ow.refresh()); await assert.doesNotReject(ow.refresh());
  assert.equal(ow.stats().bad, 2); assert.equal(ow.stats().good, 1);
  await assert.doesNotReject(ow.read('T-0447', TICKETS));
  const all = seen.join('\n') + errors.map(String).join('\n'); assert.ok(!/zzbroken/.test(all), `a console call names the text: ${all.slice(0, 300)}`);
});

test('OWM-T2 §8 two refresh() at once make one scan', async (t) => {
  const spy = spyIo(); const { ow, dir } = await openReader(t, { io: spy.io }); put(dir, DAY, many(5));
  await ow.refresh(); const scans = ow.stats().scans; spy.reset();
  await Promise.all([ow.refresh(), ow.refresh()]);
  assert.equal(ow.stats().scans - scans, 1, 'one scan for two asks'); assert.equal(spy.calls.readdir, 1, 'the folder was listed once');
  await ow.refresh(); assert.equal(ow.stats().scans - scans, 2);
});

// review 2027-01-02. Mutant: the mark at "gone" dropped.
test('OWM-T2 §9 a file rewritten AND larger: its old places are gone at the press, the next scan reads it from 0', async (t) => {
  const dir = tmp(t), rows = [1, 2, 3].map((n) => ({ uuid: uid(), text: `T-0447 number ${n}` })); const file = put(dir, '2027-01-02', reply('short'), ...rows.map((o) => block(o)));
  const ow = openOwnerWords({ dir, now: () => NOW }); await ow.refresh(); assert.equal(ow.counts(TICKETS)['T-0447'], 3);
  put(dir, '2027-01-02', reply('a much longer first part, so that each block stands further down'), ...rows.slice(1).map((o) => block(o)), reply('x'.repeat(900))); bump(file); await ow.refresh();
  await ow.read('T-0447', TICKETS); await ow.refresh(); // the press finds the places gone
  assert.equal(ow.counts(TICKETS)['T-0447'], 2); const out = await ow.read('T-0447', TICKETS); assert.equal(out.messages.length, 2); assert.ok(!out.gone);
});

// review 2027-01-02. Mutant: the catch dropped (throws), or the word dropped.
test('OWM-T2 §10 a folder that is set and cannot be used: off, one word with the name of the key and no path; no key = silence', () => {
  const said = [], warn = (x) => said.push(x);
  for (const dir of ['relative/folder', '/no/such/folder-here', 7]) assert.equal(openOwnerWords({ dir, warn }), null);
  assert.equal(said.length, 3); for (const x of said) { assert.match(x, /flow\.ownerPrompts\.dir/); assert.doesNotMatch(x, /such|relative/); }
  const stat = () => { throw Object.assign(new Error('no entry for you'), { code: 'EACCES' }); };
  assert.equal(openOwnerWords({ dir: '/made/up', stat, warn }), null); assert.equal(said.length, 4);
  for (const dir of [undefined, null]) assert.equal(openOwnerWords({ dir, warn }), null); assert.equal(said.length, 4, 'not set: no word');
});
