// T-0406 (2026-12-31): the GitHub button of the Board: how many tickets are in step, what waits for the owner, which account needs a sign-in.
//   mountGhSync({ document, bar, api, openTicket, now }) -> { poll(), of(key) -> { number, url, ask } or null, paint() }   paint: the GitHub link of each repo chip and each card in `board`, after each draw
const STATES = { 'signed out': 'needs a sign-in', 'no board permission': 'has no permission for boards', 'no repo permission': 'has no permission for repos', 'another account is signed in': 'has another account signed in', 'could not be read': 'could not be read', 'not read': 'is not read yet' };
export function mountGhSync({ document, bar, board = null, api, openTicket = () => {}, schedule = null, mayAsk = () => true, now = Date.now }) { // mayAsk: owners only, others are not asked for; schedule: the clock of the page
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const wrap = el('span', 'ghwrap'), btn = el('button', 'ghbtn'), box = el('div', 'ghbox'); btn.setAttribute('type', 'button'); btn.setAttribute('aria-expanded', 'false'); btn.hidden = true; box.dataset.testid = 'gh-box'; box.hidden = true; wrap.append(btn, box); bar.append(wrap); let s = null;
  const show = (on) => { box.hidden = !on; btn.setAttribute('aria-expanded', String(on)); if (on) fill(); }; btn.addEventListener('click', () => show(box.hidden));
  document.addEventListener?.('keydown', (ev) => { if (ev.key === 'Escape' && !box.hidden) { show(false); btn.focus(); ev.stopPropagation(); } }); document.addEventListener?.('pointerdown', (ev) => { if (!box.hidden && !wrap.contains(ev.target)) show(false); });
  const good = (u) => /^https:\/\/github\.com\//.test(u ?? ''), link = (text, href) => { if (!good(href)) return el('span', '', text); const a = el('a', '', text); a.setAttribute('href', href); a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); return a; };
  function fill() {
    const lines = []; const say = (...kids) => { const p = el('p'); p.append(...kids); lines.push(p); }; const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    const age = s.at ? Math.max(0, Math.round((now() - s.at) / 60_000)) : null; say(s.resting ? 'GitHub asked for a pause; it goes on by itself.' : s.ok ? `In step ${age ? `${many(age, 'minute')} ago` : 'now'}.` : s.why ? `The last look failed (${s.why}).` : 'The first look is running.', ' ', ...(s.boards ?? []).flatMap((b, i) => [i ? ' ' : '', link(s.boards.length > 1 ? `Open board ${i + 1}` : 'Open the board', b)]));
    for (const a of s.accounts) if (a.state !== 'ok') say(`${a.login} ${STATES[a.state] ?? a.state}.`); if (s.toCreate) say(`${many(s.toCreate, 'ticket')} still ${s.toCreate === 1 ? 'goes' : 'go'} out${s.mode === 'read' ? ' once writing is switched on' : ''}.`);
    const own = Object.entries(s.repoLinks ?? {}).filter(([k, u]) => k && good(u)).sort(([a], [b]) => a.localeCompare(b)); if (own.length) say('Repos: ', ...own.flatMap(([k, u], i) => [i ? ', ' : '', link(k, u)]));
    if (s.asks.length) { say('GitHub says Done. Close or move these here:'); for (const k of s.asks) { const b = el('button', 'ghask', k); b.setAttribute('type', 'button'); b.addEventListener('click', () => { show(false); openTicket(k); }); lines.push(b); } }
    if (s.lost.length) say(`Card gone on GitHub: ${s.lost.join(', ')}.`); const f = Object.keys(s.faults); if (f.length) say(`Not taken by GitHub, tried again: ${f.slice(0, 8).join(', ')}${f.length > 8 ? ` and ${f.length - 8} more` : ''}.`); box.replaceChildren(...lines);
  }
  // A link beside what it belongs to. It opens a new tab and keeps the click and the key to itself: the card under it stays shut.
  const all = (sel) => [board ?? []].flat().flatMap((n) => [...n.querySelectorAll(sel)]);
  function paint() {
    for (const n of all('.ghlink')) n.remove(); if (!s || s.off) return;
    const put = (after, href, title) => { if (!after?.parentNode || !good(href)) return; const a = link('GitHub', href); a.className = 'ghlink'; a.title = title; a.setAttribute('aria-label', title); a.setAttribute('draggable', 'false'); for (const ev of ['click', 'keydown']) a.addEventListener(ev, (e) => e.stopPropagation()); after.parentNode.insertBefore(a, after.nextSibling ?? null); };
    for (const chip of all('.fchip')) { const d = chip.dataset.chip ?? ''; if (d.startsWith('repo:')) { const k = d.slice(5); put(chip, s.repoLinks?.[k.toLowerCase() === 'none' ? '' : k], `${k || 'No repo'}: open its board on GitHub`); } }
    for (const card of all('.card')) { const l = s.links?.[card.dataset.key]; if (l) put(card.querySelector('.id'), l.url, `${card.dataset.key}: open it on GitHub`); }
  }
  function draw() {
    paint(); const on = s && !s.off; btn.hidden = !on; if (!on) { show(false); return; } const out = s.accounts.filter((a) => a.state !== 'ok' && a.state !== 'not read').length; // not read yet = no answer, not a missing sign-in
    btn.textContent = `GitHub ${s.linked}${s.asks.length ? `, ${s.asks.length} waits` : ''}${out ? ', sign-in needed' : ''}`; btn.dataset.tone = s.asks.length || out || s.lost.length ? 'warn' : s.ok ? 'ok' : 'warn'; if (!box.hidden) fill();
  }
  const poll = async () => { if (!mayAsk()) { s = null; draw(); return; } try { s = await api('GET', '/api/gh-sync'); } catch { return; } draw(); }; schedule?.(poll, 60_000);
  return { poll, paint, of: (key) => { const l = s?.links?.[key]; return l ? { ...l, ask: s.asks.includes(key) } : null; } };
}
