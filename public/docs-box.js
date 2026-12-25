// Delta 2026-12-25 (T-0251, T-0252): the one drawer of the Docs tab, in the look of the AC ERP System Map: boxes with rows, and lines from row to row.
// It draws what it is given: no layout, no fetch, no motion, no word of a ticket. The contract is frozen; the files map and the diagrams both use it.
// drawBoxes(host, placed, { document, maxRows, toneOf, hueOf, sigilOf, lookOf, picked, dim, hops, onPick, onOpen, onMenu })
//   -> { box(id), update(placed, opts), destroy() }
// placed = { w, h, boxes: [{ id, title, kind, mark, rows, x, y, w, h }], edges: [{ from, fromRow, to, toRow, label, back, mark, points, via, labelAt, keep }], frames }
// via = [in, out, in, out, ...]: straight runs that the own curve goes through (between two boxes of a column); keep = the line has the colour of its kind when lifted too.
// A frame with bare is only its words.
const NS = 'http://www.w3.org/2000/svg';
export const BOX = Object.freeze({ head: 32, row: 19, foot: 1 }); // px of scale 1, borders counted inside
const HUES = [212, 262, 150, 32, 330, 188, 90, 8]; // toneOf 0..7
const MIN_BOW = 36, BOW = 0.38, DROP = 44, LOOP = 34, LOOP_MAX = 120; // the numbers of the System Map (paths.ts)
const TIP = 9, TIP_HALF = 4, HOVER_MS = 120, MANY = 80; // more lines than MANY: with a pick, only its own are drawn
const none = (v) => v === null || v === undefined;

/* ---- sizes ---- */
const rowsOf = (box) => box.rows ?? [];
function shownRows(box, maxRows = Infinity) {
  const rows = rowsOf(box).slice(0, maxRows);
  return { rows, more: rowsOf(box).length - rows.length + (box.more ?? 0) };
}
const hasFoot = (box) => Boolean(box.mark || box.foot);
export function heightOf(box, maxRows) {
  const { rows, more } = shownRows(box, maxRows);
  return BOX.head + BOX.row * (rows.length + (more > 0 ? 1 : 0)) + (hasFoot(box) ? BOX.row : BOX.foot);
}
// The middle of a row from the top of the box. No row, or one the box does not know = the title. A row that is not drawn = the "n more" row.
export function rowY(box, rowId, maxRows) {
  const { rows } = shownRows(box, maxRows); const at = none(rowId) ? -1 : rowsOf(box).findIndex((r) => r.id === rowId);
  if (at < 0 && (none(rowId) || !box.more)) return BOX.head / 2;
  return BOX.head + BOX.row * (at < 0 ? rows.length : Math.min(at, rows.length)) + BOX.row / 2;
}

/* ---- lines: each gives d, the points beside its two ends (for the heads) and its middle (for the label) ---- */
const r2 = (n) => Math.round(n * 100) / 100;
const pt = ([x, y]) => `${r2(x)} ${r2(y)}`;
const cubic = (a, c1, c2, b) => ({
  d: `M ${pt(a)} C ${pt(c1)}, ${pt(c2)}, ${pt(b)}`, start: a, next: c1, prev: c2, end: b,
  mid: [(a[0] + 3 * c1[0] + 3 * c2[0] + b[0]) / 8, (a[1] + 3 * c1[1] + 3 * c2[1] + b[1]) / 8],
});
function throughPoints(points) {
  const differs = (p, q) => p[0] !== q[0] || p[1] !== q[1]; const start = points[0], end = points.at(-1);
  return { d: points.map((p, i) => `${i ? 'L' : 'M'} ${pt(p)}`).join(' '), start, end, next: points.find((p) => differs(p, start)) ?? start, prev: points.findLast((p) => differs(p, end)) ?? end };
}
// Out of the right side and back into a right side. A side that lies further in gets a straight lead.
function loop(ax, ay, bx, by) {
  const x = Math.max(ax, bx), bow = LOOP + Math.min(LOOP_MAX, Math.abs(by - ay) * 0.6); const line = cubic([x, ay], [x + bow, ay], [x + bow, by], [x, by]);
  if (ax !== x) Object.assign(line, { d: line.d.replace('M', `M ${pt([ax, ay])} L`), start: [ax, ay], next: [x, ay] });
  if (bx !== x) Object.assign(line, { d: `${line.d} L ${pt([bx, by])}`, end: [bx, by], prev: [x, by] });
  return line;
}
function curve(a, b, edge, floor, maxRows) {
  if (edge.back && a !== b) { // foot to foot, the lowest point of the curve is DROP below the lowest box
    const s = [a.x + a.w / 2, a.y + a.h], t = [b.x + b.w / 2, b.y + b.h], c = (8 * (floor + DROP) - s[1] - t[1]) / 6;
    return cubic(s, [s[0], c], [t[0], c], t);
  }
  const ay = a.y + rowY(a, edge.fromRow, maxRows), by = b.y + (none(edge.toRow) ? b.h / 2 : rowY(b, edge.toRow, maxRows));
  if (a.x < b.x + b.w && b.x < a.x + a.w) return loop(a.x + a.w, ay, b.x + b.w, by);
  const right = a.x < b.x, stops = [[right ? a.x + a.w : a.x, ay], ...(edge.via ?? []), [right ? b.x : b.x + b.w, by]]; const parts = [];
  for (let i = 0; i < stops.length; i += 2) parts.push(sway(stops[i], stops[i + 1]));
  if (parts.length === 1) return parts[0]; const first = parts[0], last = parts.at(-1);
  return { ...last, d: parts.map((p, i) => (i ? p.d.replace('M', 'L') : p.d)).join(' '), start: first.start, next: first.next };
}
// From side to side with flat ends; a narrow gap gets a plain S.
function sway([sx, sy], [tx, ty]) {
  const run = Math.abs(tx - sx), bow = Math.min(Math.max(MIN_BOW, run * BOW), Math.max(14, run / 2)) * (tx >= sx ? 1 : -1);
  return cubic([sx, sy], [sx + bow, sy], [tx - bow, ty], [tx, ty]);
}
function tipAt([x, y], [px, py], filled) {
  const len = Math.hypot(x - px, y - py) || 1, ux = (x - px) / len, uy = (y - py) / len; const at = (side) => pt([x - ux * TIP - uy * side, y - uy * TIP + ux * side]);
  return `M ${at(TIP_HALF)} L ${pt([x, y])} L ${at(-TIP_HALF)}${filled ? ' Z' : ''}`;
}
const count = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');
const widthOf = (edge) => (edge.both ? Math.min(3, 1.1 + Math.log2((edge.n ?? 1) + 1)) : 1.15);

export function drawBoxes(host, placed, opts = {}) {
  const document = opts.document ?? globalThis.document;
  const div = (name) => { const n = document.createElement('div'); n.className = name; return n; };
  const el = (tag, name, words) => { const n = document.createElement(tag); n.className = name; n.dataset.testid = name; if (words !== undefined) { n.textContent = words; n.title = words; } return n; };
  const svg = (tag, attrs = {}) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (!none(v)) n.setAttribute(k, String(v)); return n; };
  const flag = (n, key, v) => { if (none(v) || v === false || v === '') delete n.dataset[key]; else n.dataset[key] = v === true ? '1' : String(v); };
  const place = (n, b) => { for (const [k, v] of [['left', b.x], ['top', b.y], ['width', b.w], ['height', b.h]]) n.style.setProperty(k, `${v}px`); };

  let now = placed, o = { ...opts }, gone = false, hover = null, focused = null, hot = null, wait = null, order = [], drawn = null, lines = [];
  const made = new Map(); // id -> { el, head, sig, badge }
  const root = div('uml-drawing'), frames = div('uml-frames'), boxes = div('uml-boxes'), art = svg('svg', { class: 'uml-lines', 'aria-hidden': 'true' });
  root.append(frames, art, boxes);

  /* ---- boxes: the element of an id stays, only its inside is made again ---- */
  const markOf = (mark) => { const n = el('span', 'uml-mark', mark.text); n.dataset.mark = mark.code; return n; };
  function rowOf(r) {
    const n = el('div', 'uml-row'); n.dataset.row = r.id; flag(n, 'mark', r.mark?.code); flag(n, 'level', r.level); flag(n, 'on', Boolean(r.on));
    n.append(el('span', 'uml-text', r.text)); if (!r.end && !r.mark) return n;
    const tail = div('uml-tail'); if (r.end) tail.append(el('span', 'uml-end', r.end)); if (r.mark) tail.append(markOf(r.mark)); n.append(tail); return n;
  }
  function fill(entry, b) {
    const sigil = o.sigilOf?.(b) ?? ''; const sig = JSON.stringify([b.title, b.mark, b.foot, b.more, rowsOf(b), o.maxRows, sigil]); if (sig === entry.sig) return;
    const hadFocus = entry.head !== null && document.activeElement === entry.head;
    const head = el('button', 'uml-head'); head.setAttribute('type', 'button'); head.setAttribute('aria-label', [b.title, b.mark?.text, b.foot].filter(Boolean).join(', '));
    if (sigil) head.append(el('span', 'uml-sigil', sigil));
    head.append(el('span', 'uml-title', b.title));
    head.addEventListener('focus', () => { focused = b.id; point(); }); head.addEventListener('blur', () => { focused = null; point(); });
    const { rows, more } = shownRows(b, o.maxRows); const parts = [head, ...rows.map(rowOf)];
    if (more > 0) { const n = el('div', 'uml-row'); n.dataset.more = String(more); n.append(el('span', 'uml-text', `${count(more)} more`)); parts.push(n); }
    if (hasFoot(b)) { const n = div('uml-footline'); if (b.mark) n.append(markOf(b.mark)); if (b.foot) n.append(el('span', 'uml-foot', b.foot)); parts.push(n); }
    entry.el.replaceChildren(...parts); Object.assign(entry, { head, sig, badge: null });
    if (hadFocus) head.focus({ preventScroll: true });
  }
  function make(id) {
    const n = el('div', 'uml-box'); n.dataset.id = id; let keyed = false; const rowAt = (ev) => ev.target.closest('[data-row]')?.dataset.row ?? null;
    n.addEventListener('click', (ev) => o.onPick?.(id, rowAt(ev), ev)); n.addEventListener('dblclick', (ev) => o.onOpen?.(id, rowAt(ev), ev));
    n.addEventListener('pointerdown', () => { keyed = false; });
    n.addEventListener('contextmenu', (ev) => {
      if (!o.onMenu) return; ev.preventDefault();
      if (keyed && ev.button === 0) { keyed = false; return; } // some browsers send this after the menu key, which was heard already
      o.onMenu(id, ev.clientX, ev.clientY, rowAt(ev), ev);
    });
    n.addEventListener('keydown', (ev) => {
      if (!o.onMenu || !(ev.key === 'ContextMenu' || (ev.key === 'F10' && ev.shiftKey))) return;
      ev.preventDefault(); keyed = true; const at = made.get(id).head.getBoundingClientRect(); o.onMenu(id, at.left, at.bottom, null, ev);
    });
    n.addEventListener('pointerenter', () => { hover = id; point(); }); n.addEventListener('pointerleave', () => { if (hover === id) hover = null; point(); });
    return { el: n, head: null, sig: null, badge: null };
  }
  const hopOf = (id) => (!o.hops || id === o.picked ? null : o.hops.one?.has(id) ? 'one' : o.hops.two?.has(id) ? 'two' : 'rest');
  function dress(entry, b) {
    const { el: n, head } = entry; const on = b.id === o.picked; const tone = o.toneOf?.(b) ?? 0;
    place(n, b); n.style.setProperty('--uh', String(o.hueOf?.(b) ?? HUES[((tone % 8) + 8) % 8])); head.setAttribute('aria-pressed', String(on));
    flag(n, 'kind', b.kind); flag(n, 'type', b.type); flag(n, 'mark', b.mark?.code); flag(n, 'picked', on); flag(n, 'hop', hopOf(b.id)); flag(n, 'dim', Boolean(o.dim?.has(b.id)));
    const words = o.hops?.badges?.get(b.id); if (!words) { entry.badge?.remove(); entry.badge = null; return; }
    if (!entry.badge) { entry.badge = el('span', 'uml-badge'); n.append(entry.badge); }
    entry.badge.textContent = words;
  }
  function drawAll() {
    const ids = now.boxes.map((b) => b.id), want = new Set(ids); const active = document.activeElement;
    for (const [id, entry] of made) if (!want.has(id)) { entry.el.remove(); made.delete(id); if (hover === id) hover = null; if (focused === id) focused = null; }
    const kept = order.filter((id) => want.has(id)), moved = ids.filter((id) => made.has(id)).some((id, i) => id !== kept[i]); const held = [...made.values()].find((e) => e.head === active);
    let after = null; // from the last to the first: Tab follows the order of placed, and a box that stands right is not touched
    for (const b of [...now.boxes].reverse()) {
      let entry = made.get(b.id); const fresh = !entry; if (fresh) { entry = make(b.id); made.set(b.id, entry); }
      fill(entry, b); dress(entry, b); if (fresh || moved) boxes.insertBefore(entry.el, after); after = entry.el;
    }
    order = ids; if (held && document.activeElement !== held.head) held.head.focus({ preventScroll: true }); // a moved element loses the focus
    flag(root, 'search', Boolean(o.hops) && none(o.picked)); // rings with nothing picked = the hits of a search
  }
  function drawFrames() {
    frames.replaceChildren(...(now.frames ?? []).map((f) => {
      const n = el('div', 'uml-frame'); n.dataset.id = f.id; flag(n, 'bare', Boolean(f.bare)); place(n, f); const top = div('uml-frametop'); top.append(el('span', 'uml-frametitle', f.title));
      if (!none(f.count)) top.append(el('span', 'uml-framecount', String(f.count))); n.append(top); return n;
    }));
  }

  /* ---- lines: first what each looks like, as plain data; the same data = the same lines stay ---- */
  function plan() {
    const at = new Map(now.boxes.map((b) => [b.id, b])), floor = Math.max(0, ...now.boxes.map((b) => b.y + b.h)); const out = [];
    const name = (id, rowId) => { const b = at.get(id); const row = b && rowsOf(b).find((r) => r.id === rowId); return `${b?.title ?? id}${row ? `, ${row.text}` : ''}`; };
    const all = now.edges ?? [], few = !o.hops || none(o.picked) || all.length <= MANY;
    for (const e of all) {
      if (!few && e.from !== o.picked && e.to !== o.picked) continue;
      const a = at.get(e.from), b = at.get(e.to), own = !e.points?.length; if (own && !(a && b)) continue;
      const line = own ? curve(a, b, e, floor, o.maxRows) : throughPoints(e.points);
      const look = { tone: e.back ? 'status-warn' : 'text-muted', dash: null, head: 'filled', ...o.lookOf?.(e) }, filled = look.head === 'filled';
      const tips = [tipAt(line.end, line.prev, filled)]; if (e.both) tips.push(tipAt(line.start, line.next, filled));
      const says = [e.kind, e.label === e.kind ? null : e.label, none(e.n) ? null : `${count(e.n)} ${e.n === 1 ? 'link' : 'links'}`, e.mark?.text].filter(Boolean).join(', ');
      out.push({
        from: e.from, to: e.to, d: line.d, tips, filled, width: r2(widthOf(e)), dash: look.dash, label: e.label || null, labelAt: e.labelAt ?? line.mid ?? null,
        title: `${name(e.from, e.fromRow)} ${e.both ? 'and' : 'to'} ${name(e.to, e.toRow)}${says ? `\n${says}` : ''}`,
        attrs: { 'data-from': e.from, 'data-to': e.to, 'data-back': Boolean(e.back), 'data-mark': e.mark?.code, 'data-kind': e.kind, 'data-n': e.n, 'data-both': e.both ? 1 : null, 'data-from-row': e.fromRow, 'data-to-row': e.toRow, 'data-tone': look.tone, 'data-keep': e.keep ? 1 : null },
      });
    }
    return out;
  }
  function drawLines() {
    art.setAttribute('width', String(now.w)); art.setAttribute('height', String(now.h)); const specs = plan(), sig = JSON.stringify(specs); if (sig === drawn) return;
    drawn = sig; lines = specs.map((s) => {
      const g = svg('g', { class: 'uml-edge', 'data-testid': 'uml-edge', ...s.attrs }), title = svg('title'), path = svg('path', { class: 'uml-line', d: s.d, 'stroke-width': s.width, 'stroke-dasharray': s.dash }); title.textContent = s.title;
      g.append(title, path, ...s.tips.map((d) => svg('path', { class: 'uml-tip', d, 'data-head': s.filled ? 'filled' : 'open' })));
      if (s.label && s.labelAt) { const t = svg('text', { class: 'uml-label', 'data-testid': 'uml-label', x: r2(s.labelAt[0]), y: r2(s.labelAt[1]), 'text-anchor': 'middle', 'dominant-baseline': 'central' }); t.textContent = s.label; g.append(t); }
      return { g, path, from: s.from, to: s.to, width: s.width };
    });
    art.replaceChildren(...lines.map((l) => l.g));
  }
  const touches = (l, id) => !none(id) && (l.from === id || l.to === id);
  function litOf(l) {
    if (touches(l, o.picked)) return 'own';
    if (o.hops && !none(o.picked)) return 'rest';
    if (hot !== null) return touches(l, hot) ? 'hot' : 'rest';
    return o.dim?.has(l.from) || o.dim?.has(l.to) ? 'dim' : null;
  }
  function light() {
    if (!none(o.picked) || !made.has(hot)) hot = null; const near = new Set();
    for (const l of lines) {
      const lit = litOf(l), strong = lit === 'own' || lit === 'hot'; if (lit) l.g.setAttribute('data-lit', lit); else l.g.removeAttribute('data-lit');
      l.path.setAttribute('stroke-width', String(strong ? Math.max(2.2, l.width) : l.width)); if (lit === 'hot') { near.add(l.from); near.add(l.to); }
    }
    for (const [id, entry] of made) flag(entry.el, 'near', near.has(id) && id !== hot);
  }
  // The pointer or the focus rests on a box: its lines light up. Passing over boxes lights nothing; leaving is seen at once.
  function point() {
    clearTimeout(wait); const id = hover ?? focused; if (hot !== null && hot !== id) { hot = null; light(); }
    if (id !== null && hot === null && none(o.picked)) wait = setTimeout(() => { hot = id; light(); }, HOVER_MS);
  }

  function draw() { root.style.setProperty('width', `${now.w}px`); root.style.setProperty('height', `${now.h}px`); drawFrames(); drawAll(); drawLines(); light(); }
  draw(); host.append(root);
  return {
    box: (id) => made.get(id)?.el ?? null,
    update(next, more = {}) { if (gone) return; clearTimeout(wait); now = next ?? now; o = { ...o, ...more }; draw(); point(); },
    destroy() { gone = true; clearTimeout(wait); root.remove(); made.clear(); lines = []; },
  };
}
