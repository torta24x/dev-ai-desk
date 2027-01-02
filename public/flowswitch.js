// The chain flow in the header (T-0119): the level in force on one button, and a menu with Medium and Advanced levels 1 to 3 (T-0449). An owner switches; for
// anyone else it is a word. One pick = one switch, with no timer (T-0206). Words and labels come from chainflow.js.
import { SET_FLOWS, FLOW_LABELS } from './chainflow.js';
const every = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); };
export function mountFlowSwitch({ document, el, call, schedule = every, refreshMs = 30000, onLevels = null, canLevels = () => true, overlay = globalThis.DeskOverlay, win = globalThis }) {
  const mk = (tag, attrs = {}, text = '') => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); n.textContent = text; return n; };
  let last = null, chip = null, menu = null, said = null, busy = false, sent = 0; // sent: a read from before a pick is never drawn over it. menu: { box, rows, status }; said: why the last pick was refused

  // ---- the button, or the word ----
  const words = (v) => { const l = FLOW_LABELS[v.flow]?.chip ? FLOW_LABELS[v.flow] : FLOW_LABELS.medium; return [`Flow: ${l.chip}`, `Flow: ${l.button}`]; };
  function makeChip(can) {
    chip = { can, long: mk('span', { class: 'fl' }), short: mk('span', { class: 'fs' }), el: can ? mk('button', { type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }) : mk('span') };
    chip.el.className = 'fswlabel fswchip'; chip.el.dataset.flowChip = ''; chip.el.append(chip.long, chip.short); el.replaceChildren(chip.el);
    if (!can) return;
    chip.el.dataset.testid = 'top-flow';
    chip.el.addEventListener('click', () => (menu ? close() : open()));
    chip.el.addEventListener('keydown', (ev) => { if (!menu && ['Enter', ' ', 'ArrowDown'].includes(ev.key)) { ev.preventDefault?.(); open(); } });
  }
  function draw(v) {
    last = v; const can = v.canSwitch === true;
    if (chip?.can !== can) { close(); makeChip(can); }
    [chip.long.textContent, chip.short.textContent] = words(v); chip.el.dataset.flowNow = v.flow;
    const m = v.models?.[v.flow];
    chip.el.title = m ? `plan ${m.plan}, then ${m.planLater}; check ${m.check}; context ${m.context}; build ${m.build}; test ${m.test}; run ${m.run}; review ${m.review}; final ${m.final}; rework ${m.rework}` : '';
    el.title = v.pinned ? 'Set in config' : '';
    drawMenu();
  }

  // ---- the menu ----
  const other = (v) => { const name = globalThis.DeskSite?.machines?.[0]?.label; return !name ? '' : v.mac?.synced ? `${name} synced` : (v.mac?.flow == null || v.mac?.stale) ? `${name} not reporting` : `${name} waiting`; }; // T-0425: the first other machine of the config; none = nothing is said
  function drawMenu() {
    if (!menu) return;
    for (const r of menu.rows) { r.disabled = busy; if (r.dataset.flow) r.setAttribute('aria-checked', String(r.dataset.flow === last.flow)); }
    menu.status.textContent = said ?? other(last);
  }
  function close(back = false) {
    if (!menu) return; const { box } = menu; menu = null; said = null; const held = back || box.contains(document.activeElement);
    overlay?.forget?.(box); box.remove(); chip.el.setAttribute('aria-expanded', 'false'); if (held) chip.el.focus();
  }
  function open() {
    const row = (attrs, text, act) => { const b = mk('button', { type: 'button', tabindex: '-1', ...attrs }, text); b.addEventListener('click', act); b.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault?.(); return act(); } return undefined; }); return b; };
    const box = mk('div', { id: 'flowMenu', class: 'menu floating', role: 'menu', 'aria-label': 'Flow' });
    const rows = SET_FLOWS.map((f) => { const b = row({ role: 'menuitemradio' }, FLOW_LABELS[f].chip, () => pick(f)); b.dataset.flow = f; return b; });
    const status = mk('span', { role: 'status' }); status.dataset.flowMac = ''; box.append(...rows, status);
    if (onLevels && canLevels() === true) { const b = row({ role: 'menuitem' }, 'About the levels', () => { close(true); onLevels(); }); b.dataset.testid = 'top-flow-levels'; rows.push(b); box.append(b); }
    box.addEventListener('keydown', (ev) => {
      if (ev.key === 'Tab') { close(); return; }
      if (ev.key === 'Escape' && !overlay) { ev.preventDefault?.(); close(true); return; }
      const i = rows.indexOf(document.activeElement), to = { ArrowDown: (i + 1) % rows.length, ArrowUp: (i <= 0 ? rows.length : i) - 1, Home: 0, End: rows.length - 1 }[ev.key];
      if (to !== undefined) { ev.preventDefault?.(); rows[to].focus(); }
    });
    menu = { box, rows, status }; drawMenu(); document.body.append(box);
    const r = chip.el.getBoundingClientRect(), wide = box.getBoundingClientRect().width;
    box.style.setProperty('top', `${r.bottom + 4}px`); box.style.setProperty('left', `${Math.max(8, Math.min(r.left, (win.innerWidth || 1920) - wide - 8))}px`);
    overlay?.open?.(box, { close, anchor: chip.el });
    chip.el.setAttribute('aria-expanded', 'true'); (rows.find((b) => b.dataset.flow === last.flow) ?? rows[0]).focus();
  }
  async function pick(flow) {
    if (busy || !last) return;
    if (flow === last.flow) { close(true); return; }
    const row = document.activeElement, mine = menu; busy = true; sent += 1; said = null; drawMenu();
    try { const v = await call('POST', '/api/chainflow', { flow }); busy = false; draw(v); if (menu === mine) close(true); }
    catch (e) { busy = false; said = e.message; if (menu) drawMenu(); else open(); /* closed meanwhile: a refusal is never silent */ if (menu === mine) row?.focus?.(); }
  }

  const refresh = async () => {
    const at = sent;
    try { const v = await call('GET', '/api/chainflow'); if (busy || at !== sent) return; draw(v); el.hidden = false; } catch { close(); el.hidden = true; }
  };
  refresh();
  const stop = schedule(refresh, refreshMs);
  return { refresh, destroy: () => { close(); if (typeof stop === 'function') stop(); } };
}
