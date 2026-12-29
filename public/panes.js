// Dev Desk resizable panes (T-0120 addendum): one drag handle per pane, keyboard and pointer, saved per tab.
// Δ 2026-12-22 (T-0218): owner 12-22 "each section window ... should be adjustable ... placeable anywhere": windows with edge and
// corner handles, a card grid, and one saved layout per person on the desk server with a copy in the browser.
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
  // Delta 2026-12-29 (T-0336): off = no handle, no variable, no mark; a value kept from before is read, never shown and never deleted by itself
  { id: 'dual', off: true, tab: 'desk', label: 'Board and Activity split', orientation: 'vertical', unit: 'fraction', min: 0.75, max: 0.95, vars: ['--pane-dual', '--pane-dual-narrow'], scale: 1 },
  { id: 'filters', tab: 'desk', label: 'Filters height', orientation: 'horizontal', unit: 'px', min: 160, max: (W, H) => 0.8 * H, vars: ['--pane-filters'], scale: 1 },
  { id: 'stage', tab: 'desk', label: 'Graph height', orientation: 'horizontal', unit: 'px', min: 240, max: (W, H) => H - 160, vars: ['--pane-stage'], scale: 1 },
  { id: 'agents', tab: 'desk', label: 'Agents and tasks split', orientation: 'vertical', unit: '%', min: 20, max: 80, vars: ['--pane-agents'], scale: 1 },
  { id: 'drawer', tab: 'desk', label: 'Drawer width', orientation: 'vertical', unit: 'px', min: 400, max: (W) => Math.min(900, 0.9 * W), vars: ['--pane-drawer'], scale: 1 },
  { id: 'threads', tab: 'threads', label: 'Threads height', orientation: 'horizontal', unit: 'px', min: 160, max: (W, H) => 0.7 * H, vars: ['--pane-threads'], scale: 1 },
  { id: 'dlg-threads', tab: 'threads', label: 'Threads dialog width', orientation: 'vertical', unit: 'px', min: 560, max: (W) => 0.94 * W, vars: ['--pane-dlg-threads'], scale: 2 },
  { id: 'dlg-accounts', tab: 'accounts', label: 'Accounts dialog width', orientation: 'vertical', unit: 'px', min: 560, max: (W) => 0.94 * W, vars: ['--pane-dlg-accounts'], scale: 2 },
  { id: 'ucard', tab: 'usage', label: 'Card width', orientation: 'vertical', unit: 'px', min: 320, max: 960, vars: ['--pane-ucard'], scale: 1 },
];

// Δ 2026-12-22 (T-0218): declared windows: a width and a height handle on every window that opens or stands at a side.
// { id, tab, label, find:(doc)=>elements, side:'left'|'right'|'top'|'bottom'|'center', w:{min,max,scale?}, h:{min,max,scale?},
//   group?, docked?:(el,W)=>bool, active?:(el)=>bool, notify? }. A max may be a function (W,H,el); el may be missing.
// The page CSS reads --pane-<id>-w and --pane-<id>-h with today's value as the fallback. The handles are absolute children of the
// element, so it needs a position and must not scroll itself: where it does, the page puts data-win="<id>" on a frame around it,
// and the frame is then the window.
const room = (W, H, el) => H - Math.max(0, el?.getBoundingClientRect?.().top ?? 0) - 8; // down to the bottom of the screen
const wideAsCard = (W, H, el) => el?.parentNode?.getBoundingClientRect?.().width || W;
const tall = (min) => ({ ...px(min, room), full: true }); // stands over the whole height until the person makes it lower
const px = (min, max) => ({ min, max, unit: 'px' });
const at = (id, sel) => (doc) => { const f = [...doc.querySelectorAll(`[data-win="${id}"]`)]; return f.length ? f : [...doc.querySelectorAll(sel)]; };
const inDlg = (el, sel) => el.querySelectorAll(sel).length > 0;
const isThreads = (el) => inDlg(el, '.threadsholder'); const isAccounts = (el) => inDlg(el, '[id="accLive"]');
// The chat lies over the graph on a smaller screen (branch-dial.css) and takes no room from it then.
const besideGraph = (el, W) => { const cs = el.ownerDocument?.defaultView?.getComputedStyle?.(el); return cs ? cs.position !== 'absolute' : W >= 1700; };
export const WINDOWS = [
  // Branches
  { id: 'bdwin', tab: 'branches', label: 'Branch details', side: 'left', find: at('bdwin', '.bdwin'), w: px(280, (W) => 0.6 * W), h: tall(240), group: 'branches-side', notify: true },
  { id: 'chat', tab: 'branches', label: 'Chat', side: 'right', find: at('chat', '.brside'), active: (el) => inDlg(el, '.cht') && !el.querySelector('.cht').hasAttribute('data-folded'),
    w: px(280, (W) => 0.6 * W), h: tall(320), group: 'branches-side', docked: besideGraph, notify: true },
  { id: 'bdframe', tab: 'branches', label: 'Screenshot', side: 'top', find: at('bdframe', '.bdframe'), h: px(64, (W, H) => 0.6 * H) },
  // Board and Activity
  { id: 'dual', tab: 'desk', label: 'Board and Activity', side: 'top', find: at('dual', '[id="cards"]'), h: px(320, room), notify: true },
  { id: 'drawer', tab: 'desk', label: 'Drawer', side: 'left', find: at('drawer', '.panel'), h: tall(240) },
  { id: 'filters', tab: 'desk', label: 'Filters', side: 'top', find: at('filters', '[id="filters"]'), w: px(480, (W) => 0.94 * W) },
  { id: 'stage', tab: 'desk', label: 'Graph', side: 'top', find: at('stage', '.fstage'), w: px(480, wideAsCard), notify: true },
  { id: 'agents', tab: 'desk', label: 'Agents and tasks', side: 'top', find: at('agents', '.fgrid2'), h: px((W) => (W < 1500 ? 320 : 160), (W, H) => 0.8 * H) }, // under 1500 px the two cards stand one above the other
  { id: 'quick', tab: 'desk', label: 'Quick look', side: 'left', find: at('quick', '.quickpop'), w: px(240, 720), h: px(160, (W, H, el) => Math.min(0.8 * H, room(W, H, el))) },
  // the one dialog: threads, accounts, everything else
  { id: 'dlg-threads', tab: 'threads', label: 'Threads dialog', side: 'center', find: at('dlg-threads', '[id="dlg"]'), active: isThreads, h: px(320, (W, H) => 0.9 * H) },
  { id: 'dlg-accounts', tab: 'accounts', label: 'Accounts dialog', side: 'center', find: at('dlg-accounts', '[id="dlg"]'), active: isAccounts, h: { ...px(320, (W, H) => 0.9 * H), scale: 1 } },
  { id: 'dlg', tab: 'desk', label: 'Dialog', side: 'center', find: at('dlg', '[id="dlg"]'), active: (el) => !isThreads(el) && !isAccounts(el), w: px(480, (W) => 0.94 * W), h: px(240, (W, H) => 0.9 * H) },
  // Deploy, CI, Prompts, Trial usage
  { id: 'dpanel', tab: 'deploy', label: 'Deploy panel', side: 'right', find: at('dpanel', '.dpanel'), w: px(280, (W) => 0.6 * W), h: tall(240) },
  { id: 'cicols', tab: 'ci', label: 'Jobs list', side: 'left', find: at('cicols', '.cijobs'), w: px(160, (W) => 0.6 * W) },
  { id: 'cilog', tab: 'ci', label: 'Log', side: 'top', find: at('cilog', '.cilogbox'), h: px(120, (W, H) => 0.8 * H) },
  { id: 'prmside', tab: 'prompts', label: 'Prompts list', side: 'left', find: at('prmside', '.prmside'), w: px(200, (W) => 0.6 * W) },
  { id: 'prmthread', tab: 'prompts', label: 'Thread', side: 'top', find: at('prmthread', '.prmthread'), h: px(160, room) },
  { id: 'ucard', tab: 'usage', label: 'Card', side: 'top', find: (doc) => at('ucard', '.ucard')(doc).slice(0, 1), h: px(160, (W, H) => 0.9 * H) },
];

// Δ 2026-12-22 (T-0218): card grids. offset = px from the content top of the container to row 0 (Machines: 28 px strip row + 16 px gap).
export const GRIDS = [
  { id: 'machines', tab: 'system', find: (doc) => doc.querySelector('[data-grid="machines"]'), cards: '[data-card]', head: '.syshead, .sysu-head',
    name: '.sysname, .sysu-title', cols: 12, rowPx: 48, gap: 16, offset: 44, minW: 3, minH: 3 },
];

// ---- the card grid, pure: a layout is { <cardId>: {x,y,w,h} } in whole cells; every function returns a new layout ----
const NEW_W = 6; const NEW_H = 6; const MAX_Y = 400; const MAX_H = 100;
export const colsFor = (W) => (W >= 1280 ? 12 : W >= 800 ? 6 : 0);
export const snapCell = (px, pitch) => (pitch > 0 ? Math.round(px / pitch) || 0 : 0);
const hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const fitCell = (c, g) => {
  const cols = g.cols ?? 12;
  const w = clamp(Math.round(c.w), Math.min(g.minW ?? 3, cols), cols); const h = clamp(Math.round(c.h), g.minH ?? 3, MAX_H);
  return { x: clamp(Math.round(c.x), 0, cols - w), y: clamp(Math.round(c.y), 0, MAX_Y), w, h };
};

/** Pairs of card ids that share a cell. */
export function overlaps(layout) {
  const ids = Object.keys(layout); const out = [];
  ids.forEach((a, i) => { for (const b of ids.slice(i + 1)) if (hits(layout[a], layout[b])) out.push([a, b]); });
  return out;
}

// The cards in first keep their cells; each card that one covers goes below it, and so on down. No other card moves, nothing rises.
function push(layout, first, g) {
  const rank = (id) => { const i = first.indexOf(id); return i < 0 ? first.length : i; };
  const cells = Object.entries(layout).map(([id, c]) => [id, fitCell(c, g)]);
  cells.sort(([a, p], [b, q]) => rank(a) - rank(b) || p.y - q.y || p.x - q.x);
  const placed = [];
  for (const [id, c] of cells) {
    for (let hit; (hit = placed.filter(([, o]) => hits(c, o))).length;) c.y = Math.max(...hit.map(([, o]) => o.y + o.h));
    placed.push([id, c]);
  }
  const by = Object.fromEntries(placed);
  return Object.fromEntries(Object.keys(layout).map((id) => [id, by[id]]));
}

export const moveCard = (layout, id, x, y, grid) => (layout[id] ? push({ ...layout, [id]: { ...layout[id], x, y } }, [id], grid) : layout);
export function resizeCard(layout, id, w, h, grid) {
  const c = layout[id]; if (!c) return layout;
  return push({ ...layout, [id]: { ...c, w: Math.min(w, (grid.cols ?? 12) - c.x), h } }, [id], grid);
}

/** The layout for the cards on the page (ids): no overlap; a card with no cell goes to the first free place at the bottom;
 *  the entry of an absent card stays as it is and blocks nothing. first = cards that keep their cell (a machine that came back). */
export function settle(layout, ids, grid, first = []) {
  const here = {}; const away = {};
  for (const [id, c] of Object.entries(layout)) (ids.includes(id) ? here : away)[id] = c;
  const out = push(here, first, grid); const cols = grid.cols ?? 12;
  const bottom = Math.max(0, ...[...Object.values(out), ...Object.values(away)].map((c) => c.y + c.h));
  for (const id of ids) {
    if (out[id]) continue;
    const c = fitCell({ x: 0, y: bottom, w: NEW_W, h: NEW_H }, grid);
    while (Object.values(out).some((o) => hits(c, o))) { if (c.x + c.w < cols) c.x += 1; else { c.x = 0; c.y += 1; } }
    out[id] = c;
  }
  return { ...away, ...out };
}

/** Today's card rectangles to the nearest cells. rects = { id: {left,top,width,height} } or a list with id.
 *  grid may carry left, top (px of cell 0,0) and width (px of all columns); without them the cards' own box is used. */
export function seedLayout(rects, grid) {
  const list = (Array.isArray(rects) ? rects : Object.entries(rects).map(([id, r]) => ({ id, ...(r.toJSON?.() ?? r) })))
    .map((r) => ({ id: r.id, l: r.left ?? r.x ?? 0, t: r.top ?? r.y ?? 0, w: r.width ?? r.w ?? 0, h: r.height ?? r.h ?? 0 }));
  if (!list.length) return {};
  const cols = grid.cols ?? 12; const gap = grid.gap ?? 16;
  const left = grid.left ?? Math.min(...list.map((r) => r.l)); const top = grid.top ?? Math.min(...list.map((r) => r.t));
  const width = grid.width ?? Math.max(...list.map((r) => r.l + r.w)) - left;
  const px = (width + gap) / cols; const py = (grid.rowPx ?? 48) + gap;
  const out = {};
  for (const r of list) { // both edges snap, so no edge moves more than half a cell
    const x = snapCell(r.l - left, px); const y = Math.max(0, snapCell(r.t - top, py));
    out[r.id] = { x, y, w: snapCell(r.l + r.w + gap - left, px) - x, h: snapCell(r.t + r.h + gap - top, py) - y };
  }
  return push(out, [], grid);
}

// Six columns (800 to 1279 px): x and w halved, rounded up. Shown only.
const toCols = (layout, g) => (g.cols === 12 ? layout : Object.fromEntries(Object.entries(layout).map(([id, c]) => [id, { ...c, x: Math.ceil(c.x / 2), w: Math.ceil(c.w / 2) }])));

const TABS = ['desk', 'threads', 'accounts', 'usage'];
const kidsOf = (el) => [...(el?.children ?? [])].filter((c) => c.tagName !== '#TEXT');
const hasClass = (el, c) => Boolean(el?.classList?.contains(c));
const isHandle = (el) => hasClass(el, 'pane-handle');


export const defaultObserve = (el, cb) => {
  if (typeof MutationObserver !== 'function' || !el) return null;
  // Δ 2026-12-22 (T-0218): at once, not in the next frame: a saved grid shows with the first paint of the cards.
  const mo = new MutationObserver((records) => { if (records.some((r) => !r.target?.closest?.('svg'))) cb(); });
  mo.observe(el, { childList: true, subtree: true });
  return mo;
};

// ---- the saved layout: pages = { tab: { id: number | {x,y,w,h} } }. pending has the same shape with null = delete;
// the key '*' (no legal id) = first drop the whole tab, or on the top level all tabs. ----
const isObj = (o) => Boolean(o) && typeof o === 'object' && !Array.isArray(o);
const objOf = (o) => Object.fromEntries(Object.entries(isObj(o) ? o : {}).filter(([k, v]) => k === '*' || isObj(v)));
const isCell = (c, cols) => isObj(c) && ['x', 'y', 'w', 'h'].every((k) => Number.isInteger(c[k]) && c[k] >= 0) && c.w > 0 && c.h > 0 && c.x + c.w <= cols;
const sameCell = (a, b) => Boolean(a && b) && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
const sameLayout = (a, b) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((id) => sameCell(a[id], b[id]));
function overlay(pages, pending) {
  const out = {};
  if (!pending['*']) for (const [t, o] of Object.entries(pages)) out[t] = { ...o };
  for (const [t, o] of Object.entries(pending)) {
    if (t === '*') continue;
    out[t] = o['*'] ? {} : { ...out[t] };
    for (const [id, v] of Object.entries(o)) { if (id === '*') continue; if (v === null) delete out[t][id]; else out[t][id] = v; }
  }
  return out;
}
const WHO_KEY = 'desk-layout-who'; const SAVE_MS = 400; const MOVE_PX = 6; const NARROW = 800; const SIDE_MIN = 280; const SIDE_SHARE = 0.6;
const CONTROL = 'button, a, input, select, textarea, [role="button"], .pane-handle';

export function mountPanes({ document, storage, win = globalThis, observe = defaultObserve, fetch = win.fetch,
  user = () => document.getElementById('me')?.value ?? '', windows = WINDOWS, grids = GRIDS } = {}) {
  const W = () => win.innerWidth || 1920;
  const H = () => win.innerHeight || 1080;
  const body = document.body;
  // each declared window becomes one axis per size; an axis has the fields of a PANES entry
  const axis = (d, k) => {
    const s = d[k]; if (!s) return null; const wide = k === 'w'; const inner = d.side === (wide ? 'right' : 'bottom'); const mid = d.side === 'center';
    return { id: `${d.id}-${k}`, tab: d.tab, label: `${d.label} ${wide ? 'width' : 'height'}`, orientation: wide ? 'vertical' : 'horizontal', unit: s.unit ?? 'px',
      min: s.min, max: s.max, vars: [`--pane-${d.id}-${k}`], sign: inner ? -1 : 1, scale: s.scale ?? (mid ? 2 : 1), full: s.full, win: d, axis: k };
  };
  const axes = windows.flatMap((d) => [axis(d, 'w'), axis(d, 'h')].filter(Boolean));
  const all = [...PANES, ...axes];
  const byId = Object.fromEntries(all.map((p) => [p.id, p]));
  const saved = {};  // what the person set, from the stored layout; never a clamped value
  const shown = {};  // the same, clamped to this screen
  const live = {};   // sizes of a drag that is not over yet
  const gs = grids.map((def) => ({ def, seen: null, back: [], home: {}, cols: 0, layout: null })); // back = cards that keep their own cell: they returned, or were just put there
  let alive = true; let drag = null; let entry = null; let focusKey = null; let focusEl = null; let echo = false; let narrow = false;

  // ---------- storage ----------
  const server = typeof fetch === 'function';
  let me = ''; let asked = null; let rec = { rev: 0, pages: {} }; let pending = {}; let old = null; let pages = {};
  let held = null; let timer = null; let posting = false; let sent = 0; let applied = 0; let seenRev = -1; let turn = 0;
  const get = (k) => { try { return storage?.getItem(k) ?? null; } catch { return null; } };
  const put = (k, v) => { try { storage?.setItem(k, v); } catch { /* storage blocked: the layout lasts this visit, and on the server */ } };
  const readCopy = (who) => { try { const o = JSON.parse(get(`desk-layout:${who}`) ?? 'null'); return isObj(o) ? o : null; } catch { return null; } };
  const writeCopy = () => { if (me) put(`desk-layout:${me}`, JSON.stringify({ rev: rec.rev, pages: rec.pages, pending, ...(old ? { old } : {}) })); };
  const oldKeys = () => { const o = {}; for (const t of TABS) { const v = loadPanes(storage, t); if (Object.keys(v).length) o[t] = v; } return o; };
  const loadUser = (who) => {
    me = who; const c = who ? readCopy(who) : null;
    rec = { rev: Number.isFinite(c?.rev) ? c.rev : 0, pages: objOf(c?.pages) }; pending = objOf(c?.pending); old = isObj(c?.old) ? objOf(c.old) : null;
    if (server && !c && get(WHO_KEY) === null) { const o = oldKeys(); if (Object.keys(o).length) old = o; } // taken over once per browser
    if (!server) rec.pages = overlay(oldKeys(), rec.pages); // no desk to ask (tests, a plain page): the per-tab keys as before
    seenRev = -1; turn += 1;
  };
  // pages -> saved. A value of the wrong kind is passed over, never thrown on and never deleted.
  const readSaved = () => {
    pages = overlay(rec.pages, pending);
    if (old) pages = overlay(old, pages);
    for (const p of all) { const v = pages[p.tab]?.[p.id]; if (typeof v === 'number' && Number.isFinite(v)) saved[p.id] = v; else delete saved[p.id]; }
  };
  const cellsOf = (g) => {
    const o = {}; for (const [id, c] of Object.entries(pages[g.def.tab] ?? {})) if (!byId[id] && isCell(c, g.def.cols)) o[id] = { x: c.x, y: c.y, w: c.w, h: c.h };
    return o;
  };
  const later = (ms = SAVE_MS) => { if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; flush(); }, ms); };
  /** set: { id: value | null }. The one way a size or a cell is saved. */
  const commit = (tab, set) => {
    if (!server) {
      rec = { ...rec, pages: overlay(rec.pages, { [tab]: set }) }; readSaved();
      if (Object.keys(set).every((id) => PANES.some((p) => p.id === id))) for (const [id, v] of Object.entries(set)) savePane(storage, tab, id, v); else writeCopy();
      return;
    }
    pending = { ...pending, [tab]: { ...pending[tab], ...set } }; writeCopy(); readSaved(); later();
  };
  const call = async (method, data, keepalive = false) => {
    // Delta 2026-12-25 (T-0269): a view user saves nothing on the desk; the sizes stay in this browser as changes not sent
    if (document.documentElement?.getAttribute?.('data-viewer') === 'view') throw new Error('layout: kept in this browser');
    const mine = { n: ++sent, turn };
    const r = await fetch('/api/layout', { method, headers: { 'content-type': 'application/json', 'x-desk-user': user() }, ...(data ? { body: JSON.stringify(data) } : {}), ...(keepalive ? { keepalive: true } : {}) });
    if (!r.ok) { const e = new Error(`layout ${r.status}`); e.status = r.status; throw e; }
    const a = await r.json(); if (!isObj(a) || !isObj(a.pages)) throw new Error('layout: no record');
    return { a, ...mine };
  };
  const adopt = ({ a, n, turn: t }) => {
    if (!alive || t !== turn) return; // asked for another person
    if (a.rev < seenRev && n < applied) return; // an old answer that came late
    if (a.who && a.who !== me) { const mine = pending; const had = me; loadUser(a.who); if (!had) pending = { ...pending, ...mine }; }
    applied = Math.max(applied, n); seenRev = a.rev; rec = { rev: a.rev, pages: objOf(a.pages) };
    if (old) { if (a.rev === 0) pending = { ...overlay(old, pending), ...(pending['*'] ? { '*': true } : {}) }; old = null; }
    if (me) put(WHO_KEY, me);
    writeCopy(); readSaved(); show();
    if (Object.keys(pending).length && !timer) later();
  };
  const take = (got) => { if (drag) held = got; else adopt(got); };
  const drop = (op) => { // what was sent leaves pending, unless the person changed it again meanwhile
    if (op.all) { const { '*': _, ...rest } = pending; pending = rest; return; }
    const { [op.tab]: now, ...rest } = pending; if (!now) return;
    const left = Object.fromEntries(Object.entries(now).filter(([k, v]) => !(k in op.was && op.was[k] === v)));
    pending = Object.keys(left).length ? { ...pending, [op.tab]: left } : rest;
  };
  const nextOps = () => {
    const ops = pending['*'] ? [{ all: true, body: { reset: 'all' } }] : [];
    for (const [tab, o] of Object.entries(pending)) {
      if (tab === '*') continue; const { '*': wipe, ...set } = o;
      if (wipe) ops.push({ tab, was: { '*': true }, body: { tab, reset: true } });
      if (Object.keys(set).length) ops.push({ tab, was: set, body: { tab, set } });
    }
    return ops;
  };
  const one = async (op, keepalive) => {
    const t = turn;
    try { const got = await call('POST', op.body, keepalive); if (t === turn) { drop(op); take(got); if (drag) writeCopy(); } return true; }
    catch (e) { if (t === turn && [400, 413].includes(e.status)) { drop(op); writeCopy(); return true; } return false; } // refused for good: sending it again blocks the rest
  };
  async function flush() {
    if (!alive || !server || posting) return;
    posting = true;
    try { for (let ops; alive && (ops = nextOps()).length;) if (!(await one(ops[0], false))) break; } finally { posting = false; }
  }
  const leave = () => { if (!server || !Object.keys(pending).length) return; if (timer) { clearTimeout(timer); timer = null; } for (const op of nextOps()) one(op, true); };
  const sync = async () => { if (!server) return; asked = user(); try { take(await call('GET')); } catch { /* server away: the copy stands */ } };

  // ---------- sizes ----------
  const rect = (el) => el?.getBoundingClientRect?.() ?? { width: 0, height: 0 };
  const visible = (el) => {
    for (let x = el; x && x !== document; x = x.parentNode) if (x.hidden) return false;
    return Boolean(el) && (typeof el.getClientRects !== 'function' || el.getClientRects().length > 0);
  };
  const found = (d) => { const f = d.find(document); return f == null ? [] : f.tagName ? [f] : [...f]; };
  const open = (d) => found(d).find((el) => visible(el) && (d.active?.(el) ?? true)) ?? null;
  const stands = (d) => found(d).find(visible) ?? null; // also a folded one, which still takes its strip
  const wideOf = (d) => (open(d) ? shown[`${d.id}-w`] : undefined) ?? rect(stands(d)).width;
  const lim = (v, el) => (typeof v === 'function' ? v(W(), H(), el) : v);
  const bound = (p, dragging = false) => {
    const d = p.win; if (!d) return { min: lim(p.min), max: lim(p.max) };
    const el = open(d); const min = lim(p.min, el);
    let max = lim(p.max ?? (p.axis === 'w' ? 0.94 * W() : room), el);
    if (p.axis === 'w' && d.group && el) {
      const docked = (x, e = stands(x)) => Boolean(e) && (x.docked?.(e, W()) ?? true); const here = docked(d, el);
      const line = el.parentNode; const inner = clamp(rect(line).width || W(), W() - 200, W()); // the width between the page's own edges; Delta 2026-12-29 (T-0336): 200 = two margins and two side tabs (was 80)
      const mates = windows.filter((x) => x.group === d.group && x.w && stands(x) && (x === d || docked(x))); const seat = mates.indexOf(d);
      const taken = mates.reduce((sum, x, i) => (x === d ? sum : sum + (!dragging && i > seat && open(x) && `${x.id}-w` in saved ? lim(x.w.min) : wideOf(x))), 0) + n(styleOf(line)?.columnGap) * mates.length;
      // beside the main area: that keeps 40% of the window. Over it (a small screen): only the other window stays free.
      // A window over the main area leaves the edge of the other one free (12 px). One with a saved width gives way to a drag.
      const above = windows.filter((x) => x.group === d.group && x !== d && x.w && stands(x) && docked(x) !== here);
      const lap = above.reduce((sum, x) => sum + (here && open(x) && `${x.id}-w` in saved ? lim(x.w.min) : wideOf(x)) + n(styleOf(line)?.columnGap) + 12, 0);
      max = Math.floor(Math.min(max, Math.max(SIDE_MIN, inner - (here ? (1 - SIDE_SHARE) * W() : 0) - taken), Math.max(SIDE_MIN, inner - lap))); // whole px, down: a size is written in whole px
    }
    return { min, max: Math.max(min, max) };
  };
  const fmt = (p, v) => (p.unit === 'px' ? `${Math.round(v)}px` : p.unit === '%' ? `${+v.toFixed(2)}%` : `${+v.toFixed(4)}`);
  const cardsEl = () => document.getElementById('cards');
  const focusedCard = () => kidsOf(cardsEl()).filter((c) => hasClass(c, 'dcard')).find((c) => !hasClass(c, 'narrow')) ?? null;
  const dualSign = () => { const dc = kidsOf(cardsEl()).filter((c) => hasClass(c, 'dcard')); return focusedCard() === dc[0] ? 1 : -1; };
  const prevSibling = (h) => { const k = kidsOf(h.parentNode); const i = k.indexOf(h); return i > 0 ? k[i - 1] : null; };

  // The card basis is v * (content width - gap): .dual padding and gap come from the live style.
  const styleOf = (el) => (el && win.getComputedStyle ? win.getComputedStyle(el) : null);
  const n = (x) => parseFloat(x) || 0;
  const dualSpace = () => {
    const el = cardsEl(); const cs = styleOf(el);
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
  const current = (p, h) => shown[p.id] ?? measure(p, h);

  const setVar = (el, k, v) => { if (el.style.getPropertyValue(k) === v) return false; if (v === '') el.style.removeProperty(k); else el.style.setProperty(k, v); return true; };
  // One resize event per frame, so the graphs measure again. panes does not answer its own event.
  let telling = false; const frame = (fn) => (typeof win.requestAnimationFrame === 'function' ? win.requestAnimationFrame(fn) : setTimeout(fn, 16));
  const tell = () => {
    if (telling) return; telling = true;
    frame(() => { telling = false; if (!alive || !win.dispatchEvent) return; const E = win.Event ?? globalThis.Event; echo = true; try { win.dispatchEvent(new E('resize')); } finally { echo = false; } });
  };
  const showSizes = () => {
    let news = false;
    for (const p of all) {
      const v = narrow || p.off ? undefined : live[p.id] ?? saved[p.id];
      let moved = false;
      if (v === undefined) { delete shown[p.id]; for (const k of p.vars) moved = setVar(body, k, '') || moved; } else {
        const b = bound(p, p.id in live); shown[p.id] = clamp(v, b.min, b.max); moved = setVar(body, p.vars[0], fmt(p, shown[p.id]));
        if (p.id === 'dual') setVar(body, p.vars[1], `${+(1 - shown.dual).toFixed(4)}`);
      }
      if (moved && p.win?.notify) news = true;
    }
    if (news) tell();
  };

  // ---------- cards ----------
  const boxOf = (g) => g.def.find(document) ?? null;
  const cardsIn = (g, box) => (box ? [...box.querySelectorAll(g.def.cards)] : []);
  const cardId = (el) => el.dataset.card;
  const cardEl = (g, id) => cardsIn(g, boxOf(g)).find((c) => cardId(c) === id) ?? null;
  const sized = (g) => ({ ...g.def, cols: colsFor(W()) || g.def.cols });
  /** px of the container: the width of all columns and the step of one cell */
  const space = (g, box) => {
    const cs = styleOf(box); const r = rect(box); const d = sized(g); const wide = (box.clientWidth || r.width) - n(cs?.paddingLeft) - n(cs?.paddingRight);
    return { left: r.left + n(cs?.borderLeftWidth) + n(cs?.paddingLeft), top: r.top + n(cs?.borderTopWidth) + n(cs?.paddingTop) + (d.offset ?? 0) - (box.scrollTop || 0), width: wide, px: (wide + d.gap) / d.cols, py: d.rowPx + d.gap };
  };
  // Today's places, always in 12 columns; only asked while no layout is saved.
  const seed = (g, box) => { const s = space(g, box); return seedLayout(Object.fromEntries(cardsIn(g, box).filter(visible).map((c) => { const r = rect(c); return [cardId(c), { left: r.left, top: r.top, width: r.width, height: r.height }]; })), { ...g.def, ...s }); };
  const only = (layout, ids) => Object.fromEntries(ids.filter((id) => layout[id]).map((id) => [id, layout[id]]));
  // the cells on this screen for the cards on the page; null = the person has not moved anything
  const place = (g, ids) => {
    if (drag?.g === g && drag.now) return only(settle(drag.now, ids, sized(g), [drag.id]), ids);
    const cells = cellsOf(g); if (!Object.keys(cells).length) return null;
    if (g.seen) g.back = [...g.back.filter((id) => ids.includes(id)), ...ids.filter((id) => !g.seen.includes(id) && cells[id] && !g.back.includes(id))];
    const d = sized(g); return only(settle(toCols(cells, d), ids, d, g.back), ids);
  };
  const GVARS = [['--gx', 'x'], ['--gy', 'y'], ['--gw', 'w'], ['--gh', 'h']];
  const showGrid = (g) => {
    const box = boxOf(g); if (!box) return;
    const cards = cardsIn(g, box); const ids = cards.map(cardId);
    const cols = sized(g).cols; if (cols !== g.cols) { g.cols = cols; g.back = []; g.home = {}; }
    g.layout = narrow ? null : place(g, ids); g.seen = ids;
    setVar(box, '--grid-cols', g.layout ? String(sized(g).cols) : '');
    if (g.layout && box.dataset.gridOn === undefined) box.dataset.gridOn = ''; else if (!g.layout && box.dataset.gridOn !== undefined) delete box.dataset.gridOn;
    for (const c of cards) {
      const cell = g.layout?.[cardId(c)]; for (const [k, f] of GVARS) setVar(c, k, cell ? String(cell[f]) : '');
      const moving = drag?.g === g && drag.id === cardId(c) && drag.now;
      if (moving && c.dataset.moving === undefined) c.dataset.moving = drag.kind; else if (!moving && c.dataset.moving !== undefined) delete c.dataset.moving;
    }
  };
  /** The cells the person now sees become the saved ones; the entry of a card that is not on the page stays as it is.
   *  On six columns only the card the person changed is taken over (id): the pushes of the narrow view are not the person's,
   *  so what that card covers is worked out again on the wide layout. */
  const saveCells = (g, layout, from, id) => {
    const have = cellsOf(g); let next = layout; const d = sized(g); const others = g.back.filter((k) => k !== id); g.back = [];
    if (d.cols === g.def.cols) g.home = {}; else {
      const twice = (c) => { const w = c.w * 2; return { ...c, x: Math.min(c.x * 2, g.def.cols - w), w }; };
      const wide = Object.fromEntries(Object.entries(from).map(([k, c]) => [k, have[k] ?? g.seeded?.[k] ?? twice(c)]));
      const c = layout[id]; const was = from[id]; const mine = wide[id];
      g.home[id] ??= { seen: was, wide: mine }; // where the card stood before its first change here
      const home = g.home[id];
      if (sameCell(home.seen, c)) { wide[id] = home.wide; delete g.home[id]; } else {
        const w = c.w === was.w ? mine.w : c.w === home.seen.w ? home.wide.w : c.w * 2;
        const x = c.x === was.x ? mine.x : c.x === home.seen.x ? home.wide.x : Math.min(c.x * 2, g.def.cols - w);
        const put = (y) => ({ ...wide, [id]: { x, y, w: Math.min(w, g.def.cols - x), h: c.h } });
        // Its row did not change: it keeps its wide row, if this view then still shows it where the person sees it.
        const calm = c.y === was.y && sameCell(settle(toCols(push(put(mine.y), [id], g.def), d), Object.keys(from), d, others)[id], c);
        wide[id] = put(calm ? mine.y : c.y)[id];
        g.back = calm ? others : [id]; // it keeps the cell it was put in, also against cards that only this view pushes
      }
      next = push(wide, [id], g.def);
    }
    const set = Object.fromEntries(Object.entries(next).map(([k, { x, y, w, h }]) => [k, { x, y, w, h }]).filter(([k, c]) => !sameCell(c, have[k])));
    if (Object.keys(set).length) commit(g.def.tab, set);
  };
  const startCells = (g) => { if (g.layout) return { ...g.layout }; const box = boxOf(g); g.seeded = seed(g, box); const d = sized(g); return settle(toCols(g.seeded, d), Object.keys(g.seeded), d); };

  // ---------- handles ----------
  const setAttr = (el, k, v) => { if (el.getAttribute(k) !== String(v)) el.setAttribute(k, String(v)); };
  const round = (p, v) => (p.unit === 'px' ? Math.round(v) : +v.toFixed(2));
  // which card a handle or a head belongs to
  const cardOf = (node) => {
    for (const g of gs) { const box = boxOf(g); if (!box?.contains(node)) continue; const c = cardsIn(g, box).find((x) => x.contains(node)); if (c) return { g, id: cardId(c), el: c }; }
    return null;
  };
  const refresh = (h) => {
    const p = byId[h.dataset.pane]; let v;
    if (p) { const b = bound(p); v = [round(p, b.min), round(p, b.max), round(p, current(p, h))]; } else {
      const c = cardOf(h); if (!c) return; const d = sized(c.g); const cell = c.g.layout?.[c.id]; const tall = h.dataset.edge === 's'; const s = cell ? null : space(c.g, boxOf(c.g)); const r = cell ? null : rect(c.el);
      v = tall ? [d.minH, MAX_H, cell?.h ?? snapCell(r.height + d.gap, s.py)] : [d.minW, d.cols, cell?.w ?? snapCell(r.width + d.gap, s.px)];
    }
    setAttr(h, 'aria-valuemin', v[0]); setAttr(h, 'aria-valuemax', v[1]); setAttr(h, 'aria-valuenow', v[2]);
  };
  const refreshAll = () => { if (alive) for (const h of document.querySelectorAll('.pane-handle')) refresh(h); };

  const makeHandle = (pane, label, orientation, edge = null, paneY = null) => {
    const h = document.createElement('div');
    h.className = edge ? `pane-handle pane-${edge}` : 'pane-handle';
    h.setAttribute('role', 'separator'); h.setAttribute('tabindex', '0');
    h.dataset.pane = pane; if (edge) h.dataset.edge = edge; if (paneY) h.dataset.paneY = paneY;
    h.setAttribute('aria-orientation', orientation);
    h.setAttribute('aria-label', `Resize ${label}`);
    return h;
  };
  const insertAfter = (x, h) => { const k = kidsOf(x.parentNode); const i = k.indexOf(x); x.parentNode.insertBefore(h, k[i + 1] ?? null); };
  const has = (parent, id) => kidsOf(parent).some((c) => isHandle(c) && c.dataset.pane === id);
  const hasEdge = (parent, edge) => kidsOf(parent).some((c) => isHandle(c) && c.dataset.edge === edge);

  const addPanes = () => {
    const add = (id, putIn) => { const p = byId[id]; putIn(makeHandle(id, p.label, p.orientation)); };
    const cards = cardsEl();
    if (cards && !byId.dual.off && !has(cards, 'dual')) {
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
  };
  const addWindows = () => {
    for (const d of windows) {
      const ew = d.w ? (d.side === 'right' ? 'w' : 'e') : null; const ns = d.h ? (d.side === 'bottom' ? 'n' : 's') : null;
      for (const el of found(d)) {
        const on = d.active?.(el) ?? true;
        if (!on) { for (const h of kidsOf(el)) if (isHandle(h) && byId[h.dataset.pane]?.win === d) h.remove(); continue; }
        const lacks = (pane, edge) => !kidsOf(el).some((c) => isHandle(c) && c.dataset.edge === edge && c.dataset.pane === pane);
        const add = (h) => el.insertBefore(h, kidsOf(el).find((c) => isHandle(c) && !c.dataset.edge) ?? null); // an older handle stays last, as the page has it
        if (ew && lacks(`${d.id}-w`, ew)) add(makeHandle(`${d.id}-w`, d.label, 'vertical', ew));
        if (ns && lacks(`${d.id}-h`, ns)) add(makeHandle(`${d.id}-h`, d.label, 'horizontal', ns));
        if (ew && ns && lacks(`${d.id}-w`, ns + ew)) add(makeHandle(`${d.id}-w`, d.label, 'vertical', ns + ew, `${d.id}-h`));
      }
    }
  };
  const nameOf = (g, el) => (g.def.name ? el.querySelector(g.def.name)?.textContent.trim() : '') || cardId(el);
  const addCards = () => {
    for (const g of gs) {
      for (const el of cardsIn(g, boxOf(g))) {
        const id = `${g.def.id}:${cardId(el)}`; const name = nameOf(g, el);
        for (const e of ['e', 's', 'se']) if (!hasEdge(el, e)) el.append(makeHandle(`${id}:${e === 's' ? 'h' : 'w'}`, name, e === 's' ? 'horizontal' : 'vertical', e, e === 'se' ? `${id}:h` : null));
        const head = el.querySelector(g.def.head); if (!head) continue;
        setAttr(head, 'tabindex', '0'); setAttr(head, 'role', 'button'); setAttr(head, 'aria-label', `Move ${name}`);
      }
    }
  };
  const strip = () => {
    for (const h of document.querySelectorAll('.pane-handle')) h.remove();
    for (const g of gs) for (const el of cardsIn(g, boxOf(g))) for (const a of ['tabindex', 'role', 'aria-label']) el.querySelector(g.def.head)?.removeAttribute(a);
  };

  // ---------- focus: a redraw may take the node the person is on ----------
  const headOf = (c) => c.el.querySelector(c.g.def.head);
  const partKey = (node) => {
    const h = node?.closest?.('.pane-handle'); if (h) return `${h.dataset.pane}|${h.dataset.edge ?? ''}`;
    const c = node?.tagName ? cardOf(node) : null; return c && headOf(c) === node ? `${c.g.def.id}:${c.id}|head` : null;
  };
  const nodeOf = (key) => {
    const h = [...document.querySelectorAll('.pane-handle')].find((x) => partKey(x) === key); if (h) return h;
    for (const g of gs) for (const el of cardsIn(g, boxOf(g))) if (`${g.def.id}:${cardId(el)}|head` === key) return el.querySelector(g.def.head);
    return null;
  };
  const note = (node) => { focusKey = partKey(node); focusEl = focusKey ? node : null; if (entry && entry.key !== focusKey) entry = null; };
  const keepFocus = () => {
    if (!focusKey || body.contains(focusEl)) return;
    const a = document.activeElement; if (a && a !== body && a !== document && body.contains(a) && a !== focusEl) { focusKey = null; focusEl = null; return; }
    const to = nodeOf(focusKey); if (!to) return;
    focusEl = to; to.focus({ preventScroll: true });
  };

  // --pane-hold = the height a window had when its edge was taken: a page may keep that room free until the edge is let go.
  const atRest = () => { body.classList.remove('resizing', 'moving'); setVar(body, '--pane-hold', ''); };
  const show = () => { showSizes(); for (const g of gs) showGrid(g); refreshAll(); };
  // The observer's half: only what the paint needs. The aria numbers follow in the next frame.
  const arrange = () => {
    if (!alive) return;
    const was = narrow; narrow = W() < NARROW;
    if (narrow !== was) { body.classList[narrow ? 'add' : 'remove']('panes-off'); if (narrow) { drag = null; for (const k of Object.keys(live)) delete live[k]; atRest(); } }
    if (narrow) { if (!was) strip(); } else { addPanes(); addWindows(); addCards(); }
    if (narrow !== was || windows.length) showSizes();
    for (const g of gs) showGrid(g);
    keepFocus();
  };
  const ensure = () => { arrange(); refreshAll(); };
  let soon = false;
  const onRedraw = () => { arrange(); if (soon) return; soon = true; frame(() => { soon = false; refreshAll(); }); };

  // ---------- a person's change ----------
  const active = (p) => {
    if (p.win) return Boolean(open(p.win));
    if (p.id !== 'dlg-threads' && p.id !== 'dlg-accounts') return true;
    const bodyEl = document.getElementById('dlgBody'); if (!bodyEl) return false;
    return p.id === 'dlg-threads' ? bodyEl.querySelectorAll('.threadsholder').length > 0 : bodyEl.contains(document.getElementById('accLive'));
  };
  // The height the page itself gives the window: measured with the size taken off for a moment, before anything is painted.
  const fullOf = (p) => {
    const k = p.vars[0]; const v = body.style.getPropertyValue(k); const el = open(p.win); if (!el) return 0;
    const t = ['transition', el.style.getPropertyValue('transition'), el.style.getPropertyPriority?.('transition') ?? '']; el.style.setProperty('transition', 'none', 'important'); // a change that takes a moment would show the old height
    setVar(body, k, ''); const h = rect(el).height; setVar(body, k, v); rect(el); // the second look settles the old height before the transition is back
    if (t[1]) el.style.setProperty(...t); else el.style.removeProperty('transition'); return h;
  };
  const NEAR = 8;
  /** What is saved: a height at the window's full height is no size of its own, so the window follows the screen again. */
  const kept = (v, spec) => (spec.full && v >= spec.full - NEAR ? null : v);
  const limits = (p) => { const b = bound(p, true); if (!p.full) return b; const full = fullOf(p); return full > b.min ? { min: b.min, max: full, full } : b; };
  const specFor = (p, h) => ({ orientation: p.orientation, ...limits(p), unitPx: unitPx(p, h), sign: p.id === 'dual' ? dualSign() : p.sign ?? 1, scale: p.scale ?? 1 });
  const handleOf = (ev) => { const t = ev.target; return t?.closest?.('.pane-handle') ?? (isHandle(t) ? t : null); };
  const axesOf = (h) => [byId[h.dataset.pane], byId[h.dataset.paneY]].filter(Boolean);
  const eat = (ev) => { ev.preventDefault?.(); ev.stopPropagation?.(); };
  const savedCells = (g) => { const o = {}; for (const id of Object.keys(cellsOf(g))) o[id] = pages[g.def.tab][id]; return o; };
  const remember = (key, tab, set, g = null) => { if (entry?.key !== key) entry = { key, tab, set, g, back: g?.back, home: { ...g?.home } }; };
  /** Esc with the keyboard: the value held when the focus came in. True = there was one to give back. */
  const giveBack = (key) => {
    if (!entry || entry.key !== key) return false;
    const { tab, g, back, home } = entry; const set = { ...entry.set }; entry = null;
    if (g) { for (const id of Object.keys(cellsOf(g))) if (!(id in set)) set[id] = null; g.back = back; g.home = home; }
    commit(tab, set); show(); return true;
  };
  const cancelDrag = () => {
    drag = null; for (const k of Object.keys(live)) delete live[k];
    atRest(); const got = held; held = null; if (got) adopt(got); show();
  };
  const onEsc = (ev) => {
    if (ev.key !== 'Escape') return false;
    if (drag) { const real = drag.kind !== 'head' || drag.on; cancelDrag(); if (real) eat(ev); return real; }
    const key = partKey(ev.target); if (!key || !giveBack(key)) return false;
    eat(ev); return true;
  };
  const wipeCells = (g) => { const set = Object.fromEntries(Object.keys(cellsOf(g)).map((id) => [id, null])); g.back = []; g.home = {}; if (Object.keys(set).length) commit(g.def.tab, set); };
  /** Delete or double-click on a handle: a window loses its sizes; a card gets the size of a new card and keeps its place. */
  const resetHandle = (h) => {
    const ps = axesOf(h).flatMap((p) => (p.win ? axes.filter((a) => a.win === p.win) : [p]));
    if (ps.length) { for (const p of ps) delete live[p.id]; commit(ps[0].tab, Object.fromEntries(ps.map((p) => [p.id, null]))); show(); return; }
    const c = cardOf(h); if (!c || !c.g.layout?.[c.id]) return; const d = sized(c.g);
    const from = { ...c.g.layout }; saveCells(c.g, resizeCard(from, c.id, NEW_W, NEW_H, d), from, c.id); show();
  };

  const onKey = (ev) => {
    if (ev.key === 'Escape') pressed = [];
    if (onEsc(ev) || drag || narrow || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const h = handleOf(ev); const key = partKey(h ?? ev.target); if (!key) return;
    if (h && ev.key === 'Delete') { eat(ev); note(h); resetHandle(h); return; }
    if (h && axesOf(h).length) {
      let done = false;
      for (const p of axesOf(h)) {
        if (!active(p)) continue;
        const was = current(p, h); const spec = specFor(p, h); const next = stepValue(was, ev.key, spec); if (next === null) continue;
        done = true; const v = kept(next, spec); if (v === null ? !(p.id in saved) : next === was && p.id in saved) continue;
        note(h); const others = Object.fromEntries(axesOf(h).map((a) => [a.id, saved[a.id] ?? null])); remember(key, p.tab, others);
        commit(p.tab, { [p.id]: v });
      }
      if (done) { ev.preventDefault?.(); show(); }
      return;
    }
    const c = cardOf(h ?? ev.target); if (!c) return;
    const dx = { ArrowLeft: -1, ArrowRight: 1 }[ev.key] ?? 0; const dy = { ArrowUp: -1, ArrowDown: 1 }[ev.key] ?? 0; const end = { Home: -99, End: 99 }[ev.key] ?? 0;
    const e = h?.dataset.edge; if (!(dx || dy || (h && end)) || (e === 'e' && dy) || (e === 's' && dx)) return;
    ev.preventDefault?.(); const from = startCells(c.g); const cell = from[c.id]; if (!cell) return; const d = sized(c.g);
    const room = Math.max(d.minH, snapCell(H() - 120, d.rowPx + d.gap)); const tall = end > 0 ? room : end < 0 ? d.minH : cell.h + dy;
    const to = h ? resizeCard(from, c.id, e === 's' ? cell.w : cell.w + dx + end, e === 'e' ? cell.h : tall, d) : moveCard(from, c.id, cell.x + dx, cell.y + dy, d);
    if (sameLayout(from, to)) return;
    note(h ?? ev.target); remember(key, c.g.def.tab, savedCells(c.g), c.g);
    saveCells(c.g, to, from, c.id); show(); cardEl(c.g, c.id)?.scrollIntoView?.({ block: 'nearest' });
  };

  // The page closes an open window on the mousedown that presses the reset button (overlay.js); "This page" still means that window.
  let pressed = [];
  const notePress = (node) => {
    if (node?.closest?.('[id="layoutReset"]')) pressed = inScope('page').sizes.map((p) => p.id); else if (!node?.closest?.('[id="layoutMenu"]')) pressed = [];
  };
  const onDown = (ev) => {
    if (ev.target?.tagName) notePress(ev.target);
    if ((ev.button ?? 0) !== 0 || drag || narrow) return;
    entry = null; const at = { x: ev.clientX ?? 0, y: ev.clientY ?? 0, pid: ev.pointerId };
    const h = handleOf(ev);
    if (h) {
      const ps = axesOf(h); const c = ps.length ? null : cardOf(h); if (!ps.length && !c) return;
      ev.preventDefault?.();
      h.focus?.(); note(h);
      if (ps.length && !active(ps[0])) return;
      h.setPointerCapture?.(ev.pointerId);
      drag = ps.length ? { ...at, kind: 'size', axes: ps.map((p) => ({ p, spec: specFor(p, h), start: current(p, h), v: null })) } : cardDrag(c, at, h.dataset.edge);
      const tallest = drag.axes?.find((a) => a.p.axis === 'h'); if (tallest) setVar(body, '--pane-hold', `${Math.round(tallest.start)}px`);
      body.classList.add('resizing');
      return;
    }
    const c = ev.target?.tagName ? cardOf(ev.target) : null; const head = c && headOf(c);
    if (!head?.contains(ev.target)) return;
    if (ev.target !== head) { const ctl = ev.target.closest(CONTROL); if (ctl && ctl !== head && head.contains(ctl)) return; } // the head itself has the button role
    drag = cardDrag(c, at, 'head');
  };
  const cardDrag = ({ g, id }, at, kind) => { const box = boxOf(g); const s = space(g, box); return { ...at, kind, g, id, px: s.px, py: s.py, scroll: box.scrollTop || 0, from: startCells(g), now: null, on: kind !== 'head' }; };
  const foreign = (ev) => ev.pointerId !== undefined && drag.pid !== undefined && ev.pointerId !== drag.pid;
  const EDGE = 40;
  const onMove = (ev) => {
    if (!drag || foreign(ev)) return;
    if (ev.buttons === 0) { onUp(ev); return; } // the release was lost (outside the browser window)
    const dx = (ev.clientX ?? 0) - drag.x; let dy = (ev.clientY ?? 0) - drag.y;
    if (drag.kind === 'size') {
      for (const a of drag.axes) { const v = dragValue(a.start, a.p.orientation === 'vertical' ? dx : dy, a.spec); if (v !== a.start || a.v !== null) { a.v = v; live[a.p.id] = v; } }
      showSizes(); for (const h of document.querySelectorAll('.pane-handle')) if (axesOf(h).some((p) => drag.axes.some((a) => a.p === p))) refresh(h);
      return;
    }
    const { g, id, from } = drag; const cell = from[id]; const d = sized(g); if (!cell) return;
    if (!drag.on) {
      if (Math.hypot(dx, dy) < MOVE_PX) return;
      drag.on = true; body.classList.add('moving'); const el = cardEl(g, id); try { el?.setPointerCapture?.(ev.pointerId); } catch { /* the pointer is gone already */ }
    }
    const box = boxOf(g);
    if (box) { // near the top or bottom edge the page moves along
      if (box.scrollHeight > box.clientHeight || drag.now) { const r = rect(box); const y = ev.clientY ?? 0; if (y > Math.min(r.bottom, H()) - EDGE) box.scrollTop += 16; else if (y < r.top + EDGE && box.scrollTop > 0) box.scrollTop -= 16; }
      dy += (box.scrollTop || 0) - drag.scroll;
    }
    const cx = snapCell(dx, drag.px); const cy = snapCell(dy, drag.py); const k = drag.kind;
    if (!cx && !cy && !drag.now) return; // still in its own cell: today's look stays until something changes
    drag.now = k === 'head' ? moveCard(from, id, cell.x + cx, cell.y + cy, d) : resizeCard(from, id, k === 's' ? cell.w : cell.w + cx, k === 'e' ? cell.h : cell.h + cy, d);
    showGrid(g); for (const h of kidsOf(cardEl(g, id))) if (isHandle(h)) refresh(h);
  };
  const onUp = (ev) => {
    if (!drag || (ev && foreign(ev))) return;
    const was = drag; const final = was.now && !sameLayout(was.now, was.from) ? { ...was.now, ...was.g.layout } : null;
    drag = null; atRest();
    if (held) { const got = held; held = null; adopt(got); }
    for (const k of Object.keys(live)) delete live[k];
    if (was.kind === 'size') { const set = Object.fromEntries(was.axes.filter((a) => a.v !== null && a.v !== a.start).map((a) => [a.p.id, kept(a.v, a.spec)]).filter(([id, v]) => v !== null || id in saved)); if (Object.keys(set).length) commit(was.axes[0].p.tab, set); } else if (final) saveCells(was.g, final, was.from, was.id);
    show();
  };
  const onDbl = (ev) => { const h = handleOf(ev); if (h) resetHandle(h); };
  const onFocus = (ev) => { if (ev.target?.tagName) note(ev.target); };

  // ---------- api ----------
  const shownPane = (p) => { if (p.win) return Boolean(open(p.win)); return [...document.querySelectorAll('.pane-handle')].some((h) => h.dataset.pane === p.id && active(p) && visible(target(p, h))); };
  const inScope = (scope) => ({ sizes: all.filter((p) => (scope === 'all' ? true : p.off ? false : scope === 'page' ? shownPane(p) : p.id === scope || p.win?.id === scope)),
    cards: gs.filter((g) => scope === 'all' || (scope === 'page' ? visible(boxOf(g)) : g.def.id === scope)) });
  /** Is something in this scope not at its default? For the mark on the reset button. */
  const changed = (scope = 'page') => { const s = inScope(scope); return s.sizes.some((p) => !p.off && p.id in saved) || s.cards.some((g) => Object.keys(cellsOf(g)).length > 0); };
  const reset = (scope) => {
    if (drag) cancelDrag(); entry = null; const s = inScope(scope);
    if (scope === 'page') s.sizes = all.filter((p) => s.sizes.includes(p) || pressed.includes(p.id));
    pressed = [];
    if (scope === 'all') {
      if (!server) for (const p of PANES) if (p.id in saved) savePane(storage, p.tab, p.id, null);
      old = null; pending = server ? { '*': true } : {}; if (!server) rec = { rev: 0, pages: {} };
      writeCopy(); readSaved(); if (server) later();
    } else {
      const by = {}; for (const p of s.sizes) if (p.id in saved) (by[p.tab] ??= {})[p.id] = null;
      for (const [tab, set] of Object.entries(by)) commit(tab, set);
      for (const g of s.cards) wipeCells(g);
    }
    for (const g of gs) { g.back = []; g.home = {}; } show();
  };
  const apply = (id, v) => { if (id === undefined) { readSaved(); show(); return; } if (!byId[id] || !Number.isFinite(v)) return; const b = bound(byId[id]); saved[id] = clamp(v, b.min, b.max); show(); };
  const setUser = () => {
    if (user() === asked && asked !== null && me) return; // the same person: nothing to load
    if (drag) cancelDrag(); held = null; entry = null; if (timer) { clearTimeout(timer); timer = null; }
    loadUser(user()); for (const g of gs) { g.back = []; g.home = {}; g.seen = null; }
    readSaved(); show(); return sync();
  };

  const onResize = () => { if (echo || !alive) return; ensure(); showSizes(); };
  const onWinFocus = () => { if (user() !== asked) setUser(); else sync().then(flush); };
  const onSeen = () => { if (document.visibilityState !== 'hidden') flush(); };
  const onWho = (ev) => { if (ev.target?.getAttribute?.('id') === 'me') setUser(); };
  const listeners = [['keydown', onKey], ['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp], ['dblclick', onDbl], ['focusin', onFocus], ['change', onWho], ['visibilitychange', onSeen]];
  for (const [t, fn] of listeners) document.addEventListener(t, fn);
  // Esc on the window, before the page's own rule for it: the first Esc ends the drag, not the window under it.
  const winListeners = [['resize', onResize], ['focus', onWinFocus], ['pagehide', leave], ['keydown', onEsc, true]];
  for (const [t, fn, cap] of winListeners) win.addEventListener?.(t, fn, cap);

  loadUser(user() || get(WHO_KEY) || '');
  readSaved(); ensure(); show();
  const obs = typeof observe === 'function' ? observe(body, onRedraw) : null;
  sync();

  const destroy = () => {
    alive = false; drag = null; if (timer) clearTimeout(timer);
    for (const [t, fn] of listeners) document.removeEventListener(t, fn);
    for (const [t, fn, cap] of winListeners) win.removeEventListener?.(t, fn, cap);
    obs?.disconnect?.();
    strip();
    atRest();
  };
  return { ensure, destroy, apply, reset, setUser, changed };
}
