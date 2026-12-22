// Fixture for T-0218 (WIN-T2, T3, T4, T7, T9): a fake Machines page and drawer for public/panes.js, a fake desk that keeps layouts,
// and a browser storage. The card rectangles follow the saved cells, as the CSS of system.css does. No network, no real timers beyond the page's own.
import { makeDocument } from '../fake-dom.mjs';
import * as P from '../../public/panes.js';

export const until = async (f, what, ms = 4000) => { const end = Date.now() + ms; for (;;) { const v = f(); if (v) return v; if (Date.now() > end) throw new Error(`not within ${ms} ms: ${what}`); await wait(10); } };
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const copy = (v) => JSON.parse(JSON.stringify(v));

// fake-dom.mjs knows plain selectors only; a page needs #id, a.b, [role=button] and "a b" too, data attributes that follow
// setAttribute, focus that falls to the body when its node leaves, and a count of the node changes.
function richDocument() {
  const doc = makeDocument(); doc.changes = 0; let focused = null;
  const simple = (n, s) => { if (!n.tagName || n.tagName === '#TEXT') return false; const parts = s.match(/^[\w*-]+|#[\w-]+|\.[\w-]+|\[[^\]]+\]/g) ?? []; if (parts.join('') !== s) throw new Error(`selector not known to the fixture: ${s}`);
    return parts.every((p) => { if (p[0] === '#') return n.getAttribute('id') === p.slice(1); if (p[0] === '.') return n.classList.contains(p.slice(1)); if (p === '*') return true;
      if (p[0] === '[') { const [, k, v] = /^\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]$/.exec(p); return n.hasAttribute(k) && (v === undefined || n.getAttribute(k) === v); } return n.tagName.toUpperCase() === p.toUpperCase(); }); };
  const split = (s) => s.match(/(?:\[[^\]]*\]|[^,[])+/g).map((x) => x.trim());
  const is = (n, sel) => split(sel).some((one) => { const steps = one.replace(/\s*>\s*/g, ' > ').split(/\s+(?![^[]*\])/); let x = n; if (!simple(x, steps.pop())) return false;
    while (steps.length) { const s = steps.pop(); if (s === '>') { x = x.parentNode; if (!x?.tagName || !simple(x, steps.pop())) return false; } else { x = x.parentNode; while (x?.tagName && !simple(x, s)) x = x.parentNode; if (!x?.tagName) return false; } } return true; });
  const key = (k) => k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase());
  const enrich = (n) => { const { setAttribute, getAttribute, hasAttribute, removeAttribute } = n; const data = (k) => k.startsWith('data-');
    n.setAttribute = (k, v) => { if (data(k)) n.dataset[key(k)] = String(v); else setAttribute(k, v); }; n.getAttribute = (k) => (data(k) ? n.dataset[key(k)] ?? null : getAttribute(k));
    n.hasAttribute = (k) => (data(k) ? key(k) in n.dataset : hasAttribute(k)); n.removeAttribute = (k) => { if (data(k)) delete n.dataset[key(k)]; else removeAttribute(k); };
    n.toggleAttribute = (k, on = !n.hasAttribute(k)) => { if (on) n.setAttribute(k, ''); else n.removeAttribute(k); return on; };
    n.matches = (s) => is(n, s); n.closest = (s) => { for (let y = n; y?.tagName; y = y.parentNode) if (is(y, s)) return y; return null; };
    n.querySelectorAll = (s) => { const out = []; const walk = (x) => { for (const k of x.kids) { if (k.tagName !== '#TEXT' && is(k, s)) out.push(k); walk(k); } }; walk(n); return out; }; n.querySelector = (s) => n.querySelectorAll(s)[0] ?? null;
    for (const m of ['append', 'prepend', 'insertBefore', 'replaceChildren', 'remove']) { const was = n[m]; n[m] = (...a) => { doc.changes++; return was(...a); }; }
    n.focus = () => { focused = n; doc.fire(n, 'focus'); doc.fire(n, 'focusin'); }; n.blur = () => { focused = null; }; n.setPointerCapture = () => {}; n.releasePointerCapture = () => {}; n.hasPointerCapture = () => false;
    n.getClientRects = () => [n.getBoundingClientRect()];
    Object.defineProperties(n, { isConnected: { get: () => doc.body.contains(n) }, offsetParent: { get: () => (n.isConnected && !n.closest('[hidden]') ? n.parentNode : null) }, parentElement: { get: () => (n.parentNode?.tagName ? n.parentNode : null) },
      firstElementChild: { get: () => n.kids.find((k) => k.tagName !== '#TEXT') ?? null }, lastElementChild: { get: () => n.kids.filter((k) => k.tagName !== '#TEXT').at(-1) ?? null }, id: { get: () => n.getAttribute('id') ?? '', set: (v) => n.setAttribute('id', v) } });
    let hid = false; Object.defineProperty(n, 'hidden', { get: () => hid, set: (v) => { hid = Boolean(v); if (hid) setAttribute('hidden', ''); else removeAttribute('hidden'); } });
    return n; };
  enrich(doc.body); const make = doc.createElement, makeNS = doc.createElementNS; doc.createElement = (t) => enrich(make(t)); doc.createElementNS = (ns, t) => enrich(makeNS(ns, t));
  doc.getElementById = (id) => doc.body.querySelector(`#${id}`); doc.querySelectorAll = (s) => doc.body.querySelectorAll(s); doc.querySelector = (s) => doc.body.querySelector(s);
  Object.defineProperty(doc, 'activeElement', { get: () => (focused && doc.body.contains(focused) ? focused : doc.body), set: () => {} }); doc.visibilityState = 'visible'; doc.documentElement = doc.body;
  return doc;
}

// The desk's own answers, written apart from src/layout-api.mjs. fail = true: every call breaks; hold = a promise: a GET waits for it.
export function fakeDesk(start = {}) {
  const rows = new Map(Object.entries(copy(start)).map(([u, r]) => [u, { rev: 1, pages: {}, ...r }]));
  const d = { rows, calls: [], fail: false, hold: null, posts: () => d.calls.filter((c) => c.method === 'POST').map((c) => c.body), gets: () => d.calls.filter((c) => c.method === 'GET').length, pages: (u) => rows.get(u)?.pages ?? {}, is: null };
  d.fetch = async (path, o = {}) => {
    const h = Object.fromEntries(Object.entries(o.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])); const method = (o.method ?? 'GET').toUpperCase(); const body = o.body ? JSON.parse(o.body) : null;
    d.calls.push({ method, path: String(path), headers: h, body, keepalive: Boolean(o.keepalive) }); if (d.fail) throw new TypeError('Failed to fetch');
    const who = d.is ?? h['x-desk-user']; const answer = (status, b) => ({ ok: status < 400, status, json: async () => copy(b), text: async () => JSON.stringify(b) });
    if (!who || h['content-type'] !== 'application/json') return answer(403, { error: 'unknown_user' });
    const row = rows.get(who) ?? { rev: 0, pages: {} };
    if (method === 'POST') { rows.set(who, row); row.rev++; if (body.reset === 'all') row.pages = {}; else if (body.reset) delete row.pages[body.tab];
      else { const tab = (row.pages[body.tab] ??= {}); for (const [k, v] of Object.entries(body.set)) if (v === null) delete tab[k]; else tab[k] = v; if (!Object.keys(tab).length) delete row.pages[body.tab]; } }
    const out = answer(200, { who, rev: row.rev, pages: row.pages }); if (method === 'GET' && d.hold) await d.hold; return out;
  };
  return d;
}
export const mapStorage = (seed = {}) => { const m = new Map(Object.entries(seed)); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
export const copyOf = (storage, who = 'p1') => JSON.parse(storage.m.get(`desk-layout:${who}`) ?? 'null');

const LEFT = 60, TOP = 90, STRIP = 48, WIDE = 1612; // the grid container of a 1920 page; today's cards: two of 800 x 700, two slots of 800 x 240, gap 12
export function winPage({ W = 1920, H = 1080, desk = fakeDesk(), storage = mapStorage(), user = 'p1', old = {}, mount = true } = {}) {
  const doc = richDocument(); const el = (tag, cls, attrs = {}, ...kids) => { const n = doc.createElement(tag); if (cls) n.className = cls; for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); n.append(...kids); return n; };
  const me = el('input', '', { id: 'me' }); me.value = user; const grid = el('div', 'sysgrid'), slots = el('div', 'sysslots'); const main = el('main', 'sysmain', { id: 'systemMain', 'data-grid': 'machines' }, el('div', 'sysstrip'), grid, slots);
  const today = {}; const scale = () => (W - 308) / WIDE; const box = (l, t, w, h) => ({ left: l, top: t, width: w, height: h, right: l + w, bottom: t + h, x: l, y: t });
  const onGrid = () => main.hasAttribute('data-grid-on');
  main.getBoundingClientRect = () => box(LEFT, TOP, WIDE * scale(), 990);
  const card = (id, name, head, r) => { today[id] = r; const go = el('button', 'go', {}, 'Open'), link = el('a', 'lnk', { href: '#ci' }, 'CI'), h = el('div', head, {}, el('b', 'sysname', {}, name), go, link), body = el('div', 'syscardbody', {}, el('table')); const n = el('section', 'sysm', { 'data-card': id }, h, body);
    n.getBoundingClientRect = () => { if (!onGrid()) return box(LEFT + r[0] * scale(), TOP + STRIP + r[1], r[2] * scale(), r[3]); const v = (k) => parseInt(n.style.getPropertyValue(`--g${k}`), 10); const cols = parseInt(main.style.getPropertyValue('--grid-cols'), 10) || 12; const p = (WIDE * scale() + 16) / cols; return box(LEFT + v('x') * p, TOP + STRIP + v('y') * 64, v('w') * p - 16, v('h') * 64 - 16); };
    return n; };
  const cards = { a: ['m:alpha', 'Alpha', 'syshead', [0, 0, 800, 700], grid], b: ['m:beta', 'Beta', 'syshead', [812, 0, 800, 700], grid], u: ['usage', 'Claude usage', 'sysu-head', [0, 712, 800, 240], slots], t: ['tokens', 'Top token use', 'sysu-head', [812, 712, 800, 240], slots] };
  const put = (k) => { const [id, name, head, r, parent] = cards[k]; const old = find(id); const n = card(id, name, head, r); if (old) { old.parentNode.insertBefore(n, old); old.remove(); } else parent.append(n); return n; };
  const find = (id) => doc.querySelector(`[data-card="${id}"]`); for (const k of Object.keys(cards)) put(k);
  const drawer = () => { const n = el('aside', 'panel', {}, el('p', '', {}, 'Ticket')); n.getBoundingClientRect = () => { const v = parseFloat(doc.body.style.getPropertyValue('--pane-drawer')); return box(0, 0, v || 560, 900); }; return n; };
  const dlg = el('div', '', { id: 'dlg' }, el('div', '', { id: 'dlgBody' }, el('div', 'threadsholder'))); dlg.getBoundingClientRect = () => { const v = parseFloat(doc.body.style.getPropertyValue('--pane-dlg-threads')); return box(300, 50, v || 1100, 800); };
  doc.body.append(el('header', '', {}, me), main, drawer(), dlg);

  const win = { listeners: [], innerWidth: W, innerHeight: H, devicePixelRatio: 1, document: doc, fetch: (...a) => desk.fetch(...a), setTimeout, clearTimeout, requestAnimationFrame: (f) => setTimeout(() => f(Date.now()), 0), cancelAnimationFrame: clearTimeout, localStorage: storage, Event: class { constructor(type) { this.type = type; } },
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', paddingLeft: '0px', paddingRight: '0px', paddingTop: '0px', columnGap: '16px', rowGap: '16px', getPropertyValue: () => '' }), addEventListener: (type, fn) => win.listeners.push({ type, fn }), removeEventListener: (type, fn) => { win.listeners = win.listeners.filter((l) => l.type !== type || l.fn !== fn); }, dispatchEvent: (ev) => { for (const l of win.listeners.filter((l) => l.type === ev.type)) l.fn(ev); return true; } };
  const page = { doc, win, desk, storage, main, me, watch: null };
  page.open = () => { page.panes = P.mountPanes({ document: doc, storage, win, observe: (_n, cb) => { page.watch = cb; return { disconnect() { page.watch = null; } }; }, ...old }); return page; };
  page.card = find; page.handles = (sel = '.pane-handle') => doc.querySelectorAll(sel); page.redraw = put; page.gone = (id) => find(id)?.remove(); page.newDrawer = () => { doc.querySelector('.panel')?.remove(); doc.body.append(drawer()); };
  page.size = (w, h = H) => { W = w; win.innerWidth = w; win.innerHeight = h; win.dispatchEvent({ type: 'resize' }); };
  page.cell = (id) => { const n = find(id); return onGrid() && n ? Object.fromEntries('xywh'.split('').map((k) => [k, parseInt(n.style.getPropertyValue(`--g${k}`), 10)])) : null; };
  page.cells = () => Object.fromEntries(doc.querySelectorAll('[data-card]').map((n) => [n.getAttribute('data-card'), page.cell(n.getAttribute('data-card'))])); page.on = onGrid;
  page.pitch = () => (WIDE * scale() + 16) / (parseInt(main.style.getPropertyValue('--grid-cols'), 10) || 12);
  page.pane = (id) => doc.body.style.getPropertyValue(`--pane-${id}`);
  page.head = (id) => find(id).querySelector('.syshead, .sysu-head');
  page.edge = (id, part) => { const all = find(id).querySelectorAll('.pane-handle'); const h = all.find((x) => x.getAttribute('data-edge') === part); if (!h) throw new Error(`no ${part} handle on ${id}: ${JSON.stringify(all.map((x) => x.dataset))}`); return h; };
  const at = (n, x = 0, y = 0) => { const r = n.getBoundingClientRect(); return { clientX: r.left + 20 + x, clientY: r.top + 10 + y, button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse', isPrimary: true }; };
  let from = null;
  page.down = (n, over = {}) => { from = { ...at(n), ...over }; return doc.fire(n, 'pointerdown', from); };
  page.by = (dx, dy, target = doc.body) => doc.fire(target, 'pointermove', { ...from, clientX: from.clientX + dx, clientY: from.clientY + dy });
  page.up = (dx = 0, dy = 0) => doc.fire(doc.body, 'pointerup', { ...from, buttons: 0, clientX: from.clientX + dx, clientY: from.clientY + dy });
  page.drag = async (n, dx, dy) => { await page.down(n); await page.by(dx / 2, dy / 2); await page.by(dx, dy); await page.up(dx, dy); };
  page.key = (n, key, over = {}) => doc.fire(n, 'keydown', { key, ...over });
  page.destroy = () => page.panes?.destroy?.();
  return mount ? page.open() : page;
}
// one page, its first read of the desk done, taken down after the test
export async function openPage(t, opts) { const p = winPage(opts); t.after(() => p.destroy()); await until(() => p.desk.gets() > 0, 'the page reads the saved layout'); await wait(20); return p; }
