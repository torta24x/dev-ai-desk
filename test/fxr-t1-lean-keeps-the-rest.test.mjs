// FXR-T1 [sev:high] Dev Desk T-0328 rework (final review): the lean board drops the picture, never the key around it.
// Owner words: T-0328 "/api/board no longer sends pictures"; a blocker with a picture must still show the red tile.
// §1 blocker {what, shot: data:...} keeps what, loses shot · §2 asks and other keys, the same · §3 no picture text in the answer
// §4 a ticket without pictures is the same object (byte for byte) · §5 a key that is only a picture is dropped
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leanTicket } from '../src/board-lean.mjs';

const pic = `data:image/png;base64,${'A'.repeat(300)}`;
test('FXR-T1 §1 blocker keeps what, loses the picture', () => {
  const t = { key: 'T-1', fields: { blocker: { what: 'made-up blocker', shot: pic }, taskType: 'chore' } };
  const r = leanTicket(t);
  assert.equal(r.fields.blocker.what, 'made-up blocker'); assert.equal('shot' in r.fields.blocker, false); assert.equal(r.fields.taskType, 'chore');
  assert.equal(t.fields.blocker.shot, pic, 'the ticket is not changed');
});
test('FXR-T1 §2 asks and lists keep their other parts; §3 no picture text', () => {
  const t = { key: 'T-1', fields: { asks: [{ q: 'made-up', shot: pic }, { q: 'second' }], designOptions: [{ name: 'A', shots: [pic] }], screenshots: [pic] } };
  const r = leanTicket(t);
  assert.equal(r.fields.asks[0].q, 'made-up'); assert.equal(r.fields.asks[1].q, 'second'); assert.equal(r.fields.designOptions[0].name, 'A');
  assert.equal(JSON.stringify(r).includes('data:image'), false);
});
test('FXR-T1 §4 no picture: same object; §5 a bare picture key goes', () => {
  const t = { key: 'T-2', fields: { a: 'x', b: { c: 1 } } }; assert.equal(leanTicket(t), t);
  assert.deepEqual(leanTicket({ key: 'T-3', fields: { icon: pic, a: 'x' } }).fields, { a: 'x' });
});
