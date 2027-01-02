// Seam: the board page's own script, run against a real desk with just enough of a browser around it.
// Re-pinned 2026-12-29 (T-0324): the page is read with the card hunks of test/helpers/crd-hunks.mjs (nothing changes once index.html holds them); a card says whose move is next
//   in one word ("Manager", was "Next: manager"), and the auto badges of T-0033 ("fields the manager filled") are shown in the side panel only, which still takes one off after an owner edit.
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
import { withCardHunks } from './helpers/crd-hunks.mjs';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const HTML = withCardHunks(readFileSync(join(PUBLIC, 'index.html'), 'utf8'));
const SCRIPT = /<script>([\s\S]*?)<\/script>/.exec(HTML)[1];
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };

// An element that takes any property and ignores any call it does not need to answer.
function node(tag) {
  const own = { tag, value: '', options: [], open: false, textContent: '', kids: [], dataset: {}, style: {}, className: '',
    replaceChildren(...k) { own.kids.splice(0, own.kids.length, ...k); if (tag === 'select') { own.options = k; own.value = k[0]?.value ?? ''; } },
    append(...k) { own.kids.push(...k); } };
  own.children = own.kids; // the same list, as the page reads it
  return new Proxy(own, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => ((t[k] = v), true) });
}
async function runPage(t, server, { slowTicket = 0, slowActivity = 0, login = null, stored = null } = {}) {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`; const sent = []; const saved = [];
  let cookie = null; // Δ 2026-12-15 (T-0124 F1): a signed-in visitor on the public listener carries its session cookie
  if (login) cookie = (await fetch(base + '/login', { method: 'POST', body: JSON.stringify({ user: login[0], passcode: login[1] }) })).headers.get('set-cookie').split(';')[0]; const byId = new Map(); const location = { href: '/' };
  const page = { location, console, sent, setInterval: () => 0, setTimeout, clearTimeout, localStorage: { getItem: (k) => (k === 'desk-user' ? stored : null), setItem: (k, v) => { saved.push([k, v]); } },
    fetch: async (path, opts = {}) => { sent.push([path, opts.headers?.['x-desk-user'] ?? null]);
      if (slowTicket && path.startsWith('/api/tickets/')) await new Promise((r) => setTimeout(r, slowTicket));
      if (slowActivity && path === '/api/activity') await new Promise((r) => setTimeout(r, slowActivity)); return fetch(base + path, cookie ? { ...opts, headers: { ...opts.headers, cookie } } : opts); },
    document: { createElement: (tag) => node(tag), body: node('body'), addEventListener: () => {},
      getElementById: (id) => byId.get(id) ?? byId.set(id, node(id === 'me' ? 'select' : 'div')).get(id) } };
  vm.createContext(page);
  // Δ 2026-12-06 (T-0099): condget.js joins the page's plain scripts (its GETs go through DeskCondGet), so the runner loads it too.
  for (const f of ['filters.js', 'overlay.js', 'panel.js', 'condget.js']) vm.runInContext(readFileSync(join(PUBLIC, f), 'utf8'), page); // the page's own scripts, as its script tags load them
  vm.runInContext(SCRIPT, page);
  for (let i = 0; location.href === '/' && !byId.get('count')?.textContent; i++) {
    if (i === 100) throw new Error('the page neither showed a board nor left for /login');
    await new Promise((r) => setTimeout(r, 20));
  }
  return { location, sent, byId, page, saved };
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

// Δ 2026-12-15 (T-0124 F1): /api/people is local only; the public listener answers it 404, a console error on every load.
test('a signed-in visitor on the public board never asks /api/people and sees the board as themselves', async (t) => {
  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'desk-page-')), 'passcodes.json')); passcodes.set('owner', 'correct horse battery');
  const p = await runPage(t, createDeskServer(openStore(':memory:', CONFIG), { publicMode: true, passcodes }), { login: ['owner', 'correct horse battery'] });
  assert.deepEqual(p.sent.filter(([path]) => path === '/api/people'), []);
  assert.equal(p.byId.get('me').value, 'owner');
  assert.match(p.byId.get('count').textContent, /Tasks done: 0 of 0/);
});

// Δ 2027-01-02 (T-0449 slice 2): this desk has one owner who is its one person (manager is an agent), so the page asks /api/people once, right after the first board, to know
// that the "I am" picker is not needed. Before: no people call. The board ask is still one call as the stored name, and there is no refusal. Nothing else in the list changed.
test('a returning local visitor boots on the stored name: one board call, one people call after it (T-0449), no refusal', async (t) => {
  const p = await runPage(t, createDeskServer(openStore(':memory:', CONFIG)), { stored: 'owner' });
  assert.deepEqual(p.sent.filter(([path]) => path === '/api/people' || path === '/api/board'), [['/api/board', 'owner'], ['/api/people', null]]);
});

test('a stored name the desk no longer knows falls back to picking a person', async (t) => {
  const p = await runPage(t, createDeskServer(openStore(':memory:', CONFIG)), { stored: 'gone' });
  assert.equal(p.byId.get('me').value, 'owner');
  assert.deepEqual(p.sent.at(-1), ['/api/board', 'owner']);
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
  assert.match(textOf(card), /T-0001.*Look at me.*Manager/);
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

// Drag and drop: the page's own handlers, called the way the browser calls them.
const dragEvent = () => ({ preventDefault() {}, dataTransfer: { setData() {}, getData: () => '', effectAllowed: '', dropEffect: '' } });
async function dragDesk(t) {
  const store = openStore(':memory:', { ...CONFIG, transitions: [{ from: 'building', to: 'paused', label: 'Pause', shows: 'The agent saves its work to data/pause/{key}-<time>.md, then stops. Nothing is deleted.' }] });
  store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Drag me', repo: 'AC_ERP' }, 'owner');
  const p = await runPage(t, createDeskServer(store));
  const cols = () => walk(p.byId.get('board'), (n) => /\bcol\b/.test(n.className ?? ''));
  const col = (status) => cols().find((c) => c.dataset.status === status);
  const card = () => walk(p.byId.get('board'), (n) => /\bcard\b/.test(n.className ?? ''))[0];
  return { p, store, col, card, cols };
}

test('while a card is dragged, columns it cannot go to dim with the reason from the store, and a drop there does nothing', async (t) => {
  const d = await dragDesk(t);
  assert.equal(d.card().draggable, true);
  await d.card().ondragstart(dragEvent()); await new Promise((r) => setTimeout(r, 50));
  assert.match(d.col('building').className, /nodrop/); assert.match(textOf(d.col('building')), /Not a next step/);
  assert.match(d.col('ready').className, /nodrop/); assert.match(textOf(d.col('ready')), /Needs repeat check/);
  assert.doesNotMatch(d.col('inbox').className, /nodrop/);
  const before = d.p.sent.length; await d.col('building').ondrop(dragEvent()); await new Promise((r) => setTimeout(r, 50));
  assert.equal(d.p.sent.slice(before).filter(([path]) => path.endsWith('/move')).length, 0);
  d.card().ondragend(dragEvent());
  assert.equal(d.cols().filter((c) => /nodrop/.test(c.className)).length, 0);
});

test('a drop on Paused opens the Pause sheet and only asks; a drop on an allowed column moves the card through the API', async (t) => {
  const d = await dragDesk(t);
  d.store.update('T-0001', { prompt: 'p', agent: 'b1', model: 'm', branch: 'b', fields: { repeatCheck: 'clear' } }, 'manager');
  d.store.move('T-0001', 'ready', 'manager'); d.store.move('T-0001', 'building', 'manager');
  await d.p.page.load();
  await d.card().ondragstart(dragEvent()); await new Promise((r) => setTimeout(r, 50));
  assert.doesNotMatch(d.col('paused').className, /nodrop/);                         // a pause can be asked for
  await d.col('paused').ondrop(dragEvent()); await new Promise((r) => setTimeout(r, 50));
  const sheet = walk(d.p.page.document.body, (n) => /\bsheet\b/.test(n.className ?? ''))[0] ?? walk(d.p.byId.get('dlgBody'), (n) => /\bsheet\b/.test(n.className ?? ''))[0];
  assert.ok(sheet, 'no Pause sheet'); assert.match(textOf(sheet), /data\/pause\/T-0001-<time>\.md/);
  await walk(sheet, (n) => n.textContent === 'Ask the manager to pause')[0].onclick(); await new Promise((r) => setTimeout(r, 50));
  const t1 = d.store.get('T-0001');
  assert.deepEqual([t1.status, t1.fields.pauseRequested?.by], ['building', 'owner']);
  await d.card().ondragstart(dragEvent()); await new Promise((r) => setTimeout(r, 50));
  await d.col('review').ondrop(dragEvent()); await new Promise((r) => setTimeout(r, 80));
  assert.equal(d.store.get('T-0001').status, 'review');
});

test('M on a focused card opens the Move to menu with the same answers', async (t) => {
  const d = await dragDesk(t);
  await d.card().onkeydown({ key: 'm', preventDefault() {} }); await new Promise((r) => setTimeout(r, 50));
  const menu = walk(d.p.page.document.body, (n) => /\bmovemenu\b/.test(n.className ?? ''))[0];
  assert.ok(menu, 'no Move to menu'); assert.match(textOf(menu), /Ready: Needs repeat check/);
});

test('starting a drag puts away the quick look and stops a pending one', async (t) => {
  const d = await dragDesk(t);
  d.card().onmouseenter(); await d.card().ondragstart(dragEvent()); await new Promise((r) => setTimeout(r, 700));
  const pop = walk(d.p.page.document.body, (n) => /\bquickpop\b/.test(n.className ?? ''))[0];
  assert.equal(pop.hidden, true);
});

test('review: the board does not redraw under a drag, a drag that ends anywhere is cleared, and cards are focusable divs', async (t) => {
  const d = await dragDesk(t);
  assert.equal(d.card().tag, 'div'); assert.equal(d.card().tabIndex, 0); assert.equal(d.card().role, 'button');
  await d.card().ondragstart(dragEvent()); await new Promise((r) => setTimeout(r, 50));
  await d.p.page.load();
  assert.match(d.col('building').className, /nodrop/);
  d.p.page.endDrag(); await d.p.page.load();
  assert.equal(d.cols().filter((c) => /nodrop/.test(c.className)).length, 0);
});

test('review: a refused drop shows the store\'s short reason', async (t) => {
  const d = await dragDesk(t);
  d.store.update('T-0001', { prompt: 'p', fields: { repeatCheck: 'clear' } }, 'manager'); await d.p.page.load();
  await d.card().ondragstart(dragEvent()); await new Promise((r) => setTimeout(r, 50));
  d.store.update('T-0001', { fields: { repeatCheck: 'later' } }, 'manager');               // the ticket changed since the drag started
  await d.col('ready').ondrop(dragEvent()); await new Promise((r) => setTimeout(r, 80));
  const toast = walk(d.p.page.document.body, (n) => /\btoast\b/.test(n.className ?? ''))[0];
  assert.equal(toast.textContent, 'Needs repeat check');
});

test('the activity view shows one block per open feature thread, a Done list, and rows open the side panel', async (t) => {
  const store = openStore(':memory:', CONFIG);
  store.createTicket({ version: 'V', category: 'C', feature: 'Board', name: 'Chips', ownerWords: 'make chips\nmore', fields: { asks: [{ n: 1, item: 'Counts on chips', who: 'agent', state: 'doing', note: '' }] } }, 'owner');
  store.createTicket({ version: 'V', category: 'C', feature: 'QServer move', name: 'Move it', ownerWords: 'move the server' }, 'owner');
  const old = store.createTicket({ version: 'V', category: 'C', feature: 'Accounts', name: 'Done one', ownerWords: 'old ask' }, 'owner');
  store.move(old.key, 'duplicate', 'manager', { duplicateOf: 'T-0001' });
  const p = await runPage(t, createDeskServer(store));
  await p.byId.get('actBtn').onclick(); await new Promise((r) => setTimeout(r, 80));
  const body = p.byId.get('dlgBody');
  const blocks = walk(body, (n) => /\bthread\b/.test(n.className ?? ''));
  assert.deepEqual(blocks.map((b) => /Board|QServer move/.exec(textOf(b))?.[0]), ['QServer move', 'Board']);
  assert.match(textOf(blocks[1]), /T-0001\.1.*Counts on chips/);
  const done = walk(body, (n) => /\bdonelist\b/.test(n.className ?? ''))[0];
  assert.match(textOf(done), /Accounts.*T-0003/);
  const row = walk(blocks[1], (n) => n.dataset?.key === 'T-0001')[0];
  await row.onclick(); await new Promise((r) => setTimeout(r, 80));
  const panel = walk(p.page.document.body, (n) => /\bpanel\b/.test(n.className ?? ''))[0];
  assert.match(panel.className, /open/); assert.match(textOf(panel), /Chips/);
});

test('activity review: unfolding a Done thread redraws only the threads, without asking the machine for its sessions again', async (t) => {
  const store = openStore(':memory:', CONFIG);
  const a = store.createTicket({ version: 'V', category: 'C', feature: 'Accounts', name: 'Old', ownerWords: 'old' }, 'owner');
  store.createTicket({ version: 'V', category: 'C', feature: 'Board', name: 'New', ownerWords: 'new' }, 'owner');
  store.move(a.key, 'duplicate', 'manager', { duplicateOf: 'T-0002' });
  const p = await runPage(t, createDeskServer(store));
  await p.byId.get('actBtn').onclick(); await new Promise((r) => setTimeout(r, 80));
  const before = p.sent.filter(([path]) => path === '/api/activity').length;
  const btn = walk(p.byId.get('dlgBody'), (n) => /Accounts \(T-0001\)/.test(n.textContent ?? ''))[0];
  await btn.onclick(); await new Promise((r) => setTimeout(r, 50));
  assert.equal(p.sent.filter(([path]) => path === '/api/activity').length, before);
  assert.ok(walk(p.byId.get('dlgBody'), (n) => /\bthread\b/.test(n.className ?? '') && /closed/.test(n.className)).length === 1);
});

test('round 10: the activity refresh never redraws over a New ticket form opened after it', async (t) => {
  const store = openStore(':memory:', CONFIG); store.createTicket({ version: 'V', category: 'C', feature: 'Board', name: 'One', ownerWords: 'one' }, 'owner');
  const p = await runPage(t, createDeskServer(store));
  await p.byId.get('actBtn').onclick(); await new Promise((r) => setTimeout(r, 50));
  await p.byId.get('newBtn').onclick(); await new Promise((r) => setTimeout(r, 20));
  const form = walk(p.byId.get('dlgBody'), (n) => n.tag === 'form')[0]; assert.ok(form, 'no New ticket form');
  p.byId.get('dlg').open = true;
  await p.page.refreshActivity(); await new Promise((r) => setTimeout(r, 50));
  assert.equal(walk(p.byId.get('dlgBody'), (n) => n.tag === 'form')[0], form);
});

test('round 10 review: the activity refresh updates the sessions too, and a slow Activity never draws over a form opened meanwhile', async (t) => {
  const store = openStore(':memory:', CONFIG); store.createTicket({ version: 'V', category: 'C', feature: 'Board', name: 'One', ownerWords: 'one' }, 'owner');
  const p = await runPage(t, createDeskServer(store), { slowActivity: 200 });
  await p.byId.get('actBtn').onclick(); await new Promise((r) => setTimeout(r, 20));
  p.byId.get('dlg').open = true; const n = p.sent.filter(([x]) => x === '/api/activity').length;
  await p.page.refreshActivity();
  assert.equal(p.sent.filter(([x]) => x === '/api/activity').length, n + 1);
  const slow = p.byId.get('actBtn').onclick(); await p.byId.get('newBtn').onclick(); await slow;
  assert.ok(walk(p.byId.get('dlgBody'), (x) => x.tag === 'form')[0], 'the form was drawn over');
});

// One row per filter group: label, All, None, then the chips; chips wrap only when the panel is narrow.
const rule = (css, sel) => { const m = css.match(new RegExp('(?:^|\\})\\s*' + sel.replace(/[.]/g, '\\.') + '\\s*\\{([^}]*)\\}', 'm')); return m ? m[1] : ''; };
test('every filter group is one wrapping row: head (label, All, None) then the chips, with no cap that hides chips', async (t) => {
  const store = openStore(':memory:', CONFIG);
  store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'One', repo: 'AC_ERP' }, 'owner');
  const p = await runPage(t, createDeskServer(store));
  const groups = walk(p.byId.get('filters'), (n) => n.className === 'fsec');
  assert.ok(groups.length >= 5);
  for (const g of groups) {
    assert.deepEqual(g.kids.map((k) => k.className), ['fhead', 'fchips']);
    assert.deepEqual(walk(g.kids[0], (n) => n.tagName === 'BUTTON' || n.className === 'link').map((n) => n.textContent), ['All', 'None']);
  }
  const css = readFileSync(join(PUBLIC, 'board.css'), 'utf8');
  const sec = rule(css, '.fsec'); const chips = rule(css, '.fchips'); const label = rule(css, '.fhead b');
  assert.match(sec, /display:flex/); assert.match(sec, /flex-wrap:wrap/); assert.doesNotMatch(sec, /flex-direction:column/);
  assert.match(chips, /flex-wrap:wrap/); assert.match(chips, /flex:1 1/); assert.doesNotMatch(chips, /max-height|overflow/);
  assert.doesNotMatch(label, /flex:1(?!\s*\d)/, 'the label must not stretch and push All/None apart');
  assert.doesNotMatch(css, /\.fchip\s*\{[^}]*display:block/);
});

test('every text size on the board page is driven by the one --fs-bump token', () => {
  // Delta 2026-12-30 (T-0396): the two new files of the roomy card are read too
  for (const f of ['index.html', 'board.css', 'overlay.js', 'panel.js', 'filters.js', 'dual.css', 'dual.js', 'flow.css', 'flow.js', 'activity.js', 'cards.js', 'flowexport.js', 'board-card.js', 'board-move.js']) {
    const src = readFileSync(join(PUBLIC, f), 'utf8');
    if (f === 'index.html') assert.match(src, /:root\{[^}]*--fs-bump:2px/);
    const raw = [...src.matchAll(/font(?:-size)?\s*:\s*([^;}'"]+)/g)].map((m) => m[1].trim()).filter((v) => /^[\d.]+(px|em|rem)\b/.test(v));
    assert.deepEqual(raw, [], `${f} has a text size not driven by --fs-bump`);
  }
});

// T-0007 and T-0034: the page is two cards, Board and Activity; the board's own script hands its parts to cards.js.
test('the page loads the card styles and the cards module, and hands the board to it once the first board is in', async (t) => {
  assert.match(HTML, /<link rel="stylesheet" href="\/dual\.css">/); assert.match(HTML, /<link rel="stylesheet" href="\/flow\.css">/);
  assert.match(HTML, /<script type="module">[\s\S]*import \{ wireCards \} from '\/cards\.js'/);
  // Δ 2026-12-06 (T-0099): the conditional GET loads as a plain script before the board's own script uses it.
  assert.match(HTML, /<script src="\/condget\.js"><\/script>[\s\S]*<script>[\s\S]*DeskCondGet\.create/);
  assert.match(HTML, /<div id="cards"/);
  const store = openStore(':memory:', { ...CONFIG, dual: { focused: 0.85 } }); store.createTicket({ version: 'V', category: 'C', feature: 'Board', name: 'One', ownerWords: 'one' }, 'owner');
  const p = await runPage(t, createDeskServer(store));
  const B = p.page.DeskBoard; await B.ready;
  assert.equal(B.card.config().dual.focused, 0.85);
  assert.equal(B.card.parts.length, 2); assert.equal(B.card.parts[0], p.byId.get('filters')); assert.equal(B.card.parts[1], p.byId.get('boardMain'));
  assert.equal(B.card.cols.map((c) => c[0]).slice(0, 2).join(), 'inbox,ready');
  assert.equal(B.card.tickets().length, 1); assert.equal(B.card.viewer(), 'owner'); assert.equal(B.card.busy(), false);
  p.byId.get('dlg').open = true; assert.equal(B.card.busy(), true, 'a dialog keeps the bracket keys off the cards');
  assert.equal((await B.get('/api/flow')).nodes.length, 0);
});

test('the old Activity dialog is now the Threads view; the Activity card holds the live flow', () => {
  assert.match(HTML, /<button id="actBtn"[^>]*>Threads<\/button>/);
});

// T-0033: the New ticket form is a prompt first; everything else waits under More options, all optional.
const formParts = (p) => {
  const body = p.byId.get('dlgBody'); const form = walk(body, (n) => n.tag === 'form')[0];
  return { body, form, prompt: walk(form, (n) => n.dataset?.role === 'prompt')[0], more: walk(form, (n) => n.tag === 'details')[0],
    pick: (kind) => walk(form, (n) => n.tag === 'select' && n.dataset?.pick === kind)[0], made: (kind) => walk(form, (n) => n.tag === 'input' && n.dataset?.made === kind)[0] };
};
test('T-0033: the form opens on one big prompt, autofocused, with More options collapsed; the prompt alone files the ticket', async (t) => {
  const store = openStore(':memory:', CONFIG); store.createTicket({ version: 'Dev setup', category: 'Dev Desk', feature: 'Board', name: 'One', repo: 'dev-desk' }, 'owner');
  const p = await runPage(t, createDeskServer(store));
  await p.byId.get('newBtn').onclick();
  const f = formParts(p);
  assert.equal(f.form.kids[0], f.prompt, 'the prompt is the first field');
  assert.deepEqual([f.prompt.tag, f.prompt.required, f.prompt.autofocus], ['textarea', true, true]);
  assert.ok(f.prompt.rows >= 6, 'a big box');
  assert.equal(f.more.open, false); assert.match(textOf(f.more), /More options/);
  assert.equal(walk(f.form, (n) => n.required === true).length, 1, 'only the prompt is required');
  for (const k of ['version', 'category', 'feature', 'repo']) assert.ok(f.pick(k), `no ${k} dropdown`);
  f.prompt.value = 'Make the ticket form simpler\nprompt first';
  await f.form.onsubmit({ preventDefault() {} }); await new Promise((r) => setTimeout(r, 50));
  const made = store.get('T-0002');
  assert.deepEqual([made.name, made.ownerWords, made.version, made.repo, made.receivedVia], ['Make the ticket form simpler', 'Make the ticket form simpler\nprompt first', '', null, 'board']);
});

test('T-0033: mod+Enter in the prompt files the ticket; plain Enter does not', async (t) => {
  const store = openStore(':memory:', CONFIG);
  const p = await runPage(t, createDeskServer(store));
  await p.byId.get('newBtn').onclick(); const f = formParts(p);
  f.prompt.value = 'Quick ask';
  await f.prompt.onkeydown({ key: 'Enter', preventDefault() {} }); await new Promise((r) => setTimeout(r, 50));
  assert.equal(store.list().length, 0);
  let prevented = false;
  await f.prompt.onkeydown({ key: 'Enter', metaKey: true, preventDefault() { prevented = true; } }); await new Promise((r) => setTimeout(r, 50));
  assert.equal(prevented, true); assert.deepEqual(store.list().map((x) => x.name), ['Quick ask']);
  await p.byId.get('newBtn').onclick(); const g = formParts(p); g.prompt.value = 'Second';
  await g.prompt.onkeydown({ key: 'Enter', ctrlKey: true, preventDefault() {} }); await new Promise((r) => setTimeout(r, 50));
  assert.equal(store.list().length, 2);
});

test('T-0033: version, repo, category and feature are dropdowns of existing values with Create new last; a new value shows in the next form', async (t) => {
  const store = openStore(':memory:', CONFIG);
  store.createTicket({ version: 'Dev setup', category: 'Dev Desk', feature: 'Board', name: 'One', repo: 'dev-desk' }, 'owner');
  store.createTicket({ ownerWords: 'not set yet' }, 'owner');                                     // its empty levels are never offered
  const p = await runPage(t, createDeskServer(store));
  await p.byId.get('newBtn').onclick(); let f = formParts(p);
  const labels = (s) => s.kids.map((o) => o.textContent);
  assert.deepEqual(labels(f.pick('version')), ['Not set: the manager picks', 'Dev setup', 'Create new...']);
  assert.deepEqual(labels(f.pick('repo')), ['Not set: the manager picks', 'dev-desk', 'Create new...']);
  assert.equal(f.made('version').hidden, true, 'no free text until Create new is picked');
  f.pick('version').value = '__new'; f.pick('version').onchange();
  assert.equal(f.made('version').hidden, false);
  f.made('version').value = 'Release 2026-12';
  f.pick('category').value = 'Dev Desk';
  f.prompt.value = 'Ask with a new version';
  await f.form.onsubmit({ preventDefault() {} }); await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual([store.get('T-0003').version, store.get('T-0003').category, store.get('T-0003').feature], ['Release 2026-12', 'Dev Desk', '']);
  await p.byId.get('newBtn').onclick(); f = formParts(p);
  assert.deepEqual(labels(f.pick('version')), ['Not set: the manager picks', 'Dev setup', 'Release 2026-12', 'Create new...']);
});

test('T-0033: More options remembers open or closed per viewer', async (t) => {
  const store = openStore(':memory:', CONFIG);
  const p = await runPage(t, createDeskServer(store)); const saved = new Map();
  p.page.localStorage = { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, String(v)) };
  await p.byId.get('newBtn').onclick(); let f = formParts(p);
  assert.equal(f.more.open, false);
  f.more.open = true; f.more.ontoggle();
  await p.byId.get('newBtn').onclick(); f = formParts(p);
  assert.equal(f.more.open, true);
  assert.deepEqual([...saved.keys()].filter((k) => k.includes('more')), ['desk-newmore:owner']);
});

test('T-0033: the side panel shows an auto badge on fields the manager filled, the card shows none; an owner edit takes it off', async (t) => {
  const store = openStore(':memory:', { ...CONFIG });
  const made = store.createTicket({ ownerWords: 'Simpler form' }, 'owner');
  store.autofill(made.key, { repo: 'dev-desk', feature: 'Board' }, 'manager');
  const p = await runPage(t, createDeskServer(store));
  const card = walk(p.byId.get('board'), (n) => /\bcard\b/.test(n.className ?? ''))[0];
  const badges = (n) => walk(n, (x) => /\babadge\b/.test(x.className ?? '')).map((x) => x.dataset.field);
  assert.deepEqual(badges(card), []); assert.doesNotMatch(textOf(card), /auto|not set/);
  await card.onclick(); await new Promise((r) => setTimeout(r, 50));
  const panel = walk(p.page.document.body, (n) => /\bpanel\b/.test(n.className ?? ''))[0];
  assert.deepEqual(badges(panel).sort(), ['feature', 'name', 'repo']); assert.match(textOf(panel), /auto/); assert.match(textOf(panel), /not set/i);
  store.update(made.key, { repo: 'qserver' }, 'owner'); await p.page.load();
  const again = walk(p.byId.get('board'), (n) => /\bcard\b/.test(n.className ?? ''))[0]; await p.page.openTicket(made.key); await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(badges(again), []); assert.deepEqual(badges(panel).sort(), ['feature', 'name']);
});

test('T-0033 adversarial: a double press of File ticket (or two Ctrl+Enter) files one ticket', async (t) => {
  const store = openStore(':memory:', CONFIG);
  const p = await runPage(t, createDeskServer(store), { slowTicket: 0 });
  await p.byId.get('newBtn').onclick(); const f = formParts(p); f.prompt.value = 'Once only';
  await Promise.all([f.form.onsubmit({ preventDefault() {} }), f.prompt.onkeydown({ key: 'Enter', ctrlKey: true, preventDefault() {} })]);
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(store.list().length, 1);
});

// Δ 2026-12-15 (T-0124 R1): a person picked after a refusal is stored, so the next load sends it and is not refused again.
test('a first visit and a stale stored name both save the picked person, so the next load is not refused', async (t) => {
  const first = await runPage(t, createDeskServer(openStore(':memory:', CONFIG)));
  const SAVED = [['desk-user-auto', '1'], ['desk-user', 'owner']]; assert.deepEqual(first.saved, SAVED); // 2027-01-01 (T-0429): a name that the page took by itself is marked, so that it counts no time
  const stale = await runPage(t, createDeskServer(openStore(':memory:', CONFIG)), { stored: 'gone' });
  assert.deepEqual(stale.saved, SAVED);
});
