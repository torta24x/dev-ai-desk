// Just enough of a browser page for the card and Flow tests: a node tree with attributes, classes, data attributes,
// style variables, simple selectors (tag, .class, [data-x], [attr="v"]) and events with capture and bubble.
const collection = (list) => { const c = { length: list.length, item: (i) => list[i] ?? null, [Symbol.iterator]: () => list[Symbol.iterator]() }; list.forEach((x, i) => { c[i] = x; }); return Object.freeze(c); };
// Δ 2026-12-15 (T-0137 r1): opt-in makeDocument({ strictLists: true }) returns this from querySelectorAll; a real NodeList has item, length, forEach, entries, iteration and index access, but no find, map, filter or some.
function nodeList(items) {
  const l = { length: items.length, item: (i) => items[i] ?? null, forEach: (f, a) => items.forEach((x, i) => f.call(a, x, i, l)), entries: () => items.entries(), keys: () => items.keys(), values: () => items.values(), [Symbol.iterator]: () => items.values() };
  items.forEach((x, i) => { l[i] = x; });
  return l;
}
const hidden = (o) => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value, writable: true, configurable: true, enumerable: false }]));
let pages = 0;
export function makeDocument({ strictLists = false } = {}) {
  const doc = { listeners: [], activeElement: null };
  const on = (owner) => ({
    addEventListener(type, fn, opt) { owner.listeners.push({ type, fn, capture: opt === true || Boolean(opt?.capture) }); },
    removeEventListener(type, fn) { owner.listeners = owner.listeners.filter((l) => !(l.type === type && l.fn === fn)); },
  });
  Object.assign(doc, on(doc));
  const matches = (n, sel) => sel.split(',').some((one) => {
    const s = one.trim();
    let m;
    if ((m = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(s))) {
      const [, k, v] = m;
      if (k.startsWith('data-')) { const key = k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase()); return key in n.dataset && (v === undefined || n.dataset[key] === v); }
      return n.hasAttribute(k) && (v === undefined || n.getAttribute(k) === v);
    }
    if (s.startsWith('.')) return n.classList.contains(s.slice(1));
    return n.tagName.toUpperCase() === s.toUpperCase();
  });
  let made = 0; const make = (tag, ns = null) => {
    const attrs = new Map(); const vars = new Map();
    const cls = () => new Set(String(attrs.get('class') ?? '').split(/\s+/).filter(Boolean));
    const setCls = (set) => attrs.set('class', [...set].join(' '));
    // What a node can do stands on its prototype and its links are not enumerable: an assertion that fails prints every enumerable key, and through
    // the links that was the whole page, tens of GB (TST-T2). nodeNo: so that two nodes are never deepEqual.
    const can = {
      namespaceURI: ns,
      // like the browser's HTMLCollection: indexable and iterable, but no array methods
      get children() { return collection(n.kids); },
      get textContent() { return n.kids.length ? n.kids.map((c) => c.textContent).join('') : n._text; },
      set textContent(v) { n.kids = []; n._text = String(v); },
      get className() { return attrs.get('class') ?? ''; }, set className(v) { attrs.set('class', String(v)); },
      classList: {
        add: (...c) => { const s = cls(); for (const x of c) s.add(x); setCls(s); }, remove: (...c) => { const s = cls(); for (const x of c) s.delete(x); setCls(s); },
        contains: (c) => cls().has(c), toggle: (c, force) => { const s = cls(); const want = force ?? !s.has(c); if (want) s.add(c); else s.delete(c); setCls(s); return want; },
      },
      style: { setProperty: (k, v) => vars.set(k, v), getPropertyValue: (k) => vars.get(k) ?? '', removeProperty: (k) => vars.delete(k) },
      setAttribute: (k, v) => attrs.set(k, String(v)), getAttribute: (k) => attrs.get(k) ?? null, removeAttribute: (k) => attrs.delete(k), hasAttribute: (k) => attrs.has(k),
      append(...kids) { for (let k of kids) { if (k == null || k === '') continue; if (typeof k !== 'object') { const t = make('#text'); t._text = String(k); k = t; } k.remove?.(); k.parentNode = n; n.kids.push(k); } },
      prepend(...kids) { const old = n.kids; n.kids = []; n.append(...kids); for (const k of old) n.kids.push(k); },
      appendChild(k) { n.append(k); return k; },
      insertBefore(k, ref) { k.remove?.(); k.parentNode = n; const i = ref ? n.kids.indexOf(ref) : -1; if (i < 0) n.kids.push(k); else n.kids.splice(i, 0, k); return k; },
      replaceChildren(...kids) { for (const k of n.kids) k.parentNode = null; n.kids = []; n._text = ''; n.append(...kids); },
      remove() { if (n.parentNode) n.parentNode.kids = n.parentNode.kids.filter((k) => k !== n); n.parentNode = null; },
      contains(x) { for (let y = x; y; y = y.parentNode) if (y === n) return true; return false; },
      querySelectorAll(sel) { const out = []; const walk = (x) => { for (const c of x.kids) { if (c.tagName !== '#TEXT' && matches(c, sel)) out.push(c); walk(c); } }; walk(n); return strictLists ? nodeList(out) : out; },
      querySelector(sel) { return n.querySelectorAll(sel)[0] ?? null; },
      closest(sel) { for (let y = n; y && y !== doc; y = y.parentNode) if (y.tagName && matches(y, sel)) return y; return null; },
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 1000, bottom: 600, width: 1000, height: 600 }),
      focus() { doc.activeElement = n; },
      click() { return doc.fire(n, 'click'); },
    };
    const n = Object.create(can, hidden({ ownerDocument: doc, parentNode: null, kids: [], listeners: [] })); Object.assign(can, on(n));
    Object.assign(n, { tagName: ns ? tag : tag.toUpperCase(), nodeNo: ++made, dataset: {}, title: '', hidden: false, _text: '' });
    return n;
  };
  doc.createElement = (tag) => make(tag);
  doc.createElementNS = (ns, tag) => make(tag, ns);
  doc.createTextNode = (s) => { const t = make('#text'); t._text = String(s); return t; };
  doc.body = make('body'); doc.body.parentNode = doc;
  doc.getElementById = (id) => doc.body.querySelectorAll(`[id="${id}"]`)[0] ?? null;
  doc.querySelectorAll = (sel) => doc.body.querySelectorAll(sel);
  doc.querySelector = (sel) => doc.body.querySelector(sel);
  // Capture from the document down to the target, then bubble back up; stopPropagation ends it.
  doc.fire = async (target, type, init = {}) => {
    let stopped = false; const ev = { type, target, defaultPrevented: false, ...init, stopPropagation: () => { stopped = true; }, preventDefault: () => { ev.defaultPrevented = true; } };
    const path = []; for (let x = target; x; x = x.parentNode) path.push(x);
    const waits = [];
    for (const x of [...path].reverse()) { for (const l of x.listeners.filter((l) => l.type === type && (l.capture || x === target))) { if (!stopped) waits.push(l.fn(ev)); } if (stopped) break; }
    if (!stopped) for (const x of path.slice(1)) { for (const l of x.listeners.filter((l) => l.type === type && !l.capture)) { if (!stopped) waits.push(l.fn(ev)); } if (stopped) break; }
    await Promise.all(waits); await new Promise((r) => setTimeout(r, 0));
    return ev;
  };
  Object.defineProperties(doc, hidden(doc)); doc.pageNo = ++pages; // so that two pages are never deepEqual
  return doc;
}
