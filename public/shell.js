// Dev Desk shell (T-0120): theme switch, tab keys, "/" to search or filter, counts in tab labels, filter sheet.
// An ES module with two imports (panes.js, tables.js); the pure helpers are exported for the unit test. It never sets onclick:
// index.html and accounts.js own those handlers, so every listener here is an addEventListener.
import { mountPanes } from './panes.js';
import { mountTables } from './tables.js';
const KEY = 'desk-theme';

export function readTheme(storage) {
  try { const v = storage?.getItem(KEY); return v === 'light' || v === 'warm' ? v : 'dark'; } catch { return 'dark'; }
}
export function writeTheme(storage, theme) {
  try { storage?.setItem(KEY, theme); } catch { /* storage blocked: the choice lasts this visit only */ }
}
export function nextTab(ids, currentId, key) {
  const i = ids.indexOf(currentId);
  if (key === 'Home') return ids[0] ?? null;
  if (key === 'End') return ids[ids.length - 1] ?? null;
  if (key === 'ArrowRight') return ids.length ? ids[(i + 1) % ids.length] : null;
  if (key === 'ArrowLeft') return ids.length ? ids[(i <= 0 ? ids.length : i) - 1] : null;
  return null;
}
export function isTyping(target) {
  if (!target) return false;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(String(target.tagName ?? '').toUpperCase()) || Boolean(target.isContentEditable);
}

const defaultObserve = (el, cb) => {
  if (typeof MutationObserver !== 'function' || !el) return null;
  const mo = new MutationObserver(cb); mo.observe(el, { childList: true }); return mo;
};

// Looks again, at most 8 times a second, after a page switch, a redraw or a change of a size.
const defaultWatch = (cb, document) => {
  if (typeof MutationObserver !== 'function') return null;
  let t = null; const later = () => { t ??= setTimeout(() => { t = null; cb(); }, 125); };
  const sizes = new MutationObserver(later), pages = new MutationObserver(later);
  sizes.observe(document.body, { attributes: true, attributeFilter: ['style'] });
  pages.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'data-grid-on', 'open'] });
  return { disconnect() { clearTimeout(t); sizes.disconnect(); pages.disconnect(); } };
};

export function mountShell({ document, storage, root = document.documentElement, board = globalThis.DeskBoard?.card,
  filters = globalThis.DeskFilters, overlay = globalThis.DeskOverlay, observe = defaultObserve, watch = defaultWatch, win = globalThis, panes = mountPanes, tables = mountTables }) {
  const off = []; // undo functions
  const listen = (target, type, fn) => { if (!target) return; target.addEventListener(type, fn); off.push(() => target.removeEventListener(type, fn)); };
  const $ = (id) => document.getElementById(id);
  const bareLabel = (el) => (el ? String(el.textContent).replace(/\s*\d+$/, '').trim() : '');

  // 1. theme: a sun / moon pair
  let theme = readTheme(storage);
  root.dataset.theme = theme;
  $('themeSw')?.remove(); $('themeBtn')?.remove();
  const SVGNS = 'http://www.w3.org/2000/svg';
  const icon = (shapes) => {
    const svg = document.createElementNS(SVGNS, 'svg');
    for (const [k, v] of Object.entries({ width: '16', height: '16', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.75', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
    for (const [tag, attrs] of shapes) {
      const el = document.createElementNS(SVGNS, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      svg.append(el);
    }
    return svg;
  };
  const rays = ['M12 2v2', 'M12 20v2', 'm4.93 4.93 1.41 1.41', 'm17.66 17.66 1.41 1.41', 'M2 12h2', 'M20 12h2', 'm6.34 17.66-1.41 1.41', 'm19.07 4.93-1.41 1.41'];
  const sunSvg = icon([['circle', { cx: '12', cy: '12', r: '4' }], ...rays.map((d) => ['path', { d }])]);
  const moonSvg = icon([['path', { d: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z' }]]);
  const warmSvg = icon([['path', { d: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8Z' }], ['path', { d: 'M14 3v5h5' }]]);
  const themeSw = document.createElement('span');
  themeSw.setAttribute('id', 'themeSw'); themeSw.setAttribute('role', 'group'); themeSw.setAttribute('aria-label', 'Theme');
  const mkBtn = (id, label, svg) => {
    const b = document.createElement('button');
    b.setAttribute('id', id); b.setAttribute('type', 'button'); b.setAttribute('aria-label', label); b.setAttribute('title', label);
    b.append(svg); return b;
  };
  const dayBtn = mkBtn('themeDay', 'Day', sunSvg);
  const nightBtn = mkBtn('themeNight', 'Night', moonSvg);
  const warmBtn = mkBtn('themeWarm', 'Warm', warmSvg);
  themeSw.append(dayBtn, nightBtn, warmBtn);
  const syncTheme = () => { dayBtn.setAttribute('aria-pressed', String(theme === 'light')); nightBtn.setAttribute('aria-pressed', String(theme === 'dark')); warmBtn.setAttribute('aria-pressed', String(theme === 'warm')); };
  syncTheme();
  const outBtn = $('outBtn');
  if (outBtn?.parentNode) outBtn.parentNode.insertBefore(themeSw, outBtn);
  const setTheme = (t) => {
    if (t === theme) return;
    theme = t; root.dataset.theme = t; syncTheme(); writeTheme(storage, t);
  };
  listen(dayBtn, 'click', () => setTheme('light'));
  listen(nightBtn, 'click', () => setTheme('dark'));
  listen(warmBtn, 'click', () => setTheme('warm'));
  const ph = panes ? panes({ document, storage, win, fetch: win.fetch?.bind(win), user: () => $('me')?.value ?? '' }) : null;
  const th = tables ? tables({ document, storage }) : null;

  // 1b. Δ 2026-12-22 (T-0218): reset the layout; one icon, a menu with two rows, a mark when the open page is changed
  $('layoutReset')?.remove(); $('layoutMenu')?.remove();
  const resetBtn = mkBtn('layoutReset', 'Reset layout', icon([['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }], ['path', { d: 'M3 3v5h5' }]]));
  resetBtn.setAttribute('aria-haspopup', 'menu'); resetBtn.setAttribute('aria-expanded', 'false');
  if (themeSw.parentNode) themeSw.parentNode.insertBefore(resetBtn, themeSw); // the theme group stays right before Sign out (DSK-T17)
  let menu = null;
  const closeMenu = () => {
    if (!menu) return;
    const m = menu; menu = null; const back = m.contains(document.activeElement);
    overlay?.forget?.(m); m.remove(); resetBtn.setAttribute('aria-expanded', 'false'); if (back) resetBtn.focus();
  };
  const openMenu = () => {
    menu = document.createElement('div'); menu.className = 'menu floating';
    for (const [k, v] of [['id', 'layoutMenu'], ['role', 'menu'], ['aria-label', 'Reset layout']]) menu.setAttribute(k, v);
    const rows = [['page', 'This page'], ['all', 'All pages']].map(([scope, words]) => {
      const b = document.createElement('button'); b.setAttribute('type', 'button'); b.setAttribute('role', 'menuitem'); b.setAttribute('tabindex', '-1'); b.textContent = words;
      b.addEventListener('click', () => { closeMenu(); ph?.reset?.(scope); syncReset(); });
      return b;
    });
    menu.addEventListener('keydown', (ev) => {
      if (ev.key === 'Tab') { closeMenu(); return; }
      const i = rows.indexOf(document.activeElement);
      const to = { ArrowDown: (i + 1) % rows.length, ArrowUp: (i <= 0 ? rows.length : i) - 1, Home: 0, End: rows.length - 1 }[ev.key];
      if (to === undefined) return;
      ev.preventDefault?.(); rows[to].focus();
    });
    menu.append(...rows); document.body.append(menu);
    const r = resetBtn.getBoundingClientRect(), wide = menu.getBoundingClientRect().width;
    menu.style.setProperty('top', `${r.bottom + 4}px`); menu.style.setProperty('left', `${Math.max(8, Math.min(r.right - wide, (win.innerWidth || 1920) - wide - 8))}px`);
    overlay?.open?.(menu, { close: closeMenu, anchor: resetBtn });
    resetBtn.setAttribute('aria-expanded', 'true'); rows[0].focus();
  };
  const syncReset = () => {
    const on = Boolean(ph?.changed('page'));
    if (on === resetBtn.hasAttribute('data-changed')) return;
    const words = on ? 'Reset layout (changed on this page)' : 'Reset layout';
    if (on) resetBtn.setAttribute('data-changed', ''); else resetBtn.removeAttribute('data-changed');
    resetBtn.setAttribute('title', words); resetBtn.setAttribute('aria-label', words);
  };
  listen(resetBtn, 'click', () => { if (menu) closeMenu(); else openMenu(); });
  listen(resetBtn, 'keydown', (ev) => { if (ev.key === 'ArrowDown' && !menu) { ev.preventDefault?.(); openMenu(); } });
  syncReset();
  const looker = watch ? watch(syncReset, document) : null;

  // 2. tabs: roving tabindex and arrow keys
  const tabButtons = () => {
    const out = [];
    for (const bar of document.querySelectorAll('.tabs')) for (const b of bar.children) if (String(b.tagName).toUpperCase() === 'BUTTON' && !b.hidden && !b.classList?.contains('modoff')) out.push(b); // Δ 2026-12-16 (ship, SHIP-T09): skip the hidden CI tab
    return out;
  };
  const rove = () => {
    const tabs = tabButtons(); if (!tabs.length) return;
    const sel = tabs.find((b) => b.getAttribute('aria-selected') === 'true') ?? tabs[0];
    for (const b of tabs) b.setAttribute('tabindex', b === sel ? '0' : '-1');
  };
  listen(document, 'keydown', (ev) => {
    const tabs = tabButtons();
    if (tabs.includes(ev.target) && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(ev.key)) {
      const ids = tabs.map((b) => b.getAttribute('id'));
      const to = tabs.find((b) => b.getAttribute('id') === nextTab(ids, ev.target.getAttribute('id'), ev.key));
      if (!to) return;
      ev.preventDefault?.();
      for (const b of tabs) b.setAttribute('tabindex', b === to ? '0' : '-1');
      to.focus();
      return;
    }
    // 3. "/" jumps to the search or the filters of the focused card
    if (ev.key !== '/' || ev.ctrlKey || ev.metaKey || ev.altKey || isTyping(ev.target) || board?.busy?.()) return;
    const cards = $('cards'); if (!cards || cards.hidden) return; // Δ 2026-12-16 (ship, SHIP-T05): r14 hides the cards on System, Usage, CI
    let focused = null;
    for (const c of cards.children) if (c.classList.contains('dcard') && !c.classList.contains('narrow')) { focused = c; break; }
    const which = focused?.dataset?.card;
    if (which === 'activity') { const s = document.querySelectorAll('.fsearch')[0]; if (!s) return; ev.preventDefault?.(); s.focus(); }
    else if (which === 'board') { ev.preventDefault?.(); openFilters(); filtersEl()?.querySelectorAll('.fchip')[0]?.focus(); }
  });

  // 4. counts in labels
  const labels = { deskTab: bareLabel($('deskTab')) || 'Desk', actBtn: bareLabel($('actBtn')) || 'Threads' };
  const setCount = (id, label, n) => {
    const el = $(id); if (!el) return;
    el.textContent = '';
    const span = document.createElement('span'); span.className = 'tabn'; span.textContent = String(n);
    el.append(document.createTextNode(`${label} `), span);
  };
  const refresh = () => {
    let tickets = [];
    try { tickets = board?.tickets?.() ?? []; } catch { tickets = []; }
    // Δ 2026-12-16 (ship, SHIP-T01): r14 (T-0122) owns the Board count in #boardN; never wipe it
    if (!$('boardN')) setCount('deskTab', labels.deskTab, tickets.length);
    const act = $('actBtn');
    if (act && !act.hidden) { // Delta 2026-12-29 (T-0333): no count for a button that is off
      let open = 0;
      try { open = filters?.threads?.(tickets)?.open?.length ?? 0; } catch { open = 0; }
      setCount('actBtn', labels.actBtn, open);
    }
    const fb = $('filtBtn');
    if (fb) {
      const n = Array.from(filtersEl()?.querySelectorAll('.fchip') ?? []).filter((c) => c.getAttribute('aria-pressed') === 'false').length;
      if (n > 0) { fb.textContent = ''; const span = document.createElement('span'); span.className = 'tabn'; span.textContent = String(n); fb.append(document.createTextNode('Filters '), span); }
      else fb.textContent = 'Filters';
    }
    rove();
  };
  const boardEl = $('board');
  const watcher = observe ? observe(boardEl, refresh) : null;

  // 5. filter sheet
  const filtersEl = () => $('filters');
  function closeFilters() {
    const f = filtersEl(); if (!f) return;
    f.hidden = true; $('filtBtn')?.setAttribute('aria-expanded', 'false'); overlay?.forget?.(f);
  }
  function openFilters() {
    const f = filtersEl(); if (!f) return;
    f.hidden = false; $('filtBtn')?.setAttribute('aria-expanded', 'true');
    overlay?.open?.(f, { close: closeFilters, anchor: $('filtBtn') });
  }
  listen($('filtBtn'), 'click', () => { // runs after index.html's own toggle: only syncs the overlay
    const f = filtersEl(); if (!f) return;
    if (f.hidden === false) overlay?.open?.(f, { close: closeFilters, anchor: $('filtBtn') }); else overlay?.forget?.(f);
  });

  // 6. data-open on the drawer buttons
  const openers = ['actBtn', 'accBtn'];
  for (const id of openers) {
    listen($(id), 'click', () => { for (const o of openers) { const b = $(o); if (!b) continue; if (o === id) b.setAttribute('data-open', 'true'); else b.removeAttribute('data-open'); } });
  }
  listen($('dlg'), 'close', () => { for (const o of openers) $(o)?.removeAttribute('data-open'); });

  refresh();

  // 7. destroy
  const destroy = () => {
    for (const u of off.splice(0)) u();
    watcher?.disconnect?.();
    ph?.destroy?.(); th?.destroy?.();
    looker?.disconnect?.(); closeMenu();
    $('themeSw')?.remove(); $('layoutReset')?.remove();
  };
  return { refresh, destroy };
}

if (globalThis.document && globalThis.DeskBoard) {
  let s = null; try { s = globalThis.localStorage; } catch {}
  globalThis.DeskBoard.ready.then(() => mountShell({ document, storage: s }));
}
