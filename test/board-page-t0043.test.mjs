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
async function runPage(t, server, { board = (x) => x, flow = null, nodes = {}, storage = null } = {}) {
  const sent = []; const users = [];
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`; const location = { href: '/' };
  const byId = new Map(Object.entries(nodes));
  const page = { location, console, setInterval: () => 0, setTimeout, clearTimeout, localStorage: storage ?? { getItem: () => null, setItem: () => {} },
    fetch: async (path, opts = {}) => {
      sent.push(path); users.push([path, opts.headers?.['x-desk-user'] ?? null]);
      if (flow && path === '/api/flow') { const body = typeof flow === 'function' ? await flow() : flow; return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }); }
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
  return { location, byId, page, sent, users };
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

// Agents' repos come from /api/flow `repos` (W1: worktree and session folders normalised to the repo, ticket repos
// counted in `tickets`), never from the transcript scan's byRepo, which is keyed by session folder names (W5 sweep r2).
const flowRepos = { repos: [{ name: 'AC_ERP', agents: 1, tickets: 1 }, { name: 'dev-desk', agents: 3, tickets: 0 }, { name: null, agents: 2, tickets: 0 }] };
const repoChipsOf = (p) => walk(p.byId.get('filters'), (n) => /^repo:/.test(n.dataset?.chip ?? '')).map((n) => n.dataset.chip);
test('item 3: the Board Repo group lists a repo that has agents but no tickets yet', async (t) => {
  const p = await runPage(t, createDeskServer(oneTicket()), { flow: flowRepos });
  assert.deepEqual(repoChipsOf(p), ['repo:AC_ERP', 'repo:dev-desk', 'repo:']);
  assert.equal(textOf(walk(p.byId.get('filters'), (n) => n.dataset?.chip === 'repo:')[0]), 'Repo not set0', 'agents with no repo: the not-set chip, count 0');
});

test('W5 r2 red: a worktree or session folder name never becomes a Board Repo chip; its agents show under the repo', async (t) => {
  const p = await runPage(t, createDeskServer(oneTicket()), { flow: flowRepos,
    board: (b) => ({ ...b, activity: { ...b.activity, byRepo: { 't-0043-r2': 900, '2026-11-19-pr-gate': 10, ci: 5, AC_ERP: 50 } } }) });
  assert.deepEqual(repoChipsOf(p), ['repo:AC_ERP', 'repo:dev-desk', 'repo:']);
});

test('item 3: no flow answer (no collector, or it failed) leaves the ticket repos only', async (t) => {
  const p = await runPage(t, createDeskServer(oneTicket()));
  assert.deepEqual(repoChipsOf(p), ['repo:AC_ERP']);
});

// BU-T6b: the header Filters button acts on whichever card is in front. dual.js says which card that is on its root
// (data-front, plus a 'dual:front' event); the page reads it and points the button at the ticket chips or the
// Activity card's options bar (id factbar, W3's), flipping `hidden` on that one only.
test('BU-T6b: dual.js marks its root with the card in front and tells the page on every swap', async () => {
  const { makeDocument } = await import('./fake-dom.mjs');
  const { mountDual } = await import('../public/dual.js');
  const doc = makeDocument(); const root = doc.createElement('div'); doc.body.append(root);
  const told = []; root.dispatchEvent = (ev) => { told.push([ev.type, root.dataset.front]); return true; };
  const card = (id) => ({ id, title: id, render: () => {}, mini: () => {} });
  const dual = mountDual({ root, cards: [card('board'), card('activity')], document: doc, schedule: () => () => {}, overlay: null });
  assert.equal(root.dataset.front, 'board');
  await dual.swap();
  assert.equal(root.dataset.front, 'activity');
  await dual.focus('board');
  assert.deepEqual(told, [['dual:front', 'board'], ['dual:front', 'activity'], ['dual:front', 'board']]);
  dual.destroy();
});

test('BU-T6b: the header Filters button controls the card in front; switching cards moves aria-controls and aria-expanded', async (t) => {
  const cards = node('div'); const factbar = node('div', { id: 'factbar' }); const filters = node('section', { id: 'filters' });
  const p = await runPage(t, createDeskServer(oneTicket()), { nodes: { cards, factbar, filters } });
  const btn = p.byId.get('filtBtn'); const swapTo = (front) => { cards.dataset.front = front; for (const fn of cards.listeners['dual:front'] ?? []) fn(); };
  const state = () => [btn.getAttribute('aria-controls'), btn.getAttribute('aria-expanded'), filters.hidden, factbar.hidden];
  assert.ok(String(btn.title).startsWith('Filters:'), 'the button names what it does in its hint');
  assert.deepEqual(state(), ['filters', 'true', false, false], 'Board in front at first');
  btn.onclick();
  assert.deepEqual(state(), ['filters', 'false', true, false]);
  swapTo('activity');
  assert.deepEqual(state(), ['factbar', 'true', true, false], 'the button follows the Activity card');
  btn.onclick();
  assert.deepEqual(state(), ['factbar', 'false', true, true], 'only the options bar flips');
  btn.onclick();
  assert.deepEqual(state(), ['factbar', 'true', true, false]);
  swapTo('board');
  assert.deepEqual(state(), ['filters', 'false', true, false], 'back on Board: the chips, still hidden');
  btn.onclick();
  assert.deepEqual(state(), ['filters', 'true', false, false]);
});

const THREADS = 'Threads: open asks and the sessions on this machine';
test('BU-T7: the Threads button, its dialog title and its hint say the same thing', async (t) => {
  assert.match(HTML, new RegExp(`<button id="actBtn" title="${THREADS}">Threads</button>`));
  const p = await runPage(t, createDeskServer(oneTicket()));
  await p.byId.get('actBtn').onclick(); await new Promise((r) => setTimeout(r, 80));
  const h3 = walk(p.byId.get('dlgBody'), (n) => n.tag === 'h3')[0];
  assert.deepEqual([h3.textContent, h3.title], ['Threads', THREADS]);
  assert.ok(!textOf(p.byId.get('dlgBody')).includes(THREADS), 'the hint is not page text (Q2)');
});

test('item 6: filing a ticket closes the New ticket form before its panel opens, and leaves no draft behind', async (t) => {
  const store = oneTicket(); const order = [];
  const dlg = node('dialog', { close() { dlg.open = false; order.push('closed'); }, showModal() { dlg.open = true; } });
  const saved = []; const storage = { getItem: () => null, setItem: (k) => saved.push(k) };
  const p = await runPage(t, createDeskServer(store), { nodes: { dlg }, storage });
  await p.byId.get('newBtn').onclick();
  assert.equal(dlg.open, true);
  const form = walk(p.byId.get('dlgBody'), (n) => n.tag === 'form')[0];
  const prompt = walk(form, (n) => n.dataset?.role === 'prompt')[0];
  prompt.value = 'Filed from the board';
  await form.onsubmit({ preventDefault() {} }); await new Promise((r) => setTimeout(r, 80));
  assert.equal(store.get('T-0002').ownerWords, 'Filed from the board');
  assert.equal(dlg.open, false, 'the form is closed once filed');
  assert.deepEqual(order, ['closed'], 'closed once');
  assert.deepEqual(saved.filter((k) => /draft/i.test(k)), [], 'no draft written');
});

// Review r2 item 1: the Board's agent repos never hold the board redraw, and the full /api/flow is not asked on every
// 10 s board poll (its answer carries a fresh `at`, so it is never a 304): at most once per 30 s, the Activity rhythm.
test('review r2: the board draws before /api/flow answers, and the agent repo chips join when it lands', async (t) => {
  let release; const gate = new Promise((r) => { release = r; });
  const p = await runPage(t, createDeskServer(oneTicket()), { flow: () => gate.then(() => flowRepos) });
  assert.match(p.byId.get('count').textContent, /of 1/, 'the board is drawn while /api/flow is still out');
  assert.deepEqual(repoChipsOf(p), ['repo:AC_ERP']);
  release(); await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(repoChipsOf(p), ['repo:AC_ERP', 'repo:dev-desk', 'repo:']);
});

test('review r2: three board polls in a row ask /api/flow once', async (t) => {
  const p = await runPage(t, createDeskServer(oneTicket()), { flow: flowRepos });
  await p.page.load(); await p.page.load(); await new Promise((r) => setTimeout(r, 30));
  assert.equal(p.sent.filter((x) => x === '/api/flow').length, 1);
  assert.ok(p.sent.filter((x) => x === '/api/board').length >= 3);
});

test('review r2 nit 8: None on the Repo group turns agent-only repo chips off too', async (t) => {
  const p = await runPage(t, createDeskServer(oneTicket()), { flow: flowRepos }); await new Promise((r) => setTimeout(r, 30));
  const group = walk(p.byId.get('filters'), (n) => /\bfsec\b/.test(n.className ?? '') && n.title.startsWith('Repo:'))[0];
  walk(group, (n) => n.tag === 'button' && n.textContent === 'None')[0].onclick();
  const pressed = walk(p.byId.get('filters'), (n) => /^repo:/.test(n.dataset?.chip ?? '')).map((n) => [n.dataset.chip, n.attrs['aria-pressed']]);
  assert.deepEqual(pressed, [['repo:AC_ERP', 'false'], ['repo:dev-desk', 'false'], ['repo:', 'false']]);
});

// W5 re-sweep on 70eccf9: the first /api/flow poll went out before a person was picked (local: one 403; door: the kept
// copy dropped once when the user went from '' to the signed-in name). It waits for the person now.
test('W5 r3: /api/flow is asked only once a person is picked, as that person, and the agent chips still join', async (t) => {
  const p = await runPage(t, createDeskServer(oneTicket()), { flow: flowRepos }); await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(p.users.filter(([x]) => x === '/api/flow'), [['/api/flow', 'owner']]);
  assert.deepEqual(repoChipsOf(p), ['repo:AC_ERP', 'repo:dev-desk', 'repo:']);
});

test('W5 r3: the comment on the agent repos poll does not claim /api/flow is never a 304', () => {
  assert.doesNotMatch(SCRIPT, /never a 304/);
});
