// REP-T7 [sev:high] Dev Desk T-0332: the Reports tab opens as cards, a switch gives the list and back (public/reports.js, reports.css, the call in index.html).
// Owner words (2026-12-29, verbatim): "Reports need to be there. Let's have reports at card view rather than list view, because the list is going to be smaller for now. Give an option to convert it into card view to list view."
// Owner words (2026-12-22, verbatim, T-0205, still held by both views): "add thsi URL to dev desk , with other report based cron jobn URL in repot section on dev desk"
// REP-T7 s1 nothing kept: cards, one for each report in file order, no table; the switch says Cards; nothing in the page before the first show.
// REP-T7 s2 the lines of a card in order; a missing field leaves its line out. s3 one checked link per card; markup stays text; the browser opens it, not a script.
// REP-T7 s4 List is the table of T-0205; a press asks for nothing and keeps the switch. s5 the choice is kept for each person, read at every draw.
// REP-T7 s6 blocked storage, no storage, an unknown value: cards. s7 the two messages stand alone; the next good load gives the kept view.
// REP-T7 s8 another person: their view, no request; nothing over a message, nothing while shut. s9 the wiring in index.html. s10 reports.css.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import { mountReports } from '../public/reports.js';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public'); const text = (f) => readFileSync(join(PUBLIC, f), 'utf8');
const row = (id, more = {}) => ({ id, name: `Report ${id}`, what: `What ${id} shows`, url: `https://example.test/${id}`, schedule: 'every day 07:00', lastPublished: '2026-12-22', share: 'owner', ...more });
const NONE = { what: null, schedule: null, lastPublished: null, share: null };
const LIST = () => [row('b'), row('a', { share: 'public', url: null }), row('c', NONE)]; // not in ABC order: the file gives the order
const settle = () => new Promise((r) => setTimeout(r, 5));
const box = (start = {}) => { const kept = new Map(Object.entries(start)); return { kept, getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) }; };
const KEY = (who) => `desk-reports-view:${who}`;

// `extra` holds what the call of index.html adds: storage and who. An empty one is the call of before.
function mount(reports = LIST(), extra = {}) {
  const document = makeDocument(); const root = document.createElement('main'); const count = document.createElement('span'); document.body.append(root, count);
  const calls = [], state = { reports }; const api = async (...a) => { calls.push(a.slice(0, 2)); if (state.reports instanceof Error) throw state.reports; return { reports: state.reports }; };
  const page = mountReports({ document, root, count, api, ...extra }); const all = (sel, from = root) => [...from.querySelectorAll(sel)];
  const cards = () => all('.repcard'), tables = () => all('table'), buttons = () => all('[data-view]'), ids = () => all('[data-report]').map((n) => n.dataset.report);
  const view = () => { const c = all('[data-testid="reports-cards"]').length, t = all('[data-testid="reports-table"]').length; return c && t ? 'both' : c ? 'cards' : t ? 'list' : 'none'; };
  const pressed = () => buttons().map((b) => [b.textContent, b.getAttribute('aria-pressed')]);
  const hit = async (b) => { await document.fire(b, 'click'); if (typeof b.onclick === 'function') await b.onclick({ target: b, currentTarget: b, preventDefault() {}, stopPropagation() {} }); await settle(); };
  const press = async (v) => { const b = buttons().find((x) => x.dataset.view === v); assert.ok(b, `the switch has a button for ${v}`); await hit(b); return b; };
  const open = async () => { await page.show(); await settle(); };
  return { document, root, count, calls, state, page, all, cards, tables, buttons, ids, view, pressed, press, hit, open };
}
const CARDS_ON = [['Cards', 'true'], ['List', 'false']], LIST_ON = [['Cards', 'false'], ['List', 'true']];
// The lines of a card that hold a text, as [class, text]; the foot gives its parts.
const lines = (card) => [...card.children].flatMap((n) => (n.classList.contains('repfoot') ? [...n.children] : [n])).map((n) => [n.className, n.textContent]);

test('REP-T7 s1 nothing kept: one card for each report in file order, no table, and the switch says Cards', async () => {
  const w = mount(); assert.equal(w.root.children.length, 0, 'nothing at mount'); await w.page.prime(); await settle(); assert.equal(w.root.children.length, 0, 'nothing after prime()');
  await w.open(); assert.equal(w.view(), 'cards'); assert.deepEqual(w.cards().map((c) => [c.tagName, c.dataset.report]), [['ARTICLE', 'b'], ['ARTICLE', 'a'], ['ARTICLE', 'c']]);
  assert.equal(w.tables().length, 0); assert.equal(w.count.textContent, '3');
  const seg = w.all('[role="group"]'); assert.equal(seg.length, 1); assert.equal(seg[0].getAttribute('aria-label'), 'View');
  assert.deepEqual(w.buttons().map((b) => [b.tagName, b.dataset.view]), [['BUTTON', 'cards'], ['BUTTON', 'list']]); assert.deepEqual(w.pressed(), CARDS_ON);
  await w.open(); assert.equal(w.all('[data-testid="reports-cards"]').length, 1, 'drawn once after a second show'); assert.equal(w.buttons().length, 2); assert.equal(w.cards().length, 3);
});

test('REP-T7 s2 a card: name, published, what, then schedule and share; a missing field leaves its line out', async () => {
  const w = mount([row('b'), row('p', { share: 'public', schedule: null }), row('c', NONE), row('s', { ...NONE, schedule: 'Monday 06:30' }), row('x', { ...NONE, share: 'other' })]); await w.open(); assert.equal(w.view(), 'cards');
  const [b, p, c, s, x] = w.cards();
  assert.deepEqual(lines(b), [['repname', 'Report b'], ['reppub', 'Published 2026-12-22'], ['repwhat', 'What b shows'], ['repsch', 'every day 07:00'], ['repshare', 'Owner']]);
  assert.deepEqual(lines(p).slice(3), [['repshare', 'Public']]); assert.deepEqual(lines(c), [['repname', 'Report c']], 'only the name'); assert.equal(w.all('.repfoot', c).length, 0, 'no empty foot');
  assert.deepEqual(lines(s), [['repname', 'Report s'], ['repsch', 'Monday 06:30']]); assert.deepEqual(lines(x), [['repname', 'Report x']], 'an unknown share is not shown');
  for (const n of w.cards()) assert.ok(!/null|undefined/.test(n.textContent), n.textContent); assert.ok(!lines(c).concat(lines(p), lines(s), lines(x)).some(([, t]) => t.trim() === '-' || t.trim() === ''), 'no dash and no empty line on a card');
  const title = (n) => n.title || n.getAttribute('title') || ''; assert.equal(title(b), 'What b shows', 'the full text on hover, on the whole card'); assert.equal(title(c), '');
});

test('REP-T7 s3 one checked link for each card, opened by the browser itself; markup stays text', async () => {
  const w = mount([row('a', { url: 'HTTPS://EXAMPLE.TEST/a' }), row('b', { url: null }), row('c', { url: 'javascript:alert(1)' }), row('d', { url: 'https://u@example.com/' })]); await w.open(); assert.equal(w.view(), 'cards');
  const links = w.all('a'); assert.equal(links.length, 1); const [a] = links; assert.equal(a.textContent, 'Report a'); assert.ok(a.closest('.repname'), 'the link is the name'); assert.ok(a.closest('h3'), 'the name is a heading');
  assert.equal(a.getAttribute('href'), 'https://example.test/a', 'the checked address, not the raw one'); assert.equal(a.getAttribute('target'), '_blank'); assert.equal(a.getAttribute('rel'), 'noopener noreferrer');
  for (const c of w.cards().slice(1)) { const [name] = c.querySelectorAll('.repname'); assert.deepEqual([...name.children].map((n) => [n.tagName, n.textContent]), [['SPAN', `Report ${c.dataset.report}`]]); }
  for (const c of w.cards()) { assert.equal(c.hasAttribute('tabindex'), false); assert.equal(c.tabIndex, undefined); assert.equal(c.onclick, undefined); assert.equal(c.listeners.length, 0, 'the card itself listens to nothing'); }
  const evil = '<b>x</b><img src=x onerror=alert(1)>'; const e = mount([row('a', { name: evil, what: evil, schedule: evil, lastPublished: evil })]); await e.open(); assert.equal(e.cards().length, 1);
  assert.deepEqual(lines(e.cards()[0]).map(([, t]) => t), [evil, `Published ${evil}`, evil, evil, 'Owner']); assert.equal(e.all('b').length + e.all('img').length, 0);
  const js = text('reports.js'); assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(js), 'text goes in as text');
  assert.ok(!/window\.open|\bopen\(|location\s*(?:=|\.(?:href|assign|replace))|auxclick|mousedown|mouseup|pointerdown/.test(js), 'no script opens an address');
});

test('REP-T7 s4 List is the table of before, Cards comes back; a press asks for nothing and keeps the switch', async () => {
  const w = mount(LIST(), { storage: box(), who: () => 'ann' }); await w.open(); const order = w.ids(), calls = w.calls.length, [bar] = w.all('.repsbar'); assert.ok(bar, 'the bar is there'); assert.equal(w.root.children[0], bar, 'the switch stands above the reports');
  const first = w.buttons()[1]; w.count.textContent = '3 kept'; const on = await w.press('list'); assert.equal(on, first);
  assert.equal(w.view(), 'list'); assert.equal(w.cards().length, 0); assert.deepEqual(w.pressed(), LIST_ON); assert.ok(w.tables()[0].classList.contains('reps'));
  assert.deepEqual(w.all('th').map((h) => h.textContent), ['Name', 'What', 'Schedule', 'Last published', 'Shared']);
  assert.deepEqual(w.all('[data-report]').map((r) => [r.tagName, ...w.all('td', r).map((c) => c.textContent)]), [['TR', 'Report b', 'What b shows', 'every day 07:00', '2026-12-22', 'Owner'], ['TR', 'Report a', 'What a shows', 'every day 07:00', '2026-12-22', 'Public'], ['TR', 'Report c', '-', '-', '-', '-']]);
  assert.deepEqual(w.ids(), order); assert.equal(w.all('.repsbar')[0], bar, 'the same bar node, so the focus stays'); assert.equal(w.buttons()[1], first, 'the same button node');
  const [table] = w.tables(); await w.press('list'); assert.equal(w.tables()[0], table, 'the view that is on is not drawn again');
  await w.press('cards'); assert.equal(w.view(), 'cards'); assert.deepEqual(w.pressed(), CARDS_ON); assert.deepEqual(w.ids(), order); assert.equal(w.all('.repsbar')[0], bar); assert.equal(w.root.children.length, 2, 'the bar and one view');
  assert.equal(w.calls.length, calls, 'no request for a press'); assert.equal(w.count.textContent, '3 kept', 'the count is not written by a press');
});

test('REP-T7 s5 the choice is kept for each person, and read at every draw, not at mount', async () => {
  const storage = box(); const at = (who) => mount(LIST(), { storage, ...(who === undefined ? {} : { who: () => who }) });
  const ann = at('ann'); await ann.open(); assert.equal(ann.view(), 'cards'); await ann.press('list'); assert.deepEqual([...storage.kept], [[KEY('ann'), 'list']]);
  const again = at('ann'); await again.open(); assert.equal(again.view(), 'list', 'kept over a reload'); assert.deepEqual(again.pressed(), LIST_ON);
  const bob = at('bob'); await bob.open(); assert.equal(bob.view(), 'cards', 'the choice of ann is not the choice of bob');
  const none = at(undefined); await none.open(); assert.equal(none.view(), 'cards'); await none.press('list'); assert.equal(storage.kept.get(KEY('anyone')), 'list');
  await again.press('cards'); assert.equal(storage.kept.get(KEY('ann')), 'cards'); assert.equal(storage.kept.get(KEY('anyone')), 'list');
  // the board names the person after the page is mounted, with no change event
  let who = ''; const late = box({ [KEY('ann')]: 'list' }); const w = mount(LIST(), { storage: late, who: () => who }); await w.page.prime(); who = 'ann'; await w.open(); assert.equal(w.view(), 'list', 'the person of now, not of the mount'); assert.deepEqual(w.pressed(), LIST_ON);
  await w.press('cards'); assert.deepEqual([...late.kept], [[KEY('ann'), 'cards']], 'written for the person of now');
});

test('REP-T7 s6 blocked storage, no storage or an unknown kept value: cards, no error, and the switch still works', async () => {
  const shut = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  for (const [name, extra] of [['blocked', { storage: shut, who: () => 'ann' }], ['null', { storage: null, who: () => 'ann' }], ['not given', {}], ['grid', { storage: box({ [KEY('ann')]: 'grid' }), who: () => 'ann' }], ['empty', { storage: box({ [KEY('ann')]: '' }), who: () => 'ann' }]]) {
    const w = mount(LIST(), extra); await w.open(); assert.equal(w.view(), 'cards', name); assert.deepEqual(w.pressed(), CARDS_ON, name);
    await w.press('list'); assert.equal(w.view(), 'list', name); assert.deepEqual(w.pressed(), LIST_ON, name);
    await w.open(); assert.equal(w.view(), 'list', `${name}: the choice holds until a reload`); await w.press('cards'); assert.equal(w.view(), 'cards', name);
  }
});

test('REP-T7 s7 no reports and a failed call: only the message, no switch; the next good load gives the kept view', async () => {
  for (const kept of ['cards', 'list']) {
    const w = mount([], { storage: box({ [KEY('ann')]: kept }), who: () => 'ann' }); const only = (t) => { assert.equal(w.root.textContent, t, kept); assert.equal(w.root.children.length, 1, kept); assert.ok(w.root.children[0].classList.contains('reps-empty')); assert.equal(w.buttons().length, 0, `${kept}: no switch`); };
    await w.open(); only('No reports yet'); assert.equal(w.count.textContent, '0');
    w.state.reports = LIST(); await w.open(); assert.equal(w.view(), kept); assert.equal(w.buttons().length, 2);
    w.state.reports = new Error('down'); await w.open(); only('Could not load reports'); assert.equal(w.count.textContent, '');
    w.state.reports = LIST(); await w.open(); assert.equal(w.view(), kept, 'the kept view after a failed load'); assert.deepEqual(w.pressed(), kept === 'list' ? LIST_ON : CARDS_ON); assert.ok(!w.root.textContent.includes('Could not'));
  }
});

test('REP-T7 s8 person(): their own view with no request; nothing over a message, nothing while the page is shut', async () => {
  const world = async () => { const s = { who: 'ann' }; const w = mount(LIST(), { storage: box({ [KEY('ann')]: 'list' }), who: () => s.who }); assert.equal(typeof w.page.person, 'function', 'the page has person()'); await w.open(); assert.equal(w.view(), 'list'); return { ...w, s }; };
  const person = async (w) => { await w.page.person(); await settle(); };
  const w = await world(); const n = w.calls.length; w.s.who = 'bob'; await person(w); assert.equal(w.view(), 'cards'); assert.deepEqual(w.pressed(), CARDS_ON); w.s.who = 'ann'; await person(w); assert.equal(w.view(), 'list'); assert.deepEqual(w.pressed(), LIST_ON); assert.equal(w.calls.length, n, 'no request');
  w.page.hide(); w.s.who = 'bob'; const [table] = w.tables(); await person(w); assert.equal(w.tables()[0], table, 'a shut page is not drawn'); await w.open(); assert.equal(w.view(), 'cards', 'the next open gives the view of bob');
  const fresh = mount(LIST(), { storage: box(), who: () => 'ann' }); await fresh.page.prime(); await person(fresh); assert.equal(fresh.root.children.length, 0, 'never opened: nothing is drawn');
  // no old rows over a message
  for (const [next, message] of [[new Error('down'), 'Could not load reports'], [[], 'No reports yet']]) {
    const f = await world(); const old = f.buttons()[0]; f.state.reports = next; await f.open(); assert.equal(f.root.textContent, message);
    f.s.who = 'bob'; await person(f); assert.equal(f.root.textContent, message); assert.equal(f.cards().length + f.tables().length + f.buttons().length, 0, 'no card, no table, no switch');
    await f.hit(old); assert.equal(f.root.textContent, message, 'a press that was on its way draws nothing');
  }
});

test('REP-T7 s9 index.html hands over the storage and the person of now, and tells the page about another person', () => {
  const html = text('index.html'); const call = /^const reports = mountReports\(\{(.*?)\}\);/m.exec(html)?.[1] ?? ''; assert.ok(call, 'the call is there');
  assert.match(call, /(?:^|,)\s*storage\s*(?:,|$)/); assert.match(call, /\bwho:\s*\(\)\s*=>\s*meSel\(\)\.value/);
  assert.match(html, /getElementById\('me'\)\.addEventListener\('change',[^\n]*\breports\.person\b/);
});

test('REP-T7 s10 reports.css: a grid that fills the width, two lines of text, the whole card is the link', () => {
  const css = text('reports.css').replace(/\/\*[\s\S]*?\*\//g, ''); const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ on: m[1].split(',').map((s) => s.trim()), says: m[2] }));
  const of = (sel) => rules.filter((r) => r.on.includes(sel)).map((r) => r.says).join(';'); const has = (sel, re) => assert.match(of(sel), re, sel);
  has('.repcards', /display:\s*grid/); has('.repcards', /grid-template-columns:\s*repeat\(\s*auto-fill/); has('.repcards', /clamp\(/); assert.ok(!/\dpx/.test(of('.repcards')), 'no fixed column');
  has('.repwhat', /-webkit-line-clamp:\s*2/); has('.repname a::after', /inset:\s*0/); has('.repname a::after', /position:\s*absolute/); has('.repname a::after', /content:/); has('.repcard', /position:\s*relative/);
  // the link is stretched to the card only when nothing between the two, and not the card, starts a box of its own or cuts it
  assert.ok(!/(?:^|;)\s*(?:transform|contain|overflow[\w-]*|filter|perspective|will-change)\s*:/.test(of('.repcard')), 'the card does not cut its link'); for (const s of ['.repname', '.repname a']) assert.ok(!/(?:^|;)\s*(?:position|transform|contain|filter|perspective|will-change)\s*:/.test(of(s)), `${s} is plain`);
  assert.ok(rules.some((r) => r.on.some((s) => /\[aria-pressed="?true"?\]/.test(s))), 'the button that is on looks so');
  assert.ok(!/@media/.test(css)); assert.ok(!/#[0-9a-f]{3,8}\b(?![^{}]*\{)|rgba?\(|hsla?\(/i.test(css), 'no colour of its own'); assert.ok(!/(?:padding|margin|gap|font-size|line-height)[^;}]*\dpx/.test(css), 'no px for spacing or type');
});
