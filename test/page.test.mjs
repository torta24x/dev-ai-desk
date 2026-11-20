// Seam: the board page's own script, run against a real desk with just enough of a browser around it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const HTML = readFileSync(join(PUBLIC, 'index.html'), 'utf8');
const SCRIPT = /<script>([\s\S]*?)<\/script>/.exec(HTML)[1];
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };

// An element that takes any property and ignores any call it does not need to answer.
function node(tag) {
  const own = { tag, value: '', options: [], open: false, textContent: '', kids: [], dataset: {}, style: {}, className: '',
    replaceChildren(...k) { own.kids = k; if (tag === 'select') { own.options = k; own.value = k[0]?.value ?? ''; } },
    append(...k) { own.kids.push(...k); } };
  return new Proxy(own, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => ((t[k] = v), true) });
}
async function runPage(t, server, { slowTicket = 0 } = {}) {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`; const sent = []; const byId = new Map(); const location = { href: '/' };
  const page = { location, console, sent, setInterval: () => 0, setTimeout, clearTimeout, localStorage: { getItem: () => null, setItem: () => {} },
    fetch: async (path, opts = {}) => { sent.push([path, opts.headers?.['x-desk-user'] ?? null]);
      if (slowTicket && path.startsWith('/api/tickets/')) await new Promise((r) => setTimeout(r, slowTicket)); return fetch(base + path, opts); },
    document: { createElement: (tag) => node(tag), body: node('body'), addEventListener: () => {},
      getElementById: (id) => byId.get(id) ?? byId.set(id, node(id === 'me' ? 'select' : 'div')).get(id) } };
  vm.createContext(page);
  for (const f of ['filters.js', 'overlay.js', 'panel.js']) vm.runInContext(readFileSync(join(PUBLIC, f), 'utf8'), page); // the page's own scripts, as its script tags load them
  vm.runInContext(SCRIPT, page);
  for (let i = 0; location.href === '/' && !byId.get('count')?.textContent; i++) {
    if (i === 100) throw new Error('the page neither showed a board nor left for /login');
    await new Promise((r) => setTimeout(r, 20));
  }
  return { location, sent, byId, page };
}

test('a signed-out visitor on the public board is sent to the sign-in page, not left on a frozen board', async (t) => {
  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'desk-page-')), 'passcodes.json'));
  const p = await runPage(t, createDeskServer(openStore(':memory:', CONFIG), { publicMode: true, passcodes }));
  assert.equal(p.location.href, '/login');
});

test('the local board page picks a person first, then loads the board as that person', async (t) => {
  const p = await runPage(t, createDeskServer(openStore(':memory:', CONFIG)));
  assert.equal(p.byId.get('me').value, 'owner');
  assert.deepEqual(p.sent.at(-1), ['/api/board', 'owner']);
  assert.match(p.byId.get('count').textContent, /Tasks done: 0 of 0/);
});

test('when the desk refuses the page, the page says why instead of staying blank', async (t) => {
  const p = await runPage(t, createDeskServer(openStore(':memory:', { ...CONFIG, users: ['manager'] })));  // nobody to pick
  assert.match(p.byId.get('count').textContent, /no person/i);
});

const walk = (n, pred, out = []) => { if (n && typeof n === 'object') { if (pred(n)) out.push(n); for (const k of n.kids ?? []) walk(k, pred, out); } return out; };
const textOf = (n) => (typeof n !== 'object' ? String(n) : (n.textContent || '') + (n.kids ?? []).map(textOf).join(''));

test('the board filters with chips: turning a repo off hides its cards at once', async (t) => {
  const store = openStore(':memory:', CONFIG);
  store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'One', repo: 'AC_ERP' }, 'owner');
  store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Two', repo: 'dev-desk' }, 'owner');
  const p = await runPage(t, createDeskServer(store));
  assert.match(p.byId.get('count').textContent, /of 2/);
  const chip = walk(p.byId.get('filters'), (n) => n.dataset?.chip === 'repo:dev-desk')[0];
  assert.ok(chip, 'no chip for repo dev-desk'); assert.match(textOf(chip), /dev-desk.*1/);
  chip.onclick();
  assert.match(p.byId.get('count').textContent, /of 1/);
});

test('clicking a card opens the side panel on that ticket', async (t) => {
  const store = openStore(':memory:', CONFIG);
  store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Open me', repo: 'AC_ERP' }, 'owner');
  const p = await runPage(t, createDeskServer(store));
  const card = walk(p.byId.get('board'), (n) => n.className === 'card' || /\bcard\b/.test(n.className ?? ''))[0];
  await card.onclick(); await new Promise((r) => setTimeout(r, 50));
  const panel = walk(p.page.document.body, (n) => /\bpanel\b/.test(n.className ?? ''))[0];
  assert.match(panel.className, /open/); assert.match(textOf(panel), /Open me/);
});

test('cards read plainly, and Space on a card shows a quick look without opening anything', async (t) => {
  const store = openStore(':memory:', CONFIG);
  store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Look at me', ownerWords: 'first line here\nsecond line', repo: 'AC_ERP' }, 'owner');
  const p = await runPage(t, createDeskServer(store));
  const card = walk(p.byId.get('board'), (n) => /\bcard\b/.test(n.className ?? ''))[0];
  assert.match(textOf(card), /T-0001.*Look at me.*Next: manager/);
  let prevented = false; await card.onkeydown({ key: ' ', preventDefault: () => { prevented = true; } }); await new Promise((r) => setTimeout(r, 50));
  assert.ok(prevented, 'Space must not also click the card');
  const look = walk(p.page.document.body, (n) => /\bquick\b/.test(n.className ?? ''))[0];
  assert.ok(look, 'no quick look'); assert.match(textOf(look), /first line here/); assert.doesNotMatch(textOf(look), /second line/);
  const panel = walk(p.page.document.body, (n) => /\bpanel\b/.test(n.className ?? ''))[0];
  assert.doesNotMatch(panel.className, /open/);
});

test('a quick look asked by hover never opens once the pointer has left the card', async (t) => {
  const store = openStore(':memory:', CONFIG);
  store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Hover me', ownerWords: 'hello', repo: 'AC_ERP' }, 'owner');
  const p = await runPage(t, createDeskServer(store), { slowTicket: 900 });
  const card = walk(p.byId.get('board'), (n) => /\bcard\b/.test(n.className ?? ''))[0];
  card.onmouseenter(); await new Promise((r) => setTimeout(r, 550));             // the hover timer fired, the ticket is still loading
  card.onmouseleave(); await new Promise((r) => setTimeout(r, 1100));
  const pop = walk(p.page.document.body, (n) => /\bquickpop\b/.test(n.className ?? ''))[0];
  assert.equal(pop.hidden, true);
});
