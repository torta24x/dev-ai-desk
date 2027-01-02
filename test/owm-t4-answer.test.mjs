// OWM-T4 [sev:high] Dev Desk T-0447 slice 2 (R3, R12): the answer of read(ticket, tickets), the panel's data.
// Owner words (brief-2 line 3, words 1, verbatim): "In the dev desk, we have the activity. In activity, the start is owner as, right? Rather than owner as, it should be the repo. Name, right, in a very short box. A repo name and then the following content. And if possible, we can have all the repo name as one. So for example, there are 10 chains working on the same repo. It should have one box as repo and then spanning into all 10 chain first prompt and then all the successive messages in front of it."
// §1 the shape, old to new, no `origin` key, madeAt from createdAt, counts()[key] = total, bad counted. Mutant: the list turned new to old; an `origin` key kept.
// §2 201 messages: the newest 200, older 1, total 201. Mutant: newest 200 turned to oldest 200.
// §3 4,001 letters: 4,000 and cut true; a block with `cut` set: cut true; a short one: cut false. Mutant: no cut at 4,000 (or cut always false).
// §4 images: 2 is 2; "x", 500, -1, 1.5 and a missing key are 0. Mutant: images passed as they are.
// §5 a file changed at that place after the scan: gone + 1, the panel answer still comes, no text of the new content. Mutant: the uuid and `at` not checked again (the text at the place is served).
// §6 a file gone after the scan: gone counted, the others still come; a ticket with 0 messages: null. Mutant: a gone file throws.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { NOW, HOUR, TICKETS, block, raw, reply, jsonLine, objOf, iso, put, add, openReader, uid, WORDS } from './helpers/owm.mjs';

const DAY = '2027-01-02';
const at = (i) => iso(NOW - 5 * HOUR + i * 60_000);
const msg = (i, extra = {}) => block({ uuid: `ans-uuid-${String(i).padStart(4, '0')}`, at: at(i), text: `T-0447 message number ${i}`, ...extra });

test('OWM-T4 §1 the shape: old to new, no origin, madeAt, counts() = total', async (t) => {
  const { ow, dir } = await openReader(t); const created = NOW - 6 * HOUR;
  put(dir, DAY, msg(3), reply(), msg(1), msg(2, { origin: 'local' }), raw('<!-- owner-prompt:begin v1 -->', '{"v":1,"uuid":"broken-one-1", oops', '<!-- owner-prompt:end -->'), raw('<!-- owner-prompt:begin v1 -->', '[1]', '<!-- owner-prompt:end -->'));
  await ow.refresh(); const a = await ow.read('T-0447', [{ key: 'T-0447', createdAt: created }]);
  assert.deepEqual(Object.keys(a).sort(), ['bad', 'gone', 'madeAt', 'messages', 'older', 'ticket', 'total']);
  assert.equal(a.ticket, 'T-0447'); assert.equal(a.madeAt, iso(created)); assert.equal(a.total, 3); assert.equal(a.older, 0); assert.equal(a.gone, 0); assert.equal(a.bad, 2);
  assert.deepEqual(a.messages.map((m) => m.text), ['T-0447 message number 1', 'T-0447 message number 2', 'T-0447 message number 3'], 'old to new, by `at`, not by place in the file');
  assert.deepEqual(a.messages.map((m) => m.at), [at(1), at(2), at(3)]);
  for (const m of a.messages) { assert.deepEqual(Object.keys(m).sort(), ['at', 'cut', 'images', 'text']); assert.equal(m.cut, false); assert.equal(m.images, 0); assert.ok(!('origin' in m)); }
  assert.equal(ow.counts(TICKETS)['T-0447'], a.total);
  const b = await ow.read('T-0447', [{ key: 'T-0447', createdAt: new Date(created).toISOString() }]); assert.equal(b.madeAt, iso(created), 'createdAt as text gives the same madeAt');
});

test('OWM-T4 §2 201 messages: the newest 200, older 1', async (t) => {
  const { ow, dir } = await openReader(t); put(dir, DAY, ...Array.from({ length: 201 }, (_, i) => msg(i + 1)));
  await ow.refresh(); const a = await ow.read('T-0447', TICKETS);
  assert.equal(a.total, 201); assert.equal(a.older, 1); assert.equal(a.messages.length, 200);
  assert.equal(a.messages[0].text, 'T-0447 message number 2'); assert.equal(a.messages.at(-1).text, 'T-0447 message number 201');
  assert.equal(ow.counts(TICKETS)['T-0447'], 201);
});

test('OWM-T4 §3 4,001 letters: 4,000 and cut true; a block with cut set: cut true', async (t) => {
  const long = `T-0447 ${'lamp '.repeat(798)}lamp`; assert.equal(long.length, 4001);
  const { ow, dir } = await openReader(t); put(dir, DAY, msg(1, { text: long }), msg(2, { cut: true, text: 'T-0447 cut by the hook' }), msg(3, { text: 'T-0447 short' }));
  await ow.refresh(); const a = await ow.read('T-0447', TICKETS); const [x, y, z] = a.messages;
  assert.equal(x.text.length, 4000); assert.equal(x.cut, true); assert.ok(x.text.startsWith('T-0447 lamp lamp'));
  assert.equal(y.cut, true); assert.equal(y.text, 'T-0447 cut by the hook'); assert.equal(z.cut, false); assert.equal(z.text, 'T-0447 short');
});

test('OWM-T4 §4 images: 2 is 2, "x", 500 and other shapes are 0', async (t) => {
  const { ow, dir } = await openReader(t);
  put(dir, DAY, msg(1, { images: 2 }), msg(2, { images: 'x' }), msg(3, { images: 500 }), msg(4, { images: -1 }), msg(5, { images: 1.5 }), msg(6), msg(7, { images: 0 }), msg(8, { images: [1, 2] }));
  await ow.refresh(); const a = await ow.read('T-0447', TICKETS);
  assert.deepEqual(a.messages.map((m) => m.images), [2, 0, 0, 0, 0, 0, 0, 0]);
});

test('OWM-T4 §5 a file changed at that place after the scan: gone + 1, the panel answer still comes, no text of the new content', async (t) => {
  const { ow, dir } = await openReader(t);
  const a1 = msg(1, { text: 'T-0447 the first one' }), a2 = msg(2, { text: 'T-0447 the second one' }), a3 = msg(3, { text: 'T-0447 the third one' });
  const file = put(dir, DAY, a1, a2, a3); await ow.refresh(); assert.equal(await ow.read('T-0447', TICKETS).then((r) => r.total), 3);
  // 1: the second block is swapped for another valid block that names the same ticket (another uuid, the same length)
  const swapped = msg(2, { uuid: 'ans-uuid-9999', text: 'T-0447 zzforeign here' }); assert.equal(swapped.length, a2.length);
  writeFileSync(file, a1 + swapped + a3); let r = await ow.read('T-0447', TICKETS);
  assert.equal(r.gone, 1); assert.deepEqual(r.messages.map((m) => m.text), ['T-0447 the first one', 'T-0447 the third one']); assert.ok(!JSON.stringify(r).includes('zzforeign'));
  // 2: the same uuid, another `at`
  writeFileSync(file, a1 + msg(2, { text: 'T-0447 the second one', at: at(40) }) + a3); r = await ow.read('T-0447', TICKETS);
  assert.equal(r.gone, 1); assert.ok(!r.messages.some((m) => m.at === at(40)));
  // 3: the place now holds something that is no block at all
  writeFileSync(file, a1 + 'x'.repeat(a2.length) + a3); r = await ow.read('T-0447', TICKETS); assert.equal(r.gone, 1); assert.equal(r.messages.length, 2); assert.equal(r.total, 3, 'total is what the scan counted');
  assert.equal(ow.counts(TICKETS)['T-0447'], 3);
});

test('OWM-T4 §6 a file gone after the scan: its messages are gone + n, the others come; no message at all is null or total 0', async (t) => {
  const { ow, dir } = await openReader(t);
  const f1 = put(dir, '2027-01-01', msg(1), msg(2)); put(dir, DAY, msg(3));
  await ow.refresh(); unlinkSync(f1); const r = await ow.read('T-0447', TICKETS);
  assert.equal(r.gone, 2); assert.deepEqual(r.messages.map((m) => m.text), ['T-0447 message number 3']);
  const none = await ow.read('T-0002', [{ key: 'T-0002', createdAt: NOW - 6 * HOUR }]); assert.ok(none === null || none.total === 0, 'a ticket with no message');
});
