// JCL-T3 [sev:high] Dev Desk T-0393 (D17): Reopen, the two fields the desk keeps, a second close, two handles on one file.
// Owner words (2026-12-29, verbatim): "add a close path for answered junior issues"
// JCL-T3 s1 Reopen: Inbox, the three values gone, the answer and the pictures kept, both rows · s2 a ticket that is not closed by the door cannot be reopened, a stale Reopen is refused
// JCL-T3 s3 closedBy and closedAt: set by the desk only · s4 a second close, and two handles on one file · s5 a later edit, a changed category, who may reopen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
import { CONFIG, at, fresh, json, junior, moved, normal, refusal, refused, rows } from './helpers/jcl-kit.mjs';

const ANSWER = { answer: 'B (design review)', shots: ['/made-up/lamp-1.png', '/made-up/lamp-2.png'] };
const SET_BY_DESK = refusal('bad_value', 'Set by the desk');

test('JCL-T3 s1 Reopen goes to Inbox: closedBy, closedAt and endedAt gone, the answer and the pictures stay, both rows are in History', () => {
  const s = fresh(); const t = junior(s, ANSWER); at(s, t.key, 'review');
  s.move(t.key, 'done', 'owner', { door: 'close' }); const closed = s.get(t.key);
  assert.equal(json(s.movesFor(t.key, 'owner').inbox).door, 'reopen'); assert.equal(json(s.movesFor(t.key, 'owner').inbox).ok, true);
  const back = s.move(t.key, 'inbox', 'owner', { door: 'reopen' }); const got = s.get(t.key);
  assert.equal(back.status, 'inbox'); assert.equal(got.endedAt ?? null, null); assert.equal(got.fields.closedBy, undefined); assert.equal(got.fields.closedAt, undefined); assert.equal('closedBy' in got.fields, false);
  assert.equal(got.fields.answer, 'B (design review)'); assert.deepEqual(got.fields.shots, ANSWER.shots); assert.deepEqual(got.claims, []);
  const { closedBy, closedAt, ...kept } = closed.fields; assert.deepEqual(got.fields, kept, 'every other field is as it was');
  const rowsOf = moved(s, t.key).filter((h) => h.detail.action); assert.deepEqual(rowsOf.map((h) => [h.detail.action, h.detail.from, h.detail.to]), [['Close', 'review', 'done'], ['Reopen', 'done', 'inbox']]);
  assert.equal(rowsOf[1].who, 'owner'); assert.equal(back.action ?? null, null, 'no prompt');
  // the menu's Inbox entry and a drag are the same move without the door word
  const t2 = junior(s, ANSWER); s.move(t2.key, 'done', 'owner', { door: 'close' }); assert.equal(s.move(t2.key, 'inbox', 'owner').status, 'inbox');
});

test('JCL-T3 s2 a ticket not closed by the door cannot be reopened; a Reopen that has gone stale is refused and writes nothing', () => {
  const NOT_REOPEN = refusal('not_door', 'No reopen path');
  // a normal Done ticket
  const s = fresh(); const n = normal(s, ANSWER); at(s, n.key, 'done');
  refused(s, n.key, 'owner', 'inbox', refusal('bad_move', 'Not a next step')); refused(s, n.key, 'owner', 'inbox', NOT_REOPEN, { door: 'reopen' });
  assert.deepEqual(json(s.movesFor(n.key, 'owner').inbox), { ok: false, reason: 'Not a next step', code: 'bad_move' });
  // a junior issue that went Done by today's rule (a pull request), not by the door
  const j = junior(s, {}); at(s, j.key, 'done'); assert.equal(s.get(j.key).fields.closedBy, undefined); // no answer: Waiting on you with its pull request is the rule of today
  refused(s, j.key, 'owner', 'inbox', refusal('bad_move', 'Not a next step')); refused(s, j.key, 'owner', 'inbox', NOT_REOPEN, { door: 'reopen' });
  // stale: closed, reopened, moved on to Ready by somebody; the old Reopen button is pressed now
  const k = junior(s, ANSWER); s.move(k.key, 'done', 'owner', { door: 'close' }); s.move(k.key, 'inbox', 'owner', { door: 'reopen' });
  s.update(k.key, { prompt: 'Build it test first.', fields: { repeatCheck: 'clear' } }, 'manager'); s.move(k.key, 'ready', 'manager');
  refused(s, k.key, 'owner', 'inbox', NOT_REOPEN, { door: 'reopen' }); assert.equal(s.get(k.key).status, 'ready', 'not turned into a plain Ready to Inbox move');
  // stale the other way: Reopen when it is still Done and the issue was never closed by the door is covered above; an open issue has no Reopen
  const o = junior(s, ANSWER); refused(s, o.key, 'owner', 'inbox', NOT_REOPEN, { door: 'reopen' });
  // a word that is neither
  refused(s, o.key, 'owner', 'done', refusal('bad_value', 'Value not allowed'), { door: 'zap' });
});

test('JCL-T3 s3 closedBy and closedAt are set by the desk: an edit is refused, a new ticket drops them, a null does not take them off', () => {
  const s = fresh(); const t = junior(s, ANSWER);
  for (const fields of [{ closedBy: 'owner' }, { closedAt: '2026-12-29T10:00:00.000Z' }, { closedBy: null }, { closedAt: null }, { closedBy: 'lead', note: 'x' }])
    for (const who of ['owner', 'manager']) assert.throws(() => s.update(t.key, { fields }, who), SET_BY_DESK, `${who} ${JSON.stringify(fields)}`);
  assert.equal(s.get(t.key).fields.note, undefined, 'all or nothing');
  const born = junior(s, { ...ANSWER, closedBy: 'owner', closedAt: '2026-12-29T10:00:00.000Z' }); assert.equal(born.fields.closedBy, undefined); assert.equal(born.fields.closedAt, undefined); assert.equal(born.fields.answer, 'B (design review)');
  // a closed ticket: an edit of another field keeps both; an edit that names them is refused
  s.move(t.key, 'done', 'owner', { door: 'close' }); const closed = s.get(t.key);
  s.update(t.key, { fields: { note: 'looked at it' } }, 'owner'); const after = s.get(t.key);
  assert.equal(after.fields.closedBy, 'owner'); assert.equal(after.fields.closedAt, closed.fields.closedAt); assert.equal(after.fields.note, 'looked at it');
  assert.throws(() => s.update(t.key, { fields: { closedBy: null } }, 'owner'), SET_BY_DESK); assert.equal(s.get(t.key).fields.closedBy, 'owner');
});

test('JCL-T3 s4 a second close is refused; two handles on one file: one wins, one is refused, one Close row', () => {
  const s = fresh(); const t = junior(s, ANSWER); s.move(t.key, 'done', 'owner', { door: 'close' }); const before = rows(s, t.key);
  for (const extra of [{}, { door: 'close' }]) assert.throws(() => s.move(t.key, 'done', 'owner', extra), (e) => ['bad_move', 'not_door'].includes(e.code), `a second close ${JSON.stringify(extra)}`);
  assert.deepEqual(rows(s, t.key), before, 'a second close writes nothing');
  const file = join(mkdtempSync(join(tmpdir(), 'jcl-two-')), 'desk.sqlite'); const a = openStore(file, CONFIG()), b = openStore(file, CONFIG());
  try {
    const k = junior(a, ANSWER).key; at(a, k, 'review');
    assert.equal(json(b.movesFor(k, 'owner').done).door, 'close', 'both handles were offered the close');
    const results = [a, b].map((h) => { try { return h.move(k, 'done', 'owner', { door: 'close' }).status; } catch (e) { return e.code; } });
    assert.equal(results.filter((r) => r === 'done').length, 1, JSON.stringify(results)); assert.equal(results.filter((r) => r !== 'done').length, 1, JSON.stringify(results));
    assert.equal(a.get(k).history.filter((h) => h.action === 'moved' && h.detail.action === 'Close').length, 1, 'one Close row');
    // and the stale page: both were offered the Reopen; the second one finds the ticket reopened
    const [first, second] = [a, b]; first.move(k, 'inbox', 'owner', { door: 'reopen' });
    assert.throws(() => second.move(k, 'inbox', 'owner', { door: 'reopen' }), (e) => ['not_door', 'bad_move'].includes(e.code)); assert.equal(a.get(k).history.filter((h) => h.detail.action === 'Reopen').length, 1);
  } finally { a.close(); b.close(); }
});

test('JCL-T3 s5 a changed category after the close does not stop the Reopen; the ticket then follows the rules of today; who may reopen', () => {
  const s = fresh({ closers: ['lead'] }); const t = junior(s, ANSWER); s.move(t.key, 'done', 'owner', { door: 'close' });
  s.update(t.key, { category: 'Rooms' }, 'owner'); assert.equal(s.get(t.key).category, 'Rooms');
  for (const who of ['manager', 'auto', 'both', 'pat']) refused(s, t.key, who, 'inbox', refusal('owner_only', 'Owner reopens tickets'), { door: 'reopen' });
  assert.deepEqual(json(s.movesFor(t.key, 'manager').inbox), { ok: false, reason: 'Owner reopens tickets', code: 'owner_only' });
  assert.throws(() => s.move(t.key, 'inbox', 'zed', { door: 'reopen' }), refusal('unknown_user', 'Unknown user'));
  assert.equal(s.move(t.key, 'inbox', 'lead', { door: 'reopen' }).status, 'inbox', 'a closer reopens');
  assert.equal(s.get(t.key).fields.closedBy, undefined);
  assert.deepEqual(json(s.movesFor(t.key, 'owner').done), { ok: false, reason: 'Not a next step', code: 'bad_move' }, 'now a ticket of the rules of today');
  // the other order: category changed while it is open, then closed? Not a door.
  const u = junior(s, ANSWER); s.update(u.key, { category: 'Rooms' }, 'owner'); refused(s, u.key, 'owner', 'done', refusal('not_door', 'No close path'), { door: 'close' });
});
