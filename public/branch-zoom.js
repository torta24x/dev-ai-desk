// Delta 2026-12-22 (T-0208 round 3): zoom and pan for the dial of the Branches page. Owner 12-22: "make graph zoom ina dn out and pan".
// It moves one drawn box inside a view that does not scroll; it knows the box only by its size and by data-cx, data-cy (main)
// and data-r (the circle). branches.js draws the box and says when; the wheel, the pointer, the keys and the buttons end here.
// Delta 2026-12-23 (T-0208, 3D view): a box with data-top is read like a page: it starts at 100% at its top left corner, ends at its edges and keeps its
// place from there. With data-wheel="pan" the wheel scrolls it (Shift: across), Ctrl and the wheel zoom, and PageUp, PageDown, Home and End work. The dial has neither.

const MIN = 0.3; const MAX = 4; const STEP = 1.25; // one press of a button or a key
const PRESS = 4; // px a press may move and still be a click
const FIRST = 0.92; // the first view is never smaller: the names stay readable, the rest is a pan away
const CLICK = 100; // ms: the click that ends a drag comes at once
const REST = 220; // ms after the last movement, longer than the eased step in branch-zoom.css
const EDGE = 16; const FOOT = 48; // px that stay free round a revealed name; the buttons stand at the foot

// onMove(why): 'zoom', 'pan' or 'reveal' at each movement, 'end' when the picture stands still again.
// covered(): px on the right that another window hides. takes(ev): a key that the page answers itself, so nothing happens here.
export function attachZoom(view, { document = globalThis.document, win = globalThis, onMove = () => {}, covered = () => 0, takes = () => false } = {}) {
  const later = (f, ms) => { const t = (win?.setTimeout ?? globalThis.setTimeout).call(win ?? globalThis, f, ms); t?.unref?.(); return t; };
  const cancel = (t) => { if (t != null) (win?.clearTimeout ?? globalThis.clearTimeout).call(win ?? globalThis, t); };
  // The space is what no window hides.
  let box = null; let key = null; let w = 0; let h = 0; let cx = 0; let cy = 0; let r = 0; // the drawing, in its own px
  let k = 1; let x = 0; let y = 0; let vw = 0; let vh = 0; // on screen = x + own px * k; the space at the last look
  let mode = 'first'; // 'first' or 'fit' is found again for another space; 'own' is the reader's
  let timer = null; let lost = null; const held = new Map(); let drag = false; let swallow = false;

  const el = (tag, cls) => { const n = document.createElement(tag); n.className = cls; return n; };
  const name = (b, label) => { b.title = label; b.setAttribute('aria-label', label); };
  const button = (does, text, label, act) => { const b = el('button', 'brzoombtn'); b.setAttribute('type', 'button'); b.dataset.zoom = does; b.textContent = text; name(b, label); b.addEventListener('click', act); return b; };
  const controls = el('div', 'brzoom'); controls.setAttribute('role', 'group'); controls.setAttribute('aria-label', 'Zoom'); controls.hidden = true;
  const says = button('one', '100%', 'Zoom 100%', () => step(1 / k));
  const out = button('out', '-', 'Zoom out', () => step(1 / STEP)); const into = button('in', '+', 'Zoom in', () => step(STEP)); const fit = button('fit', 'Fit', 'Show the whole circle', () => reset(true)); controls.append(out, says, into, fit);
  const page = () => box?.dataset.top === '1'; const pans = () => box?.dataset.wheel === 'pan';
  view.classList.add('brzview'); if (!view.hasAttribute('tabindex')) view.setAttribute('tabindex', '-1'); view.append(controls);

  const look = () => { const b = view.getBoundingClientRect(); vw = (view.clientWidth || b.width) - covered(); vh = view.clientHeight || b.height; return [b.left + (view.clientLeft || 0), b.top + (view.clientTop || 0)]; };
  const whole = () => Math.min(1, vw / w, vh / h); const least = () => Math.min(MIN, whole());
  // The middle of the view never leaves the drawing: each name can come to the middle and the circle is never lost.
  // One with data-top ends at its edges, like a page; its last row can stand above the buttons.
  const paint = () => {
    if (page()) { x = w * k > vw ? Math.min(0, Math.max(vw - w * k, x)) : k < 1 ? (vw - w * k) / 2 : 0; y = Math.min(0, Math.max(Math.min(0, vh - FOOT - h * k), y)); }
    else { x = Math.min(vw / 2, Math.max(vw / 2 - w * k, x)); y = Math.min(vh / 2, Math.max(vh / 2 - h * k, y)); }
    const p = (v) => (k === 1 ? Math.round(v) : Math.round(v * 100) / 100); // whole px at 100%: sharp names
    box.style.setProperty('transform', `translate(${p(x)}px, ${p(y)}px) scale(${k})`);
    const now = `${Math.round(k * 100)}%`; if (says.textContent !== now) { says.textContent = now; says.title = now === '100%' ? 'Zoom 100%' : `Zoom ${now}, press for 100%`; says.setAttribute('aria-label', says.title); }
  };
  const centre = (px, py) => { x = vw / 2 - px * k; y = vh / 2 - py * k; };
  const all = () => { k = whole(); centre(w / 2, h / 2); };
  const first = () => { if (page()) { k = 1; x = 0; y = 0; } else if (box.dataset.fit || whole() >= FIRST) all(); else { k = FIRST; centre(cx, cy); } };
  const ease = (on) => { if (on) view.dataset.ease = '1'; else delete view.dataset.ease; };
  const rest = () => { timer = null; delete view.dataset.moving; ease(false); onMove('end'); };
  const moved = (why, eased, marks = true) => { ease(eased); if (marks) view.dataset.moving = '1'; paint(); // marks false: no data-moving, so what moves inside the picture goes on
    cancel(timer); timer = later(rest, REST); onMove(why); };
  const scaleTo = (to, px, py) => { const next = Math.min(MAX, Math.max(least(), to)); x = px - (px - x) * next / k; y = py - (py - y) * next / k; k = next; mode = 'own'; };

  // px, py: a place on the page, as in clientX and clientY; without them the middle of the view.
  const by = (factor, px, py, eased = false) => { if (!box || !(factor > 0)) return; const [left, top] = look(); const was = [k, x, y].join(); scaleTo(k * factor, px == null ? vw / 2 : px - left, py == null ? vh / 2 : py - top); if ([k, x, y].join() !== was) moved('zoom', eased); };
  const step = (factor) => by(factor, null, null, true);
  function reset(eased = false) { if (!box) return; look(); mode = 'fit'; all(); moved('zoom', eased); }

  // The new drawing takes the place of the old one. Same key: the zoom and what stood in the middle stay, measured from main and
  // in circle sizes, so a circle drawn smaller for a smaller space still shows the same branches. null: nothing to show.
  // data-fit on the box: it was drawn to stand whole in the view at this scale, so it does at first and in each other space until the reader moves it.
  const place = (next, { key: called = null } = {}) => {
    const same = box && called === key; const corner = same && page() && next?.dataset.top === '1' && mode !== 'fit'; const mid = same && !corner && mode === 'own' ? [(vw / 2 - x) / k - cx, (vh / 2 - y) / k - cy, r] : null;
    if (box && box !== next) box.remove(); box = next ?? null; controls.hidden = !box; if (!box) { key = null; return; }
    if (box.parentNode !== view) view.insertBefore(box, controls); box.classList.add('brzbox'); ease(false); key = called; look();
    const px = (p) => parseFloat(box.style.getPropertyValue(p)) || 1; w = px('width'); h = px('height'); const num = (v, or) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : or); cx = num(box.dataset.cx, w / 2); cy = num(box.dataset.cy, h / 2); r = num(box.dataset.r, 0);
    name(fit, page() ? 'Show the whole yard' : 'Show the whole circle'); name(into, pans() ? 'Zoom in, or Ctrl and the wheel' : 'Zoom in'); name(out, pans() ? 'Zoom out, or Ctrl and the wheel' : 'Zoom out');
    if (corner) k = Math.max(least(), k); // x and y stay: what is at the top stays at the top
    else if (mid) { const grown = mid[2] > 0 && r > 0 ? r / mid[2] : 1; k = Math.max(least(), k); centre(cx + mid[0] * grown, cy + mid[1] * grown); }
    else if (same && mode === 'fit') all(); else { mode = 'first'; first(); }
    paint();
  };
  // The least movement that brings a part into view. True when the picture moved. An eased step ends first, so what is measured holds.
  const reveal = (part, eased = true) => {
    if (!box || !part || !box.contains(part)) return false; ease(false); const [left, top] = look(); const p = part.getBoundingClientRect(); const c = controls.getBoundingClientRect();
    const under = c.width > 0 && p.left < c.right && p.left + p.width > c.left && p.top < c.bottom && p.top + p.height > c.top;
    if (!under && p.left >= left && p.left + p.width <= left + vw && p.top >= top && p.top + p.height <= top + vh) return false; // all of it is in view
    const shift = (from, size, room, foot) => (size > room - EDGE - foot ? (from < room - EDGE && from + size > EDGE ? 0 : EDGE - from) : from < EDGE ? EDGE - from : from + size > room - foot ? room - foot - from - size : 0);
    const dx = shift(p.left - left, p.width, vw, EDGE); const dy = shift(p.top - top, p.height, vh, FOOT);
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return false;
    x += dx; y += dy; moved('reveal', eased); return true; // the page moved it, not the reader: a first view or a fit is found again
  };

  // A part to the top of the view, without a movement on the way: the page went there for the reader.
  const top = (part) => { if (!box || !part || !box.contains(part)) return; ease(false); const [, from] = look(); y += EDGE - (part.getBoundingClientRect().top - from); mode = 'own'; paint(); };

  // Is all of a part in view, once an eased step has ended? Measured from the drawing, which may still be on its way.
  const sees = (part) => { if (!box || !part || !box.contains(part)) return false; look(); const p = part.getBoundingClientRect(); const b = box.getBoundingClientRect(); const at = p.top - b.top + y; return at >= 0 && at + p.height <= vh; };

  // Pointer. A press becomes a drag after 4 px; only then the view takes the pointer, so a click still reaches its branch.
  const inside = (ev) => controls.contains(ev.target);
  const pair = () => { const [a, b] = [...held.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) }; };
  const grab = () => { drag = true; view.dataset.drag = '1'; for (const id of held.keys()) { try { view.setPointerCapture?.(id); } catch { /* the pointer is gone */ } } };
  const down = (ev) => {
    if (held.size === 0) { swallow = false; drag = false; } if (!box || ev.button || held.size > 1 || inside(ev)) return;
    held.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY }); if (held.size === 2) grab();
  };
  const drop = (id) => { if (!held.delete(id) || held.size) return; delete view.dataset.drag; if (drag) { drag = false; swallow = true; cancel(lost); lost = later(() => { lost = null; swallow = false; }, CLICK); } };
  const move = (ev) => {
    const p = held.get(ev.pointerId); if (!p || !box) return; if (ev.buttons === 0) { drop(ev.pointerId); return; } // let go outside the page
    if (!drag && Math.hypot(ev.clientX - p.x0, ev.clientY - p.y0) < PRESS) return; if (!drag) grab();
    if (held.size === 2) { const a = pair(); p.x = ev.clientX; p.y = ev.clientY; const b = pair(); const [left, top] = look(); scaleTo(k * b.d / a.d, a.x - left, a.y - top); x += b.x - a.x; y += b.y - a.y; moved('zoom', false); return; }
    x += ev.clientX - p.x; y += ev.clientY - p.y; p.x = ev.clientX; p.y = ev.clientY; mode = 'own'; moved('pan', false);
  };
  const up = (ev) => drop(ev.pointerId);
  const click = (ev) => { if (!swallow) return; swallow = false; ev.stopPropagation(); ev.preventDefault(); };
  const scroll = (dx, dy, eased = false) => { look(); const was = [x, y].join(); x -= dx; y -= dy; paint(); if ([x, y].join() === was) return; mode = 'own'; moved('pan', eased, false); };
  const wheel = (ev) => {
    if (!box) return; ev.preventDefault(); const px = ev.deltaMode === 1 ? 33 : ev.deltaMode === 2 ? 400 : 1; // lines and pages in px
    if (pans() && !ev.ctrlKey) { const [dx, dy] = [(ev.deltaX || 0) * px, (ev.deltaY || 0) * px]; if (ev.shiftKey) scroll(dx + dy, 0); else scroll(dx, dy); return; }
    if (!ev.deltaY) return; const d = ev.deltaY * px;
    by(Math.exp(-Math.max(-240, Math.min(240, d)) * (ev.ctrlKey ? 0.01 : 0.0018)), ev.clientX, ev.clientY); // ctrlKey: two fingers on a touchpad, small steps
  };
  const keys = (ev) => {
    if (!box || ev.ctrlKey || ev.metaKey || ev.altKey || takes(ev)) return; const act = { '+': () => step(STEP), '=': () => step(STEP), '-': () => step(1 / STEP), _: () => step(1 / STEP), 0: () => reset(true),
      ...(pans() ? { PageDown: () => scroll(0, 0.9 * vh, true), PageUp: () => scroll(0, -0.9 * vh, true), Home: () => scroll(0, -Infinity, true), End: () => scroll(0, Infinity, true) } : {}) }[ev.key];
    if (act) { ev.preventDefault(); act(); }
  };
  const heard = [['wheel', wheel, { passive: false }], ['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['lostpointercapture', up], ['click', click, true], ['keydown', keys]];
  for (const [type, f, how] of heard) view.addEventListener(type, f, how);

  return {
    controls, place, reveal, top, sees, reset: () => reset(), by: (factor, px, py) => by(factor, px, py), scale: () => k, first: () => mode !== 'own', // first: the reader has not moved it
    destroy() { for (const [type, f, how] of heard) view.removeEventListener(type, f, how); cancel(timer); cancel(lost); timer = null; lost = null; held.clear(); controls.remove(); view.classList.remove('brzview'); for (const d of ['ease', 'moving', 'drag']) delete view.dataset[d]; },
  };
}
