// Δ 2026-12-13 (T-0122): the tab row on top: Board, Activity, System, Trial usage. One selected at a time.
// Board and Activity are the two cards (dual.js); System and Trial usage take the page under the tabs.
export function mountTabs({ document, storage, dual, usage, system, prompt, Observer = globalThis.MutationObserver }) {
  const $ = (id) => document.getElementById(id);
  const TAB = { board: 'deskTab', activity: 'flowTab', system: 'sysTab', usage: 'usageTab', prompt: 'promptTab' };
  let cur = null;
  const mark = (view) => { for (const [v, id] of Object.entries(TAB)) { const b = $(id); if (!b) continue; const on = v === view; b.setAttribute('aria-selected', String(on)); b.setAttribute('aria-pressed', String(on)); } };
  const save = (v) => { try { storage?.setItem('desk-tab', v === 'usage' || v === 'system' || v === 'prompt' ? v : 'desk'); } catch { /* storage may be blocked */ } };
  async function show(view) {
    const leaving = cur; cur = view;
    if (leaving === 'system' && view !== 'system') system.hide();
    if (leaving === 'usage' && view !== 'usage') usage.hide();
    if (leaving === 'prompt' && view !== 'prompt') prompt?.hide();
    $('cards').hidden = view === 'system' || view === 'usage' || view === 'prompt';
    $('usageMain').hidden = view !== 'usage'; $('systemMain').hidden = view !== 'system';
    if ($('promptMain')) $('promptMain').hidden = view !== 'prompt';
    mark(view); save(view);
    if (view === 'system') system.show(); else if (view === 'usage') usage.show(); else if (view === 'prompt') prompt?.show(); else await dual.focus(view);
    if (cur === view && (view === 'board' || view === 'activity')) mark(view);
  }
  for (const [v, id] of Object.entries(TAB)) { const b = $(id); if (b) b.onclick = () => show(v); }
  let stored = null; try { stored = storage?.getItem('desk-tab') ?? null; } catch { /* ignore */ }
  if (stored === 'usage' || stored === 'system' || (stored === 'prompt' && prompt && $('promptTab') && !$('promptTab').hidden)) show(stored); // prompt only once its tab is shown
  else { cur = dual.focused(); mark(cur); }
  if (Observer) {
    const obs = new Observer(() => { if (cur === 'system' || cur === 'usage' || cur === 'prompt') return; const f = dual.focused(); if (f !== cur) { cur = f; mark(f); } });
    for (const c of document.querySelectorAll('#cards .dcard')) obs.observe(c, { attributes: true, attributeFilter: ['class'] });
  }
  return { show, current: () => cur };
}
