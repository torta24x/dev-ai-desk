// T-0043 W4 seam: the board page's own script (public/index.html) and dual.js, run against a real desk with just enough
// of a browser around it (the same harness as test/page.test.mjs, plus nodes the test hands in and a board answer the
// test may add to, so agents' repos can be given without a Claude projects folder).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const HTML = readFileSync(join(PUBLIC, 'index.html'), 'utf8');
const SCRIPT = /<script>([\s\S]*?)<\/script>/.exec(HTML)[1];
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };

function node(tag, extra = {}) {
  const own = { tag, value: '', options: [], open: false, hidden: false, textContent: '', kids: [], dataset: {}, style: {}, className: '', attrs: {}, listeners: {},
    replaceChildren(...k) { own.kids.splice(0, own.kids.length, ...k); if (tag === 'select') { own.options = k; own.value = k[0]?.value ?? ''; } },
    append(...k) { own.kids.push(...k); },
    setAttribute(k, v) { own.attrs[k] = String(v); }, getAttribute(k) { return own.attrs[k] ?? null; },
    addEventListener(type, fn) { (own.listeners[type] ??= []).push(fn); },
    ...extra };
  own.children = own.kids;
  return new Proxy(own, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => ((t[k] = v), true) });
}
async function runPage(t, server, { board = (x) => x, nodes = {}, storage = null } = {}) {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`; const location = { href: '/' };
  const byId = new Map(Object.entries(nodes));
  const page = { location, console, setInterval: () => 0, setTimeout, clearTimeout, localStorage: storage ?? { getItem: () => null, setItem: () => {} },
    fetch: async (path, opts = {}) => {
      const res = await fetch(base + path, opts);
      if (path !== '/api/board' || res.status !== 200) return res;
      return new Response(JSON.stringify(board(await res.json())), { status: 200, headers: { 'content-type': 'application/json' } });
    },
    document: { createElement: (tag) => node(tag), body: node('body'), addEventListener: () => {},
      getElementById: (id) => byId.get(id) ?? byId.set(id, node(id === 'me' ? 'select' : 'div')).get(id) } };
  vm.createContext(page);
  for (const f of ['filters.js', 'overlay.js', 'panel.js', 'condget.js']) vm.runInContext(readFileSync(join(PUBLIC, f), 'utf8'), page);
  vm.runInContext(SCRIPT, page);
  for (let i = 0; location.href === '/' && !byId.get('count')?.textContent; i++) {
    if (i === 100) throw new Error('the page neither showed a board nor left for /login');
    await new Promise((r) => setTimeout(r, 20));
  }
  return { location, byId, page };
}
const walk = (n, pred, out = []) => { if (n && typeof n === 'object') { if (pred(n)) out.push(n); for (const k of n.kids ?? []) walk(k, pred, out); } return out; };
const textOf = (n) => (typeof n !== 'object' ? String(n) : (n.textContent || '') + (n.kids ?? []).map(textOf).join(''));
const oneTicket = () => { const s = openStore(':memory:', CONFIG); s.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'One', repo: 'AC_ERP' }, 'owner'); return s; };

test('BU-T6b: each Board filter group shows its label and carries its hint in title and aria-label, with no hint sentence on the page', async (t) => {
  const p = await runPage(t, createDeskServer(oneTicket()));
  const groups = walk(p.byId.get('filters'), (n) => /\bfsec\b/.test(n.className ?? ''));
  assert.equal(groups.length, 6);
  for (const g of groups) {
    const label = walk(g, (n) => n.tag === 'b')[0]?.textContent;
    assert.ok(label, 'a group with no label');
    assert.ok(String(g.title).startsWith(label + ':'), `title of ${label}: ${g.title}`);
    assert.equal(g.ariaLabel, g.title);
    assert.ok(!textOf(g).includes(g.title), 'the hint is not page text');
  }
});

test('item 3: the Board Repo group lists a repo that has agents but no tickets yet', async (t) => {
  const p = await runPage(t, createDeskServer(oneTicket()), { board: (b) => ({ ...b, activity: { ...b.activity, byRepo: { shop: 1200, AC_ERP: 50 } } }) });
  const repoChips = walk(p.byId.get('filters'), (n) => /^repo:/.test(n.dataset?.chip ?? '')).map((n) => n.dataset.chip);
  assert.deepEqual(repoChips, ['repo:AC_ERP', 'repo:shop']);
});
