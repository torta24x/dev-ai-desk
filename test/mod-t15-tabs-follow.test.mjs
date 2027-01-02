// MOD-T15 [sev:high] Dev Desk T-0425: the tab of a module is there while the module is on, and only then; no reload.
// Owner words (1 Jan 2027, verbatim): "every outside link of the desk is a module behind one interface; connect and disconnect on the page"
// s1 off hides against a page script that shows its own tab; on gives it back to that script; a desk with no answer is the page of today
// s2 the change is told once: which kinds went on, which went off, and an open tab that goes leaves the view
// s3 a new module's tab comes with its script and its page, and goes with both
// s4 the addresses: /settings/modules and /m/<name>, and nothing wider; each tab button of index.html names its module
// s5 the rule in modules.css beats the scripts; s6 one tab asks again by itself (tabAsks.one), the others stay
// s7 the whole page: one GET /api/modules; the tab, the side tab and the address of a module that is off are away; every module on = the page with no answer
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { browserPage } from './helpers/bab-dom.mjs';
import { mountModuleTabs } from '../public/modules.js';
import { isPage, read, write } from '../public/address.js';
import { tabAsks } from '../public/tabs.js';
import { openDesk } from './helpers/nav-page.mjs';
import { KINDS } from '../src/modules/contract.mjs';

const text = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
const m = (kind, state, tabs = []) => ({ kind, label: kind, state, tabs });
function strip() {
  const p = browserPage(), nav = p.el('nav'), told = [], pages = new Map(), loaded = []; p.body.append(nav); const tab = (id, kind) => { const b = p.el('button', { id, 'data-mod': kind }); nav.append(b); return b; };
  const ci = tab('ciTab', 'ci'), flow = tab('flowTab', 'sessions'), act = tab('actBtn', 'sessions'); const seen = (b) => !b.hidden && !b.classList.contains('modoff');
  const file = { mountTab: ({ root }) => { root.append(p.doc.createTextNode('made up page')); return { show() { told.push('tab show'); }, hide() {} }; } };
  const t = mountModuleTabs({ document: p.doc, strip: nav, before: null, load: async (path) => { loaded.push(path); return file; }, api: async () => ({}), add: (view, x) => pages.set(view, x), drop: (view) => pages.delete(view), changed: (c) => told.push(c), leave: () => told.push('leave') });
  return { p, nav, ci, flow, act, seen, t, told, pages, loaded };
}

test('MOD-T15 s1 off hides, on shows, no answer changes nothing', () => {
  const d = strip(); d.t.apply([m('ci', 'off'), m('sessions', 'on')]); d.ci.hidden = false; assert.equal(d.seen(d.ci), false, 'the page script shows it, the module is off'); assert.ok(d.seen(d.flow));
  for (const state of ['starting', 'failed']) { d.t.apply([m('ci', state), m('sessions', 'on')]); assert.equal(d.seen(d.ci), false, state); }
  d.t.apply([m('ci', 'on'), m('sessions', 'off')]); assert.ok(d.seen(d.ci)); assert.deepEqual([d.flow, d.act].map(d.seen), [false, false], 'both buttons of one module'); d.ci.hidden = true; assert.equal(d.seen(d.ci), false, 'the page script still has its own no');
  d.t.apply(null); assert.ok(d.seen(d.flow)); d.t.apply([m('repos', 'off')]); assert.ok(d.seen(d.flow), 'a kind that is not in the answer stays as it is');
});
test('MOD-T15 s2 what went on and off is told once, and an open tab that goes is left', () => {
  const d = strip(); d.t.apply([m('ci', 'on'), m('sessions', 'on')]); assert.deepEqual(d.told, [], 'the first answer is no change'); d.t.apply([m('ci', 'on'), m('sessions', 'on')]); assert.deepEqual(d.told, []);
  d.ci.setAttribute('aria-selected', 'true'); d.t.apply([m('ci', 'off'), m('sessions', 'on')]); assert.deepEqual(d.told, ['leave', { on: [], off: ['ci'] }]); d.ci.setAttribute('aria-selected', 'false'); d.t.apply([m('ci', 'on'), m('sessions', 'off')]); assert.deepEqual(d.told.at(-1), { on: ['ci'], off: ['sessions'] });
  d.t.apply(null); d.t.apply([m('ci', 'off')]); assert.equal(d.told.length, 3, 'another person: a first answer again');
});
test('MOD-T15 s3 the tab of a new module comes with its page and goes with it', async () => {
  const d = strip(), tabs = [{ id: 'timeTab', view: 'mytime', label: 'My time', script: true }]; d.t.apply([m('ci', 'on'), m('mytime', 'on', tabs)]); await settle(); const b = d.p.doc.getElementById('timeTab');
  assert.ok(b && d.seen(b)); assert.equal(b.textContent, 'My time'); assert.ok(b.hasAttribute('data-mod-new')); assert.deepEqual(d.loaded, ['/mod-mytime.js']); const x = d.pages.get('m:mytime'); assert.equal(x.tab, 'timeTab'); const main = d.p.doc.getElementById(x.main); assert.match(main.textContent, /made up page/); assert.ok(main.hidden && main.hasAttribute('data-mod-new')); await x.page.show(); assert.ok(d.told.includes('tab show'));
  d.t.apply([m('ci', 'on'), m('mytime', 'on', tabs)]); await settle(); assert.equal(d.nav.querySelectorAll('[data-mod-new]').length, 1, 'not twice'); d.t.apply([m('ci', 'on'), m('mytime', 'off', tabs)]); assert.equal(d.p.doc.getElementById('timeTab'), null); assert.equal(d.p.doc.getElementById(x.main), null); assert.equal(d.pages.size, 0);
  d.t.apply([m('ci', 'on', [{ id: 'ciTab', view: 'ci', label: 'CI' }])]); assert.equal(d.loaded.length, 1, 'a tab of index.html needs no script');
});
test('MOD-T15 s4 the addresses, and the kinds on the buttons of index.html', () => {
  for (const [path, view, part] of [['/settings/modules', 'settings', 'modules'], ['/settings/connectors', 'settings', 'connectors'], ['/m/mytime', 'm', 'mytime'], ['/m/a-b9', 'm', 'a-b9']]) { const got = read(path); assert.deepEqual([got?.view, got?.parts], [view, [part]], path); assert.equal(write({ view, parts: [part] }), path); }
  for (const path of ['/m', '/m/', '/m/My', '/m/9a', '/m/a/b', `/m/a${'b'.repeat(31)}`, '/settings', '/settings/made-up', '/settings/modules/ci']) assert.equal(isPage(path), false, path); assert.equal(write({ view: 'm' }), '/', 'never a path that is not on the list');
  const html = text('index.html'), of = (id) => new RegExp(`<button id="${id}"[^>]*\\bdata-mod="([a-z-]+)"`).exec(html)?.[1];
  const want = { brTab: 'repos', ciTab: 'ci', depTab: 'deploy', usageTab: 'usage', flowTab: 'sessions', actBtn: 'sessions', sysTab: 'system', accBtn: 'claude', hoTab: 'handover', promptTab: 'chat', docsTab: 'docs', repTab: 'reports', ...(html.includes('id="mtTab"') ? { mtTab: 'mytime' } : {}) /* My time (T-0429) has a tab of its own in the file, once main is merged in */ }; assert.deepEqual(Object.fromEntries(Object.keys(want).map((id) => [id, of(id)])), want);
  assert.equal((html.match(/\bdata-mod="/g) ?? []).length, Object.keys(want).length); for (const k of Object.values(want)) assert.ok(KINDS.includes(k), k); for (const id of ['deskTab', 'setBtn', 'newBtn']) assert.equal(of(id), undefined, `${id} is core`);
});
test('MOD-T15 s5 one rule hides, and it beats every other', () => { assert.match(text('modules.css'), /\.modoff\s*\{\s*display\s*:\s*none\s*!important/); assert.match(text('index.html'), /<link rel="stylesheet" href="\/modules\.css">/); });
test('MOD-T15 s6 one tab asks again, the others keep their answer', async () => {
  const asks = tabAsks({ later: () => 0, cancel() {}, now: () => 0 }), asked = [], said = []; const peek = asks.watch(async (name) => { asked.push(name); return { ok: true }; }, () => true);
  for (const name of ['a', 'b']) asks.add(name, { prime: async () => { await peek(name); return true; }, onAnswer: (yes) => said.push(`${name} ${yes}`) }); await asks.one('a'); assert.deepEqual(asked, [], 'not before the start'); asks.start(); await settle(); asked.length = said.length = 0;
  asks.one('a'); asks.one('made-up'); await settle(); assert.deepEqual([asked, said], [['a'], ['a true']]); await asks.settled('a');
  const ends = [], slow = tabAsks({ later: () => 0, cancel() {}, now: () => 0 }), ask = slow.watch(() => new Promise((r) => ends.push(r)), () => true), got = []; slow.add('c', { prime: () => ask(), onAnswer: (yes) => got.push(yes) }); slow.start(); slow.one('c'); await settle();
  ends[0](false); await settle(); assert.deepEqual(got, [], 'the answer of before the change is old'); ends[1](true); await settle(); assert.deepEqual(got, [true]);
});

const ALL = (off = []) => ({ fresh: false, modules: KINDS.map((k) => m(k, off.includes(k) ? 'off' : 'on')) });
// T-0449 C3: Ship stands in the row; its three sub-tabs show only in the strip, which is open on a Ship page, so the first part opens /reports.
const TABS = ['deskTab', 'flowTab', 'sysTab', 'brTab', 'ciTab', 'shipTab', 'depTab', 'repTab', 'docsTab', 'accBtn', 'setBtn', 'hoTab', 'usageTab'];
const there = { branches: true, ci: true, docs: true, handover: true, settings: true };
test('MOD-T15 s7 the whole page', async (t) => {
  await t.test('every module on: the tabs of a desk with no answer, and one GET more', async (t) => {
    const before = await openDesk(t, '/reports', { on: there }), was = TABS.filter(before.visible), d = await openDesk(t, '/reports', { on: there, modules: ALL() });
    assert.ok(was.length >= 11, was.join(' ')); assert.deepEqual(TABS.filter(d.visible), was); assert.deepEqual(d.errors, []); assert.equal(d.asked.filter((x) => x === 'GET /api/modules').length, 1); assert.deepEqual(d.asked, before.asked);
  });
  await t.test('sessions, ci and docs off', async (t) => {
    const d = await openDesk(t, '/activity', { on: there, modules: ALL(['sessions', 'ci', 'docs']) }); assert.deepEqual(['flowTab', 'ciTab', 'docsTab'].filter(d.visible), []); assert.equal(d.shown(), 'board'); assert.equal(d.bar.here, '/board'); await d.press('deskTab'); assert.equal(d.$('stripR').textContent, 'Branches', 'the side tab passes over Activity'); assert.deepEqual(d.errors, []);
  });
  await t.test('the kept tab of a module that is off gives the Board', async (t) => { const d = await openDesk(t, '/', { on: there, storage: { 'desk-tab': 'system' }, modules: ALL(['system']) }); assert.equal(d.shown(), 'board'); });
  await t.test('Settings opens on Modules, and each screen has its address', async (t) => {
    const d = await openDesk(t, '/', { on: there, modules: ALL() }); await d.press('setBtn'); assert.equal(d.bar.here, '/settings/modules'); assert.equal(d.$('setMain').querySelectorAll('.modrow').length, KINDS.length); await d.press(d.$('setMain').querySelector('[data-testid="set-connectors"]')); assert.equal(d.bar.here, '/settings/connectors'); await d.bar.back(); await d.settle(); assert.equal(d.bar.here, '/settings/modules'); assert.equal(d.$('conBox').hidden, true);
    for (const at of ['connectors', 'modules']) { const e = await openDesk(t, `/settings/${at}`, { on: there, modules: ALL() }); assert.equal(e.bar.here, `/settings/${at}`); assert.equal(e.$('conBox').hidden, at === 'modules'); }
  });
  await t.test('no answer: Settings is the Connectors screen', async (t) => { const d = await openDesk(t, '/settings/modules', { on: there }); assert.equal(d.bar.here, '/settings/connectors'); assert.ok(d.calls.includes('settings show')); });
  await t.test('/m/ of a module that is not there gives the Board', async (t) => { const d = await openDesk(t, '/m/mytime', { on: there, modules: ALL() }); assert.equal(d.shown(), 'board'); assert.ok(['/', '/board'].includes(d.bar.here), d.bar.here); assert.deepEqual(d.errors, []); });
});
