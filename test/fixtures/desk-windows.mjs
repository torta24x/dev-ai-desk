// Fixture for T-0218 parts 2 and 3 (WIN-T10, T11, T12): the windows of the desk as a fake page for the real public/panes.js and its
// own WINDOWS list. Each window has a box; its size follows the --pane-* variable, as the page CSS does. No network, no server.
import { makeDocument } from '../fake-dom.mjs';
import * as P from '../../public/panes.js';

export const rest = (ms = 40) => new Promise((r) => { setTimeout(r, ms); });
export const mapStore = (seed = {}) => { const m = new Map(Object.entries(seed)); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; };

// ---- selectors: tag, #id, .class, [attr], :not(), :has(), :is(), "a b", "a > b", and lists ----
const cut = (s, at) => { const out = []; let deep = 0, last = 0; for (let i = 0; i < s.length; i++) { if ('(['.includes(s[i])) deep++; else if (')]'.includes(s[i])) deep--; else if (!deep && s[i] === at) { out.push(s.slice(last, i)); last = i + 1; } } return [...out, s.slice(last)].map((x) => x.trim()).filter(Boolean); };
const real = (n) => Boolean(n?.tagName) && n.tagName !== '#TEXT';
function one(n, s) {
  if (!real(n)) return false; const parts = s.match(/^(?:[\w-]+|\*)|#[\w-]+|\.[\w-]+|\[[^\]]+\]|:[\w-]+(?:\((?:[^()]|\([^()]*\))*\))?/g) ?? [];
  if (parts.join('') !== s) throw new Error(`the fixture does not know the selector ${s}`);
  return parts.every((p) => {
    if (p[0] === '#') return n.getAttribute('id') === p.slice(1); if (p[0] === '.') return n.classList.contains(p.slice(1)); if (p === '*') return true;
    if (p[0] === '[') { const [, k, v] = /^\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]$/.exec(p); return n.hasAttribute(k) && (v === undefined || n.getAttribute(k) === v); }
    if (p[0] === ':') { const [, f, a] = /^:([\w-]+)(?:\((.*)\))?$/.exec(p); if (f === 'not') return !is(n, a); if (f === 'is') return is(n, a); if (f === 'has') return inner(n, a.replace(/^>\s*/, '')).some((k) => !a.startsWith('>') || k.parentNode === n); throw new Error(`the fixture does not know :${f}`); }
    return n.tagName.toUpperCase() === p.toUpperCase();
  });
}
function is(n, sel) {
  return cut(sel, ',').some((x) => { const steps = cut(x.replace(/\s*>\s*/g, ' > '), ' '); let at = n; if (!one(at, steps.pop())) return false;
    while (steps.length) { const s = steps.pop(); if (s === '>') { at = at.parentNode; if (!one(at, steps.pop())) return false; } else { do at = at.parentNode; while (real(at) && !one(at, s)); if (!real(at)) return false; } } return true; });
}
const inner = (n, sel) => { const out = []; const walk = (x) => { for (const k of x.kids) { if (real(k) && is(k, sel)) out.push(k); walk(k); } }; walk(n); return out; };

export function deskPage({ W = 1920, H = 1080, saved = {}, user = 'p1' } = {}) {
  const doc = makeDocument(); let focused = null; const frames = []; const events = [];
  const camel = (k) => k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase()); const isData = (k) => k.startsWith('data-');
  const enrich = (n) => {
    const { setAttribute, getAttribute, hasAttribute, removeAttribute } = n;
    n.setAttribute = (k, v) => { if (isData(k)) n.dataset[camel(k)] = String(v); else setAttribute(k, v); }; n.getAttribute = (k) => (isData(k) ? n.dataset[camel(k)] ?? null : getAttribute(k));
    n.hasAttribute = (k) => (isData(k) ? camel(k) in n.dataset : hasAttribute(k)); n.removeAttribute = (k) => { if (isData(k)) delete n.dataset[camel(k)]; else removeAttribute(k); };
    n.matches = (s) => is(n, s); n.closest = (s) => { for (let y = n; real(y); y = y.parentNode) if (is(y, s)) return y; return null; }; n.querySelectorAll = (s) => inner(n, s); n.querySelector = (s) => inner(n, s)[0] ?? null;
    n.focus = () => { focused = n; doc.fire(n, 'focusin'); }; n.setPointerCapture = () => {}; n.releasePointerCapture = () => {}; n.getClientRects = () => (n.closest('[hidden]') || !doc.body.contains(n) ? [] : [n.getBoundingClientRect()]);
    let hid = false; Object.defineProperties(n, { hidden: { get: () => hid, set: (v) => { hid = Boolean(v); if (hid) setAttribute('hidden', ''); else removeAttribute('hidden'); } }, id: { get: () => getAttribute('id') ?? '', set: (v) => setAttribute('id', v) },
      isConnected: { get: () => doc.body.contains(n) }, parentElement: { get: () => (real(n.parentNode) ? n.parentNode : null) }, offsetParent: { get: () => (n.getClientRects().length ? n.parentNode : null) },
      firstElementChild: { get: () => n.kids.find(real) ?? null }, lastElementChild: { get: () => n.kids.filter(real).at(-1) ?? null }, offsetWidth: { get: () => n.getBoundingClientRect().width }, offsetHeight: { get: () => n.getBoundingClientRect().height } });
    return n;
  };
  enrich(doc.body); const make = doc.createElement; doc.createElement = (t) => enrich(make(t)); doc.querySelectorAll = (s) => inner(doc.body, s); doc.querySelector = (s) => inner(doc.body, s)[0] ?? null; doc.getElementById = (id) => doc.querySelector(`#${id}`);
  Object.defineProperty(doc, 'activeElement', { get: () => (focused && doc.body.contains(focused) ? focused : doc.body), set: () => {} }); doc.visibilityState = 'visible'; doc.documentElement = doc.body;
  const cssVar = (id) => doc.body.style.getPropertyValue(`--pane-${id}`);

  /** el('aside.panel.apanel#x[data-a=b]', { l, t, w, h, W: axis id, H: axis id }, ...children): the box is the saved size, else w and h. */
  const el = (what, box = null, ...kids) => {
    const n = doc.createElement(/^[\w-]+/.exec(what)[0]); for (const [, c] of what.matchAll(/\.([\w-]+)/g)) n.classList.add(c); for (const [, i] of what.matchAll(/#([\w-]+)/g)) n.setAttribute('id', i); for (const [, k, v] of what.matchAll(/\[([\w-]+)=?([^\]]*)\]/g)) n.setAttribute(k, v);
    n.append(...kids); if (!box) return n; n.box = box;
    n.getBoundingClientRect = () => { const b = n.box; const v = (x) => (typeof x === 'function' ? x(W, H) : x); const w = (b.W && parseFloat(cssVar(b.W))) || v(b.w); const h = (b.H && parseFloat(cssVar(b.H))) || v(b.h); const l = b.mid ? (W - w) / 2 : b.r !== undefined ? W - b.r - w : v(b.l ?? 0); const t = b.mid && b.t === undefined ? (H - h) / 2 : v(b.t ?? 0); return { left: l, top: t, width: w, height: h, right: l + w, bottom: t + h, x: l, y: t }; };
    return n;
  };
  const storage = mapStore(Object.keys(saved).length ? { [`desk-layout:${user}`]: JSON.stringify({ rev: 3, pages: saved, pending: {} }), 'desk-layout-who': user } : {});
  const calls = []; const record = { rev: Object.keys(saved).length ? 3 : 0, pages: structuredClone(saved) };
  const fetch = async (path, o = {}) => { const body = o.body ? JSON.parse(o.body) : null; calls.push({ method: o.method ?? 'GET', body }); if (body) { record.rev++; for (const [k, v] of Object.entries(body.set ?? {})) { const tab = (record.pages[body.tab] ??= {}); if (v === null) delete tab[k]; else tab[k] = v; } if (body.reset === true) delete record.pages[body.tab]; } return { ok: true, status: 200, json: async () => structuredClone({ who: user, ...record }) }; };
  const me = el('select#me'); me.value = user;
  const win = { ears: [], document: doc, localStorage: storage, fetch, devicePixelRatio: 1, setTimeout, clearTimeout, get innerWidth() { return W; }, get innerHeight() { return H; }, requestAnimationFrame: (f) => { frames.push(f); return frames.length; }, cancelAnimationFrame: () => {},
    matchMedia: (q) => { const [, side, px] = /(min|max)-width:\s*([\d.]+)px/.exec(q) ?? []; return { matches: side === 'max' ? W <= Number(px) : side === 'min' ? W >= Number(px) : false, addEventListener() {}, removeEventListener() {} }; },
    // the chat lies over the graph under 1700 px (branch-dial.css)
    getComputedStyle: (n) => ({ display: 'block', visibility: 'visible', position: n.classList?.contains('brside') && W < 1700 ? 'absolute' : 'static', paddingLeft: '0px', paddingRight: '0px', paddingTop: '0px', columnGap: '12px', getPropertyValue: () => '' }),
    Event: class { constructor(type) { this.type = type; } }, addEventListener: (type, fn) => win.ears.push({ type, fn }), removeEventListener: (type, fn) => { win.ears = win.ears.filter((x) => x.type !== type || x.fn !== fn); }, dispatchEvent: (ev) => { events.push(ev.type); for (const x of win.ears.filter((x) => x.type === ev.type)) x.fn(ev); return true; } };
  doc.defaultView = win; let look = null;
  const page = { doc, win, el, storage, calls, events, cssVar, size: (id) => parseFloat(cssVar(id)) || null, redraw: () => look?.(), posts: () => calls.filter((c) => c.body).map((c) => c.body), stored: () => Object.assign({}, ...Object.values(record.pages)),
    /** one frame of the browser */ frame: () => { for (const f of frames.splice(0)) f(0); }, waiting: () => frames.length,
    put: (...kids) => { doc.body.append(...kids); look?.(); }, resize: (w, h = H) => { W = w; H = h; win.dispatchEvent({ type: 'resize' }); events.pop(); },
    open: async () => { page.panes = P.mountPanes({ document: doc, storage, win, fetch, observe: (_, cb) => { look = cb; return { disconnect() { look = null; } }; } }); await rest(20); page.frame(); return page; },
    handles: (id) => doc.querySelectorAll('.pane-handle').filter((h) => h.dataset.pane === id || h.dataset.paneY === id),
    /** the edge (not the corner) of an axis */ edge: (id) => page.handles(id).find((h) => !h.dataset.paneY && h.dataset.pane === id) ?? null,
    /** A press as the browser sends it: no mousedown when the page took the pointerdown. */
    press: async (n, x = 0, y = 0) => { from = { clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 1, isPrimary: true }; const ev = await doc.fire(n, 'pointerdown', from); if (!ev.defaultPrevented) await doc.fire(n, 'mousedown', from); return ev; },
    move: (dx, dy) => doc.fire(doc.body, 'pointermove', { ...from, clientX: from.clientX + dx, clientY: from.clientY + dy }), lift: () => doc.fire(doc.body, 'pointerup', { ...from, buttons: 0 }),
    drag: async (n, dx, dy) => { await page.press(n, 500, 500); await page.move(dx / 2, dy / 2); await page.move(dx, dy); await page.lift(); page.frame(); }, key: (n, key) => doc.fire(n, 'keydown', { key }), close: () => page.panes?.destroy() };
  let from = null; doc.body.append(el('header', null, me));
  return page;
}
export async function openDesk(t, opts, ...build) { const p = deskPage(opts); p.doc.body.append(...build.flatMap((f) => f(p))); await p.open(); t.after(p.close); return p; }

/** The Branches page with a branch open: details on the left, the chat on the right, 16 px at the sides, 12 px between the parts. graph = what is left for the dial. */
// inset (Delta 2026-12-29, T-0336): px at each side of the page, 16 as before; with the side tabs 88 at 1920 and 72 at 1366. branchPageIn(88) builds that page.
export const graph = (p, W = 1920, chat = true) => W - 2 * (p.inset ?? 16) - 12 - p.details.getBoundingClientRect().width - (chat ? 12 + p.side.getBoundingClientRect().width : 0);
export const branchPageIn = (inset) => (p) => { p.inset = inset; return branchPage(p); };
export const branchPage = (p) => {
  const { el, inset = 16 } = p; const TOP = 120; const high = (_, H) => H - TOP;
  const frame = el('div.bdframe', { l: inset + 16, t: 300, w: 240, h: 270, H: 'bdframe-h' }, el('div.bdpic')); const details = el('aside.bdwin#brPanel[role=dialog]', { l: inset, t: TOP, w: 518, h: high, W: 'bdwin-w', H: 'bdwin-h' }, el('div.bdscroll', null, frame));
  const chat = el('section.cht', { r: inset, t: TOP, w: 456, h: high, W: 'chat-w', H: 'chat-h' }, el('div.chtlist')); const side = el('div.brside', { r: inset, t: TOP, w: 456, h: high, W: 'chat-w', H: 'chat-h' }, chat);
  Object.assign(p, { details, chat, side, frameEl: frame }); return [el('main#branchesMain', null, el('section.branches[data-panel=open]', null, el('div.brbody', { l: inset, t: TOP, w: (W) => W - 2 * inset, h: high }, details, el('div.brscroll[data-testid=scrollport]'), side)))];
};
export const foldChat = (p, yes) => { if (yes) { p.chat.setAttribute('data-folded', '1'); p.chat.box = p.side.box = { ...p.chat.box, w: 36, W: null }; } else { p.chat.removeAttribute('data-folded'); p.chat.box = p.side.box = { ...p.chat.box, w: 456, W: 'chat-w' }; } p.win.dispatchEvent({ type: 'resize' }); p.events.pop(); };
