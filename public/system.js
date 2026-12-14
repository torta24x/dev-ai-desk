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
export function mountSystem({ document, root, api, schedule = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); }, clock = (ms) => new Date(ms).toTimeString().slice(0, 5) }) {
  let view = null; let err = ''; let shown = false; let cancel = null; let curMs = null; const open = new Set(); let sortKey = 'cpu'; const scrolls = new Map();
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = String(text); return n; };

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
  const table = (m) => {
    const wrap = el('div', 'sysprocwrap'); wrap.dataset.machine = m.name;
    const n = Math.min(Number(view?.procN) > 0 ? Number(view.procN) : 25, 25);
    const rows = sortProcs(m.procs, sortKey).slice(0, n);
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
  const panel = (m) => {
    const label = machineLabel(m.name);
    const sec = el('section', m.stale ? 'sysm stale' : 'sysm'); sec.dataset.machine = m.name;
    const head = el('div', 'syshead');
    const dot = el('span', m.stale ? 'sysdot' : 'sysdot on');
    const at = Number.isFinite(m.at) && m.at !== null ? clock(m.at) : '';
    const title = m.noSystem ? `${label}: no system numbers yet` : m.stale ? `${label} not reporting (last ${at})` : label;
    head.append(dot, el('b', 'sysname', title));
    if (!m.noSystem && !m.stale && at) head.append(el('span', 'systime', at));
    if (!m.noSystem && Number.isFinite(view?.now) && Number.isFinite(m.at) && m.at !== null) head.append(el('span', 'sysage', fmtAge((view.now - m.at) / 1000)));
    sec.append(head);
    if (m.noSystem) return sec;
    const row = el('div', 'systiles');
    row.append(tile('CPU', pct(m.cpu), '', m.cpu), tile('RAM', `${fmtBytes(m.mem.used).replace(' GB', '')} / ${fmtBytes(m.mem.total)}`, '', (m.mem.used / m.mem.total) * 100),
      tile('Load', (m.load ?? []).map((x) => Number(x).toFixed(1)).join(' '), `${m.cores} cores`, null));
    if (m.swap) row.append(tile('Swap', m.swap.total ? `${fmtBytes(m.swap.used).replace(' GB', '')} / ${fmtBytes(m.swap.total)}` : 'none', '', null));
    if (Number.isFinite(m.tasks)) row.append(tile('Tasks', m.tasks, Number.isFinite(m.uptime) ? `up ${fmtDur(m.uptime)}` : '', null));
    sec.append(row);
    if (m.perCore?.length) sec.append(cores(m));
    if (m.procs?.length) { const { box, wrap } = table(m); sec.append(box); wrap.scrollTop = scrolls.get(m.name) ?? 0; wrap.addEventListener('scroll', () => scrolls.set(m.name, wrap.scrollTop)); }
    else if (m.top?.length) sec.append(procs(m));
    return sec;
  };
  const draw = () => {
    if (!shown) return;
    root.className = 'sysmain';
    const kids = [];
    if (view && (view.off || !view.machines?.length)) kids.push(el('div', 'sysoff', 'System numbers are off'));
    else if (view) { const g = el('div', 'sysgrid'); for (const m of view.machines) g.append(panel(m)); kids.push(g); }
    if (err) kids.push(el('div', 'syserr', `Not updated: ${err}`));
    root.replaceChildren(...kids);
  };
  const arm = (ms) => { if (cancel && ms === curMs) return; if (cancel) cancel(); curMs = ms; cancel = schedule(refresh, ms); };
  async function refresh() {
    try { view = await api('GET', '/api/system'); err = ''; if (shown && Number(view?.refreshMs) > 0) arm(Number(view.refreshMs)); }
    catch (e) { err = e?.message ?? String(e); }
    draw();
  }
  return {
    show() { shown = true; draw(); arm(FIRST_REFRESH_MS); return refresh(); },
    hide() { shown = false; if (cancel) cancel(); cancel = null; curMs = null; },
    refresh,
    destroy() { shown = false; if (cancel) cancel(); cancel = null; },
  };
}
