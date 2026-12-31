// Δ 2026-12-31 (T-0213): reads Claude's input box from "capture-pane -e": grey text (the hint) is not a draft.
// Imports nothing from src, so sessions.mjs and chat-pane.mjs can both use it.
// A screen of "capture-pane -e" as plain text plus one mark per character: dim = grey, the way Claude draws its hint in an
// empty box. Only colour codes (SGR) are understood; odd = there was something else, so what is grey is not known.
export function readScreen(raw) {
  let text = '', dim = false, odd = false; const grey = [];
  for (let i = 0; i < raw.length;) {
    const c = raw[i];
    if (c !== '\x1b' && (c >= ' ' || c === '\n')) { text += c; grey.push(dim); i++; continue; }
    const m = c === '\x1b' ? /^\x1b\[([0-9;:?<=>]*)([@-~])/.exec(raw.slice(i, i + 80)) : null;
    if (!m) { odd = true; i++; continue; }
    i += m[0].length; if (m[2] !== 'm' || !/^[0-9;]*$/.test(m[1])) { odd = true; continue; }
    const codes = m[1].split(';').map(Number);
    for (let k = 0; k < codes.length; k++) {
      const n = codes[k];
      if (n === 0 || n === 22) dim = false; else if (n === 2) dim = true;
      else if (n === 38 || n === 48) { const more = { 5: 2, 2: 4 }[codes[k + 1]]; if (!more || k + more >= codes.length) { odd = true; break; } k += more; } // a colour's own numbers are no codes
      else if (!(n <= 9 || (n >= 21 && n <= 29) || (n >= 30 && n <= 49) || n === 53 || n === 55 || (n >= 90 && n <= 107))) odd = true;
    }
  }
  return { text, grey, odd };
}

const MENU = /Enter to (?:confirm|select)|Esc to exit/i;
const FRAME = /^\s*[\u256d\u2570]?\u2500{10,}[\u256e\u256f]?\s*$/;
const BAR = '\u2502';
const col = (l) => l.length - l.trimStart().length;
// Side bars count only as a pair (both ends). A lone bar stays in the row, so the row is not blank.
const unbar = (l) => (/^\s*\u2502/.test(l) && /\u2502\s*$/.test(l) && l.trimStart().length > 1 ? l.slice(0, l.lastIndexOf(BAR)) + ' ' + l.slice(l.lastIndexOf(BAR) + 1) : l);

// -> { lines: last 15 non-blank plain lines, state: 'idle' | 'draft' }. Idle only when the box is exactly an empty
// input row (grey hint allowed); anything not understood is a draft.
export function readInput(raw, inputLine) {
  const { text, grey, odd } = readScreen(String(raw ?? ''));
  const all = text.split('\n'); const lines = all.filter((l) => l.trim()).slice(-15);
  const draft = { lines, state: 'draft' };
  if (odd || lines.some((l) => MENU.test(l))) return draft;
  let end = all.length - 1; while (end >= 0 && !FRAME.test(all[end])) end--;
  let top = end - 1; while (top >= 0 && !FRAME.test(all[top])) top--;
  if (end < 0 || top < 0 || end - top < 2 || col(all[top]) !== col(all[end])) return draft;
  const starts = []; let n = 0; for (const l of all) { starts.push(n); n += l.length + 1; }
  const solid = (row) => unbar(all[row].split('').map((c, k) => (grey[starts[row] + k] ? ' ' : c)).join(''));
  const m = new RegExp(inputLine, 'd').exec(all[top + 1]);
  if (!m || !m.indices?.[1]) return draft;
  if (solid(top + 1).slice(m.indices[1][0]).trim()) return draft;
  for (let r = top + 2; r < end; r++) if (solid(r).trim() || !unbar(all[r]).trim()) return draft;
  const below = all.slice(end + 1).filter((l) => l.trim());
  if (below.length > 4 || below.some((l) => !l.startsWith(' '))) return draft;
  return { lines, state: 'idle' };
}
