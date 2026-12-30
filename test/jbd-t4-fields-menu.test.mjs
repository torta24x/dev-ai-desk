// JBD-T4 [sev:high] Dev Desk T-0396: the Card fields menu and the density buttons: a tick list that works by keyboard and keeps its focus.
// Owner words (2026-12-30, verbatim): "For the board, let's take more inspiration from Jira. Right now it is compact, but it is too compact to understand what is happening. So let's take inspiration from design perspective, feature perspective from Jira board and implement it here. When moving a board or task, author should have the animation, should have the details in the card, the way Jira shows it, or have the configuration for it. Don't make it too complicated. Make it slightly more spacious, isolated, so that things are readable. They are not crammed into each other."
// JBD-T4 s1 the menu opens under the button on the body: 8 rows with their ticks, 6 for a guest, no row for title, key or status. s2 Down on the button opens it.
// JBD-T4 s3 a tick (Enter or Space) saves once, draws once, the menu stays, the focus stays on the same row. s4 Up, Down, Home, End.
// JBD-T4 s5 a beat (sync) with the menu open leaves it open. s6 Esc, Tab and a press outside close it; the focus goes back to the button when it was in the menu.
// JBD-T4 s7 density: aria-pressed follows, Compact disables Card fields with the title "Comfortable only". s8 no data-change on any of them.
// Planted fault: Space closes the menu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserPage } from './helpers/bab-dom.mjs';
import { loadDesk, plainOf } from './helpers/jbd-kit.mjs';

const DEFAULT = ['type', 'repo', 'priority', 'agent', 'age'];
function rig({ guest = false, fields = DEFAULT, density = 'comfortable' } = {}) {
  const b = browserPage({ width: 1920, height: 1080 }); const { doc } = b; const mk = (tag, attrs = {}, text = '') => { const n = doc.createElement(tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (text) n.textContent = text; return n; };
  const bar = mk('div'); bar.className = 'bbar'; const btn = mk('button', { id: 'fieldsBtn', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, 'Card fields');
  const comfy = mk('button', { 'data-density': 'comfortable' }, 'Comfortable'), compact = mk('button', { 'data-density': 'compact' }, 'Compact'); const seg = mk('span', { id: 'densSeg', role: 'group', 'aria-label': 'Density' }); seg.append(comfy, compact);
  const other = mk('input'); bar.append(btn, seg); doc.body.append(bar, other);
  const { D } = loadDesk({ document: doc, win: b.win, scripts: ['overlay.js', 'panel.js', 'board-card.js'] }); assert.equal(typeof D?.mountBar, 'function', 'no function: DeskCard.mountBar');
  const h = { state: { density, fields: [...fields] }, sets: [], draws: 0 };
  h.bar = D.mountBar(doc, bar, { get: () => h.state, set: (s) => { h.state = plainOf(s); h.sets.push(h.state); }, guest, redraw: () => { h.draws++; } });
  Object.assign(h, { b, doc, btn, comfy, compact, seg, other });
  h.menu = () => doc.querySelector('[role="menu"]'); h.rows = () => h.menu()?.querySelectorAll('[role="menuitemcheckbox"]') ?? [];
  h.key = (key, target = doc.activeElement) => doc.fire(target, 'keydown', { key, code: key === ' ' ? 'Space' : key });
  h.open = async () => { await doc.fire(btn, 'click'); assert.ok(h.menu(), 'the menu is open'); return h; };
  h.at = () => h.rows().indexOf(doc.activeElement);
  return h;
}
const label = (r) => r.textContent.trim();

test('JBD-T4 s1 the menu is a tick list on the body: 8 rows with their ticks, 6 for a guest, no row for title, key or status', async () => {
  const h = rig(); assert.equal(h.menu(), null, 'closed at first'); await h.open(); const m = h.menu(); assert.equal(m.parentNode, h.doc.body, 'floating on the body'); assert.equal(h.btn.getAttribute('aria-expanded'), 'true');
  const rows = h.rows(); assert.equal(rows.length, 8); assert.equal(new Set(rows.map(label)).size, 8, 'eight different names'); assert.ok(rows.every((r) => label(r)), 'each row has its name');
  assert.ok(!rows.some((r) => /title|\bkey\b|status/i.test(label(r))), 'title, key and status cannot be turned off'); assert.ok(rows.every((r) => r.getAttribute('tabindex') === '-1'), 'rows are moved to by keys');
  const want = ['type', 'repo', 'priority', 'branch', 'agent', 'age', 'test', 'shots']; assert.deepEqual(rows.map((r) => r.getAttribute('aria-checked')), want.map((f) => String(DEFAULT.includes(f))), 'the ticks are the stored fields'); assert.ok(m.contains(h.doc.activeElement), 'the focus is in the menu');
  const g = rig({ guest: true }); await g.open(); assert.equal(g.rows().length, 6); assert.ok(!g.rows().some((r) => /test|shot|picture/i.test(label(r))), 'no test result and no pictures for a guest');
});
test('JBD-T4 s2 Down on the button opens the menu; a second click shuts it', async () => {
  const h = rig(); h.btn.focus?.(); await h.key('ArrowDown', h.btn); assert.ok(h.menu(), 'opened by Down'); await h.doc.fire(h.btn, 'click'); assert.equal(h.menu(), null, 'a click on the button shuts it'); assert.equal(h.btn.getAttribute('aria-expanded'), 'false');
});
test('JBD-T4 s3 a tick by Enter or Space: saved once, drawn once, the menu stays, the focus stays on the same row', async () => {
  const h = rig(); await h.open(); await h.key('ArrowDown'); await h.key('ArrowDown'); await h.key('ArrowDown'); const row = h.doc.activeElement; const name = label(row); assert.equal(h.at(), 3, 'on the fourth row'); const want = !(row.getAttribute('aria-checked') === 'true');
  for (const [i, key] of ['Enter', ' ', 'Enter'].entries()) { const sets = h.sets.length, draws = h.draws; await h.key(key); assert.equal(h.sets.length, sets + 1, `${JSON.stringify(key)}: one save`); assert.equal(h.draws, draws + 1, `${JSON.stringify(key)}: one draw`); assert.ok(h.menu() && h.doc.body.contains(h.menu()), 'the menu stays open');
    assert.equal(label(h.doc.activeElement), name, 'the focus is on the same row'); assert.equal(h.at(), 3); assert.equal(h.doc.activeElement.getAttribute('aria-checked'), String(i % 2 === 0 ? want : !want), 'the tick flips'); assert.equal(h.btn.getAttribute('aria-expanded'), 'true'); }
  assert.ok(h.state.fields.includes('branch') === want, 'the stored list follows the tick'); assert.equal(h.state.density, 'comfortable', 'the density is not lost'); assert.deepEqual([...new Set(h.state.fields)].length, h.state.fields.length, 'no name twice');
});
test('JBD-T4 s4 Up, Down, Home and End move the focus from row to row', async () => {
  const h = rig(); await h.open(); await h.key('Home'); assert.equal(h.at(), 0); await h.key('ArrowDown'); assert.equal(h.at(), 1); await h.key('ArrowDown'); assert.equal(h.at(), 2); await h.key('ArrowUp'); assert.equal(h.at(), 1); await h.key('End'); assert.equal(h.at(), 7); await h.key('Home'); assert.equal(h.at(), 0);
  assert.equal(h.sets.length, 0, 'moving ticks nothing'); assert.equal(h.draws, 0);
});
test('JBD-T4 s5 a beat (sync) with the menu open leaves it open, on the same row', async () => {
  const h = rig(); await h.open(); await h.key('ArrowDown'); await h.key('ArrowDown'); const row = h.doc.activeElement; const menu = h.menu(); h.bar.sync(); h.bar.sync(); assert.equal(h.menu(), menu, 'the same menu'); assert.equal(h.doc.activeElement, row, 'the same focus'); assert.equal(h.btn.getAttribute('aria-expanded'), 'true');
});
test('JBD-T4 s6 Esc, Tab and a press outside close it; the focus returns to the button only when it was in the menu', async () => {
  const h = rig(); await h.open(); await h.key('Escape'); assert.equal(h.menu(), null, 'Esc closes'); assert.equal(h.btn.getAttribute('aria-expanded'), 'false'); assert.equal(h.doc.activeElement, h.btn, 'the focus is back on the button');
  await h.open(); await h.key('ArrowDown'); await h.key('Tab'); assert.equal(h.menu(), null, 'Tab closes'); assert.equal(h.btn.getAttribute('aria-expanded'), 'false');
  await h.open(); await h.doc.fire(h.other, 'mousedown'); assert.equal(h.menu(), null, 'a press outside closes'); assert.equal(h.btn.getAttribute('aria-expanded'), 'false');
  await h.open(); h.other.focus(); await h.key('Escape', h.other); assert.equal(h.menu(), null); assert.equal(h.doc.activeElement, h.other, 'the focus was outside: it stays there');
  await h.open(); await h.doc.fire(h.menu(), 'mousedown'); assert.ok(h.menu(), 'a press inside does not close it');
});
test('JBD-T4 s7 density: the pressed button follows; Compact disables Card fields with its reason', async () => {
  const h = rig(); const pressed = () => [h.comfy, h.compact].map((b) => b.getAttribute('aria-pressed')); assert.deepEqual(pressed(), ['true', 'false']); const off = () => h.btn.hasAttribute('disabled') || h.btn.disabled === true; assert.equal(off(), false);
  await h.doc.fire(h.compact, 'click'); assert.equal(h.sets.length, 1); assert.equal(h.state.density, 'compact'); assert.deepEqual(h.state.fields, DEFAULT, 'the fields stay'); assert.equal(h.draws, 1, 'one draw'); h.bar.sync(); assert.deepEqual(pressed(), ['false', 'true']); assert.equal(off(), true); assert.equal(h.btn.getAttribute('title'), 'Comfortable only');
  await h.doc.fire(h.comfy, 'click'); assert.equal(h.state.density, 'comfortable'); h.bar.sync(); assert.deepEqual(pressed(), ['true', 'false']); assert.equal(off(), false); assert.notEqual(h.btn.getAttribute('title'), 'Comfortable only');
  const c = rig({ density: 'compact' }); c.bar.sync(); assert.equal(c.btn.hasAttribute('disabled') || c.btn.disabled === true, true, 'compact from the start'); assert.deepEqual([c.comfy, c.compact].map((b) => b.getAttribute('aria-pressed')), ['false', 'true']);
});
test('JBD-T4 s8 no data-change on the button, the density buttons, the menu or a row (a view user must keep them)', async () => {
  const h = rig(); await h.open(); for (const n of [h.btn, h.seg, h.comfy, h.compact, h.menu(), ...h.rows()]) { assert.equal(n.hasAttribute('data-change'), false, `${n.tagName} ${n.getAttribute('id') ?? ''}`); assert.equal(n.dataset.change, undefined); }
  assert.equal(h.seg.getAttribute('role'), 'group'); assert.equal(h.menu().getAttribute('role'), 'menu'); assert.ok(h.rows().every((r) => r.getAttribute('role') === 'menuitemcheckbox'));
});
