// T-0252: the contract between the placement (public/docs-graphs-layout.js), the box drawer (public/docs-box.js, T-0251) and the diagrams page.
// checkPlaced measures a placed diagram, checkDrawer drives a drawer. Both answer a list of faults in words; an empty list is good.
// The sizes stand here as numbers of the contract; they are not read from the code that is checked.
import { makeDocument } from '../../fake-dom.mjs';

export const CHAR = 6.2, PAD = 8, LABEL_H = 14; // a label is 6.2 px a character + 8 wide and 14 high
const HARNESS_ROWS = 8, ROWS = 5, NEAR = 3, PORT = 10, EPS = 0.51;
export const maxRowsOf = (graph) => (graph.kind === 'harness' ? HARNESS_ROWS : ROWS);
const way = (e) => `${e.from}${e.fromRow ? `.${e.fromRow}` : ''}>${e.to}${e.label ? ` (${e.label})` : ''}`;
const hit = (a, b, by = 0) => a.x + by < b.x + b.w && b.x + by < a.x + a.w && a.y + by < b.y + b.h && b.y + by < a.y + a.h;
const segs = (e) => e.points.slice(1).map(([x2, y2], i) => { const [x1, y1] = e.points[i]; return { x1, y1, x2, y2, x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x1 - x2), h: Math.abs(y1 - y2), first: i === 0, last: i === e.points.length - 2 }; });
export const labelBox = (e) => { const w = e.label.length * CHAR + PAD; return { x: e.labelAt[0] - w / 2, y: e.labelAt[1] - LABEL_H / 2, w, h: LABEL_H }; };
const finite = (...n) => n.every((v) => typeof v === 'number' && Number.isFinite(v));

export function checkPlaced(placed, { graph, BOX, heightOf, rowY }) {
  const bad = [], max = maxRowsOf(graph), say = (s) => bad.push(s);
  if (!placed || !finite(placed.w, placed.h) || !Array.isArray(placed.boxes) || !Array.isArray(placed.edges)) return ['placed is not { w, h, boxes, edges }'];
  if (placed.maxRows !== max) say(`maxRows is ${placed.maxRows}, not ${max}`);
  const by = new Map(placed.boxes.map((b) => [b.id, b])), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (!same([...by.keys()].sort(), graph.boxes.map((b) => b.id).sort()) || by.size !== placed.boxes.length) return [...bad, 'the boxes are not those of the diagram'];
  if (!same(placed.edges.map(way), graph.edges.map(way))) return [...bad, 'the lines are not those of the diagram, in their order'];
  const stage = { x: 0, y: 0, w: placed.w, h: placed.h }, inStage = (r) => r.x >= -EPS && r.y >= -EPS && r.x + r.w <= stage.w + EPS && r.y + r.h <= stage.h + EPS;

  // boxes: size, place, order
  for (const g of graph.boxes) {
    const b = by.get(g.id); if (!finite(b.x, b.y, b.w, b.h)) return [...bad, `box ${g.id} has no place`];
    if (Object.keys(g).some((k) => !same(g[k], b[k]))) say(`box ${g.id} lost a field on the way`);
    const own = heightOf(g, max), crowd = Math.max(graph.edges.filter((e) => e.to === g.id && e.from !== g.id).length, graph.edges.filter((e) => e.from === g.id).length + graph.edges.filter((e) => e.from === g.id && e.to === g.id).length);
    if (b.h < own || (b.h > own && crowd * 16 + 16 <= own)) say(`box ${g.id} is ${b.h} high, not ${own}`); // higher only where more lines end than its side holds
    if (b.w < 148 || b.w > 288) say(`box ${g.id} is ${b.w} wide, not 148 to 288`);
    if (b.w !== placed.boxes[0].w) say(`box ${g.id} has a width of its own`);
    if (!inStage(b)) say(`box ${g.id} leaves the stage`);
  }
  placed.boxes.forEach((a, i) => placed.boxes.slice(i + 1).forEach((b) => { if (hit(a, b)) say(`box ${a.id} over box ${b.id}`); }));
  const bandBox = graph.place.map((band) => { const all = band.flat().map((id) => by.get(id)); return { top: Math.min(...all.map((b) => b.y)), foot: Math.max(...all.map((b) => b.y + b.h)) }; });
  bandBox.forEach((b, i) => { if (i && b.top <= bandBox[i - 1].foot) say(`band ${i + 1} is not below band ${i}`); });
  graph.place.forEach((band) => band.forEach((stack, c) => stack.forEach((id, s) => {
    const b = by.get(id); if (s && b.y <= by.get(stack[s - 1]).y) say(`${id} is not below ${stack[s - 1]}`);
    if (c && band[c - 1].length && b.x <= by.get(band[c - 1][0]).x) say(`${id} is not to the right of ${band[c - 1][0]}`);
    if (s && b.x !== by.get(stack[0]).x) say(`${id} is not in one column with ${stack[0]}`);
  })));

  // lines: right angles, ends on their boxes, through no box
  const ends = [], lines = [];
  for (const e of placed.edges) {
    const n = way(e), a = by.get(e.from), b = by.get(e.to);
    if (!Array.isArray(e.points) || e.points.length < 2 || !e.points.every((p) => p.length === 2 && finite(...p))) { say(`line ${n} has no points`); continue; }
    const ss = segs(e); lines.push({ e, n, ss });
    if (ss.some((s) => s.w > EPS && s.h > EPS)) say(`line ${n} is not made of level and upright parts`);
    for (const s of ss) {
      if (!inStage(s)) say(`line ${n} leaves the stage`);
      for (const q of placed.boxes) if (Math.max(s.x1, s.x2) > q.x + EPS && s.x < q.x + q.w - EPS && Math.max(s.y1, s.y2) > q.y + EPS && s.y < q.y + q.h - EPS) say(`line ${n} through box ${q.id}`);
    }
    const down = !e.fromRow && !e.toRow && e.points[0][1] === a.y + a.h, self = e.from === e.to;
    for (const [q, [x, y], row, right, end] of [[a, e.points[0], e.fromRow, true, 'start'], [b, e.points.at(-1), e.toRow, self, 'end']]) {
      if (down) { const at = end === 'start' ? q.y + q.h : q.y; if (Math.abs(y - at) > EPS || x < q.x || x > q.x + q.w) say(`${end} of line ${n} is not on box ${q.id}`); continue; }
      if (Math.abs(x - (right ? q.x + q.w : q.x)) > EPS || y <= q.y || y >= q.y + q.h) say(`${end} of line ${n} is not on the ${right ? 'right' : 'left'} side of box ${q.id}`);
      if (row && Math.abs(y - q.y - rowY(q, row, max)) > EPS) say(`${end} of line ${n} is not at row ${row}`);
      ends.push({ n, at: `${q.id} ${right ? 'right' : 'left'}`, row: row ?? null, y });
    }
  }
  const hidden = (id, row) => row && rowY(by.get(id), row, max) === BOX.head + BOX.row * (max + 0.5); // rows cut off share the "n more" row
  const oneRow = (p, q) => p.row && q.row && (p.row === q.row || (hidden(p.at.split(' ')[0], p.row) && hidden(q.at.split(' ')[0], q.row)));
  ends.forEach((p, i) => ends.slice(i + 1).forEach((q) => { if (p.at === q.at && !oneRow(p, q) && Math.abs(p.y - q.y) < PORT - EPS) say(`lines ${p.n} and ${q.n} meet ${p.at} ${Math.abs(p.y - q.y).toFixed(1)} px apart`); }));

  // no two lines on one track; lines that leave or reach one same row share only that first or last part
  const portOf = (l, s) => [...(s.first ? [`${l.e.from}|${l.e.fromRow}|right`] : []), ...(s.last ? [`${l.e.to}|${l.e.toRow}|${l.e.from === l.e.to ? 'right' : 'left'}`] : [])].filter((k) => !/\|(null|undefined|)\|/.test(k));
  lines.forEach((l, i) => lines.slice(i + 1).forEach((m) => {
    const on = l.ss.some((s) => m.ss.some((t) => {
      if (portOf(l, s).some((k) => portOf(m, t).includes(k))) return false;
      const run = (p, w) => Math.min(s[p] + s[w], t[p] + t[w]) - Math.max(s[p], t[p]);
      return (s.w > EPS && t.w > EPS && Math.abs(s.y - t.y) < NEAR && run('x', 'w') > 2) || (s.h > EPS && t.h > EPS && Math.abs(s.x - t.x) < NEAR && run('y', 'h') > 2);
    }));
    if (on) say(`lines ${l.n} and ${m.n} on one track`);
  }));

  // labels
  const at = new Map(graph.place.flatMap((band, b) => band.flatMap((st, c) => st.map((id) => [id, { b, c }])))), labels = [];
  for (const l of lines) {
    const { e, n } = l, f = at.get(e.from), t = at.get(e.to); if (!e.label) { if (e.labelAt) say(`line ${n} has a place for no label`); continue; }
    // only a line that stays in one gap (from a column to the next one, in another band) passes no box and may go without a label
    if (!e.labelAt) { if (f.c + 1 !== t.c || f.b === t.b) say(`label of line ${n} is left out`); continue; }
    if (!finite(...e.labelAt)) { say(`label of line ${n} has no place`); continue; }
    labels.push({ l, n, r: labelBox(e) });
  }
  const heads = (placed.heads ?? []).map((h) => ({ x: h.x, y: h.y, w: Math.max(h.w, 1), h: LABEL_H, text: h.text }));
  if (!same(heads.map((h) => h.text), [...(graph.heads ?? []), ...(graph.bands ?? []).filter(Boolean)])) say('the heads are not those of the diagram');
  for (const h of heads) { if (!finite(h.x, h.y, h.w) || !inStage(h)) say(`head ${h.text} leaves the stage`); for (const b of placed.boxes) if (hit(h, b)) say(`head ${h.text} on box ${b.id}`); for (const l of lines) if (l.ss.some((s) => hit(h, s))) say(`line ${l.n} through head ${h.text}`); }
  const under = (r, s) => s.x < r.x + r.w && s.x + s.w > r.x && s.y < r.y + r.h && s.y + s.h > r.y;
  labels.forEach(({ l, n, r }, i) => {
    if (!inStage(r)) say(`label of line ${n} leaves the stage`);
    if (!l.ss.some((s) => { const [cx, cy] = l.e.labelAt; return cx >= s.x - r.w / 2 - PAD && cx <= s.x + s.w + r.w / 2 + PAD && cy >= s.y - LABEL_H && cy <= s.y + s.h + LABEL_H; })) say(`label of line ${n} is not at its line`);
    for (const b of placed.boxes) if (hit(r, b)) say(`label of line ${n} on box ${b.id}`);
    for (const h of heads) if (hit(r, h)) say(`label of line ${n} on head ${h.text}`);
    for (const m of labels.slice(i + 1)) if (hit(r, m.r)) say(`label of line ${n} on the label of line ${m.n}`);
    for (const m of lines) if (m !== l && m.ss.some((s) => under(r, s))) say(`line ${m.n} under the label of line ${n}`);
  });
  return [...new Set(bad)];
}

/* ---- the drawer ---- */
const data = (n, k) => n.dataset?.[k.replace(/-(\w)/g, (_, c) => c.toUpperCase())] ?? n.getAttribute?.(`data-${k}`) ?? null;
const walk = (n) => [...(n?.children ?? [])].flatMap((k) => [k, ...walk(k)]);
const cls = (n, c) => (n.getAttribute?.('class') ?? n.className ?? '').split(/\s+/).includes(c);
const sample = () => ({ w: 700, h: 320,
  boxes: [
    { id: 'one', title: 'First <b>box</b>', kind: 'step', mark: null, file: null, rows: [{ id: 'a', text: 'row & a', mark: null, t: null, file: null }, { id: 'b', text: 'row b', mark: { code: 'gone', text: 'file is gone' }, t: null, file: null }], x: 24, y: 24, w: 200, h: 71 },
    { id: 'two', title: 'Second box', kind: 'step', mark: { code: 'elsewhere', text: 'not visible from here' }, file: null, rows: [], x: 300, y: 24, w: 200, h: 51 },
    { id: 'many', title: 'Many rows', kind: 'end', mark: null, file: null, rows: [1, 2, 3, 4, 5].map((i) => ({ id: `m${i}`, text: `line ${i}`, mark: null, t: null, file: null })), x: 300, y: 140, w: 200, h: 109 },
  ],
  edges: [
    { from: 'one', fromRow: 'b', to: 'two', toRow: null, label: 'go <i>on</i>', back: false, mark: { code: 'unproven', text: 'proof line not found' }, points: [[224, 84], [262, 84], [262, 40], [300, 40]], labelAt: [262, 62] },
    { from: 'many', fromRow: null, to: 'one', toRow: null, label: null, back: true, mark: null, points: [[500, 156], [520, 156], [520, 280], [12, 280], [12, 40], [24, 40]], labelAt: null },
    { from: 'one', fromRow: 'b', to: 'one', toRow: 'a', label: null, back: false, mark: null, points: [[224, 86], [238, 86], [238, 65], [224, 65]], labelAt: null },
    { from: 'two', fromRow: null, to: 'many', toRow: 'm5', label: 'own curve', back: false, mark: null, points: null, labelAt: null },
  ] });
const nums = (s) => (String(s ?? '').match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

export async function checkDrawer(drawBoxes, { document = makeDocument(), BOX, heightOf, rowY } = {}) {
  const bad = [], ok = (yes, s) => { if (!yes) bad.push(s); }, calls = [], host = document.createElement('div'), mine = document.createElement('p');
  document.body.append(host); host.append(mine); const placed = sample(), opts = { document, maxRows: 3, toneOf: () => 2, sigilOf: () => '', picked: null, dim: null, hops: null, onPick: (id, row) => calls.push(['pick', id, row ?? null]), onOpen: (id) => calls.push(['open', id]), onMenu: (id, x, y) => calls.push(['menu', id, x, y]) };
  if (BOX) ok(BOX.head === 32 && BOX.row === 19 && BOX.foot === 1, 'BOX is not 32, 19, 1');
  const [one, two, many] = placed.boxes;
  if (heightOf) { ok(heightOf(one, 3) === 71, 'height with two rows is not 71'); ok(heightOf(two, 3) === 51, 'height with a mark in the foot is not 51'); ok(heightOf(many, 3) === 109, 'height with cut rows is not 109'); }
  if (rowY) { ok(rowY(one, null, 3) === 16, 'the title is not at 16'); ok(rowY(one, 'b', 3) === 60.5, 'the second row is not at 60.5'); ok(rowY(many, 'm5', 3) === 98.5, 'a cut row is not at the "n more" row'); }
  const d = drawBoxes(host, placed, opts); if (!d || !['box', 'update', 'destroy'].every((k) => typeof d[k] === 'function')) return [...bad, 'the answer is not { box, update, destroy }'];
  const all = () => walk(host), boxes = () => all().filter((n) => data(n, 'testid') === 'uml-box'), within = (id, c) => walk(d.box(id)).filter((n) => cls(n, c)), text = (n) => n?.textContent ?? '', head = (id) => within(id, 'uml-head')[0];
  const row = (id, r) => within(id, 'uml-row').find((n) => data(n, 'row') === r);

  ok([...host.children].length === 2 && [...host.children].includes(mine), 'the drawer does not add exactly one child to the host');
  ok(boxes().map((n) => data(n, 'id')).sort().join() === 'many,one,two', 'the boxes are not there by their id'); ok(d.box('nobody') === null, 'an unknown box is not null');
  if (placed.boxes.some((b) => !boxes().includes(d.box(b.id)) || !head(b.id))) return [...bad, 'box(id) is not the box with a uml-head'];
  for (const b of placed.boxes) {
    ok(within(b.id, 'uml-head').length === 1 && head(b.id).tagName.toUpperCase() === 'BUTTON', `box ${b.id} has not one button as its head`); ok(text(head(b.id)).includes(b.title), `the title of ${b.id} is not there as text`); ok(data(d.box(b.id), 'mark') === (b.mark?.code ?? null), `data-mark of box ${b.id}`);
    for (const [k, v] of [['left', b.x], ['top', b.y], ['width', b.w], ['height', b.h]]) ok(nums(d.box(b.id).style.getPropertyValue(k) || d.box(b.id).style[k])[0] === v, `${k} of box ${b.id} is not ${v}`);
  }
  ok(!all().some((n) => ['B', 'I'].includes(n.tagName.toUpperCase())), 'text became markup'); ok(!/undefined|null|NaN/.test(text(host)), 'an empty value is shown as a word');
  ok(row('one', 'a') && text(row('one', 'a')).includes('row & a'), 'the row text is not there'); ok(row('one', 'b') && data(row('one', 'b'), 'mark') === 'gone' && walk(row('one', 'b')).some((n) => cls(n, 'uml-mark') && text(n) === 'file is gone'), 'the mark of a row is not in words');
  ok(within('two', 'uml-mark').some((n) => text(n) === 'not visible from here') && !walk(head('two')).some((n) => cls(n, 'uml-mark')), 'the mark of a box is not in words in the foot');
  ok(!row('many', 'm4') && row('many', 'm3') && walk(d.box('many')).some((n) => text(n) === '2 more'), 'the rows over maxRows are not one "2 more" row');

  const edges = () => all().filter((n) => n.tagName.toLowerCase() === 'g' && cls(n, 'uml-edge')), part = (g, c) => walk(g).filter((n) => n.tagName.toLowerCase() === 'path' && cls(n, c));
  ok(edges().length === 4, `${edges().length} lines, not 4`);
  placed.edges.forEach((e) => {
    const n = `line ${e.from}>${e.to}`, g = edges().find((x) => data(x, 'from') === e.from && data(x, 'to') === e.to); if (!g) { ok(false, `${n} is not there`); return; }
    ok((data(g, 'back') === 'true' || data(g, 'back') === '') === e.back, `data-back of ${n}`); ok(data(g, 'mark') === (e.mark?.code ?? null), `data-mark of ${n}`);
    const [line] = part(g, 'uml-line'); ok(part(g, 'uml-line').length === 1 && part(g, 'uml-tip').length >= 1, `${n} has not one uml-line and a uml-tip`);
    const got = nums(line?.getAttribute('d')); ok(got.length >= 4 && got.every(Number.isFinite), `${n} is not drawn`); if (e.points) ok(got.join() === e.points.flat().join(), `${n} is not drawn exactly by its points`);
    if (e.labelAt) { const t = walk(g).find((x) => x.tagName.toLowerCase() === 'text'); ok(t && text(t).includes(e.label), `the label of ${n} is not there as text`); }
  });

  const fire = async (n, type, init, want) => { calls.length = 0; if (!n) return ok(false, `nothing to ${type}`); await document.fire(n, type, { button: 0, detail: 1, ...init }); ok(JSON.stringify(calls) === JSON.stringify(want), `${type} says ${JSON.stringify(calls)}, not ${JSON.stringify(want)}`); };
  await fire(head('one'), 'click', {}, [['pick', 'one', null]]); await fire(row('one', 'b'), 'click', {}, [['pick', 'one', 'b']]);
  await fire(head('two'), 'dblclick', { detail: 2 }, [['open', 'two']]); await fire(head('two'), 'contextmenu', { button: 2, clientX: 31, clientY: 47 }, [['menu', 'two', 31, 47]]);

  // a changed box is rebuilt alone, the others and the focus stay
  const was = new Map(placed.boxes.map((b) => [b.id, d.box(b.id)])), wasHead = head('two'); head('one').focus();
  const next = sample(); next.boxes[0].title = 'Changed'; next.boxes[2].x = 330; d.update(next, { ...opts, picked: 'one' });
  ok(text(head('one')).includes('Changed'), 'update does not show the new title'); ok(document.activeElement === head('one'), 'the focus is lost when a box is rebuilt'); ok(d.box('two') === was.get('two') && head('two') === wasHead, 'update makes a box again that did not change'); ok(nums(d.box('many').style.getPropertyValue('left') || d.box('many').style.left)[0] === 330, 'update does not move a box');
  head('two').focus(); d.update(next, opts); ok(document.activeElement === wasHead, 'the focus is lost when nothing changed'); ok(edges().length === 4, 'update draws the lines twice');
  next.boxes.pop(); next.edges = next.edges.slice(0, 1); d.update(next, opts); ok(d.box('many') === null && boxes().length === 2 && edges().length === 1, 'update keeps a box or a line that went away');
  d.destroy(); ok([...host.children].length === 1 && host.children[0] === mine, 'destroy does not leave the host as it was');
  return bad;
}

/* ---- the three shapes ---- */
// The three diagrams as the page gets them: boxes, rows, places and lines as in the real definitions; the words of the loops and the harness are made up.
// box: 'id rows'; line: 'from.row>to.row label' with "<" in front for a back line; the row name of a box is r1, r2, ...
const line = (s) => { const [, back, from, fromRow, to, toRow, label] = /^(<?)(\w+)(?:\.(\w+))?>(\w+)(?:\.(\w+))?(?: (.+))?$/.exec(s); return { from, fromRow: fromRow ?? null, to, toRow: toRow ?? null, label: label ?? null, back: back === '<', mark: null }; };
export function shape(kind, { heads = [], place, rows = {}, marks = {}, lines }) {
  const boxes = place.flat(2).map((id) => ({ id, title: `Box ${id}`, kind: 'step', mark: marks[id] ? { code: marks[id], text: marks[id] } : null, file: null, rows: Array.from({ length: rows[id] ?? 0 }, (_, i) => ({ id: `r${i + 1}`, text: `Row ${i + 1} of ${id}`, mark: null, t: null, file: null })) }));
  return { id: kind, title: kind, kind, at: 1, notes: [], heads, place, boxes, edges: lines.map(line) };
}
export const SHAPES = {
  process: shape('process', { rows: { rewrite: 1, plan: 2, check: 1, context: 1, build: 1, test: 1, run: 1, review: 1, final: 1, rework: 1, gate: 12 },
    place: [[['start', 'rewrite'], ['plan'], ['check', 'context'], ['build', 'test'], ['run'], ['review', 'final', 'rework']], [['gate'], ['push'], ['pr'], ['ci', 'redlogs'], ['merge'], ['devci']], [['awsbuild'], ['deploy'], ['checks'], ['live'], ['screen'], ['handoff']]],
    lines: ['start>rewrite', 'rewrite>plan', 'plan>check', '<check>plan revise', 'check>context need-context', '<context>plan', 'check>build ready', 'check>test ready', 'build>run', 'test>run', '<run>plan red', 'run>review green', 'review>final', 'final>rework rework', '<rework>run', 'run>final after rework',
      'gate>push', 'push>pr', 'pr>ci', 'ci>merge', 'merge>devci', 'devci>awsbuild', 'awsbuild>deploy', 'deploy>checks', 'checks>live', '<ci>redlogs red', '<devci>redlogs red', '<checks>redlogs red', '<redlogs>build', 'final>gate clear', 'live>screen', 'screen>handoff'] }),
  loops: shape('loops', { heads: ['Watch', 'Each day', 'On an event', 'By a session', 'Server side', 'Far or planned'],
    rows: { w1: 3, w2: 5, w3: 3, d1: 2, d2: 4, d3: 3, d4: 4, e1: 3, e2: 3, e3: 3, e4: 1, s1: 3, s2: 2, s3: 2, g1: 3, g2: 2, f2: 1, f4: 1, f5: 1 }, marks: { e3: 'elsewhere', e4: 'off', s1: 'session', s2: 'session', s3: 'session', g2: 'elsewhere', f1: 'elsewhere', f2: 'elsewhere', f3: 'elsewhere', f4: 'planned', f5: 'planned' },
    place: [[['w1', 'w2', 'w3'], ['d1', 'd2', 'd3', 'd4'], ['e1', 'e2', 'e3', 'e4'], ['s1', 's2', 's3'], ['g1', 'g2'], ['f1', 'f2', 'f3', 'f4', 'f5']]],
    lines: ['<g1>s2 red', 's1>g1 PR', 'g1>g2 green dev', 'd4>s2 lesson rows', 'w1.r3>w1.r1', 'w2.r5>w2.r1', 'w3.r3>w3.r1', 'd1.r2>d1.r1', 'd2.r4>d2.r1', 'd3.r3>d3.r1', 'd4.r4>d4.r1', 'e1.r3>e1.r1', 'e2.r3>e2.r1', 'e3.r3>e3.r1', 's1.r3>s1.r1', 's2.r2>s2.r1', 's3.r2>s3.r1', 'g1.r3>g1.r1', 'g2.r2>g2.r1'] }),
  harness: shape('harness', { rows: { near: 2, seats: 1, hands: 8, work: 2, hall: 1, belt: 1, far: 1 }, marks: { near: 'elsewhere', far: 'elsewhere' },
    place: [[['person'], ['near'], ['seats'], ['hands'], ['desk']], [['work'], ['belt'], ['hall'], ['far']]],
    lines: ['person>near prompt', 'near>seats relay', 'near.r2>desk reply rows', 'seats.r1>hands start', 'hands>desk tickets', 'hands.r3>work commit', 'work.r1>hall push', 'hall>belt jobs', 'belt>hall result', 'hall.r1>far green'] }),
};
