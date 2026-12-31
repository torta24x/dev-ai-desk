// Δ 2026-12-22 (T-0205): the Reports tab: one row for each report page that a cron job refreshes, one click opens it.
// GET /api/reports at load (for the count) and on each open of the tab; no timer. All text goes in as text.
// Δ 2026-12-31 (T-0412): for an owner (rows carry archived true or false) a Reports and an Archive tab, a state line and the buttons Pause or Play, Run now, Archive, Restore on each report.
// Δ 2026-12-29 (T-0332): cards first, a Cards / List switch; the choice is kept for each person in this browser.
const HIDDEN = /[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/;

// The rule of src/reports.mjs again (the page cannot import src/); REP-T4 s6 pins that both agree.
export const safeUrl = (u) => {
  if (typeof u !== 'string' || !u || u.length > 500 || HIDDEN.test(u)) return null;
  let p; try { p = new URL(u); } catch { return null; }
  return (p.protocol === 'http:' || p.protocol === 'https:') && !p.username && !p.password && p.href.length <= 500 ? p.href : null;
};

const HEAD = ['Name', 'What', 'Schedule', 'Last published', 'Shared'];
const SHARED = { owner: 'Owner', public: 'Public' };
const VIEWS = { cards: 'Cards', list: 'List' };
const TABS = { live: 'Reports', archive: 'Archive' };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n) => String(n).padStart(2, '0');
// Δ 2026-12-31 (T-0412): local time written by hand, D Mon HH:MM; no toLocale.
const stamp = (ms) => { if (typeof ms !== 'number' || !Number.isFinite(ms)) return null; const d = new Date(ms); return `${d.getDate()} ${MON[d.getMonth()]} ${two(d.getHours())}:${two(d.getMinutes())}`; };
const group = (act) => (act === 'pause' || act === 'play' ? 'toggle' : act); // Pause and Play are one button for the focus

export function mountReports({ document, root, count, api, storage = null, who = () => '', schedule = null }) {
  let turn = 0; // a slow older answer never replaces a newer one
  let open = false, rows = []; // the rows of the last good load; an empty or failed one clears them
  let bar = null, barOwner = false, content = null, drawn = null;
  let owner = false, tab = 'live'; // Δ 2026-12-31 (T-0412): owner mode = some row has archived true or false
  const waiting = new Map(), failed = new Set(); // by report id: the press that waits; the reports whose last press was refused
  let want = null; // the button the focus must return to once it is live again
  const unsaved = new Map(); // a choice the browser refused to keep: it holds until the page is loaded again
  const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
  const line = (text) => root.replaceChildren(el('p', 'reps-empty', text));

  // Read at every draw, never kept from mount: the person is not known yet when the page is built.
  const key = () => `desk-reports-view:${who() || 'anyone'}`;
  function view() {
    const k = key(); let v = unsaved.get(k);
    if (!v) { try { v = storage?.getItem(k); } catch { /* blocked storage: cards */ } }
    return v === 'list' ? 'list' : 'cards';
  }
  function press(v) {
    const k = key(); unsaved.set(k, v);
    try { if (storage) { storage.setItem(k, v); unsaved.delete(k); } } catch { /* blocked storage: kept above */ }
    if (v !== drawn) draw();
  }

  function nameOf(r) {
    const href = safeUrl(r.url); const name = el(href ? 'a' : 'span', '', r.name);
    if (href) { name.setAttribute('href', href); name.setAttribute('target', '_blank'); name.setAttribute('rel', 'noopener noreferrer'); }
    return name;
  }

  function rowOf(r) {
    const tr = el('tr'); tr.dataset.report = r.id;
    const first = el('td'); first.append(nameOf(r));
    const what = el('td', 'reps-what', r.what ?? '-'); if (r.what) what.title = r.what;
    tr.append(first, what, el('td', '', r.schedule ?? '-'), el('td', '', r.lastPublished ?? '-'), el('td', '', SHARED[r.share] ?? '-'));
    if (owner) {
      const st = stateOf(r), state = el('td'), last = el('td', '', r.runs ? stamp(r.lastRun) ?? '-' : '-'), next = el('td', '', nextOf(r) ?? '-'), acts = el('td');
      if (st) { const s = el('span', 'repstate', st[1]); s.dataset.state = st[0]; state.append(s); }
      acts.append(actsOf(r), ...failOf(r)); tr.append(state, last, next, acts);
    }
    return tr;
  }

  // Δ 2026-12-31 (T-0412): the rows of the tab that is open; not owner mode = every row, as before.
  const shown = () => (owner ? rows.filter((r) => (r.archived === true) === (tab === 'archive')) : rows);
  const stateOf = (r) => {
    if (!r.runs) return null;
    if (r.running) return ['running', 'Running']; if (r.paused) return ['paused', 'Paused'];
    if (r.lastResult === 'failed') return ['failed', r.note ? `Failed: ${r.note}` : 'Failed']; if (r.lastResult === 'ok') return ['ok', 'Ok'];
    return ['none', ''];
  };
  const nextOf = (r) => (r.runs && !r.paused && !r.archived ? stamp(r.next) : null);
  const failOf = (r) => { if (!failed.has(r.id)) return []; const f = el('p', 'reps-fail', 'Could not save'); f.setAttribute('role', 'status'); return [f]; };
  function actsOf(r) {
    const list = tab === 'archive' ? [['restore', 'Restore']] : [...(r.runs ? [[r.paused ? 'play' : 'pause', r.paused ? 'Play' : 'Pause'], ['run', 'Run now']] : []), ['archive', 'Archive']];
    const box = el('div', 'repacts');
    for (const [act, label] of list) {
      const b = el('button', '', label); b.setAttribute('type', 'button'); b.dataset.act = act; b.dataset.report = r.id;
      if (waiting.has(r.id) || (act === 'run' && r.running)) { b.disabled = true; b.setAttribute('disabled', ''); }
      b.addEventListener('click', () => push(r.id, act)); box.append(b);
    }
    return box;
  }
  // One press: the button waits, one POST, then one GET; the state comes from the server and is never guessed.
  async function push(id, act) {
    if (waiting.has(id)) return;
    waiting.set(id, act); failed.delete(id); draw();
    try { await api('POST', '/api/reports/switch', { id, action: act }); } catch { failed.add(id); }
    waiting.delete(id); await load(true);
  }

  function listOf() {
    const table = el('table', 'reps'); table.dataset.testid = 'reports-table';
    const head = el('thead'), top = el('tr'), body = el('tbody');
    top.append(...(owner ? [...HEAD, 'State', 'Last run', 'Next', ''] : HEAD).map((h) => el('th', '', h))); head.append(top); body.append(...shown().map(rowOf));
    table.append(head, body); return table;
  }

  // The name is the one link; reports.css stretches it over the card. A field that is missing leaves its line out.
  function cardOf(r) {
    const card = el('article', 'repcard'); card.dataset.report = r.id;
    const name = el('h3', 'repname'); name.append(nameOf(r)); card.append(name);
    if (r.lastPublished) card.append(el('p', 'reppub', `Published ${r.lastPublished}`));
    if (r.what) { card.title = r.what; card.append(el('p', 'repwhat', r.what)); }
    const foot = el('p', 'repfoot');
    if (r.schedule) foot.append(el('span', 'repsch', r.schedule));
    if (SHARED[r.share]) foot.append(el('span', 'repshare', SHARED[r.share]));
    if (foot.children.length) card.append(foot);
    if (owner) {
      const st = stateOf(r);
      if (st) { const s = el('p', 'repstate', st[1]); s.dataset.state = st[0]; card.append(s); }
      const last = r.runs ? stamp(r.lastRun) : null, next = nextOf(r);
      if (last || next) { const t = el('p', 'reptimes'); if (last) t.append(el('span', 'replast', `Last run ${last}`)); if (next) t.append(el('span', 'repnext', `Next ${next}`)); card.append(t); }
      card.append(...failOf(r), actsOf(r));
    }
    return card;
  }
  function cardsOf() {
    const grid = el('div', 'repcards'); grid.dataset.testid = 'reports-cards'; grid.append(...shown().map(cardOf)); return grid;
  }

  function barOf() {
    const seg = el('div', 'repsseg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'View');
    for (const [v, label] of Object.entries(VIEWS)) {
      const b = el('button', '', label); b.setAttribute('type', 'button'); b.dataset.view = v; b.addEventListener('click', () => press(v)); seg.append(b);
    }
    const out = el('div', 'repsbar');
    if (owner) {
      const tabs = el('div', 'repsseg'); tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', 'Reports');
      for (const t of Object.keys(TABS)) { const b = el('button', '', TABS[t]); b.setAttribute('type', 'button'); b.dataset.tab = t; b.addEventListener('click', () => { if (t !== tab) { tab = t; draw(); } }); tabs.append(b); }
      out.append(tabs);
    }
    out.append(seg); return out;
  }

  // The bar stays in its place while only the content under it changes, so the focus stays on the pressed button.
  function draw() {
    if (!rows.length) return;
    const a = document.activeElement; // the focus stays on the same button of the same report (Pause and Play count as one)
    if (a?.dataset?.act && root.contains(a)) want = { id: a.dataset.report, g: group(a.dataset.act) }; else if (a && a !== document.body && document.body.contains(a)) want = null;
    drawn = view(); if (!bar || barOwner !== owner) { bar = barOf(); barOwner = owner; }
    for (const b of bar.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === drawn));
    for (const b of bar.querySelectorAll('[data-tab]')) { b.setAttribute('aria-pressed', String(b.dataset.tab === tab)); b.textContent = `${TABS[b.dataset.tab]} ${rows.filter((r) => (r.archived === true) === (b.dataset.tab === 'archive')).length}`; }
    if (bar.parentNode === root && content) content.remove(); else root.replaceChildren(bar);
    content = !shown().length ? el('p', 'reps-empty', tab === 'archive' ? 'Nothing archived' : 'No reports yet') : drawn === 'list' ? listOf() : cardsOf(); root.append(content);
    if (want) { const b = [...content.querySelectorAll('[data-act]')].find((x) => x.dataset.report === want.id && group(x.dataset.act) === want.g); if (!b) want = null; else if (!b.disabled) { b.focus(); want = null; } }
  }

  async function load(visible, quiet = false) {
    const mine = ++turn; let got = null;
    try { const all = (await api('GET', '/api/reports'))?.reports; if (Array.isArray(all)) got = all; } catch { /* said below */ }
    if (mine !== turn) return;
    if (!got && quiet) return; // a failed load from the clock leaves the page and the count as they are
    const mode = Boolean(got?.some((r) => typeof r.archived === 'boolean'));
    count.textContent = got ? String(mode ? got.filter((r) => r.archived !== true).length : got.length) : '';
    if (!visible) return;
    rows = got ?? []; owner = mode;
    if (rows.length) draw(); else line(got ? 'No reports yet' : 'Could not load reports');
  }

  schedule?.(() => { if (open && owner) return load(true, true); }, 30_000); // Δ 2026-12-31 (T-0412): Running turns into a result by itself; the one repeat, on the clock of the page
  return {
    prime: () => load(false),
    show: () => { open = true; tab = 'live'; return load(true); },
    hide() { open = false; },
    person() { if (open) draw(); }, // another person at the desk: their own view, no request
  };
}
