// Dev Desk resizable panes (T-0120 addendum): one drag handle per pane, keyboard and pointer, saved per tab.
// An ES module with no imports and no side effects at import; the pure helpers are exported for the unit test.
// Values live as CSS custom properties on document.body; ui.css and ui-views.css consume them.
const STEP_PX = 16;

export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

export function keyDelta(orientation, key) {
  if (key === 'Home') return 'min';
  if (key === 'End') return 'max';
  if (orientation === 'vertical') return key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : null;
  if (orientation === 'horizontal') return key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : null;
  return null;
}

export function stepValue(v, key, spec) {
  const d = keyDelta(spec.orientation, key);
  if (d === null) return null;
  if (d === 'min') return spec.min;
  if (d === 'max') return spec.max;
  const sign = spec.sign ?? 1;
  return clamp(v + d * sign * (STEP_PX / (spec.unitPx || 1)), spec.min, spec.max);
}

export function dragValue(start, deltaPx, spec) {
  const sign = spec.sign ?? 1; const scale = spec.scale ?? 1;
  return clamp(start + sign * scale * deltaPx / (spec.unitPx || 1), spec.min, spec.max);
}

const keyOf = (tab) => `desk-panes:${tab}`;

export function loadPanes(storage, tab) {
  try {
    const o = JSON.parse(storage?.getItem(keyOf(tab)) ?? 'null');
    if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
    const out = {};
    for (const [k, v] of Object.entries(o)) if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    return out;
  } catch { return {}; }
}

export function savePane(storage, tab, id, value) {
  try {
    const o = loadPanes(storage, tab);
    if (value == null) delete o[id]; else o[id] = value;
    if (Object.keys(o).length) storage.setItem(keyOf(tab), JSON.stringify(o)); else storage.removeItem(keyOf(tab));
  } catch { /* storage blocked: the size lasts this visit only */ }
}

export const PANES = [
  { id: 'dual', tab: 'desk', label: 'Board and Activity split', orientation: 'vertical', unit: 'fraction', min: 0.75, max: 0.95, vars: ['--pane-dual', '--pane-dual-narrow'], scale: 1 },
  { id: 'filters', tab: 'desk', label: 'Filters height', orientation: 'horizontal', unit: 'px', min: 160, max: (W, H) => 0.8 * H, vars: ['--pane-filters'], scale: 1 },
  { id: 'stage', tab: 'desk', label: 'Graph height', orientation: 'horizontal', unit: 'px', min: 240, max: (W, H) => H - 160, vars: ['--pane-stage'], scale: 1 },
  { id: 'agents', tab: 'desk', label: 'Agents and tasks split', orientation: 'vertical', unit: '%', min: 20, max: 80, vars: ['--pane-agents'], scale: 1 },
  { id: 'drawer', tab: 'desk', label: 'Drawer width', orientation: 'vertical', unit: 'px', min: 400, max: (W) => Math.min(900, 0.9 * W), vars: ['--pane-drawer'], scale: 1 },
  { id: 'threads', tab: 'threads', label: 'Threads height', orientation: 'horizontal', unit: 'px', min: 160, max: (W, H) => 0.7 * H, vars: ['--pane-threads'], scale: 1 },
  { id: 'dlg-threads', tab: 'threads', label: 'Threads dialog width', orientation: 'vertical', unit: 'px', min: 560, max: (W) => 0.94 * W, vars: ['--pane-dlg-threads'], scale: 2 },
  { id: 'dlg-accounts', tab: 'accounts', label: 'Accounts dialog width', orientation: 'vertical', unit: 'px', min: 560, max: (W) => 0.94 * W, vars: ['--pane-dlg-accounts'], scale: 2 },
  { id: 'ucard', tab: 'usage', label: 'Card width', orientation: 'vertical', unit: 'px', min: 320, max: 960, vars: ['--pane-ucard'], scale: 1 },
];

const TABS = ['desk', 'threads', 'accounts', 'usage'];
const kidsOf = (el) => [...(el?.children ?? [])].filter((c) => c.tagName !== '#TEXT');
const hasClass = (el, c) => Boolean(el?.classList?.contains(c));
const isHandle = (el) => hasClass(el, 'pane-handle');

export const defaultObserve = (el, cb) => {
  if (typeof MutationObserver !== 'function' || !el) return null;
  let queued = false;
  const later = (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(fn, 16));
  const mo = new MutationObserver((records) => {
    if (!records.some((r) => !r.target?.closest?.('svg'))) return;
    if (queued) return;
    queued = true;
    later(() => { queued = false; cb(); });
  });
  mo.observe(el, { childList: true, subtree: true });
  return mo;
};

export function mountPanes({ document, storage, win = globalThis, observe = defaultObserve } = {}) {
  const W = () => win.innerWidth || 1920;
  const H = () => win.innerHeight || 1080;
  const body = document.body;
  const byId = Object.fromEntries(PANES.map((p) => [p.id, p]));
  const saved = {};
  let alive = true; let drag = null;
  for (const t of TABS) Object.assign(saved, loadPanes(storage, t));

  const bound = (p) => ({ min: typeof p.min === 'function' ? p.min(W(), H()) : p.min, max: typeof p.max === 'function' ? p.max(W(), H()) : p.max });
  const fmt = (p, v) => (p.unit === 'px' ? `${Math.round(v)}px` : p.unit === '%' ? `${+v.toFixed(2)}%` : `${+v.toFixed(4)}`);
  const rect = (el) => el?.getBoundingClientRect?.() ?? { width: 0, height: 0 };
  const cardsEl = () => document.getElementById('cards');
  const focusedCard = () => kidsOf(cardsEl()).filter((c) => hasClass(c, 'dcard')).find((c) => !hasClass(c, 'narrow')) ?? null;
  const dualSign = () => { const dc = kidsOf(cardsEl()).filter((c) => hasClass(c, 'dcard')); return focusedCard() === dc[0] ? 1 : -1; };
  const prevSibling = (h) => { const k = kidsOf(h.parentNode); const i = k.indexOf(h); return i > 0 ? k[i - 1] : null; };

  // The card basis is v * (content width - gap): .dual padding and gap come from the live style.
  const dualSpace = () => {
    const el = cardsEl(); const cs = el && win.getComputedStyle ? win.getComputedStyle(el) : null;
    const n = (x) => parseFloat(x) || 0;
    return rect(el).width - (cs ? n(cs.paddingLeft) + n(cs.paddingRight) + n(cs.columnGap) : 12);
  };
  const unitPx = (p, h) => {
    if (p.unit === 'px') return 1;
    const c = p.id === 'dual' ? dualSpace() : rect(h?.parentNode).width / 100;
    return c > 0 ? c : 1;
  };
  const target = (p, h) => (p.id === 'dual' ? cardsEl() : p.id === 'filters' ? document.getElementById('filters')
    : (p.id === 'stage' || p.id === 'threads') ? prevSibling(h) : p.id === 'dlg-threads' || p.id === 'dlg-accounts' ? document.getElementById('dlg') : h.parentNode);
  const measure = (p, h) => {
    if (p.id === 'ucard') return 420;
    if (p.id === 'dual') { const f = focusedCard(); return rect(f).width / unitPx(p, h); }
    if (p.id === 'agents') { const first = kidsOf(h.parentNode).find((c) => !isHandle(c)); return rect(first).width / unitPx(p, h); }
    const r = rect(target(p, h));
    return p.orientation === 'vertical' ? r.width : r.height;
  };
  const current = (p, h) => (p.id in saved ? saved[p.id] : measure(p, h));

  const setVars = (p, v) => {
    body.style.setProperty(p.vars[0], fmt(p, v));
    if (p.id === 'dual') body.style.setProperty(p.vars[1], `${+(1 - v).toFixed(4)}`);
  };
  const apply = (id, v) => { const p = byId[id]; if (!p) return; const b = bound(p); const val = clamp(v, b.min, b.max); saved[id] = val; setVars(p, val); };
  const reset = (p) => { for (const n of p.vars) body.style.removeProperty(n); delete saved[p.id]; savePane(storage, p.tab, p.id, null); };

  const setAttr = (el, k, v) => { if (el.getAttribute(k) !== String(v)) el.setAttribute(k, String(v)); };
  const shown = (p, v) => (p.unit === 'px' ? Math.round(v) : +v.toFixed(2));
  const refresh = (h) => {
    const p = byId[h.dataset.pane]; if (!p) return;
    const b = bound(p);
    setAttr(h, 'aria-valuemin', shown(p, b.min)); setAttr(h, 'aria-valuemax', shown(p, b.max));
    setAttr(h, 'aria-valuenow', shown(p, current(p, h)));
  };

  const makeHandle = (p) => {
    const h = document.createElement('div');
    h.className = 'pane-handle';
    h.setAttribute('role', 'separator'); h.setAttribute('tabindex', '0');
    h.dataset.pane = p.id;
    h.setAttribute('aria-orientation', p.orientation);
    h.setAttribute('aria-label', `Resize ${p.label}`);
    return h;
  };
  const insertAfter = (x, h) => { const k = kidsOf(x.parentNode); const i = k.indexOf(x); x.parentNode.insertBefore(h, k[i + 1] ?? null); };
  const has = (parent, id) => kidsOf(parent).some((c) => isHandle(c) && c.dataset.pane === id);

  const ensure = () => {
    if (!alive) return;
    const add = (p, place) => { place(makeHandle(byId[p])); };
    const cards = cardsEl();
    if (cards && !has(cards, 'dual')) {
      const dc = kidsOf(cards).filter((c) => hasClass(c, 'dcard'));
      if (dc.length >= 2) add('dual', (h) => cards.insertBefore(h, dc[1]));
    }
    const filters = document.getElementById('filters');
    if (filters && !has(filters, 'filters')) add('filters', (h) => filters.append(h));
    for (const s of document.querySelectorAll('.fstage')) {
      if (!s.parentNode) continue;
      const k = kidsOf(s.parentNode); const nx = k[k.indexOf(s) + 1];
      if (!(isHandle(nx) && nx.dataset.pane === 'stage')) add('stage', (h) => insertAfter(s, h));
    }
    for (const g of document.querySelectorAll('.fgrid2')) {
      const t = kidsOf(g).find((c) => hasClass(c, 'ftasks'));
      if (t && !has(g, 'agents')) add('agents', (h) => g.insertBefore(h, t));
    }
    for (const pn of document.querySelectorAll('.panel')) if (!has(pn, 'drawer')) add('drawer', (h) => pn.append(h));
    for (const th of document.querySelectorAll('.threadsholder')) {
      if (!th.parentNode) continue;
      const k = kidsOf(th.parentNode); const nx = k[k.indexOf(th) + 1];
      if (!(isHandle(nx) && nx.dataset.pane === 'threads')) add('threads', (h) => insertAfter(th, h));
    }
    const dlg = document.getElementById('dlg');
    if (dlg) for (const id of ['dlg-threads', 'dlg-accounts']) if (!has(dlg, id)) add(id, (h) => dlg.append(h));
    const um = document.getElementById('usageMain');
    const uc = um ? um.querySelectorAll('.ucard')[0] : null;
    if (uc && !has(uc, 'ucard')) add('ucard', (h) => uc.append(h));
    for (const h of document.querySelectorAll('.pane-handle')) refresh(h);
  };

  const active = (p) => {
    if (p.id !== 'dlg-threads' && p.id !== 'dlg-accounts') return true;
    const bodyEl = document.getElementById('dlgBody'); if (!bodyEl) return false;
    return p.id === 'dlg-threads' ? bodyEl.querySelectorAll('.threadsholder').length > 0 : bodyEl.contains(document.getElementById('accLive'));
  };
  const specFor = (p, h) => ({ orientation: p.orientation, ...bound(p), unitPx: unitPx(p, h), sign: p.id === 'dual' ? dualSign() : 1, scale: p.scale ?? 1 });
  const handleOf = (ev) => { const t = ev.target; return t?.closest?.('.pane-handle') ?? (isHandle(t) ? t : null); };

  const onKey = (ev) => {
    const h = handleOf(ev); const p = h && byId[h.dataset.pane];
    if (!p || !active(p)) return;
    const next = stepValue(current(p, h), ev.key, specFor(p, h));
    if (next === null) return;
    ev.preventDefault?.();
    apply(p.id, next); savePane(storage, p.tab, p.id, saved[p.id]); refresh(h);
  };
  const onDown = (ev) => {
    if ((ev.button ?? 0) !== 0) return;
    const h = handleOf(ev); const p = h && byId[h.dataset.pane];
    if (!p) return;
    ev.preventDefault?.();
    h.focus?.();
    if (!active(p)) return;
    h.setPointerCapture?.(ev.pointerId);
    drag = { p, spec: specFor(p, h), start: current(p, h), x: ev.clientX ?? 0, y: ev.clientY ?? 0 };
    body.classList.add('resizing');
  };
  const onMove = (ev) => {
    if (!drag) return;
    const d = drag.p.orientation === 'vertical' ? (ev.clientX ?? 0) - drag.x : (ev.clientY ?? 0) - drag.y;
    apply(drag.p.id, dragValue(drag.start, d, drag.spec));
    for (const h of document.querySelectorAll('.pane-handle')) if (h.dataset.pane === drag.p.id) refresh(h);
  };
  const onUp = () => {
    if (!drag) return;
    const { p } = drag; drag = null;
    body.classList.remove('resizing');
    if (p.id in saved) savePane(storage, p.tab, p.id, saved[p.id]);
    for (const h of document.querySelectorAll('.pane-handle')) if (h.dataset.pane === p.id) refresh(h);
  };
  const onDbl = (ev) => {
    const h = handleOf(ev); const p = h && byId[h.dataset.pane];
    if (!p) return;
    reset(p);
    for (const x of document.querySelectorAll('.pane-handle')) if (x.dataset.pane === p.id) refresh(x);
  };
  const listeners = [['keydown', onKey], ['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp], ['dblclick', onDbl]];
  for (const [t, fn] of listeners) document.addEventListener(t, fn);

  for (const p of PANES) if (p.id in saved) apply(p.id, saved[p.id]);
  ensure();
  const obs = typeof observe === "function" ? observe(body, ensure) : null;

  const destroy = () => {
    alive = false; drag = null;
    for (const [t, fn] of listeners) document.removeEventListener(t, fn);
    obs?.disconnect?.();
    for (const h of document.querySelectorAll('.pane-handle')) h.remove();
    body.classList.remove('resizing');
  };
  return { ensure, destroy, apply };
}
