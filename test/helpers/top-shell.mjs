// Helper of TOP-T5, T12, T13 (T-0449): public/shell.js on test/helpers/bab-dom.mjs with a header as C1 draws it (.hright, Ship strip, Settings row).
// Not a test: the CI glob is test/**/*.test.mjs.
import { browserPage } from './bab-dom.mjs';
import { mountShell } from '../../public/shell.js';

export const mapStorage = (init = {}) => { const m = new Map(Object.entries(init)); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); } }; };
export function bar({ storage = mapStorage(), panes = null, withReset = true } = {}) {
  const doc = browserPage({ width: 1366, height: 768 }).doc; // selectors with > and descendants, as a browser
  const el = (tag, id, parent, cls, text) => { const e = doc.createElement(tag); if (id) e.setAttribute('id', id); if (cls) e.className = cls; if (text) e.textContent = text; (parent ?? doc.body).append(e); return e; };
  const header = el('header'); const views = el('nav', null, header, 'tabs'); views.setAttribute('aria-label', 'Views');
  const tabs = {}; for (const [id, w] of [['deskTab', 'Board'], ['flowTab', 'Activity'], ['sysTab', 'Machines'], ['brTab', 'Branches'], ['ciTab', 'CI'], ['shipTab', 'Ship'], ['hoTab', 'Handover']]) tabs[id] = el('button', id, views, null, w);
  tabs.deskTab.setAttribute('aria-selected', 'true'); const tools = el('nav', null, header, 'tabs'); tools.setAttribute('aria-label', 'Tools'); tabs.usageTab = el('button', 'usageTab', tools, null, 'Trial usage');
  el('span', null, header, 'spacer'); const hright = el('span', null, header, 'hright');
  el('span', 'count', hright); const mt = el('button', 'mtTab', hright, null, 'My time'); const set = el('button', 'setBtn', hright, null, 'Settings'); const acc = el('button', 'accBtn', hright, null, 'Accounts');
  const newBtn = el('button', 'newBtn', hright, 'go', 'New ticket'); const outBtn = el('button', 'outBtn', hright, null, 'Sign out');
  const strip = el('nav', 'shipStrip', null, 'tabs'); strip.setAttribute('aria-label', 'Ship'); const sub = {}; for (const [id, w] of [['depTab', 'Deploy'], ['repTab', 'Reports'], ['docsTab', 'Docs']]) sub[id] = el('button', id, strip, null, w);
  const main = el('main', 'setMain'); let resetBtn = null; if (withReset) { const sec = el('section', 'setMine', main); sec.setAttribute('data-testid', 'set-mine'); resetBtn = el('button', null, sec, null, 'Reset layout of all pages'); resetBtn.setAttribute('type', 'button'); resetBtn.setAttribute('data-testid', 'set-layout-reset'); }
  el('div', 'conBox', main); el('div', 'cards'); el('div', 'board');
  const resets = []; const fakePanes = panes === null ? () => ({ reset: (scope) => resets.push(scope), changed: () => false, destroy() {} }) : panes;
  const root = { dataset: {} };
  const mount = () => mountShell({ document: doc, storage, root, board: { tickets: () => [], busy: () => false }, filters: { threads: () => ({ open: [], done: [] }) }, overlay: { open() {}, forget() {} }, panes: fakePanes, tables: null, watch: null });
  return { doc, storage, root, mount, header, views, tools, hright, tabs, sub, strip, newBtn, outBtn, mt, set, acc, resetBtn, resets, main };
}
export const $ = (b, id) => b.doc.getElementById(id);
