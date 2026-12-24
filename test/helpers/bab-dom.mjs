// Dev Desk T-0240: what the hover card needs of a browser and test/fake-dom.mjs does not have. A layer on that file, which stays as it is:
// data attributes and title, id, hidden, tabIndex and open are one thing with their attributes (a dataset key such as "branch-facts" throws, as in a browser);
// selectors with several parts; a window at the end of the event path; stopImmediatePropagation; a clock the test moves; boxes with a size.
import { makeDocument } from '../fake-dom.mjs';

const kebab = (k) => { if (/-[a-z]/.test(k)) throw new SyntaxError(`dataset key "${k}": a browser refuses a hyphen before a small letter`); return `data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`; };
const PART = /^(\*|[\w-]+)|^#([\w-]+)|^\.([\w-]+)|^\[([\w-]+)(?:([\^*$]?)=(?:"([^"]*)"|'([^']*)'|([\w-]+)))?\]|^:(not|is)\(([^()]*)\)|^:([\w-]+)/;
function fits(n, compound) {
  for (let s = compound; s;) {
    const m = PART.exec(s); if (!m) throw new SyntaxError(`selector "${compound}"`); s = s.slice(m[0].length);
    if (m[1]) { if (m[1] !== '*' && n.tagName.toUpperCase() !== m[1].toUpperCase()) return false; } else if (m[2]) { if (n.getAttribute('id') !== m[2]) return false; } else if (m[3]) { if (!n.classList.contains(m[3])) return false; } else if (m[4]) {
      const has = n.getAttribute(m[4]), want = m[6] ?? m[7] ?? m[8]; if (has === null) return false;
      if (want !== undefined && !(m[5] === '^' ? has.startsWith(want) : m[5] === '*' ? has.includes(want) : m[5] === '$' ? has.endsWith(want) : has === want)) return false;
    } else if (m[9]) { const any = m[10].split(',').some((x) => fits(n, x.trim())); if (any === (m[9] === 'not')) return false; } else if (/^focus/.test(m[11])) { if (n.ownerDocument.activeElement !== n || (m[11] === 'focus-visible' && n.ownerDocument.byPress)) return false; } else throw new SyntaxError(`selector ":${m[11]}" is not known to bab-dom`);
  }
  return true;
}
const up = (n) => (n.parentNode?.tagName ? n.parentNode : null);
export function matches(n, sel) {
  return sel.split(/,(?![^(\[]*[)\]])/).some((one) => {
    const parts = one.trim().replace(/\s*>\s*/g, ' > ').split(/\s+(?![^\[]*\])/); const at = (x, i) => {
      if (!fits(x, parts[i])) return false; if (i === 0) return true;
      if (parts[i - 1] === '>') { const p = up(x); return Boolean(p) && at(p, i - 2); }
      for (let p = up(x); p; p = up(p)) if (at(p, i - 1)) return true; return false;
    };
    return at(n, parts.length - 1);
  });
}
const own = (n, props) => { for (const [k, d] of Object.entries(props)) Object.defineProperty(n, k, { configurable: true, enumerable: false, ...(typeof d === 'function' ? { value: d, writable: true } : d) }); };
const flag = (k) => ({ get() { return this.hasAttribute(k); }, set(v) { if (v) this.setAttribute(k, ''); else this.removeAttribute(k); } });
const word = (k) => ({ get() { return this.getAttribute(k) ?? ''; }, set(v) { this.setAttribute(k, v); } });

export function browserPage({ width = 1000, height = 700, cardSize = [320, 100] } = {}) {
  const doc = makeDocument(); const raw = { el: doc.createElement, ns: doc.createElementNS };
  const inside = (n) => { for (let x = n; x; x = x.parentNode) if (x === doc) return true; return false; };
  const px = (n, k) => { const v = parseFloat(n.style[k] ?? ''); const w = parseFloat(n.style.getPropertyValue?.(k) ?? ''); return Number.isFinite(v) ? v : w; };
  const rectOf = (n) => {
    if (n.box) return n.box; if (!n.classList.contains('bacard')) return { left: 0, top: 0, width: 0, height: 0 };
    const [w, h] = n.size ?? cardSize; const l = px(n, 'left'), t = px(n, 'top'), r = px(n, 'right'), b = px(n, 'bottom');
    return { left: Number.isFinite(l) ? l : Number.isFinite(r) ? width - r - w : 0, top: Number.isFinite(t) ? t : Number.isFinite(b) ? height - b - h : 0, width: w, height: h };
  };
  const upgrade = (n, svg = false) => {
    const data = new Proxy({}, { get: (_, k) => (typeof k === 'string' ? n.getAttribute(kebab(k)) ?? undefined : undefined), set: (_, k, v) => { n.setAttribute(kebab(k), v); return true; }, has: (_, k) => typeof k === 'string' && n.hasAttribute(kebab(k)), deleteProperty: (_, k) => { n.removeAttribute(kebab(k)); return true; } });
    own(n, { dataset: { get: () => data, set(v) { Object.assign(data, v); } }, ...(svg ? {} : { title: word('title') }), id: word('id'), hidden: flag('hidden'), open: flag('open'), tabIndex: { get() { return n.hasAttribute('tabindex') ? Number(n.getAttribute('tabindex')) : -1; }, set(v) { n.setAttribute('tabindex', v); } },
      isConnected: { get: () => inside(n), set() {} }, isContentEditable: { get() { for (let x = n; x?.getAttribute; x = x.parentNode) { const v = x.getAttribute('contenteditable'); if (v !== null) return v !== 'false'; } return false; } }, parentElement: { get: () => up(n) },
      matches: (sel) => matches(n, sel), closest(sel) { for (let x = n; x?.tagName; x = x.parentNode) if (matches(x, sel)) return x; return null; },
      querySelectorAll(sel) { const out = []; const walk = (x) => { for (const c of x.kids) { if (c.tagName !== '#TEXT' && matches(c, sel)) out.push(c); walk(c); } }; walk(n); return out; }, querySelector(sel) { return n.querySelectorAll(sel)[0] ?? null; },
      replaceWith(...k) { const p = n.parentNode; for (const x of k) p.insertBefore(typeof x === 'object' ? x : doc.createTextNode(x), n); n.remove(); }, toggleAttribute(k, on = !n.hasAttribute(k)) { if (on) n.setAttribute(k, ''); else n.removeAttribute(k); return on; },
      getBoundingClientRect() { const r = rectOf(n); return { ...r, x: r.left, y: r.top, right: r.left + r.width, bottom: r.top + r.height }; }, offsetWidth: { get: () => rectOf(n).width }, offsetHeight: { get: () => rectOf(n).height },
      ...(svg ? {} : { onclick: { value: null, writable: true } }) });
    return n;
  };
  own(doc, { createElement: (tag) => upgrade(raw.el(tag)), createElementNS: (ns, tag) => upgrade(raw.ns(ns, tag), true), querySelectorAll: (sel) => doc.body.querySelectorAll(sel), querySelector: (sel) => doc.body.querySelector(sel), getElementById: (id) => doc.body.querySelector(`[id="${id}"]`), nodeType: { value: 9 } });
  upgrade(doc.body); const root = upgrade(raw.el('html')); own(doc, { documentElement: { value: root } }); own(root, { clientWidth: { get: () => width }, clientHeight: { get: () => height } });

  // Listeners of the document and the window as a browser keeps them: one taken off with the wrong capture stays.
  const holder = (o) => { const list = []; own(o, { heard: { value: list }, addEventListener(type, fn, opt) { const capture = opt === true || Boolean(opt?.capture); if (!list.some((l) => l.type === type && l.fn === fn && l.capture === capture)) list.push({ type, fn, capture, once: Boolean(opt?.once) }); opt?.signal?.addEventListener('abort', () => o.removeEventListener(type, fn, capture)); },
    removeEventListener(type, fn, opt) { const capture = opt === true || Boolean(opt?.capture); const i = list.findIndex((l) => l.type === type && l.fn === fn && l.capture === capture); if (i >= 0) list.splice(i, 1); } }); return list; };
  const clock = makeClock(); const win = { innerWidth: width, innerHeight: height, document: doc, navigator: {}, ...clock.timers, getComputedStyle: (n) => n.style, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) };
  holder(doc); holder(win);
  const heard = (o) => o.heard ?? o.listeners ?? [];
  function fire(target, type, init = {}) {
    let stop = false, now = false; const path = []; for (let x = target; x; x = x.parentNode) path.push(x); if (inside(target) || target === doc) path.push(win); if (target === win) path.splice(0, path.length, win);
    const ev = { type, target, defaultPrevented: false, isComposing: false, cancelable: true, bubbles: true, ...init, composedPath: () => [...path], stopPropagation() { stop = true; }, stopImmediatePropagation() { stop = now = true; }, preventDefault() { ev.defaultPrevented = true; } }; Object.defineProperty(ev, 'waits', { value: [], enumerable: false });
    const run = (x, capture) => { ev.currentTarget = x; for (const l of [...heard(x)]) { if (now) return; if (l.type !== type || l.capture !== capture) continue; if (l.once) x.removeEventListener(type, l.fn, l.capture); ev.waits.push(typeof l.fn === 'function' ? l.fn(ev) : l.fn.handleEvent(ev)); } if (!capture && !now && typeof x[`on${type}`] === 'function') ev.waits.push(x[`on${type}`](ev)); };
    for (const x of [...path].reverse()) { if (stop) return ev; run(x, true); } for (const x of path) { if (stop) return ev; run(x, false); } return ev;
  }
  own(doc, { fire: async (n, type, init) => { const ev = fire(n, type, init); await Promise.all(ev.waits); await new Promise((r) => setImmediate(r)); return ev; } });
  const el = (tag, attrs = {}, ...kids) => { const n = tag === 'svg' || attrs.svg ? doc.createElementNS('http://www.w3.org/2000/svg', tag) : doc.createElement(tag); for (const [k, v] of Object.entries(attrs)) if (k === 'box') n.box = { left: v[0], top: v[1], width: v[2], height: v[3] }; else if (k !== 'svg') n.setAttribute(k, v); n.append(...kids); return n; };

  // The pointer and the focus, with the events in the order a browser sends them.
  let under = null, spot = [10, 10]; const at = () => ({ clientX: spot[0], clientY: spot[1], pointerType: 'mouse', isPrimary: true, pointerId: 1 });
  const point = (n, x = spot[0] + 1 /* a hand that goes to another element moves */, y = spot[1]) => { const from = under && inside(under) ? under : null; spot = [x, y]; if (from) fire(from, 'pointerout', { ...at(), relatedTarget: n }); under = n; if (n) { fire(n, 'pointerover', { ...at(), relatedTarget: from }); fire(n, 'pointermove', at()); } };
  const settleUnder = (n) => { under = n; }; // the page changed under a still pointer: no event
  const slide = (n) => { const from = under && inside(under) ? under : null; if (from) fire(from, 'pointerout', { ...at(), relatedTarget: n }); under = n; fire(n, 'pointerover', { ...at(), relatedTarget: from }); }; // the same, and the browser says so: the old place, no pointermove
  const pointAt = () => (under && inside(under) ? under : doc.body); own(doc, { elementFromPoint: pointAt });
  const focus = (n, byPress = false) => { const had = doc.activeElement; if (had === n) return; own(doc, { byPress: { value: byPress } }); if (had && inside(had)) fire(had, 'focusout', { relatedTarget: n }); doc.activeElement = n; if (n && n !== doc.body) fire(n, 'focusin', { relatedTarget: had }); };
  const press = (n) => { fire(n, 'pointerdown', at()); fire(n, 'mousedown', at()); focus(n, true); fire(n, 'pointerup', at()); return fire(n, 'click', at()); }; // the focus of a press is not :focus-visible
  return { doc, win, clock, fire, el, point, slide, settleUnder, pointAt, focus, press, body: doc.body };
}

const REAL = Object.fromEntries(['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame'].map((k) => [k, globalThis[k]]));
// Timers that move only when the test says so; for the window and, with take(), for the globals of this process too.
export function makeClock() {
  let now = 0, last = 0; const jobs = new Map(); const put = (fn, ms, every, args) => { jobs.set(++last, { fn: () => fn(...args), at: now + Math.max(0, Number(ms) || 0), every }); return last; };
  const drop = (id) => { jobs.delete(id); };
  const timers = { setTimeout: (fn, ms = 0, ...a) => put(fn, ms, 0, a), clearTimeout: drop, setInterval: (fn, ms = 0, ...a) => put(fn, ms, Math.max(1, Number(ms) || 1), a), clearInterval: drop, requestAnimationFrame: (fn) => put(fn, 16, 0, [now]), cancelAnimationFrame: drop };
  const pass = (ms, each = null) => { const end = now + ms; for (;;) { const next = [...jobs].filter(([, j]) => j.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0]; if (!next) break; const [id, j] = next; now = Math.max(now, j.at); if (j.every) j.at = now + j.every; else jobs.delete(id); j.fn(); each?.(); } now = end; each?.(); };
  const take = (t) => { Object.assign(globalThis, timers); t.after(() => { for (const [k, v] of Object.entries(REAL)) if (v === undefined) delete globalThis[k]; else globalThis[k] = v; }); };
  return { timers, pass, take, jobs, get now() { return now; } };
}
