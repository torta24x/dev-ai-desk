// NAV-T6 [sev:high] Dev Desk T-0336: the two side tabs: Board, Activity, Branches, CI, each one press away; the name and nothing else.
// Owner words (2026-12-29, verbatim): "once I click on activity, activity shows up, and then there should be another tab on the right side saying, let's say, branches, right? And the current tabs of activity and board ... need to be even smaller. So they need to be half the current size. The information display doesn't need to be there ... It just need to be saying activity, so that it is easy to navigate that way."
// On the real page (test/helpers/nav-page.mjs). NAV-T6 s1 what stands left and right of each tab, also with a tab that is off. s2 the text is the name, also after new counts.
// NAV-T6 s3 a press, Enter and Space open it, with one entry. s4 `[` and `]` walk the four and stop at the ends; not while something else has the keys.
// NAV-T6 s5 the marks on the body and the height of the header. s6 the cards start no mini timer and draw no mini view; dual.js by itself is as before.
// Mutants: no focus at the end of the ring (s3, T-0336 review); the ring goes round (s1, s4); a count drawn after a redraw (s2); an open branch detail does not count as busy (s4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { BR, loadAddress } from './helpers/nav-kit.mjs';
import { openDesk } from './helpers/nav-page.mjs';

const TAB = { board: 'deskTab', activity: 'flowTab', machines: 'sysTab', branches: 'brTab', ci: 'ciTab', deploy: 'depTab', docs: 'docsTab', usage: 'usageTab' };
const sides = (w) => ['stripL', 'stripR'].map((id) => { const b = w.$(id); assert.ok(b, `#${id} is on the page`); return w.visible(id) ? b.textContent : null; });

test('NAV-T6 s1 each tab has its neighbours at its sides, none at the ends, and a tab that is off is passed over', async (t) => {
  const w = await openDesk(t, '/board'); for (const [view, want] of [['board', [null, 'Activity']], ['activity', ['Board', 'Branches']], ['branches', ['Activity', 'CI']], ['ci', ['Branches', null]], ['machines', [null, null]], ['deploy', [null, null]], ['docs', [null, null]], ['usage', [null, null]], ['board', [null, 'Activity']]]) { await w.press(TAB[view]); assert.deepEqual(sides(w), want, view); }
  for (const [on, view, want] of [[{ branches: false }, 'activity', ['Board', 'CI']], [{ branches: false }, 'ci', ['Activity', null]], [{ ci: false }, 'branches', ['Activity', null]], [{ ci: false, branches: false }, 'activity', ['Board', null]]]) { const x = await openDesk(t, '/board', { on }); await x.press(TAB[view]); assert.deepEqual(sides(x), want, `${JSON.stringify(on)} on ${view}`); }
  const d = await openDesk(t, `/branches/${BR}`); assert.deepEqual(sides(d), ['Activity', 'CI'], 'a link opened cold'); await d.bar.location; await d.press('stripL'); await d.bar.back(); await d.settle(); assert.deepEqual(sides(d), ['Activity', 'CI'], 'after Back');
});
test('NAV-T6 s2 the text of a side tab is the name: no count, no dot, no title, whatever the desk says next', async (t) => {
  const w = await openDesk(t, '/activity'); const plain = (when) => { for (const [id, name] of [['stripL', 'Board'], ['stripR', 'Branches']]) { const b = w.$(id); assert.ok(b, `#${id} is on the page`); assert.equal(b.textContent, name, when); assert.equal(b.children.length, 0, `${when}: a node inside ${id}`); assert.ok(!b.getAttribute('title') && !/\d/.test(b.getAttribute('aria-label') ?? ''), when); assert.equal(b.tagName, 'BUTTON'); assert.equal(b.getAttribute('type'), 'button'); } };
  plain('at the start'); for (const n of [4, 17, 0]) { w.agents = n; w.clock.pass(10000); await w.settle(); assert.equal(w.$('flowN').textContent, String(n), 'the top row has the new count'); plain(`with ${n} agents`); }
  assert.ok(w.$('stripL').classList.contains('sidetab') && w.$('stripR').classList.contains('sidetab')); assert.equal(w.$('stripL').getAttribute('data-view'), 'board'); assert.equal(w.$('stripR').getAttribute('data-view'), 'branches');
  const kids = [...w.doc.body.children].map((n) => n.getAttribute('id') ?? n.tagName); assert.deepEqual(kids.slice(kids.indexOf('HEADER') + 1, kids.indexOf('HEADER') + 3), ['stripL', 'stripR'], 'after the header, so Tab reaches them there');
});
test('NAV-T6 s3 a press, Enter and Space each open the neighbour, one entry each', async (t) => {
  const w = await openDesk(t, '/board'); const want = ['/board']; const is = (path, view) => { want.push(path); assert.deepEqual(w.bar.urls, want); assert.equal(w.shown(), view); };
  sides(w); await w.press('stripR'); is('/activity', 'activity'); w.$('stripR').focus(); await w.key('Enter', {}, w.$('stripR')); is('/branches', 'branches'); await w.key(' ', {}, w.$('stripR')); is('/ci', 'ci'); await w.press('stripL'); is('/branches', 'branches'); assert.equal(w.$('brTab').getAttribute('aria-selected'), 'true', 'the top row follows'); await w.bar.back(4); await w.settle(); assert.equal(w.shown(), 'board'); assert.deepEqual(w.errors, []);
});
test('NAV-T6 s3 the focus of a person at the keyboard is never lost: at the end of the ring, where the pressed side tab goes away, it goes to the opened view or its top tab', async (t) => {
  // as in a browser: a node that is hidden or taken out loses the focus to the body
  for (const [from, strip, view, tab, main] of [['branches', 'stripR', 'ci', 'ciTab', 'ciMain'], ['activity', 'stripL', 'board', 'deskTab', 'cards']]) for (const key of ['Enter', ' ']) {
    const w = await openDesk(t, `/${from}`); sides(w); w.p.focus(w.$(strip)); await w.key(key, {}, w.$(strip)); await w.settle(); assert.equal(w.shown(), view); assert.equal(w.visible(strip), false, 'the side tab went away');
    const at = w.doc.activeElement; assert.ok(at && w.visible(at.getAttribute?.('id') ?? '') || (at && w.$(main).contains(at)), `the focus is on ${at?.getAttribute?.('id') ?? at?.tagName}, which is gone`); assert.ok(at === w.$(tab) || w.$(main).contains(at), `after ${from} to ${view} by ${JSON.stringify(key)} the focus is on ${at.getAttribute('id') ?? at.tagName}`); }
  const m = await openDesk(t, '/activity'); m.p.focus(m.$('stripR')); await m.key('Enter', {}, m.$('stripR')); assert.equal(m.doc.activeElement, m.$('stripR'), 'where the side tab stays, so does the focus: the next press goes on');
});
test('NAV-T6 s4 the bracket keys walk the four tabs and stop at the ends; nothing moves while another thing has the keys', async (t) => {
  await loadAddress(); const w = await openDesk(t, '/board'); const go = async (key, want, init, target) => { await w.key(key, init, target ?? w.doc.body); assert.equal(w.bar.here, want, `${key} ${JSON.stringify(init ?? {})}`); };
  await go('[', '/board'); for (const p of ['/activity', '/branches', '/ci', '/ci']) await go(']', p); assert.deepEqual(w.bar.urls, ['/board', '/activity', '/branches', '/ci'], 'no entry at the end'); for (const p of ['/branches', '/activity']) await go('[', p);
  const here = '/activity'; const still2 = async () => { await w.key('[', {}, w.doc.body); assert.equal(w.bar.here, '/branches', 'the detail is on the screen again'); }; const still = async (why, init, target) => { for (const k of ['[', ']']) { await w.key(k, init, target ?? w.doc.body); assert.equal(w.bar.here, here, `${k} while ${why}`); } };
  for (const m of ['ctrlKey', 'metaKey', 'altKey']) await still(m, { [m]: true }); for (const tag of ['input', 'textarea', 'select']) { const n = w.doc.createElement(tag); w.doc.body.append(n); await still(`typing in ${tag}`, {}, n); n.remove(); } const ce = w.p.el('div', { contenteditable: 'true' }); w.doc.body.append(ce); await still('typing in a text box', {}, ce); ce.remove();
  w.$('dlg').showModal(); await still('a dialog is open'); w.$('dlg').close(); await w.settle(); const menu = w.p.el('div', { class: 'menu floating' }); w.doc.body.append(menu); await still('a menu is open'); menu.remove(); w.agentPanel = true; await still('the agent panel is open'); w.agentPanel = false;
  const br = w.p.el('aside', { id: 'brPanel', class: 'bdwin' }); w.$('branchesMain').append(br); w.$('branchesMain').hidden = false; await still('a branch detail is on the screen'); w.$('branchesMain').hidden = true; await go(']', '/branches'); await still2(); br.remove(); await go('[', here); // a detail left in a page that is not shown holds nothing; on its own page it does
  const log = w.p.el('div', { class: 'cilogbox' }, w.p.el('div', { class: 'cilog', tabindex: '0' })); w.$('ciMain').append(log); w.$('ciMain').hidden = false; w.p.focus(log.children[0]); await still('the CI log has the focus', {}, log.children[0]); w.$('ciMain').hidden = true; log.remove(); w.p.focus(w.doc.body); await go(']', '/branches');
  const m = await openDesk(t, '/machines'); await m.key(']', {}, m.doc.body); await m.key('[', {}, m.doc.body); assert.deepEqual(m.bar.urls, ['/machines'], 'a tab outside the ring');
});
test('NAV-T6 s5 the body says which sides are taken, the root how high the header is', async (t) => {
  const w = await openDesk(t, '/board'); const marks = () => ['data-strip-l', 'data-strip-r'].map((k) => w.doc.body.hasAttribute(k)); for (const [view, want] of [['board', [false, true]], ['activity', [true, true]], ['branches', [true, true]], ['ci', [true, false]], ['machines', [false, false]]]) { await w.press(TAB[view]); assert.deepEqual(marks(), want, view); }
  assert.equal(w.doc.documentElement.style.getPropertyValue('--head-h'), '44px');
});
test('NAV-T6 s6 on the page the second card is not drawn small and starts no timer; dual.js alone is as before', async () => {
  const count = async (opts) => { const { mountDual } = await import('../public/dual.js'); const doc = makeDocument(); const root = doc.createElement('div'); doc.body.append(root); let timers = 0, minis = 0; const card = (id) => ({ id, title: id, render() {}, mini() { minis++; } });
    const dual = mountDual({ root, cards: [card('board'), card('activity')], schedule: () => { timers++; return () => {}; }, document: doc, overlay: { close: async () => true, isOpen: () => false }, ...opts }); await doc.fire(doc.body, 'keydown', { key: ']' }); const front = dual.focused(); dual.refresh(); return { timers, minis: minis > 0, front, panelOpen: dual.panelOpen?.() }; };
  assert.deepEqual(await count({ mini: false, keys: false }), { timers: 0, minis: false, front: 'board', panelOpen: false }); const was = await count({}); assert.deepEqual([was.timers, was.minis, was.front], [1, true, 'activity'], 'its own defaults');
  const { wireCards } = await import('../public/cards.js'); const doc = makeDocument(); const root = doc.createElement('div'), part = doc.createElement('div'); doc.body.append(root); const timers = []; let minis = 0; const cards = wireCards({ document: doc, root, api: async () => ({ agents: [], machines: [], repos: [] }), schedule: (fn, ms) => { timers.push(ms); return () => {}; }, overlay: { close: async () => true, isOpen: () => false, open() {}, forget() {} }, board: { config: () => ({ dual: { focused: 0.94, refreshMs: 777 } }), tickets: () => { minis++; return []; }, cols: [['inbox', 'Inbox']], viewer: () => 'owner1', busy: () => false, parts: [part], render() {} } });
  await doc.fire(doc.body, 'keydown', { key: ']' }); assert.equal(cards.dual.focused(), 'board', 'the page owns the bracket keys'); assert.equal(minis, 0, 'a mini view was drawn'); assert.equal(root.querySelectorAll('.dmrow').length, 0); assert.ok(timers.length <= 1, `timers: ${timers}`); cards.destroy();
});
