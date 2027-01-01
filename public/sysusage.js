// Delta 2026-12-21 (T-0158): owner 12-21 "refresh rate should be 10s only when someone is watching the page also disaply
// current accpunt usage (claude)and details what has consume max token ,every 10s". Two cards in the Machines tab slots:
// Claude usage (5 h and week %, reset times, red with icon + label over the limit) and Top token use (5 h / 7 d by
// session, ticket, repo, model). Reads GET /api/system/usage every 10 s, only while visible() says someone watches.
// Every value is placed with textContent, never markup. public/usage.js is the ERP "Trial usage" tab: not this file.

export const USAGE_REFRESH_MS = 10000;
// Delta 2026-12-21 (T-0158 fix r1): with the switch off the answer never changes; ask once per 60 s, not every 10 s.
export const USAGE_OFF_MS = 60000;
export const DEFAULT_LIMIT_PCT = 91;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const hhmm = (ms) => new Date(ms).toTimeString().slice(0, 5);
const dayTime = (ms) => `${DAYS[new Date(ms).getDay()]} ${hhmm(ms)}`;

export const WINDOWS = [['h5', '5 h'], ['d7', '7 d']];
export const GROUPS = [['session', 'Session'], ['ticket', 'Ticket'], ['repo', 'Repo'], ['model', 'Model']];
export const TOP_ROWS = 10;
// Δ 2026-12-22 (T-0218): owner 12-22 "control the width and the height of the modules": with a card layout, all the server sends.
export const TOP_ROWS_GRID = 30;

export const fmtTokens = (n) => {
  const v = Number(n); if (!Number.isFinite(v) || v < 0) return '-';
  const one = (x) => { const r = Math.round(x * 10) / 10; return Number.isInteger(r) ? String(r) : r.toFixed(1); };
  if (v < 1000) return String(Math.round(v));
  if (v < 1e6) return `${one(v / 1e3)}K`;
  if (v < 1e9) return `${one(v / 1e6)}M`;
  return `${one(v / 1e9)}B`;
};
const pctText = (p) => `${Math.round(Number(p))}%`;
const isPct = (b) => b != null && Number.isFinite(Number(b.pct));

export function mountSysUsage({ document, usageRoot, tokensRoot, api, openAgent = () => {}, openTicket = () => {}, visible = () => true,
  schedule = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); }, clock = hhmm, dayClock = dayTime,
  win = globalThis.window ?? null }) {
  let view = null; let err = ''; let shown = false; let cancel = null; let span = 'h5'; let group = 'session'; let inflight = null;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = String(text); return n; };

  // The cards are made once; the slots (owned by system.js) are re-appended on every Machines draw, children kept.
  const card = (title, cls) => { const c = el('section', `sysu-card ${cls}`); const h = el('div', 'sysu-head'); h.append(el('b', 'sysu-title', title)); const b = el('div', 'sysu-body'); c.append(h, b); return { c, h, b }; };
  const U = card('Claude usage', 'sysu-usage');
  const T = card('Top token use', 'sysu-tokens');
  usageRoot?.replaceChildren(U.c);
  tokensRoot?.replaceChildren(T.c);

  const limit = () => (Number.isFinite(Number(view?.limitPct)) ? Number(view.limitPct) : DEFAULT_LIMIT_PCT);
  // Delta 2026-12-21 (T-0158 fix r1, C3): a stale row (old .sys) keeps its percent but is never red; bars dimmed by css.
  const meter = (name, b, resetText, stale = false) => {
    const row = el('div', 'sysu-meter');
    const p = Math.max(0, Math.min(100, Number(b.pct)));
    const over = !stale && Number(b.pct) > limit();
    if (over) row.className = 'sysu-meter crit';
    row.append(el('span', 'sysu-k', name));
    const bar = el('div', 'sysu-bar'); const i = el('i', over ? 'crit' : stale ? '' : p >= 60 ? 'warn' : 'good'); i.style.width = `${p}%`; bar.append(i);
    row.append(bar, el('b', 'sysu-pct', pctText(b.pct)));
    if (over) { const o = el('span', 'sysu-over'); o.append(el('i', 'sysu-icon'), el('span', '', `Over ${limit()}%`)); row.append(o); }
    if (Number.isFinite(b.resetsAt) && b.resetsAt !== null) row.append(el('span', 'sysu-reset', resetText(b.resetsAt)));
    return row;
  };
  const account = (a) => {
    const stale = a.stale === true;
    const box = el('div', stale ? 'sysu-acct sysu-stale' : 'sysu-acct'); box.dataset.account = String(a.label ?? '');
    const head = el('div', 'sysu-label'); head.append(String(a.label ?? ''));
    if (stale && Number.isFinite(Number(a.at))) head.append(el('span', 'sysu-asof', ` as of ${clock(Number(a.at))}`));
    box.append(head);
    if (isPct(a.fiveHour)) box.append(meter('5 h', a.fiveHour, (ms) => `resets ${clock(ms)}`, stale));
    if (isPct(a.week)) box.append(meter('Week', a.week, (ms) => `resets ${dayClock(ms)}`, stale));
    if (a.note || (!isPct(a.fiveHour) && !isPct(a.week))) box.append(el('div', 'sysu-note', a.note || 'not readable'));
    return box;
  };
  const drawUsage = () => {
    const kids = [];
    if (view?.off) kids.push(el('div', 'sysu-off', 'Usage is off'));
    else if (view) {
      const list = Array.isArray(view.accounts) ? view.accounts : [];
      if (!list.length) kids.push(el('div', 'sysu-note', 'No account'));
      for (const a of list) kids.push(account(a));
    }
    if (err) kids.push(el('div', 'sysu-err', `Not updated: ${err}`));
    U.b.replaceChildren(...kids);
  };
  const seg = (items, cur, key, pick) => {
    const s = el('div', 'sysu-seg'); s.setAttribute('role', 'group');
    for (const [k, label] of items) {
      const b = el('button', k === cur ? 'on' : '', label); b.setAttribute('type', 'button'); b.dataset[key] = k; b.setAttribute('aria-pressed', String(k === cur));
      b.addEventListener('click', () => { pick(k); drawTokens(); });
      s.append(b);
    }
    return s;
  };
  const tokenRow = (r) => {
    const kids = [el('span', 'sysu-rlabel', r.label ?? r.id ?? ''), el('span', 'sysu-rtok', fmtTokens(r.tokens))];
    let n;
    if (group === 'session' && r.agent) { n = el('button', 'sysu-row sysu-link'); n.setAttribute('type', 'button'); n.dataset.agent = String(r.agent); n.addEventListener('click', () => openAgent(r.agent)); }
    else if (group === 'ticket' && (r.ticket || r.id)) { const key = r.ticket || r.id; n = el('button', 'sysu-row sysu-link'); n.setAttribute('type', 'button'); n.dataset.ticket = String(key); n.addEventListener('click', () => openTicket(key)); }
    else n = el('div', 'sysu-row');
    n.dataset.row = String(r.id ?? '');
    n.append(...kids);
    return n;
  };
  // The slot joins the page at the first Machines draw, so the grid is looked up here and watched once.
  let gridWatch = null;
  const rowsShown = () => {
    const grid = tokensRoot?.closest?.('[data-grid]');
    if (grid && !gridWatch && win?.MutationObserver) { gridWatch = new win.MutationObserver(() => drawTokens()); gridWatch.observe(grid, { attributes: true, attributeFilter: ['data-grid-on'] }); }
    return grid?.dataset.gridOn !== undefined ? TOP_ROWS_GRID : TOP_ROWS;
  };
  const drawTokens = () => {
    const kids = [seg(WINDOWS, span, 'win', (k) => { span = k; }), seg(GROUPS, group, 'group', (k) => { group = k; })];
    // Delta 2026-12-22 (T-0215): the last kept list says from when it is, until the first read after a restart ends.
    const from = view?.top?.stale === true && view.top.at ? new Date(view.top.at).getTime() : NaN; const title = el('b', 'sysu-title', 'Top token use');
    if (Number.isFinite(from)) title.append(el('span', 'sysu-asof', ` from ${(dayTime(from).slice(0, 3) === dayTime(Date.now()).slice(0, 3) ? clock : dayClock)(from)}`));
    const big = Number(view?.top?.partial) || 0; if (big > 0) title.append(el('span', 'sysu-asof', ` ${big} ${big === 1 ? 'log' : 'logs'} too big`));
    T.h.replaceChildren(title, ...kids);
    const body = [];
    const rows = Array.isArray(view?.top?.[span]?.[group]) ? [...view.top[span][group]] : [];
    rows.sort((a, b) => (Number(b.tokens) || 0) - (Number(a.tokens) || 0));
    if (view && !view.off && !rows.length) body.push(el('div', 'sysu-note', view.top?.failed ? 'not read' : view.top?.reading ? 'reading' : 'No token use'));
    const list = el('div', 'sysu-rows');
    for (const r of rows.slice(0, rowsShown())) list.append(tokenRow(r));
    if (rows.length) body.push(list);
    if (view?.macShare && Number.isFinite(Number(view.macShare.pct))) body.push(el('div', 'sysu-mac', `${globalThis.DeskSite?.machines?.[0]?.label ?? 'Other machine'} share 7 d ${pctText(view.macShare.pct)}`));
    T.b.replaceChildren(...body);
  };
  const draw = () => { drawUsage(); drawTokens(); };

  // Same gate and timer rule as the Machines page: ONE timer through schedule; every fetch path asks visible() first.
  // In-flight guard: the tick, a regain and refresh() share one call; a slow answer is never overlapped.
  let every = 0;
  const arm = (ms) => { if (cancel && every === ms) return; if (cancel) cancel(); every = ms; cancel = schedule(() => (shown && !inflight ? refresh() : undefined), ms); };
  async function refresh() {
    if (!visible()) return;
    if (inflight) return inflight;
    inflight = (async () => {
      try { const v = await api('GET', '/api/system/usage'); if (v && typeof v === 'object') view = v; err = ''; }
      catch (e) { err = e?.message ?? String(e); }
      finally { inflight = null; }
      if (shown) arm(view?.off ? USAGE_OFF_MS : USAGE_REFRESH_MS);
      draw();
    })();
    return inflight;
  }
  // Regain (visible again, focus again): one call at once, as on the Machines page (system.js onRegain).
  const onRegain = () => { if (shown && !inflight && visible()) refresh(); };
  document?.addEventListener?.('visibilitychange', onRegain);
  win?.addEventListener?.('focus', onRegain);
  draw();
  return {
    show() { shown = true; arm(view?.off ? USAGE_OFF_MS : USAGE_REFRESH_MS); return refresh(); },
    hide() { shown = false; if (cancel) cancel(); cancel = null; every = 0; },
    refresh,
  };
}
