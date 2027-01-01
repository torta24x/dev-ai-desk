// T-0117 (owner 2026-12-10): the Trial usage tab. "a very simple way to know if someone is actually using our product".
// One card per trial org: sign-ins, records created / edited / viewed, clicks, last activity, and a bar per day for the
// last 7 days. The server reads every 30 minutes; Refresh reads now and the page shows when the last read was.
// Every value is placed with textContent, never as markup.

// T-0425: the language and the zone of the desk (config locale and timeZone, in the board answer); without them, those of the browser.
const tongue = () => globalThis.DeskSite?.locale ?? undefined, zone = () => globalThis.DeskSite?.timeZone ?? undefined;
const fmtTime = (iso) => {
  if (!iso) return 'never';
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return 'never';
  return d.toLocaleString(tongue(), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: zone() });
};
const ago = (iso, now) => {
  if (!iso) return '';
  const m = Math.round((now - Date.parse(iso)) / 60000);
  if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
};
const dayLabel = (day) => { const d = new Date(`${day}T00:00:00`); return Number.isNaN(d.getTime()) ? String(day) : d.toLocaleDateString(tongue(), { weekday: 'short' }); };
const who = (o) => (o.emails?.length ? o.emails.join(', ') : o.company || o.orgId);

/** The cards for one read. view = the server's /api/usage answer. */
export function usageView(document, view, { now = Date.now(), onRefresh = null } = {}) {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = String(text); return n; };
  const wrap = el('div', 'usage');
  const bar = el('div', 'ubar');
  bar.append(el('b', 'utitle', 'Trial usage'));
  const when = view?.readAt ? `Last read ${fmtTime(view.readAt)} (${ago(view.readAt, now)})` : (view?.off ? 'Not set up on this desk' : 'Not read yet');
  bar.append(el('span', 'uwhen', when));
  const every = Number(view?.refreshMinutes) || 30;
  bar.append(el('span', 'uevery', `Auto refresh every ${every % 60 ? `${every} min` : `${every / 60} ${every === 60 ? 'hour' : 'hours'}`}; Refresh reads now`));
  const btn = el('button', 'urefresh', view?.reading ? 'Reading...' : 'Refresh');
  btn.type = 'button'; btn.dataset.testid = 'usage-refresh';
  if (view?.reading || view?.off) btn.disabled = true;
  if (onRefresh) btn.addEventListener('click', () => onRefresh());
  bar.append(btn);
  wrap.append(bar);
  if (view?.error) wrap.append(el('div', 'uerr', `Last read failed: ${view.error}. Showing the last good numbers.`));
  const grid = el('div', 'ugrid');
  const orgs = Array.isArray(view?.orgs) ? view.orgs : [];
  if (!orgs.length) grid.append(el('div', 'empty', view?.off ? 'The usage reader is off: set usage.envFile in config.json.' : 'No trial orgs found.'));
  for (const o of orgs) {
    const card = el('section', 'ucard'); card.dataset.org = o.orgId;
    const inner = el('div', 'ucbody'); card.append(inner); // Δ 2026-12-22 (T-0218): the text scrolls in the card, the handles do not
    const head = el('div', 'uhead');
    head.append(el('b', 'uorg', who(o)));
    head.append(el('span', 'uid', [o.company, o.orgId].filter(Boolean).join('  ')));
    if (o.endsAt) head.append(el('span', 'uend', `ends ${fmtTime(o.endsAt)}`));
    inner.append(head);
    const used = (o.signIns + o.created + o.edited + o.viewed) > 0;
    const verdict = el('div', 'uverdict ' + (used ? 'on' : 'off'), used ? `In use, last activity ${ago(o.lastActivity, now)}` : 'Not used yet');
    inner.append(verdict);
    const stats = el('div', 'ustats');
    const stat = (label, value, sub, key) => {
      const s = el('div', 'ustat'); s.dataset.stat = key;
      s.append(el('span', 'unum' + (value === 'not tracked' ? ' nt' : ''), value), el('span', 'ulabel', label));
      if (sub) s.append(el('span', 'usub', sub));
      stats.append(s);
    };
    stat('Sign-ins', o.signIns, [o.lastSignIn ? `last ${fmtTime(o.lastSignIn)}` : 'never', o.internal ? `${o.internal} by our tests, not counted` : ''].filter(Boolean).join('  '), 'signIns');
    stat('Failed sign-ins', o.failed ?? 0, '', 'failed');
    stat('Records created', o.created, '', 'created');
    stat('Records edited', o.edited, '', 'edited');
    stat('Records viewed', o.viewed, '', 'viewed');
    stat('Clicks', o.clicks ?? 'not tracked', '', 'clicks');
    stat('Last activity', o.lastActivity ? ago(o.lastActivity, now) : 'none', o.lastActivity ? fmtTime(o.lastActivity) : '', 'lastActivity');
    inner.append(stats);
    const daily = Array.isArray(o.daily) ? o.daily : [];
    const max = Math.max(1, ...daily.map((d) => d.signIns + d.actions + d.views));
    const chart = el('div', 'uchart');
    chart.append(el('span', 'uchartt', 'Last 7 days: sign-ins, actions, views'));
    const bars = el('div', 'ubars');
    for (const d of daily) {
      const total = d.signIns + d.actions + d.views;
      const col = el('div', 'ucol'); col.dataset.day = d.day;
      col.title = `${d.day}: ${d.signIns} sign-ins, ${d.actions} actions, ${d.views} views`;
      col.append(el('span', 'utot', total || ''));
      const stack = el('div', 'ustack');
      for (const [k, v] of [['views', d.views], ['actions', d.actions], ['signIns', d.signIns]]) {
        if (!v) continue;
        const seg = el('div', `useg ${k}`); seg.style.height = `${(v / max) * 100}%`; stack.append(seg);
      }
      col.append(stack, el('span', 'uday', dayLabel(d.day)));
      bars.append(col);
    }
    chart.append(bars);
    const key = el('div', 'ukey');
    for (const [k, l] of [['signIns', 'Sign-ins'], ['actions', 'Created or edited'], ['views', 'Viewed']]) { const i = el('span', 'ukeyi'); i.append(el('i', `useg ${k}`), el('span', '', l)); key.append(i); }
    chart.append(key);
    inner.append(chart);
    grid.append(card);
  }
  wrap.append(grid);
  return wrap;
}

/** The tab: loads the cached read, redraws every minute (the "ago" text) and re-reads when the server has. */
export function mountUsage({ document, root, api, schedule = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); }, now = () => Date.now() }) {
  let view = null; let shown = false;
  // Δ 2026-12-22 (T-0218): the page redraws every minute; a card made low keeps its scroll place.
  const bodies = () => [...root.querySelectorAll('.ucbody')];
  const draw = () => {
    if (!shown) return;
    const tops = new Map(bodies().map((b) => [b.parentNode.dataset.org, b.scrollTop]));
    root.replaceChildren(usageView(document, view ?? {}, { now: now(), onRefresh: refresh }));
    for (const b of bodies()) { const y = tops.get(b.parentNode.dataset.org); if (y) b.scrollTop = y; }
  };
  async function load() { try { view = await api('GET', '/api/usage'); } catch (e) { view = { ...(view ?? {}), error: e.message }; } draw(); }
  async function refresh() { view = { ...(view ?? {}), reading: true }; draw(); try { view = await api('POST', '/api/usage/refresh'); } catch (e) { view = { ...view, reading: false, error: e.message }; } draw(); }
  const cancel = schedule(() => { if (shown) load(); }, 60_000);
  return {
    show() { shown = true; draw(); return load(); },
    hide() { shown = false; },
    refresh,
    destroy() { cancel(); },
  };
}
