// Delta 2026-12-22 (T-0208 round 3): the legend of the marks, inside the dial area. Owner 12-22: "move the legends insize the graph are".
// Delta 2026-12-24 (T-0235): the words and the marks of the runs (local proof and CI), one form for the legend, the hover card and the window. Owner 12-24: "whatever iteration happened, we should show it in detail there".
// An overlay in the lower left corner of the element it is put in. It never zooms or pans, and no press, click or wheel on it reaches the dial.

// A run: a Run of GET /api/branches (row.runs) or of the events answer. Its result is never told by colour alone.
export const RUN_WORDS = Object.freeze({ passed: 'passed', failed: 'failed', running: 'running', partial: 'partial', stopped: 'stopped', unread: 'not read' });
export const RUN_NAMES = Object.freeze({ proof: 'Local proof', ci: 'GitHub CI' });
export const SHAPE_WORDS = Object.freeze({ passed: 'run passed', failed: 'run failed', running: 'run goes on', partial: 'run incomplete', stopped: 'run stopped', unread: 'run not read', norun: 'no run found', off: 'CI off', fold: 'older runs' }); // what the legend says of a data-shape
const SILENT = 15 * 60_000; const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; const two = (n) => String(n).padStart(2, '0');
export const runTime = (at) => { if (!Number.isFinite(at)) return ''; const d = new Date(at); return `${d.getDate()} ${MONTH[d.getMonth()]} ${two(d.getHours())}:${two(d.getMinutes())}`; };
// A proof that runs carries the last change of its files: after 15 min of silence the word says so. A stop that was only guessed says that too.
export function runWord(run, now = null) {
  const word = Object.hasOwn(RUN_WORDS, run.result ?? '') ? RUN_WORDS[run.result] : 'not read';
  if (run.kind === 'proof' && run.result === 'running' && now != null && Number.isFinite(run.at) && now - run.at >= SILENT) { const m = Math.floor((now - run.at) / 60_000); return `${word}, no news for ${m < 120 ? `${m} min` : `${Math.floor(m / 60)} h`}`; }
  return run.result === 'stopped' && run.parts?.some((p) => p.guessed && p.from == null) ? `${word} (no news for 3 h)` : word;
}
// The one line of a run. missing: only the events answer knows it.
export function runTitle(run, now = null) {
  const gone = run.missing?.length ?? 0; const head = run.kind === 'ci' ? `CI attempt ${run.n ?? 1} of ${run.of ?? 1}` : 'Local proof';
  return [`${head}: ${runWord(run, now)}`, runTime(run.at), gone ? `missing ${gone} part${gone === 1 ? '' : 's'}` : '', run.head === false ? `older commit ${run.sha8}` : ''].filter(Boolean).join(', ');
}
// How many runs of one kind a row has, and how many failed: those it carries and those it only counts. list: more of them, from the events answer.
export function runCount(row, kind, list = []) {
  const own = row?.runs?.[kind] ?? []; const bad = (l) => l.filter((r) => r.result === 'failed').length; const n = own.length + (row?.runs?.more?.[kind] ?? 0);
  return list.length >= n ? { n: list.length, failed: bad(list) } : { n, failed: Math.max(bad(list), bad(own) + (row?.runs?.moreBad?.[kind] ?? 0)) };
}
export const countWords = ({ n, failed }) => `${n} run${n === 1 ? '' : 's'}, ${failed} failed`;
export const foldTitle = (kind, count) => `${RUN_NAMES[kind]}: ${countWords(count)}. Open the list.`; // of a mark that stands for many runs: one line can have two of them, so it names its stage
// The mark of a run as a picture of its own, the same outlines as on the circle.
export function runMark(document, shape) {
  const make = (tag, attrs) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; }; const ring = (r, cls = 'brro') => make('circle', { class: cls, r });
  const parts = { passed: () => [ring(5, 'brrf')], failed: () => [make('rect', { class: 'brrf', x: -4.5, y: -4.5, width: 9, height: 9, rx: 1 })], running: () => [ring(5, 'brrf'), ring(2, 'brrc')], partial: () => [make('path', { class: 'brro', d: 'M0 -5.5L5.5 0L0 5.5L-5.5 0Z' })],
    stopped: () => [make('path', { class: 'brro', d: 'M-4 -4L4 4M4 -4L-4 4' })], norun: () => [ring(5), make('path', { class: 'brro', d: 'M-3.5 3.5L3.5 -3.5' })], off: () => [ring(5), make('path', { class: 'brro', d: 'M-3 0L3 0' })], /* T-0276: CI cannot run: a level bar, not the diagonal of "none found" */ fold: () => [ring(5.5), ring(2.5)], unread: () => { const q = make('text', { class: 'brrq', y: 3, 'text-anchor': 'middle' }); q.textContent = '?'; return [ring(5.5), q]; } };
  const own = Object.hasOwn(parts, shape ?? '') ? shape : 'unread'; const s = make('svg', { class: 'brrun', viewBox: '-7 -7 14 14', 'aria-hidden': 'true' }); s.dataset.mark = own; s.append(...parts[own]()); return s;
}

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
  for (const [tone, word, , title] of items) { const key = el('span', 'brkey'); if (title) key.title = title; const seat = el('span', 'brkeymark'); seat.append(mark(tone)); const text = el('span', 'brkeyword'); const m = /^(from .*?)( \d+)$/.exec(word); if (m) { text.append(el('span', 'brkeycut', m[1]), el('span', 'brkeynum', m[2])); } else if (/^from /.test(word)) text.append(el('span', 'brkeycut', word)); else text.textContent = word; // T-0392: the number of a source stays outside the part that is cut
    key.append(seat, text); list.append(key); }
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
