// Helper of NAV-T5, T6 and T8 (T-0326): the real public/index.html, its own scripts and the real tabs.js, address.js, shell.js and flowswitch.js, on a made-up
// browser: the body of the file as nodes, an address bar with a history (nav-kit), a clock the test moves. The desk's answers and the pages
// inside the tabs (Branches, Docs, CI and so on) are made up here; each one keeps to CONTRACT-v2: open(parts), and address.set on a person's act.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { browserPage } from './bab-dom.mjs';
import { fakeWindow, settle as rest } from './nav-kit.mjs';

const file = (f) => readFileSync(new URL(`../../public/${f}`, import.meta.url), 'utf8');
const VOID = new Set(['link', 'meta', 'input', 'br', 'img']);
import * as viewerFile from '../../public/viewer.js';
// viewer.js, by its CSS. T-0449 C3: viewer.js exports its HIDDEN list; a tree without the export still has the list of before it (#depTab joins it: a view user gets Reports only of the Ship strip)
const VIEW_HIDES = viewerFile.HIDDEN ?? ['[data-change]', '[data-private]', '#accBtn', '#docsTab', '#promptTab', '#hoTab', '#usageTab', '#mtTab', '#mtBar', '#depTab'];

// The body of the page as nodes. The scripts are given back as text.
function grow(p, html) {
  const body = html.slice(html.indexOf('>', html.indexOf('<body')) + 1, html.lastIndexOf('</body>')); const scripts = []; let at = p.body;
  for (const m of body.matchAll(/<!--[\s\S]*?-->|<script([^>]*)>([\s\S]*?)<\/script>|<\/([\w-]+)>|<([\w-]+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/g)) {
    const [, sAttr, sText, close, tag, attrs, text] = m; if (sText !== undefined) { scripts.push({ attrs: sAttr, text: sText }); continue; }
    if (close) { if (at.tagName.toLowerCase() === close) at = at.parentNode; continue; } if (text !== undefined) { if (text.trim()) at.append(p.doc.createTextNode(text.replace(/\s+/g, ' '))); continue; } if (!tag) continue;
    const n = p.doc.createElement(tag); for (const [, k, v = ''] of (attrs ?? '').matchAll(/([\w-]+)(?:="([^"]*)")?/g)) n.setAttribute(k, v); at.append(n); if (!VOID.has(tag)) at = n;
  }
  return scripts;
}

// board: over the made-up answer of /api/board. on: the tabs that are there. ci: { probe: ms the first answer takes, on }. storage: what the browser kept.
// slowTicket, slowDeploy: ms that a ticket and an item of Deploy take to read.
// words: { 'T-9': 'unknown' } of the ticket panel. gone: branch and agent ids that are not there.
export async function openDesk(t, url = '/', { config = {}, viewer = null, storage = {}, on = {}, ciProbe = 0, words = {}, stay = false, gone = [], tickets = null, panelJs = false, late = 0, slowTicket = 0, slowDeploy = 0, modules: mods0 = null /* T-0425: the answer of GET /api/modules; none = 404 */, swap = {} /* T-0432 NH: other made-up scripts; null = none */, mutation = false /* T-0449: the real modules, run in the Node realm, read globalThis.MutationObserver: give them the made-up one */ } = {}) {
  const there = { branches: true, docs: true, handover: true, ci: true, ...on }; const p = browserPage({ width: 1920, height: 1080 }); const { doc, win, clock, fire } = p; const bar = fakeWindow(url); const w = {}; const kept = new Map(Object.entries({ 'desk-user': 'owner1', ...storage }));
  const list = tickets ?? [['T-7', 'inbox'], ['T-8', 'done'], ['T-9', 'building']].map(([key, status]) => ({ key, status, name: `Made up ${key}`, ownerWords: 'made up', fields: {}, version: 'V', category: 'C', feature: 'F', repo: 'alpha', priority: 'normal', createdAt: '2026-12-01T00:00:00Z' }));
  const asked = [], errors = [], calls = []; w.asked = asked; w.errors = errors; w.calls = calls; w.gone = gone; w.words = words; w.stay = stay; Object.assign(w, { slowTicket, slowDeploy });
  const boardOf = () => ({ tickets: list, levels: [], statuses: [], moves: {}, activity: { agentsRunning: w.agents ?? 3 }, me: null, config: { title: 'Made up desk', users: ['owner1', 'owner2', 'viewer1'], owners: ['owner1', 'owner2'], maxBuilding: 8, transitions: [], ...config }, ...(viewer ? { me: viewer, viewer: { name: viewer, kind: 'view', guest: true } } : {}) });
  const answers = { '/api/board': boardOf, '/api/pipeline': () => ({}), '/api/usage': () => ({ orgs: [] }), '/api/people': () => ({ users: ['owner1', 'owner2'] }), '/api/flow': () => ({ repos: [] }), '/api/chainflow': () => ({ flow: 'medium', canSwitch: true, pinned: false, mac: { flow: null } }), '/api/prompts': () => ({ enabled: true, threads: [] }), '/api/activity': () => ({ summary: { agentsRunning: 0, sessions: 0, total: 0, cacheRead: 0, byRepo: {}, byModel: {} }, sessions: [] }), '/api/keepers': () => ({ rows: [] }) /* T-0432 NH */ };
  if (mods0) answers['/api/modules'] = () => mods0;
  const fetch = async (path, o = {}) => { asked.push(`${o.method ?? 'GET'} ${path}`); const key = path.split('?')[0]; const make = answers[key]; const status = make ? 200 : 404; const body = make ? make() : { error: 'not_found', message: 'not found' }; return { ok: status === 200, status, headers: { get: () => null }, json: async () => structuredClone(body), text: async () => JSON.stringify(body) }; };

  // ---- the window: nodes of bab-dom, the address bar of nav-kit ----
  const scripts = grow(p, file('index.html')); const $ = (id) => doc.getElementById(id);
  const select = (n) => { let set = null; Object.defineProperty(n, 'value', { configurable: true, get: () => set ?? n.kids[0]?.value ?? '', set: (v) => { set = v; } }); const was = n.replaceChildren; n.replaceChildren = (...k) => { set = null; was.apply(n, k); }; return n; }; select($('me'));
  const made0 = doc.createElement; Object.defineProperty(doc, 'createElement', { value: (tag) => { const n = made0(tag); return tag === 'select' ? select(n) : n; } }); Object.defineProperty(doc, 'defaultView', { value: win }); Object.defineProperty(doc, 'visibilityState', { value: 'visible' }); Object.defineProperty(doc, 'head', { value: doc.createElement('head') }); Object.defineProperty(doc, 'hasFocus', { value: () => true });
  const dlg = $('dlg'); Object.assign(dlg, { showModal() { dlg.open = true; }, close() { if (!dlg.open) return; dlg.open = false; fire(dlg, 'close'); } });
  for (const h of [[$('cards'), [24, 52, 1872, 1000]], [doc.querySelector('header'), [0, 0, 1920, 44]]]) h[0].box = { left: h[1][0], top: h[1][1], width: h[1][2], height: h[1][3] };
  const computed = (n) => { let off = false; for (let x = n; x?.tagName; x = x.parentNode) if (x === n && (x.hidden || x.classList.contains('modoff') /* modules.css, T-0425 */ || (doc.documentElement.getAttribute('data-viewer') === 'view' && VIEW_HIDES.some((s) => x.matches(s))))) off = true; return { display: off ? 'none' : 'block', visibility: 'visible', position: 'static', overflowX: 'visible', getPropertyValue: () => '' }; };
  // An observer looks when the test settles: one call for all that changed since.
  const eyes = new Set(); const look = (n, o) => { const names = o.attributeFilter; const out = []; const walk = (x, top) => { if (o.attributes) out.push((names ?? ['class', 'hidden', 'aria-selected', 'open', 'style']).map((k) => String(x.getAttribute?.(k))).join('|') /* T-0449: null and an empty attribute (hidden) read as one with a bare join */); if (o.childList) out.push(String(x.kids.length)); if (o.subtree || top) for (const k of x.kids) if (k.tagName !== '#TEXT' && (o.subtree || o.childList)) walk(k, false); }; walk(n, true); return out.join('\n'); };
  class MutationObserver { constructor(cb) { this.cb = cb; this.on = []; eyes.add(this); } observe(n, o) { this.on.push({ n, o, was: look(n, o) }); } disconnect() { this.on = []; eyes.delete(this); } see() { let hit = false; for (const x of this.on) { const now = look(x.n, x.o); if (now !== x.was) { x.was = now; hit = true; } } if (hit) this.cb([], this); } }
  class ResizeObserver { observe() {} unobserve() {} disconnect() {} }
  for (const [name, fn] of Object.entries({ addEventListener: bar.win.addEventListener, removeEventListener: bar.win.removeEventListener })) { const was = win[name]; Object.defineProperty(win, name, { configurable: true, value: (type, f, o) => (['popstate', 'hashchange'].includes(type) ? fn(type, f) : was(type, f, o)) }); }
  const local = { getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => { kept.set(k, String(v)); }, removeItem: (k) => kept.delete(k) }; w.kept = kept;
  Object.assign(win, { window: win, self: win, location: bar.location, history: bar.history, localStorage: local, fetch, getComputedStyle: computed, MutationObserver, ResizeObserver, URL, URLSearchParams, structuredClone, queueMicrotask, Event: class { constructor(type) { this.type = type; } }, confirm: () => true, matchMedia: () => ({ matches: false, addEventListener() {} }), requestAnimationFrame: (f) => { f(0); return 0; },
    console: { ...console, error: (...a) => errors.push(a.map(String).join(' ')), warn() {} } });

  // ---- the made-up pages inside the tabs ----
  const api = (path) => fetch(path).then((r) => r.json()); const seen = (name) => ({ show() { calls.push(`${name} show`); }, hide() { calls.push(`${name} hide`); } });
  const closing = (name, o) => ({ ...seen(name), hide() { calls.push(`${name} hide`); if (w.noisy) o.address?.set?.([]); } }); // noisy: a page that writes while it closes, against C1
  const mods = {
    '/accounts.js': { wireAccounts(h) { h.$('accBtn').onclick = async () => { h.leaveActivity(); h.showDlg(); calls.push('accounts'); await h.api('GET', '/api/accounts').catch(() => {}); }; } },
    '/cards.js': { wireCards(o) { w.cardsOpts = o; const key = () => `desk-dual:${typeof o.board.viewer === 'function' ? o.board.viewer() : ''}`; let f = ['board', 'activity'].includes(o.storage?.getItem(key())) ? o.storage.getItem(key()) : 'board'; let agent = null; for (const x of o.board.parts) o.root.append(x);
      const focus = async (id) => { if (id === f) return true; f = id; o.storage?.setItem(key(), id); o.onFocus?.(id); return true; };
      const openAgent = async (id) => { await focus('activity'); calls.push(`agent ${id}`); if (w.gone.includes(id)) return false; agent = id; o.address?.set([id]); return true; }; w.shutAgent = () => { agent = null; o.address?.set([]); };
      const activity = { openAgent, place: () => (agent ? [agent] : []), open: async (parts) => { if (parts.length) return openAgent(parts[0]); agent = null; return true; }, render() {}, mini() {} };
      o.board.render?.(); o.onFocus?.(f); return { dual: { focus, focused: () => f, swap: () => focus(f === 'board' ? 'activity' : 'board'), panelOpen: () => Boolean(w.agentPanel), refresh() {}, body: () => o.root }, activity }; } },
    '/ci.js': { createCi(o) { w.ciOpts = o; const ci = { available: () => new Promise((r) => { const go = () => r(there.ci); if (ciProbe) setTimeout(go, ciProbe); else go(); }), render() {}, show(route) { calls.push(`ci show ${[route?.id, route?.job].filter(Boolean).join(' ')}`.trim()); ci.route = route; }, hide() { calls.push('ci hide'); } };
      w.ci = { ...ci, pick: (id, job) => { o.location.hash = `#ci${id ? `/${id}` : ''}${job ? `/${job}` : ''}`; } }; return ci; } },
    '/usage.js': { mountUsage: () => { const u = seen('usage'); return { ...u, show() { u.show(); return api('/api/usage'); } }; } },
    '/system.js': { mountSystem: () => ({ ...seen('machines'), prime() {}, slots: { usage: doc.createElement('div'), tokens: doc.createElement('div') } }) }, '/sysusage.js': { mountSysUsage: (o) => { w.topToken = o; return { show() {}, hide() {}, refresh() {} }; } }, '/limits.js': { mountLimits: () => ({ show() {}, hide() {}, prime() {} }) },
    '/prompt.js': { mountPrompt(o) { calls.push('prompt mounted'); const recheck = async () => { const a = await api('/api/prompts'); o.tab.hidden = a.enabled !== true; if (o.count) o.count.textContent = '0'; }; recheck(); return { ...seen('prompt'), recheck }; } },
    '/branches.js': { mountBranches(o) { w.brOpts = o; let id = null; w.branch = (x) => { id = x; o.address?.set(x ? [x] : []); }; return { ...closing('branches', o), prime: async () => { if (late) await new Promise((r) => setTimeout(r, late)); o.tab.hidden = !there.branches; }, open: async (parts) => { calls.push(`branch ${parts.join(' ')}`.trim()); if (parts.length && w.gone.includes(parts[0])) return false; id = parts[0] ?? null; return true; } }; } },
    '/reports.js': { mountReports: () => ({ ...seen('reports'), prime() {} }) }, '/handover.js': { mountHandover: (o) => ({ ...seen('handover'), prime: async () => { o.tab.hidden = !(there.handover && !viewer); }, there: () => there.handover && !viewer, shown() {}, show() { calls.push('handover show'); return api('/api/handover'); } }) },
    '/my-time.js': { mountMyTime: (o) => { w.mtOpts = o; return { ...seen('my-time'), prime: async () => { o.tab.hidden = !(there.myTime && !viewer); } }; } }, // T-0429
    '/close-many.js': { mountCloseMany: () => ({ paint: () => {} }) }, // T-0393
    '/connectors.js': { mountConnectors: (o) => ({ ...seen('settings'), prime: async () => { o.tab.hidden = there.settings !== true; return !o.tab.hidden; } }) }, // T-0425
    '/gh-sync.js': { mountGhSync: () => ({ poll: async () => {}, of: () => null }) }, // T-0406
    '/docs.js': { mountDocs(o) { w.docsOpts = o; let tail = ''; w.docs = (x, replace = false) => { tail = x; o.onAddress?.(x, { replace }); }; const d = seen('docs'); return { ...d, prime: async () => { o.tab.hidden = !(there.docs && !viewer); }, shown() {}, open: (x) => { calls.push(`docs ${x}`.trim()); if (/gone/.test(x)) return false; tail = x; return true; }, show() { d.show(); return api('/api/docs'); } }; } },
    '/chat.js': { mountChat: () => ({ prime() {}, side: () => null }) }, '/branch-about.js': { branchNames: () => [], markAbout() {}, mountBranchAbout() {} },
    // T-0432 NH: the Keepers block of the Machines tab. load() asks GET /api/keepers once, as the real one; it never touches the page.
    '/keepers.js': { mountKeepers: (o) => { const load = () => { calls.push('keepers load'); return o.api('GET', '/api/keepers').catch(() => null); }; return { load, refresh: load }; } },
  };
  for (const [f, m] of Object.entries(swap)) { if (m === null) delete mods[f]; else mods[f] = m; }
  const real = { '/tabs.js': '../../public/tabs.js', '/address.js': '../../public/address.js', '/flowswitch.js': '../../public/flowswitch.js', '/viewer.js': '../../public/viewer.js', '/modules.js': '../../public/modules.js' /* T-0425 */ };
  // T-0432 NH: a script with no made-up part gives no-ops, but its mount* parts throw: a new module of the page fails loud here, it does not hang a tab.
  const none = (f) => new Proxy({}, { get: (_, k) => (k === 'then' ? undefined /* no thenable: an await of it must end */ : typeof k === 'string' && /^mount/.test(k) ? () => { throw new Error(`nav-page: ${f} has no made-up ${k}; add it to mods`); } : () => ({})) });
  win.__load = async (f) => mods[f] ?? (real[f] ? import(real[f]) : none(f));
  const DEPLOY = { mount: () => ({ el: doc.createElement('div'), start() { calls.push('deploy show'); }, show: async (k) => { if (w.slowDeploy) await new Promise((r) => setTimeout(r, w.slowDeploy)); calls.push(`deploy ${k}`); }, stopPolling() { calls.push('deploy hide'); } }) };

  // ---- the page's own scripts ----
  const G = globalThis; const was = { ResizeObserver: G.ResizeObserver, MutationObserver: G.MutationObserver, DeskOverlay: G.DeskOverlay, setInterval: G.setInterval, clearInterval: G.clearInterval }; Object.assign(G, { ResizeObserver, ...(mutation ? { MutationObserver } : {}), setInterval: clock.timers.setInterval, clearInterval: clock.timers.clearInterval }); // the polls of the page's modules move with the test's clock
  const off = (e) => errors.push(String(e?.stack ?? e).split('\n').slice(0, 2).join(' ')); process.on('unhandledRejection', off);
  t.after(() => { process.off('unhandledRejection', off); for (const [k, v] of Object.entries(was)) if (v === undefined) delete G[k]; else G[k] = v; });
  vm.createContext(win); for (const f of ['filters.js', 'overlay.js', 'panel.js']) vm.runInContext(file(f), win); win.DeskDeploy = DEPLOY;
  // The ticket panel of CARD (C7): four words, close() that asks, ticket.key. Its box and tile helpers stay the real ones.
  if (!panelJs) { const { create } = win.DeskPanel; win.DeskPanel = { ...win.DeskPanel, create(o) { const el = create(o).el ?? doc.createElement('aside'); const panel = { el, ticket: null, async openKey(key) { if (w.slowTicket) await new Promise((r) => setTimeout(r, w.slowTicket)); const word = w.words[key] ?? 'open'; calls.push(`ticket ${key} ${word}`); if (word === 'open') { panel.ticket = { key }; o.onOpen?.(key); } return word; }, async open(x) { return (await panel.openKey(x.key)) === 'open'; }, async close() { if (!panel.ticket) return true; calls.push('ticket shut'); if (w.stay) return false; panel.ticket = null; o.onClose?.(); return true; }, isOpen: () => Boolean(panel.ticket) }; w.panel = panel; return panel; } }; }
  const plain = scripts.filter((s) => !s.attrs.includes('type="module"') && !s.attrs.includes('src=')); const modules = scripts.filter((s) => s.attrs.includes('type="module"') && !s.attrs.includes('src='));
  const run = (text, name) => vm.runInContext(text.replaceAll("import('/viewer.js')", "__load('/viewer.js')"), win, { filename: name });
  for (const s of plain) run(s.text, 'index.html');
  const jobs = modules.map((s, i) => { const heads = []; const text = s.text.replace(/^\s*import\s+\{([^}]*)\}\s+from\s+'([^']+)';?/gm, (_, names, from) => { heads.push(`const {${names.replace(/\s+as\s+/g, ': ')}} = await __load('${from}');`); return ''; }); return run(`(async () => {${heads.join('')}${text}\n})()`, `index.html module ${i + 1}`); });
  for (const j of jobs) await j.catch((e) => errors.push(`script: ${e.message}`));

  const settle = async (n = 14) => { for (let i = 0; i < 3; i++) { await rest(Math.ceil(n / 3)); for (const e of [...eyes]) e.see(); } await rest(2); };
  const shown = () => { const on = ['cards', 'usageMain', 'ciMain', 'systemMain', 'branchesMain', 'deployMain', 'promptMain', 'reportsMain', 'docsMain', 'handoverMain', 'myTimeMain'].filter((id) => $(id) && !$(id).hidden); assert.equal(on.length, 1, `one page on the screen, not ${on.join(', ')}`); return on[0] === 'cards' ? w.cardsOpts.root.dataset.front ?? w.dualFront() : on[0].replace('Main', '').replace('system', 'machines').replace('myTime', 'my-time'); };
  w.dualFront = () => kept.get(`desk-dual:${viewer ?? 'owner1'}`) ?? 'board';
  Object.assign(w, { p, doc, win, bar, clock, $, settle, shown, B: win.DeskBoard, visible: (id) => { for (let n = $(id); n?.tagName; n = n.parentNode) if (computed(n).display === 'none') return false; return Boolean($(id)); },
    press: async (id) => { p.press(typeof id === 'string' ? $(id) : id); await settle(); }, key: async (key, init = {}, target = null) => { const n = target ?? doc.activeElement ?? doc.body; const ev = fire(n?.tagName ? n : doc.body, 'keydown', { key, ...init }); if ((key === 'Enter' || key === ' ') && n?.tagName === 'BUTTON' && !ev.defaultPrevented) fire(n, 'click', { button: 0 }); await settle(); return ev; } });
  await settle(30); return w;
}
