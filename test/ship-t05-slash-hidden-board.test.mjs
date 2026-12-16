// SHIP-T05 [sev:med] Dev Desk ship 12-16: "/" (T-0120 shell) does nothing while r14 hides the cards (System, Usage, CI).
// Owner words (12-16): "Compplete all pending task for dev desk from the baord , quick , mass agents , ci and deploy".
// §1 With #cards hidden, "/" opened the board filter sheet out of sight and put it on the overlay stack, so the next Esc
//    on the System or CI page closed an invisible sheet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { mountShell } from '../public/shell.js';

test('SHIP-T05 §1 "/" with #cards hidden: not prevented, filter sheet stays hidden, overlay not opened', async () => {
  const doc = makeDocument();
  const el = (tag, id, parent, cls) => { const e = doc.createElement(tag); if (id) e.setAttribute('id', id); if (cls) e.className = cls; (parent ?? doc.body).append(e); return e; };
  const header = el('header'); const nav = el('nav', null, header, 'tabs');
  const deskTab = el('button', 'deskTab', nav); deskTab.textContent = 'Board'; deskTab.setAttribute('aria-selected', 'true');
  el('button', 'filtBtn', header).textContent = 'Filters';
  const filters = el('div', 'filters'); filters.hidden = true; el('button', null, filters, 'fchip');
  const cards = el('div', 'cards'); const bc = el('section', null, cards, 'dcard'); bc.dataset.card = 'board';
  const ac = el('section', null, cards, 'dcard narrow'); ac.dataset.card = 'activity';
  cards.hidden = true;
  el('div', 'board');
  const opened = [];
  mountShell({ document: doc, storage: null, root: { dataset: {} }, board: { tickets: () => [], busy: () => false }, filters: { threads: () => ({ open: [] }) },
    overlay: { open: (e) => opened.push(e), forget: () => {} }, panes: null, tables: null });
  const ev = await doc.fire(deskTab, 'keydown', { key: '/' });
  assert.equal(ev.defaultPrevented, false);
  assert.equal(filters.hidden, true);
  assert.equal(opened.length, 0);
});
