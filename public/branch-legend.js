// Delta 2026-12-22 (T-0208 round 3): the legend of the marks, inside the dial area. Owner 12-22: "move the legends insize the graph are".
// An overlay in the lower left corner of the element it is put in. It never zooms or pans, and no press, click or wheel on it reaches the dial.

const ROW = 18; const HEAD = 24; const PAD = 4; const LINE = 1; // px, the same numbers as in branch-legend.css
const COLUMN = 112; const SMALL = 76; const AWAY = 12;

// The columns for so many marks: two, or three when two would be higher than 7 lines.
const columnsFor = (count) => (count > 14 ? 3 : 2); const wideOf = (count) => columnsFor(count) * COLUMN + 8;

// The place it takes in a dial area of width x height, in px from the area's upper left corner.
export function legendBox({ width = 0, height = 0, count = 7, folded = false } = {}) {
  const w = folded ? SMALL : wideOf(count); const h = HEAD + 2 * LINE + (folded ? 0 : Math.ceil(count / columnsFor(count)) * ROW + PAD);
  const top = height - AWAY - h; return { left: Math.min(AWAY, width), top, right: AWAY + w, bottom: top + h, width: w, height: h };
}

// mark(tone) gives the page's own mark. onFold(folded) comes only from a press by the person; el.fold(on) is the page's own and says nothing.
export function drawLegend({ folded = false } = {}, { document = globalThis.document, mark, items = [], onFold = () => {} } = {}) {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const box = el('div', 'brlegend'); const button = el('button', 'brlegendbtn', 'Legend'); const list = el('div', 'brlegendlist');
  button.setAttribute('type', 'button'); list.id = 'brlegendlist'; button.setAttribute('aria-controls', list.id);
  const columns = columnsFor(items.length); list.style.setProperty('--rows', String(Math.ceil(items.length / columns))); list.style.setProperty('--cols', String(columns)); box.style.setProperty('--wide', `${wideOf(items.length)}px`);
  for (const [tone, word] of items) { const key = el('span', 'brkey'); const seat = el('span', 'brkeymark'); seat.append(mark(tone)); key.append(seat, el('span', '', word)); list.append(key); }
  box.append(button, list);
  let shut = null;
  const fold = (on) => { shut = Boolean(on); box.dataset.folded = String(shut); list.hidden = shut; button.setAttribute('aria-expanded', String(!shut)); };
  fold(folded);
  button.addEventListener('click', () => { fold(!shut); onFold(shut); });
  // A press on the words that is let go over the dial is not a click on the dial: the legend keeps the pointer.
  list.addEventListener('pointerdown', (ev) => { try { list.setPointerCapture?.(ev.pointerId); } catch { /* the pointer is gone */ } });
  // pointerup goes on: a pan that ends over the legend must end.
  for (const type of ['pointerdown', 'click', 'dblclick']) box.addEventListener(type, (ev) => ev.stopPropagation());
  box.addEventListener('wheel', (ev) => { ev.stopPropagation(); ev.preventDefault(); }, { passive: false });
  box.fold = fold; return box;
}
