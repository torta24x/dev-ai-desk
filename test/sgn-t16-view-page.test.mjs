// SGN-T16 [sev:high] Dev Desk T-0269, phase 2: the page of a view user, and the page while the sign-in is off.
// Owner words (25 Dec, verbatim): "One is a view user who cannot make any change"
// Written by PAGE, taken into test/ by GATE (SEAMS.md G10). ROOT = this checkout, or a copy named by DESK_ROOT (planted faults).
// s1 off: no `viewer` in the board answer = /viewer.js is never asked for (C9) · s2 on: asked once by import(), the mark is set and taken off again
// s3 Sign out is a JSON request (C10) · s4 the page names viewer.js in no other way; the marks · s5 a view user's page sends no private read
// s7 no drag and no move menu for a view user · s8 the ticket drawer is read only · s9 Refresh on Machines carries the mark
// s6 panes.js: a view user's sizes stay in the browser, nothing goes to /api/layout; an admin's are sent
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.env.DESK_ROOT ?? join(import.meta.dirname, '..');
const from = (p) => import(pathToFileURL(join(ROOT, p)).href);
const PUBLIC = join(ROOT, 'public');
const HTML = readFileSync(join(PUBLIC, 'index.html'), 'utf8');
const SCRIPT = /<script>([\s\S]*?)<\/script>/.exec(HTML)[1];
const MODULES = [...HTML.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
const CONFIG = { users: ['owner1', 'viewer1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {} };
const { openStore } = await from('src/store.mjs');
const { createDeskServer } = await from('src/server.mjs');

function node(tag) {
  const attrs = new Map();
  const own = { tag, value: '', options: [], open: false, textContent: '', kids: [], dataset: {}, style: {}, className: '', attrs,
    setAttribute: (k, v) => attrs.set(k, String(v)), getAttribute: (k) => attrs.get(k) ?? null, removeAttribute: (k) => attrs.delete(k),
    replaceChildren(...k) { own.kids.splice(0, own.kids.length, ...k); if (tag === 'select') { own.options = k; own.value = k[0]?.value ?? ''; } },
    append(...k) { own.kids.push(...k); } };
  own.children = own.kids;
  return new Proxy(own, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => ((t[k] = v), true) });
}
// The page's plain script on a real local desk (sign-in off). `viewer` = what the wired server will put in the board answer.
async function runPage(t, { viewer = null } = {}) {
  const store = openStore(':memory:', CONFIG); store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'made up ticket', repo: 'R' }, 'owner1'); const server = createDeskServer(store); await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`; const sent = []; const asked = []; const byId = new Map(); const location = { href: '/' }; const html = node('html');
  const page = { location, console, setInterval: () => 0, setTimeout, clearTimeout, localStorage: { getItem: (k) => (k === 'desk-user' ? 'owner1' : null), setItem: () => {} },
    fetch: async (path, opts = {}) => { sent.push({ path, method: opts.method ?? 'GET', headers: opts.headers ?? {}, body: opts.body });
      if (path === '/logout') return new Response('{"ok":true}', { status: 200 });
      const r = await fetch(base + path, opts); if (path !== '/api/board' || !viewer || !r.ok) return r;
      return new Response(JSON.stringify({ ...(await r.json()), me: viewer.name, viewer }), { status: 200, headers: { 'content-type': 'application/json' } }); },
    document: { documentElement: html, head: node('head'), createElement: (tag) => node(tag), body: node('body'), addEventListener: () => {},
      getElementById: (id) => byId.get(id) ?? byId.set(id, node(id === 'me' ? 'select' : 'div')).get(id) } };
  byId.set('me', node('select')); byId.set('meBox', node('label')); byId.get('me').parentNode = byId.get('meBox'); // the label around the picker, as in the page
  vm.createContext(page);
  for (const f of ['filters.js', 'overlay.js', 'panel.js', 'condget.js']) vm.runInContext(readFileSync(join(PUBLIC, f), 'utf8'), page);
  // a vm script cannot run import() without a node flag: the test puts its own loader at that one call (s4 holds that the page has exactly one)
  page.__import = (name) => { asked.push(name); return from(join('public', name)); }; vm.runInContext(SCRIPT.replace("import('/viewer.js')", "__import('/viewer.js')"), page);
  for (let i = 0; !byId.get('count')?.textContent; i++) { if (i === 150) throw new Error('no board on the page'); await new Promise((r) => setTimeout(r, 20)); }
  await new Promise((r) => setTimeout(r, 60));
  return { sent, asked, byId, html, page, location };
}

test('SGN-T16 s1 off: the board answer has no viewer, and the page never asks for /viewer.js', async (t) => {
  const p = await runPage(t);
  assert.deepEqual(p.asked, [], 'a file the server may not serve'); assert.equal(p.html.attrs.size, 0); assert.notEqual(p.byId.get('me').disabled, true, 'the picker stays'); assert.notEqual(p.byId.get('meBox')?.hidden, true, 'and is shown');
  assert.ok(p.sent.every((c) => !/viewer/.test(c.path)));
});

test('SGN-T16 s2 on: /viewer.js comes by import() only; a view user gets the mark, an admin does not', async (t) => {
  const v = await runPage(t, { viewer: { name: 'viewer1', kind: 'view', guest: true } });
  assert.deepEqual([...new Set(v.asked)], ['/viewer.js']); assert.equal(v.html.attrs.get('data-viewer'), 'view'); assert.equal(v.page.DeskBoard.card.isView(), true);
  // r4: "disabled" was read as "no picker", but a disabled picker is still on the screen. What hides it is the hidden mark on its label.
  assert.equal(v.byId.get('meBox').hidden, true, 'the "I am" label and picker are hidden'); assert.equal(v.byId.get('outBtn').hidden, false, 'Sign out shown'); assert.equal(v.byId.get('outBtn').title, 'viewer1', 'the name is on Sign out');
  assert.match(HTML, /<label>I am <select id="me"><\/select><\/label>/, 'the label holds the picker, so both go'); assert.match(readFileSync(join(PUBLIC, 'ui.css'), 'utf8'), /^\[hidden\]\{display:none!important\}/m, 'no style rule of the header beats the hidden mark');
  assert.ok(v.sent.every((c) => c.path !== '/api/people'));
  const a = await runPage(t, { viewer: { name: 'owner1', kind: 'admin', guest: false } });
  assert.deepEqual([...new Set(a.asked)], ['/viewer.js']); assert.equal(a.html.attrs.size, 0); assert.equal(a.page.DeskBoard.card.isView(), false); assert.equal(a.byId.get('meBox').hidden, true, 'hidden for the admin too'); assert.equal(a.byId.get('outBtn').title, 'owner1');
});

test('SGN-T16 s3 Sign out sends JSON, so the own-page test lets it through', async (t) => {
  const p = await runPage(t, { viewer: { name: 'owner1', kind: 'admin', guest: false } });
  await p.byId.get('outBtn').onclick(); const out = p.sent.find((c) => c.path === '/logout');
  assert.equal(out.method, 'POST'); assert.equal(out.headers['content-type'], 'application/json'); assert.equal(out.body, '{}'); assert.equal(p.location.href, '/login');
});

test('SGN-T16 s4 the page names viewer.js once, inside import(); the change marks are on the page', () => {
  assert.equal(HTML.split('viewer.js').length - 1, 1); assert.match(HTML, /import\('\/viewer\.js'\)/);
  assert.doesNotMatch(HTML, /import\s[^(\n]*viewer\.js|src="[^"]*viewer\.js/);
  assert.match(HTML, /<button[^>]*id="newBtn"[^>]*data-change/); assert.match(HTML, /<span[^>]*id="flowSw"[^>]*data-change/);
});

test('SGN-T16 s5 a view user: the page sends no private read (prompts, docs, chat, accounts, handover, usage); off and admin: all are sent', async (t) => {
  const { closedTo } = await from('public/viewer.js'); const view = { name: 'viewer1', kind: 'view', guest: true };
  const closed = ['/api/prompts', '/api/prompts/P-0001', '/api/docs?peek=1', '/api/docs/file?id=1', '/api/chat/sessions?x=1', '/api/accounts', '/api/accounts/live', '/api/handover', '/api/usage', '/api/limits', '/api/system/usage', '/api/auto-move', '/api/people', '/api/view-projects', '/api/system', '/api/pipeline', '/api/branches', '/api/branches?peek=1', '/api/ci/runs']; // the last five: 1 Jan 2027, the owner's four pages of a view user
  const open = ['/api/board', '/api/flow/usage', '/api/activity', '/api/layout', '/api/chainflow', '/api/tickets/T-0001', '/api/usagex', '/api/docsmap', '/api/reports'];
  for (const p of closed) { assert.equal(closedTo(view, p), true, p); for (const v of [undefined, null, { name: 'owner1', kind: 'admin', guest: false }]) assert.equal(closedTo(v, p), false, `${p} for ${v?.kind}`); }
  for (const p of open) assert.equal(closedTo(view, p), false, p);
  const v = await runPage(t, { viewer: view }); assert.equal(v.page.DeskBoard.closed('/api/prompts'), true); assert.equal(v.page.DeskBoard.closed('/api/board'), false);
  const a = await runPage(t, { viewer: { name: 'owner1', kind: 'admin', guest: false } }); assert.equal(a.page.DeskBoard.closed('/api/prompts'), false);
  const off = await runPage(t); assert.equal(off.page.DeskBoard.closed, undefined, 'off: the page has no such function');
  // the one function that the private parts of the page call the desk with: it asks first, and answers as the server would
  const api = /const deskApi = async \(method, path, body\) => \{\n([^\n]*)\n\s*const res = await fetch\(/.exec(MODULES); assert.ok(api, 'deskApi: one line before its fetch');
  const sent = []; const deskApi = new Function('B', 'fetch', `return async (method, path, body) => {\n${api[1]}\n sent(path); return {}; }`.replace('sent(path)', 'fetch(path)'));
  t.after(() => { delete globalThis.DeskBoard; }); globalThis.DeskBoard = { closed: (p) => closedTo(view, p) }; const call = deskApi(undefined, (p) => sent.push(p)); // the line names no variable of the page: CHT-T16 s14 runs it alone
  await assert.rejects(call('GET', '/api/prompts'), (e) => e.code === 'view_only' && e.status === 403 && e.message === 'a view user cannot do this'); await call('GET', '/api/board'); assert.deepEqual(sent, ['/api/board']);
  delete globalThis.DeskBoard; await deskApi(undefined, (p) => sent.push(p))('GET', '/api/prompts'); assert.deepEqual(sent, ['/api/board', '/api/prompts'], 'off, and no board object at all: sent as today');
  for (const part of ['mountPrompt', 'mountDocs', 'mountChat', 'mountSysUsage', 'mountUsage', 'mountHandover']) assert.match(MODULES, new RegExp(`${part}\\(\\{[^\\n]*api: deskApi`), `${part} calls the desk through deskApi`);
  assert.match(MODULES, /for \(const s of \[sysPage\.slots\.usage, sysPage\.slots\.tokens\]\) s\.setAttribute\('data-private', ''\);/);
});

test('SGN-T16 s6 panes.js: with the view mark no size goes to /api/layout and it stays in the browser; without the mark it is sent', async (t) => {
  const { openPage, copyOf, wait, until } = await from('test/fixtures/win-page.mjs');
  const widen = (p) => p.key(p.handles('[data-pane="drawer"]')[0], 'ArrowRight');
  const p = await openPage(t); const n = p.desk.calls.length; p.doc.documentElement.setAttribute('data-viewer', 'view');
  await widen(p); await wait(700); p.win.dispatchEvent({ type: 'focus' }); await wait(100);
  assert.equal(p.desk.calls.length, n, 'a view user: no read, no write'); assert.equal(p.pane('drawer'), '576px', 'the size is shown'); assert.equal(copyOf(p.storage).pending.desk.drawer, 576, 'and kept in this browser');
  p.destroy(); const q = await openPage(t, { desk: p.desk, storage: p.storage, mount: false }); // the next visit, still a view user
  q.doc.documentElement.setAttribute('data-viewer', 'view'); q.open(); await wait(100); assert.equal(q.pane('drawer'), '576px'); assert.equal(p.desk.calls.length, n);
  q.doc.documentElement.removeAttribute('data-viewer'); q.win.dispatchEvent({ type: 'focus' }); await until(() => p.desk.posts().length, 'an admin: sent');
  assert.deepEqual(p.desk.posts()[0], { tab: 'desk', set: { drawer: 576 } });
});

const walk = (n, pred, out = []) => { if (!n) return out; if (pred(n)) out.push(n); for (const c of n.kids ?? n.children ?? []) if (c && typeof c === 'object') walk(c, pred, out); return out; };
const cardOf = (p) => walk(p.byId.get('board'), (n) => /\bcard\b/.test(n.className ?? ''))[0];
const dragEvent = (seen) => ({ preventDefault() { seen.stopped = true; }, dataTransfer: { setData() { seen.data = true; }, getData: () => '', effectAllowed: '', dropEffect: '' } });

test('SGN-T16 s7 a view user: a card is not draggable, a drag start and the M key ask the desk nothing; off and admin: as before', async (t) => {
  const moves = (p) => p.sent.filter((c) => /\/moves$/.test(c.path)).length;
  const v = await runPage(t, { viewer: { name: 'viewer1', kind: 'view', guest: true } }); const card = cardOf(v); assert.ok(card, 'a card on the board'); assert.equal(card.draggable, false);
  const seen = {}; await card.ondragstart(dragEvent(seen)); await card.onkeydown({ key: 'm', preventDefault() {} }); await new Promise((r) => setTimeout(r, 60));
  assert.equal(moves(v), 0, 'no question to the desk'); assert.equal(seen.stopped, true, 'the drag is stopped'); assert.equal(seen.data, undefined);
  for (const viewer of [null, { name: 'owner1', kind: 'admin', guest: false }]) { const p = await runPage(t, { viewer }); const c = cardOf(p); assert.equal(c.draggable, true);
    const s = {}; await c.ondragstart(dragEvent(s)); await new Promise((r) => setTimeout(r, 60)); assert.equal(moves(p), 1, `${viewer?.kind ?? 'off'}: the drag asks for the moves`); assert.equal(s.data, true);
    await c.onkeydown({ key: 'm', preventDefault() {} }); await new Promise((r) => setTimeout(r, 60)); assert.equal(moves(p), 2, 'and so does M'); }
});

test('SGN-T16 s8 a view user: the ticket drawer has no field to edit, no move from the status, asks that cannot be typed in; off: as before', async (t) => {
  // the drawer runs on the small DOM of test/panel.test.mjs, copied here
  const dom = () => { const make = (tag) => { const n = { tagName: tag.toUpperCase(), children: [], parent: null, dataset: {}, style: {}, className: '', value: '', hidden: false, disabled: false, own: {},
    append(...kids) { for (const k of kids) { if (k === '' || k == null) continue; const c = typeof k === 'object' ? k : { textContent: String(k), children: [], parent: null }; c.parent = n; n.children.push(c); } },
    replaceChildren(...kids) { n.children = []; n.append(...kids); }, remove() {}, contains: () => false, addEventListener(type, fn) { (n.own[type] ??= []).push(fn); }, focus() {}, select() {}, setAttribute(k, v) { n[k] = v; }, getAttribute(k) { return n[k]; },
    get textContent() { return n.children.map((c) => c.textContent).join(''); }, set textContent(v) { n.children = []; if (v !== '' && v != null) n.append(String(v)); } }; return n; };
    return { createElement: make, body: make('body'), addEventListener() {} }; };
  const TICKET = { key: 'T-0007', name: 'made up', status: 'review', priority: 'normal', version: 'R1', category: 'C', feature: 'F', repo: 'R', agent: 'agent1', model: 'm', branch: 'b', finalBranch: null, ownerWords: 'w', prompt: 'p', acceptance: 'a',
    fields: { asks: [{ n: 1, item: 'one', who: 'agent', state: 'next', note: '' }] }, claims: [], history: [] };
  const open = (readOnly) => { const document = dom(); const box = { document, confirm: () => false }; const calls = [];
    for (const f of ['overlay.js', 'panel.js']) vm.runInNewContext(readFileSync(join(PUBLIC, f), 'utf8'), box);
    const p = box.DeskPanel.create({ document, api: async (...a) => { calls.push(a); return TICKET; }, moves: { review: ['building'] }, isOwner: () => false, ...(readOnly === undefined ? {} : { readOnly }) }); p.open(TICKET);
    const all = (pred) => walk(p.el, pred); return { p, calls, all, box: box }; };
  const v = open(() => true);
  assert.equal(v.all((n) => n.dataset?.editable === 'yes').length, 0, 'no field to edit'); assert.ok(v.all((n) => n.dataset?.editable === 'no').length > 5);
  assert.equal(v.all((n) => n.dataset?.role === 'value' && (n.tagName === 'BUTTON' || n.onclick)).length, 0); assert.ok(v.all((n) => n.dataset?.role === 'value').every((n) => n.title !== 'Click to edit'));
  const pill = v.all((n) => n.dataset?.role === 'status')[0]; assert.equal(pill.onclick, undefined, 'the status opens no move menu'); assert.equal(pill.title, '');
  const typed = v.all((n) => n.dataset?.ask); assert.equal(typed.length, 4); assert.ok(typed.every((n) => n.disabled === true), 'asks are read only');
  const add = v.all((n) => n.dataset?.part === 'new-item')[0]; assert.equal(add.parent.dataset.change, '', 'the Add ask row carries data-change');
  for (const o of [open(undefined), open(() => false)]) { // off, and an admin
    assert.ok(o.all((n) => n.dataset?.editable === 'yes').length > 5); const pl = o.all((n) => n.dataset?.role === 'status')[0]; assert.equal(typeof pl.onclick, 'function'); assert.equal(pl.title, 'Move this ticket');
    assert.ok(o.all((n) => n.dataset?.ask).every((n) => n.disabled === false)); }
  assert.match(SCRIPT, /DeskPanel\.create\(\{[^\n]*readOnly: viewOnly/, 'the page hands the kind to the drawer');
});

test('SGN-T16 s9 Refresh on a machine carries data-change, so a view user does not see it', async () => {
  const src = readFileSync(join(PUBLIC, 'system.js'), 'utf8'); assert.match(src, /const b = el\('button', 'sysrefresh', 'Refresh'\); b\.type = 'button'; b\.dataset\.change = '';/);
  const { applyViewer } = await from('public/viewer.js'); let css = ''; const doc = { documentElement: { setAttribute() {}, removeAttribute() {} }, getElementById: () => null, createElement: () => ({}), head: { append: (s) => { css = s.textContent; } } };
  applyViewer({ kind: 'view' }, doc); assert.match(css, /\[data-viewer="view"\] \[data-change\]/);
});
