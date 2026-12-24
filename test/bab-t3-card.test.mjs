// BAB-T3 [sev:medium] Dev Desk T-0240: the one card of public/branch-about.js: it opens on a rest or a focus, stays over a redraw, and closes first on Esc.
// Owner words (2026-12-24, verbatim): "every feature branch should have a description ... available even when hover on the feature branch"
// BAB-T3 §1 a pointer that rests 300 ms opens one card, sooner does not. §2 a focus opens at once; on a row, for the name inside it.
// BAB-T3 §3 text, sign, both, facts lines; markup stays text. §4 closes on leave, focus out, scroll (but for the scroll that a Tab makes), press; a redraw keeps it while the same name is there.
// BAB-T3 §5 Esc: the card first, the thing under it on the next press; a text field keeps its own Esc under a pointer card.
// BAB-T3 §6 aria-describedby and the title: put on, taken off, put back, on no other node. §7 the place. §8 no request, one index for each board.
// BAB-T3 §9 markAbout wins. §10 nothing to say: no card. §11 inside an open dialog. §12 never two cards. §13 only the text is masked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserPage } from './helpers/bab-dom.mjs';

let M = null, why = ''; try { M = await import('../public/branch-about.js'); } catch (e) { why = e.message; }
const A = 'feature/2026-12-20-harbour-ledger-lists-every-ship-t0901', B = 'feature/2026-12-21-lamp-posts-count-their-own-hours-of-light', S = 'work/lamps', BARE = 'work/cranes';
const TEXT = 'The harbour ledger lists each ship.', SIGN = 'name or description missing';
const ticket = (key, branch, branchDescription = undefined, more = {}) => ({ key, name: `made-up ${key}`, branch, status: 'building', ...more, fields: branchDescription === undefined ? {} : { branchDescription } });
const BOARD = () => [ticket('T-0901', A, TEXT), ticket('T-0902', B, 'Lamp posts count hours.'), ticket('T-0903', S, 'Short but told.')];

function rig(t, { board = BOARD(), guest = false, page = {}, own = {} } = {}) {
  assert.ok(M, `public/branch-about.js loads: ${why}`); const p = browserPage(page); p.clock.take(t); const calls = []; const hadFetch = globalThis.fetch; globalThis.fetch = p.win.fetch = async (u) => { calls.push(u); throw new Error('no request here'); }; t.after(() => { globalThis.fetch = hadFetch; });
  const g = { ...p, calls, board }; g.card = M.mountBranchAbout({ document: p.doc, win: p.win, tickets: () => g.board, guest: () => guest, pointAt: p.pointAt, ...own }); t.after(() => g.card?.close?.());
  g.name = (branch, more = {}) => { const n = p.el(more.tag ?? 'span', { 'data-branch': branch, box: [100, 100, 80, 20], ...Object.fromEntries(Object.entries(more).filter(([k]) => k !== 'tag')) }, branch); return n; };
  g.put = (...kids) => { p.body.append(...kids); return kids[0]; };
  g.all = () => p.doc.querySelectorAll('.bacard'); g.open = () => g.all().filter((c) => { for (let x = c; x?.tagName; x = x.parentNode) if (x.hidden || x.style.display === 'none') return false; return true; });
  g.one = () => { const o = g.open(); assert.equal(o.length, 1, `one open card, got ${o.length}`); assert.equal(g.all().length, 1, 'and one in the page'); return o[0]; };
  g.none = (what) => assert.equal(g.open().length, 0, what); g.say = (c) => { const n = g.one().querySelector(c); return n && !n.hidden ? n.textContent : ''; };
  g.facts = () => { const f = g.one().querySelectorAll('.bacardf').filter((n) => !n.hidden); const kids = f.length === 1 ? [...f[0].children].filter((k) => k.tagName !== '#TEXT') : []; return (kids.length ? kids : f).map((n) => n.textContent).filter(Boolean); };
  g.rest = (n, ms = 300) => { p.point(n); p.clock.pass(ms); }; g.leave = () => p.point(p.body); g.esc = (n, more = {}) => p.fire(n, 'keydown', { key: 'Escape', ...more });
  g.stays = (ms, what) => { let gone = false; p.clock.pass(ms, () => { gone ||= g.open().length !== 1; }); assert.equal(gone, false, what); };
  return g;
}
const it = (name, fn) => test(`BAB-T3 ${name}`, fn);

it('§1 299 ms: closed; 300 ms: one tooltip, last in the body', (t) => {
  const g = rig(t); const n = g.put(g.name(A)); g.point(n); g.clock.pass(299); g.none('299 ms'); g.clock.pass(1); const c = g.one();
  assert.deepEqual([c.getAttribute('role'), c.id, c.parentNode === g.body, c.tagName], ['tooltip', 'branch-about', true, 'DIV']); assert.deepEqual([g.say('.bacardn'), g.say('.bacarda'), g.say('.bacardm')], [A, TEXT, '']);
});
it('§1 a pointer that only passes opens nothing; the next name waits its own 300 ms', (t) => {
  const g = rig(t); const a = g.put(g.name(A)), b = g.put(g.name(B)); g.point(a); g.clock.pass(200); g.leave(); g.clock.pass(1000); g.none('it left at 200 ms');
  g.point(a); g.clock.pass(200); g.point(b); g.clock.pass(200); g.none('200 ms on the second name'); g.clock.pass(100); assert.equal(g.say('.bacardn'), B);
});
it('§1 a move between the parts of one name keeps the card, and does not start the wait again', (t) => {
  const g = rig(t); const x = g.el('i', {}, 'x'), y = g.el('i', {}, 'y'); const n = g.put(g.name(A)); n.append(x, y); g.point(x); g.clock.pass(200); g.point(y); g.clock.pass(100); g.one(); g.point(n); g.point(x); g.stays(900, 'inside the name');
});
it('§1 another waiting time is taken', (t) => { const g = rig(t, { own: { openMs: 50 } }); const n = g.put(g.name(A)); g.rest(n, 49); g.none('49 of 50'); g.clock.pass(1); g.one(); });
it('§1 one node for all openings, and close() of the mount closes it', (t) => {
  const g = rig(t); const a = g.put(g.name(A)), b = g.put(g.name(B)); g.rest(a); const c = g.one(); g.rest(b); assert.equal(g.one() === c, true); assert.equal(g.say('.bacarda'), 'Lamp posts count hours.'); g.card.close(); g.none('close()'); g.clock.pass(2000); g.none('and it stays closed');
});
it('§2 a focus opens at once; on a row it is about the first name inside', (t) => {
  const g = rig(t); const n = g.put(g.name(A, { tabindex: '0' })); g.focus(n); assert.equal(g.say('.bacardn'), A); g.focus(g.body); g.none('focus gone');
  const row = g.put(g.el('div', { 'data-branch-row': '', tabindex: '0' }, 'x ', g.name(B), ' ', g.name(A))); g.focus(row); assert.deepEqual([g.say('.bacardn'), row.getAttribute('aria-describedby')], [B, 'branch-about'], 'the row has the focus, so the row is described');
  const bare = g.put(g.el('div', { 'data-branch-row': '', tabindex: '0' }, 'no name')); g.focus(bare); g.none('a row with no name');
});
it('§3 text and sign, each alone and together', (t) => {
  const g = rig(t); const see = (b) => { g.rest(g.put(g.name(b))); return [g.say('.bacardn'), g.say('.bacarda'), g.say('.bacardm')]; }; g.board = [...BOARD(), ticket('T-0904', `feature/${'c'.repeat(50)}`)];
  assert.deepEqual([see(A), see(S), see(BARE), see(`feature/${'c'.repeat(50)}`)], [[A, TEXT, ''], [S, 'Short but told.', SIGN], [BARE, '', SIGN], [`feature/${'c'.repeat(50)}`, '', SIGN]]);
});
it('§3 facts: one line for each, with or without a text; the next card has none left over', (t) => {
  const g = rig(t); const f = 'Lamps (all)\nrunning for 3 min\nbranch dev\nsha 0123abcd'; g.rest(g.put(g.name(A, { 'data-branch-facts': f }))); assert.deepEqual([g.facts(), g.say('.bacarda')], [f.split('\n'), TEXT]);
  g.rest(g.put(g.name('dev', { 'data-branch-facts': f }))); assert.deepEqual([g.facts(), g.say('.bacardn'), g.say('.bacarda'), g.say('.bacardm')], [f.split('\n'), 'dev', '', ''], 'a base branch: its facts only'); g.rest(g.put(g.name(B))); assert.deepEqual(g.facts(), []);
});
it('§3 markup in a name, a text and a fact stays text', (t) => {
  const bad = '<img src=x onerror=1>', name = `work/${'<b>x</b>'.repeat(6)}yy`; const g = rig(t, { board: [{ key: 'T-0905', status: 'building', branch: '', fields: { branchDescriptions: { [name]: bad } } }] }); g.rest(g.put(g.name(name, { 'data-branch-facts': bad })));
  assert.deepEqual([g.say('.bacardn'), g.say('.bacarda'), g.facts()], [name, bad, [bad]]); assert.equal(g.one().querySelectorAll('img, b').length, 0);
});
it('§4 a pointer card closes on leave, on a scroll of what it stands in, and on any press', (t) => {
  const g = rig(t); const n = g.name(A), list = g.put(g.el('div', {}, n)); g.rest(n); g.point(null); g.none('the pointer left the window');
  g.leave(); g.rest(n); g.leave(); g.clock.pass(500); g.none('left'); g.rest(n); g.fire(list, 'scroll', { bubbles: false }); g.none('a list scrolled'); g.leave(); g.rest(n); g.fire(g.doc, 'scroll'); g.none('the page scrolled');
  g.leave(); g.rest(n); g.fire(list, 'pointerdown'); g.none('a press'); g.clock.pass(3000); g.none('and nothing opens it again under a still pointer');
});
it('§4 a press, a scroll or an Esc before the 300 ms: the card does not come', (t) => { for (const kind of ['pointerdown', 'scroll']) { const g = rig(t); const n = g.put(g.name(A)); g.point(n); g.clock.pass(100); g.fire(n, kind); g.clock.pass(1000); g.none(kind); } });
it('§4 a press on a name closes its card, and the focus of that press does not open it again', (t) => { const g = rig(t); const n = g.put(g.name(A, { tabindex: '0' })); g.rest(n); let clicks = 0; n.addEventListener('click', () => { clicks++; }); g.press(n); g.none('pressed'); g.clock.pass(2000); g.none('and later'); assert.equal(clicks, 1, 'the click is heard'); });
it('§4 a focus card closes on focus out, scroll and press', (t) => {
  const g = rig(t); const n = g.name(A, { tabindex: '0' }), list = g.put(g.el('div', {}, n)), other = g.put(g.el('button')); for (const end of [() => g.focus(other), () => g.fire(list, 'scroll', { bubbles: false }), () => g.fire(other, 'pointerdown')]) { g.focus(g.body); g.focus(n); g.one(); g.clock.pass(300); end(); g.none(String(end)); }
});
it('§4 a scroll elsewhere (a chat that follows its new rows, a log that runs) closes no card and stops no wait', (t) => {
  for (const how of ['pointer', 'focus']) { const g = rig(t); const n = g.put(g.name(A, { tabindex: '0' })), chat = g.put(g.el('div')); if (how === 'focus') g.focus(n); else { g.point(n); g.clock.pass(200); g.fire(chat, 'scroll', { bubbles: false }); g.clock.pass(100); } g.one(); g.clock.pass(300); g.fire(chat, 'scroll', { bubbles: false }); g.stays(900, how); g.leave(); }
});
it('§4 a list that is drawn again and moves its own scroll place in the same breath: the card stays with its name', (t) => {
  const g = rig(t); const n = g.name(A), list = g.put(g.el('div', {}, n)); g.rest(n); const next = swap(g, n, A); g.settleUnder(next); g.fire(list, 'scroll', { bubbles: false }); g.one(); g.fire(g.doc, 'scroll'); g.stays(900, 'the same name is there'); assert.equal(next.getAttribute('aria-describedby'), 'branch-about'); g.fire(list, 'scroll', { bubbles: false }); g.none('a scroll with the name in its place is one of the person');
});
it('§4 Tab brings a name into the window, and the page scrolls: for 300 ms such a scroll moves the card with its name and does not close it', (t) => {
  const g = rig(t); const list = g.put(g.el('div')); const n = g.name(A, { tabindex: '0', box: [100, 690, 80, 20] }), b = g.name(B, { box: [100, 300, 80, 20] }); list.append(n, b); const at = () => { const r = g.one().getBoundingClientRect(); return [r.left, r.top]; };
  g.point(b); g.clock.pass(100); g.focus(n); n.box = { left: 100, top: 400, width: 80, height: 20 }; g.fire(list, 'scroll', { bubbles: false }); assert.equal(g.say('.bacardn'), A); assert.deepEqual(at(), [100, 426], 'under the name in its new place');
  g.fire(b, 'pointerout', { relatedTarget: n }); g.fire(n, 'pointerover'); g.fire(n, 'pointerout', { relatedTarget: b }); g.fire(b, 'pointerover'); g.clock.pass(299); assert.equal(g.say('.bacardn'), A, 'the list went by under a still pointer: no move of the pointer');
  g.clock.pass(1); g.fire(list, 'scroll', { bubbles: false }); g.none('a scroll at 300 ms is one of the person'); assert.equal(g.clock.jobs.size, 0, 'no timer left');
  g.focus(g.body); g.focus(n); g.focus(g.body); assert.equal(g.clock.jobs.size, 0, 'none left by a short focus'); g.focus(n); g.fire(list, 'scroll', { bubbles: false }); g.point(g.body); g.point(b); g.clock.pass(300); assert.equal(g.say('.bacardn'), B, 'a pointer that moves is heard again');
});
const swap = (g, was, branch, more = {}) => { const next = g.name(branch, more); was.replaceWith(next); return next; };
it('§4 a redraw under a still pointer: the same card, never gone, for as long as the same name is there', (t) => {
  const g = rig(t); let n = g.put(g.name(A, { 'data-branch-facts': 'for 3 min', title: 'first' })); g.rest(n); const c = g.one();
  for (const min of [4, 5, 6]) { const was = n; n = swap(g, was, A, { 'data-branch-facts': `for ${min} min`, title: `title ${min}`, 'aria-describedby': 'mine' }); g.settleUnder(n); g.stays(500, `redraw ${min}`); assert.equal(g.one() === c, true, 'the same element'); assert.deepEqual(g.facts(), [`for ${min} min`]);
    assert.deepEqual([n.title, n.getAttribute('aria-describedby')], ['', 'branch-about'], 'the new node is the anchor'); assert.notEqual(was.title, `title ${min}`, 'an old node never gets the title of a new one'); }
  g.leave(); g.none('the new node is left'); assert.deepEqual([n.title, n.getAttribute('aria-describedby')], ['title 6', 'mine'], 'its own title and description are back');
});
it('§4 a redraw and then a pointerover on the new node before the tick: it is the anchor, no close, no new wait', (t) => {
  const g = rig(t); const n = g.put(g.name(A)); g.rest(n); const c = g.one(); const next = swap(g, n, A, { title: 'new' }); let shut = 0; const seen = () => { if (!g.open().length) shut++; };
  g.point(next); seen(); assert.equal(g.one() === c, true); g.clock.pass(700, seen); assert.equal(shut, 0, 'never closed'); assert.equal(next.title, ''); g.leave(); g.none('left'); assert.equal(next.title, 'new');
});
it('§4 a redraw that puts another name, or nothing, under the pointer closes the card', (t) => {
  for (const what of ['another', 'nothing']) { const g = rig(t); const n = g.put(g.name(A)); g.rest(n); if (what === 'another') g.settleUnder(swap(g, n, B)); else { n.remove(); g.settleUnder(g.body); } g.clock.pass(500); g.none(what); }
});
it('§4 a table that is drawn in two passes: the rows stand elsewhere for a frame, and the card is there all the time', (t) => { // tables.js gives a new header its sort buttons a frame later, so the rows move down again
  for (const first of ['another name', 'a bare cell', 'the name itself']) for (const how of ['the browser says so', 'the check finds it']) {
    const g = rig(t); const n = g.put(g.name(A, { 'data-branch-facts': 'one' })), other = g.put(first === 'another name' ? g.name(B) : g.el('td')); g.rest(n); const c = g.one(); let gone = 0; const look = () => { if (g.open().length !== 1 || g.say('.bacardn') !== A) gone++; }; if (how !== 'the browser says so') g.clock.pass(390, look);
    const next = swap(g, n, A, { 'data-branch-facts': 'two', box: [100, 88, 80, 20] }); const go = how === 'the browser says so' ? g.slide : g.settleUnder; if (first === 'the name itself') { go(next); look(); } go(other); look(); g.clock.pass(15, look); next.box = { left: 100, top: 100, width: 80, height: 20 }; go(next); look(); g.clock.pass(how === 'the browser says so' ? 1 : 11, look); assert.equal(g.one().getBoundingClientRect().top, 126, `${first}, ${how}: the card is under the name in the same frame`); g.clock.pass(900, look);
    assert.equal(gone, 0, `${first}, ${how}: looks without the card`); assert.equal(g.one() === c, true); assert.deepEqual(g.facts(), ['two']); g.leave(); g.none('a pointer that leaves still closes it at once'); g.clock.pass(50); assert.equal(g.clock.jobs.size, 0, 'no timer left');
  }
});
it('§4 a redraw under a still pointer, once more: the card moves with its row in the next frame; a card that closes meanwhile takes the check with it', (t) => {
  const g = rig(t); const n = g.put(g.name(A)), b = g.put(g.name(B, { tabindex: '0' })); g.rest(n); const next = swap(g, n, A, { box: [100, 88, 80, 20] }); g.slide(next); next.box = { left: 100, top: 100, width: 80, height: 20 }; g.clock.pass(16); assert.equal(g.one().getBoundingClientRect().top, 126);
  g.clock.pass(100); g.slide(b); g.point(g.body); g.none('a move of the pointer closes at once'); assert.equal(g.clock.jobs.size - 1, 0, 'only the frame that was asked for is left'); g.clock.pass(300); g.none('and the check is gone');
  g.focus(b); g.slide(next); g.none('a card of the keyboard goes for another name, as before');
});
it('§4 a browser gives a move in parts of a pixel and says "over" and "out" in whole ones: that is the same place', (t) => {
  const g = rig(t); const n = g.put(g.name(A)), other = g.put(g.el('td')); g.point(n, 120.75, 105.5); g.clock.pass(300); g.one(); const at = { clientX: 120, clientY: 105 };
  g.fire(n, 'pointerout', { ...at, relatedTarget: other }); g.fire(other, 'pointerover', { ...at, relatedTarget: n }); g.settleUnder(n); g.stays(900, 'the row was elsewhere for a moment'); g.fire(n, 'pointerout', { clientX: 122, clientY: 105, relatedTarget: other }); g.none('more than a pixel is a move');
});
it('§4 the name has the focus and the pointer, and the list is drawn again: the focus goes with the old node, the card stays', (t) => { // seen in a browser: focusout on the old name, 7 ms later pointerover on the new one
  for (const how of ['pointer', 'focus']) for (const when of ['before the node is out', 'after']) {
    const g = rig(t); const what = `${how} card, focusout ${when}`; const n = g.name(A, { tabindex: '0' }), list = g.put(g.el('div', {}, n)); if (how === 'focus') { g.focus(n); g.point(n, 120.46, 105.5); g.clock.pass(400); } else { g.doc.activeElement = n; g.point(n, 120.46, 105.5); g.clock.pass(300); } const c = g.one(); let gone = 0; const look = () => { if (g.open().length !== 1) gone++; };
    const next = g.name(A, { tabindex: '0' }), swapNow = () => { n.replaceWith(next); g.settleUnder(next); }; if (when === 'after') list.addEventListener('focusout', swapNow, { once: true }); g.fire(n, 'focusout', { relatedTarget: null }); if (when !== 'after') swapNow(); g.doc.activeElement = g.body; look();
    g.clock.pass(7, look); g.fire(next, 'pointerover', { clientX: 120, clientY: 105, relatedTarget: list }); look(); g.clock.pass(900, look); assert.equal(gone, 0, `${what}: looks without the card`); assert.equal(g.one() === c, true); assert.equal(next.getAttribute('aria-describedby'), 'branch-about', what); assert.equal(n.hasAttribute('aria-describedby'), false); g.leave(); g.none(`${what}: the pointer leaves`);
  }
});
it('§4 the same twice, the first time with no word of the browser; and right after a Tab that scrolled', (t) => {
  const g = rig(t); const n = g.put(g.name(A, { tabindex: '0' })); g.rest(n); const two = swap(g, n, A, { tabindex: '0' }); g.settleUnder(two); g.stays(600, 'the check found it'); g.fire(two, 'focusout', { relatedTarget: null }); g.one(); const three = swap(g, two, A); g.settleUnder(three); g.stays(900, 'the second time');
  const k = rig(t); const m = k.name(A, { tabindex: '0' }), list = k.put(k.el('div', {}, m)), b = k.put(k.name(B)); k.focus(m); k.point(m); k.fire(list, 'scroll', { bubbles: false }); k.fire(m, 'focusout', { relatedTarget: null }); const next = swap(k, m, A); k.settleUnder(next); k.clock.pass(100); k.one(); k.point(b); k.none('a card of the pointer goes with the pointer');
});
it('§4 a focus that is really lost closes the card: Tab to another name, or its node goes and no pointer is on the name', (t) => {
  for (const how of ['pointer', 'focus']) { const g = rig(t); const a = g.put(g.name(A, { tabindex: '0' })), b = g.put(g.name(B, { tabindex: '0' })); g.focus(a); g.point(a); g.clock.pass(300); if (how === 'pointer') { g.leave(); g.rest(a); } g.fire(a, 'focusout', { relatedTarget: b }); g.none(`${how}: at once`); }
  const g = rig(t); const n = g.put(g.name(A, { tabindex: '0' })); g.point(n); g.point(null) /* out of the window */; g.focus(n); g.one(); g.fire(n, 'focusout', { relatedTarget: null }); g.none('the pointer was there once, and left');
  const k = rig(t); const m = k.put(k.name(A, { tabindex: '0' })); k.focus(m); k.fire(m, 'focusout', { relatedTarget: null }); m.replaceWith(k.name(A)); k.none('no pointer at all');
});
it('§4 a pointerout of a node that is gone closes nothing by itself, and does not start the wait again', (t) => {
  for (const ms of [300, 200]) { const g = rig(t); const n = g.name(A), list = g.put(g.el('div', {}, n)); g.point(n); g.clock.pass(ms); const next = g.name(A); list.addEventListener('pointerout', () => { n.replaceWith(next); g.settleUnder(next); }, { capture: true, once: true }); g.fire(n, 'pointerout', { clientX: 400, clientY: 400, relatedTarget: null }); if (ms === 300) g.one(); g.fire(next, 'pointerover', { clientX: 11, clientY: 10, relatedTarget: list }); g.clock.pass(300 - ms); g.stays(900, `${ms} ms`); }
  const g = rig(t); const n = g.name(A), list = g.put(g.el('div', {}, n)); g.rest(n); list.addEventListener('pointerout', () => { n.remove(); g.settleUnder(list); }, { capture: true, once: true }); g.fire(n, 'pointerout', { relatedTarget: null }); g.clock.pass(100); g.none('no such name any more: 100 ms');
});
it('§4 a pointer that left with no word of the browser: the card closes within 500 ms, though its name is still in the page', (t) => {
  for (const to of ['the page', 'another name', 'nothing']) { const g = rig(t, to === 'nothing' ? { own: { pointAt: () => null } } : {}); const n = g.put(g.name(A)), b = g.put(g.name(B)); g.rest(n); if (to !== 'nothing') { g.stays(1300, 'at rest on the name'); g.settleUnder(to === 'the page' ? g.body : b); } g.clock.pass(500); assert.ok(!g.open().some((c) => c.querySelector('.bacardn').textContent === A), to); g.clock.pass(300); if (to === 'another name') assert.equal(g.say('.bacardn'), B, 'and that name has its own wait'); else g.none(to); }
  const k = rig(t); const m = k.put(k.name(A, { tabindex: '0' })); k.focus(m); k.stays(1300, 'a card of the keyboard does not ask the pointer');
});
it('§4 after a redraw the same name of another project stands under the pointer: its own text, or no card', (t) => {
  for (const word of ['over', 'none']) { const g = rig(t, { board: [ticket('T-0901', A, TEXT, { repo: 'alpha' }), ticket('T-0902', A, 'Of the second project.', { repo: 'beta' })] }); let n = g.put(g.name(A, { 'data-branch-repo': 'alpha' })); g.rest(n); assert.equal(g.say('.bacarda'), TEXT);
    const redraw = (more) => { n = swap(g, n, A, more); if (word === 'over') g.slide(n); else g.settleUnder(n); g.clock.pass(500); }; redraw({ 'data-branch-repo': 'beta' }); assert.equal(g.say('.bacarda'), 'Of the second project.', word); redraw({ 'data-branch-repo': 'gamma' }); assert.deepEqual([g.say('.bacarda'), g.say('.bacardm')], ['', SIGN], word); }
  const g = rig(t); let n = g.put(g.name(A)); M.markAbout(n, { text: 'From the row.', missing: null }); g.rest(n); g.board = []; n = swap(g, n, A); g.slide(n); g.none('the new node has nothing to say'); g.clock.pass(1000); g.none('and nothing comes later');
});
it('§4 rows that move for good under a still pointer: the card closes in 100 ms, and the name that came there has its own wait', (t) => {
  const g = rig(t); const a = g.put(g.name(A)), b = g.put(g.name(B)); g.rest(a); g.slide(b); g.clock.pass(99); assert.equal(g.say('.bacardn'), A); g.clock.pass(1); g.none('100 ms'); g.clock.pass(299); g.none('299 ms of its own'); g.clock.pass(1); assert.equal(g.say('.bacardn'), B); g.slide(g.body); g.clock.pass(100); g.none('nothing there'); g.clock.pass(1000); g.none('and nothing comes');
  g.point(b); g.clock.pass(300); g.one(); g.fire(b, 'pointerout', { clientX: 12, clientY: 10, relatedTarget: null }); g.none('the pointer left the window: at once, though the place is the last one');
});
it('§4 the point that is asked is the last place of the pointer', (t) => {
  const asked = []; const g = rig(t, { own: { pointAt: (x, y) => { asked.push([x, y]); return null; } } }); const n = g.put(g.name(A)); g.point(n, 120, 105); g.clock.pass(300); g.point(n, 133, 111); n.remove(); g.clock.pass(500); assert.deepEqual(asked.at(-1), [133, 111]); g.none('nothing there');
});
it('§4 with no pointAt the page itself is asked', (t) => { const g = rig(t, { own: { pointAt: undefined } }); const n = g.put(g.name(A)); g.rest(n); g.settleUnder(swap(g, n, A)); g.stays(1000, 'elementFromPoint of the document'); });
it('§4 a focus card over a redraw: it stays when the focus is on the same name, on a name or a row', (t) => {
  const g = rig(t); let n = g.put(g.name(A, { tabindex: '0' })); g.focus(n); const c = g.one(); n = swap(g, n, A, { tabindex: '0' }); g.doc.activeElement = n; g.stays(600, 'a name'); assert.equal(g.one() === c, true); assert.equal(n.getAttribute('aria-describedby'), 'branch-about');
  const row = () => g.el('div', { 'data-branch-row': '', tabindex: '0' }, g.name(B)); let r = g.put(row()); g.focus(r); const r2 = row(); r.replaceWith(r2); g.doc.activeElement = r2; g.stays(600, 'a row'); assert.equal(g.say('.bacardn'), B); assert.equal(r2.getAttribute('aria-describedby'), 'branch-about');
  r2.replaceWith(row()); g.doc.activeElement = g.body; g.clock.pass(500); g.none('the focus went with the row');
});
it('§4 nothing runs and no pointermove or key is listened to while no card is open or waiting', (t) => {
  const g = rig(t); const kinds = () => [...g.doc.heard, ...g.win.heard].map((l) => l.type).filter((x) => x === 'pointermove' || x === 'keydown').sort(); const n = g.put(g.name(A)); assert.deepEqual(kinds(), []); assert.equal(g.clock.jobs.size, 0);
  g.rest(n); assert.deepEqual(kinds(), ['keydown', 'pointermove']); g.leave(); g.clock.pass(1000); assert.deepEqual(kinds(), []); assert.equal(g.clock.jobs.size, 0, 'no timer left');
});
const listen = (g) => { const got = []; g.doc.addEventListener('keydown', (e) => got.push(`page ${e.key}`)); g.doc.addEventListener('keydown', (e) => got.push(`page first ${e.key}`), true); return got; };
it('§5 Esc closes the card and nothing hears it; the next Esc is for the page', (t) => {
  for (const how of ['pointer', 'focus']) { const g = rig(t); const got = listen(g); const n = g.put(g.name(A, { tabindex: '0' })); if (how === 'focus') g.focus(n); else g.rest(n);
    const a = g.fire(n, 'keydown', { key: 'a' }); g.one(); assert.deepEqual([a.defaultPrevented, got.splice(0).length], [false, 2], 'another key passes and closes nothing');
    const e = g.esc(how === 'focus' ? n : g.body); g.none(how); assert.deepEqual([e.defaultPrevented, got], [true, []], how); const e2 = g.esc(g.body); assert.deepEqual([e2.defaultPrevented, got.length], [false, 2], `${how}: the second one is heard`); g.clock.pass(1000); g.none('it stays closed under a still pointer'); }
});
it('§5 a pointer card over a page where the caret is in a field: the card closes and the field has its Esc', (t) => {
  for (const [tag, attrs] of [['input', {}], ['textarea', {}], ['select', {}], ['div', { contenteditable: 'true' }], ['div', { contenteditable: '' }]]) { const g = rig(t); const got = listen(g); const f = g.put(g.el(tag, attrs)); f.addEventListener('keydown', () => got.push('field')); g.doc.activeElement = f; g.rest(g.put(g.name(A)));
    const e = g.esc(f); g.none(tag); assert.deepEqual([e.defaultPrevented, got], [false, ['page first Escape', 'field', 'page Escape']], `${tag} ${JSON.stringify(attrs)}`); }
});
it('§5 a focus card takes the Esc from a field too; an Esc that ends a word being written is never taken', (t) => {
  const g = rig(t); const got = listen(g); const f = g.el('input', { tabindex: '0' }); g.put(g.el('div', { 'data-branch-row': '' }, g.name(A), f)); g.focus(f); g.one(); assert.equal(g.esc(f).defaultPrevented, true); assert.deepEqual(got, []);
  for (const how of ['pointer', 'focus']) { const k = rig(t); const heard = listen(k); const n = k.put(k.name(A, { tabindex: '0' })); if (how === 'focus') k.focus(n); else k.rest(n); const e = k.esc(n, { isComposing: true }); assert.deepEqual([e.defaultPrevented, heard.length], [false, 2], how); }
});
it('§6 the title and aria-describedby of the anchor: off and on, and back as they were', (t) => {
  const g = rig(t); const n = g.put(g.name(A, { title: 'Click to edit', 'aria-describedby': 'before' })), bare = g.put(g.name(B)); g.rest(n); assert.deepEqual([n.title, n.getAttribute('aria-describedby')], ['', 'branch-about']); g.rest(bare); assert.deepEqual([n.title, n.getAttribute('aria-describedby')], ['Click to edit', 'before']);
  g.leave(); assert.equal(bare.hasAttribute('aria-describedby'), false); assert.equal(bare.title, '');
});
it('§6 the title of the row goes too, the one of a neighbour stays', (t) => {
  const g = rig(t); const sha = g.el('code', { title: '0123abcd' }), n = g.name(A), row = g.put(g.el('div', { 'data-branch-row': '', title: 'Click to edit' }, n, sha)); g.put(g.el('div', { title: 'x' })); g.rest(n);
  assert.deepEqual([row.title, sha.title], ['', '0123abcd']); g.leave(); assert.deepEqual([row.title, sha.title], ['Click to edit', '0123abcd']); const out = g.put(g.el('section', { title: 'outside' }, g.name(B))); g.rest(out.children[0]); assert.equal(out.title, 'outside', 'a parent that is no row');
});
it('§6 the title of an SVG mark: silent while open, back after', (t) => {
  const g = rig(t); const words = 'Lamps (all)\nrunning'; const n = g.put(g.el('g', { svg: true, 'data-branch': A, 'data-branch-facts': words, box: [100, 100, 80, 20] }, g.el('title', { svg: true }, words))); g.rest(n); assert.equal(n.querySelector('title')?.textContent ?? '', ''); g.leave(); assert.equal(n.querySelector('title')?.textContent, words); assert.equal(n.querySelectorAll('title').length, 1);
});
it('§6 a title written again while the card is open goes at the next tick, and the last one comes back', (t) => {
  const g = rig(t); const n = g.put(g.name(A, { title: 'one' })); g.rest(n); n.title = 'two'; g.clock.pass(500); assert.equal(n.title, ''); g.clock.pass(500); assert.equal(n.title, ''); g.leave(); assert.equal(n.title, 'two'); g.rest(n); n.title = 'three'; g.leave(); assert.equal(n.title, 'three', 'written after the last tick');
});
const place = (g, n) => { g.rest(n); const r = g.one().getBoundingClientRect(), a = n.getBoundingClientRect(); g.leave(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, clear: r.top >= a.bottom || r.bottom <= a.top || r.left >= a.right || r.right <= a.left }; };
it('§7 6 px under the name, left edges equal; above it at the foot; 8 px inside the window; never over the name', (t) => {
  const g = rig(t); const at = (box) => place(g, g.put(g.name(A, { box }))); let p = at([100, 100, 80, 20]); assert.deepEqual([p.left, p.top], [100, 126]); p = at([100, 650, 80, 20]); assert.deepEqual([p.left, p.bottom], [100, 644]);
  for (const box of [[900, 100, 80, 20], [990, 660, 80, 30], [-40, 100, 60, 20], [0, 0, 30, 10], [100, 588, 80, 20], [400, 300, 600, 24]]) { p = at(box); assert.ok(p.clear, `over the name at ${box}`); assert.ok(p.left >= 8 && p.right <= 992 && p.top >= 8 && p.bottom <= 692, `outside at ${box}: ${JSON.stringify(p)}`); }
});
it('§8 no request, and the index is made once for a board', (t) => {
  let reads = 0; const board = () => BOARD().map((x) => { const { key, ...rest } = x; return Object.defineProperty(rest, 'key', { enumerable: true, get() { reads++; return key; } }); }); const g = rig(t, { board: board() }); assert.equal(reads, 0, 'nothing before the first card');
  const n = g.put(g.name(A)); g.rest(n); const first = reads; assert.ok(first > 0); for (let i = 0; i < 49; i++) { g.leave(); g.rest(n); g.one(); } const after = reads; assert.ok(after - first < first * 5, `read again for each card: ${first} then ${after}`); g.leave(); g.board = board(); g.rest(n); assert.ok(reads > after, 'a new board is read'); assert.deepEqual(g.calls, []);
});
it('§8 a new board is seen on the next card', (t) => { const g = rig(t); const n = g.put(g.name(A)); g.rest(n); g.leave(); g.board = [ticket('T-0901', A, 'A new text.')]; g.rest(n); assert.equal(g.say('.bacarda'), 'A new text.'); });
it('§9 markAbout of this node wins over the board; another node with the same name keeps the rule', (t) => {
  const g = rig(t); const n = g.put(g.name(A)), m = g.put(g.name(A)); M.markAbout(n, { text: 'From the row.', missing: 'name' }); g.rest(n); assert.deepEqual([g.say('.bacarda'), g.say('.bacardm')], ['From the row.', SIGN]); g.rest(m); assert.deepEqual([g.say('.bacarda'), g.say('.bacardm')], [TEXT, '']);
  g.leave(); g.board = []; g.rest(n); assert.equal(g.say('.bacarda'), 'From the row.', 'with an empty board');
});
it('§9 a name that knows its project takes no text of another one; a base name of the config has no card', (t) => {
  const g = rig(t, { board: [ticket('T-0901', A, TEXT, { repo: 'AC_ERP' })], own: { bases: () => ['integration'] } }); const see = (repo) => { g.leave(); g.rest(g.put(g.name(A, repo ? { 'data-branch-repo': repo } : {}))); return [g.say('.bacarda'), g.say('.bacardm')]; }; assert.deepEqual([see('AC ERP'), see(null), see('my_llm')], [[TEXT, ''], [TEXT, ''], ['', SIGN]]); g.leave(); g.rest(g.put(g.name('integration'))); g.none('a base');
});
it('§10 nothing to say: no card, no error, the title stays', (t) => {
  const g = rig(t, { board: [...BOARD(), ticket('T-0906', 'work/old', undefined, { status: 'done' })] }); for (const b of ['dev', 'main', 'HEAD', 'work/old', '-', '', 'two words']) { const n = g.put(g.name(b, { title: 'keep', tabindex: '0' })); g.rest(n); g.none(`"${b}"`); assert.equal(n.title, 'keep'); assert.equal(n.hasAttribute('aria-describedby'), false); g.leave(); g.focus(n); g.none(`focus on "${b}"`); g.focus(g.body); }
  for (const board of [[], null, undefined]) { g.board = board; g.leave(); g.rest(g.put(g.name(A))); g.none(`board ${JSON.stringify(board)}`); } g.rest(g.put(g.name(A, { 'data-branch-facts': 'running' }))); assert.deepEqual(g.facts(), ['running'], 'facts need no board');
});
it('§11 inside an open dialog the card stands in the dialog; after it, in the body again', (t) => {
  const g = rig(t); const inDialog = g.name(A), dialog = g.put(g.el('dialog', { open: '' }, g.el('div', {}, inDialog))), out = g.put(g.name(B)), shut = g.name(A); g.put(g.el('dialog', {}, shut)); g.rest(inDialog); const c = g.one(); assert.equal(c.parentNode === dialog, true); g.rest(out); assert.equal(g.one() === c && c.parentNode === g.body, true); g.rest(shut); assert.equal(g.one().parentNode === g.body, true, 'a dialog that is not open');
});
it('§11 a content redraw of the dialog that takes the card away with it: the card is there again at the next opening', (t) => {
  const g = rig(t); const n = g.name(A), dialog = g.put(g.el('dialog', { open: '' }, n)); g.rest(n); const next = g.name(A); dialog.replaceChildren(next); g.settleUnder(next); g.clock.pass(500); g.leave(); g.rest(next); assert.equal(g.one().parentNode === dialog, true);
});
it('§12 a focus card goes when the pointer reaches another name; then there is one card, of that name', (t) => {
  const g = rig(t); const a = g.put(g.name(A, { tabindex: '0' })), b = g.put(g.name(B)); g.focus(a); g.point(b); assert.ok(g.open().length <= 1); assert.notEqual(g.open()[0]?.querySelector('.bacardn').textContent, A, 'the card of the focus is closed'); g.clock.pass(300); assert.equal(g.say('.bacardn'), B); assert.equal(a.hasAttribute('aria-describedby'), false);
});
it('§12 a hover card of the Flow or the Branches page closes a card, of the focus and of the pointer; a hidden one does not', (t) => {
  for (const cls of ['fhover', 'brcard']) { const g = rig(t); const a = g.put(g.name(A)), other = g.put(g.el('div', { class: cls })); g.rest(a); g.stays(900, `${cls} was open before: the pointer chose the name`); other.hidden = true; g.stays(500, 'it closes'); other.hidden = false; g.clock.pass(400); g.none(`${cls} opens over a pointer card`); g.clock.pass(2000); g.none('and it does not come back'); }
  for (const cls of ['fhover', 'brcard']) { const g = rig(t); const a = g.put(g.name(A, { tabindex: '0' })), other = g.put(g.el('div', { class: cls })), spot = g.put(g.el('div')); other.hidden = true; g.focus(a); g.point(spot); g.stays(1000, `${cls} hidden`); other.hidden = false; g.clock.pass(500); g.none(`${cls} open, and the pointer does not move`); g.focus(g.body); g.focus(a); g.none(`a focus while ${cls} is open`); }
});
it('§13 a name and a fact are not taken for a folder; a text is', (t) => {
  const name = 'feature/home/page-of-the-harbour-with-a-very-long-name-here'; const text = `See /home/someone/x, mail person@example.com, gh${'p'}_abcdefghij.`; const board = [{ key: 'T-0907', status: 'building', branch: name, fields: { branchDescription: text } }]; const see = (guest) => { const g = rig(t, { board, guest }); g.rest(g.put(g.name(name, { 'data-branch-facts': `branch ${name}` }))); return [g.say('.bacardn'), g.facts(), g.say('.bacarda')]; };
  assert.deepEqual(see(false), [name, [`branch ${name}`], M.maskAbout(text, false)]); assert.deepEqual(see(true), [name, [`branch ${name}`], M.maskAbout(text, true)]); assert.ok(!see(false)[2].includes('someone') && see(false)[2].includes('person@') && !see(true)[2].includes('person@'));
});
