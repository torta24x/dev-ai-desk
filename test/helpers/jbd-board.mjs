// A Board on made-up boxes, for JBD-T5 (T-0396). No test in here. Seven columns of cards, each a node of test/helpers/bab-dom.mjs with a box and a spy.
// reads: every getBoundingClientRect call, by key. anims: every animate call. A draw is redraw(layout): new nodes, as the page's render() makes them.
import { browserPage } from './bab-dom.mjs';

export const STATUSES = ['inbox', 'ready', 'building', 'paused', 'review', 'waiting_owner', 'done'];
export const CARD = { w: 234, h: 100, gap: 12 };
export const WINDOW = { left: 0, top: 40, width: 1920, height: 960 }; // the scroller: .dbody
export const boxAt = (col, row, scroll = 0) => ({ left: 20 + col * 250, top: 80 + row * (CARD.h + CARD.gap) - scroll, width: CARD.w, height: CARD.h });

export function makeBoard({ win: more = {}, reduced = false, animate = true, hidden = false, noWindow = false, zero = false, scroll = 0 } = {}) {
  const b = browserPage({ width: 1920, height: 1080 }); const { doc } = b; const reads = { n: 0, keys: [] }; const anims = []; let cancels = 0; const sets = { scrollTop: 0, classes: 0 };
  const spy = (n, box, key) => {
    Object.defineProperty(n, 'getBoundingClientRect', { configurable: true, value: () => { reads.n++; if (key) reads.keys.push(key); const r = zero ? { left: 0, top: 0, width: 0, height: 0 } : box(); return { ...r, x: r.left, y: r.top, right: r.left + r.width, bottom: r.top + r.height }; } });
    if (animate) Object.defineProperty(n, 'animate', { configurable: true, writable: true, value: (keyframes, options) => { const a = { el: n, key, keyframes, options, canceled: 0, finished: new Promise(() => {}), cancel() { a.canceled++; cancels++; } }; anims.push(a); return a; } });
  };
  const scroller = doc.createElement('div'); scroller.className = 'dbody'; spy(scroller, () => ({ ...WINDOW }), null); Object.defineProperty(scroller, 'scrollTop', { configurable: true, get: () => 0, set() { sets.scrollTop++; } });
  const board = doc.createElement('div'); board.setAttribute('id', 'board'); board.className = 'board'; spy(board, () => ({ left: 0, top: 80, width: 1920, height: 3000 }), null); scroller.append(board); doc.body.append(scroller);
  const where = new Map(); // key -> { box }
  const redraw = (layout) => { // layout: { status: [keys] }
    where.clear(); const cols = STATUSES.map((s, c) => { const col = doc.createElement('section'); col.className = 'col'; col.dataset.status = s;
      for (const [r, key] of (layout[s] ?? []).entries()) { const n = doc.createElement('div'); n.className = 'card'; n.dataset.key = key; const box = boxAt(c, r, scroll); spy(n, () => box, key); where.set(key, { box, n }); col.append(n); } return col; });
    board.replaceChildren(...cols); return where;
  };
  const nextOf = (layout) => new Map(Object.entries(layout).flatMap(([s, keys]) => keys.map((k) => [k, s])));
  doc.hidden = hidden; doc.visibilityState = hidden ? 'hidden' : 'visible';
  const win = { innerWidth: 1920, innerHeight: 1080, ...(noWindow ? {} : { matchMedia: (q) => ({ matches: reduced && /reduce/.test(q), addEventListener() {}, removeEventListener() {} }) }), ...(animate ? { Element: { prototype: { animate() {} } } } : { Element: { prototype: {} } }), ...more };
  return { b, doc, win, board, scroller, reads, anims, redraw, nextOf, sets, get cancels() { return cancels; }, where, opened: () => anims.map((a) => a.key) };
}
// numbers of the first translate in a transform text
export const shift = (kf) => { const m = String(kf?.transform ?? '').match(/translate(?:3d)?\(\s*(-?[\d.]+)(?:px)?\s*,\s*(-?[\d.]+)(?:px)?/); return m ? [Number(m[1]), Number(m[2])] : null; };
