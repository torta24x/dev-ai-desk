// INT-T1 [sev:high] Dev Desk r14 integration: the T-0112 CI tab row (wireTabs) and the T-0122 row (mountTabs: System,
// Trial usage) share the page under the header; opening one side closes the other.
// Owner words (2026-12-14, verbatim): "finally merge all of them into one while showing as one port deployment."
// INT-T1 §1 System (mountTabs) while CI is open: ciMain hidden, CI tab unselected, hash dropped, System shown.
// INT-T1 §2 CI (wireTabs) while System is open: System stopped and hidden, no T-0122 tab selected, ciMain shown.
// INT-T1 §3 the Board tab of the CI row while System is open brings the cards back and closes System.
// Mutation tried (y): mountTabs without handle.onShow?.(view) -> §1 fails; wireTabs without onSelect?.('ci') -> §2 fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { wireTabs, mountTabs } from '../public/tabs.js';

const settle = () => new Promise((r) => setTimeout(r, 5));

function world() {
  const doc = makeDocument();
  const add = (tag, id, extra = {}) => { const n = doc.createElement(tag); if (id) n.setAttribute('id', id); Object.assign(n, extra); doc.body.append(n); return n; };
  const nav = add('nav', 'tabs'); nav.setAttribute('role', 'tablist');
  const btn = {};
  for (const t of ['board', 'activity', 'ci']) { const b = doc.createElement('button'); b.setAttribute('role', 'tab'); b.dataset.tab = t; nav.append(b); btn[t] = b; }
  for (const id of ['deskTab', 'flowTab', 'sysTab', 'usageTab']) btn[id] = add('button', id);
  const cards = add('div', 'cards'); const ciMain = add('main', 'ciMain', { hidden: true });
  const usageMain = add('main', 'usageMain', { hidden: true }); const systemMain = add('main', 'systemMain', { hidden: true });
  const log = []; let foc = 'board';
  const dual = { focus: async (v) => { foc = v; }, focused: () => foc };
  const ci = { available: async () => true, render: () => {}, show: () => log.push('ci.show'), hide: () => log.push('ci.hide') };
  const usage = { show: () => log.push('usage.show'), hide: () => log.push('usage.hide') };
  const system = { show: () => log.push('system.show'), hide: () => log.push('system.hide') };
  const location = { hash: '' };
  let pages = null;
  const onPage = () => pages?.current() === 'system' || pages?.current() === 'usage';
  const tabs = wireTabs({ nav, cardsRoot: cards, ciRoot: ciMain, dual, ci, location, window: null,
    onSelect: (t) => { if (t === 'ci') pages?.leave(); else if (onPage()) pages.show(t); } });
  pages = mountTabs({ document: doc, storage: null, dual, usage, system, Observer: undefined });
  pages.onShow = (view) => tabs.leave(view);
  const sel = (b) => b.getAttribute('aria-selected') === 'true';
  return { btn, cards, ciMain, systemMain, usageMain, log, tabs, pages, location, sel };
}

test('INT-T1 §1 System while CI is open closes CI: ciMain hidden, CI unselected, hash dropped', async () => {
  const w = world(); await w.tabs.ready;
  await w.tabs.select('ci'); await settle();
  assert.equal(w.ciMain.hidden, false); assert.equal(w.location.hash, '#ci');
  await w.btn.sysTab.onclick(); await settle();
  assert.equal(w.systemMain.hidden, false); assert.equal(w.ciMain.hidden, true);
  assert.equal(w.sel(w.btn.ci), false); assert.equal(w.sel(w.btn.sysTab), true);
  assert.ok(w.log.includes('ci.hide')); assert.notEqual(w.location.hash, '#ci');
  assert.equal(w.tabs.current(), null);
});

test('INT-T1 §2 CI while System is open stops System and selects only CI', async () => {
  const w = world(); await w.tabs.ready;
  await w.pages.show('system'); w.log.length = 0;
  await w.tabs.select('ci'); await settle();
  assert.deepEqual(w.log.filter((l) => l.startsWith('system')), ['system.hide']);
  assert.equal(w.systemMain.hidden, true); assert.equal(w.ciMain.hidden, false); assert.equal(w.cards.hidden, true);
  for (const id of ['deskTab', 'flowTab', 'sysTab', 'usageTab']) assert.equal(w.sel(w.btn[id]), false, id);
  assert.equal(w.sel(w.btn.ci), true); assert.equal(w.pages.current(), null);
});

test('INT-T1 §3 the Board tab of the CI row while System is open brings the cards back and closes System', async () => {
  const w = world(); await w.tabs.ready;
  await w.pages.show('system'); await settle();
  await w.tabs.select('board'); await settle();
  assert.equal(w.cards.hidden, false); assert.equal(w.systemMain.hidden, true); assert.equal(w.pages.current(), 'board');
  assert.equal(w.sel(w.btn.board), true); assert.equal(w.sel(w.btn.deskTab), true);
});
