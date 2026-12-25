// Δ 2026-12-24 (T-0241): draws one chain level (public/docs-flow-layout.js) as a UML activity diagram, with the level chips above and the
// sources below. Every word comes from the flow model; text goes in by textContent only.
// Delta 2026-12-25 (T-0251): a step wears the classes of docs-box.css (uml-box, uml-head, uml-row), so the chain modes look like the file boxes.
import { COLOUR_CLASS, DEFAULT_LEGEND } from './chainflow.js';
import { diffOf, inForceOf, levelOf, stepsOf, wasWord } from './docs-flow-layout.js';
const NS = 'http://www.w3.org/2000/svg';
const colourOf = (model) => { const row = DEFAULT_LEGEND.find((l) => l.models.includes(model)); return row ? COLOUR_CLASS[row.colour] : 'm-none'; };
const clock = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const lines = (a, b) => (a === b ? `line ${a}` : `lines ${a} to ${b}`);
const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export function drawFlow(host, layout, { document, model, flow, inForce = model?.inForce, onLevel, onSource, onList }) {
  const set = (n, cls, testid, data = {}, words) => { if (cls) n.setAttribute('class', cls); if (testid) n.dataset.testid = testid; for (const [k, v] of Object.entries(data)) if (v != null && v !== false) n.dataset[k] = v === true ? '1' : String(v); if (words != null) n.textContent = words; return n; };
  const el = (tag, ...a) => set(document.createElement(tag), ...a);
  const svg = (tag, attrs = {}, ...a) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return set(n, ...a); };
  const tip = (g, words) => { if (words) g.append(svg('title', {}, null, null, {}, words)); };
  const sources = new Map((model.sources ?? []).map((s) => [s.key, s]));
  const nameOf = (key) => sources.get(key)?.name ?? key; const saidAt = (s) => (s?.line ? `${nameOf(s.key)} ${lines(s.line, s.line)}` : null);
  const go = (src) => { const id = src && sources.get(src.key)?.id; return id ? () => onSource?.({ key: src.key, line: src.line ?? null, id, name: nameOf(src.key) }) : null; };
  const level = levelOf(model, flow), now = inForceOf(model, inForce), steps = stepsOf(model, level);
  const root = el('div', 'dfw dual'); root.dataset.flow = flow ?? ''; // .dual carries the model colours of theme.css
  root.style.setProperty('--dfw-w', `${layout.w}px`);

  /* level chips */
  const bar = el('div', 'dfw-levels'); bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Chain level');
  for (const l of [...(model.levels ?? [])].sort((a, b) => Boolean(a.retired) - Boolean(b.retired))) {
    const own = l === now, n = own ? 0 : diffOf({ steps: stepsOf(model, l) }, now && { steps: stepsOf(model, now) }).length;
    const words = own ? 'in force' : l.retired ? `retired${l.sameAs ? `, same as ${levelOf(model, l.sameAs)?.label ?? l.sameAs}` : ''}` : n ? `${n} differ` : '';
    const b = el('button', 'dfw-level', 'docs-level', { flow: l.flow, inforce: own, retired: l.retired, differ: now && !own ? n : null }); b.type = 'button'; b.setAttribute('aria-pressed', String(l.flow === flow));
    if (own) b.append(el('span', 'dfw-dot')); b.append(el('span', null, null, {}, l.label ?? l.flow)); if (words) b.append(el('span', 'dfw-sub', null, {}, `${own ? '' : ', '}${words}`));
    b.addEventListener('click', () => onLevel?.(l.flow)); bar.append(b);
  }
  if (!now) bar.append(el('span', 'dfw-nolevel', 'docs-level-unread', {}, 'level not readable'));
  root.append(bar);

  /* what could not be read */
  const unread = [...(model.unread ?? [])]; if (!steps.length && !unread.some((u) => u.what === 'models')) unread.unshift({ what: 'models', key: 'skill', why: `no steps for ${level?.label ?? flow}` });
  if (steps.length && layout.unplaced.length) unread.push({ what: 'place', why: `no place in the diagram for ${list(layout.unplaced)}; see the table` });
  if (steps.length && layout.unrouted.length) unread.push({ what: 'lines', why: `no line drawn for ${list(layout.unrouted)}` });
  const WHAT = { models: 'The flows', order: 'The order', role: 'A role', said: 'A guard', 'level lines': 'The level lines' };
  const gaps = el('div', 'dfw-gaps');
  for (const u of unread.filter((x) => !x.flow || x.flow === flow)) { // one column that is gone is said at its own level only
    const s = sources.get(u.key), where = u.why === 'no source configured' ? `docs.flows.${u.key}` : [s?.name, u.line && `line ${u.line}`].filter(Boolean).join(' ');
    gaps.append(el('p', `dfw-unread${u.what === 'models' ? ' all' : ''}`, 'docs-flow-unread', { what: u.what }, u.key ? `${WHAT[u.what] ?? u.what}${u.guard ? ` [${u.guard}]` : ''} could not be read: ${u.why}${where ? ` (${where})` : ''}` : u.why.replace(/^./, (c) => c.toUpperCase())));
  }
  if (gaps.children.length) root.append(gaps);

  /* the diagram: lanes under, lines and signs in one svg, steps as buttons on top */
  if (layout.boxes.length) {
    const stage = el('div', 'dfw-stage', 'docs-flow'); stage.style.setProperty('--h', `${layout.h}px`); stage.setAttribute('role', 'group'); stage.setAttribute('aria-label', `Activity diagram, ${level?.label ?? flow}`);
    const box = (n, b) => { for (const k of ['x', 'y', 'w', 'h']) n.style.setProperty(`--${k}`, `${b[k]}px`); return n; };
    const of = (...t) => layout.boxes.filter((b) => t.includes(b.type));
    for (const b of of('lane')) {
      const lane = box(el('div', `dfw-lane ${colourOf(b.model)}`, 'docs-lane', { model: b.model ?? '', unread: b.model == null }), b), h = el('div', 'dfw-head'); h.style.setProperty('--head', `${b.head}px`);
      h.append(el('span', 'dfw-chip'), el('span', 'dfw-model', null, {}, b.model ?? 'could not be read')); lane.append(h); stage.append(lane);
    }
    const art = svg('svg', { width: layout.w, height: layout.h, viewBox: `0 0 ${layout.w} ${layout.h}` }, 'dfw-art');
    for (const a of layout.arrows) {
      const g = svg('g', {}, `dfw-arrow${a.loop ? ' loop' : ''}`, 'docs-flow-arrow', { from: a.edge.from, to: a.edge.to, kind: a.kind, loop: a.loop, after: a.edge.after }); g.setAttribute('aria-hidden', 'true');
      g.append(svg('path', { d: a.points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(''), fill: 'none' }, 'dfw-line'));
      const [[px, py], [x, y]] = a.points.slice(-2), dx = Math.sign(x - px), dy = Math.sign(y - py); // the head: 9 px back from its tip, closed; css fills it
      g.append(svg('path', { d: `M${x - 9 * dx - 4 * dy} ${y - 9 * dy - 4 * dx}L${x} ${y}L${x - 9 * dx + 4 * dy} ${y - 9 * dy + 4 * dx}Z` }, 'dfw-tip'));
      tip(g, [`${a.edge.from} to ${a.edge.to}${a.label ? ` ${a.label}` : ''}`, saidAt(a.said) ? `said at ${saidAt(a.said)}` : a.guard ? 'line not found' : null].filter(Boolean).join(', '));
      art.append(g);
    }
    for (const a of layout.arrows.filter((x) => x.label)) { // over the lines, so that a crossing line does not strike a guard out
      const [x, y] = a.labelAt; if (a.loop) { const g = svg('g', { transform: `translate(${x} ${y - 9})` }, 'dfw-loop', 'docs-loop'); g.setAttribute('aria-hidden', 'true'); g.append(svg('path', { d: 'M9 3.2A4 4 0 1 0 9.6 6.4', fill: 'none' }), svg('path', { d: 'M9.6 0.6V3.6H6.6', fill: 'none' })); art.append(g); }
      art.append(svg('text', { x: x + (a.loop ? 14 : 0), y }, `dfw-guard${a.loop ? ' loop' : ''}`, 'docs-guard', { guard: a.guard }, a.label));
    }
    for (const b of of('start', 'end', 'decision', 'fork', 'join')) {
      const g = svg('g', {}, `dfw-node ${b.type}`, 'docs-node', { type: b.type, at: b.role }), cx = b.x + b.w / 2, cy = b.y + b.h / 2, r = b.w / 2;
      if (b.type === 'start') g.append(svg('circle', { cx, cy, r: r - 1 }, 'full'));
      else if (b.type === 'end') g.append(svg('circle', { cx, cy, r: r - 1 }, 'ring'), svg('circle', { cx, cy, r: r - 6 }, 'full'));
      else if (b.type === 'decision') g.append(svg('path', { d: `M${cx} ${b.y}L${b.x + b.w} ${cy}L${cx} ${b.y + b.h}L${b.x} ${cy}Z` }, 'diamond'));
      else g.append(svg('rect', { x: b.x, y: b.y, width: b.w, height: b.h, rx: 2 }, 'full'));
      tip(g, b.type === 'decision' ? `decision after ${b.role}` : { start: 'start', end: 'end', fork: 'both start together', join: 'both must end' }[b.type]); art.append(g);
    }
    for (const b of of('note')) {
      const g = svg('g', {}, 'dfw-note', 'docs-note', { at: b.at, what: b.what, unread: b.unread }), f = 8, r = b.x + b.w;
      g.append(svg('path', { d: `M${b.tie[0].join(' ')}L${b.tie[1].join(' ')}` }, 'tie'), svg('path', { d: `M${b.x} ${b.y}H${r - f}L${r} ${b.y + f}V${b.y + b.h}H${b.x}Z` }, 'sheet'), svg('path', { d: `M${r - f} ${b.y}V${b.y + f}H${r}`, fill: 'none' }, 'fold'));
      g.append(svg('text', { x: b.x + 8, y: b.y + 15 }, null, null, {}, b.text)); tip(g, saidAt(b.said)); art.append(g);
    }
    stage.append(art);
    for (const b of of('step')) {
      const s = box(el('button', `dfw-step uml-box ${colourOf(b.model)}`, 'docs-step', { role: b.role, variant: b.variant, model: b.model, effort: b.effort, differ: Boolean(b.differ), unread: b.unread }), b); s.type = 'button';
      const what = b.model == null ? 'could not be read' : [b.model, b.effort].filter(Boolean).join(', '); const was = b.differ && `${b.differ.model}${b.differ.model === b.model ? `, ${b.differ.effort ?? 'no effort'}` : ''}`;
      const line = (cls, inner, words) => { const n = el('span', cls); n.append(el('span', inner, null, {}, words)); return n; };
      s.append(line('uml-head', 'uml-title', b.id), line('uml-row dfw-by', 'uml-text', what)); if (b.differ) s.append(line('uml-row dfw-was', 'uml-text', `in force: ${wasWord(b, b.differ)}`));
      s.setAttribute('aria-label', b.model == null ? `${b.id}, could not be read: ${b.unread}` : `${b.id}, model ${b.model}, ${b.effort ? `effort ${b.effort}` : 'no effort'}${b.differ ? `, differs from the level in force: ${was}` : ''}`);
      s.title = [b.unread, saidAt(b.src)].filter(Boolean).join(', ');
      const open = go(b.src); if (open) s.addEventListener('click', open); else s.setAttribute('aria-disabled', 'true'); stage.append(s);
    }
    root.append(stage);
  }

  /* the source line */
  const foot = el('div', 'dfw-sources', 'docs-sources');
  const part = (...kids) => { const p = el('span', 'dfw-part'); p.append(...kids); foot.append(p); };
  const source = (key, line, words) => { const open = go({ key, line }), n = el(open ? 'button' : 'span', open ? 'dfw-src link' : 'dfw-src', 'docs-source', { key, line }, words); if (open) { n.type = 'button'; n.addEventListener('click', open); } return n; };
  const at = steps.filter((s) => s.src?.line).map((s) => s.src); if (at.length) { const l = at.map((s) => s.line), a = Math.min(...l), z = Math.max(...l); part('Models: ', source(at[0].key, a, `${nameOf(at[0].key)} ${lines(a, z)}`)); }
  if (steps.length) {
    if (model.order?.read) part('Order: ', source(model.order.src.key, model.order.src.line, `${nameOf(model.order.src.key)} ${lines(model.order.src.line, model.order.src.line)}`)); else part('Order: could not be read');
    const said = (model.edges ?? []).map((e) => e.said).filter((s) => s?.line); const words = [source('desk', null, "Dev Desk's own list")];
    if (said.length) { const l = said.map((s) => s.line), a = Math.min(...l), z = Math.max(...l); words.push(', said at ', source(said[0].key, a, lines(a, z))); } part('Loops: ', ...words);
  }
  part('Level: ', source('word', null, inForce?.found ? (inForce.source === 'config' ? 'config' : 'word file') : 'not readable'));
  if (model.at) part(`read ${clock(model.at)}`);
  const more = (id, what, words, n) => { if (!n) return; const b = el('button', 'dfw-src link', id, {}, words); b.type = 'button'; b.addEventListener('click', () => onList?.(what)); part(b); };
  const f = (model.findings ?? []).length; more('docs-findings', 'findings', f === 1 ? '1 difference' : `${f} differences`, f);
  more('docs-notdrawn', 'notDrawn', `not drawn: ${model.notDrawn?.length}`, model.notDrawn?.length); more('docs-notcompared', 'notCompared', `not compared: ${model.notCompared?.length}`, model.notCompared?.length);
  root.append(foot);

  /* the same as a table */
  if (steps.length) {
    const d = el('details', 'dfw-table', 'docs-flow-table'), t = el('table'), h = el('tr'); d.append(el('summary', null, null, {}, 'As a table'), t);
    for (const c of ['Role', 'Round', 'Model', 'Effort', 'Source line']) { const th = el('th', null, null, {}, c); th.setAttribute('scope', 'col'); h.append(th); } t.append(h);
    for (const s of steps) { const r = el('tr'); for (const c of [s.role, s.variant ?? '', s.model ?? `could not be read: ${s.unread ?? ''}`, s.effort ?? 'none', saidAt(s.src) ?? '']) r.append(el('td', null, null, {}, c)); t.append(r); }
    root.append(d);
  }
  host.replaceChildren(root);
  return { box: (id) => layout.boxes.find((b) => b.id === id || b.role === id) ?? null, destroy() { root.remove(); } };
}
