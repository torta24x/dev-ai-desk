// SHIP-T01 [sev:high] Dev Desk ship 12-16: the T-0120 shell must not wipe the r14 Board count span.
// Owner words (12-16): "Compplete all pending task for dev desk from the baord , quick , mass agents , ci and deploy".
// §1 r14 (T-0122) puts <span class="tabn" id="boardN"> inside #deskTab and index.html writes it on every render.
//    T-0120 shell.js refresh rewrote #deskTab's text, so the span vanished and index.html's $('boardN') threw.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { mountShell } from '../public/shell.js';

function setup() {
  const doc = makeDocument();
  const el = (tag, id, parent, cls) => { const e = doc.createElement(tag); if (id) e.setAttribute('id', id); if (cls) e.className = cls; (parent ?? doc.body).append(e); return e; };
  const header = el('header');
  const nav = el('nav', null, header, 'tabs');
  const deskTab = el('button', 'deskTab', nav); deskTab.setAttribute('aria-selected', 'true');
  deskTab.append(doc.createTextNode('Board '));
  const boardN = el('span', 'boardN', deskTab, 'tabn'); boardN.textContent = '7';
  const actBtn = el('button', 'actBtn', nav); actBtn.textContent = 'Threads';
  el('button', 'filtBtn', header).textContent = 'Filters';
  el('button', 'outBtn', header).textContent = 'Out';
  const filters = el('div', 'filters'); filters.hidden = true;
  el('div', 'board');
  const shell = mountShell({ document: doc, storage: null, root: { dataset: {} }, board: { tickets: () => [{}, {}, {}], busy: () => false },
    filters: { threads: () => ({ open: [{}], done: [] }) }, overlay: null, panes: null, tables: null });
  return { doc, deskTab, actBtn, shell };
}

test('SHIP-T01 §1 after mount and refresh #boardN still sits inside #deskTab and keeps the index.html count', () => {
  const s = setup();
  s.shell?.refresh?.();
  const n = s.doc.getElementById('boardN');
  assert.ok(n, '#boardN still exists');
  assert.equal(n.textContent, '7');
  assert.match(s.deskTab.textContent, /^Board 7$/);
});

test('SHIP-T01 §1 Threads still gets its count from the shell', () => {
  const s = setup();
  assert.match(s.actBtn.textContent, /^Threads 1$/);
});
