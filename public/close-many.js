// T-0393 (2027-01-01): an owner closes many tickets that wait on him with one press, in the column itself.
//   mountCloseMany({ document, board, api, ticket(key), closable(ticket), mayClose(), person(), confirm, reload, ask }) -> { paint() }   paint: after each draw of the Board
// Each ticket goes by itself through the owner's Close (POST .../move with door: close); the store decides and writes its history row. ask: the ?close=T-0001,T-0002 of a link; it only ticks, the owner presses.
const MAX = 300;
const keysOf = (ask) => [...new Set((new URLSearchParams(ask ?? '').get('close') ?? '').split(',').map((k) => k.trim()).filter((k) => /^T-\d{4,}$/.test(k)))].slice(0, MAX);
export function mountCloseMany({ document, board, api, ticket, closable, mayClose, person = () => '', confirm = (q) => globalThis.confirm(q), reload = async () => {}, ask = '' }) {
  let on = false, run = null, note = '', who = null, link = keysOf(ask); const picked = new Set();
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const button = (text, f, cls = '') => { const b = el('button', cls, text); b.setAttribute('type', 'button'); b.addEventListener('click', f); return b; };
  const column = () => [...board.querySelectorAll('.col')].find((c) => c.dataset.status === 'waiting_owner') ?? null;
  const shown = (col) => [...col.querySelectorAll('.card')].filter((c) => { const t = ticket(c.dataset.key); return t && closable(t); }); // what the person sees: a card that a filter hides is never closed
  const off = () => { on = false; picked.clear(); note = ''; paint(); };
  async function close(keys) {
    if (run || !keys.length || !confirm(`Close ${keys.length} ticket${keys.length === 1 ? '' : 's'}? Each one goes to Done under your name.`)) return;
    const me = person(), bad = []; let done = 0; run = { n: 0, of: keys.length }; paint();
    for (const key of keys) { if (person() !== me) break; run.n++; label(); try { await api('POST', `/api/tickets/${key}/move`, { to: 'done', door: 'close' }); picked.delete(key); done++; } catch (e) { bad.push(`${key}: ${e.reason || e.message}`); } }
    run = null; note = [`${done} closed`, ...(bad.length ? [`${bad.length} not closed: ${bad.slice(0, 5).join('; ')}${bad.length > 5 ? ' ...' : ''}`] : [])].join('. '); if (!bad.length) { on = false; picked.clear(); } try { await reload(); } finally { paint(); }
  }
  function label() { const b = board.querySelector('.cmgo'); if (!b) return; const n = count(); b.textContent = run ? `Closing ${run.n} of ${run.of}` : `Close ${n} selected`; b.disabled = !run && !n; }
  const count = () => { const col = column(); return col ? shown(col).filter((c) => picked.has(c.dataset.key)).length : 0; };
  function paint() {
    for (const n of [...board.querySelectorAll('.cmbar'), ...board.querySelectorAll('.cmtick')]) n.remove(); const me = person(); if (who !== null && me !== who && !run) { on = false; picked.clear(); note = ''; link = []; } who = me;
    const col = column(); if (!col || !mayClose()) return; const cards = shown(col);
    if (link.length) { const here = new Set(cards.map((c) => c.dataset.key)), gone = link.filter((k) => !here.has(k)).length; for (const k of link) if (here.has(k)) picked.add(k); on = true; note = gone ? `${gone} of the ${link.length} in the link do not wait on you any more` : ''; link = []; }
    if (!cards.length && !note) return; const bar = el('div', 'cmbar'), all = cards.length > 0 && cards.every((c) => picked.has(c.dataset.key));
    if (on) {
      const go = button('', () => close(shown(column()).map((c) => c.dataset.key).filter((k) => picked.has(k))), 'cmgo go'); bar.append(button(all ? 'Select none' : 'Select all', () => { for (const c of cards) if (all) picked.delete(c.dataset.key); else picked.add(c.dataset.key); paint(); }), go, button('Cancel', () => { if (!run) off(); }));
      for (const c of cards) { const k = c.dataset.key, t = el('input', 'cmtick'); t.setAttribute('type', 'checkbox'); t.dataset.key = k; t.checked = picked.has(k); t.setAttribute('aria-label', `Select ${k}`); for (const ev of ['click', 'keydown']) t.addEventListener(ev, (e) => e.stopPropagation()); t.addEventListener('change', () => { if (t.checked) picked.add(k); else picked.delete(k); paint(); }); const row = c.children[0] ?? c; row.insertBefore(t, row.firstChild ?? null); }
    } else if (cards.length) bar.append(button('Select', () => { on = true; note = ''; paint(); }));
    if (note) { const p = el('p', 'cmnote', note); p.setAttribute('role', 'status'); bar.append(p); } const head = col.children[0]; col.insertBefore(bar, head?.nextSibling ?? null); label();
  }
  return { paint };
}
