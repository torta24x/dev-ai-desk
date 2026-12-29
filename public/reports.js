// Δ 2026-12-22 (T-0205): the Reports tab: one row for each report page that a cron job refreshes, one click opens it.
// GET /api/reports at load (for the count) and on each open of the tab; no timer. All text goes in as text.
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

export function mountReports({ document, root, count, api, storage = null, who = () => '' }) {
  let turn = 0; // a slow older answer never replaces a newer one
  let open = false, rows = []; // the rows of the last good load; an empty or failed one clears them
  let bar = null, content = null, drawn = null;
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
    return tr;
  }

  function listOf() {
    const table = el('table', 'reps'); table.dataset.testid = 'reports-table';
    const head = el('thead'), top = el('tr'), body = el('tbody');
    top.append(...HEAD.map((h) => el('th', '', h))); head.append(top); body.append(...rows.map(rowOf));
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
    return card;
  }
  function cardsOf() {
    const grid = el('div', 'repcards'); grid.dataset.testid = 'reports-cards'; grid.append(...rows.map(cardOf)); return grid;
  }

  function barOf() {
    const seg = el('div', 'repsseg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'View');
    for (const [v, label] of Object.entries(VIEWS)) {
      const b = el('button', '', label); b.setAttribute('type', 'button'); b.dataset.view = v; b.addEventListener('click', () => press(v)); seg.append(b);
    }
    const out = el('div', 'repsbar'); out.append(seg); return out;
  }

  // The bar stays in its place while only the content under it changes, so the focus stays on the pressed button.
  function draw() {
    if (!rows.length) return;
    drawn = view(); bar ??= barOf();
    for (const b of bar.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.view === drawn));
    if (bar.parentNode === root) content.remove(); else root.replaceChildren(bar);
    content = drawn === 'list' ? listOf() : cardsOf(); root.append(content);
  }

  async function load(visible) {
    const mine = ++turn; let got = null;
    try { const all = (await api('GET', '/api/reports'))?.reports; if (Array.isArray(all)) got = all; } catch { /* said below */ }
    if (mine !== turn) return;
    count.textContent = got ? String(got.length) : '';
    if (!visible) return;
    rows = got ?? [];
    if (rows.length) draw(); else line(got ? 'No reports yet' : 'Could not load reports');
  }

  return {
    prime: () => load(false),
    show: () => { open = true; return load(true); },
    hide() { open = false; },
    person() { if (open) draw(); }, // another person at the desk: their own view, no request
  };
}
