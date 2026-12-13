// Dev Desk shell (T-0120): theme switch, tab keys, "/" to search or filter, counts in tab labels, filter sheet.
// An ES module with no imports; the pure helpers are exported for the unit test. It never sets onclick:
// index.html and accounts.js own those handlers, so every listener here is an addEventListener.
const KEY = 'desk-theme';

export function readTheme(storage) {
  try { return storage?.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; }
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

export function mountShell({ document, storage, root = document.documentElement, board = globalThis.DeskBoard?.card,
  filters = globalThis.DeskFilters, overlay = globalThis.DeskOverlay, observe = defaultObserve }) {
  const off = []; // undo functions
  const listen = (target, type, fn) => { target?.addEventListener(type, fn); off.push(() => target.removeEventListener(type, fn)); };
  const $ = (id) => document.getElementById(id);
  const bareLabel = (el) => (el ? String(el.textContent).replace(/\s*\d+$/, '').trim() : '');

  // 1. theme
  let theme = readTheme(storage);
  root.dataset.theme = theme;
  const old = $('themeBtn'); old?.remove();
  const themeBtn = document.createElement('button');
  themeBtn.setAttribute('id', 'themeBtn'); themeBtn.setAttribute('type', 'button');
  themeBtn.title = 'Light / dark'; themeBtn.setAttribute('title', 'Light / dark');
  themeBtn.textContent = 'Theme';
  themeBtn.setAttribute('aria-pressed', String(theme === 'light'));
  const outBtn = $('outBtn');
  if (outBtn?.parentNode) outBtn.parentNode.insertBefore(themeBtn, outBtn);
  listen(themeBtn, 'click', () => {
    theme = theme === 'light' ? 'dark' : 'light';
    root.dataset.theme = theme; themeBtn.setAttribute('aria-pressed', String(theme === 'light')); writeTheme(storage, theme);
  });

  // 2. tabs: roving tabindex and arrow keys
  const tabButtons = () => {
    const out = [];
    for (const bar of document.querySelectorAll('.tabs')) for (const b of bar.children) if (String(b.tagName).toUpperCase() === 'BUTTON') out.push(b);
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
    const cards = $('cards'); if (!cards) return;
    let focused = null;
    for (const c of cards.children) if (!c.classList.contains('narrow')) { focused = c; break; }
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
    setCount('deskTab', labels.deskTab, tickets.length);
    let open = 0;
    try { open = filters?.threads?.(tickets)?.open?.length ?? 0; } catch { open = 0; }
    setCount('actBtn', labels.actBtn, open);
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
    themeBtn.remove();
  };
  return { refresh, destroy };
}

if (globalThis.document && globalThis.DeskBoard) {
  let s = null; try { s = globalThis.localStorage; } catch {}
  globalThis.DeskBoard.ready.then(() => mountShell({ document, storage: s }));
}
