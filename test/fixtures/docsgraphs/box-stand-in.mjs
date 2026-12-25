// T-0252: a stand-in for the box drawer of the Docs tab (public/docs-box.js, T-0251): the same exports and the same DOM names, no look and no curves.
// contract.mjs holds what both must do. Names and texts come from the caller.
export const BOX = { head: 32, row: 19, foot: 1 };
const shown = (box, max) => (box.rows.length > max ? max + 1 : box.rows.length); // the last one is then the "n more" row
export const heightOf = (box, max = Infinity) => BOX.head + BOX.row * shown(box, max) + (box.mark || box.foot ? BOX.row : BOX.foot);
export function rowY(box, rowId, max = Infinity) {
  const i = rowId == null ? -1 : box.rows.findIndex((r) => r.id === rowId);
  return i < 0 ? BOX.head / 2 : BOX.head + BOX.row * (Math.min(i, max) + 0.5);
}
const SVG = 'http://www.w3.org/2000/svg';

export function drawBoxes(host, first, firstOpts) {
  let placed = first, opts = { maxRows: Infinity, ...firstOpts }; const { document } = opts, kept = new Map();
  const make = (tag, cls, text, data = {}) => { const n = document.createElement(tag); n.className = cls; if (text) { n.textContent = text; n.title = text; } Object.assign(n.dataset, data); return n; };
  const svgOf = (tag, attrs) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
  const markOf = (mark) => (mark ? [make('span', 'uml-mark', mark.text)] : []);
  const root = make('div', 'uml-stage'), lines = svgOf('svg', { class: 'uml-lines' }); root.append(lines); host.append(root);

  const fill = (el, b) => {
    const head = make('button', 'uml-head', b.title), rows = b.rows.slice(0, opts.maxRows), cut = b.rows.length - rows.length; head.type = 'button';
    const rowEls = rows.map((r) => { const n = make('div', 'uml-row', '', { row: r.id, ...(r.mark ? { mark: r.mark.code } : {}) }); n.append(make('span', 'uml-text', r.text), ...markOf(r.mark)); return n; });
    if (cut > 0) rowEls.push(make('div', 'uml-row uml-more', `${cut} more`));
    const foot = make('div', 'uml-foot'); foot.append(...markOf(b.mark), ...(b.foot ? [make('span', 'uml-foot-text', b.foot)] : []));
    el.replaceChildren(head, ...rowEls, ...(b.mark || b.foot ? [foot] : [])); if (b.mark) el.dataset.mark = b.mark.code; else delete el.dataset.mark;
    return head;
  };
  const add = (id) => {
    const el = make('div', 'uml-box', '', { testid: 'uml-box', id }), rowAt = (ev) => ev.target.closest('[data-row]')?.dataset.row ?? null;
    el.addEventListener('click', (ev) => opts.onPick?.(id, rowAt(ev), ev)); el.addEventListener('dblclick', (ev) => opts.onOpen?.(id, rowAt(ev), ev));
    el.addEventListener('contextmenu', (ev) => { ev.preventDefault(); opts.onMenu?.(id, ev.clientX, ev.clientY, rowAt(ev), ev); }); root.append(el);
    return { el, key: null, head: null };
  };
  const line = (e) => {
    const g = svgOf('g', { class: 'uml-edge' }); Object.assign(g.dataset, { from: e.from, to: e.to, back: String(Boolean(e.back)), ...(e.mark ? { mark: e.mark.code } : {}) });
    const at = (id, end) => { const b = placed.boxes.find((x) => x.id === id); return [end ? b.x : b.x + b.w, b.y + BOX.head / 2]; };
    const points = e.points ?? [at(e.from, 0), at(e.to, 1)], [x, y] = points.at(-1);
    g.append(svgOf('path', { class: 'uml-line', d: `M${points.map((p) => p.join(' ')).join(' L')}`, fill: 'none' }), svgOf('path', { class: 'uml-tip', d: `M${x - 5} ${y - 4} L${x} ${y} L${x - 5} ${y + 4}` }));
    if (e.label && e.labelAt) { const t = svgOf('text', { class: 'uml-label', x: e.labelAt[0], y: e.labelAt[1], 'text-anchor': 'middle' }); t.textContent = e.label; g.append(t); }
    return g;
  };
  const draw = () => {
    for (const [k, v] of [['width', placed.w], ['height', placed.h]]) { root.style.setProperty(k, `${v}px`); lines.setAttribute(k, v); }
    for (const [id, k] of kept) if (!placed.boxes.some((b) => b.id === id)) { k.el.remove(); kept.delete(id); }
    for (const b of placed.boxes) {
      const k = kept.get(b.id) ?? add(b.id); kept.set(b.id, k); const key = JSON.stringify([b.title, b.kind, b.mark, b.foot, b.rows, opts.maxRows]);
      if (k.key !== key) { const had = k.el.contains(document.activeElement); k.head = fill(k.el, b); k.key = key; if (had) k.head.focus(); }
      for (const [p, v] of [['left', b.x], ['top', b.y], ['width', b.w], ['height', b.h]]) k.el.style.setProperty(p, `${v}px`);
      k.head.setAttribute('aria-pressed', String(opts.picked === b.id)); k.el.classList.toggle('uml-dim', Boolean(opts.dim?.has(b.id)));
    }
    lines.replaceChildren(...placed.edges.map(line));
  };
  draw();
  return { box: (id) => kept.get(id)?.el ?? null, update(next, more = {}) { placed = next; opts = { ...opts, ...more }; draw(); }, destroy() { root.remove(); kept.clear(); } };
}
