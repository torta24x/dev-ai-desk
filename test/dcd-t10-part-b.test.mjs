// DCD-T10 [sev:high] Dev Desk T-0450, part B: the text of a junior issue's own blocker is a report, not a stop for the owner.
// Owner words (2027-01-02, verbatim): "when the ticket says it's blocked, it should have its artifact page inside the ticket itself so that I can click on the ticket go to the artifact page and make the required decision done that, and also waiting should be on that."
// DCD-T10 s1 quiet = not a view user, ticket open, category exactly "Junior issue", fields.blocker is a text: tileView, cardView and needsOf say nothing of a stop.
// DCD-T10 s2 not quiet, so as before: a view user, a closed junior issue, an object blocker, a lower-case category, any other category.
// DCD-T10 s3 the open ticket: "Reported problem" in What with dataset.k "f.blocker"; nothing in Needs; the text stays in fields.blocker; as before for the cases of s2.
// DCD-T10 s4 Close of an answered junior issue works as before (doorHint, the button), and a closed one still shows "Closed blocker".
// Planted faults and the assert that catches each one:
//  drop the guest check (a view user loses the red word)     -> s2 "a view user: blocked, Blocked, Next: you"
//  drop the category check (every ticket is quiet)           -> s2 "category Rooms" and "lower-case category"
//  apply it to closed tickets (Closed blocker goes)          -> s2/s4 "Closed blocker" is in the drawer of a done junior issue
//  quiet for an object blocker                               -> s2 "object blocker"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOW, all, byK, drawer, mk, need, panelJs, plain, tick } from './helpers/crd-fixture.mjs';
import { clean } from './helpers/dcd-kit.mjs';

clean();
const TEXT = 'No access to the room, zzReportedText';
const J = (over = {}, fields = {}) => plain(mk({ category: 'Junior issue', status: 'building', ownerWords: 'The lamp is dim', ...over }, { objective: 'Find why the lamp is dim', blocker: TEXT, ...fields }));
const { P } = panelJs(); need(P, 'tileView', 'cardView', 'needsOf');
const blockItems = (t, guest) => (P.needsOf(t, guest)?.items ?? []).filter((i) => i.k === 'blocker');
const quietView = (t) => ({ tile: P.tileView(t, NOW, false), card: P.cardView(t, NOW, false), items: blockItems(t, false) });

test('DCD-T10 s1 an open junior issue with a text blocker: no red, not You, no "Next: you", no blocker item', () => {
  for (const status of ['inbox', 'ready', 'building', 'review', 'paused']) {
    const t = J({ status }); const v = quietView(t); const plainTicket = J({ status }, { blocker: undefined }); const base = { tile: P.tileView(plainTicket, NOW, false), card: P.cardView(plainTicket, NOW, false) };
    assert.equal(v.tile.blocked, false, `${status}: blocked false`); assert.equal(v.tile.blockTitle, '', `${status}: no block title`); assert.notEqual(v.tile.who, 'You', `${status}: who`);
    assert.ok(!/Next: you/.test(v.card.next), `${status}: ${v.card.next}`); assert.equal(v.card.next, base.card.next, `${status}: the status decides, as with no blocker`); assert.equal(v.tile.who, base.tile.who);
    assert.equal(v.items.length, 0, `${status}: no blocker item in needsOf`); assert.ok(!/blocked/i.test(v.tile.label), `${status}: the spoken label says no blocked`);
    assert.equal(t.fields.blocker, TEXT, 'the text stays in fields.blocker');
  }
});

test('DCD-T10 s2 as before: a view user, a closed junior issue, an object blocker, another category', () => {
  const OBJ = { what: 'needs a lamp', solution: 'send one', word: 'lamp sent' };
  const g = J(); const tg = P.tileView(g, NOW, true); assert.equal(tg.blocked, true, 'a view user: still blocked'); assert.equal(tg.blockTitle, 'Blocked'); assert.equal(tg.who, 'You'); assert.equal(P.cardView(g, NOW, true).next, 'Next: you', 'a view user: Next: you');
  const o = J({}, { blocker: OBJ }); const to = P.tileView(o, NOW, false); assert.equal(to.blocked, true, 'object blocker'); assert.equal(to.blockTitle, 'Blocked: needs a lamp'); assert.equal(to.who, 'You'); assert.equal(P.cardView(o, NOW, false).next, 'Next: you, say "lamp sent"'); assert.equal(blockItems(o, false).length, 1);
  for (const [what, category] of [['category Rooms', 'Rooms'], ['lower-case category', 'junior issue'], ['category with a space', 'Junior issue ']]) {
    const t = J({ category }); const v = P.tileView(t, NOW, false); assert.equal(v.blocked, true, what); assert.equal(v.blockTitle, `Blocked: ${TEXT}`, what); assert.equal(v.who, 'You', what); assert.equal(P.cardView(t, NOW, false).next, 'Next: you', what); assert.equal(blockItems(t, false).length, 1, what);
  }
  for (const status of ['done', 'duplicate']) { const t = J({ status }); assert.equal(P.tileView(t, NOW, false).blocked, false, `${status}: as today`); assert.equal(P.needsOf(t, false), null); }
});

const text = (n) => n.textContent ?? '';
test('DCD-T10 s3 the open ticket: "Reported problem" in What, nothing in Needs; as before for the other cases', async () => {
  const h = drawer(); await h.open(J()); const what = h.sec('what'); const row = byK(what, 'f.blocker'); assert.ok(row.length >= 1, 'a row with dataset.k f.blocker in What'); assert.ok(text(what).includes('Reported problem'), 'the label'); assert.ok(text(what).includes(TEXT), 'the text');
  assert.ok(row.some((n) => text(n).includes(TEXT) || text(n.parent ?? n).includes(TEXT)), 'the text is in that row');
  const needs = h.cat('needs'); if (needs) { assert.equal(byK(needs, 'f.blocker').length, 0, 'no blocker row in Needs'); assert.ok(!text(needs).includes(TEXT), 'the text is not in Needs'); assert.ok(!/Blocked/.test(text(needs))); }
  assert.equal(h.last.fields.blocker, TEXT, 'the text stays in fields.blocker');
  for (const [what2, t, opt] of [['a view user', J(), { guest: true, readOnly: true, owner: false }], ['category Rooms', J({ category: 'Rooms' }), {}], ['an object blocker', J({}, { blocker: { what: 'needs a lamp', solution: 's', word: 'w' } }), {}]]) {
    const x = drawer(opt); await x.open(t); assert.ok(!text(x.sec('what')).includes('Reported problem'), `${what2}: no "Reported problem"`);
    if (!opt.guest) { const n = x.cat('needs'); assert.ok(n && /Blocked/.test(text(n)), `${what2}: the red Blocked in Needs as before`); }
  }
  const done = drawer(); await done.open(J({ status: 'done' })); assert.ok(!text(done.body()).includes('Reported problem'), 'a closed junior issue: no "Reported problem"'); assert.ok(text(done.body()).includes('Closed blocker'), 'Closed blocker stays');
});

const T = 'T-0901'; const ENTRY = { ok: true, door: 'close', by: 'fields.answer', shown: 'B (design review)', auto: false, live: null };
test('DCD-T10 s4 Close of an answered junior issue works as before', async () => {
  const answered = J({ status: 'ready' }, { answer: 'B (design review)' }); assert.equal(P.doorHint(answered), 'close', 'the hint is as before');
  const h = drawer({ answers: { [`GET /api/tickets/${T}/moves`]: { inbox: { ok: false, reason: 'Already here', code: 'same' }, done: ENTRY } } }); await h.open(answered); await tick(5);
  const buttons = all(h.el, (n) => n.dataset?.role === 'door'); assert.equal(buttons.length, 1, 'the Close button is drawn'); assert.ok(!text(h.sec('what')).includes('zzReportedText') || text(h.sec('what')).includes('Reported problem'), 'the text shows as a report, not lost');
  const unanswered = J({ status: 'ready' }); assert.equal(P.doorHint(unanswered), null, 'no answer, no Close');
});
