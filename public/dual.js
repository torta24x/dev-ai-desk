// Two cards side by side in one window (Board and Activity): the focused card takes the config share,
// the other card shows a live mini view; a click on the narrow card, Enter or Space on it, or [ and ] swap them.
// Outside click and Esc close panels through the board's one overlay rule (overlay.js), loaded here only if the page has not.
if (!globalThis.DeskOverlay && globalThis.document) await import('./overlay.js');

const DEFAULTS = { focused: 0.9, refreshMs: 30000, animateMs: 400 };
const round = (n) => Math.round(n * 10000) / 10000;

// The two shares, only from config: the focused card's, and the rest for the narrow one.
export function splitFor(config = {}) {
  const f = Number(config.focused);
  const focused = f > 0.5 && f < 1 ? f : DEFAULTS.focused;
  return { focused: round(focused), narrow: round(1 - focused) };
}

// The card that gets focus on a swap: the one that is not focused now.
export function nextFocus({ focused, ids }) {
  return ids.find((id) => id !== focused) ?? focused;
}

// Board mini view: every column in order with its count, and whether any ticket in it is blocked.
export function miniBoard(tickets, statuses) {
  return statuses.map(([status, label]) => {
    const here = tickets.filter((t) => t.status === status);
    return { status, label, count: here.length, blocked: here.some((t) => Boolean(t.fields?.blocker) || globalThis.DeskFilters?.stuckTest(t) === true) };
  });
}

// Activity mini view: one dot per running agent, its colour a class name the caller maps from the model,
// and how many agents are blocked. classes: { [model word]: className }, fallback: className for any other model.
export function miniActivity(agents, { classes = {}, fallback = '' } = {}) {
  const colourOf = (model = '') => { const m = String(model).toLowerCase(); const k = Object.keys(classes).find((w) => m.includes(w.toLowerCase())); return k ? classes[k] : fallback; };
  const live = agents.filter((a) => a.state !== 'ended');
  return { dots: live.map((a) => ({ colour: colourOf(a.model), name: a.name })), blocked: live.filter((a) => a.blocked).length };
}

// Ready-made drawers for the two mini views, so the page only passes data. Text is placed with textContent.
export function drawMiniBoard(el, rows) {
  const doc = el.ownerDocument;
  el.replaceChildren(...rows.map((r) => {
    const row = doc.createElement('div'); row.className = 'dmrow' + (r.blocked ? ' blocked' : '');
    const label = doc.createElement('span'); label.className = 'dmlabel'; label.textContent = r.label;
    const n = doc.createElement('b'); n.className = 'dmcount'; n.textContent = String(r.count);
    row.append(label, n); return row;
  }));
}
export function drawMiniActivity(el, { dots, blocked }) {
  const doc = el.ownerDocument;
  const wrap = doc.createElement('div'); wrap.className = 'dmdots';
  wrap.append(...dots.map((d) => { const i = doc.createElement('i'); i.className = 'dmdot ' + d.colour; i.title = d.name; return i; }));
  const count = doc.createElement('div'); count.className = 'dmblocked' + (blocked ? ' on' : ''); count.textContent = `${blocked} blocked`;
  const total = doc.createElement('div'); total.className = 'dmrunning'; total.textContent = `${dots.length} running`;
  el.replaceChildren(total, wrap, count);
}

const typing = (t) => Boolean(t) && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName ?? '') || t.isContentEditable === true);
const every = (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); };

// cards: [{ id, title, render(el, { narrow }), mini(el) }, ...] in the order they sit, left to right.
// storage: localStorage or alike (may be missing or throw); viewer: who looks, so each viewer keeps their own focus.
// schedule(fn, ms) -> cancel: the refresh timer, injectable for tests.
// mini: false = the card that is not in front is not drawn and no timer runs; keys: false = the page owns [ and ] (Delta 2026-12-29, T-0336).
// busy() -> true while the page has a panel, menu or dialog of its own open, so [ and ] leave it alone.
export function mountDual({ root, cards, config = {}, storage = null, viewer = '', schedule = every, mini = true, keys = true, busy = () => false, overlay = globalThis.DeskOverlay, document = root.ownerDocument }) {
  const ids = cards.map((c) => c.id);
  const who = () => (typeof viewer === 'function' ? viewer() : viewer) || '';
  const key = () => `desk-dual:${who()}`;
  const split = splitFor(config);
  const refreshMs = Number(config.refreshMs) > 0 ? Number(config.refreshMs) : DEFAULTS.refreshMs;
  const animateMs = typeof config.animateMs === 'number' && config.animateMs >= 0 ? config.animateMs : DEFAULTS.animateMs;
  const panels = new Map(cards.map((c) => [c.id, new Set()]));
  const saved = () => { try { const v = storage?.getItem(key()); return ids.includes(v) ? v : null; } catch { return null; } };
  let focused = saved() ?? ids[0];
  // T-0112: onFocus(id), optional, called once at mount and after every focus change, so the page's tab strip follows
  // the focused card. Read here on its own line so no existing line changes: T-0043 r2 puts root.dataset.front and a
  // dual:front event in paint() (dual.js 99 to 101) for the same job; at the T-0112 rebase over it onFocus is deleted
  // and tabs.js listens to dual:front instead.
  const onFocus = typeof arguments[0]?.onFocus === 'function' ? arguments[0].onFocus : null;

  root.classList.add('dual');
  root.style.setProperty('--dual-ms', `${animateMs}ms`);
  const parts = new Map(cards.map((c) => {
    const card = document.createElement('section'); card.className = 'dcard'; card.dataset.card = c.id;
    const title = document.createElement('div'); title.className = 'dtitle'; title.textContent = c.title;
    const mini = document.createElement('div'); mini.className = 'dmini';
    const body = document.createElement('div'); body.className = 'dbody';
    card.append(title, mini, body); root.append(card);
    // A click anywhere on the narrow card swaps, and never reaches a ticket or button inside it.
    card.addEventListener('click', (ev) => { if (focused === c.id) return undefined; ev.stopPropagation(); ev.preventDefault?.(); return focus(c.id); }, true);
    card.addEventListener('keydown', (ev) => {
      if (focused === c.id || ev.target !== card || (ev.key !== 'Enter' && ev.key !== ' ')) return;
      ev.preventDefault?.(); return focus(c.id).then((moved) => { if (moved) card.focus?.(); });
    });
    return [c.id, { card, mini, body, def: c }];
  }));

  function paint() {
    for (const [id, p] of parts) {
      const narrow = id !== focused;
      p.card.classList.toggle('narrow', narrow);
      p.card.style.setProperty('--share', String(narrow ? split.narrow : split.focused));
      if (narrow) { p.card.setAttribute('role', 'button'); p.card.setAttribute('tabindex', '0'); p.card.setAttribute('aria-label', `Show ${p.def.title}`); p.body.setAttribute('inert', ''); }
      else { p.card.removeAttribute('role'); p.card.removeAttribute('aria-label'); p.card.setAttribute('tabindex', '-1'); p.body.removeAttribute('inert'); }
    }
    // T-0043: the page's header (its Filters button) reads which card is in front from the root, told on every swap.
    root.dataset.front = focused;
    if (typeof Event === 'function') root.dispatchEvent?.(new Event('dual:front'));
  }
  const narrowId = () => ids.find((id) => id !== focused);
  const drawMini = () => { if (!mini) return; const p = parts.get(narrowId()); if (p) p.def.mini(p.mini); };
  const drawFocused = () => { const p = parts.get(focused); p.def.render(p.body, { narrow: false }); };

  // A panel never outlives its card going narrow; one that will not close (unsaved edits kept) keeps the swap from happening.
  async function focus(id) {
    if (!parts.has(id) || id === focused) return id === focused;
    const open = panels.get(focused);
    const shut = await Promise.all([...open].map((el) => (overlay ? overlay.close(el) : true)));
    if (shut.includes(false)) return false;
    open.clear();
    focused = id; paint(); drawFocused(); drawMini();
    try { storage?.setItem(key(), id); } catch {}
    onFocus?.(id); // T-0112
    return true;
  }
  const swap = () => focus(nextFocus({ focused, ids }));
  const panelOpen = () => [...panels.values()].some((s) => [...s].some((el) => overlay?.isOpen(el)));

  const onKey = (ev) => {
    if (ev.key !== '[' && ev.key !== ']') return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey || typing(ev.target) || panelOpen() || busy()) return;
    ev.preventDefault?.(); swap();
  };
  if (keys) document.addEventListener('keydown', onKey);
  const cancel = mini ? schedule(() => drawMini(), refreshMs) : () => {};

  paint(); drawFocused(); drawMini();
  onFocus?.(focused); // T-0112

  return {
    focused: () => focused,
    focus,
    swap,
    panelOpen,
    // Redraw both now (the page's own live update): the focused card in full, the narrow one as its mini view.
    refresh: () => { drawFocused(); drawMini(); },
    // A side panel or quick look inside a card: it lives in that card, and outside click or Esc closes it.
    // Opening one on the narrow card focuses that card first; the panel element is moved into the card.
    async openPanel(cardId, el, { close, beforeClose = null, anchor = null } = {}) {
      if (!overlay) throw new Error('dual.js needs the overlay helper: load overlay.js before it');
      const set = panels.get(cardId); if (!set) throw new Error(`no card ${cardId}`);
      if (!(await focus(cardId))) return false;
      parts.get(cardId).card.append(el);
      set.add(el);
      overlay.open(el, { close: () => { set.delete(el); close?.(); }, beforeClose, anchor });
      return true;
    },
    body: (cardId) => parts.get(cardId)?.body,
    destroy() { cancel(); for (const s of panels.values()) { for (const el of s) overlay?.forget(el); s.clear(); } document.removeEventListener('keydown', onKey); for (const p of parts.values()) p.card.remove(); root.classList.remove('dual'); },
  };
}
