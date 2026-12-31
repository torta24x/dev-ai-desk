// D23 (T-0404, 2026-12-31): an MD file drawn as a page: headings, lists, tables, code, quotes, links and flowcharts.
//   drawMd(document, text, { onLink(href) -> function or null }) -> element
// Every text goes in as text, so markup in a file does nothing. A link is a button when onLink takes it, an outside link for http(s), else plain words.
import { drawChart, layoutChart, readChart } from './docs-chart.js';

const INLINE = /`([^`]+)`|\*\*([^*]+(?:\*[^*]+)*)\*\*|\[([^\]]+)\]\(([^()\s]*(?:\([^()\s]*\)[^()\s]*)*)\)/g;
const ITEM = /^(\s*)(?:([-*+])|(\d{1,9})[.)])\s+(.*)$/, HEAD = /^(#{1,6})\s+(.*?)\s*#*$/, FENCE = /^\s*(```+|~~~+)\s*([\w-]*)/, RULE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;
const TABLE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
export const slugOf = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-');
const cellsOf = (line) => line.trim().replace(/^\|/, '').replace(/(^|[^\\])\|$/, '$1').split(/(?<!\\)\|/).map((c) => c.trim().replaceAll('\\|', '|'));

export function drawMd(document, text, { onLink = () => null } = {}) {
  const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids); return n; };
  function link(words, href) {
    const act = onLink(href); if (act) { const b = el('button', 'docsmd-link', ...inline(words)); b.setAttribute('type', 'button'); b.addEventListener('click', act); return b; }
    if (!/^https?:\/\//i.test(href)) return el('span', '', ...inline(words));
    const a = el('a', '', ...inline(words)); a.setAttribute('href', href); a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); return a;
  }
  function inline(line) {
    const out = []; let from = 0;
    for (const m of line.matchAll(INLINE)) {
      if (m.index > from) out.push(line.slice(from, m.index)); from = m.index + m[0].length;
      out.push(m[1] !== undefined ? el('code', '', m[1]) : m[2] !== undefined ? el('strong', '', ...inline(m[2])) : link(m[3], m[4]));
    }
    if (from < line.length) out.push(line.slice(from)); return out;
  }
  const scroll = (n) => el('div', 'docsmd-wide', n);
  function chart(source) {
    const g = readChart(source); if (!g) return el('pre', '', source);
    return scroll(drawChart(document, layoutChart(g)));
  }

  const root = el('div', 'docsmd'); root.dataset.testid = 'docs-md'; const lines = String(text).replace(/\r/g, '').split('\n'); let i = 0;
  const starts = (n) => { const l = lines[n] ?? ''; return !l.trim() || HEAD.test(l) || FENCE.test(l) || RULE.test(l) || ITEM.test(l) || /^\s*>/.test(l) || (l.includes('|') && TABLE.test(lines[n + 1] ?? '') && (lines[n + 1] ?? '').includes('-')); };
  // One list and the lists inside its items. depth = the spaces before its first mark.
  function list(depth) {
    const first = ITEM.exec(lines[i]), ordered = first[3] !== undefined, n = el(ordered ? 'ol' : 'ul'); if (ordered && first[3] !== '1') n.setAttribute('start', String(Number(first[3]))); let item = null;
    while (i < lines.length) {
      const m = ITEM.exec(lines[i]);
      if (m && m[1].length > depth && item) { item.append(list(m[1].length)); continue; }
      if (m && m[1].length >= depth && (m[3] !== undefined) === ordered) { item = el('li', '', ...inline(m[4])); n.append(item); i++; continue; }
      if (!m && lines[i].trim() && /^\s/.test(lines[i]) && item) { item.append(' ', ...inline(lines[i].trim())); i++; continue; } // the item goes on
      if (!lines[i].trim() && ITEM.exec(lines[i + 1] ?? '')?.[1].length >= depth && (ITEM.exec(lines[i + 1])[3] !== undefined) === ordered) { i++; continue; }
      break;
    }
    return n;
  }
  function table() {
    const row = (tag, cells) => el('tr', '', ...cells.map((c) => el(tag, '', ...inline(c)))); const head = cellsOf(lines[i]); i += 2; const rows = [];
    while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(row('td', cellsOf(lines[i++])));
    return scroll(el('table', '', el('thead', '', row('th', head)), el('tbody', '', ...rows)));
  }
  while (i < lines.length) {
    const l = lines[i]; let m;
    if (!l.trim()) i++;
    else if ((m = FENCE.exec(l))) { const from = ++i; while (i < lines.length && !lines[i].trim().startsWith(m[1])) i++; const body = lines.slice(from, i++).join('\n'); root.append(m[2] === 'mermaid' ? chart(body) : el('pre', '', body)); }
    else if ((m = HEAD.exec(l))) { const h = el(`h${m[1].length}`, '', ...inline(m[2])); h.dataset.slug = slugOf(h.textContent); h.setAttribute('tabindex', '-1'); root.append(h); i++; }
    else if (RULE.test(l)) { root.append(el('hr')); i++; }
    else if (ITEM.test(l)) root.append(list(ITEM.exec(l)[1].length));
    else if (/^\s*>/.test(l)) { const said = []; while (/^\s*>/.test(lines[i] ?? '')) said.push(lines[i++].replace(/^\s*>\s?/, '')); root.append(el('blockquote', '', ...inline(said.join(' ')))); }
    else if (starts(i)) root.append(table());
    else { const words = [l.trim()]; i++; while (i < lines.length && !starts(i)) words.push(lines[i++].trim()); root.append(el('p', '', ...inline(words.join(' ')))); }
  }
  return root;
}
