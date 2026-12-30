// Dev Desk T-0328: the board page on one timer wheel, for CLK-T1 to CLK-T8.
// The page's own scripts run against a real desk server in this process (its flow tables, its kept list, its routes); only the browser
// around them is made up: one document, one network that a test can slow, break or stop, and a clock that moves only when the test says so.
// pageHtml(): public/index.html. While that file has no DeskClock, the hunks of test/fixtures/clk/index-hunks.mjs are put in, in memory; the same for cards.js.
// CLK_BASE=1: no hunks, so the page keeps its timers of 14a415b (the red of CLK-T2).
process.env.TZ = 'Asia/Kolkata'; // the header shows local time; the measured case is in IST
for (const k of Object.keys(process.env)) if (/^DESK_/.test(k) && !/^DESK_TEST_/.test(k)) delete process.env[k]; // a shell on this machine can name the live desk
import { AsyncLocalStorage } from 'node:async_hooks';
import http from 'node:http';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { browserPage, matches } from './bab-dom.mjs';
import { openStore } from '../../src/store.mjs';
import { createDeskServer } from '../../src/server.mjs';
import { openFlowCache } from '../../src/flowapi.mjs';
import { FLOW_CONFIG, openDb, putAgent } from '../fixtures/pse/flow-rows.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PUBLIC = join(ROOT, 'public');
const HUNKS = join(ROOT, 'test', 'fixtures', 'clk', 'index-hunks.mjs');
export const CONFIG = { users: ['owner1', 'viewer1', 'manager'], owners: ['owner1'], agents: ['manager'], maxBuilding: 8, similarAt: 1, models: {} };
export const ist = (hms) => Date.parse(`2026-12-29T${hms}+05:30`);
const REAL = { Date, setTimeout, setImmediate, fetch };
// Two clocks: what runs for the desk reads the wheel, the page reads the wheel plus its own error (openPage: skew, in ms).
const desk = new AsyncLocalStorage(); const asDesk = (fn) => desk.run(true, fn);
const turn = () => new Promise((r) => REAL.setImmediate(r));

let patched = null; const isBase = (base) => base ?? process.env.CLK_BASE === '1';
export async function pageHtml({ base } = {}) {
  const raw = readFileSync(join(PUBLIC, 'index.html'), 'utf8'); if (raw.includes('DeskClock') || isBase(base) || !existsSync(HUNKS)) return raw;
  const { HUNKS: hunks, place } = await import(pathToFileURL(HUNKS).href); return (patched ??= place(raw, hunks));
}
// public/cards.js is NAV's file too: while it knows no clock, a copy with its hunks is read from the test's own temp folder.
let cardsCopy = null;
async function moduleUrl(name, base) {
  const file = join(PUBLIC, name), here = pathToFileURL(file).href; if (!/^\/?cards\.js$/.test(name) || isBase(base) || !existsSync(HUNKS)) return here;
  const raw = readFileSync(file, 'utf8'); if (raw.includes('board.clock')) return here;
  if (!cardsCopy) { const { CARDS, place } = await import(pathToFileURL(HUNKS).href); cardsCopy = join(mkdtempSync(join(tmpdir(), 'desk-clk-')), 'cards.mjs'); writeFileSync(cardsCopy, place(raw, CARDS).replace(/from '\.\/([\w.-]+)'/g, (_, f) => `from '${pathToFileURL(join(PUBLIC, f)).href}'`)); }
  return pathToFileURL(cardsCopy).href;
}
export const inlineScripts = (html) => [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)].map((m) => ({ module: /type="module"/.test(m[1]), id: /id="([^"]+)"/.exec(m[1])?.[1] ?? null, code: m[2] }));
export const plainFiles = (html) => [...html.matchAll(/<script src="\/([\w.-]+)"><\/script>/g)].map((m) => m[1]);

// ---- the wheel: timers and Date that move only by pass() ----
export function makeWheel(start, skew = 0) {
  let now = start, last = 0; const frames = new Set(); // what a browser does before it paints: the resize observers
  const clock = () => now + (desk.getStore() ? 0 : skew); const jobs = new Map(); let busy = 0;
  const put = (fn, ms, every, args) => { jobs.set(++last, { fn: () => fn(...args), at: now + Math.max(0, Number(ms) || 0), every }); return last; };
  const drop = (id) => { jobs.delete(id); };
  const timers = { setTimeout: (fn, ms = 0, ...a) => put(fn, ms, 0, a), clearTimeout: drop, setInterval: (fn, ms = 0, ...a) => put(fn, ms, Math.max(1, Number(ms) || 1), a), clearInterval: drop, requestAnimationFrame: (fn) => put(fn, 16, 0, [now]), cancelAnimationFrame: drop };
  // until no real answer is on its way and the promises behind it have run
  const calm = async () => { for (let quiet = 0; quiet < 12;) { await turn(); quiet = busy ? 0 : quiet + 1; } };
  const settle = async () => { await calm(); for (let i = 0; i < 5 && [...frames].map((f) => f()).includes(true); i++) await calm(); };
  // to: the wall time of the wheel to go to; each job that is due runs in its order, and all it starts settles before the next one
  const passTo = async (end) => {
    await settle();
    for (;;) {
      const next = [...jobs].filter(([, j]) => j.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0]; if (!next) break;
      const [id, j] = next; now = Math.max(now, j.at); if (j.every) j.at = now + j.every; else jobs.delete(id); j.fn(); await settle();
    }
    now = end; await settle();
  };
  class WheelDate extends REAL.Date { constructor(...a) { if (a.length) super(...a); else super(clock()); } static now() { return clock(); } }
  return { timers, Date: WheelDate, settle, passTo, pass: (ms) => passTo(now + ms), get now() { return now; }, jobs, frames,
    intervals: () => [...jobs.values()].filter((j) => j.every).map((j) => j.every), hold: async (p) => { busy++; try { return await p; } finally { busy--; } },
    sleep: (ms) => new Promise((r) => put(r, ms, 0, [])) };
}

// ---- visibility, as the page's own style sheets give it (inherited; the more special rule wins, then the later one) ----
let sheet = null;
function visibilityRules() {
  if (sheet) return sheet; sheet = []; const html = readFileSync(join(PUBLIC, 'index.html'), 'utf8');
  for (const [, f] of html.matchAll(/<link rel="stylesheet" href="\/([\w.-]+\.css)"/g)) for (const [, sels, body] of readFileSync(join(PUBLIC, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const value = body.split(';').map((d) => /^\s*visibility\s*:\s*(\w+)/.exec(d)?.[1]).filter(Boolean).at(-1); if (!value) continue;
    for (const sel of sels.split(',').map((s) => s.trim())) sheet.push({ sel, value, rank: (sel.match(/#/g) ?? []).length * 100 + (sel.match(/[.[:]/g) ?? []).length * 10 });
  }
  if (!sheet.some((r) => r.sel === '.panel' && r.value === 'hidden')) throw new Error('board.css no longer hides a shut panel by visibility: look at visibilityRules()');
  return sheet;
}
const fits = (n, sel) => { try { return matches(n, sel); } catch { return false; } };
function visibilityOf(n) {
  for (let x = n; x?.tagName; x = x.parentNode) { if (typeof x.style === 'object' && x.style.visibility) return x.style.visibility; let best = null; for (const r of visibilityRules()) if (fits(x, r.sel) && (!best || r.rank >= best.rank)) best = r; if (best) return best.value; }
  return 'visible';
}
const computedStyle = (n) => { const s = typeof n?.style === 'object' ? n.style : {}; return { ...s, visibility: visibilityOf(n), getPropertyValue: (k) => (k === 'visibility' ? visibilityOf(n) : s.getPropertyValue?.(k) ?? '') }; };

// ---- the document: bab-dom.mjs, with the form fields, the dialog and the sizes the board page asks for ----
const own = (n, props) => { for (const [k, d] of Object.entries(props)) Object.defineProperty(n, k, { configurable: true, enumerable: false, ...(typeof d === 'function' ? { value: d, writable: true } : d) }); };
export function boardDocument() {
  const b = browserPage({ width: 1920, height: 1080 }); const { doc, win } = b; const make = doc.createElement;
  const seen = (n) => { if (!n.isConnected) return false; for (let x = n; x?.tagName; x = x.parentNode) { if (x.hidden || (x.tagName === 'DIALOG' && !x.open)) return false; if (x.parentNode?.tagName === 'DETAILS' && !x.parentNode.open && x.tagName !== 'SUMMARY') return false; } return true; };
  const elements = (n) => n.kids.filter((k) => k.tagName !== '#TEXT');
  const extra = (n) => {
    let top = 0, picked = null; const tag = n.tagName;
    own(n, { scrollTop: { get: () => top, set(v) { top = Number(v) || 0; } }, scrollLeft: { value: 0, writable: true }, scrollIntoView() {}, blur() { if (doc.activeElement === n) doc.activeElement = doc.body; }, setPointerCapture() {}, releasePointerCapture() {}, animate: () => ({ finished: Promise.resolve(), cancel() {} }),
      getClientRects: () => (seen(n) ? [n.getBoundingClientRect()] : []), offsetParent: { get: () => (seen(n) ? n.parentNode : null) }, checkVisibility: () => seen(n), offsetWidth: { get: () => (seen(n) ? 100 : 0) }, offsetHeight: { get: () => (seen(n) ? 20 : 0) },
      firstElementChild: { get: () => elements(n)[0] ?? null }, lastElementChild: { get: () => elements(n).at(-1) ?? null }, childElementCount: { get: () => elements(n).length },
      disabled: { get: () => n.hasAttribute('disabled'), set(v) { if (v) n.setAttribute('disabled', ''); else n.removeAttribute('disabled'); } }, dispatchEvent(ev) { b.fire(n, ev.type, { detail: ev.detail }); return true; } });
    if (['INPUT', 'BUTTON'].includes(tag)) own(n, { type: { get: () => n.getAttribute('type') ?? (tag === 'INPUT' ? 'text' : 'submit'), set(v) { n.setAttribute('type', v); } } });
    if (['INPUT', 'TEXTAREA'].includes(tag)) own(n, { value: { value: '', writable: true }, defaultValue: { value: '', writable: true } });
    if (tag === 'SELECT') own(n, { options: { get: () => n.querySelectorAll('option') }, value: { get: () => { const all = n.options.map((o) => o.value ?? ''); return picked !== null && all.includes(picked) ? picked : all[0] ?? ''; }, set(v) { picked = String(v); } }, selectedIndex: { get: () => n.options.findIndex((o) => o.value === n.value) } });
    if (tag === 'DIALOG') own(n, { showModal() { n.open = true; }, show() { n.open = true; }, close() { if (!n.open) return; n.open = false; b.fire(n, 'close'); } });
    return n;
  };
  own(doc, { createElement: (tag) => extra(make(tag)) }); extra(doc.body); own(doc, { head: { value: doc.createElement('head') } });
  own(doc, { defaultView: { value: win } }); win.getComputedStyle = computedStyle;
  // A size for a node that is seen, none for one that is not: enough to tell a card that comes back from behind another page.
  const sizeOf = (n) => (seen(n) ? '1000x600' : '0x0'); const watchers = new Set();
  class ResizeObserver { constructor(cb) { this.cb = cb; this.last = new Map(); } observe(n) { this.last.set(n, null); watchers.add(this); } unobserve(n) { this.last.delete(n); } disconnect() { this.last.clear(); watchers.delete(this); }
    look() { const news = [...this.last].filter(([n, was]) => (was ?? '0x0') !== sizeOf(n)); for (const [n] of news) this.last.set(n, sizeOf(n)); if (news.length) this.cb(news.map(([target]) => ({ target })), this); return news.length > 0; } }
  const frame = () => shown === 'visible' && [...watchers].map((w) => w.look()).includes(true); // a hidden page is not painted: no call
  let focused = null, shown = 'visible'; // a focused node that leaves the page gives the focus back to the body, as in a browser
  own(doc, { activeElement: { get: () => (focused?.isConnected ? focused : doc.body), set(v) { focused = v; } }, visibilityState: { get: () => shown, set(v) { shown = v; } }, hidden: { get: () => shown === 'hidden' }, hasFocus: () => shown === 'visible' });
  return { ...b, ResizeObserver, frame, show(v) { shown = v ? 'visible' : 'hidden'; b.fire(doc, 'visibilitychange'); if (v) b.fire(win, 'focus'); } };
}
const VOID = new Set(['INPUT', 'BR', 'IMG', 'LINK', 'META', 'HR']);
function fill(doc, html) {
  const body = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)[1].replace(/<!--[\s\S]*?-->/g, '').replace(/<script[\s\S]*?<\/script>/g, ''); let at = doc.body;
  for (const m of body.matchAll(/<\/([\w-]+)>|<([\w-]+)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/g)) {
    if (m[1]) at = at.parentNode; else if (m[4] !== undefined) { if (m[4].trim()) at.append(m[4].replace(/\s+/g, ' ')); } else {
      const n = doc.createElement(m[2]); for (const a of m[3].matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) n.setAttribute(a[1], a[2] ?? ''); at.append(n); if (!VOID.has(m[2].toUpperCase())) at = n; } }
  if (at !== doc.body) throw new Error(`the page body does not close: ${at.tagName}`);
}

// ---- the desk: a real store, flow tables and server; a round = the agents of now, read into the kept list ----
export function openDesk(t, { tickets = 3, config = {}, options = {}, collector = true, store = openStore(':memory:', { ...CONFIG, ...config }) } = {}) {
  const keys = [];
  for (let i = 0; i < tickets; i++) keys.push(store.createTicket({ version: 'V', category: 'C', feature: `F${i}`, name: `Made-up ticket ${i}`, ownerWords: `made-up words ${i}`, repo: 'zz-alpha' }, 'owner1').key);
  const db = openDb(), flowConfig = FLOW_CONFIG(); const state = { lastAt: null, runs: 0, running: false };
  const cache = openFlowCache({ db, config: flowConfig, maxAgeMs: 30_000, now: () => asDesk(() => Date.now()) }); // Date is the wheel's while a page is open
  // the rows only (a round that is being written); the kept list follows with refresh()
  const write = (n) => asDesk(() => { db.exec('DELETE FROM flow_agent'); for (let i = 0; i < n; i++) putAgent(db, { id: `zz-${i}`, session: `zz-${i}`, state: 'active', last: Date.now() - i, started: Date.now() - 60_000, name: `made-up agent ${i}`, ticket: keys.length ? keys[i % keys.length] : null }); });
  const round = (n) => asDesk(async () => { state.running = true; write(n); await cache.refresh(); state.running = false; state.lastAt = Date.now(); state.runs++; });
  const flow = { db, config: flowConfig, inboxDir: null, now: () => asDesk(() => Date.now()), status: () => ({ ...state }), cache };
  const server = createDeskServer(store, { ...(collector ? { flow } : {}), ...options }); let port = null; const asked_ = server.listeners('request'); server.removeAllListeners('request'); for (const f of asked_) server.on('request', (q, r) => asDesk(() => f.call(server, q, r))); const agent = new http.Agent({ keepAlive: false });
  const ready = new Promise((r) => server.listen(0, '127.0.0.1', () => { port = server.address().port; r(); }));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const ask = async (path, { method = 'GET', headers = {}, body } = {}) => { await ready; return new Promise((ok, bad) => { const q = http.request({ host: '127.0.0.1', port, path, method, agent, headers }, (a) => { const parts = []; a.on('data', (c) => parts.push(c)); a.on('error', bad);
    a.on('end', () => { const text = Buffer.concat(parts).toString('utf8'); ok(answer(a.statusCode, text, { ...a.headers, /* node writes the real time here */ date: asDesk(() => new Date()).toUTCString() })); }); }); q.on('error', bad); q.end(body); }); };
  return { store, keys, db, cache, state, round, write, server, ask, get: async (path, user = 'owner1') => (await ask(path, { headers: { 'x-desk-user': user } })).json() };
}
export const answer = (status, body, headers = {}) => { const text = typeof body === 'string' ? body : JSON.stringify(body); return { status, ok: status >= 200 && status < 300, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, text: async () => text, json: async () => JSON.parse(text) }; };
export const mapStorage = (seed = {}) => { const m = new Map(Object.entries(seed)); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; };

// ---- one open page ----
// at: the wall time of the desk at which it opens. skew: how far the clock of the page's machine is ahead of it. front: the card in front. cards: mounts the two cards as the page's module script does.
// modules: runs the module scripts too (the whole page). net: delay(path) ms, fail(path), status(path), answer(path), after(path): all optional, all changeable.
const GLOBALS = ['document', 'window', 'location', 'localStorage', 'fetch', 'Date', 'history', 'confirm', 'MutationObserver', 'ResizeObserver', 'IntersectionObserver', 'getComputedStyle', 'matchMedia', 'DeskBoard', 'DeskClock', 'DeskCondGet', 'DeskFilters', 'DeskOverlay', 'DeskPanel', 'DeskDeploy', 'DeskCard', 'DeskMove', // Delta 2026-12-30 (T-0396): the two plain scripts of the roomy card
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', '__clkImport'];
class NoObserver { observe() {} disconnect() {} unobserve() {} takeRecords() { return []; } }
export async function openPage(t, { at = ist('08:37:05'), front = 'board', desk = null, cards = true, modules = false, base = undefined, storage = {}, viewer = null, net = {}, before = async () => {}, loaded = () => {}, hash = '', skew = 0 } = {}) {
  const wheel = makeWheel(at, skew), b = boardDocument(), { doc, win } = b; const was = new Map(GLOBALS.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)])); const sent = [], errors = [];
  const store = mapStorage({ 'desk-user': 'owner1', 'desk-dual:owner1': front, ...(viewer ? { [`desk-dual:${viewer.name}`]: front } : {}), ...storage }); let leaves = 0, href = '/';
  const open = []; // each request, from its start to its answer or its end by the page (AbortController)
  const location = { get href() { return href; }, set href(v) { href = v; leaves++; }, hash, pathname: '/', search: '', origin: 'http://desk' };
  const fetch = (path, opts = {}) => { const mine = { path: String(path), from: wheel.now, to: null }; open.push(mine); const { signal } = opts; const end = () => { mine.to ??= wheel.now; };
    const gone = signal && new Promise((_, no) => { const stop = () => { end(); no(signal.reason ?? new DOMException('aborted', 'AbortError')); }; if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true }); });
    const got = answerTo(path, opts).finally(end); if (!gone) return got; got.catch(() => {}); return Promise.race([got, gone]); };
  const answerTo = async (path, opts) => {
    path = String(path); const method = (opts.method ?? 'GET').toUpperCase(); sent.push({ at: wheel.now, path, method });
    if (net.fail?.(path, method)) throw new TypeError('Failed to fetch');
    const forced = net.status?.(path, method); let res = net.answer?.(path, method, opts) ?? null; if (forced) res = answer(forced, { error: 'refused', message: 'made-up refusal' });
    if (!res) { if (!desk) throw new Error(`no made-up answer for ${path}`); const { signal: _s, ...o } = opts; res = await wheel.hold(desk.ask(path, o)); }
    if (viewer && path.startsWith('/api/board') && res.status === 200) res = answer(200, { ...(await res.json()), me: viewer.name, viewer }, { etag: res.headers.get('etag') });
    await net.after?.(path, res); const ms = net.delay?.(path, method) ?? 0; if (ms) await wheel.sleep(ms); return res;
  };
  const inPage = (k, v) => Object.defineProperty(globalThis, k, { value: v, writable: true, configurable: true, enumerable: false });
  for (const [k, v] of Object.entries({ ...wheel.timers, document: doc, window: win, location, localStorage: store, fetch, Date: wheel.Date, history: { state: null, pushState(s, a, u) { this.replaceState(s, a, u); }, replaceState(_a, _b, u) { location.hash = String(u).includes('#') ? String(u).slice(String(u).indexOf('#')) : ''; } }, confirm: () => true, MutationObserver: NoObserver, ResizeObserver: b.ResizeObserver, IntersectionObserver: NoObserver,
    getComputedStyle: win.getComputedStyle, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) })) inPage(k, v);
  for (const k of ['DeskBoard', 'DeskClock', 'DeskCondGet', 'DeskFilters', 'DeskOverlay', 'DeskPanel', 'DeskDeploy', 'DeskCard', 'DeskMove']) delete globalThis[k];
  Object.assign(win, wheel.timers, { localStorage: store, location, fetch, scrollY: 0, history: globalThis.history });
  inPage('__clkImport', (name) => wheel.hold(moduleUrl(name, base).then((u) => import(u))));
  wheel.frames.add(b.frame);
  // how many requests of this kind were open at the same time, at most
  const atOnce = (re) => { const l = open.filter((r) => re.test(r.path)); return Math.max(0, ...l.map((r) => l.filter((o) => o.from <= r.from && (o.to === null || o.to > r.from || o === r)).length)); };
  const page = { open, atOnce, doc, win, wheel, sent, errors, net, storage: store, location, desk, b, leaves: () => leaves, cards: null };
  const onError = (e) => { errors.push(e); }; process.on('unhandledRejection', onError);
  page.close = () => { process.off('unhandledRejection', onError); page.cards?.destroy(); for (const [k, d] of was) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } };
  t.after(page.close);
  await before(page); const html = await pageHtml({ base }); page.html = html; fill(doc, html);
  for (const f of plainFiles(html)) (0, eval)(`${readFileSync(join(PUBLIC, f), 'utf8')}\n//# sourceURL=${f}`);
  loaded(page); // the plain files are in, the page script is not: a test may put its own part here
  const scripts = inlineScripts(html); const asked = (code) => code.replace(/\bimport\('(\/[\w.-]+)'\)/g, (_, n) => `__clkImport('${n}')`);
  new Function(`${asked(scripts.find((s) => !s.module && !s.id).code)}\n//# sourceURL=index-inline.js`)();
  await wheel.settle();
  if (modules) for (const s of scripts.filter((x) => x.module)) {
    const code = asked(s.code).replace(/^import \{([^}]*)\} from '(\/[\w.-]+)';/gm, (_, names, n) => `const {${names.replace(/ as /g, ': ')}} = await __clkImport('${n}');`);
    wheel.hold(new (Object.getPrototypeOf(async () => {}).constructor)(`${code}\n//# sourceURL=index-module.js`)()).catch(onError); await wheel.settle();
  } else if (cards) {
    const { wireCards } = await wheel.hold(moduleUrl('cards.js', base).then((u) => import(u))); const B = globalThis.DeskBoard; await B.ready;
    page.cards = wireCards({ document: doc, root: doc.getElementById('cards'), board: B.card, api: B.get, storage: store, hidden: () => page.covered === true }); await wheel.settle();
  }
  page.$ = (id) => doc.getElementById(id); page.text = (sel) => (doc.querySelector(sel)?.textContent ?? '').trim();
  page.at = (hms) => wheel.passTo(ist(hms)); page.pass = wheel.pass; page.calls = (re, since = 0) => sent.filter((c) => c.at >= since && re.test(c.path)); page.show = async (v) => { b.show(v); await wheel.settle(); };
  page.press = async (n) => { b.fire(n, 'click'); await wheel.settle(); }; page.tiles = () => doc.querySelectorAll('#board .card'); page.tile = (key) => page.tiles().find((n) => n.querySelector('.id').textContent === key); page.columns = () => Object.fromEntries(doc.querySelectorAll('#board .col').map((c) => [c.dataset.status, Number(/^\d+/.exec(c.querySelector('h2 span').textContent)[0])]));
  page.numbers = () => numbers(page); return page;
}
// Every place that says how many agents run now, as a person reads it on the card in front; mini: the narrow Activity, while there is one.
function numbers(page) {
  const n = (s) => (/\d+/.exec(s ?? '') ? Number(/\d+/.exec(s)[0]) : null); const { doc } = page; const front = page.$('cards').dataset.front; const out = { header: n(page.text('#flowN')) };
  if (front === 'activity') { out.figure = n(doc.querySelector('#factbar .figure')?.textContent); out.chip = n(doc.querySelector('[data-show="active"] .n')?.textContent); out.list = n(doc.querySelector('[data-agent-section="active"] .fsechead')?.textContent); return out; }
  out.figure = n(page.text('#figure')); out.tiles = doc.querySelectorAll('#board .crun').reduce((sum, c) => sum + n(c.textContent), 0);
  const mini = doc.querySelector('[data-card="activity"] .dmrunning'); if (mini) out.mini = n(mini.textContent); return out;
}
export const differs = (s) => new Set(Object.values(s)).size > 1;
