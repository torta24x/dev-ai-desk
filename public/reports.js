// Δ 2026-12-22 (T-0205): the Reports tab: one row for each report page that a cron job refreshes, one click opens it.
// GET /api/reports at load (for the count) and on each open of the tab; no timer. All text goes in as text.
const HIDDEN = /[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/;

// The rule of src/reports.mjs again (the page cannot import src/); REP-T4 s6 pins that both agree.
export const safeUrl = (u) => {
  if (typeof u !== 'string' || !u || u.length > 500 || HIDDEN.test(u)) return null;
  let p; try { p = new URL(u); } catch { return null; }
  return (p.protocol === 'http:' || p.protocol === 'https:') && !p.username && !p.password && p.href.length <= 500 ? p.href : null;
};

const HEAD = ['Name', 'What', 'Schedule', 'Last published', 'Shared'];
const SHARED = { owner: 'Owner', public: 'Public' };

export function mountReports({ document, root, count, api }) {
  let turn = 0; // a slow older answer never replaces a newer one
  const el = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== undefined) n.textContent = text; return n; };
  const line = (text) => root.replaceChildren(el('p', 'reps-empty', text));

  function rowOf(r) {
    const tr = el('tr'); tr.dataset.report = r.id;
    const href = safeUrl(r.url); const name = el(href ? 'a' : 'span', '', r.name);
    if (href) { name.setAttribute('href', href); name.setAttribute('target', '_blank'); name.setAttribute('rel', 'noopener noreferrer'); }
    const first = el('td'); first.append(name);
    const what = el('td', 'reps-what', r.what ?? '-'); if (r.what) what.title = r.what;
    tr.append(first, what, el('td', '', r.schedule ?? '-'), el('td', '', r.lastPublished ?? '-'), el('td', '', SHARED[r.share] ?? '-'));
    return tr;
  }

  function draw(rows) {
    if (!rows.length) return line('No reports yet');
    const table = el('table', 'reps'); table.dataset.testid = 'reports-table';
    const head = el('thead'), top = el('tr'), body = el('tbody');
    top.append(...HEAD.map((h) => el('th', '', h))); head.append(top); body.append(...rows.map(rowOf));
    table.append(head, body); root.replaceChildren(table);
  }

  async function load(visible) {
    const mine = ++turn; let rows = null;
    try { const got = (await api('GET', '/api/reports'))?.reports; if (Array.isArray(got)) rows = got; } catch { /* said below */ }
    if (mine !== turn) return;
    count.textContent = rows ? String(rows.length) : '';
    if (visible) { if (rows) draw(rows); else line('Could not load reports'); }
  }

  return { prime: () => load(false), show: () => load(true), hide() {} };
}
