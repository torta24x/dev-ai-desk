// Delta 2026-12-24 (T-0241): draws the Docs map from the boxes and lines of docs-map-layout.js. Boxes are buttons, lines are one SVG, words go in as text only.
// drawMap(host, layout, { document, map, state, matches, onPick, onOpen, onNear, onBand, onMore, onGroup, onStub, keyHost, storage })
//   -> { el, box(id), update(layout, { state, matches }), destroy() }
// update: a pick, a mark or a search on boxes that stay where they are. False = the boxes stand elsewhere: draw again. el has the width and the height of the layout.
// keyHost: where the key button goes (the foot of the stage); without it the key stands under the map. matches: the ids of a search, or null.
const NS = 'http://www.w3.org/2000/svg';
// Each kind of link differs in its line or its head, and it has its word: no colour is needed to tell them apart.
export const LINK_LOOK = {
  import: { dash: '6 4', head: 'open', says: 'loads the file' }, link: { dash: null, head: 'open', says: 'a link in the text' }, memory: { dash: null, head: 'filled', says: 'a [[memory]] mark' },
  skill: { dash: '8 3 2 3', head: 'open', says: 'names a skill' }, path: { dash: '2 4', head: 'open', says: 'names a path' },
};
const KEY = 'docs-map-key';
const count = (n) => String(n ?? 0).replace(/\B(?=(\d{3})+$)/g, ',');
const some = (n, one, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
const kindMark = (kind) => `«${kind}»`;
const size = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`);

// the line stops at its head; both ways of a pair of homes have a head
function headAt([x, y], [px, py], filled, width) {
  const len = Math.hypot(x - px, y - py) || 1; const [ux, uy] = [(x - px) / len, (y - py) / len]; const [l, s] = width > 3 ? [12, 7] : width > 2 ? [10, 5.5] : [8, 4.5]; const at = (a, b) => `${r1(x - ux * a - uy * b)} ${r1(y - uy * a + ux * b)}`;
  return `M${at(l, s)} L${r1(x)} ${r1(y)} L${at(l, -s)}${filled ? ' Z' : ''}`;
}
const r1 = (n) => Math.round(n * 10) / 10;

export function drawMap(host, layout, { document = globalThis.document, map = null, state = {}, matches = null, onPick = () => {}, onOpen = () => {}, onNear = () => {}, onBand = () => {}, onMore = () => {}, onGroup = () => {}, onStub = () => {}, keyHost = null, storage = null } = {}) {
  const el = (tag, cls, words, testid) => { const n = document.createElement(tag); if (cls) n.className = cls; if (words !== undefined && words !== null) n.textContent = words; if (testid) n.dataset.testid = testid; return n; };
  const svg = (tag, attrs = {}) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) n.setAttribute(k, String(v)); return n; };
  const flag = (n, k, v) => { if (v === null || v === undefined || v === false) delete n.dataset[k]; else n.dataset[k] = v === true ? '1' : String(v); };
  const button = (b, cls, testid, name, act) => { const n = el('button', `dm-box ${cls}`, null, testid); n.setAttribute('type', 'button'); n.setAttribute('aria-label', name); if (act) n.addEventListener('click', act); return n; };
  const root = el('div', 'dm-map'); root.dataset.view = layout.view; const nodes = new Map(); let lines = null; let now = layout; let hot = null;

  const make = {
    home(b) {
      const n = button(b, 'dm-home', 'docs-home', `package ${b.label}, ${b.found ? some(b.files, 'file') : 'folder not found'}${b.missing ? `, ${b.missing} missing` : ''}`, () => onOpen(b.id));
      Object.assign(n.dataset, { id: b.id, home: b.home, kind: b.kind, found: String(Boolean(b.found)) });
      const body = el('span', 'dm-body'); const top = el('span', 'dm-htop'); top.append(el('span', 'dm-hname', b.label)); const sums = el('span', 'dm-hsum'); sums.append(el('span', 'dm-hcount', b.found ? some(b.files, 'file') : 'folder not found')); if (b.missing) sums.append(el('span', 'dm-hmiss', `${count(b.missing)} missing`)); top.append(sums); body.append(top);
      if (b.found) { const list = el('span', 'dm-hlist'); for (const f of b.top) { const s = el('span', 'dm-hfile', f.name, 'docs-home-file'); s.dataset.id = f.id; s.title = f.name; list.append(s); } if (b.more) list.append(el('span', 'dm-hmore', `${count(b.more)} more`)); body.append(list); }
      n.append(el('span', 'dm-tab', kindMark(b.kind)), body);
      const light = (on) => { hot = on ? b.id : null; fade(); }; n.addEventListener('pointerenter', () => light(true)); n.addEventListener('pointerleave', () => light(false)); n.addEventListener('focus', () => light(true)); n.addEventListener('blur', () => light(false));
      return n;
    },
    class(b) {
      const n = button(b, 'dm-class', 'docs-file', `${b.kind} file ${b.name}, ${b.path}, ${some(b.lines, 'line')}, ${some(b.in, 'link')} in, ${some(b.out, 'link')} out`, () => onPick(b.id)); n.addEventListener('dblclick', () => onNear(b.id));
      Object.assign(n.dataset, { id: b.id, kind: b.kind }); flag(n, 'big', b.big); flag(n, 'hub', b.hub); n.title = `${b.path}\n${b.purpose}`;
      const c1 = el('div', 'dm-c1', null, 'docs-file-name'); c1.append(el('span', 'dm-ster', kindMark(b.kind)), el('span', 'dm-name', b.name), el('span', 'dm-mark'));
      const c2 = el('div', 'dm-c2', null, 'docs-file-path'); c2.append(el('span', 'dm-path', b.pathShort), el('span', 'dm-lines', b.big ? size(b.bytes) : some(b.lines, 'line')));
      const c3 = el('div', 'dm-c3', null, 'docs-file-purpose'); const io = el('span', 'dm-io'); io.append(el('span', 'dm-in', `${count(b.in)} in,`), el('span', 'dm-out', ` ${count(b.out)} out`)); c3.append(el('span', 'dm-purpose', b.purpose), io);
      n.append(c1, c2, c3); return n;
    },
    band(b) {
      const n = button(b, 'dm-band', 'docs-band', `${b.label}, ${some(b.count, 'file')}`, () => onBand(b.key)); n.dataset.key = b.key; n.setAttribute('aria-expanded', String(b.open)); n.title = b.label; flag(n, 'archive', b.archive);
      n.append(el('span', 'dm-turn'), el('span', 'dm-bname', b.label), el('span', 'dm-bcount', count(b.count))); return n;
    },
    more(b) { const n = button(b, 'dm-more', 'docs-more', `${count(b.count)} more, show the next ${Math.min(150, b.count)}`, () => onMore(b.key)); n.dataset.key = b.key; flag(n, 'inside', b.inside); n.append(el('span', '', `${count(b.count)} more`)); return n; },
    stub(b) { const n = button(b, 'dm-stub', 'docs-stub', `${some(b.n, 'link')} to ${b.label}, open that package`, () => onStub(b.pkg)); n.dataset.pkg = b.pkg; n.title = `${some(b.n, 'link')} to ${b.label}`; n.append(el('span', 'dm-sname', `${b.label},`), el('span', 'dm-scount', count(b.n)), el('span', 'dm-sgo')); return n; },
    row(b) {
      const n = button(b, 'dm-row', 'docs-near-row', `${b.side === 'in' ? 'in' : 'out'}, ${b.kind}, ${b.name}${b.where ? `, in ${b.where}` : ''}`, () => onPick(b.file)); n.addEventListener('dblclick', () => onNear(b.file));
      Object.assign(n.dataset, { id: b.file, side: b.side, kind: b.kind }); flag(n, 'inside', b.inside); n.title = b.path; n.append(el('span', 'dm-rname', b.name), el('span', 'dm-rwhere', b.where), el('span', 'dm-rkind', b.kind)); return n;
    },
    ghost(b) { const n = button(b, 'dm-row dm-ghost', 'docs-near-row', `out, ${b.why}, ${b.name}`); Object.assign(n.dataset, { side: b.side, kind: b.kind, why: b.why }); flag(n, 'inside', b.inside); n.setAttribute('aria-disabled', 'true'); n.title = b.line ? `${b.name}, line ${b.line}` : b.name; n.append(el('span', 'dm-rname', b.name), el('span', 'dm-rkind', kindMark(b.why))); return n; },
    group(b) { const n = button(b, 'dm-band dm-group', 'docs-near-group', `${b.side}, ${b.label}, ${some(b.count, 'link')}`, () => onGroup(b.key)); Object.assign(n.dataset, { key: b.key, side: b.side }); n.setAttribute('aria-expanded', String(b.open)); n.title = b.label; n.append(el('span', 'dm-turn'), el('span', 'dm-bname', `${b.label},`), el('span', 'dm-bcount', count(b.count))); return n; },
  };

  const arrow = (a, at) => {
    const from = at.get(a.from)?.file ?? a.from; const to = at.get(a.to)?.file ?? a.to; const g = svg('g', { class: 'dm-arrow', 'data-testid': 'docs-arrow', 'data-kind': a.kind, 'data-from': from, 'data-to': to, 'data-n': a.n }); g.boxFrom = a.from; g.boxTo = a.to; const look = LINK_LOOK[a.kind]; const p = a.points; const line = a.turned && a.to === layout.boxes.find((b) => b.hub)?.id ? [...p].reverse() : p; // a shared line starts at the file, so its dashes fall together
    g.append(svg('path', { class: 'dm-line', d: line.map(([x, y], i) => `${i ? 'L' : 'M'}${r1(x)} ${r1(y)}`).join(' '), 'stroke-width': a.width, 'stroke-dasharray': look?.dash ?? null }));
    g.append(svg('path', { class: 'dm-head', d: headAt(p.at(-1), p.at(-2), look?.head === 'filled', a.width), 'stroke-width': Math.min(2.5, a.width), 'data-head': look?.head ?? 'open' }));
    if (a.back) g.append(svg('path', { class: 'dm-head', d: headAt(p[0], p[1], false, a.width), 'stroke-width': Math.min(2.5, a.width), 'data-head': 'open' }));
    if (a.labelAt) { const t = svg('text', { class: 'dm-word', x: r1(a.labelAt[0]), y: r1(a.labelAt[1]), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 11 }); t.textContent = a.label; g.append(t); }
    else { const t = svg('title'); t.textContent = a.label; g.append(t); }
    return g;
  };
  const fade = () => { flag(lines, 'hot', Boolean(hot)); for (const g of lines.children) { const on = hot && (g.boxFrom === hot || g.boxTo === hot); if (on) g.setAttribute('data-hot', '1'); else g.removeAttribute('data-hot'); } };
  const paint = (at, st, ids) => {
    now = at; root.style.setProperty('width', `${at.w}px`); root.style.setProperty('height', `${at.h}px`);
    const hits = ids == null ? null : ids instanceof Set ? ids : new Set(ids); flag(root, 'search', Boolean(hits)); flag(root, 'words', at.words);
    const homes = new Set(); if (hits && at.view === 'homes' && map) { const id = map.fileCols.indexOf('id'); const pkg = map.fileCols.indexOf('pkg'); for (const f of map.files) if (hits.has(f[id])) homes.add(map.homes[map.packages[f[pkg]].home].id); }
    for (const b of at.boxes) {
      const n = nodes.get(b.id); if (b.type === 'home') flag(n, 'match', homes.has(b.home)); else if (b.file) { flag(n, 'match', Boolean(hits?.has(b.file))); n.setAttribute('aria-pressed', String(st?.file === b.file)); } else if (b.type === 'stub') flag(n, 'mark', b.mark ? 'out' : null);
      if (b.type === 'class') { flag(n, 'mark', b.mark?.side); flag(n, 'markKind', b.mark?.kind); n.querySelector('.dm-mark').textContent = b.mark ? `${b.mark.both ? 'in, out' : b.mark.side} ${kindMark(b.mark.kind)}` : ''; }
    }
    const next = svg('svg', { class: 'dm-lines-all', width: at.w, height: at.h, viewBox: `0 0 ${at.w} ${at.h}`, 'aria-hidden': 'true' }); const own = new Map(at.boxes.map((b) => [b.id, b])); for (const a of at.arrows) next.append(arrow(a, own)); lines?.remove(); root.append(next); lines = next; if (hot) fade();
  };
  for (const h of layout.heads ?? []) { const n = el('div', 'dm-sidehead', `${h.side === 'in' ? 'In' : 'Out'} ${count(h.count)}${h.lost ? `, ${count(h.lost)} not found` : ''}${h.hidden ? `, ${count(h.hidden)} in homes that are off` : ''}`); put(n, h); root.append(n); }
  for (const b of layout.boxes) { const n = make[b.type](b); put(n, b); nodes.set(b.id, n); root.append(n); }
  function put(n, b) { for (const [k, v] of [['left', b.x], ['top', b.y], ['width', b.w], ['height', b.h]]) n.style.setProperty(k, `${v}px`); }
  paint(layout, state, matches); host.append(root);
  const key = drawKey(keyHost ?? host, { document, el, svg, storage });

  const same = (at) => at.view === now.view && at.boxes.length === now.boxes.length && at.boxes.every((b, i) => { const o = now.boxes[i]; return b.id === o.id && b.x === o.x && b.y === o.y && b.open === o.open; });
  return {
    el: root, key,
    box: (id) => nodes.get(id) ?? null,
    update(at, { state: st = state, matches: ids = null } = {}) { if (!same(at)) return false; paint(at, st, ids); return true; },
    destroy() { root.remove(); key.remove(); nodes.clear(); },
  };
}

// The key: one line for each kind of link, then how a box can look. Folded at first; the reader's choice is kept.
function drawKey(host, { document, el, svg, storage }) {
  const kept = () => { try { return storage?.getItem(KEY) === '1'; } catch { return false; } }; const wrap = el('div', 'dm-key'); const b = el('button', 'dm-keybtn', 'Key', 'docs-key'); b.setAttribute('type', 'button'); const list = el('div', 'dm-keylist', null, 'docs-key-list');
  const line = (sample, word, says) => { const n = el('div', 'dm-keyrow'); n.append(sample, el('span', 'dm-keyword', word), el('span', 'dm-keysays', says)); list.append(n); return n; };
  for (const [kind, look] of Object.entries(LINK_LOOK)) { const s = svg('svg', { class: 'dm-keyart', width: 56, height: 14, viewBox: '0 0 56 14', 'aria-hidden': 'true' }); s.append(svg('path', { class: 'dm-line', d: 'M2 7 L54 7', 'stroke-width': 1.5, 'stroke-dasharray': look.dash }), svg('path', { class: 'dm-head', d: headAt([54, 7], [2, 7], look.head === 'filled', 1.5), 'stroke-width': 1.5, 'data-head': look.head })); line(s, kind, look.says).dataset.kind = kind; }
  for (const [state, word, says] of [['picked', 'picked', 'the open file'], ['mark', 'marked', 'linked with it'], ['ghost', 'missing', 'no file of that name'], ['ghost', 'ambiguous', 'more than one file fits'], ['match', 'found', 'fits the search']]) { const s = el('span', 'dm-keybox'); s.dataset.look = state; line(s, word, says); }
  const show = (open) => { list.hidden = !open; b.setAttribute('aria-expanded', String(open)); }; show(kept());
  b.addEventListener('click', () => { const open = list.hidden; show(open); try { storage?.setItem(KEY, open ? '1' : '0'); } catch { /* not kept */ } });
  wrap.append(list, b); host.append(wrap); return wrap;
}
