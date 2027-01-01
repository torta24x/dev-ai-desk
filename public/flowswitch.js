// Header switch for the chain flow (T-0119): Medium and Advanced levels 1 to 3, owner only, plus the sync word of the other machine.
// Δ 2026-12-22 (T-0206, owner: "Fable-only with timer : not needed ... 3 level in advance"): one press = one switch;
// the hours field, the countdown and the "End Fable early?" question are gone. Words and labels come from chainflow.js.
import { SET_FLOWS, FLOW_LABELS } from './chainflow.js';
const every = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); };
export function mountFlowSwitch({ document, el, call, schedule = every, refreshMs = 30000, onLevels = null, canLevels = () => true }) {
  const mk = (tag, props = {}) => Object.assign(document.createElement(tag), props);
  // Δ 2026-12-13 (T-0122): the label is a chip saying which flow is in force.
  const label = mk('span', { className: 'fswlabel fswchip', textContent: 'Flow' }); label.setAttribute('data-flow-chip', '');
  // Delta 2026-12-29 (T-0330): a press on the chip opens the page that explains the levels. The buttons still switch.
  const link = () => { const on = Boolean(onLevels) && canLevels() === true; if (on) { label.setAttribute('role', 'link'); label.setAttribute('tabindex', '0'); } else { label.removeAttribute('role'); label.removeAttribute('tabindex'); } return on; };
  const toLevels = () => { if (link()) onLevels(); };
  label.addEventListener('click', toLevels); label.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault?.(); toLevels(); } });
  const btns = {};
  for (const flow of SET_FLOWS) {
    const { button, aria } = FLOW_LABELS[flow];
    const b = mk('button', { type: 'button', textContent: button }); b.dataset.flow = flow; b.setAttribute('aria-pressed', 'false');
    if (aria) b.setAttribute('aria-label', aria);
    btns[flow] = b;
  }
  const status = mk('span'); status.setAttribute('data-flow-mac', ''); status.setAttribute('role', 'status');
  el.replaceChildren(label, ...Object.values(btns), status);
  let last = null;
  const enable = (v) => { for (const b of Object.values(btns)) b.disabled = !v.canSwitch; };
  const draw = (v) => {
    last = v;
    for (const f of SET_FLOWS) btns[f].setAttribute('aria-pressed', String(v.flow === f));
    enable(v);
    label.textContent = `Flow: ${FLOW_LABELS[v.flow]?.chip ?? 'Medium'}`; label.dataset.flowNow = v.flow;
    link();
    const m = v.models?.[v.flow];
    label.title = m ? `plan ${m.plan}, then ${m.planLater}; check ${m.check}; context ${m.context}; build ${m.build}; test ${m.test}; run ${m.run}; review ${m.review}; final ${m.final}; rework ${m.rework}` : '';
    el.title = v.pinned ? 'Set in config' : '';
    const other = globalThis.DeskSite?.machines?.[0]?.label; // T-0425: the first other machine of the config; none = nothing is said
    status.textContent = !other ? '' : v.mac?.synced ? `${other} synced` : (v.mac?.flow == null || v.mac?.stale) ? `${other} not reporting` : `${other} waiting`;
  };
  const refresh = async () => {
    try { draw(await call('GET', '/api/chainflow')); el.hidden = false; } catch { el.hidden = true; }
  };
  for (const f of SET_FLOWS) btns[f].addEventListener('click', async () => {
    if (!last || last.flow === f) return;
    for (const b of Object.values(btns)) b.disabled = true;
    try { draw(await call('POST', '/api/chainflow', { flow: f })); }
    catch (e) { status.textContent = e.message; enable(last); }
  });
  refresh();
  const stop = schedule(refresh, refreshMs);
  return { refresh, destroy: () => { if (typeof stop === 'function') stop(); } };
}
