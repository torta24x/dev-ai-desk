// DSK-T08 DSK-T09 DSK-T10 [sev:med] Dev Desk T-0120: the shell (theme sun/moon pair, roving tabs, "/" shortcut, counts in labels, filter sheet, data-open).
// Seams: public/shell.js exports readTheme, writeTheme, nextTab, isTyping, mountShell, run on test/fake-dom.mjs.
// data-open: asserted through getAttribute('data-open') OR dataset.open, either one counts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { readTheme, writeTheme, nextTab, isTyping, mountShell } from '../public/shell.js';

const mapStorage = (init = {}) => { const m = new Map(Object.entries(init)); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); } }; };
const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
const openAttr = (el) => el.getAttribute('data-open') ?? el.dataset.open ?? null;

function setup({ storage = mapStorage(), tickets = 5, busy = false, activityFocused = false } = {}) {
  const doc = makeDocument();
  const el = (tag, id, parent, cls) => { const e = doc.createElement(tag); if (id) e.setAttribute('id', id); if (cls) e.className = cls; (parent ?? doc.body).append(e); return e; };
  const header = el('header');
  const nav1 = el('nav', null, header, 'tabs');
  const deskTab = el('button', 'deskTab', nav1); deskTab.textContent = 'Desk'; deskTab.setAttribute('aria-selected', 'true');
  const actBtn = el('button', 'actBtn', nav1); actBtn.textContent = 'Threads';
  const nav2 = el('nav', null, header, 'tabs');
  const usageTab = el('button', 'usageTab', nav2); usageTab.textContent = 'Usage';
  const filtBtn = el('button', 'filtBtn', header); filtBtn.textContent = 'Filters';
  const hright = el('span', null, header, 'hright'); // Δ 2027-01-02 (T-0449, C1): Accounts, New ticket and Sign out stand in .hright, in no .tabs nav
  const accBtn = el('button', 'accBtn', hright); accBtn.textContent = 'Accounts';
  const newBtn = el('button', 'newBtn', hright); newBtn.textContent = 'New ticket';
  const outBtn = el('button', 'outBtn', hright); outBtn.textContent = 'Out';
  const filters = el('div', 'filters'); filters.hidden = true;
  const chips = ['a', 'b', 'c', 'd'].map((t, i) => { const c = el('button', null, filters, 'fchip'); c.textContent = t; c.setAttribute('aria-pressed', i < 2 ? 'false' : 'true'); return c; });
  const cards = el('div', 'cards');
  const boardCard = el('section', null, cards, 'dcard'); boardCard.dataset.card = 'board';
  const actCard = el('section', null, cards, 'dcard'); actCard.dataset.card = 'activity';
  (activityFocused ? boardCard : actCard).classList.add('narrow');
  const search = el('input', null, actCard, 'fsearch');
  const dlg = el('div', 'dlg');
  el('div', 'board');
  // index.html's own toggle, added before mountShell
  filtBtn.addEventListener('click', () => { filters.hidden = !filters.hidden; filtBtn.setAttribute('aria-expanded', String(!filters.hidden)); });
  const ctl = { tickets: new Array(tickets).fill({}), busy };
  const boardStub = { tickets: () => ctl.tickets, busy: () => ctl.busy };
  const filterStub = { threads: () => ({ open: [{}, {}], done: [] }) };
  const calls = { open: [], forget: [] };
  const overlay = { open: (e, o) => { calls.open.push([e, o]); }, forget: (e) => { calls.forget.push(e); } };
  const root = { dataset: {} };
  const mount = () => mountShell({ document: doc, storage, root, board: boardStub, filters: filterStub, overlay, panes: null, tables: null });
  return { doc, storage, root, ctl, calls, mount, cards, boardStub, filterStub, overlay, deskTab, actBtn, accBtn, usageTab, filtBtn, outBtn, newBtn, hright, filters, chips, boardCard, actCard, search, dlg, header };
}

test('GRID-T04 readTheme keeps warm; writeTheme stores it', () => {
  assert.equal(readTheme(mapStorage({ 'desk-theme': 'warm' })), 'warm');
  const s = mapStorage(); writeTheme(s, 'warm'); assert.equal(s.m.get('desk-theme'), 'warm');
});

// Δ 2027-01-02 (T-0449, C4): "`readTheme`, `#themeBoot`, theme.css, grid.css do not change: a kept `warm` opens Warm with no flash until the first press." Warm has no button any more ("warm to light" on the press).
test('GRID-T05 a stored warm opens warm and is not written over; there is no Warm button; the first press gives light and stores it', async () => {
  const b = setup({ storage: mapStorage({ 'desk-theme': 'warm' }) }); b.mount();
  assert.equal(b.root.dataset.theme, 'warm'); assert.equal(b.storage.m.get('desk-theme'), 'warm');
  assert.equal(b.doc.getElementById('themeWarm'), null);
  await b.doc.fire(pair(b).flip, 'click');
  assert.equal(b.root.dataset.theme, 'light'); assert.equal(b.storage.m.get('desk-theme'), 'light');
});

test('DSK-T08 readTheme is dark for empty, throwing and junk storage, light only for "light"', () => {
  assert.equal(readTheme(mapStorage()), 'dark');
  assert.equal(readTheme(throwing), 'dark');
  assert.equal(readTheme(mapStorage({ 'desk-theme': 'purple' })), 'dark');
  assert.equal(readTheme(mapStorage({ 'desk-theme': 'dark' })), 'dark');
  assert.equal(readTheme(mapStorage({ 'desk-theme': 'light' })), 'light');
  assert.equal(readTheme(null), 'dark');
});

test('DSK-T08 writeTheme stores the value and never throws on throwing storage', () => {
  const s = mapStorage(); writeTheme(s, 'light');
  assert.equal(s.m.get('desk-theme'), 'light');
  assert.doesNotThrow(() => writeTheme(throwing, 'light'));
  assert.doesNotThrow(() => writeTheme(null, 'light'));
});

test('DSK-T08 mount sets root.dataset.theme from storage', () => {
  const a = setup(); a.mount(); assert.equal(a.root.dataset.theme, 'dark');
  const b = setup({ storage: mapStorage({ 'desk-theme': 'light' }) }); b.mount(); assert.equal(b.root.dataset.theme, 'light');
  const c = setup({ storage: throwing }); c.mount(); assert.equal(c.root.dataset.theme, 'dark');
});

test('DSK-T09 nextTab wraps on ArrowRight / ArrowLeft, Home and End, null for other keys', () => {
  const ids = ['a', 'b', 'c', 'd'];
  assert.equal(nextTab(ids, 'a', 'ArrowRight'), 'b');
  assert.equal(nextTab(ids, 'd', 'ArrowRight'), 'a');
  assert.equal(nextTab(ids, 'b', 'ArrowLeft'), 'a');
  assert.equal(nextTab(ids, 'a', 'ArrowLeft'), 'd');
  assert.equal(nextTab(ids, 'c', 'Home'), 'a');
  assert.equal(nextTab(ids, 'b', 'End'), 'd');
  assert.equal(nextTab(ids, 'b', 'x'), null);
  assert.equal(nextTab(ids, 'b', 'Enter'), null);
});

test('DSK-T09 isTyping is true for INPUT, TEXTAREA, SELECT (any case) and contentEditable', () => {
  for (const t of ['INPUT', 'TEXTAREA', 'SELECT', 'input', 'select']) assert.equal(isTyping({ tagName: t }), true, t);
  assert.equal(isTyping({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isTyping({ tagName: 'BUTTON' }), false);
  assert.equal(isTyping({ tagName: 'DIV' }), false);
});

test('DSK-T09 roving tabindex: one "0" on the selected tab, "-1" on the rest', () => {
  const s = setup(); s.mount();
  const tabs = [s.deskTab, s.actBtn, s.usageTab]; // T-0449 C1: Accounts left the ring
  assert.deepEqual(tabs.map((t) => t.getAttribute('tabindex')), ['0', '-1', '-1']);
});

test('DSK-T09 keydown ArrowRight on deskTab focuses actBtn and moves the tabindex 0 with it', async () => {
  const s = setup(); s.mount();
  const ev = await s.doc.fire(s.deskTab, 'keydown', { key: 'ArrowRight' });
  assert.equal(s.doc.activeElement, s.actBtn);
  assert.equal(ev.defaultPrevented, true);
  const tabs = [s.deskTab, s.actBtn, s.usageTab];
  assert.deepEqual(tabs.map((t) => t.getAttribute('tabindex')), ['-1', '0', '-1']);
  assert.equal(tabs.filter((t) => t.getAttribute('tabindex') === '0').length, 1);
});

test('DSK-T09 ArrowRight from actBtn crosses navs to usageTab; Home and End and wrap work', async () => {
  const s = setup(); s.mount();
  await s.doc.fire(s.actBtn, 'keydown', { key: 'ArrowRight' }); // T-0449: was from accBtn, now outside the ring
  assert.equal(s.doc.activeElement, s.usageTab);
  await s.doc.fire(s.usageTab, 'keydown', { key: 'ArrowRight' });
  assert.equal(s.doc.activeElement, s.deskTab);
  await s.doc.fire(s.deskTab, 'keydown', { key: 'End' });
  assert.equal(s.doc.activeElement, s.usageTab);
  await s.doc.fire(s.usageTab, 'keydown', { key: 'Home' });
  assert.equal(s.doc.activeElement, s.deskTab);
});

test('DSK-T09 a keydown that is not a tab key, or not on a tab, changes nothing', async () => {
  const s = setup(); s.mount();
  const ev = await s.doc.fire(s.deskTab, 'keydown', { key: 'a' });
  assert.equal(ev.defaultPrevented, false);
  assert.notEqual(s.doc.activeElement, s.actBtn);
  s.doc.activeElement = null;
  await s.doc.fire(s.filtBtn, 'keydown', { key: 'ArrowRight' });
  assert.equal(s.doc.activeElement, null);
});

test('DSK-T09 "/" is ignored when typing, with ctrl / meta / alt, and when board.busy() is true', async () => {
  const s = setup({ activityFocused: true }); s.mount();
  const el = s.doc.createElement('textarea'); s.doc.body.append(el);
  const sel = s.doc.createElement('select'); s.doc.body.append(sel);
  const cases = [[s.search, {}], [el, {}], [sel, {}], [s.deskTab, { ctrlKey: true }], [s.deskTab, { metaKey: true }], [s.deskTab, { altKey: true }]];
  for (const [t, mods] of cases) {
    s.doc.activeElement = null;
    const ev = await s.doc.fire(t, 'keydown', { key: '/', ...mods });
    assert.equal(ev.defaultPrevented, false);
    assert.equal(s.doc.activeElement, null);
    assert.equal(s.filters.hidden, true);
  }
  s.ctl.busy = true;
  const ev = await s.doc.fire(s.deskTab, 'keydown', { key: '/' });
  assert.equal(ev.defaultPrevented, false);
  assert.equal(s.doc.activeElement, null);
  assert.equal(s.calls.open.length, 0);
});

test('DSK-T09 "/" with the activity card focused (not narrow) focuses .fsearch', async () => {
  const s = setup({ activityFocused: true }); s.mount();
  const ev = await s.doc.fire(s.deskTab, 'keydown', { key: '/' });
  assert.equal(s.doc.activeElement, s.search);
  assert.equal(ev.defaultPrevented, true);
  assert.equal(s.calls.open.length, 0);
});

test('DSK-T09 "/" with the board card focused opens the filter sheet and focuses the first chip', async () => {
  const s = setup(); s.mount();
  const ev = await s.doc.fire(s.deskTab, 'keydown', { key: '/' });
  assert.equal(ev.defaultPrevented, true);
  assert.equal(s.filters.hidden, false);
  assert.equal(s.filtBtn.getAttribute('aria-expanded'), 'true');
  assert.equal(s.calls.open.length, 1);
  assert.equal(s.calls.open[0][0], s.filters);
  assert.equal(s.calls.open[0][1].anchor, s.filtBtn);
  assert.equal(typeof s.calls.open[0][1].close, 'function');
  assert.equal(s.doc.activeElement, s.chips[0]);
});

test('DSK-T09 the recorded close hides the sheet, sets aria-expanded false and calls forget', async () => {
  const s = setup(); s.mount();
  await s.doc.fire(s.deskTab, 'keydown', { key: '/' });
  s.calls.open[0][1].close();
  assert.equal(s.filters.hidden, true);
  assert.equal(s.filtBtn.getAttribute('aria-expanded'), 'false');
  assert.deepEqual(s.calls.forget, [s.filters]);
});

test('DSK-T09 a click on #filtBtn that opens the sheet calls overlay.open exactly once, a second click forgets', async () => {
  const s = setup(); s.mount();
  await s.doc.fire(s.filtBtn, 'click');
  assert.equal(s.filters.hidden, false);
  assert.equal(s.calls.open.length, 1);
  assert.equal(s.calls.open[0][0], s.filters);
  assert.equal(s.calls.open[0][1].anchor, s.filtBtn);
  await s.doc.fire(s.filtBtn, 'click');
  assert.equal(s.filters.hidden, true);
  assert.equal(s.calls.open.length, 1);
  assert.deepEqual(s.calls.forget, [s.filters]);
});

test('DSK-T10 refresh puts the counts inside .tabn in the Desk and Threads labels', () => {
  const s = setup(); const h = s.mount(); h.refresh();
  assert.equal(s.deskTab.textContent, 'Desk 5');
  assert.equal(s.actBtn.textContent, 'Threads 2');
  assert.equal(s.deskTab.querySelectorAll('span').filter((x) => x.classList.contains('tabn')).length, 1);
  assert.equal(s.deskTab.querySelectorAll('.tabn')[0].textContent, '5');
  assert.equal(s.actBtn.querySelectorAll('.tabn')[0].textContent, '2');
});

test('DSK-T10 refresh follows the board: 3 tickets gives "Desk 3", and no label grows on repeat', () => {
  const s = setup(); const h = s.mount(); h.refresh();
  s.ctl.tickets = new Array(3).fill({}); h.refresh(); h.refresh();
  assert.equal(s.deskTab.textContent, 'Desk 3');
  assert.equal(s.actBtn.textContent, 'Threads 2');
});

test('DSK-T10 #filtBtn reads "Filters 2" with 2 chips off and plain "Filters" with none', () => {
  const s = setup(); const h = s.mount(); h.refresh();
  assert.equal(s.filtBtn.textContent, 'Filters 2');
  for (const c of s.chips) c.setAttribute('aria-pressed', 'true');
  h.refresh();
  assert.equal(s.filtBtn.textContent, 'Filters');
});

test('DSK-T10b #filtBtn count works when querySelectorAll returns a NodeList (no filter/map)', () => {
  const s = setup();
  const real = s.filters.querySelectorAll.bind(s.filters);
  s.filters.querySelectorAll = (sel) => {
    const arr = [...real(sel)];
    const nl = { length: arr.length, item: (i) => arr[i], forEach: (f) => arr.forEach(f), [Symbol.iterator]: () => arr[Symbol.iterator]() };
    arr.forEach((x, i) => { nl[i] = x; });
    return nl;
  };
  const h = s.mount(); h.refresh();
  assert.equal(s.filtBtn.textContent, 'Filters 2');
});

test('DSK-T10 clicking #accBtn marks it data-open, clicking #actBtn moves the mark', async () => {
  const s = setup(); s.mount();
  await s.doc.fire(s.accBtn, 'click');
  assert.equal(openAttr(s.accBtn), 'true'); assert.notEqual(openAttr(s.actBtn), 'true');
  await s.doc.fire(s.actBtn, 'click');
  assert.equal(openAttr(s.actBtn), 'true'); assert.notEqual(openAttr(s.accBtn), 'true');
});

test('DSK-T10 the close event on #dlg clears data-open from both', async () => {
  const s = setup(); s.mount();
  await s.doc.fire(s.accBtn, 'click');
  await s.doc.fire(s.dlg, 'close');
  assert.notEqual(openAttr(s.accBtn), 'true'); assert.notEqual(openAttr(s.actBtn), 'true');
  await s.doc.fire(s.actBtn, 'click');
  await s.doc.fire(s.dlg, 'close');
  assert.notEqual(openAttr(s.actBtn), 'true');
});

test('DSK-T10 destroy removes #themeSw and the listeners', async () => {
  const s = setup(); const h = s.mount();
  assert.ok(s.doc.getElementById('themeSw'));
  h.destroy();
  assert.equal(s.doc.getElementById('themeSw'), null);
  s.doc.activeElement = null;
  await s.doc.fire(s.deskTab, 'keydown', { key: 'ArrowRight' });
  assert.equal(s.doc.activeElement, null);
});

test('DSK-T10 mountShell with the default panes and tables does not throw, and destroy does not throw', () => {
  const s = setup();
  let h;
  assert.doesNotThrow(() => { h = mountShell({ document: s.doc, storage: s.storage, root: s.root, board: s.boardStub, filters: s.filterStub, overlay: s.overlay }); });
  assert.doesNotThrow(() => h.destroy());
});

// DSK-T17 theme pair (plan r2 3.1)
// Δ 2027-01-02 (T-0449, C4): "`#themeSw` stays (role group, label "Theme") with one `button#themeFlip[data-testid="top-theme"][type="button"]`, inserted before `#newBtn`. No `aria-pressed`."
//   light: moon, "Night"; dark: sun, "Day". One press flips. Each assert below keeps its question; the pair became one button, so "pressed swap" is the label, and "a second press on the same look writes nothing" cannot exist (a press is always a flip).
const kids = (el) => [...el.children].filter((c) => c.tagName !== '#TEXT');
const pair = (s) => ({ sw: s.doc.getElementById('themeSw'), flip: s.doc.getElementById('themeFlip') });

test('DSK-T17 #themeSw (role group, aria-label Theme) holds #themeFlip only, right before #newBtn, once after a 2nd mount', () => {
  const s = setup(); s.mount(); s.mount();
  const { sw, flip } = pair(s);
  assert.ok(sw && flip);
  assert.equal(s.doc.querySelectorAll('[id="themeSw"]').length, 1);
  assert.equal(sw.getAttribute('role'), 'group');
  assert.equal(sw.getAttribute('aria-label'), 'Theme');
  assert.deepEqual(kids(sw), [flip]);
  const hk = kids(s.hright);
  assert.equal(hk.indexOf(sw) + 1, hk.indexOf(s.newBtn));
  for (const id of ['themeBtn', 'themeDay', 'themeNight', 'themeWarm']) assert.equal(s.doc.getElementById(id), null, id);
});

test('DSK-T17 the theme button holds an svg child, no text, aria-label Day (dark) or Night (light), no aria-pressed', () => {
  for (const [stored, label] of [[undefined, 'Day'], ['light', 'Night']]) {
    const s = setup(stored ? { storage: mapStorage({ 'desk-theme': stored }) } : {}); s.mount();
    const { flip } = pair(s);
    assert.equal(flip.getAttribute('aria-label'), label);
    assert.equal(flip.textContent, '');
    assert.equal(kids(flip).filter((c) => c.tagName.toLowerCase() === 'svg').length, 1);
    assert.equal(flip.hasAttribute('aria-pressed'), false);
  }
});

test('DSK-T17 default storage: the button offers Day, theme dark', () => {
  const s = setup(); s.mount();
  assert.equal(pair(s).flip.getAttribute('aria-label'), 'Day');
  assert.equal(s.root.dataset.theme, 'dark');
});

test('DSK-T17 press from dark -> light, label swap, stored light; each press writes once', async () => {
  const s = setup(); s.mount();
  const { flip } = pair(s);
  await s.doc.fire(flip, 'click');
  assert.equal(s.root.dataset.theme, 'light');
  assert.equal(flip.getAttribute('aria-label'), 'Night');
  assert.equal(s.storage.m.get('desk-theme'), 'light');
  let writes = 0; const orig = s.storage.setItem; s.storage.setItem = (k, v) => { writes++; return orig(k, v); };
  await s.doc.fire(flip, 'click');
  assert.equal(writes, 1);
  assert.equal(s.root.dataset.theme, 'dark');
});

test('DSK-T17 press from light -> dark, label swap, stored dark', async () => {
  const s = setup({ storage: mapStorage({ 'desk-theme': 'light' }) }); s.mount();
  const { flip } = pair(s);
  await s.doc.fire(flip, 'click');
  assert.equal(s.root.dataset.theme, 'dark');
  assert.equal(flip.getAttribute('aria-label'), 'Day');
  assert.equal(s.storage.m.get('desk-theme'), 'dark');
});

test('DSK-T17 throwing storage still switches the theme', async () => {
  const s = setup({ storage: throwing }); s.mount();
  const { flip } = pair(s);
  await s.doc.fire(flip, 'click');
  assert.equal(s.root.dataset.theme, 'light');
  assert.equal(flip.getAttribute('aria-label'), 'Night');
});

test('DSK-T17 stored light at mount -> the button offers Night', () => {
  const s = setup({ storage: mapStorage({ 'desk-theme': 'light' }) }); s.mount();
  assert.equal(pair(s).flip.getAttribute('aria-label'), 'Night');
});

test('DSK-T17 C4: with a .pane-handle between the cards and Activity focused, "/" still focuses .fsearch', async () => {
  const s = setup({ activityFocused: true });
  const handle = s.doc.createElement('div'); handle.className = 'pane-handle';
  s.cards.insertBefore(handle, s.actCard);
  const order = kids(s.cards);
  assert.deepEqual(order, [s.boardCard, handle, s.actCard]);
  assert.ok(s.boardCard.classList.contains('narrow'));
  s.mount();
  const ev = await s.doc.fire(s.deskTab, 'keydown', { key: '/' });
  assert.equal(s.doc.activeElement, s.search);
  assert.equal(ev.defaultPrevented, true);
  assert.equal(s.calls.open.length, 0);
});

test('DSK-T10 F7 destroy does not throw when filtBtn, #dlg, actBtn and accBtn are missing', () => {
  const s = setup();
  const miss = new Set(['filtBtn', 'dlg', 'actBtn', 'accBtn']);
  const doc = Object.create(s.doc);
  doc.getElementById = (id) => (miss.has(id) ? null : s.doc.getElementById(id));
  let h;
  assert.doesNotThrow(() => { h = mountShell({ document: doc, storage: s.storage, root: s.root, board: s.boardStub, filters: s.filterStub, overlay: s.overlay, panes: null, tables: null }); });
  assert.doesNotThrow(() => h.destroy());
});
