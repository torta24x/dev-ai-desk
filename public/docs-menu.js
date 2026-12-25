// Δ 2026-12-25 (T-0251): the menu of a box on the Docs map (right click, menu key). It draws one short list and knows nothing of the map.
//   openMenu({ document, host, at: { x, y }, items: [{ id, text, act }], overlay, onClose, back }) -> { el, close }, or null with no items
// at = the pointer in the window. overlay = the raw DeskOverlay: a press outside shuts the menu, and Esc shuts it before the panel.
// One menu at a time. No key of it reaches the page. It shuts first, gives the focus back, and only then does the picked thing. Every text goes in as text.

let last = null; // the open menu

export function openMenu({ document, host, at, items, overlay = null, onClose = () => {}, back = null }) {
  last?.close(); if (!items.length) return null;
  const home = back ?? document.activeElement; const el = document.createElement('div'); el.className = 'docs-menu'; el.dataset.testid = 'docs-menu'; el.setAttribute('role', 'menu');
  let open = true; const me = { el, close };
  function shut() { if (!open) return; open = false; if (last === me) last = null; el.remove(); home?.focus?.({ preventScroll: true }); onClose(); }
  function close() { overlay?.forget(el); shut(); }
  const pick = (item) => { if (!open) return; close(); item.act?.(); };
  const rows = items.map((item) => {
    const b = document.createElement('button'); b.className = 'docs-menu-item'; b.dataset.testid = 'docs-menu-item'; b.dataset.id = item.id; b.textContent = item.text;
    b.setAttribute('type', 'button'); b.setAttribute('role', 'menuitem'); b.setAttribute('tabindex', '-1'); b.addEventListener('click', () => pick(item)); return b;
  });
  el.append(...rows);
  el.addEventListener('keydown', (ev) => {
    ev.stopPropagation(); if (!open) return; const i = rows.indexOf(document.activeElement), n = rows.length;
    if (ev.key === 'ArrowDown') rows[(i + 1) % n].focus(); else if (ev.key === 'ArrowUp') rows[(i <= 0 ? n : i) - 1].focus();
    else if (ev.key === 'Enter' && i >= 0) pick(items[i]); else if (ev.key === 'Escape' || ev.key === 'Tab') close(); else return;
    ev.preventDefault();
  });
  host.append(el);
  const view = document.defaultView, box = el.getBoundingClientRect(); const inside = (x, size, room) => `${Math.max(0, Math.min(x, (room ?? Infinity) - size))}px`;
  el.style.setProperty('left', inside(at.x, box.width, view?.innerWidth)); el.style.setProperty('top', inside(at.y, box.height, view?.innerHeight));
  overlay?.open(el, { close: shut }); last = me; rows[0].focus({ preventScroll: true }); return me;
}

const WORDS = { open: 'Open', copy: 'Copy path', only: 'Only this folder' };
const MENU = { file: ['open', 'copy', 'only'], folder: ['open', 'only'] };
export const itemsFor = (type, acts) => (MENU[type] ?? []).map((id) => ({ id, text: WORDS[id], act: acts[id] }));

// path = the path of the map row: below its home, masked. It goes to the clipboard and nowhere else.
export async function copyPath(clipboard, path) { try { await clipboard.writeText(path); return 'Path copied'; } catch { return 'Copy was refused'; } }
