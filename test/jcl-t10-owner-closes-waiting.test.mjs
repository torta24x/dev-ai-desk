// JCL-T10 [sev:high] Dev Desk CLOSE-GAP (T-0393): an owner closes a finished ticket that waits on the owner, with no pull request recorded.
// Owner words (2026-12-31, typed): "close T-0237". The door had no path from waiting_owner, so the word of the owner could not close it.
// JCL-T10 s1 an owner with the close word: done, closedBy and closedAt; reopen works. s2 the manager, an agent, a closer and a person are refused, and nothing changes. s3 only from Waiting on you; the plain move keeps its proof rule. s4 the page: button, question, and the word goes with the move.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { all, drawer, plain, tick } from './helpers/crd-fixture.mjs';
import { at, fresh, json, junior, normal } from './helpers/jcl-kit.mjs';
const code = (f) => { try { f(); return null; } catch (e) { return e.code; } };
test('JCL-T10 s1 the owner closes it, and can open it again', () => {
  for (const pr of [false, true]) { const s = fresh(), t = normal(s, {}); at(s, t.key, 'waiting_owner', { pr }); assert.deepEqual(json(s.movesFor(t.key, 'owner').done), pr ? { ok: true } : { ok: true, door: 'close', by: 'owner', shown: null, auto: false, live: null }); const d = s.move(t.key, 'done', 'owner', { door: 'close' }); assert.equal(d.status, 'done'); assert.equal(d.fields.closedBy, 'owner'); assert.ok(d.fields.closedAt); assert.equal(s.movesFor(t.key, 'owner').inbox.door, 'reopen'); assert.equal(s.move(t.key, 'inbox', 'owner', { door: 'reopen' }).status, 'inbox'); }
});
test('JCL-T10 s2 nobody else', () => {
  const s = fresh({ closers: ['lead'] }), t = normal(s, {}); at(s, t.key, 'waiting_owner'); for (const who of ['manager', 'lead']) { assert.equal(code(() => s.move(t.key, 'done', who, { door: 'close' })), 'not_door', who); assert.equal(s.movesFor(t.key, who).done.ok, false, who); } assert.equal(s.get(t.key).status, 'waiting_owner'); assert.equal(s.get(t.key).fields.closedBy, undefined);
});
test('JCL-T10 s3 only from Waiting on you; the plain move keeps the proof rule', () => {
  for (const from of ['inbox', 'ready', 'building', 'review']) { const s = fresh(), t = normal(s, {}); at(s, t.key, from); assert.equal(code(() => s.move(t.key, 'done', 'owner', { door: 'close' })), 'not_door', from); }
  const s = fresh(), t = normal(s, {}); at(s, t.key, 'waiting_owner'); assert.equal(code(() => s.move(t.key, 'done', 'owner')), 'no_proof'); const j = junior(s, {}); at(s, j.key, 'waiting_owner'); assert.equal(code(() => s.move(j.key, 'done', 'owner', { door: 'close' })), 'no_answer', 'a junior issue still needs its answer');
});
test('JCL-T10 s4 the page: the button asks, No sends nothing, Yes sends the word, with and without a pull request', async () => {
  for (const pr of [false, true]) for (const yes of [false, true]) {
    const s = fresh(), t = normal(s, {}); at(s, t.key, 'waiting_owner', { pr }); const asked = [];
    const d = drawer({ confirm: (q) => { asked.push(q); return yes; }, answers: { [`GET /api/tickets/${t.key}/moves`]: () => plain(s.movesFor(t.key, 'owner')), [`POST /api/tickets/${t.key}/move`]: (b) => plain(s.move(t.key, b.to, 'owner', b)) } }); await d.open(plain(s.get(t.key))); await tick(5);
    const b = all(d.el, (n) => n.dataset?.role === 'door')[0]; assert.equal(b.textContent, 'Close ticket'); await d.fire(b, 'click'); await tick(20); assert.deepEqual(asked, [`Close ${t.key}?`]); assert.equal(s.get(t.key).status, yes ? 'done' : 'waiting_owner'); if (yes) assert.equal(s.get(t.key).fields.closedBy, 'owner');
  }
});
