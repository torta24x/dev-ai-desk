// WIN-T11 [sev:high] Dev Desk T-0218: every window of the desk is in the list, one check for each: it has its edges, a drag sizes it, its limits hold, reset gives the first look back.
// Owner words (2026-12-22, verbatim): "in the entirety of DevDesk ... each section window which is popping up or being placed on left, right, top, bottom should be adjustable."
// §1 .. one test for each size of the table (plan section 6, with the maxima of the check) · then: the page CSS reads each size and keeps today's value when none is set
// then: a side window leaves the page 40% of the width · a window in a page that scrolls keeps its size wherever the page stands · tooltips, menus and the legend have no edge
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { openDesk, rest } from './fixtures/desk-windows.mjs';

const T = 60; const DOWN = 1080 - T - 8; // the window stands 60 px under the top, so 1012 px are left at 1080
const FULL = 1000; // a window that stands over the whole height: this is its first size and its most, and then nothing is saved
const dlg = (inside) => (p) => [p.el('dialog#dlg', { mid: true, w: 760, h: 500, W: 'dlg-w', H: 'dlg-h' }, p.el('div.dlg#dlgBody', null, ...inside(p)))];
const cards = (p, ...more) => p.el('div.dual#cards', { l: 16, t: T, w: 1888, h: 900, H: 'dual-h' }, ...more);
// axis, how it is drawn, [size at first, least, most (null = back to its full height)], px of size for one px of the mouse
const TABLE = [
  ['dual-h', (p) => [cards(p, p.el('section.dcard[data-card=board]', { t: T, w: 1500, h: 900 }), p.el('section.dcard.narrow[data-card=activity]', { l: 1520, t: T, w: 380, h: 900 }))], [900, 320, DOWN]],
  ['drawer-h', (p) => [p.el('aside.panel[data-role=panel]', { t: T, w: 560, h: FULL, W: 'drawer', H: 'drawer-h' }, p.el('div.pbody'))], [FULL, 240, null], 1, 'the ticket drawer'],
  ['drawer-h', (p) => [p.el('aside.panel.apanel', { t: T, w: 560, h: FULL, W: 'drawer', H: 'drawer-h' }, p.el('div.pbody'))], [FULL, 240, null], 1, 'the agent drawer'],
  ['filters-w', (p) => [p.el('section.filters#filters', { l: 8, t: T, w: 1200, h: 400, W: 'filters-w', H: 'filters' })], [1200, 480, 1804.8]],
  ['stage-w', (p) => [p.el('div.act', { l: 20, t: T, w: 1700, h: 900 }, p.el('div.fstage', { l: 20, t: T, w: 1500, h: 600, W: 'stage-w', H: 'stage' }))], [1500, 480, 1700]],
  ['agents-h', (p) => [p.el('div.act', { t: T, w: 1700, h: 900 }, p.el('div.fgrid2', { t: T, w: 1700, h: 400, H: 'agents-h' }, p.el('section.fagents', { t: T, w: 840, h: 400 }), p.el('section.ftasks', { t: T, w: 840, h: 400 })))], [400, 160, 864]],
  ['dlg-threads-h', (p) => { const d = dlg(() => [p.el('div.threadsholder', { w: 1000, h: 300 })])(p); d[0].box = { mid: true, w: 1100, h: 700, W: 'dlg-threads', H: 'dlg-threads-h' }; return d; }, [700, 320, 972], 2],
  ['dlg-accounts-h', (p) => { const d = dlg(() => [p.el('div#accLive', { w: 700, h: 300 })])(p); d[0].box = { mid: true, t: 8, w: 760, h: 600, W: 'dlg-accounts', H: 'dlg-accounts-h' }; return d; }, [600, 320, 972], 1, 'it hangs from the top, so it grows down only'],
  ['dlg-w', dlg((p) => [p.el('form.new')]), [760, 480, 1804.8], 2], ['dlg-h', dlg((p) => [p.el('form.new')]), [500, 240, 972], 2],
  ['quick-w', (p) => [p.el('div.quickpop', { l: 400, t: T, w: 330, h: 300, W: 'quick-w', H: 'quick-h' })], [330, 240, 720]], ['quick-h', (p) => [p.el('div.quickpop', { l: 400, t: T, w: 330, h: 300, W: 'quick-w', H: 'quick-h' })], [300, 160, 864]],
  ['dpanel-w', (p) => [p.el('main#deployMain', null, p.el('aside.dpanel', { r: 24, t: T, w: 400, h: 900, W: 'dpanel-w', H: 'dpanel-h' }))], [400, 280, 1152], -1], ['dpanel-h', (p) => [p.el('main#deployMain', null, p.el('aside.dpanel', { r: 24, t: T, w: 400, h: FULL, W: 'dpanel-w', H: 'dpanel-h' }))], [FULL, 240, null]],
  ['cicols-w', (p) => [p.el('div.cicols', { l: 16, t: T, w: 1888, h: 600 }, p.el('div.cijobs', { l: 16, t: T, w: 280, h: 300, W: 'cicols-w' }), p.el('div.cijob', { l: 310, t: T, w: 1580, h: 600 }))], [280, 160, 1152]],
  ['cilog-h', (p) => [p.el('div.cijob', null, p.el('div.cilogwin[data-win=cilog]', { l: 310, t: T, w: 1500, h: 500, H: 'cilog-h' }, p.el('div.cilogbox', { l: 310, t: T, w: 1500, h: 500, H: 'cilog-h' })))], [500, 120, 864]],
  ['prmside-w', (p) => [p.el('main#promptMain.prmmain', null, p.el('aside.prmside', { l: 16, t: T, w: 320, h: 800, W: 'prmside-w' }))], [320, 200, 1152]],
  ['prmthread-h', (p) => [p.el('main#promptMain.prmmain', null, p.el('section.prmbody', null, p.el('div.prmthread', { l: 350, t: T, w: 1500, h: 500, H: 'prmthread-h' })))], [500, 160, DOWN]],
  ['ucard-h', (p) => [p.el('main#usageMain', null, p.el('div.ugrid', null, p.el('section.ucard', { l: 16, t: T, w: 900, h: 400, W: 'ucard', H: 'ucard-h' }), p.el('section.ucard', { l: 940, t: T, w: 900, h: 400, W: 'ucard', H: 'ucard-h' })))], [400, 160, 972]],
];
const near = (a, b, why) => assert.ok(a !== null && Math.abs(a - b) <= 1, `${why}: ${a} px, want ${b}`);

for (const [id, draw, [first, min, max], step = 1, what = ''] of TABLE) test(`WIN-T11 ${id} ${what}`, async (t) => {
  const p = await openDesk(t, {}, draw); const wide = id.endsWith('-w'); assert.equal(p.cssVar(id), '', 'nothing saved = no size set'); assert.ok(p.edge(id), 'it has no edge to take');
  const by = async (px) => p.drag(p.edge(id), wide ? px : 0, wide ? 0 : px); const d = max === null ? -30 : 30; await by(d / step); near(p.size(id), first + d, 'a drag of 30 px'); await rest(450); assert.deepEqual(Object.keys(p.stored()), [id], 'one size is saved'); near(p.stored()[id], first + d, 'the size on the desk');
  await by(6000 / step); if (max === null) assert.equal(p.cssVar(id), '', 'at full height it follows the screen again'); else near(p.size(id), max, 'the most'); await by(-9000 / step); near(p.size(id), min, 'the least'); p.resize(1920); p.redraw(); near(p.size(id), min, 'after a redraw');
  await p.doc.fire(p.edge(id), 'dblclick'); assert.equal(p.cssVar(id), '', 'a double click gives the first look back'); await rest(450); assert.deepEqual(p.stored(), {});
});

const DIR = new URL('../public/', import.meta.url); const css = readdirSync(DIR).filter((f) => f.endsWith('.css')).map((f) => readFileSync(new URL(f, DIR), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')).join('\n');
const BRANCHES = ['bdwin-w', 'bdwin-h', 'chat-w', 'chat-h', 'bdframe-h'];
test('WIN-T11 the page CSS reads every size, and always with today\'s value beside it', () => {
  const ids = [...new Set(TABLE.map(([id]) => id)), ...BRANCHES]; const reads = (id) => css.match(new RegExp(`var\\(\\s*--pane-${id}\\s*[,)]`, 'g')) ?? [];
  assert.deepEqual(ids.filter((id) => !reads(id).length), [], 'read by no CSS'); // a page's own variable may take it bare: it is empty then, and has its own value beside it where it is used
  const plain = css.replace(/([{;])\s*--(?!pane-)([\w-]+):[^;}]*/g, (all, a, own) => (css.includes(`var(--${own},`) ? a : all)); assert.deepEqual(ids.filter((id) => new RegExp(`var\\(\\s*--pane-${id}\\s*\\)`).test(plain)), [], 'read with no value beside it');
});
test('WIN-T11 a window at the side leaves the page 40% of the width, on a small screen too', async (t) => {
  for (const id of ['dpanel-w', 'cicols-w', 'prmside-w']) for (const W of [1920, 1366, 1024]) { const p = await openDesk(t, { W }, TABLE.find((r) => r[0] === id)[1]); await p.key(p.edge(id), 'End'); assert.ok(p.size(id) > 300 && p.size(id) <= 0.6 * W + 0.5, `${id} at ${W}: ${p.size(id)} px`); }
});
test('WIN-T11 a window in a page that scrolls keeps its size wherever the page stands', async (t) => {
  for (const [id, sel] of [['cilog-h', '.cilogwin, .cilogbox'], ['agents-h', '.fgrid2'], ['ucard-h', '.ucard']]) { const p = await openDesk(t, {}, TABLE.find((r) => r[0] === id)[1]); const at = p.edge(id); assert.ok(at, id); await p.drag(at, 0, 100); const was = p.size(id); assert.ok(was > 200, id);
    for (const top of [900, -300, 1400]) { for (const n of p.doc.querySelectorAll(sel)) n.box = { ...n.box, t: top }; p.redraw(); p.resize(1920); assert.equal(p.size(id), was, `${id} with its top at ${top}`); } }
});
test('WIN-T11 under 1500 px the agents and the tasks stand one over the other, so 320 px is their least', async (t) => {
  const p = await openDesk(t, { W: 1366 }, TABLE.find((r) => r[0] === 'agents-h')[1]); await p.key(p.edge('agents-h'), 'Home'); assert.equal(p.size('agents-h'), 320); p.resize(1920); await p.key(p.edge('agents-h'), 'Home'); assert.equal(p.size('agents-h'), 160);
});
test('WIN-T11 tooltips, menus, the toast, the legend and the large picture have no edge', async (t) => {
  const p = await openDesk(t, {}, (q) => ['div.brcard', 'div.bgcard', 'div.fhover', 'div.toast', 'div.menu.floating', 'div.chtmenu', 'aside.brlegend', 'div.bdlarge', 'table.citable'].map((s) => q.el(s, { l: 10, t: 10, w: 300, h: 200 }))); assert.equal(p.doc.querySelectorAll('.pane-handle').length, 0);
});
