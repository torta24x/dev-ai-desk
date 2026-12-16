// Sortable and resizable tables and lists (T-0120, owner 12-13 "same for dev desk"). Pure core first, then a DOM layer
// that adds a sort button and a resize grip to each header cell and re-applies the saved state after every redraw.
// No imports, no side effects at import. Text goes in through textContent / append only.

export const MIN_COL = 60;
const MAX_COL = 2000;
const BOARD_MIN = 160;
const BOARD_MAX = 640;
const STEP = 16;
export const FROW_DEFAULTS = ['12px', 'minmax(0,1fr)', '108px', '70px', '82px'];
const BOARD_TRACK = 'minmax(165px,1fr)';

// Table and list specs (plan r2 1.2, rows 1-7).
export const SPECS = {
  board: { kind: 'board', sort: false },
  agents: { kind: 'list', sort: true, defaults: FROW_DEFAULTS },
  tasks: { kind: 'list', sort: true, defaults: FROW_DEFAULTS },
  'threads-asks': { kind: 'table', sort: true },
  sessions: { kind: 'table', sort: true },
  'panel-asks': { kind: 'table', sort: true },
  'acc-restart': { kind: 'table', sort: true },
};

// ---- pure core ----

// Next sort keys after a click on column `col`. Max 2 keys of { col, dir }.
export function cycleSort(keys = [], col, shift = false) {
  const ks = keys.map((k) => ({ ...k }));
  const step = (k) => (k.dir === 'asc' ? { ...k, dir: 'desc' } : null);
  if (!shift) {
    if (ks[0]?.col === col) { const n = step(ks[0]); return n ? [n] : ks.slice(1); } // asc -> desc drops key 2 (TW7 test); desc -> removed promotes key 2
    return [{ col, dir: 'asc' }];
  }
  if (!ks.length) return [{ col, dir: 'asc' }];
  if (ks[0].col === col) { const n = step(ks[0]); return n ? [n, ...ks.slice(1)] : ks.slice(1); }
  if (ks[1]?.col === col) { const n = step(ks[1]); return n ? [ks[0], n] : [ks[0]]; }
  return [ks[0], { col, dir: 'asc' }];
}

const SUFFIX = { '': 1, '%': 1, k: 1e3, kb: 1e3, mb: 1e6, gb: 1e9 };
const UNIT = { s: 1, min: 60, h: 3600, d: 86400 };

// Text of a cell -> { n, s }: n is a number (plain, with suffix, a duration in seconds, a date in ms) or null.
export function parseCell(text) {
  if (text && typeof text === 'object') {
    const out = parseCell(text.text);
    const n = text.sort == null || text.sort === '' ? NaN : Number(text.sort);
    if (Number.isFinite(n)) out.n = n;
    return out;
  }
  const t = String(text ?? '').trim();
  const s = t.toLowerCase();
  const out = { n: null, s };
  if (!t) return out;
  const dur = t.replace(/\s+ago$/i, '').trim();
  if (/^(?:\d+(?:\.\d+)?\s*(?:s|min|h|d)(?:\s+|$))+$/i.test(dur)) {
    let sum = 0;
    for (const m of dur.matchAll(/(\d+(?:\.\d+)?)\s*(s|min|h|d)/gi)) sum += Number(m[1]) * UNIT[m[2].toLowerCase()];
    out.n = sum;
    return out;
  }
  let m = /^(-?\d[\d,]*(?:\.\d+)?|-?\.\d+)\s*(%|k|M|kb|mb|gb)?$/i.exec(t);
  if (m) {
    const n = Number(m[1].replace(/,/g, ''));
    const suf = m[2] ?? '';
    const mult = suf === 'M' ? 1e6 : suf === 'm' ? null : SUFFIX[suf.toLowerCase()];
    if (Number.isFinite(n) && mult != null) { out.n = n * mult; return out; }
  }
  m = /^(\d[\d,]*)\s+of\s+\d/i.exec(t);
  if (m) { out.n = Number(m[1].replace(/,/g, '')); return out; }
  // Machine value first (data-sort). Locale text is only a fallback: ISO, or the slash/dot form an older test pins.
  if (/\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}/.test(t)) {
    const d = Date.parse(t);
    if (Number.isFinite(d)) out.n = d;
  }
  return out;
}

const asCell = (x) => (typeof x === 'string' ? parseCell(x) : x ?? parseCell(''));
const rankOf = (c) => (c.s === '' ? 2 : c.n != null ? 0 : 1);

// Ascending order: numbers, then text, then empty. Accepts text or a parseCell result.
export function compareCells(a, b) {
  const x = asCell(a); const y = asCell(b);
  const rx = rankOf(x); const ry = rankOf(y);
  if (rx !== ry) return rx - ry;
  if (rx === 0) return x.n === y.n ? 0 : x.n < y.n ? -1 : 1;
  if (rx === 1) return x.s.localeCompare(y.s, undefined, { numeric: true });
  return 0;
}

// rows: [{ ord, vals: [text] }] -> the ords in display order. Stable; empty cells stay last in both directions.
export function sortOrder(rows, keys = []) {
  const items = rows.map((r, idx) => ({ idx, ord: Number(r.ord), cells: (r.vals ?? []).map(parseCell) }));
  if (keys.length) {
    items.sort((a, b) => {
      for (const k of keys) {
        const ca = a.cells[k.col] ?? parseCell(''); const cb = b.cells[k.col] ?? parseCell('');
        const ea = ca.s === ''; const eb = cb.s === '';
        if (ea || eb) { if (ea && eb) continue; return ea ? 1 : -1; }
        const c = compareCells(ca, cb);
        if (c) return k.dir === 'desc' ? -c : c;
      }
      return a.idx - b.idx;
    });
  } else items.sort((a, b) => a.ord - b.ord);
  return items.map((i) => i.ord);
}

export const clampCol = (px) => Math.max(MIN_COL, Math.round(px));

// Grid track string: widths[i] (px) replaces defaults[i].
export function colTracks(defaults, widths = {}) {
  return defaults.map((d, i) => (widths?.[i] != null ? `${Math.round(widths[i])}px` : d)).join(' ');
}

const emptyState = () => ({ sort: [], widths: {} });
export function loadTable(storage, id) {
  try {
    const v = JSON.parse(storage.getItem(`desk-table:${id}`));
    if (!v || typeof v !== 'object') return emptyState();
    const sort = Array.isArray(v.sort) ? v.sort.filter((k) => k && Number.isInteger(k.col) && (k.dir === 'asc' || k.dir === 'desc')).slice(0, 2).map((k) => ({ col: k.col, dir: k.dir })) : [];
    const widths = {};
    if (v.widths && typeof v.widths === 'object') for (const [k, w] of Object.entries(v.widths)) if (typeof w === 'number' && Number.isFinite(w)) widths[k] = w;
    return { sort, widths };
  } catch { return emptyState(); }
}
export function saveTable(storage, id, state) {
  try { storage.setItem(`desk-table:${id}`, JSON.stringify({ sort: state.sort ?? [], widths: state.widths ?? {} })); } catch { /* storage may be blocked */ }
}

// ---- DOM layer ----

// Watches the whole page for new nodes, one call per frame; changes inside an svg (the flow graph redraws often) are ignored.
export const defaultObserve = (el, cb) => {
  if (typeof MutationObserver !== 'function' || !el) return null;
  let queued = false;
  const later = globalThis.requestAnimationFrame ? (f) => globalThis.requestAnimationFrame(f) : (f) => setTimeout(f, 16);
  const mo = new MutationObserver((records) => {
    if (records.every((r) => r.target?.closest?.('svg'))) return;
    if (queued) return;
    queued = true;
    later(() => { queued = false; cb(); });
  });
  mo.observe(el, { childList: true, subtree: true });
  return mo;
};

const kidsOf = (n) => [...n.children].filter((c) => c.tagName !== '#TEXT');
const tag = (n) => String(n.tagName ?? '').toUpperCase();
const cellValue = (cell) => {
  if (!cell) return '';
  const t = String(cell.textContent ?? '').trim();
  if (t && cell.dataset?.sort != null && cell.dataset.sort !== '') return { text: t, sort: cell.dataset.sort };
  if (t) return t;
  const f = cell.querySelectorAll('input,select')[0];
  return f ? String(f.value ?? '').trim() : '';
};

export function mountTables({ document, storage, observe = defaultObserve } = {}) {
  const states = new Map();
  const stateOf = (id) => { if (!states.has(id)) states.set(id, loadTable(storage, id)); return states.get(id); };
  const save = (id) => saveTable(storage, id, stateOf(id));
  let drag = null;
  const offs = [];
  const listen = (target, type, fn, opt) => { target.addEventListener(type, fn, opt); offs.push(() => target.removeEventListener?.(type, fn)); };

  // ---- finding ----
  const tableId = (t) => {
    if (t.classList.contains('asks')) return t.closest('.panel') ? 'panel-asks' : 'threads-asks';
    if (t.classList.contains('act')) return 'sessions';
    return null;
  };
  const targets = () => {
    const out = [];
    const holder = document.getElementById('accRestartResult');
    const acc = holder ? (tag(holder) === 'TABLE' ? holder : holder.querySelectorAll('table')[0]) : null;
    if (acc) out.push({ kind: 'table', id: 'acc-restart', el: acc });
    for (const t of document.querySelectorAll('table')) { const id = t === acc ? null : tableId(t); if (id) out.push({ kind: 'table', id, el: t }); }
    for (const el of document.querySelectorAll('.fagents')) out.push({ kind: 'list', id: 'agents', el });
    for (const el of document.querySelectorAll('.ftasks')) out.push({ kind: 'list', id: 'tasks', el });
    const board = document.getElementById('board');
    if (board) out.push({ kind: 'board', id: 'board', el: board });
    return out;
  };

  // header cells and row groups of a table or list
  const headerOf = (tg) => {
    if (tg.kind === 'table') {
      const hr = [...tg.el.querySelectorAll('tr')].find((r) => kidsOf(r).some((c) => tag(c) === 'TH'));
      return hr ? { row: hr, cells: kidsOf(hr).filter((c) => tag(c) === 'TH') } : null;
    }
    const hr = tg.el.querySelectorAll('.fhdr')[0];
    return hr ? { row: hr, cells: kidsOf(hr) } : null;
  };
  const groupsOf = (tg, header) => {
    if (tg.kind === 'table') {
      const by = new Map();
      for (const r of tg.el.querySelectorAll('tr')) {
        if (r === header.row || kidsOf(r).some((c) => tag(c) === 'TH')) continue;
        const p = r.parentNode;
        if (!by.has(p)) by.set(p, { parent: p, rows: [] });
        by.get(p).rows.push(r);
      }
      return [...by.values()];
    }
    const secs = tg.el.querySelectorAll('.fsecrows');
    const holders = secs.length ? [...secs] : [...tg.el.querySelectorAll('.frows')];
    return holders.map((p) => ({ parent: p, rows: kidsOf(p).filter((c) => c.classList.contains('frow') && !c.classList.contains('fhdr')) }));
  };

  // ---- grips ----
  const makeGrip = (label, { min, max, value, onSet, onReset }) => {
    const g = document.createElement('span');
    g.className = 'col-grip';
    g.setAttribute('role', 'separator'); g.setAttribute('tabindex', '0'); g.setAttribute('aria-orientation', 'vertical');
    g.setAttribute('aria-label', `Resize ${label} column`); g.setAttribute('aria-valuemin', String(min)); g.setAttribute('aria-valuemax', String(max));
    g.setAttribute('aria-valuenow', String(Math.round(value())));
    const clamp = (px) => Math.min(max, Math.max(min, Math.round(px)));
    g.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation?.(); ev.preventDefault?.(); g.focus?.();
      try { g.setPointerCapture?.(ev.pointerId); } catch { /* no capture */ }
      drag = { x: ev.clientX ?? 0, start: value(), clamp, onSet, g };
    });
    g.addEventListener('click', (ev) => ev.stopPropagation?.());
    g.addEventListener('keydown', (ev) => {
      const d = ev.key === 'ArrowRight' ? STEP : ev.key === 'ArrowLeft' ? -STEP : 0;
      if (!d) return;
      ev.preventDefault?.(); ev.stopPropagation?.();
      const w = clamp(value() + d);
      onSet(w, true); g.setAttribute('aria-valuenow', String(w));
    });
    g.addEventListener('dblclick', (ev) => { ev.stopPropagation?.(); ev.preventDefault?.(); onReset(); });
    return g;
  };
  const move = (ev) => {
    if (!drag) return;
    const w = drag.clamp(drag.start + (ev.clientX ?? 0) - drag.x);
    drag.last = w; drag.onSet(w, false); drag.g.setAttribute('aria-valuenow', String(w));
  };
  const end = () => { if (!drag) return; const d = drag; drag = null; if (d.last != null) d.onSet(d.last, true); };
  listen(document, 'pointermove', move);
  listen(document, 'pointerup', end);
  listen(document, 'pointercancel', end);

  // ---- widths ----
  const thRect = (th) => Math.round(th.getBoundingClientRect?.().width || 0);
  const applyTableWidths = (table, ths, widths, force) => {
    const sig = JSON.stringify(widths);
    if (!force && table.dataset.wsig === sig && table.dataset.frozenPx != null) return;
    table.dataset.wsig = sig;
    if (!Object.keys(widths).length) {
      for (const th of ths) th.style.removeProperty('width');
      table.style.removeProperty('table-layout'); table.style.removeProperty('width');
      delete table.dataset.frozenPx;
      return;
    }
    if (table.dataset.frozenPx == null) {
      const rects = ths.map(thRect);
      if (rects.some((w) => !(w > 0))) return; // hidden table: nothing to freeze yet, retry on the next pass
      table.dataset.frozenPx = JSON.stringify(rects);
    }
    const frozen = JSON.parse(table.dataset.frozenPx);
    const px = ths.map((_, j) => (widths[j] != null ? Math.round(widths[j]) : frozen[j]));
    ths.forEach((th, j) => th.style.setProperty('width', `${px[j]}px`));
    table.style.setProperty('table-layout', 'fixed');
    table.style.setProperty('width', `${px.reduce((x, y) => x + y, 0)}px`);
  };

  // ---- enhance and apply ----
  const enhanceCell = (tg, cell, i, widthOf, setWidth, resetWidth) => {
    cell.dataset.col = String(i);
    if (cell.querySelectorAll('.th-sort').length) return;
    const label = String(cell.textContent ?? '').trim();
    if (!label) return;
    cell.dataset.label = label;
    cell.textContent = '';
    const arrow = document.createElement('span');
    arrow.className = 'sort-ar'; arrow.setAttribute('aria-hidden', 'true');
    if (SPECS[tg.id].sort) {
      const b = document.createElement('button');
      b.className = 'th-sort'; b.setAttribute('type', 'button'); b.setAttribute('aria-label', `Sort by ${label}`);
      b.append(label, arrow);
      b.addEventListener('click', (ev) => {
        const st = stateOf(tg.id);
        st.sort = cycleSort(st.sort, i, Boolean(ev.shiftKey));
        save(tg.id); ensure();
      });
      cell.append(b);
    } else cell.append(label);
    cell.append(makeGrip(label, { min: MIN_COL, max: MAX_COL, value: widthOf, onSet: setWidth, onReset: resetWidth }));
  };

  const applySort = (tg, header, groups) => {
    const st = stateOf(tg.id);
    for (const g of groups) {
      let max = -1;
      for (const r of g.rows) if (r.dataset.ord != null && r.dataset.ord !== '') max = Math.max(max, Number(r.dataset.ord));
      for (const r of g.rows) if (r.dataset.ord == null || r.dataset.ord === '') r.dataset.ord = String(++max);
      const data = g.rows.map((r) => {
        const cells = kidsOf(r);
        return { row: r, ord: Number(r.dataset.ord), vals: header.cells.map((_, i) => cellValue(cells[i])) };
      });
      const ords = sortOrder(data, st.sort);
      const byOrd = new Map(data.map((d) => [d.ord, d.row]));
      const want = ords.map((o) => byOrd.get(o));
      const nowOrder = kidsOf(g.parent).filter((c) => g.rows.includes(c));
      if (want.length === nowOrder.length && want.every((r, i) => r === nowOrder[i])) continue;
      g.parent.append(...want);
    }
    header.cells.forEach((cell, i) => {
      const k = st.sort.findIndex((x) => x.col === i);
      if (k < 0) { cell.removeAttribute('aria-sort'); delete cell.dataset.sortRank; return; }
      cell.setAttribute('aria-sort', st.sort[k].dir === 'asc' ? 'ascending' : 'descending');
      if (k === 1) cell.dataset.sortRank = '2'; else delete cell.dataset.sortRank;
    });
  };

  const doTableOrList = (tg) => {
    const header = headerOf(tg);
    if (!header) return;
    if (tg.kind === 'list') header.row.removeAttribute('aria-hidden');
    const st = stateOf(tg.id);
    const reapply = () => {
      if (tg.kind === 'table') applyTableWidths(tg.el, header.cells, st.widths, true);
      else tg.el.style.setProperty('--frow-cols', colTracks(SPECS[tg.id].defaults, st.widths));
    };
    header.cells.forEach((cell, i) => {
      const widthOf = () => st.widths[i] ?? (thRect(cell));
      const setWidth = (w, persist) => {
        st.widths[i] = w;
        if (tg.kind === 'table') applyTableWidths(tg.el, header.cells, st.widths, true);
        else tg.el.style.setProperty('--frow-cols', colTracks(SPECS[tg.id].defaults, st.widths));
        if (persist) save(tg.id);
      };
      const resetWidth = () => { delete st.widths[i]; save(tg.id); reapply(); };
      enhanceCell(tg, cell, i, widthOf, setWidth, resetWidth);
    });
    if (tg.kind === 'table') applyTableWidths(tg.el, header.cells, st.widths, false);
    else tg.el.style.setProperty('--frow-cols', colTracks(SPECS[tg.id].defaults, st.widths));
    applySort(tg, header, groupsOf(tg, header));
  };

  const doBoard = (tg) => {
    const st = stateOf('board');
    const cols = kidsOf(tg.el).filter((c) => c.classList.contains('col'));
    const reapply = () => {
      const w = {};
      cols.forEach((c, i) => { if (st.widths[c.dataset.status] != null) w[i] = st.widths[c.dataset.status]; });
      tg.el.style.setProperty('--board-cols', colTracks(cols.map(() => BOARD_TRACK), w));
    };
    for (const col of cols) {
      const key = col.dataset.status;
      const h2 = col.querySelectorAll('h2')[0];
      if (!h2 || h2.querySelectorAll('.col-grip').length) continue;
      const label = String(h2.textContent ?? '').trim() || key;
      h2.append(makeGrip(label, {
        min: BOARD_MIN, max: BOARD_MAX,
        value: () => st.widths[key] ?? Math.round(col.getBoundingClientRect?.().width || 0),
        onSet: (w, persist) => { st.widths[key] = w; reapply(); if (persist) save('board'); },
        onReset: () => { delete st.widths[key]; save('board'); reapply(); },
      }));
    }
    if (cols.length) { if (Object.keys(st.widths).length) reapply(); else tg.el.style.removeProperty('--board-cols'); }
  };

  function ensure() {
    for (const tg of targets()) {
      if (tg.kind === 'board') doBoard(tg); else doTableOrList(tg);
    }
  }

  ensure();
  const mo = observe ? observe(document.body, () => ensure()) : null;

  function destroy() {
    for (const off of offs.splice(0)) off();
    mo?.disconnect?.();
    drag = null;
    for (const g of document.querySelectorAll('.col-grip')) g.remove();
    for (const b of document.querySelectorAll('.th-sort')) {
      const cell = b.parentNode;
      b.remove();
      if (cell?.dataset?.label) { cell.textContent = cell.dataset.label; delete cell.dataset.label; }
      cell?.removeAttribute?.('aria-sort');
    }
  }
  return { ensure, destroy };
}
