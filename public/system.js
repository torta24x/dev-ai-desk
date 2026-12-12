// Δ 2026-12-13 (T-0122): the System tab. One panel per machine (this desk's box first, then the machines that report in),
// numbers first: CPU, RAM, load. The process list is one click away. Every value is placed with textContent, never markup.

const GB = 2 ** 30;
export const fmtBytes = (n) => { const v = Math.round((Number(n) / GB) * 10) / 10; return `${Number.isInteger(v) ? String(v) : v.toFixed(1)} GB`; };
export const pct = (n) => `${Math.round(Number(n) || 0)}%`;
export const machineLabel = (name) => { const s = String(name ?? ''); return s.charAt(0).toUpperCase() + s.slice(1); };

export const FIRST_REFRESH_MS = 30000; // until the server sends refreshMs
export function mountSystem({ document, root, api, schedule = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); }, clock = (ms) => new Date(ms).toTimeString().slice(0, 5) }) {
  let view = null; let err = ''; let shown = false; let cancel = null; let curMs = null; const open = new Set();
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = String(text); return n; };

  const tile = (name, value, sub, ratio) => {
    const t = el('div', 'systile'); t.append(el('span', 'sysk', name), el('b', 'sysv', value));
    if (sub) t.append(el('span', 'syssub', sub));
    if (ratio != null) { const bar = el('div', 'sysbar'); const i = el('i'); i.style.width = `${Math.max(0, Math.min(100, ratio))}%`; bar.append(i); t.append(bar); }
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
  const panel = (m) => {
    const label = machineLabel(m.name);
    const sec = el('section', m.stale ? 'sysm stale' : 'sysm'); sec.dataset.machine = m.name;
    const head = el('div', 'syshead');
    const dot = el('span', m.stale ? 'sysdot' : 'sysdot on');
    const at = Number.isFinite(m.at) && m.at !== null ? clock(m.at) : '';
    const title = m.noSystem ? `${label}: no system numbers yet` : m.stale ? `${label} not reporting (last ${at})` : label;
    head.append(dot, el('b', 'sysname', title));
    if (!m.noSystem && !m.stale && at) head.append(el('span', 'systime', at));
    sec.append(head);
    if (m.noSystem) return sec;
    const row = el('div', 'systiles');
    row.append(tile('CPU', pct(m.cpu), '', m.cpu), tile('RAM', `${fmtBytes(m.mem.used).replace(' GB', '')} / ${fmtBytes(m.mem.total)}`, '', (m.mem.used / m.mem.total) * 100),
      tile('Load', (m.load ?? []).map((x) => Number(x).toFixed(1)).join(' '), `${m.cores} cores`, null));
    sec.append(row);
    if (m.top?.length) sec.append(procs(m));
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
