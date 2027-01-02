// OWM-T9 [sev:high] Dev Desk T-0447 slice 2 (R10): the grid item "+ n later" and the panel "Your messages" on the Activity page (public/activity.js, flow.js in the fake page).
// Owner words (brief-2 line 3, words 1, verbatim): "In the dev desk, we have the activity. In activity, the start is owner as, right? Rather than owner as, it should be the repo. Name, right, in a very short box. A repo name and then the following content. And if possible, we can have all the repo name as one. So for example, there are 10 chains working on the same repo. It should have one box as repo and then spanning into all 10 chain first prompt and then all the successive messages in front of it."
// §1 the item: [data-later=K1], testid grid-later, a button with a tab stop, not inside the prompt; none for n 0 or no `later` key. Mutant: the item drawn inside the prompt's element.
// §2 click, Enter and Space open the panel with one api call (GET /api/flow/later?ticket=T-0447) and not the chain. Mutant: [data-later] read after [data-open] in gridItem (the chain opens).
// §3 title "Your messages (7)" for total 6; the row's prompt first, then 6 messages old to new, each with its time; text by textContent ("<b>" makes no element); [image] and cut marks. Mutant: innerHTML for the text.
// §4 the notes of plan section 7 show only when true, and "Messages typed on this machine are not shown" always. Mutant: a note always shown.
// §5 Esc and Close shut the panel; the focus is on [data-later] of that row, also after a refresh painted the grid meanwhile. Mutant: focus back to a kept element (the old one).
// §6 the same answer again paints nothing (element identity); a new n paints once and no [data-row] moves. Mutant: the grid signature without `later`.
// §7 a 404 or a failed read: "No messages found", still closable; a newer press wins over an older read. Mutant: the failed read leaves an empty panel that cannot close.
// §8 exportSvg of the layout holds "+ 6 later". Mutant: the item left out of the image.
// §9 the stamp ends with ", no messages from your other machine yet" only while later.blocks is 0, and not at all without a `later` key. Mutant: the words always in the stamp.
// §10 no text of a message in location (the address), in any title attribute or element, or in a console call. Mutant: the text put in a title.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../public/flow.js';
import * as X from '../public/flowexport.js';
import { makeDocument } from './fake-dom.mjs';
import { chains, withEdges, deepFreeze, settle } from './helpers/grid.mjs';
import { laterPage, laterFlow, laterAnswer, PROMPT_WORDS, WORDS, watchConsole } from './helpers/owm.mjs';

const LATER_CALL = '/api/flow/later?ticket=T-0447';
const calls = (p) => p.asked.filter((x) => x.startsWith('/api/flow/later'));
const make = async (o = {}, answerOpts = {}) => { const ref = { flow: laterFlow(o), later: async () => laterAnswer(answerOpts) }; const p = laterPage(ref); await p.ready; return p; };
const texts = (p, id) => p.byTest(p.panel(), id).map((e) => e.textContent);

test('OWM-T9 §1 the item is a button of its own with a tab stop, and only when n > 0', async (t) => {
  const p = await make(); t.after(() => p.a.destroy());
  const item = p.later(); assert.ok(item, 'a [data-later] item'); assert.equal(p.dat(item, 'later'), 'K1'); assert.equal(p.dat(item, 'testid'), 'grid-later');
  assert.equal(item.getAttribute('role'), 'button'); assert.equal(item.getAttribute('tabindex'), '0'); assert.match(item.getAttribute('aria-label'), /6 later messages of yours/);
  assert.match(item.textContent, /\+\s?6(?: later)?/); assert.equal(item.closest('[data-open]'), null, 'it is not inside the prompt');
  assert.equal(p.byTest(p.el, 'grid-later').length, 1);
  for (const [name, o] of [['n 0', { n: 0, blocks: 3 }], ['no later key', { later: false }]]) { const q = await make(o); assert.equal(q.later(), null, name); q.a.destroy(); }
});

test('OWM-T9 §2 click, Enter and Space open the panel with one call and not the chain', async (t) => {
  for (const how of ['click', 'Enter', ' ']) {
    const p = await make(); t.after(() => p.a.destroy()); const before = p.asked.length;
    if (how === 'click') await p.press(p.later()); else await p.key(p.later(), how);
    assert.deepEqual(calls(p), [LATER_CALL], how); assert.equal(p.asked.length, before + 1, `${how}: one api call and no other`);
    assert.equal(p.opened.length, 1, how); assert.equal(p.byData(p.el, 'node').length, 0, `${how}: the chain did not open`); assert.ok(p.isOpen(), how);
  }
  const p = await make(); t.after(() => p.a.destroy()); await p.press(p.byData(p.el, 'open', 'K1')[0]);
  assert.deepEqual(calls(p), [], 'a press on the prompt asks for no messages'); assert.ok(p.byData(p.el, 'node').length > 0, 'the prompt opens the chain, as before');
});

test('OWM-T9 §3 the panel: title, the prompt first, 6 messages old to new with their times, text as text', async (t) => {
  const over = [{ text: `T-0447 ${WORDS(1)} <b>bold</b> and <img src=x>` }, { images: 2, text: `T-0447 ${WORDS(2)} with two pictures` }, { cut: true, text: `T-0447 ${WORDS(3)} long one` }];
  const p = await make({}, { over }); t.after(() => p.a.destroy()); await p.press(p.later());
  const panel = p.panel(); assert.equal(p.opened.at(-1).label, 'Your messages (7)'); assert.match(panel.textContent, /Your messages \(7\)/);
  assert.equal(p.byTest(panel, 'later-list').length, 1);
  const want = laterAnswer({ over }).messages.map((m) => m.text); assert.deepEqual(texts(p, 'later-text').slice(-6), want, 'old to new, as the answer gives them');
  const at = texts(p, 'later-at'); assert.ok(at.length >= 6 && at.slice(-6).every((x) => x.trim() && !/invalid|nan|undefined/i.test(x)), JSON.stringify(at)); assert.equal(new Set(at.slice(-6)).size, 6, 'each message has its own time');
  const whole = panel.textContent; assert.ok(whole.indexOf(PROMPT_WORDS) >= 0 && whole.indexOf(PROMPT_WORDS) < whole.indexOf(want[0]), 'the first prompt comes before the first message');
  const lines = p.byTest(panel, 'later-msg'); assert.ok(lines.length >= 6);
  for (const e of p.byTest(panel, 'later-text')) assert.equal(e.children.length, 0, 'a text makes no element');
  const [m1, m2, m3, m4] = lines.slice(-6); assert.match(m2.textContent, /\[[^\]]*image/i); assert.match(m3.textContent, /cut/i);
  assert.ok(!/\[[^\]]*image/i.test(m1.textContent) && !/\[[^\]]*image/i.test(m4.textContent), 'no image mark on a message with no image'); assert.ok(!/cut/i.test(m4.textContent));
});

test('OWM-T9 §4 the notes show only when true; the note about this machine is always there', async (t) => {
  const none = await make(); t.after(() => none.a.destroy()); await none.press(none.later());
  const n0 = texts(none, 'later-note').join(' | '); assert.match(n0, /Messages typed on this machine are not shown/); assert.ok(!/older not shown|no longer on this disk|could not be read/.test(none.panel().textContent), n0);
  const some = await make({}, { older: 3, gone: 2, bad: 4 }); t.after(() => some.a.destroy()); await some.press(some.later());
  const n1 = texts(some, 'later-note').join(' | ');
  for (const re of [/3 older not shown/, /2 no longer on this disk/, /4 blocks could not be read/, /Messages typed on this machine are not shown/]) assert.match(n1, re);
  for (const [name, o, re] of [['older', { older: 3 }, /older not shown/], ['gone', { gone: 2 }, /no longer on this disk/], ['bad', { bad: 4 }, /could not be read/]]) {
    const p = await make({}, o); t.after(() => p.a.destroy()); await p.press(p.later()); const notes = texts(p, 'later-note').join(' | ');
    assert.match(notes, re, name); for (const [other, , r2] of [['older', 0, /older not shown/], ['gone', 0, /no longer on this disk/], ['bad', 0, /could not be read/]]) if (other !== name) assert.ok(!r2.test(notes), `${name}: the note of ${other} is there`);
  }
});

test('OWM-T9 §5 Esc and Close shut the panel and the focus is on [data-later] of that row, also after a repaint', async (t) => {
  for (const how of ['esc', 'close']) for (const repaint of [false, true]) {
    const p = await make(); t.after(() => p.a.destroy()); const first = p.later(); await p.key(first, 'Enter'); assert.ok(p.isOpen()); p.closeButton()?.focus(); // the focus is in the panel, as a person leaves it
    if (repaint) { await p.refresh(laterFlow({ n: 7 })); assert.notEqual(p.later(), first, 'the grid was painted again: a new element'); assert.match(p.later().textContent, /7/); }
    if (how === 'esc') await p.esc(); else { const b = p.closeButton(); assert.ok(b, 'a Close button'); await p.press(b); }
    assert.equal(p.isOpen(), false, `${how}, repaint ${repaint}`); assert.equal(p.doc.body.contains(p.opened.at(-1).el), false, 'the panel is gone from the page');
    const f = p.focusedLater(); assert.ok(f, `${how}, repaint ${repaint}: the focus is on a [data-later]`); assert.equal(f, p.later(), 'the element that is on the page now, not the old one'); assert.equal(p.dat(f, 'later'), 'K1');
  }
});

test('OWM-T9 §6 the same answer again paints nothing; a new n paints once and moves no row', async (t) => {
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const p = await make(); t.after(() => p.a.destroy()); const rows = p.rows(), item = p.later(); assert.ok(rows.length >= 1);
  await p.refresh(laterFlow({ n: 6 })); assert.ok(same(p.rows(), rows), 'same row elements'); assert.equal(p.later(), item, 'same item element');
  const ys = () => p.rows().map((r) => [p.dat(r, 'row'), p.every(r, (e) => e.classList.contains('ghit')).map((h) => h.getAttribute('y'))].join(':'));
  const before = ys(); await p.refresh(laterFlow({ n: 7 }));
  assert.notEqual(p.later(), item, 'a new n paints'); assert.match(p.later().textContent, /\+\s?7/); assert.deepEqual(ys(), before, 'no row moves');
  const once = p.later(), rows2 = p.rows(); await p.refresh(laterFlow({ n: 7 })); assert.equal(p.later(), once, 'and once only'); assert.ok(same(p.rows(), rows2));
  await p.refresh(laterFlow({ n: 0, blocks: 3 })); assert.equal(p.later(), null, 'n 0: the item goes');
});

test('OWM-T9 §7 a 404 or a failed read says "No messages found" and the panel still closes', async (t) => {
  for (const [name, later] of [['throws', async () => new Error('HTTP 404')], ['null', async () => null]]) {
    const p = laterPage({ flow: laterFlow(), later }); await p.ready; t.after(() => p.a.destroy());
    await p.press(p.later()); assert.ok(p.isOpen(), name); assert.match(p.panel().textContent, /No messages found/, name);
    const b = p.closeButton(); assert.ok(b, `${name}: Close`); await p.press(b); assert.equal(p.isOpen(), false, name);
    await p.press(p.later()); assert.ok(p.isOpen(), `${name}: it opens again`); await p.esc(); assert.equal(p.isOpen(), false, `${name}: Esc`);
  }
});

test('OWM-T9 §8 the image export holds "+ 6 later"', () => {
  const g = deepFreeze(chains([{ id: 'K1', ask: { repo: 'kit', ticket: 'T-0447', label: PROMPT_WORDS }, agents: [['K1p', 'plan'], ['K1h', null, { kind: 'helper' }]] }]));
  const layout = F.layoutGrid(F.chainRows(g, g.detail, { later: { 'T-0447': 6 } }), { w: 1840 });
  const V = { fill: 'rgb(10, 20, 30)', stroke: 'rgb(40, 50, 60)', 'stroke-width': '1.6px', 'stroke-dasharray': 'none', opacity: '1', 'font-family': 'sans-serif', 'font-size': '13px', 'font-weight': '600', color: 'rgb(1, 1, 1)', 'background-color': 'rgb(247, 249, 252)', 'border-top-style': 'none', 'border-top-color': 'rgb(9, 9, 9)', filter: 'none' };
  const doc = makeDocument(); const act = doc.createElement('div'); act.className = 'act'; doc.body.append(act);
  const out = X.exportSvg({ doc, layout, matches: null, host: act, getStyle: () => ({ getPropertyValue: (k) => V[k] ?? '' }), title: 'Flow, all', time: 'now', legend: [], look: { stage: act, title: act, small: act } });
  const words = [...out.xml.matchAll(/>([^<>]+)<\/text>/g)].map((m) => m[1]); assert.ok(words.includes('+ 6 later'), words.join(' | '));
});

test('OWM-T9 §9 the stamp ends with ", no messages from your other machine yet" only while later.blocks is 0', async (t) => {
  const p = await make({ n: 0, blocks: 0 }); t.after(() => p.a.destroy()); const END_WORDS = ', no messages from your other machine yet';
  assert.ok(p.stamp()?.endsWith(END_WORDS), p.stamp()); await p.refresh(laterFlow({ n: 0, blocks: 0 })); assert.ok(p.stamp().endsWith(END_WORDS), 'it stays while there is none');
  await p.refresh(laterFlow({ n: 2, blocks: 2 })); assert.ok(!/no Mac messages/.test(p.stamp()), `gone with the first block: ${p.stamp()}`);
  await p.refresh(laterFlow({ later: false })); assert.ok(!/no Mac messages/.test(p.stamp()), 'no later key: nothing');
  const q = await make({ later: false }); t.after(() => q.a.destroy()); assert.ok(!/no Mac messages/.test(q.stamp() ?? ''), 'a page of a view user: no words');
  await p.refresh(laterFlow({ n: 0, blocks: 0 })); assert.ok(p.stamp().endsWith(END_WORDS), 'back to 0 blocks: the words come back');
});

test('OWM-T9 §10 no text of a message in the address, in a title, or in the console', async (t) => {
  const seen = watchConsole(t); const p = await make(); t.after(() => p.a.destroy());
  await p.press(p.later()); await p.refresh(laterFlow({ n: 7 })); await p.esc(); await p.press(p.later()); await p.key(p.later(), 'Enter');
  const WORD = /zzword\d+alpha/;
  assert.ok(!WORD.test(JSON.stringify(p.addresses)), `the address: ${JSON.stringify(p.addresses)}`);
  const titles = p.every(p.doc.body, (e) => (e.getAttribute('title') ?? '') !== '' || e.title || e.tagName === 'title').map((e) => `${e.getAttribute('title') ?? ''}${e.title ?? ''}${e.tagName === 'title' ? e.textContent : ''}`);
  assert.ok(!titles.some((x) => WORD.test(x)), `a title holds a message: ${titles.filter((x) => WORD.test(x)).join(' | ')}`);
  assert.ok(!p.every(p.doc.body, (e) => WORD.test(e.getAttribute('aria-label') ?? '')).length, 'an aria-label holds a message');
  assert.ok(!seen.some((x) => WORD.test(x)), 'a console call holds a message'); await settle();
});
