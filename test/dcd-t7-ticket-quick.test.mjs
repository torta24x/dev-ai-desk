// DCD-T7 [sev:high] Dev Desk T-0450: the decide line in the open ticket (first child of the body) and the mark in the quick look.
// Owner words (2027-01-02, verbatim): "when the ticket says it's blocked, it should have its artifact page inside the ticket itself so that I can click on the ticket go to the artifact page and make the required decision done that, and also waiting should be on that."
// DCD-T7 s1 the line is the FIRST child of the body, above Needs; its words for link (count and question in the four ways), missing and answered; the `a` inside.
// DCD-T7 s2 no entry or state desk: the body starts as before; a guest: nothing; the question is text. s3 the quick look: the mark is a child of ".quick"; guest and no entry give the same node.
// Planted faults and the assert that catches each one:
//  append the line after Needs (not first)          -> s1 "the first child" and "before the Needs section"
//  draw the line for state desk                      -> s2 desk
//  set the question as markup                        -> s2 no B or IMG node
//  draw for a guest                                  -> s2 guest, s3 guest
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOVES, cls, drawn, mk, one, panelJs, plain } from './helpers/crd-fixture.mjs';
import { hasClass, loadDesk, plainOf, walkAll } from './helpers/jbd-kit.mjs';
import { clean, href } from './helpers/dcd-kit.mjs';

clean();
const LINK = (extra = {}) => ({ waits: 'page', state: 'link', url: href('t7'), ...extra });
const byTest = (n, id) => walkAll(n, (x) => x.dataset?.testid === id);
const BLOCK = { what: 'needs a lamp', solution: 'send one', word: 'lamp sent' };
async function opened(ticket, { entry, guest = false, asked = [] } = {}) {
  const { P, document } = panelJs(); const api = async () => plain(ticket);
  const p = P.create({ document, api, moves: MOVES, isOwner: () => !guest, readOnly: () => guest, guest: () => guest, live: () => null, confirm: () => false, onChange: () => {}, requestPause: () => {}, onOpen: () => {}, onClose: () => {},
    ...(entry === undefined ? {} : { decide: (key) => { asked.push(key); return entry; } }) });
  document.body.append(p.el); await p.open(plain(ticket)); await new Promise((r) => setTimeout(r, 0));
  const body = one(p.el, (n) => cls(n, 'pbody')); return { body, el: p.el, lineOf: () => body.children[0], asked };
}
const T = (over = {}, fields = {}) => mk({ status: 'building', ...over }, fields);
const words = (line) => line.textContent.replace('Open the page', '').trim();

test('DCD-T7 s1 the decide line: first child, above Needs, its words, the link inside', async () => {
  const t = T({}, { blocker: BLOCK }); const x = await opened(t, { entry: LINK({ count: 4, question: 'Which colour?' }) });
  const line = x.lineOf(); assert.ok(line, 'a first child'); assert.equal(line.dataset.testid, 'decide-line'); assert.equal(line.className, 'pdecide'); assert.deepEqual(x.asked.slice(0, 1), ['T-0901'], 'asked for the key of the ticket');
  assert.equal(words(line), 'Decide (4 open): Which colour?'); const a = byTest(line, 'decide'); assert.equal(a.length, 1); assert.equal(a[0].tagName, 'A'); assert.equal(a[0].textContent, 'Open the page');
  assert.equal(a[0].href, href('t7')); assert.equal(a[0].target, '_blank'); assert.equal(a[0].rel, 'noopener noreferrer');
  const needs = x.body.children.findIndex((c) => c.dataset?.cat === 'needs'); assert.ok(needs > 0, 'the Needs section is there, and is not first'); assert.equal(x.body.children.indexOf(line), 0, 'above Needs');
  assert.equal(walkAll(x.body, (n) => n.dataset?.testid === 'decide-line').length, 1, 'one line');
  const cases = [[{ count: 4 }, 'Decide (4 open)'], [{ question: 'Which colour?' }, 'Decide: Which colour?'], [{}, 'Decide'], [{ count: 1, question: 'Q?' }, 'Decide (1 open): Q?']];
  for (const [extra, want] of cases) { const y = await opened(T(), { entry: LINK(extra) }); assert.equal(words(y.lineOf()), want, JSON.stringify(extra)); assert.equal(byTest(y.lineOf(), 'decide').length, 1); assert.equal(y.lineOf().dataset.testid, 'decide-line'); }
  const miss = await opened(T({ status: 'waiting_owner' }), { entry: { waits: 'status', state: 'missing' } }); assert.equal(miss.lineOf().dataset.testid, 'decide-line'); assert.equal(miss.lineOf().textContent, 'Waits on you. Page missing.'); assert.equal(byTest(miss.lineOf(), 'decide').length, 0, 'no link when the page is missing');
  const ans = await opened(T({ status: 'waiting_owner' }), { entry: { waits: 'status', state: 'answered' } }); assert.equal(ans.lineOf().textContent, 'Answered on the page. Move the ticket.'); assert.equal(ans.lineOf().className, 'pdecide'); assert.equal(byTest(ans.lineOf(), 'decide').length, 0);
  const blk = await opened(T({ status: 'review' }, { blocker: BLOCK }), { entry: { waits: 'blocker', state: 'missing' } }); assert.equal(blk.lineOf().textContent, 'Waits on you. Page missing.', 'a blocker with a word and no page');
});

test('DCD-T7 s2 no entry or desk: the body is as before; a guest: nothing; the question is text', async () => {
  const t = T({}, { blocker: BLOCK }); const base = await opened(t);
  for (const entry of [null, { waits: 'blocker', state: 'desk' }, LINK({ url: 'http://claude.ai/x' })]) { const y = await opened(t, { entry }); assert.equal(walkAll(y.body, (n) => n.dataset?.testid === 'decide-line').length, 0, JSON.stringify(entry)); assert.deepEqual(drawn(y.body), drawn(base.body), `the body is as before: ${JSON.stringify(entry)}`); }
  for (const entry of [LINK({ count: 2, question: 'Q?' }), { waits: 'status', state: 'missing' }, { waits: 'status', state: 'answered' }]) { const g = await opened(t, { entry, guest: true }); assert.equal(walkAll(g.body, (n) => n.dataset?.testid === 'decide-line' || n.dataset?.testid === 'decide').length, 0, `guest, ${entry.state}`); }
  const evil = '<b>bold</b><img src=x onerror=alert(1)>'; const e = await opened(t, { entry: LINK({ question: evil }) });
  assert.equal(words(e.lineOf()), `Decide: ${evil}`, 'the question is shown as text'); assert.equal(walkAll(e.lineOf(), (n) => n.tagName === 'B' || n.tagName === 'IMG').length, 0, 'no node is made from it');
  assert.equal(walkAll(e.lineOf(), (n) => n.tagName === 'A').length, 1, 'only the one link');
});

test('DCD-T7 s3 the quick look: the mark is a child of .quick; a guest and no entry give the node of before', () => {
  const { document } = panelJs(); const { P } = loadDesk({ document }); const t = plainOf(T({}, { blocker: BLOCK }));
  const q = (o) => { assert.equal(typeof P.quickLook, 'function'); return P.quickLook(document, t, o); };
  const a = q({ guest: false, decide: LINK({ count: 3 }) }); assert.ok(hasClass(a, 'quick')); const m = byTest(a, 'decide'); assert.equal(m.length, 1); assert.equal(m[0].textContent, 'Decide 3'); assert.equal(m[0].href, href('t7'));
  assert.ok(a.children.includes(m[0]), 'the mark is a child of .quick');
  for (const [state, id] of [['missing', 'decide-missing'], ['answered', 'decide-answered']]) assert.equal(byTest(q({ guest: false, decide: { waits: 'status', state } }), id).length, 1, state);
  const before = drawn(q({ guest: false }));
  for (const decide of [undefined, null, { waits: 'blocker', state: 'desk' }, LINK({ url: 'http://claude.ai/x' })]) assert.deepEqual(drawn(q({ guest: false, decide })), before, `no mark for ${JSON.stringify(decide)}`);
  const gb = drawn(q({ guest: true })); assert.deepEqual(drawn(q({ guest: true, decide: LINK({ count: 3 }) })), gb, 'a guest: the same node'); assert.equal(byTest(q({ guest: true, decide: LINK() }), 'decide').length, 0);
});
