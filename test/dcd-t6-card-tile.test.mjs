// DCD-T6 [sev:high] Dev Desk T-0450: the mark on the tile and on the roomy card (DeskPanel.decideMark, tile, tileView, DeskCard.card).
// Owner words (2027-01-02, verbatim): "when the ticket says it's blocked, it should have its artifact page inside the ticket itself so that I can click on the ticket go to the artifact page and make the required decision done that, and also waiting should be on that."
// DCD-T6 s1 decideMark, state link: the node, its words, its href, target, rel, title, aria-label; draggable not set. s2 onclick, onkeydown and ondragstart: which stop and which prevent.
// DCD-T6 s3 the other states and the url that is no https: address. s4 the tile: the mark in .c2, tileView adds decide and nothing else. s5 the roomy card: "jstat jdecide", last of ".jrow.jstatus".
// DCD-T6 s6 a guest draws nothing; no entry gives the same node as before; nothing is drawn from fields.decide; text only, no markup.
// Planted faults and the assert that catches each one:
//  remove one stopPropagation                      -> s2 (each handler counts stops)
//  build href from fields.decide                   -> s6 "the address of the entry, never the field"
//  show a count with no count key                  -> s1 "Decide" alone and no title
//  draw for a guest                                -> s6 guest (tile and card equal to before)
//  preventDefault on Enter (the link would not open) -> s2 Enter, "m": prevents 0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dom, drawn, mk, NOW } from './helpers/crd-fixture.mjs';
import { hasClass, loadDesk, plainOf, textOf, walkAll } from './helpers/jbd-kit.mjs';
import { addr, clean, href } from './helpers/dcd-kit.mjs';

clean();
const { document } = dom(); const { D, P } = loadDesk({ document });
const LINK = (extra = {}) => ({ waits: 'page', state: 'link', url: href('t6'), ...extra });
const mark = (entry, key = 'T-0269') => { assert.equal(typeof P?.decideMark, 'function', 'no function: DeskPanel.decideMark'); return P.decideMark(document, entry, key); };
const ev = (key) => { const e = { key, stops: 0, prevents: 0, stopPropagation() { e.stops++; }, preventDefault() { e.prevents++; } }; return e; };
const byTest = (n, id) => walkAll(n, (x) => x.dataset?.testid === id);
const aria = (n) => n['aria-label'] ?? n.ariaLabel ?? n.getAttribute?.('aria-label');
const T = (over = {}, fields = {}) => plainOf(mk({ status: 'building', ...over }, fields));
const tile = (t, o = {}) => { assert.equal(typeof P?.tile, 'function'); return P.tile(document, t, { now: NOW, ...o }); };
const card = (t, o = {}) => { assert.equal(typeof D?.card, 'function', 'no function: DeskCard.card'); return D.card(document, t, { now: NOW, guest: false, column: t.status, agents: new Map(), fields: ['type', 'repo', 'priority', 'branch', 'agent', 'age'], branchHover: false, branchNames: () => [], ...o }); };

test('DCD-T6 s1 decideMark, state link: a link that opens the page, with count and without', () => {
  const a = mark(LINK({ count: 4 })); assert.equal(a.tagName, 'A'); assert.equal(a.dataset.testid, 'decide'); assert.equal(a.className, 'decide');
  assert.equal(a.href, href('t6')); assert.equal(a.target, '_blank'); assert.equal(a.rel, 'noopener noreferrer'); assert.equal(a.textContent, 'Decide 4'); assert.equal(a.title, '4 open on this page');
  assert.equal(aria(a), 'Decide, T-0269, opens the page'); assert.equal(a.draggable, undefined, 'draggable is not set: a link that is not draggable hands the drag to the card');
  const b = mark(LINK()); assert.equal(b.textContent, 'Decide'); assert.ok(!b.title, 'a title only with a count'); assert.equal(aria(b), 'Decide, T-0269, opens the page'); assert.equal(b.href, href('t6'));
  assert.equal(aria(mark(LINK(), 'T-0001')), 'Decide, T-0001, opens the page', 'the key of the call');
  assert.equal(mark(LINK({ count: 1 })).textContent, 'Decide 1'); assert.equal(mark(LINK({ count: 1 })).title, '1 open on this page');
});

test('DCD-T6 s2 the handlers: each one stops; only Space and the drag start prevent', () => {
  const a = mark(LINK({ count: 2 }));
  const c = ev(); a.onclick(c); assert.deepEqual([c.stops, c.prevents], [1, 0], 'click stops, does not prevent (the link must open)');
  for (const key of ['Enter', ' ', 'm', 'Escape', 'Tab', 'ArrowDown']) { const k = ev(key); a.onkeydown(k); assert.equal(k.stops, 1, `key "${key}" stops`); assert.equal(k.prevents, key === ' ' ? 1 : 0, `key "${key}" prevents: ${key === ' '}`); }
  const d = ev(); a.ondragstart(d); assert.deepEqual([d.stops, d.prevents], [1, 1], 'drag start stops and prevents');
  for (const h of ['onclick', 'onkeydown', 'ondragstart']) assert.equal(typeof a[h], 'function', h);
});

test('DCD-T6 s3 the other states; an address that is not https is never a link', () => {
  const m = mark({ waits: 'status', state: 'missing' }); assert.equal(m.tagName, 'SPAN'); assert.equal(m.dataset.testid, 'decide-missing'); assert.equal(m.textContent, 'page missing');
  const n = mark({ waits: 'status', state: 'answered' }); assert.equal(n.tagName, 'SPAN'); assert.equal(n.dataset.testid, 'decide-answered'); assert.equal(n.textContent, 'answered');
  assert.equal(mark({ waits: 'blocker', state: 'missing' }).dataset.testid, 'decide-missing'); assert.equal(mark({ waits: 'blocker', state: 'answered' }).dataset.testid, 'decide-answered');
  for (const e of [{ waits: 'blocker', state: 'desk' }, null, undefined, { waits: 'page', state: 'link' }, LINK({ url: 'http://claude.ai/x' }), LINK({ url: 'javascript:alert(1)' }), LINK({ url: '//claude.ai/x' }), LINK({ url: '' }), LINK({ url: 5 })]) assert.equal(mark(e), '', JSON.stringify(e));
  const odd = addr('"><img src=x onerror=alert(1)>'); const a = mark(LINK({ url: odd })); assert.equal(a.href, odd, 'the text goes in as text'); assert.equal(walkAll(a, (x) => x.tagName === 'IMG').length, 0); assert.equal(a.textContent, 'Decide');
});

test('DCD-T6 s4 the tile: the mark stands in the second line; tileView adds decide and changes no other value', () => {
  const t = T(); const c = tile(t, { decide: LINK({ count: 4 }) }); const c2 = walkAll(c, (n) => hasClass(n, 'c2'))[0]; assert.ok(c2, 'the second line');
  assert.equal(byTest(c2, 'decide').length, 1, 'one link in .c2'); assert.equal(byTest(c, 'decide').length, 1, 'and nowhere else'); assert.equal(byTest(c, 'decide')[0].textContent, 'Decide 4');
  for (const [state, id] of [['missing', 'decide-missing'], ['answered', 'decide-answered']]) { const x = tile(T({ status: 'waiting_owner' }), { decide: { waits: 'status', state } }); assert.equal(byTest(walkAll(x, (n) => hasClass(n, 'c2'))[0], id).length, 1, state); }
  const base = plainOf(P.tileView(t, NOW, false)); const entry = LINK({ count: 4 }); const view = plainOf(P.tileView(t, NOW, false, entry));
  assert.deepEqual(view, { ...base, decide: entry }, 'decide added, nothing else changed'); const { decide, ...rest } = plainOf(P.tileView(t, NOW, false, undefined)); assert.equal(decide ?? null, null); assert.deepEqual(rest, base);
  const blocked = T({}, { blocker: { what: 'needs a lamp', solution: 's', word: 'w' } }); assert.equal(plainOf(P.tileView(blocked, NOW, false, entry)).blockTitle, plainOf(P.tileView(blocked, NOW, false)).blockTitle, 'the red Blocked word is as before');
});

test('DCD-T6 s5 the roomy card: "jstat jdecide", the last child of the row .jrow.jstatus; the row is made when it has no other line', () => {
  const rowOf = (c) => walkAll(c, (n) => hasClass(n, 'jrow') && hasClass(n, 'jstatus'));
  const plain = card(T()); assert.equal(rowOf(plain).length, 0, 'no other line, no row today');
  const c = card(T(), { decide: LINK({ count: 4 }) }); const [row] = rowOf(c); assert.ok(row, 'the row is made'); assert.equal(rowOf(c).length, 1);
  const last = row.children.at(-1); assert.ok(hasClass(last, 'jstat') && hasClass(last, 'jdecide'), `the last child: ${last?.className}`); assert.equal(byTest(last, 'decide')[0].textContent, 'Decide 4'); assert.equal(byTest(c, 'decide').length, 1);
  const two = card(T({ status: 'review' }, { blocker: { what: 'needs a lamp', solution: 's', word: 'w' } }), { decide: LINK() }); const [row2] = rowOf(two); assert.ok(row2.children.length >= 2, 'after the blocked line');
  assert.ok(hasClass(row2.children.at(-1), 'jdecide'), 'the last one'); assert.ok(hasClass(row2.children[0], 'jblocked'), 'the blocked line first');
  for (const [state, id] of [['missing', 'decide-missing'], ['answered', 'decide-answered']]) { const x = card(T({ status: 'waiting_owner' }), { decide: { waits: 'status', state } }); assert.ok(hasClass(rowOf(x)[0].children.at(-1), 'jdecide'), state); assert.equal(byTest(x, id).length, 1); }
  const none = card(T(), { decide: { waits: 'blocker', state: 'desk' } }); assert.equal(rowOf(none).length, 0, 'state desk draws nothing');
});

test('DCD-T6 s6 a guest draws nothing; no entry is the node as before; nothing of fields.decide is drawn; the address is the entry address', () => {
  const t = T({}, { blocker: { what: 'needs a lamp', solution: 's', word: 'w' } }); const e = LINK({ count: 2 });
  assert.deepEqual(drawn(tile(t, { guest: true, decide: e })), drawn(tile(t, { guest: true })), 'tile, guest'); assert.equal(byTest(tile(t, { guest: true, decide: e }), 'decide').length, 0);
  assert.deepEqual(drawn(card(t, { guest: true, decide: e })), drawn(card(t, { guest: true })), 'card, guest'); assert.equal(byTest(card(t, { guest: true, decide: e }), 'decide').length, 0);
  const before = drawn(tile(t)); for (const decide of [undefined, null, { waits: 'blocker', state: 'desk' }, LINK({ url: 'http://claude.ai/x' })]) assert.deepEqual(drawn(tile(t, { decide })), before, `tile with ${JSON.stringify(decide)} is the tile of before`);
  const cb = drawn(card(t)); for (const decide of [undefined, null, { waits: 'blocker', state: 'desk' }, LINK({ url: 'http://claude.ai/x' })]) assert.deepEqual(drawn(card(t, { decide })), cb, `card with ${JSON.stringify(decide)}`);
  const f = T({}, { decide: { url: addr('fromfield'), question: 'Which?' } }); assert.deepEqual(drawn(tile(f)), drawn(tile(T())), 'nothing is drawn from fields.decide'); assert.deepEqual(drawn(card(f)), drawn(card(T())));
  const x = tile(f, { decide: LINK({ url: href('fromentry') }) }); assert.equal(byTest(x, 'decide')[0].href, href('fromentry'), 'the address of the entry, never the field'); assert.ok(!textOf(x).includes('Which?'));
});
