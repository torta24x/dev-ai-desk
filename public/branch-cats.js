// Delta 2026-12-22 (T-0208 round 3): the category chips of the Branches page, right after the project tags. Owner 12-22: "make category".
// They are the legend of the dial too: mark, colour, word, count. Drawing and gestures only: the page keeps the choice and draws the row again.
import { catColour, kindMark, KINDS } from './branch-dial.js';

export const KIND_WORDS = Object.freeze({ feature: 'Feature', fix: 'Bug fix', ci: 'CI or tests', docs: 'Docs or prune', design: 'Design or UI', other: 'Other' });

// view: { counts: { feature: 3, ... }, chosen: a category id or null for All, colour(kind): the css variable of its tint ; default --bc-<kind>, the colour of the wedge }.
// total: the number on All, when it is not the sum. opts: { document, onPick(idOrNull) }. A category without a branch is left out, unless it is the chosen one.
export function drawCats({ counts = {}, total = null, chosen = null, colour = catColour }, opts = {}) {
  const document = opts.document ?? globalThis.document;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const of = (kind) => Number(counts?.[kind]) || 0; const on = KINDS.includes(chosen) ? chosen : null;
  const row = el('div', 'brcats'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Category');
  const chips = [null, ...KINDS.filter((k) => of(k) || k === on)].map((kind) => {
    const n = kind ? of(kind) : total ?? KINDS.reduce((sum, k) => sum + of(k), 0); const word = kind ? KIND_WORDS[kind] : 'All';
    const b = el('button', 'brcat'); b.setAttribute('type', 'button'); b.dataset.key = kind ? `k:${kind}` : 'k'; b.dataset.cat = kind ?? '';
    b.setAttribute('aria-pressed', String(kind === on)); b.setAttribute('aria-label', `${kind ? word : 'All categories'}, ${n} ${n === 1 ? 'branch' : 'branches'}`);
    if (kind) b.append(kindMark(document, kind, colour(kind)));
    b.append(el('span', 'brcatname', word), ' ', el('span', 'brcatcount', String(n)));
    b.addEventListener('click', () => opts.onPick?.(kind === on ? null : kind));
    row.append(b); return b;
  });

  // One tab stop for the row; the arrows go round.
  const stopAt = (chip) => { for (const b of chips) b.setAttribute('tabindex', b === chip ? '0' : '-1'); };
  const chipOf = (ev) => chips.find((b) => b.contains(ev.target));
  stopAt(chips.find((b) => b.dataset.cat === (on ?? '')));
  row.addEventListener('focusin', (ev) => { const b = chipOf(ev); if (b) stopAt(b); });
  row.addEventListener('keydown', (ev) => {
    const step = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0; const b = chipOf(ev);
    if (!step || !b || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    ev.preventDefault(); const to = chips[(chips.indexOf(b) + step + chips.length) % chips.length]; stopAt(to); to.focus();
  });
  return row;
}
