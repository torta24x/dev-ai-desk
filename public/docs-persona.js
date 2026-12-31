// D26 (T-0407, 2026-12-31): a persona page (ATLAS.md, team-*.md) as cards: Who, Jobs, Rules, Done when, Names. The list comes from the desk (persona-sections.json); this is the usual one.
//   takerOf(sections, heading) -> the first section that takes the heading, or null. A word of `from` takes a heading that starts with it, in any case, as whole words.
//   splitAgents(text) -> { text, agents }: the "Agents:" line before the first ## is taken out of the text and kept apart (drawMd would join it to the line above).
//   groupMd(md, sections, { document, agents, name, note }) -> md: its children, grouped at each H2, one card for each section in order, then one for each heading that no section takes.
export const DEFAULT_SECTIONS = [
  { title: 'Who', from: ['Persona', 'Who Atlas is'] }, { title: 'Jobs', from: ['What Atlas does', 'Must do', 'Must produce'] }, { title: 'Rules', from: ['Rules'] },
  { title: 'Done when', from: ['Done when'] }, { title: 'Names', from: ['@agents', '@name'] },
];
const quote = (w) => w.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
export function takerOf(sections, heading) {
  const h = String(heading ?? '').trim();
  return sections.find((s) => s.from.some((w) => !w.startsWith('@') && new RegExp(`^${quote(w)}(?![\\p{L}\\p{N}])`, 'iu').test(h))) ?? null;
}
export function splitAgents(text) {
  const lines = String(text).replace(/\r/g, '').split('\n'), first = lines.findIndex((l) => /^##\s/.test(l)), end = first < 0 ? lines.length : first, at = lines.slice(0, end).findIndex((l) => /^Agents:/.test(l));
  if (at < 0) return { text, agents: null };
  const agents = lines[at]; lines.splice(at, 1); return { text: lines.join('\n'), agents };
}
export function groupMd(md, sections, { document, agents = null, name = null, note = null } = {}) {
  const kids = [...md.children], first = kids.findIndex((n) => n.tagName === 'H2'), head = first < 0 ? kids : kids.slice(0, first), rest = first < 0 ? [] : kids.slice(first);
  const parts = []; // { h2, nodes }
  for (const n of rest) { if (n.tagName === 'H2') parts.push({ h2: n, nodes: [n] }); else parts.at(-1).nodes.push(n); }
  const make = (tag, cls, ...k) => { const n = document.createElement(tag); if (cls) { n.className = cls; n.dataset.testid = cls; } n.append(...k); return n; };
  const card = (title, ...inner) => { const c = make('section', 'docs-persona-card'); c.dataset.section = title; c.append(...(title ? [make('h3', 'docs-persona-title', title)] : []), ...inner); return c; };
  const said = (text) => { const p = document.createElement('p'); p.textContent = text; return p; };
  const taken = new Map(sections.map((s) => [s, []])), loose = [];
  for (const p of parts) { const s = takerOf(sections, p.h2.textContent); if (s) taken.get(s).push(p); else loose.push(p); }
  for (const [s, list] of taken) for (const p of list) if (p.h2.textContent.trim().toLowerCase().startsWith(s.title.toLowerCase())) p.h2.dataset.same = '1'; // the card has that name already; the heading stays for its links
  const cards = sections.map((s) => {
    const inner = taken.get(s).flatMap((p) => p.nodes);
    if (s.from.includes('@agents') && agents) inner.push(said(agents)); if (s.from.includes('@name') && name) inner.push(said(`Name: ${name}`));
    return card(s.title, ...(inner.length ? inner : [make('p', 'docs-persona-empty', 'Not written yet')]));
  });
  for (const p of loose) { const c = card(null, ...p.nodes); c.dataset.section = p.h2.textContent; cards.push(c); };
  md.append(...head, ...(note ? [make('p', 'docs-persona-note', note)] : []), ...cards); return md;
}
