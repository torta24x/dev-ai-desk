// SHIP-T09 [sev:med] Dev Desk ship 12-16: one tab bar. The CI tab joins the views row; the second tab row is gone.
// Owner words (T-0120): "one tab bar". Lead ruling 12-16: "move the CI tab into the views row and drop the second tab row".
// §1 index.html: no <nav id="tabs">; the views row holds a hidden CI button (data-tab="ci") right after System.
// §2 wireTabs takes the views row as its nav with keys off (shell.js owns the arrow keys in that row).
// §3 wireTabs with keys:false ignores arrow keys; a click on CI still selects it.
// §4 shell.js roving skips hidden buttons (the CI tab while CI is off).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import { wireTabs } from '../public/tabs.js';
import { mountShell } from '../public/shell.js';

const HTML = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'index.html'), 'utf8');

test('SHIP-T09 §1 no second tab row; the views row holds the hidden CI tab after System', () => {
  assert.ok(!/<nav[^>]*id="tabs"/.test(HTML), 'no <nav id="tabs">');
  const views = /<nav class="tabs" aria-label="Views">([\s\S]*?)<\/nav>/.exec(HTML)?.[1] ?? '';
  const ci = /<button[^>]*data-tab="ci"[^>]*>/.exec(views)?.[0];
  assert.ok(ci, 'CI button in the views row');
  assert.match(ci, /id="ciTab"/); assert.match(ci, /\bhidden\b/);
  assert.ok(views.indexOf('id="sysTab"') < views.indexOf('id="ciTab"'), 'CI after System');
});

test('SHIP-T09 §2 wireTabs gets the views row and keys: false', () => {
  assert.match(HTML, /wireTabs\(\{[^}]*nav: document\.querySelector\('nav\.tabs\[aria-label="Views"\]'\)/);
  assert.match(HTML, /wireTabs\(\{[\s\S]*?keys: false/);
});

test('SHIP-T09 §3 wireTabs keys:false: ArrowRight on CI changes nothing; a click on CI selects it', async () => {
  const doc = makeDocument();
  const nav = doc.createElement('nav'); doc.body.append(nav);
  const ci = doc.createElement('button'); ci.dataset.tab = 'ci'; ci.textContent = 'CI'; nav.append(ci);
  const cardsRoot = doc.createElement('div'); const ciRoot = doc.createElement('div'); ciRoot.hidden = true; doc.body.append(cardsRoot, ciRoot);
  const fakeCi = { available: async () => true, render() {}, show() {}, hide() {} };
  const t = wireTabs({ nav, cardsRoot, ciRoot, ci: fakeCi, keys: false, window: null });
  await t.ready;
  assert.equal(ci.hidden, false);
  const ev = await doc.fire(ci, 'keydown', { key: 'ArrowRight' });
  assert.equal(ev.defaultPrevented, false); assert.equal(t.current(), 'board');
  await doc.fire(ci, 'click');
  assert.equal(t.current(), 'ci'); assert.equal(ciRoot.hidden, false);
  t.destroy();
});

test('SHIP-T09 §4 shell roving skips a hidden tab', async () => {
  const doc = makeDocument();
  const el = (tag, id, parent, cls) => { const e = doc.createElement(tag); if (id) e.setAttribute('id', id); if (cls) e.className = cls; (parent ?? doc.body).append(e); return e; };
  const header = el('header'); const nav = el('nav', null, header, 'tabs');
  const a = el('button', 'deskTab', nav); a.textContent = 'Board'; a.setAttribute('aria-selected', 'true');
  const c = el('button', 'ciTab', nav); c.textContent = 'CI'; c.hidden = true;
  const b = el('button', 'actBtn', nav); b.textContent = 'Threads';
  el('div', 'board');
  mountShell({ document: doc, storage: null, root: { dataset: {} }, board: { tickets: () => [], busy: () => false }, filters: { threads: () => ({ open: [] }) }, overlay: null, panes: null, tables: null });
  a.focus?.();
  await doc.fire(a, 'keydown', { key: 'ArrowRight' });
  assert.equal(doc.activeElement, b);
});
