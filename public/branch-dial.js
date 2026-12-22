// Delta 2026-12-22 (T-0208 round 3): the dial of the Branches page. Rings are the stages, Local at the edge and main in the
// centre; one spoke per branch, its name level beside the circle, joined by a line; sectors are the projects in category parts,
// or the categories of one project. Zoom and pan are not known here (branch-zoom.js).
// Owner 12-22: "make the branch name horizontal / Make the circle larger / make category".
// Owner 12-22: "make teh circlar large if too macny brnaches / then add all tage to show all at once with color sections".
// Drawing only: branches.js keeps the choices and listens for clicks, hover and keys. Text goes in with textContent.

const SVG = 'http://www.w3.org/2000/svg';
export const KINDS = ['feature', 'fix', 'ci', 'docs', 'design', 'other'];
const STAGE_IDS = ['local', 'proof', 'pushed', 'pr', 'ci', 'review', 'dev', 'deployed', 'main'];
const HUES = 8; const RAD = Math.PI / 180;
const FROM = 13; const TO = 347; const GAP = 4; // degrees from 12 o'clock; the free part at the top holds the ring names
const RING = 17; // px between two rings, at least
const HUB = 60; // px from the centre to the last ring, at least
const BAND = 13; const OUT = 22; // px outside the last ring: the middle of the coloured band, its outer edge
const ROW = 18; const FS = 12; const EDGE = 4; // px: the height of a name, its font (data-fs), the free edge of the canvas
const LONGEST = 30; const SHORT = 132; const CHAR = 7.3; const WORD = 6.5; // a name in characters; the px it keeps when room is short; px per character
const MARK = 14; const CAM = 18; // px for the category mark in front of a name, for the camera sign after it
const LEAST = 280; const PART = 1; // px: the last ring, at least; degrees between two categories of one project
const REACH = 1.25; // the farthest corner of a mark, in its own size

export const mergeStage = (row) => (row.state !== 'merged' ? null : ['main', 'dev'].find((id) => row.cells?.[id]?.s === 'merged') ?? null);
export const markOf = (row, id) => { const c = row.cells[id]; return id === mergeStage(row) ? 'merge' : row.stuck?.stage === id && c.tone !== 'bad' ? 'stuck' : c.tone; };
export const kindOf = (row) => (KINDS.includes(row.kind) ? row.kind : 'other');
const nowOf = (row) => mergeStage(row) ?? row.at;
const isRunning = (row) => row.state === 'open' && row.cells?.[nowOf(row)]?.tone === 'run';
const alarmAt = (row) => row.stuck?.stage ?? (row.state === 'red' ? 'ci' : null); // the stage that needs a person: as large as the current one
const alarmWord = (row) => row.stuck?.word ?? (row.state === 'red' ? 'CI red' : null);
// The usual work folders and the date say nothing on the rim: they stay in the text and the tooltip, only the rest is drawn.
// Any other folder is part of the meaning (live/, integ/, fix/) and stays. Gives [text, drawn] pairs.
const nameParts = (name) => { const [, folder = '', date = '', rest] = /^([\w.-]+\/)?(\d{4}-\d{2}-\d{2}-)?(.*)$/s.exec(name); return rest ? [[folder, !/^(work|feature|feat)\/$/.test(folder)], [date, false], [rest, true]].filter(([t]) => t) : [[name, true]]; };
// What is said about the screenshots of a branch; nothing when they were not counted.
export const shotWords = (shots) => ({ missing: () => `Screenshots missing: ${shots.have} of ${shots.need}`, ok: () => `Screenshots ${shots.have}, ${shots.need} needed`, none_needed: () => 'None needed' }[shots?.state]?.() ?? '');
const lacksShots = (row) => row.shots?.state === 'missing' && mergeStage(row) == null;
const drawnLength = (name) => nameParts(name).reduce((n, [t, on]) => n + (on ? t.length : 0), 0);

// One small mark per category, so the tint is not the only sign: plus, cross, chevrons, lines, wave, dot.
const KIND_MARK = { feature: 'M5 1.5v7M1.5 5h7', fix: 'M2 2l6 6M8 2l-6 6', ci: 'M1.5 2l3 3-3 3M5.5 2l3 3-3 3', docs: 'M1.5 2.5h7M1.5 5h7M1.5 7.5h4.5', design: 'M1 6.5q2-5 4-1.5t4-1.5', other: 'M5 5h.01' };
export function kindMark(document, kind, colour) {
  const g = document.createElementNS(SVG, 'svg'); g.setAttribute('class', 'brkindmark'); g.setAttribute('viewBox', '0 0 10 10'); g.setAttribute('aria-hidden', 'true'); g.setAttribute('style', `--t:var(${colour})`); g.dataset.kind = kind;
  const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', KIND_MARK[kind]); g.append(p); return g;
}

// The css variable that holds the colour of one category in one project (branch-dial.css sets all 48).
export const tint = (hue, kind) => `--bd-${Number.isInteger(hue) && hue >= 0 ? hue % HUES : 0}-${KINDS.includes(kind) ? kind : 'other'}`;

// The names of one half, top to bottom: each as near as it can to the height it wants, ROW px apart, none further than `most` from the middle.
function spread(wanted, most) {
  const runs = []; // names that stand close together move as one, to the middle of what they want
  wanted.forEach((y, i) => { let run = { sum: y - ROW * i, n: 1 }; while (runs.length && runs.at(-1).sum / runs.at(-1).n > run.sum / run.n) { const b = runs.pop(); run = { sum: b.sum + run.sum, n: b.n + run.n }; } runs.push(run); });
  const low = -most; const high = most - ROW * (wanted.length - 1);
  return runs.flatMap((b) => Array(b.n).fill(Math.max(low, Math.min(high, b.sum / b.n)))).map((y, i) => y + ROW * i);
}
const nameCircle = (outer) => outer + Math.max(26, 0.06 * outer); // the names stand on this circle, the band ends at `outer`

// Where everything stands, in px from the top left of a canvas that is at least opts.width by opts.height, main in its middle.
// rows: in page order, each with its project in `repo`. opts.by 'kind' makes the sectors the categories; opts.stages: the rings.
// A spoke's name: x (where it starts on the right half, side 1, and ends on the left half, side -1), y (its middle), width, room (all there is);
// `line`: the two points of the line that joins spoke and name. The circle takes the free space and grows, with the canvas, when that is too little.
export function dialLayout(rows, opts = {}) {
  const ids = (opts.stages ?? STAGE_IDS).map((s) => s.id ?? s); const last = Math.max(1, ids.length - 1); let w = Math.floor((opts.width ?? 960) / 2); let h = Math.floor((opts.height ?? 960) / 2);
  const byKind = opts.by === 'kind'; const kindsIn = (list) => KINDS.filter((k) => list.some((r) => kindOf(r) === k)); const newest = (a, b) => (b.movedAt ?? 0) - (a.movedAt ?? 0);
  const groups = (byKind ? kindsIn(rows) : [...new Set(rows.map((r) => r.repo))]).map((key) => { const own = rows.filter((r) => (byKind ? kindOf(r) : r.repo) === key); return { key, count: own.length, parts: kindsIn(own).map((kind) => ({ kind, rows: own.filter((r) => kindOf(r) === kind).sort(newest) })) }; });
  const BIG = rows.length > 120 ? 5 : rows.length > 45 ? 6 : 7; const DOT = rows.length > 120 ? 2.2 : 3.2; const cuts = groups.reduce((n, g) => n + g.parts.length - 1, 0);
  const step = (TO - FROM - GAP * Math.max(0, groups.length - 1) - PART * cuts) / Math.max(1, rows.length); const spokes = []; const sectors = []; let a = FROM;
  for (const { key, count, parts } of groups) {
    const sector = { key, from: a, to: a, count, parts: [] };
    parts.forEach((part, i) => {
      if (i) a += PART; const from = a;
      for (const r of part.rows) {
        const at = Math.max(0, ids.indexOf(nowOf(r))); const alarm = alarmAt(r); const merged = mergeStage(r) != null; const nodes = [];
        ids.forEach((id, k) => {
          const tone = r.cells?.[id]?.tone ?? 'none'; const now = k === at; const big = now || id === alarm;
          if (big || (tone !== 'none' && tone !== 'na' && !(merged && k > at && tone !== 'good'))) nodes.push({ stage: id, k, size: big ? BIG : DOT, r: (big ? BIG : DOT) * REACH, now });
        });
        const chars = drawnLength(r.branch); const more = 8 + MARK + (lacksShots(r) ? CAM : 0); const word = alarmWord(r); const angle = a + step / 2;
        // full: the name up to LONGEST characters, which the circle makes room for; whole: all of it, drawn when there is room anyway
        spokes.push({ id: r.id, repo: r.repo, kind: part.kind, sector: key, angle, side: angle > 180 ? -1 : 1, at, nodes, word: word ? word.length * WORD + 6 : 0, full: Math.min(LONGEST, chars) * CHAR + more, whole: chars * CHAR + more }); a += step;
      }
      sector.parts.push({ kind: part.kind, from, to: a, count: part.rows.length });
    });
    sector.to = a; sectors.push(sector); a += GAP;
  }

  // The least radius of each ring: two marks that stand on it, one after the other, stay apart.
  const need = ids.map(() => 0);
  ids.forEach((_, k) => { let before = null; for (const s of spokes) { const n = s.nodes.find((x) => x.k === k); if (!n) continue; if (before) need[k] = Math.max(need[k], (before.n.r + n.r + 1) / (2 * Math.sin(Math.min(180, s.angle - before.angle) * RAD / 2))); before = { n, angle: s.angle }; } });
  // Marks on main stand on two circles by turns when that needs less room: the second one lies inside the ring.
  const onMain = spokes.map((s) => ({ s, n: s.nodes.find((x) => x.k === last) })).filter((x) => x.n); const inner = 2 * BIG * REACH + 1;
  const two = [0, 1].map((side) => { let most = 0; const list = onMain.filter((_, i) => i % 2 === side); list.forEach((x, i) => { if (i) most = Math.max(most, (list[i - 1].n.r + x.n.r + 1) / (2 * Math.sin(Math.min(180, x.s.angle - list[i - 1].s.angle) * RAD / 2))); }); return most; });
  const staggered = Math.max(two[0], Math.max(HUB, two[1]) + inner); const stagger = last > 0 && staggered < need[last]; if (stagger) { need[last] = staggered; onMain.forEach((x, i) => { x.n.inside = i % 2 ? inner : 0; }); }
  // From main outward: each ring at its even share of the way, but never too close to the one inside it or too small for its marks.
  const ringsAt = (R) => { const out = ids.map(() => 0); out[last] = Math.max(HUB, need[last]); for (let k = last - 1; k >= 0; k--) out[k] = Math.max(R - (R - out[last]) * k / last, need[k], out[k + 1] + RING); return out; };

  // The names for a circle whose band ends at `outer`: heights in the order of the spokes, then x from the circle at that height,
  // but never nearer the middle than the end of the spoke: its line would run through the name.
  // The fuller the half, the more its first and last name stay inside the height of the circle (half a row at most).
  const halves = [spokes.filter((s) => s.side > 0), spokes.filter((s) => s.side < 0).reverse()];
  const placesAt = (outer) => { const far = nameCircle(outer); return halves.flatMap((half) => spread(half.map((s) => -far * Math.cos(s.angle * RAD)), far - ROW / 2 * Math.min(1, ROW * half.length / (1.96 * far))).map((y, i) => ({ s: half[i], y, x: Math.max(Math.sqrt(far * far - Math.max(0, Math.abs(y) - ROW / 2) ** 2), outer * Math.abs(Math.sin(half[i].angle * RAD))) }))); };
  const fits = (outer, said) => placesAt(outer).every(({ s, x }) => x + s.full + (said ? s.word : 0) <= w - EDGE);
  // The largest circle that leaves room for all names and alarm words; then for the names alone; then its least size, and long names are cut.
  const crowd = ROW * Math.max(...halves.map((x) => x.length)) / 1.96; // both halves full: the name circle has this radius
  let most = h; while (most > 1 && nameCircle(most) > h - ROW / 2 - 1) most--;
  const least = Math.max(LEAST + OUT, ringsAt(0)[0] + OUT, crowd / 1.06 > 26 / 0.06 ? crowd / 1.06 : crowd - 26); const floor = Math.max(least, Math.min(most, Math.ceil(0.86 * h), w - 200));
  let outer = null; for (const said of [true, false]) for (let o = most; outer == null && o >= floor; o--) if (fits(o, said)) outer = o;
  // A joining line stays outside the band when the name lies beyond the tangent at the end of its spoke; such lines never cross either.
  const clear = (o) => placesAt(o).every(({ s, x, y }) => Math.sin(s.angle * RAD) * s.side * x - Math.cos(s.angle * RAD) * y >= o - 0.05);
  outer = Math.ceil(outer ?? floor); while (!clear(outer)) outer = Math.ceil(outer * 1.01);
  const rings = ringsAt(outer - OUT); const R = rings[0]; const R0 = rings[last]; const nameR = nameCircle(outer); const grown = outer > most; const places = placesAt(outer);
  if (grown) h = Math.max(h, Math.ceil(nameR + ROW / 2 + 12));
  for (const { s, x } of places) w = Math.max(w, Math.ceil(x + (grown ? s.full + s.word : Math.min(SHORT, s.full)) + EDGE));
  for (const { s, x, y } of places) {
    // Where room is short the alarm word goes first (the mark and the card still tell it), then the end of the name.
    const free = w - EDGE - x; if (free < s.full + s.word) s.word = 0; const [x0, y0] = at(w, h, s.angle, outer); const round = (v) => Math.round(v * 10) / 10;
    s.name = { x: round(w + s.side * x), y: round(h + y), width: Math.min(s.whole + s.word, free), room: free }; s.line = [[x0, y0], [s.name.x, s.name.y]];
  }
  for (const s of spokes) for (const n of s.nodes) [n.x, n.y] = at(w, h, s.angle, n.from = rings[n.k] - (n.inside ?? 0));
  return { spokes, sectors, step, R, R0, hub: R0 - (stagger ? inner : 0) - BIG * REACH - 5, rings, outer, nameR, cx: w, cy: h, width: 2 * w, height: 2 * h, grown };
}
function at(cx, cy, deg, r) { const t = (deg - 90) * RAD; return [cx + Math.cos(t) * r, cy + Math.sin(t) * r].map((v) => Math.round(v * 10) / 10); }

let serial = 0;
// The dial. rows: the branches to draw, in page order, each with `repo` (`pale: true` = drawn grey). opts, all optional:
//   document; width, height: the free space; zoom: the one project it shows (sectors = categories); hue(repo); open: row id;
//   moved: Set of row ids whose stage changed; animate(row).
export function drawDial(view, rows, opts = {}) {
  const document = opts.document ?? globalThis.document;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const svg = (tag, attrs = {}, ...kids) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v); n.append(...kids); return n; };
  const words = (x, y, cls, text) => { const t = svg('text', { x, y, class: cls }); t.textContent = text; return t; };
  const stages = view.stages ?? []; const last = stages.length - 1; const zoom = opts.zoom ?? null; const row = new Map(rows.map((r) => [r.id, r])); const hue = opts.hue ?? (() => 0);
  const lay = dialLayout(rows, { stages, width: opts.width, height: opts.height, by: zoom ? 'kind' : 'repo' }); const { cx, cy, R, R0, rings } = lay; const uid = `brb${++serial}`;
  const point = (deg, r) => at(cx, cy, deg, r).join(' ');
  const arc = (from, to, r, back = false) => `M${point(back ? to : from, r)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} ${back ? 0 : 1} ${point(back ? from : to, r)}`;

  // One mark: the shape tells the tone, as in the legend.
  const mark = (tone, n) => {
    const g = svg('g', { transform: `translate(${n.x} ${n.y})` }); g.dataset.g = tone; const s = n.size;
    if (tone === 'bad') g.append(svg('rect', { x: -s * 0.88, y: -s * 0.88, width: s * 1.76, height: s * 1.76, rx: 1 }));
    else if (tone === 'stuck') g.append(svg('path', { d: `M0 ${-s * 1.2}L${s * 1.05} ${s * 0.68}H${-s * 1.05}Z` }));
    else if (tone === 'info') g.append(svg('path', { d: `M0 ${-s * 1.15}L${s * 1.15} 0L0 ${s * 1.15}L${-s * 1.15} 0Z` }));
    else if (tone === 'run') g.append(svg('circle', { r: s, class: 'brhole' }), svg('circle', { r: s * 0.42 }));
    else if (tone === 'merge') g.append(svg('circle', { r: s, class: 'brhole' }), svg('path', { class: 'brmergeline', d: `M${-s * 0.4} ${-s * 0.5}V${s * 0.55}M${-s * 0.4} ${-s * 0.35}Q${-s * 0.35} ${s * 0.25} ${s * 0.5} ${s * 0.2}` }));
    else g.append(svg('circle', { r: s, class: tone === 'good' ? null : 'brhole' }));
    return g;
  };

  const box = el('div', 'brdial'); for (const [k, v] of [['cx', cx], ['cy', cy], ['r', lay.outer], ['fs', FS]]) box.dataset[k] = String(v); box.style.setProperty('width', `${lay.width}px`); box.style.setProperty('height', `${lay.height}px`);
  const sweep = el('div', 'brsweep'); for (const [k, v] of [['left', cx - R], ['top', cy - R], ['width', 2 * R], ['height', 2 * R]]) sweep.style.setProperty(k, `${v.toFixed(1)}px`);
  sweep.style.setProperty('--ph', `${-(Date.now() % 8000)}ms`);
  const n = (k) => rows.filter((r) => r.state === k).length; const art = svg('svg', { class: 'brdialsvg', width: lay.width, height: lay.height, role: 'img',
    'aria-label': `Branches by stage${zoom ? ` in ${zoom}` : ''}: ${['red', 'stuck', 'open', 'quiet', 'merged'].map((k) => `${n(k)} ${k}`).join(', ')}. The names around it are buttons.` });

  lay.sectors.forEach((s, i) => {
    // The colour of the project in one strength per category, feature the strongest; the thin line has the tint of the spokes.
    const own = hue(zoom ?? s.key); const g = svg('g', { class: 'brband', style: `--p:var(${tint(own, 'feature')});transform-origin:${cx}px ${cy}px` }); g.dataset.sector = s.key;
    for (const q of s.parts) {
      const part = svg('g', { class: 'brpart', style: `--t:var(${tint(own, q.kind)})` }); part.dataset.part = q.kind; const big = q.to - q.from > 180 ? 1 : 0; const tip = svg('title'); tip.textContent = zoom ? `${q.kind}, ${q.count}` : `${s.key}, ${q.kind}, ${q.count} of ${s.count}`;
      part.append(svg('path', { class: 'brwedge', d: `${arc(q.from, q.to, R)}L${point(q.to, R0)}A${R0} ${R0} 0 ${big} 0 ${point(q.from, R0)}Z` }), svg('path', { class: 'brrim', d: arc(q.from, q.to, R + BAND) }), svg('path', { class: 'brrimline', d: arc(q.from, q.to, R + 4) }), tip); g.append(part);
    }
    // The name runs along the band, never upside down; a sector too short for it keeps its colour and the tooltip.
    const middle = (s.from + s.to) / 2; const low = middle > 90 && middle < 270; const room = (s.to - s.from) * RAD * (R + BAND);
    if (room > s.key.length * 6.6 + 12) { const id = `${uid}-${i}`; const line = svg('path', { id, class: 'brguide', d: arc(s.from, s.to, R + BAND + (low ? 5 : -3), low) }); const p = svg('textPath', { href: `#${id}`, startOffset: '50%' }); p.textContent = s.key; g.append(line, svg('text', { class: 'brbandname' }, p)); }
    art.append(g);
  });
  stages.forEach((s, k) => { if (k < last) art.append(svg('circle', { class: 'brring', cx, cy, r: rings[k] })); });

  const names = el('div', 'brnames');
  for (const p of lay.spokes) {
    const r = row.get(p.id); const colour = `--t:var(${r.pale ? '--border-strong' : tint(hue(p.repo), p.kind)})`; const running = isRunning(r);
    const g = svg('g', { class: 'brspoke', style: colour }); g.dataset.spoke = p.id; g.dataset.state = r.state; if (r.pale) g.dataset.pale = '1'; if (opts.open === p.id) g.dataset.open = '1';
    const here = p.nodes.find((x) => x.now); const line = (from, to) => `M${point(p.angle, from)}L${point(p.angle, to)}`;
    if (!mergeStage(r) && p.at < last) g.append(svg('path', { class: 'brahead', d: line(here.from, R0) }));
    if (p.at > 0) g.append(svg('path', { class: `brway${running ? ' brrunning' : opts.animate?.(r) ? ' brgrow' : ''}`, d: line(R, here.from), pathLength: running ? null : '1' }));
    g.append(svg('path', { class: 'brlead', d: `M${p.line[0].join(' ')}L${p.line[1].join(' ')}` }));
    g.append(svg('path', { class: 'brhit', d: line(R, Math.min(rings[1] ?? R, here.from)), style: `stroke-width:${Math.max(5, Math.min(16, lay.step * RAD * (R + rings[p.at]) / 2)).toFixed(1)}` }));
    for (const q of p.nodes) {
      if (q.now && running) g.append(svg('circle', { class: 'brpulse', cx: q.x, cy: q.y, r: q.size + 4 }));
      const m = mark(markOf(r, q.stage), q); m.dataset.node = q.stage; if (q.now) m.dataset.now = '1'; g.append(m);
    }
    if (opts.moved?.has(p.id) && p.at > 0) { const q = here; const [x0, y0] = at(cx, cy, p.angle, R); g.append(svg('circle', { class: 'brmove', cx: q.x, cy: q.y, r: 5, style: `--dx:${(x0 - q.x).toFixed(1)}px;--dy:${(y0 - q.y).toFixed(1)}px` })); }
    art.append(g);

    const left = p.side < 0; const b = el('button', 'brbranch'); b.setAttribute('type', 'button'); b.dataset.row = p.id; b.dataset.key = `b:${p.id}`; b.dataset.state = r.state; if (left) b.dataset.left = '1'; if (r.pale) b.dataset.pale = '1'; if (opts.open === p.id) b.dataset.open = '1';
    // left and top: the point where its line ends; the css puts the name beside it, on the left half with its end there.
    for (const [k, v] of [['left', `${p.name.x}px`], ['top', `${p.name.y}px`], ['max-width', `${Math.floor(p.name.room)}px`]]) b.style.setProperty(k, v);
    b.title = r.branch; b.setAttribute('aria-expanded', String(opts.open === p.id)); b.setAttribute('aria-label', [r.branch, p.repo, p.kind, r.state, alarmWord(r) ?? r.cells?.[nowOf(r)]?.word, lacksShots(r) ? shotWords(r.shots) : null].filter(Boolean).join(', '));
    const name = el('span', 'brname'); for (const [t, on] of nameParts(r.branch)) name.append(el('span', on ? '' : 'brpre', t)); b.append(kindMark(document, p.kind, r.pale ? '--border-strong' : tint(hue(p.repo), p.kind)), name); if (lacksShots(r)) { const c = el('span', 'brcam'); c.title = shotWords(r.shots); c.append(svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: 'M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z' }), svg('circle', { cx: 12, cy: 13, r: 3 }))); b.append(c); }
    const say = p.word ? alarmWord(r) : null; if (say) b.append(el('span', 'brsay', say)); names.append(b);
  }
  stages.forEach((s, k) => { if (k < last) art.append(words(cx, cy - rings[k] + 4, 'brringname', s.label)); });
  const hub = svg('g', { class: 'brhub' }, svg('circle', { cx, cy, r: lay.hub }), words(cx, cy + (zoom ? -2 : 5), 'brhubname', stages.at(-1)?.label ?? '')); hub.dataset.hub = '1'; if (zoom) { hub.dataset.back = '1'; hub.append(words(cx, cy + 15, 'brhubsub', 'Show all')); } art.append(hub);
  box.append(sweep, art, names); return box;
}
