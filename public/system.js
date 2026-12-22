// Δ 2026-12-13 (T-0122): the System tab. One panel per machine (this desk's box first, then the machines that report in),
// numbers first: CPU, RAM, load. Every value is placed with textContent, never markup.
// Δ 2026-12-14 (T-0134): owner 12-14 "a dedicated page for monitoring htop": table visible, cores, swap, tasks, sortable (replaces "one click away").
// A machine on the old reporter (no procs) keeps the closed "Top processes" list.

const GB = 2 ** 30;
export const fmtBytes = (n) => { const v = Math.round((Number(n) / GB) * 10) / 10; return `${Number.isInteger(v) ? String(v) : v.toFixed(1)} GB`; };
export const pct = (n) => `${Math.round(Number(n) || 0)}%`;
export const machineLabel = (name) => { const s = String(name ?? ''); return s.charAt(0).toUpperCase() + s.slice(1); };

// Δ 2026-12-14 (T-0134): htop-style helpers.
export const band = (p) => (p < 60 ? 'good' : p < 85 ? 'warn' : 'crit');
export const fmtSize = (b) => {
  const n = Number(b); if (b == null || !Number.isFinite(n) || n < 0) return '-';
  if (n < 1024) return `${Math.round(n)}B`;
  if (n < 1024 ** 2) return `${Math.round(n / 1024)}K`;
  if (n < 1024 ** 3) return `${Math.round(n / 1024 ** 2)}M`;
  const g = n / 1024 ** 3; return `${g < 10 ? g.toFixed(1) : Math.round(g)}G`;
};
export const fmtCpuTime = (sec) => {
  const n = Number(sec); if (sec == null || !Number.isFinite(n) || n < 0) return '-';
  const s = Math.floor(n); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const r = s % 60; const two = (x) => String(x).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(r)}` : `${m}:${two(r)}`;
};
export const fmtDur = (sec) => {
  const s = Math.max(0, Math.floor(Number(sec) || 0)); const d = Math.floor(s / 86400); const h = Math.floor((s % 86400) / 3600); const m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
};
export const fmtAge = (sec) => { const s = Math.max(0, Math.floor(Number(sec) || 0)); return s < 120 ? `${s} s ago` : `${Math.floor(s / 60)} min ago`; };
export const sortProcs = (procs, key) => [...procs].sort((a, b) => (Number(b[key]) - Number(a[key])) || (a.pid - b.pid));

export const FIRST_REFRESH_MS = 30000; // until the server sends refreshMs
// Δ 2026-12-21 (T-0158 fix r1): a failed call with no refreshMs known yet retries at the config default (10 s), not 30 s.
export const RETRY_MS = 10000;

// Δ 2026-12-21 (T-0158): owner 12-21 "qserver status like htop , btop , pending" and "refresh rate should be 10s only when
// someone is watching the page": the Machines tab. Load against its ceiling, disk, net, gpu, process groups, the Pending strip.
// loadBand: over the ceiling = crit; under 60% of it = good; else warn. No ceiling = null (today's tile).
export const loadBand = (load, ceiling) => {
  const l = Number(load); const c = Number(ceiling);
  if (!(c > 0) || !Number.isFinite(l)) return null;
  return l > c ? 'crit' : l / c < 0.6 ? 'good' : 'warn';
};
export const GROUPS = [['claude', 'claude'], ['node', 'node/vitest'], ['chrome', 'chrome'], ['postgres', 'postgres'], ['docker', 'docker']];
export const DISK_SHOWN = 4;
// The state a row is in; an old server sends no state key, so derive it.
export const stateOf = (m) => (['live', 'waiting', 'offline', 'noSystem'].includes(m?.state) ? m.state : m?.noSystem ? 'noSystem' : m?.stale ? 'offline' : 'live');
// A missing visibility or focus API counts as watching.
const defaultWatching = (document) => () => document?.visibilityState !== 'hidden' && (typeof document?.hasFocus === 'function' ? document.hasFocus() !== false : true);
const fmtRate = (b) => (Number.isFinite(Number(b)) && Number(b) >= 0 ? `${fmtSize(b)}/s` : '-');

export function mountSystem({ document, root, api, schedule = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); }, clock = (ms) => new Date(ms).toTimeString().slice(0, 5),
  watching = defaultWatching(document), win = globalThis.window ?? null, openTicket = (key) => globalThis.DeskBoard?.openTicket?.(key) }) {
  let view = null; let err = ''; let shown = false; let cancel = null; let curMs = null; const open = new Set(); let sortKey = 'cpu'; const scrolls = new Map();
  let paused = false; let inflight = null; let knownMs = null; const filters = new Map(); // machine name -> group key
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = String(text); return n; };
  const icon = (kind) => { const i = el('span', `sysico sysico-${kind}`); i.setAttribute('aria-hidden', 'true'); return i; };
  // Δ 2026-12-21 (T-0158): the two slots W6 fills (usage, top token use); made once, kept on every draw, no data-machine.
  const slots = { usage: el('div', 'sysslot sysslot-usage'), tokens: el('div', 'sysslot sysslot-tokens') };
  // Δ 2026-12-22 (T-0218): owner 12-22 "control the width and the height of the modules ... placeable anywhere". panes.js puts handles
  // and cells on the cards, so a card, its head and its body are made once and only their content is drawn again.
  root.dataset.grid = 'machines'; slots.usage.dataset.card = 'usage'; slots.tokens.dataset.card = 'tokens';
  const gridEl = el('div', 'sysgrid'); const cards = new Map(); // machine name -> { sec, head, body }
  const gridOn = () => root.dataset.gridOn !== undefined;
  const slotRow = el('div', 'sysslots'); slotRow.append(slots.usage, slots.tokens);
  const countEl = () => document.getElementById?.('sysN') ?? null;
  const writeCount = () => { const c = countEl(); if (!c || !view) return; c.textContent = view.off || !Array.isArray(view.machines) ? '' : String(view.machines.length); };
  const num = (v) => (Number.isFinite(Number(v)) ? String(Math.max(0, Math.round(Number(v)))) : '0');
  const fmtNum = (v) => { const n = Number(v); return Number.isInteger(n) ? String(n) : n.toFixed(1); };
  const STATE_ICON = { live: 'live', waiting: 'wait', offline: 'alert', noSystem: 'none' };

  const tile = (name, value, sub, ratio) => {
    const t = el('div', 'systile'); t.append(el('span', 'sysk', name), el('b', 'sysv', value));
    if (sub) t.append(el('span', 'syssub', sub));
    if (ratio != null) { const bar = el('div', 'sysbar'); const i = el('i', ratio != null ? band(ratio) : ''); i.style.width = `${Math.max(0, Math.min(100, ratio))}%`; bar.append(i); t.append(bar); }
    return t;
  };
  const procs = (m) => {
    const d = el('details', 'sysproc'); d.open = open.has(m.name);
    d.addEventListener('toggle', () => { if (d.open) open.add(m.name); else open.delete(m.name); });
    d.append(el('summary', '', `Top processes ${m.top.length}`));
    const tb = el('table', 'systable'); const head = el('tr');
    for (const h of ['PID', 'Command', 'CPU %', 'Mem %']) head.append(el('th', '', h));
    tb.append(head);
    for (const p of m.top) { const r = el('tr'); r.append(el('td', '', p.pid), el('td', 'syscmd', p.cmd), el('td', '', Number(p.cpu).toFixed(1)), el('td', '', Number(p.mem).toFixed(1))); tb.append(r); }
    d.append(tb); return d;
  };
  const cores = (m) => {
    const g = el('div', 'syscores'); g.dataset.cores = String(m.perCore.length);
    m.perCore.forEach((v, i) => {
      const c = el('div', 'syscore'); const bar = el('div', 'sysbar'); const f = el('i', band(v)); f.style.width = `${Math.max(0, Math.min(100, v))}%`; bar.append(f);
      c.append(el('span', 'syscoren', i), bar, el('span', 'syscorev', pct(v))); g.append(c);
    });
    return g;
  };
  // Δ 2026-12-21 (T-0158): a chip filters the table to its group; the filter is per machine and survives a refresh.
  const shownProcs = (m) => { const g = filters.get(m.name); return g ? m.procs.filter((p) => p.group === g) : m.procs; };
  const table = (m) => {
    const wrap = el('div', 'sysprocwrap');
    const n = Math.min(Number(view?.procN) > 0 ? Number(view.procN) : 25, 25);
    // Δ 2026-12-22 (T-0218): with own card sizes a higher card must show more, so every row the server sent is in the table.
    const rows = sortProcs(shownProcs(m), sortKey).slice(0, gridOn() ? undefined : n);
    const box = el('div', 'sysprocbox');
    box.append(el('div', 'sysprochead', `Processes ${rows.length} of ${Number.isFinite(m.tasks) ? m.tasks : m.procs.length}`));
    const tb = el('table', 'sysprocs'); const head = el('tr');
    for (const [h, key] of [['PID'], ['User'], ['S'], ['CPU %', 'cpu'], ['Mem %', 'mem'], ['RSS'], ['Time'], ['Command']]) {
      const th = el('th');
      if (key) { const b = el('button', '', h); b.dataset.sort = key; b.addEventListener('click', () => { sortKey = key; draw(); }); th.append(b); if (sortKey === key) th.setAttribute('aria-sort', 'descending'); }
      else th.textContent = h;
      head.append(th);
    }
    const thead = el('thead'); thead.append(head); tb.append(thead);
    const body = el('tbody');
    for (const p of rows) {
      const r = el('tr'); r.dataset.pid = String(p.pid);
      r.append(el('td', '', p.pid), el('td', '', p.user), el('td', '', p.state), el('td', '', Number(p.cpu).toFixed(1)), el('td', '', Number(p.mem).toFixed(1)),
        el('td', '', fmtSize(p.rss)), el('td', '', fmtCpuTime(p.time)), el('td', 'syscmd', p.cmd));
      body.append(r);
    }
    tb.append(body); wrap.append(tb); box.append(wrap);
    return { box, wrap };
  };
  // Δ 2026-12-21 (T-0158): Load reads against its ceiling (loadLimit on this desk, cores elsewhere); over it = crit, icon + "Over <n>".
  const loadTile = (m) => {
    const t = tile('Load', (m.load ?? []).map((x) => Number(x).toFixed(1)).join(' '), `${m.cores} cores`, null);
    const c = Number(m.ceiling);
    if (m.ceiling == null || !(c > 0)) return t;
    const l1 = Number(m.load?.[0]); const b = loadBand(l1, c);
    if (!b) return t;
    t.classList.add('sysload', b); t.dataset.band = b;
    t.append(el('span', 'syssub sysof', `of ${fmtNum(c)}`));
    if (b === 'crit') { const o = el('span', 'sysover crit'); o.append(icon('alert'), el('span', '', `Over ${fmtNum(c)}`)); t.append(o); }
    const bar = el('div', 'sysbar'); const i = el('i', b); i.style.width = `${Math.max(0, Math.min(100, (l1 / c) * 100))}%`; bar.append(i); t.append(bar);
    return t;
  };
  const disks = (m) => {
    const box = el('div', 'sysdisks');
    for (const d of m.disk.slice(0, DISK_SHOWN)) {
      const p = Number(d.total) > 0 ? (Number(d.used) / Number(d.total)) * 100 : 0;
      const r = el('div', 'sysdisk'); const bar = el('div', 'sysbar'); const i = el('i', band(p)); i.style.width = `${Math.max(0, Math.min(100, p))}%`; bar.append(i);
      r.append(el('span', 'sysdiskm', d.mount), bar, el('span', 'sysdiskv', `${fmtSize(d.used)} / ${fmtSize(d.total)} ${pct(p)}`)); box.append(r);
    }
    if (m.disk.length > DISK_SHOWN) box.append(el('span', 'sysdiskmore', `+${m.disk.length - DISK_SHOWN} more`));
    return box;
  };
  const chips = (m) => {
    const box = el('div', 'syschips'); const cur = filters.get(m.name);
    for (const [key, label] of GROUPS) {
      const g = m.groups[key]; if (!g || !(Number(g.n) > 0)) continue;
      const b = el('button', 'syschip'); b.type = 'button'; b.dataset.group = key; b.setAttribute('aria-pressed', String(cur === key));
      b.append(el('span', 'syschipk', label), el('b', 'syschipn', num(g.n)), el('span', 'syschipc', pct(g.cpu)));
      b.addEventListener('click', () => { if (filters.get(m.name) === key) filters.delete(m.name); else filters.set(m.name, key); scrolls.delete(m.name); draw(); });
      box.append(b);
    }
    return box;
  };
  const panel = (m, after) => {
    const label = machineLabel(m.name); const state = stateOf(m);
    const stale = Boolean(m.stale) || state === 'offline';
    let card = cards.get(m.name);
    if (!card) {
      card = { sec: el('section', 'sysm'), head: el('div', 'syshead'), body: el('div', 'syscardbody') };
      card.sec.dataset.machine = m.name; card.sec.dataset.card = `m:${m.name}`; card.sec.append(card.head, card.body); cards.set(m.name, card);
    }
    const { sec, head } = card; const kids = [];
    sec.classList.toggle('stale', stale); sec.dataset.state = state;
    const done = () => { card.body.replaceChildren(...kids); return sec; };
    const at = Number.isFinite(m.at) ? clock(m.at) : '';
    const seen = Number.isFinite(m.seenAt) ? clock(m.seenAt) : at;
    const title = state === 'noSystem' ? `${label}: no system numbers yet` : state === 'waiting' ? `${label}: waiting for numbers`
      : state === 'offline' ? (seen ? `${label} offline, last seen ${seen}` : `${label} offline`) : label;
    head.replaceChildren(icon(STATE_ICON[state]), el('b', 'sysname', title));
    if (state === 'live' && at) head.append(el('span', 'systime', at));
    if (!m.noSystem && Number.isFinite(view?.now) && Number.isFinite(m.at)) head.append(el('span', 'sysage', fmtAge((view.now - m.at) / 1000)));
    if (m.noSystem || state === 'noSystem' || state === 'waiting' || !m.mem) return done();
    const row = el('div', 'systiles');
    const ram = Number(m.pressure); const ramSub = m.pressure != null && Number.isFinite(ram) ? `${pct(ram)} free` : '';
    row.append(tile('CPU', pct(m.cpu), '', m.cpu), tile('RAM', `${fmtBytes(m.mem.used).replace(' GB', '')} / ${fmtBytes(m.mem.total)}`, ramSub, (m.mem.used / m.mem.total) * 100), loadTile(m));
    if (m.swap) row.append(tile('Swap', m.swap.total ? `${fmtBytes(m.swap.used).replace(' GB', '')} / ${fmtBytes(m.swap.total)}` : 'none', '', null));
    if (Number.isFinite(m.tasks)) row.append(tile('Tasks', m.tasks, Number.isFinite(m.uptime) ? `up ${fmtDur(m.uptime)}` : '', null));
    if (m.net && typeof m.net === 'object') row.append(tile('Net', `${fmtRate(m.net.rx)} in`, `${fmtRate(m.net.tx)} out`, null));
    if (Array.isArray(m.gpu)) m.gpu.forEach((g, i) => row.append(tile(m.gpu.length > 1 ? `GPU ${i}` : 'GPU', pct(g.util),
      `${g.name ?? ''} ${fmtSize(g.memUsed)} / ${fmtSize(g.memTotal)}${Number.isFinite(g.temp) ? ` ${Math.round(g.temp)} C` : ''}`.trim(), Number(g.util))));
    kids.push(row);
    if (m.perCore?.length) kids.push(cores(m));
    if (Array.isArray(m.disk) && m.disk.length) kids.push(disks(m));
    if (m.procs?.length) {
      if (filters.has(m.name) && !(Number(m.groups?.[filters.get(m.name)]?.n) > 0)) filters.delete(m.name);
      if (m.groups && typeof m.groups === 'object') kids.push(chips(m));
      const { box, wrap } = table(m); kids.push(box);
      after.push(() => { wrap.scrollTop = scrolls.get(m.name) ?? 0; });
      wrap.addEventListener('scroll', () => scrolls.set(m.name, wrap.scrollTop));
    } else if (m.top?.length) kids.push(procs(m));
    return done();
  };
  // Δ 2026-12-21 (T-0158): the Pending strip, first row under the tabs; no pending key = no counts. The Paused mark sits here.
  const strip = () => {
    const s = el('div', 'sysstrip');
    const p = view?.pending;
    if (p && typeof p === 'object') {
      const tot = el('span', 'syspend'); tot.append(el('span', 'sysk', 'Pending '), el('b', 'sysn', num(p.total))); s.append(tot);
      if (p.ci && typeof p.ci === 'object') { const a = el('a', 'syslink', `CI queued ${num(p.ci.queued)}`); a.setAttribute('href', '#ci'); s.append(a); }
      const list = Array.isArray(p.tickets) ? p.tickets.slice(0, 20) : [];
      const held = el('span', 'sysheld'); held.append(el('span', '', `Held by load ${num(p.ticketN ?? list.length)}`));
      for (const t of list) {
        const b = el('button', 'systicket', t.key); b.type = 'button'; b.dataset.ticket = String(t.key); if (t.name) b.title = String(t.name);
        b.addEventListener('click', () => openTicket(t.key)); held.append(b);
      }
      s.append(held);
    }
    if (paused) { const pm = el('span', 'syspaused'); pm.append(icon('pause'), el('span', '', 'Paused')); s.append(pm); }
    return s;
  };
  const ordered = (ms) => (ms.some((m) => m?.local === true) ? [...ms].sort((a, b) => Number(b?.local === true) - Number(a?.local === true)) : ms);
  // The page column ends at the window's bottom: --sys-top = where this main starts (header height), measured on draw.
  const fitTop = () => { const r = root.getBoundingClientRect?.(); const y = Math.round((r?.top ?? 0) + (win?.scrollY ?? 0)); if (y > 0) root.style?.setProperty?.('--sys-top', `${y}px`); };
  const draw = () => {
    if (!shown) return;
    if (root.className !== 'sysmain') root.className = 'sysmain';
    const after = []; const hasCards = Boolean(view && !view.off && view.machines?.length);
    const list = hasCards ? ordered(view.machines) : [];
    // Δ 2026-12-22 (T-0218): the grid, the slot row and the cards stay in the page; a node that is moved would drop its focus.
    for (const [name, c] of cards) if (!list.some((m) => m.name === name)) { c.sec.remove(); cards.delete(name); }
    list.map((m) => panel(m, after)).forEach((sec, i) => { const at = gridEl.children[i] ?? null; if (at !== sec) gridEl.insertBefore(sec, at); });
    for (const k of [...root.children]) if (k !== slotRow && !(k === gridEl && hasCards)) k.remove();
    if (slotRow.parentNode !== root) root.append(slotRow);
    if (hasCards && gridEl.parentNode !== root) root.insertBefore(gridEl, slotRow);
    root.insertBefore(strip(), hasCards ? gridEl : slotRow);
    if (view && !hasCards) root.insertBefore(el('div', 'sysoff', 'System numbers are off'), slotRow);
    if (err) root.insertBefore(el('div', 'syserr', `Not updated: ${err}`), slotRow);
    for (const f of after) f();
    fitTop();
  };
  const setPaused = () => { if (paused) return; paused = true; draw(); };
  // Every fetch path asks watching() first: show, the timer tick, a regain (visible again, focus again).
  // Δ 2026-12-21 (T-0158 fix r1): a tick while a call is in flight shares it, never overlaps it.
  const tick = () => { if (!shown) return undefined; if (!watching()) { setPaused(); return undefined; } if (inflight) return undefined; return refresh(); };
  const arm = (ms) => { if (cancel && ms === curMs) return; if (cancel) cancel(); curMs = ms; cancel = schedule(tick, ms); };
  const learn = (v) => { if (Number(v?.refreshMs) > 0) knownMs = Number(v.refreshMs); };
  // Δ 2026-12-21 (T-0158 fix r1): an answer that lands while not watched keeps the Paused mark (nothing polls);
  // a failed call with no good answer yet re-arms at the last known refreshMs (peek) or RETRY_MS.
  function refresh() {
    if (inflight) return inflight;
    inflight = (async () => {
      try { view = await api('GET', '/api/system'); err = ''; learn(view); paused = shown && !watching(); writeCount(); if (shown && knownMs) arm(knownMs); }
      catch (e) { err = e?.message ?? String(e); if (shown && curMs === FIRST_REFRESH_MS) arm(knownMs ?? RETRY_MS); }
      finally { inflight = null; }
      draw();
    })();
    return inflight;
  }
  const onRegain = () => { if (!shown) return; if (!watching()) { setPaused(); return; } if (!inflight) refresh(); };
  const onLose = () => { if (shown && !watching()) setPaused(); };
  document?.addEventListener?.('visibilitychange', onRegain);
  win?.addEventListener?.('focus', onRegain); win?.addEventListener?.('blur', onLose);
  // Δ 2026-12-22 (T-0218): the first move or a reset turns the grid on or off; the tables follow at once, not at the next answer.
  const gridWatch = win?.MutationObserver ? new win.MutationObserver(() => draw()) : null;
  gridWatch?.observe(root, { attributes: true, attributeFilter: ['data-grid-on'] });
  return {
    // Δ 2026-12-21 (T-0158 fix r1): show() while shown is a no-op (stored tab plus #machines hash = one GET, one timer).
    show() { if (shown) return inflight ?? Promise.resolve(); shown = true; paused = !watching(); draw(); arm(FIRST_REFRESH_MS); return paused ? Promise.resolve() : refresh(); },
    hide() { shown = false; paused = false; if (cancel) cancel(); cancel = null; curMs = null; },
    refresh,
    // One peek at page load: the count for the tab label; never samples on the server, never starts a watch.
    async prime() {
      try { const v = await api('GET', '/api/system?peek=1'); learn(v); if (!view && v && typeof v === 'object') view = v; writeCount(); }
      catch { /* the label stays without a count */ }
      draw();
    },
    slots,
    destroy() {
      shown = false; if (cancel) cancel(); cancel = null; gridWatch?.disconnect();
      document?.removeEventListener?.('visibilitychange', onRegain); win?.removeEventListener?.('focus', onRegain); win?.removeEventListener?.('blur', onLose);
    },
  };
}
