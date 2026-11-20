// One rule for every overlay on the board (side panel, quick look, status menu, filter popups):
// a mousedown outside it closes it, just as Esc does, and a mousedown inside never does.
// Overlays stack: Esc closes the top one; a mousedown closes every open overlay it falls outside of,
// from the top down, and stops at the first one it is inside. beforeClose may save edits or ask first;
// when it answers false the overlay stays open.
(function (root) {
  const stack = []; // { el, close, beforeClose, anchor }
  const inside = (o, target) => Boolean(target) && (o.el.contains(target) || Boolean(o.anchor && o.anchor.contains(target)));
  async function shut(o) {
    if (o.beforeClose && !(await o.beforeClose())) return false;
    const i = stack.indexOf(o); if (i < 0) return true; stack.splice(i, 1); o.close(); return true;
  }
  const api = {
    open(el, { close, beforeClose = null, anchor = null }) { api.forget(el); stack.push({ el, close, beforeClose, anchor }); },
    close: (el) => { const o = stack.find((x) => x.el === el); return o ? shut(o) : Promise.resolve(true); },
    forget: (el) => { const i = stack.findIndex((x) => x.el === el); if (i >= 0) stack.splice(i, 1); }, // closed by its own code
    isOpen: (el) => stack.some((x) => x.el === el),
  };
  root.document.addEventListener('mousedown', async (ev) => {
    for (const o of [...stack].reverse()) { if (inside(o, ev.target)) break; if (!(await shut(o))) break; }
  }, true);
  root.document.addEventListener('keydown', async (ev) => { if (ev.key === 'Escape' && stack.length) { ev.preventDefault?.(); await shut(stack.at(-1)); } });
  root.DeskOverlay = api;
})(globalThis);
