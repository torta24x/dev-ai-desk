// Header switch for the chain flow (T-0119): Medium / Advanced, owner only, plus the Mac sync word.
export function mountFlowSwitch({ document, el, call, schedule = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); }, refreshMs = 30000 }) {
  const mk = (tag, props = {}) => Object.assign(document.createElement(tag), props);
  // Δ 2026-12-13 (T-0122): the label is a chip saying which flow is in force.
  const label = mk('span', { className: 'fswlabel fswchip', textContent: 'Flow' }); label.setAttribute('data-flow-chip', '');
  const btns = {};
  for (const [flow, text] of [['medium', 'Medium'], ['advanced', 'Advanced']]) {
    const b = mk('button', { type: 'button', textContent: text }); b.dataset.flow = flow; b.setAttribute('aria-pressed', 'false'); btns[flow] = b;
  }
  const status = mk('span'); status.setAttribute('data-flow-mac', ''); status.setAttribute('role', 'status');
  el.replaceChildren(label, btns.medium, btns.advanced, status);
  let last = null;
  const draw = (v) => {
    last = v;
    for (const f of Object.keys(btns)) { btns[f].setAttribute('aria-pressed', String(v.flow === f)); btns[f].disabled = !v.canSwitch; }
    label.textContent = `Flow: ${v.flow === 'advanced' ? 'Advanced' : 'Medium'}`; label.dataset.flowNow = v.flow;
    const m = v.models?.[v.flow];
    label.title = m ? `plan ${m.plan}, then ${m.planLater}; check ${m.check}; context ${m.context}; build ${m.build}; test ${m.test}; run ${m.run}; review ${m.review}; final ${m.final}; rework ${m.rework}` : '';
    el.title = v.pinned ? 'Set in config' : '';
    status.textContent = v.mac?.synced ? 'Mac synced' : (v.mac?.flow == null || v.mac?.stale) ? 'Mac not reporting' : 'Mac waiting';
  };
  const refresh = async () => {
    try { draw(await call('GET', '/api/chainflow')); el.hidden = false; } catch { el.hidden = true; }
  };
  for (const f of Object.keys(btns)) btns[f].addEventListener('click', async () => {
    if (!last || last.flow === f) return;
    btns.medium.disabled = btns.advanced.disabled = true;
    try { draw(await call('POST', '/api/chainflow', { flow: f })); }
    catch (e) { status.textContent = e.message; for (const k of Object.keys(btns)) btns[k].disabled = !last.canSwitch; }
  });
  refresh();
  const stop = schedule(refresh, refreshMs);
  return { refresh, destroy: () => { if (typeof stop === 'function') stop(); } };
}
