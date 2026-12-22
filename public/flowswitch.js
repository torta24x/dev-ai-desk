// Header switch for the chain flow (T-0119): Medium / Advanced / Fable, owner only, plus the Mac sync word.
// Δ 2026-12-21 (T-0172): third button Fable after Advanced; it opens an hours field (range and default from the
// answer's hours, contract C1) + Start; the chip counts the time left down on its own timer and reads Advanced at 0.
// While fable is in force, Medium or Advanced first asks "End Fable early?" inline (Yes / No; Esc = No).
const every = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); };
const NAMES = { medium: 'Medium', advanced: 'Advanced', fable: 'Fable' };
const MIN_MS = 60_000, HOUR_MS = 60 * MIN_MS, TICK_MS = 1000;
// "5h 12m", "12m", "<1m": the time left, rounded down to the minute.
export function leftWords(ms) {
  if (!(ms >= MIN_MS)) return '<1m';
  const h = Math.floor(ms / HOUR_MS), m = Math.floor((ms % HOUR_MS) / MIN_MS);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}
export function mountFlowSwitch({ document, el, call, schedule = every, refreshMs = 30000, tick = every, now = Date.now }) {
  const mk = (tag, props = {}) => Object.assign(document.createElement(tag), props);
  // Δ 2026-12-13 (T-0122): the label is a chip saying which flow is in force.
  const label = mk('span', { className: 'fswlabel fswchip', textContent: 'Flow' }); label.setAttribute('data-flow-chip', '');
  const btns = {};
  for (const [flow, text] of Object.entries(NAMES)) {
    const b = mk('button', { type: 'button', textContent: text }); b.dataset.flow = flow; b.setAttribute('aria-pressed', 'false'); btns[flow] = b;
  }
  btns.fable.setAttribute('aria-expanded', 'false');
  const hours = mk('input', { type: 'number', className: 'fswhrs' }); hours.setAttribute('aria-label', 'Hours');
  const start = mk('button', { type: 'button', textContent: 'Start' });
  const box = mk('span', { className: 'fswhours', hidden: true }); box.append(hours, start);
  const yes = mk('button', { type: 'button', textContent: 'Yes' }), no = mk('button', { type: 'button', textContent: 'No' });
  const ask = mk('span', { className: 'fswconfirm', hidden: true }); ask.setAttribute('role', 'group');
  ask.append(mk('span', { textContent: 'End Fable early?' }), yes, no);
  const status = mk('span'); status.setAttribute('data-flow-mac', ''); status.setAttribute('role', 'status');
  el.replaceChildren(label, btns.medium, btns.advanced, btns.fable, box, ask, status);
  let last = null, stopTick = null, endsAt = 0, asked = null;
  const all = () => Object.values(btns);
  const enable = (v) => { for (const f of Object.keys(btns)) btns[f].disabled = !v.canSwitch || (f === 'fable' && !v.hours); };
  const close = () => { box.hidden = true; btns.fable.setAttribute('aria-expanded', 'false'); };
  const unask = () => { ask.hidden = true; const f = asked; asked = null; return f; };
  const halt = () => { if (typeof stopTick === 'function') stopTick(); stopTick = null; };
  const chipText = (v, leftMs) => `Flow: ${NAMES[v.flow] ?? 'Medium'}${v.flow === 'fable' && leftMs != null ? ` ${leftWords(leftMs)}` : ''}`;
  const draw = (v) => {
    last = v; halt();
    for (const f of Object.keys(btns)) btns[f].setAttribute('aria-pressed', String(v.flow === f));
    enable(v); if (!v.canSwitch) close(); if (!v.canSwitch || v.flow !== 'fable') unask();
    label.textContent = chipText(v, v.leftMs); label.dataset.flowNow = v.flow;
    const m = v.models?.[v.flow];
    label.title = m ? `plan ${m.plan}, then ${m.planLater}; check ${m.check}; context ${m.context}; build ${m.build}; test ${m.test}; run ${m.run}; review ${m.review}; final ${m.final}; rework ${m.rework}` : '';
    el.title = v.pinned ? 'Set in config' : '';
    status.textContent = v.mac?.synced ? 'Mac synced' : (v.mac?.flow == null || v.mac?.stale) ? 'Mac not reporting' : 'Mac waiting';
    if (v.flow === 'fable' && v.leftMs > 0) { endsAt = now() + v.leftMs; stopTick = tick(count, TICK_MS); }
  };
  const refresh = async () => {
    try { draw(await call('GET', '/api/chainflow')); el.hidden = false; } catch { el.hidden = true; }
  };
  // At 0 the flow in force is advanced by the clock (F1); draw that at once, then ask the server once.
  function count() {
    const left = endsAt - now();
    if (left > 0) { label.textContent = chipText(last, left); return; }
    draw({ ...last, flow: 'advanced', until: null, leftMs: null });
    refresh();
  }
  const post = async (body) => {
    for (const b of all()) b.disabled = true;
    try { draw(await call('POST', '/api/chainflow', body)); }
    catch (e) { status.textContent = e.message; enable(last); }
  };
  for (const f of ['medium', 'advanced']) btns[f].addEventListener('click', async () => {
    close(); unask();
    if (!last || last.flow === f) return;
    if (last.flow === 'fable') { asked = f; ask.hidden = false; no.focus(); return; }
    await post({ flow: f });
  });
  yes.addEventListener('click', async () => { const f = unask(); if (f) await post({ flow: f }); });
  const decline = () => { const f = unask(); if (f) btns[f].focus(); };
  no.addEventListener('click', decline);
  ask.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); decline(); } });
  btns.fable.addEventListener('click', () => {
    unask();
    const h = last?.hours;
    if (!last?.canSwitch || !h) return;
    Object.assign(hours, { min: h.min, max: h.max, value: h.default });
    box.hidden = false; btns.fable.setAttribute('aria-expanded', 'true'); hours.focus();
  });
  const go = async () => {
    const h = last?.hours; if (!h) return;
    const n = hours.value === '' ? NaN : Number(hours.value);
    if (!Number.isFinite(n) || n < h.min || n > h.max) { status.textContent = `${h.min} to ${h.max} h`; return; }
    close(); await post({ flow: 'fable', hours: n });
  };
  start.addEventListener('click', go);
  hours.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') { e.preventDefault(); await go(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); btns.fable.focus(); }
  });
  refresh();
  const stop = schedule(refresh, refreshMs);
  return { refresh, destroy: () => { if (typeof stop === 'function') stop(); halt(); } };
}
