// TOP-T11 [sev:high] Dev Desk T-0449 slice 1: the tab of a new module comes at the end of the Views nav and goes again, with Accounts outside the nav.
// Owner words (2027-01-02, verbatim): "Accounts can be moved to right side".
// Contract C1: "`mountModuleTabs` call in index.html: `before: null` (today `accBtn`; with Accounts outside the nav, insertBefore throws)." "Views ... then the tabs of new modules".
// Old test that follows: MOD-T15 s3 (a new module's tab comes with its page and goes with it) keeps its asserts; only the place is added here.
// TOP-T11 s1 modules.js with the before of index.html: the new tab is the last child of Views, goes away again, nothing throws (a browser-like insertBefore).
// TOP-T11 s2 the real page: one new module tab, in Views, last; Accounts is in .hright; no script fault.
// Mutant: before = accBtn (s1 red: a browser refuses insertBefore with a node that is not a child).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { browserPage } from './helpers/bab-dom.mjs';
import { mountModuleTabs } from '../public/modules.js';
import { modules, mod } from './helpers/top-desk.mjs';
import { openDesk } from './helpers/nav-page.mjs';

const HTML = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
const LAMP = { kind: 'lamp', label: 'Lamp', state: 'on', tabs: [{ id: 'lampTab', view: 'lamp', label: 'Lamp', script: true }] };

test('TOP-T11 s1 the before of index.html puts a new tab last in Views, and it goes again; no throw', async () => {
  const p = browserPage(); const nav = p.el('nav'); const hright = p.el('span'); p.body.append(nav, hright);
  for (const [id, m] of [['deskTab'], ['flowTab', 'sessions'], ['hoTab', 'handover']]) { const b = p.el('button', { id }); if (m) b.setAttribute('data-mod', m); nav.append(b); }
  const acc = p.el('button', { id: 'accBtn', 'data-mod': 'claude' }); hright.append(acc);
  const raw = nav.insertBefore.bind(nav); nav.insertBefore = (k, ref) => { if (ref && ref.parentNode !== nav) throw new Error('NotFoundError: the node before which the new node is to be inserted is not a child of this node'); return raw(k, ref); }; // as a browser
  const expr = /mountModuleTabs\(\{[^\n]*?before:\s*([^,]+?),/.exec(HTML)?.[1].trim(); assert.ok(expr, 'the call and its before in index.html'); const before = expr === 'null' ? null : expr === "document.getElementById('accBtn')" ? acc : 'unknown';
  assert.equal(before, null, `index.html says before: ${expr}`);
  const told = []; const t = mountModuleTabs({ document: p.doc, strip: nav, before, load: async () => ({ mountTab: () => ({ show() {}, hide() {} }) }), api: async () => ({}), add: (v) => told.push(`add ${v}`), drop: (v) => told.push(`drop ${v}`), changed() {}, leave() {} });
  assert.doesNotThrow(() => t.apply([{ kind: 'lamp', state: 'on', tabs: LAMP.tabs }])); await settle();
  const ids = () => nav.children ? [...nav.children].map((c) => c.getAttribute('id')) : []; assert.deepEqual(ids(), ['deskTab', 'flowTab', 'hoTab', 'lampTab'], 'last in the nav, after Handover'); assert.equal(acc.parentNode, hright, 'Accounts stays outside');
  t.apply([{ kind: 'lamp', state: 'off', tabs: LAMP.tabs }]); assert.deepEqual(ids(), ['deskTab', 'flowTab', 'hoTab'], 'and it goes'); assert.deepEqual(told, ['add m:lamp', 'drop m:lamp']);
});

test('TOP-T11 s2 the real page: the tab of a new module is the last child of Views; Accounts is not in the nav; no fault', async (t) => {
  const w = await openDesk(t, '/board', { modules: modules([], [LAMP]), swap: { '/mod-lamp.js': { mountTab: () => ({ show() {}, hide() {} }) } } }); await w.settle(60);
  const views = w.doc.querySelector('nav[aria-label="Views"]'); const kids = [...views.children].map((c) => c.getAttribute('id')); assert.equal(kids.at(-1), 'lampTab', kids.join()); assert.equal(kids.filter((k) => k === 'lampTab').length, 1);
  assert.notEqual(w.$('accBtn').parentNode, views, 'Accounts is outside the nav'); assert.ok(!kids.includes('accBtn')); assert.deepEqual(w.errors, [], 'no fault');
  const off = await openDesk(t, '/board', { modules: modules(['sessions'], []) }); assert.equal(off.$('lampTab'), null);
  void mod;
});
