// D26 (T-0407, 2026-12-31): a file as it is, line by line, for the File tab. Every text goes in as text; the line numbers are css (::before), so no number is in the text or in Copy.
//   lineEls(document, lines, { md, mark }) -> one span for each line: its text and "\n" (the last one without), data-kind (md only: head, list, code, quote, table), a span of class docs-line-link round a link, a <mark> in line `mark` (1 based)
//   copyButton(document, text, { copy, later }) -> the Copy button: it writes the kept string, then says Copied or Not copied
//   drawFile(document, text, { copy, md, later }) -> element: Copy button + the lines
const PART = /(\[[^\]]*\]\([^()\s]*(?:\([^()\s]*\)[^()\s]*)*\)|https?:\/\/[^\s)>\]]+)|(`[^`]+`)|(\*\*[^*]+\*\*)/g, MARK = /^\s*(?:#{1,6}\s+|[-*+]\s+|\d{1,9}[.)]\s+|>\s?)/, FENCE = /^\s*(```+|~~~+)/;

function kindOf(line, fence) {
  if (fence) return 'code'; if (/^\s*(```+|~~~+)/.test(line)) return 'code';
  if (/^#{1,6}\s/.test(line)) return 'head'; if (/^\s*([-*+]|\d{1,9}[.)])\s/.test(line)) return 'list'; if (/^\s*>/.test(line)) return 'quote'; if (/^\s*\|.*\|?\s*$/.test(line) && line.includes('|')) return 'table'; return null;
}
export function lineEls(document, lines, { md = false, mark = null } = {}) {
  let fence = null; const last = lines.length - 1;
  return lines.map((line, i) => {
    const el = document.createElement('span'); el.className = 'docs-line'; let kind = null;
    if (md) { const f = FENCE.exec(line); kind = fence ? 'code' : kindOf(line, false); if (f && !fence) fence = f[1][0]; else if (f && fence && f[1][0] === fence) fence = null; if (kind) el.dataset.kind = kind; }
    const body = () => {
      if (!md || kind === 'code') return [line]; const out = []; let from = 0; const part = (cls, t) => { const a = document.createElement('span'); a.className = cls; a.textContent = t; out.push(a); }; const lead = MARK.exec(line)?.[0]; if (lead) { part('docs-line-mark', lead); from = lead.length; }
      for (const m of line.matchAll(PART)) { if (m.index < from) continue; if (m.index > from) out.push(line.slice(from, m.index)); part(m[1] ? 'docs-line-link' : m[2] ? 'docs-line-code' : 'docs-line-bold', m[0]); from = m.index + m[0].length; }
      if (from < line.length) out.push(line.slice(from)); return out.length ? out : [line];
    };
    if (mark === i + 1) { const hit = document.createElement('mark'); hit.append(...body()); el.append(hit); } else el.append(...body());
    if (i < last) el.append('\n'); return el;
  });
}
export function copyButton(document, text, { copy = async () => false, later = (f, ms) => globalThis.setTimeout(f, ms) } = {}) {
  const b = document.createElement('button'); b.className = 'docs-file-copy'; b.dataset.testid = 'docs-file-copy'; b.setAttribute('type', 'button'); b.textContent = 'Copy'; b.setAttribute('aria-label', 'Copy the file text');
  b.addEventListener('click', async () => { let ok = false; try { ok = (await copy(text)) === true; } catch { /* says Not copied */ } b.textContent = ok ? 'Copied' : 'Not copied'; const t = later(() => { b.textContent = 'Copy'; }, 1500); t?.unref?.(); });
  return b;
}
export function drawFile(document, text, { copy, md = true, later } = {}) {
  const box = document.createElement('div'); box.className = 'docs-file'; box.dataset.testid = 'docs-file';
  const pre = document.createElement('pre'); pre.className = 'docs-file-text'; pre.dataset.testid = 'docs-file-text'; pre.append(...lineEls(document, String(text).split('\n'), { md }));
  box.append(copyButton(document, String(text), { copy, later }), pre); return box;
}
