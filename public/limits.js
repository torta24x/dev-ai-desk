// T-0248 B5 (plan r1 10.3, check r1 C1 C9): owner 12-24 "As soon as you hit the limit, let me know. I'll ... reset the
// account" and "Either we can access it from dev desk or from here via skill". The Limits card in the Machines tab:
// a card APPENDED into the usage slot under "Claude usage" (sysusage.js fills that slot once with replaceChildren;
// this file never calls replaceChildren on the slot), a state chip, a 5-step strip, one row per stopped session,
// one "Next" line, and for the signed-in owner a slot select + Switch, then Resume <n>. No code input (C1).
// The count in the Machines tab is #limN, after #sysN: made here when the page has none, so the index.html text
// that tbr-t2 and SYS-T8 s1 pin stays as it is. Reads GET /api/limits every 30 s, only while the tab is shown
// and someone watches (the visible() rule of sysusage.js). Every value is placed with textContent, never markup.

export const LIMITS_REFRESH_MS = 30000;
export const STEPS = ['Detect', 'Tell', 'Save', 'Switch', 'Resume'];
const hhmm = (ms) => new Date(ms).toTimeString().slice(0, 5);
const KIND = { 'usage-limit': 'Usage limit', expiry: 'Sign-in expired', 'rate-limit': 'Rate limit', other: 'API error', warning: 'Warning' };

// The server answer, read with care: B4 owns its shape (plan r1 10.2); unknown or missing parts draw as nothing.
const list = (v) => (Array.isArray(v) ? v : []);
const stoppedRows = (v) => {
  if (Array.isArray(v?.stopped)) return v.stopped;
  return list(v?.sessions).filter((s) => s && (s.stopped === true || s.state === 'stopped'));
};
const stoppedCount = (v) => {
  if (v?.stopped != null && !Array.isArray(v.stopped) && Number.isFinite(Number(v.stopped))) return Math.max(0, Math.round(Number(v.stopped)));
  return stoppedRows(v).length;
};
const stepNo = (v) => { const s = typeof v?.step === 'object' && v.step ? v.step.step : v?.step; const n = Math.round(Number(s)); return n >= 1 && n <= 5 ? n : null; };
const nextLabel = (v) => { const x = v?.next; const t = typeof x === 'object' && x ? x.label : x; return typeof t === 'string' && t ? t : null; };
const slotName = (s) => (typeof s === 'string' ? s : typeof s?.name === 'string' ? s.name : typeof s?.slot === 'string' ? s.slot : null);
const slotList = (v) => [...new Set(list(v?.slots).map(slotName).filter(Boolean))];
const currentSlot = (v) => slotName(v?.current) ?? slotName(v?.account) ?? slotName(v?.record?.account) ?? null;
const recordId = (v) => (typeof v?.record?.id === 'string' ? v.record.id : null);
const recordSessions = (v) => list(v?.record?.sessions);
const str = (x) => (typeof x === 'string' && x ? x : null);
const both = (m, r) => (m && r && m !== r ? `${m}. ${r}` : m ?? r); // the desk's own refusal: its message, then its reason
const fixOf = (x) => str(x?.fix) ?? str(x?.body?.fix) ?? both(str(x?.message) ?? str(x?.body?.message), str(x?.reason) ?? str(x?.body?.reason)) ?? String(x?.code ?? x?.error ?? 'refused');

export function mountLimits({ document, root, tab = null, api, openTicket = () => {}, visible = () => true,
  schedule = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); }, clock = hhmm,
  win = globalThis.window ?? null }) {
  let view = null; let err = ''; let shown = false; let cancel = null; let inflight = null;
  let open = null; let pick = null; let busy = ''; let note = null; // note = { kind: 'fix' | 'ok', text }
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = String(text); return n; };
  const icon = (kind) => { const i = el('span', `lim-ico lim-ico-${kind}`); i.setAttribute('aria-hidden', 'true'); return i; };
  const button = (cls, text) => { const b = el('button', cls, text); b.setAttribute('type', 'button'); return b; };

  // The card is made once and appended (C9); later draws change only its own children.
  const card = el('section', 'lim-card'); card.dataset.testid = 'limits-card'; card.setAttribute('aria-label', 'Limits');
  const head = el('div', 'lim-head'); const body = el('div', 'lim-body');
  card.append(head, body); card.hidden = true;
  root?.append(card);

  // The tab count: #limN after #sysN in the Machines tab button; hidden at 0.
  let count = document.getElementById?.('limN') ?? null;
  if (!count && tab) {
    count = el('span', 'tabn lim-tabn'); count.setAttribute('id', 'limN'); count.hidden = true;
    const sysN = document.getElementById?.('sysN');
    if (sysN && sysN.parentNode === tab) tab.insertBefore(count, sysN.nextSibling ?? null); else tab.append(count);
  }
  const writeCount = () => {
    if (!count) return;
    const n = view && !view.off ? stoppedCount(view) : 0;
    count.hidden = n === 0;
    if (n === 0) { count.replaceChildren(); return; }
    count.classList.add('lim-tabn');
    count.replaceChildren(icon('crit'), el('span', '', `${n} stopped`));
  };

  const chip = () => {
    const n = stoppedCount(view);
    const c = el('span', n > 0 ? 'lim-chip crit' : 'lim-chip good'); c.dataset.testid = 'limits-chip';
    c.append(icon(n > 0 ? 'crit' : 'good'), el('span', '', n > 0 ? `${n} stopped` : 'OK'));
    return c;
  };
  const strip = () => {
    const cur = stepNo(view); const ol = el('ol', 'lim-steps'); ol.setAttribute('aria-label', 'Steps');
    STEPS.forEach((label, i) => {
      const at = i + 1;
      const li = el('li', cur === null ? 'lim-step' : at < cur ? 'lim-step done' : at === cur ? 'lim-step on' : 'lim-step');
      li.dataset.step = String(at); li.title = label;
      if (at === cur) li.setAttribute('aria-current', 'step');
      li.append(el('i', 'lim-dot'), el('span', 'lim-steplabel', label));
      ol.append(li);
    });
    return ol;
  };
  const resetText = (r) => {
    if (r?.resetsAt != null && Number.isFinite(Number(r.resetsAt))) return `resets ${clock(Number(r.resetsAt))}`;
    return str(r?.resetText) ? `resets ${r.resetText}` : '';
  };
  const row = (r, i) => {
    const key = String(r?.session ?? r?.pane ?? i); const isOpen = open === key;
    const wrap = el('div', isOpen ? 'lim-item open' : 'lim-item');
    const b = button('lim-row'); b.dataset.session = String(r?.session ?? ''); b.setAttribute('aria-expanded', String(isOpen));
    if (str(r?.line)) b.title = r.line;
    b.append(el('span', 'lim-sess', r?.session ?? '-'), el('span', 'lim-kind', KIND[r?.kind] ?? (r?.kind ?? '')), el('span', 'lim-reset', resetText(r)));
    b.addEventListener('click', () => { open = isOpen ? null : key; draw(); });
    wrap.append(b);
    if (isOpen) {
      const d = el('div', 'lim-detail');
      if (str(r?.line)) d.append(el('div', 'lim-line', r.line));
      const t = str(r?.ticket);
      if (t) { const a = button('lim-ticket', t); a.dataset.ticket = t; a.addEventListener('click', () => openTicket(t)); d.append(a); }
      if (!d.children.length) d.append(el('div', 'lim-line', '-'));
      wrap.append(d);
    }
    return wrap;
  };

  // Owner controls (only when the server says canSwitch): slot select + Switch while no switch exists; Resume <n>
  // when resumeReady() (r4 I3, C3, C4): after a switch, at step 5, or when a saved/told/switch_asked record's
  // reset has passed (the same rule as resume() in src/limits.mjs). So both can show at once with no switch.
  const switched = () => view?.record?.switch != null && typeof view.record.switch === 'object';
  const RESET_STATES = ['saved', 'told', 'switch_asked'];
  const resumeReady = () => {
    if (switched() || stepNo(view) === 5) return true;
    const r = view?.record;
    return RESET_STATES.includes(r?.state) && Number.isFinite(r?.resetsAt) && Number.isFinite(view?.now) && r.resetsAt <= view.now;
  };
  const controls = () => {
    const box = el('div', 'lim-own'); box.dataset.testid = 'limits-owner';
    const stop = recordId(view);
    if (!switched()) {
      const slots = slotList(view);
      const sel = el('select', 'lim-slot'); sel.setAttribute('aria-label', 'Account'); sel.dataset.testid = 'limits-slot';
      if (pick === null || !slots.includes(pick)) pick = slots.find((s) => s !== currentSlot(view)) ?? slots[0] ?? null;
      for (const s of slots) { const o = el('option', '', s); o.setAttribute('value', s); if (s === pick) o.setAttribute('selected', ''); sel.append(o); }
      sel.value = pick ?? '';
      sel.addEventListener('change', () => { pick = sel.value; note = null; });
      const go = button('lim-btn lim-switch', busy === 'switch' ? 'Switching' : 'Switch'); go.dataset.testid = 'limits-switch';
      if (!stop || !slots.length || busy) go.setAttribute('disabled', '');
      go.addEventListener('click', () => post('switch', { stop, slot: sel.value || pick }));
      box.append(sel, go);
    }
    if (resumeReady()) {
      const n = recordSessions(view).length;
      const go = button('lim-btn lim-resume', busy === 'resume' ? 'Resuming' : `Resume ${n}`); go.dataset.testid = 'limits-resume';
      if (!stop || busy) go.setAttribute('disabled', '');
      go.addEventListener('click', () => post('resume', { stop }));
      box.append(go);
    }
    return box;
  };

  function draw() {
    card.hidden = !view || view.off === true;
    writeCount();
    if (card.hidden) { head.replaceChildren(); body.replaceChildren(); return; }
    head.replaceChildren(el('b', 'lim-title', 'Limits'), chip());
    const kids = [strip()];
    const rows = stoppedRows(view);
    if (rows.length) { const l = el('div', 'lim-rows'); rows.forEach((r, i) => l.append(row(r, i))); kids.push(l); }
    const nx = nextLabel(view); if (nx) kids.push(el('div', 'lim-next', `Next: ${nx}`));
    if (view.canSwitch === true) kids.push(controls());
    if (note) {
      const fix = note.kind === 'fix';
      const m = el('div', fix ? 'lim-fix' : 'lim-done'); m.dataset.testid = fix ? 'limits-fix' : 'limits-done';
      m.append(icon(fix ? 'crit' : 'good'), el('span', '', note.text)); kids.push(m);
    }
    if (err) kids.push(el('div', 'lim-err', `Not updated: ${err}`));
    body.replaceChildren(...kids);
  }

  // A refusal shows its fix line; a success draws the new state from a fresh GET.
  async function post(what, payload) {
    if (busy) return;
    busy = what; note = null; draw();
    try {
      const out = await api('POST', `/api/limits/${what}`, payload);
      if (out && out.ok === false) note = { kind: 'fix', text: fixOf(out) };
      else if (what === 'resume') {
        const res = list(out?.results ?? out?.resume?.results); const ok = res.filter((r) => r?.result === 'running').length;
        note = { kind: 'ok', text: res.length ? `Running ${ok} of ${res.length}` : 'Resume sent' };
      } else note = { kind: 'ok', text: `Switched to ${payload.slot}` };
    } catch (e) { note = { kind: 'fix', text: fixOf(e) }; }
    busy = '';
    await refresh(true);
  }

  // ONE timer through schedule; every timed fetch asks visible() first; a slow answer is never overlapped.
  const arm = () => { if (cancel) return; cancel = schedule(() => (shown && !inflight ? refresh() : undefined), LIMITS_REFRESH_MS); };
  async function refresh(force = false) {
    if (force !== true && !visible()) return;
    if (inflight) return inflight;
    inflight = (async () => {
      try { const v = await api('GET', '/api/limits'); if (v && typeof v === 'object') view = v; err = ''; }
      catch (e) { if (e?.status === 404) { view = { off: true }; err = ''; } else err = e?.message ?? String(e); }
      finally { inflight = null; }
      draw();
    })();
    return inflight;
  }
  const onRegain = () => { if (shown && !inflight && visible()) refresh(); };
  document?.addEventListener?.('visibilitychange', onRegain);
  win?.addEventListener?.('focus', onRegain);
  draw();
  return {
    prime() { return refresh(); }, // one GET at page load for the tab count; starts no timer
    show() { shown = true; arm(); return refresh(); },
    hide() { shown = false; if (cancel) cancel(); cancel = null; },
    refresh: () => refresh(),
    card,
  };
}
