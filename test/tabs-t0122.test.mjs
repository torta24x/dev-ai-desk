// FLW-T52 [sev:high] Dev Desk T-0122: the tab row on top, counts inside the labels, public/tabs.js.
// Owner words (2026-12-12, verbatim): "put chunks in front of the user, not everything ... the 70% is where the person should be working ... the tab has to be on top". Counts go inside the tab label ("Jobs 1,949"), not in separate count cards.
// FLW-T52 §1 index.html header order, counts inside Board and Activity, System main, system.css link, tabs.js import.
// FLW-T52 §2 mountTabs: show(view) swaps the panes, one selected tab, storage key desk-tab, stored view restored.
// FLW-T52 §3 the page script writes the counts into the tab labels and quiets the old count line only when it shows counts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { makeDocument } from './fake-dom.mjs';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const HTML = readFileSync(join(PUBLIC, 'index.html'), 'utf8');
const SCRIPT = /<script>([\s\S]*?)<\/script>/.exec(HTML)[1];
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
let T = null;
try { T = await import('../public/tabs.js'); } catch { /* red until W2 */ }
const tabs = () => { assert.ok(T, 'public/tabs.js exists'); return T; };
const settle = () => new Promise((r) => setTimeout(r, 20));

test('FLW-T52 index.html: header order Board < Activity < System < Ship < Threads < Trial usage < spacer < Flow < Accounts < New ticket (T-0135, T-0449); counts inside the labels', () => {
  const head = /<header>([\s\S]*?)<\/header>/.exec(HTML)[1];
  const at = (s) => { const i = head.indexOf(s); assert.ok(i >= 0, `header lacks ${s}`); return i; };
  const order = ['id="deskTab"', 'id="flowTab"', 'id="sysTab"', 'id="shipTab"', 'id="actBtn"', 'id="usageTab"', 'class="spacer"', 'id="flowSw"', 'id="accBtn"', 'id="newBtn"'].map(at); // Δ 2027-01-02 (T-0449, C1): Ship where Deploy stood; right of the spacer: #flowSw, then #accBtn, then #newBtn // Δ 2026-12-14 (T-0135) re-pinned by owner ask, owner words 12-14: "Everything else can be on the left side, and ticket can be on the right side again"
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'header order');
  const btn = (id) => new RegExp(`<button[^>]*id="${id}"[^>]*>([\\s\\S]*?)</button>`).exec(head)?.[1] ?? '';
  assert.match(btn('deskTab'), /id="boardN"/); assert.match(btn('flowTab'), /id="flowN"/);
  assert.ok(/<main class="g-page" id="systemMain" hidden/.test(HTML), 'systemMain hidden main'); assert.ok(HTML.includes('href="/system.css"'));
  assert.ok(HTML.includes("import { mountTabs } from '/tabs.js'"));
});

function world({ stored = null, focused = 'board' } = {}) {
  const document = makeDocument();
  const make = (tag, id, extra = {}) => { const n = document.createElement(tag); n.setAttribute('id', id); Object.assign(n, extra); document.body.append(n); return n; };
  const els = {}; for (const id of ['deskTab', 'flowTab', 'sysTab', 'usageTab']) els[id] = make('button', id);
  els.cards = make('div', 'cards'); els.usageMain = make('main', 'usageMain', { hidden: true }); els.systemMain = make('main', 'systemMain', { hidden: true });
  const store = new Map(stored ? [['desk-tab', stored]] : []);
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  const log = []; let foc = focused;
  const dual = { focus: async (v) => { log.push(['focus', v]); foc = v; }, focused: () => foc };
  const usage = { show: () => log.push(['usage.show']), hide: () => log.push(['usage.hide']) };
  const system = { show: () => log.push(['system.show']), hide: () => log.push(['system.hide']) };
  const t = tabs().mountTabs({ document, storage, dual, usage, system, Observer: undefined });
  const selected = () => ['deskTab', 'flowTab', 'sysTab', 'usageTab'].filter((id) => els[id].getAttribute('aria-selected') === 'true');
  const pressed = () => ['deskTab', 'flowTab', 'sysTab', 'usageTab'].filter((id) => els[id].getAttribute('aria-pressed') === 'true');
  return { els, store, log, t, selected, pressed, document };
}

test('FLW-T52 show("system") hides the cards and usage, shows #systemMain, starts System once, selects only the System tab and stores "system"', async () => {
  const w = world(); await settle(); w.log.length = 0;
  await w.t.show('system');
  assert.equal(w.els.cards.hidden, true); assert.equal(w.els.usageMain.hidden, true); assert.equal(w.els.systemMain.hidden, false);
  assert.equal(w.log.filter((l) => l[0] === 'system.show').length, 1);
  assert.deepEqual(w.selected(), ['sysTab']); assert.deepEqual(w.pressed(), ['sysTab']);
  assert.equal(w.store.get('desk-tab'), 'system'); assert.equal(w.t.current(), 'system');
});

test('FLW-T52 show("activity") focuses the Activity card, stops System, selects only the Activity tab and stores "desk"', async () => {
  const w = world(); await w.t.show('system'); w.log.length = 0;
  await w.t.show('activity');
  assert.deepEqual(w.log.filter((l) => l[0] === 'focus'), [['focus', 'activity']]);
  assert.equal(w.log.filter((l) => l[0] === 'system.hide').length, 1);
  assert.equal(w.els.cards.hidden, false); assert.equal(w.els.systemMain.hidden, true);
  assert.deepEqual(w.selected(), ['flowTab']); assert.equal(w.store.get('desk-tab'), 'desk');
  await w.t.show('usage'); assert.deepEqual(w.selected(), ['usageTab']); assert.equal(w.els.usageMain.hidden, false); assert.equal(w.store.get('desk-tab'), 'usage');
});

test('FLW-T52 a stored "system" opens System on mount; a stored "desk" selects the tab of the focused card; the tab buttons are wired', async () => {
  const a = world({ stored: 'system' }); await settle();
  assert.deepEqual(a.selected(), ['sysTab']); assert.equal(a.els.systemMain.hidden, false);
  const b = world({ stored: 'desk', focused: 'activity' }); await settle(); assert.deepEqual(b.selected(), ['flowTab']);
  const c = world({ stored: 'desk', focused: 'board' }); await settle(); assert.deepEqual(c.selected(), ['deskTab']);
  await (c.els.sysTab.onclick ? c.els.sysTab.onclick() : c.document.fire(c.els.sysTab, 'click')); await settle();
  assert.deepEqual(c.selected(), ['sysTab']);
});

function node(tag) {
  const own = { tag, value: '', options: [], open: false, textContent: '', kids: [], dataset: {}, style: {}, className: '',
    replaceChildren(...k) { own.kids.splice(0, own.kids.length, ...k); if (tag === 'select') { own.options = k; own.value = k[0]?.value ?? ''; } },
    append(...k) { own.kids.push(...k); } };
  own.children = own.kids;
  return new Proxy(own, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => ((t[k] = v), true) });
}
async function runPage(t, store, config) {
  const server = createDeskServer(store);
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`; const byId = new Map(); const location = { href: '/' };
  const page = { location, console, setInterval: () => 0, setTimeout, clearTimeout, localStorage: { getItem: () => null, setItem: () => {} },
    fetch: (path, opts = {}) => fetch(base + path, opts),
    document: { createElement: (tag) => node(tag), body: node('body'), addEventListener: () => {},
      getElementById: (id) => byId.get(id) ?? byId.set(id, node(id === 'me' ? 'select' : 'div')).get(id) } };
  vm.createContext(page);
  // Δ 2026-12-16 (T-0043 on r14): condget.js (T-0099 W2) joins the page's plain scripts, as page.test.mjs loads it
  for (const f of ['filters.js', 'overlay.js', 'panel.js', 'condget.js']) vm.runInContext(readFileSync(join(PUBLIC, f), 'utf8'), page);
  vm.runInContext(SCRIPT, page);
  for (let i = 0; !byId.get('count')?.textContent; i++) { if (i === 100) throw new Error('no board'); await new Promise((r) => setTimeout(r, 20)); }
  await new Promise((r) => setTimeout(r, 60));
  return { byId };
}

test('FLW-T52 the page script writes the board count and the running-agents count into the tab labels and quiets the old count line; a refusal keeps it plain', async (t) => {
  const store = openStore(':memory:', CONFIG);
  store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'One', repo: 'AC_ERP' }, 'owner');
  store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Two', repo: 'AC_ERP' }, 'owner');
  const p = await runPage(t, store);
  assert.equal(p.byId.get('boardN')?.textContent, '2'); assert.equal(p.byId.get('flowN')?.textContent, '0');
  assert.match(p.byId.get('count').className, /quiet/);
  assert.match(p.byId.get('count').textContent, /Agents running: \d+ \| Tasks done: 0 of 2/, 'count text unchanged');
  const r = await runPage(t, openStore(':memory:', { ...CONFIG, users: ['manager'] }));
  assert.doesNotMatch(r.byId.get('count').className, /quiet/);
});
