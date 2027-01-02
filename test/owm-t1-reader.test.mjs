// OWM-T1 [sev:high] Dev Desk T-0447 slice 2: the reader of the owner's later messages reads the marked blocks of the day files, and only those (src/owner-words.mjs).
// Owner words (brief-2 line 3, words 1, verbatim): "In the dev desk, we have the activity. In activity, the start is owner as, right? Rather than owner as, it should be the repo. Name, right, in a very short box. A repo name and then the following content. And if possible, we can have all the repo name as one. So for example, there are 10 chains working on the same repo. It should have one box as repo and then spanning into all 10 chain first prompt and then all the successive messages in front of it."
// §1 a good block is read: one message, good 1, bad 0. Mutant: the reader counts nothing.
// §2 a torn tail (begin with less than 2 whole lines after it) is neither good nor bad; the next refresh reads it once the rest is written, once only. Mutant: a torn tail counted bad (bad 1 at the first refresh).
// §3 a wrong end mark is no block. Mutant: sed the end-mark compare out of src/owner-words.mjs (accept any third line).
// §4 bad: bad JSON, v 2, a uuid of 7 letters, an `at` that does not parse, an `at` with no Z and no offset (R11), a text that is no string, an `at` over a day after now; each counted bad, the scan goes on. Mutant: the `at` check without the Z rule.
// §5 the same uuid twice: the first wins. Mutant: sed out the uuid set (a second block with a seen uuid is taken).
// §6 marks that are no marks: a space before or after, \r at the end, in the middle of a line. Mutant: lines trimmed before the compare.
// §7 files: a day file that is a symbolic link is not read; a name that is no day; a file older than `days`. Mutant: lstat replaced by stat (a link is followed); the name pattern opened to any .md.
// §8 a block that quotes a whole block inside its text is one block (the outer one); a reply part with "quoted owner-prompt" marks makes no block. Mutant: the inner marks found inside the JSON line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BEGIN, END, NOW, HOUR, DAYMS, block, raw, reply, jsonLine, objOf, iso, put, add, link, tmp, openReader, messagesOf, totalOf } from './helpers/owm.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DAY = '2027-01-02';
const one = async (t, ...parts) => { const { ow, dir } = await openReader(t); const file = put(dir, DAY, ...parts); await ow.refresh(); return { ow, dir, file }; };
const text = (n) => `T-0447 ${n}`;

test('OWM-T1 §1 a good block is read', async (t) => {
  const { ow } = await one(t, reply(), block({ text: text('good one') }), reply('more reply'));
  assert.deepEqual(await messagesOf(ow), [text('good one')]);
  const s = ow.stats(); assert.equal(s.good, 1); assert.equal(s.bad, 0);
});

test('OWM-T1 §2 a torn tail is neither good nor bad, and is read at the next refresh once the rest is there', async (t) => {
  const b = block({ text: text('torn') }); const cuts = [b.indexOf(BEGIN) + BEGIN.length + 1 + 12, b.indexOf('\n', b.indexOf(BEGIN) + BEGIN.length + 1) + 1, b.length - 2, b.length - 1];
  // 1: begin and half a JSON line; 2: begin and the JSON line; 3: up to "<!-- owner-prompt:end --" ; 4: the end mark without its line break
  for (const [i, cut] of cuts.entries()) {
    const { ow, file } = await one(t, reply(), b.slice(0, cut));
    let s = ow.stats(); assert.equal(s.good, 0, `cut ${i + 1}`); assert.equal(s.bad, 0, `cut ${i + 1}: a torn tail is not bad`);
    assert.equal(await totalOf(ow), 0, `cut ${i + 1}`);
    add(file, b.slice(cut)); await ow.refresh();
    assert.deepEqual(await messagesOf(ow), [text('torn')], `cut ${i + 1} after the rest`); s = ow.stats(); assert.equal(s.good, 1); assert.equal(s.bad, 0);
    await ow.refresh(); assert.equal(await totalOf(ow), 1, `cut ${i + 1}: a third refresh takes it no second time`); assert.equal(ow.stats().good, 1);
  }
});

test('OWM-T1 §3 a wrong end mark is no block', async (t) => {
  for (const [name, end] of [['a word changed', '<!-- owner-prompt:fin -->'], ['no end, a reply line', 'the reply goes on'], ['end of the begin', BEGIN], ['case', END.toUpperCase()]]) {
    const { ow } = await one(t, reply(), raw(BEGIN, jsonLine(objOf({ text: text(name) })), end), reply());
    assert.equal(ow.stats().good, 0, name); assert.equal(await totalOf(ow), 0, name);
  }
});

test('OWM-T1 §4 bad blocks are counted, skipped, and the scan goes on', async (t) => {
  const good = objOf({ text: text('after the bad ones') });
  const cases = [['bad JSON', '{"v":1,"uuid":"abcdefgh", oops'], ['v 2', jsonLine(objOf({ v: 2 }))], ['v text', jsonLine(objOf({ v: '1' }))], ['uuid of 7 letters', jsonLine(objOf({ uuid: 'abcdefg' }))],
    ['uuid with a bad letter', jsonLine(objOf({ uuid: 'abcd efgh' }))], ['at does not parse', jsonLine(objOf({ at: 'yesterday at noon' }))], ['at with no Z and no offset (R11)', jsonLine(objOf({ at: '2027-01-02T08:00:00' }))],
    ['text is a number', jsonLine(objOf({ text: 447 }))], ['no text key', jsonLine((() => { const o = objOf(); delete o.text; return o; })())],
    ['at more than a day after now', jsonLine(objOf({ at: iso(NOW + DAYMS + 2 * HOUR) }))], ['a JSON array', '[1,2,3]'], ['a JSON string', '"T-0447 text"']];
  for (const [name, line] of cases) {
    const { ow } = await one(t, reply(), raw(BEGIN, line, END), block(good));
    const s = ow.stats(); assert.equal(s.bad, 1, `${name}: bad`); assert.equal(s.good, 1, `${name}: the next block is still read`); assert.deepEqual(await messagesOf(ow), [good.text], name);
  }
  // an `at` with an offset, and one a few hours after now, are good
  for (const at of ['2027-01-02T08:00:00+05:30', iso(NOW + 23 * HOUR)]) { const { ow } = await one(t, block({ at, text: text('good at') })); assert.equal(ow.stats().good, 1, at); assert.equal(ow.stats().bad, 0, at); }
});

test('OWM-T1 §5 the same uuid twice: the first wins', async (t) => {
  const { ow } = await one(t, block({ uuid: 'same-uuid-1', text: text('first') }), reply(), block({ uuid: 'same-uuid-1', text: text('second') }), block({ uuid: 'other-uuid-2', text: text('third') }));
  assert.deepEqual(await messagesOf(ow), [text('first'), text('third')]); assert.equal(ow.stats().good, 2);
});

test('OWM-T1 §6 a begin mark with a space before or after it, with \\r at its end, or in the middle of a line is no block', async (t) => {
  const json = jsonLine(objOf({ text: text('not a block') }));
  for (const [name, body] of [['space before', ` ${BEGIN}\n${json}\n${END}\n`], ['space after', `${BEGIN} \n${json}\n${END}\n`], ['\\r at the end', `${BEGIN}\r\n${json}\n${END}\n`],
    ['middle of a line', `the reply says ${BEGIN}\n${json}\n${END}\n`], ['end with a space', `${BEGIN}\n${json}\n${END} \n`], ['end with \\r', `${BEGIN}\n${json}\r\n${END}\r\n`]]) {
    const { ow } = await one(t, reply(), `\n${body}`, reply()); assert.equal(ow.stats().good, 0, name); assert.equal(await totalOf(ow), 0, name);
  }
});

test('OWM-T1 §7 a link as day file, a name that is no day, a file older than days', async (t) => {
  const { ow, dir } = await openReader(t, { days: 3 }); const where = tmp(t, 'owm-elsewhere');
  const good = (n) => block({ text: text(n) });
  writeFileSync(join(where, 'real.md'), good('through a link')); link(dir, '2027-01-02.md', join(where, 'real.md'));
  put(dir, '2027-01-01', good('yesterday, in the window'));
  for (const name of ['notes', '2027-1-1', '20270101', '2027-01-01.md.bak', 'x2027-01-01']) writeFileSync(join(dir, name.endsWith('.bak') ? name : `${name}.md`), good(`name ${name}`));
  writeFileSync(join(dir, '2027-01-01.txt'), good('name txt'));
  put(dir, '2026-12-20', good('too old')); put(dir, '2026-12-01', good('much too old'));
  await ow.refresh();
  assert.deepEqual(await messagesOf(ow), [text('yesterday, in the window')]); assert.equal(ow.stats().good, 1);
  assert.equal(ow.stats().files, 1, 'one file is a file of the window');
});

test('OWM-T1 §8 a block that quotes a whole block in its text is one block; quoted marks in a reply make no block', async (t) => {
  const inner = block({ uuid: 'inner-uuid-1', text: text('inner') });
  const outer = block({ uuid: 'outer-uuid-1', text: `${text('outer')} quotes:${inner}` });
  const { ow } = await one(t, reply(), outer, reply());
  const m = await ow.read('T-0447', [{ key: 'T-0447', createdAt: NOW - 6 * HOUR }]);
  assert.equal(m.total, 1); assert.equal(ow.stats().good, 1); assert.ok(m.messages[0].text.startsWith(text('outer')), 'the outer block'); assert.match(m.messages[0].text, /owner-prompt:begin/, 'the marks are text in it');
  const q = (s) => s.replace('<!-- owner-prompt:', '<!-- quoted owner-prompt:');
  const a = raw(q(BEGIN), jsonLine(objOf({ text: text('all quoted') })), q(END));
  const b = raw(q(BEGIN), jsonLine(objOf({ text: text('quoted begin, real end') })), END);
  const c = raw(BEGIN, jsonLine(objOf({ text: text('real begin, quoted end') })), q(END));
  const d = `\n${q(BEGIN)}\n`;
  const { ow: two } = await one(t, reply(`A reply part that holds ${q(BEGIN)} in it.`), a, b, c, d, reply());
  assert.equal(two.stats().good, 0); assert.equal(await totalOf(two), 0);
  // and the mark inside a reply line, with real lines after it, is no begin of a block
  const { ow: three } = await one(t, `the agent wrote: ${q(BEGIN)}\n${jsonLine(objOf({ text: text('after a quoted mark') }))}\n${END}\n`); assert.equal(three.stats().good, 0);
});
