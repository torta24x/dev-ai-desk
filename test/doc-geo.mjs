// Shared by DOC-T8 to DOC-T11 (T-0241): made-up maps and flow models in the shape of the contract, and a ruler: what lies over what is measured on
// the boxes, the lines and the labels that come out, never read from a constant of the code. All names here are made up.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const hex = (s, n) => createHash('sha256').update(s).digest('hex').slice(0, n);
export const KINDS = ['import', 'memory', 'link', 'skill', 'path'];
export const BIG = { w: 1872, h: 972 }, SMALL = { w: 1318, h: 660 };
export const SIZES = [['1920', BIG], ['1366', SMALL]];

/* ---- the map ---- */
const FILE_COLS = ['id', 'pkg', 'name', 'path', 'purpose', 'lines', 'bytes', 'rev', 'big', 'in', 'out', 'missing', 'ambiguous', 'outside', 'notHere'];
export const fid = (home, path) => `f_${hex(`${home}\0${path}`, 12)}`;
export const pid = (home, group = '') => `p_${hex(`${home}\0${group}`, 12)}`;
// homes: [{ id, label?, kind?, files: [{ path, group?, ...columns }], archive?: [group], found? }]; links: [[fileId, fileId, kind, n?]]
export function makeMap(homes, links = []) {
  const packages = [], files = [], at = new Map();
  homes.forEach((h, hi) => {
    const groups = new Set(['']); for (const f of h.files) groups.add(f.group ?? '');
    for (const g of [...groups].sort()) {
      const mine = h.files.filter((f) => (f.group ?? '') === g); const pkg = packages.length;
      packages.push({ id: pid(h.id, g), home: hi, path: g, label: g || (h.label ?? h.id), archive: (h.archive ?? []).includes(g), files: mine.length, missing: 0, ambiguous: 0, outside: 0, notHere: 0 });
      for (const f of mine) {
        const id = fid(h.id, f.path); at.set(id, files.length);
        const row = { id, pkg, name: f.path.split('/').at(-1), path: f.path, purpose: `What ${f.path} is for`, lines: 40, bytes: 2000, rev: `r_${hex(id, 8)}`, big: 0, in: 0, out: 0, missing: 0, ambiguous: 0, outside: 0, notHere: 0, ...f };
        files.push(row); packages[pkg].missing += row.missing; packages[pkg].ambiguous += row.ambiguous;
      }
    }
  });
  const rows = links.map(([a, b, kind = 'link', n = 1]) => { for (const x of [a, b]) if (!at.has(x)) throw new Error(`no such file in the fixture: ${x}`); return [at.get(a), at.get(b), KINDS.indexOf(kind), n, 3]; });
  files.forEach((f, i) => { f.out = f.out || new Set(rows.filter((r) => r[0] === i).map((r) => r[1])).size; f.in = f.in || new Set(rows.filter((r) => r[1] === i).map((r) => r[0])).size; });
  return {
    on: true, stamp: 's_00000001', at: 1798100000000, ms: 5, partial: false, kinds: [...KINDS],
    homes: homes.map((h) => ({ id: h.id, label: h.label ?? h.id, kind: h.kind ?? 'repo', copies: false, files: h.files.length, found: h.found ?? true, leftOut: { notIncluded: 0, tooBig: 0, unreadable: 0, symlinkOut: 0, backup: 0, limit: 0, skippedFolders: 0, notFile: 0, rootMissing: h.found === false ? 1 : 0, examples: 0, memoryMarkOutside: 0 } })),
    packages, fileCols: [...FILE_COLS], files: files.map((f) => FILE_COLS.map((c) => f[c])), linkCols: ['from', 'to', 'kind', 'n', 'line'], links: rows,
  };
}
export const state = (o = {}) => ({ view: 'homes', pkg: null, file: null, bands: {}, shown: {}, groups: {}, off: [], q: '', flow: null, ...o });
export const flat = (n, stem = 'note', group) => Array.from({ length: n }, (_, i) => ({ path: `${group ? `${group}/` : ''}${stem}-${String(i).padStart(3, '0')}.md`, group }));
export const HOMES12 = ['ash', 'birch', 'cedar', 'elm', 'fir', 'hazel', 'larch', 'maple', 'oak', 'pine', 'rowan', 'willow'];
// n homes, and the wanted pairs of home numbers, each linked both ways or one way
export function homesMap(n, pairs = [], files = 6) {
  const homes = HOMES12.slice(0, n).map((id, i) => ({ id, label: id, kind: ['rule', 'memory', 'skill', 'kit', 'repo'][i % 5], files: flat(files, id) }));
  const id = (h, k) => fid(HOMES12[h], `${HOMES12[h]}-${String(k % files).padStart(3, '0')}.md`);
  return makeMap(homes, pairs.flatMap(([a, b], i) => [[id(a, i), id(b, i + 1), 'link', [3, 37, 140][i % 3]], ...(i % 2 ? [[id(b, i), id(a, i + 2), 'path', 4]] : [])]));
}
// 340 files in the way of a repo: small folders, one of 132 and an archive of 150 in three folders
export const repoFiles = () => [...flat(3, 'top'), ...flat(10, 'one', '.tools'), ...flat(8, 'app', 'apps'), ...flat(4, 'doc', 'docs'), ...flat(29, 'built', 'docs/01-built'), ...flat(132, 'next', 'docs/02-next'),
  ...['y1', 'y2', 'y3'].flatMap((y) => flat(50, 'old', `docs/03-archive/${y}`).map((f) => ({ ...f, group: 'docs/03-archive' }))), ...flat(4, 'kit', 'packages')];
// the hub of the plan: 105 out, 104 of them in one package; 66 in, from three packages of two homes
export function hubMap() {
  const notes = [{ path: 'hub.md', missing: 1, ambiguous: 1 }, ...flat(140)]; const alpha = repoFiles();
  const hub = fid('notes', 'hub.md');
  const out = [...notes.slice(1, 105).map((f) => fid('notes', f.path)), fid('alpha', 'top-000.md')];
  const into = [...alpha.filter((f) => f.group === 'docs/01-built').slice(0, 26), ...alpha.filter((f) => f.group === 'docs/02-next').slice(0, 30), ...alpha.filter((f) => f.group === '.tools').slice(0, 10)].map((f) => fid('alpha', f.path));
  const map = makeMap([{ id: 'notes', label: 'Notes', kind: 'memory', files: notes }, { id: 'alpha', label: 'Alpha', kind: 'repo', files: alpha, archive: ['docs/03-archive'] }],
    [...out.map((x, i) => [hub, x, i % 2 ? 'memory' : 'link']), ...into.map((x) => [x, hub, 'path'])]);
  return { map, hub, out, into };
}

/* ---- the flow model: the levels as the owner's table of 2026-12-24 has them, typed here so that the code is not its own witness ---- */
const ROW = { // role, variant, then medium, advanced, advanced2, advanced3
  rewrite: [null, 'opus medium', 'opus medium', 'opus medium', 'fable'], plan: ['r1', 'fable', 'fable', 'fable', 'fable'], plan2: ['r2+', 'opus', 'fable', 'fable', 'fable'],
  check: [null, 'opus', 'fable', 'fable', 'fable'], context: [null, 'sonnet', 'opus', 'fable', 'fable'], build: [null, 'sonnet medium', 'opus', 'opus', 'fable'], rework: [null, 'sonnet medium', 'opus', 'opus', 'fable'],
  test: [null, 'sonnet', 'opus', 'opus', 'fable'], run: [null, 'haiku', 'sonnet', 'sonnet', 'fable'], review: [null, 'opus', 'opus', 'fable', 'fable'], final: [null, 'opus', 'opus', 'fable', 'fable'],
};
export const LEVELS = ['medium', 'advanced', 'advanced2', 'advanced3', 'fable'];
const LABEL = { medium: 'Medium', advanced: 'L1', advanced2: 'L2', advanced3: 'L3', fable: 'Fable' };
export function flowModel(inForce = 'advanced2') {
  const steps = (col) => Object.entries(ROW).map(([k, r], i) => { const [model, effort = null] = r[col].split(' '); return { role: k.replace('2', ''), variant: r[0], model, effort, src: { key: 'skill', line: 23 + i } }; });
  const e = (from, to, kind, guard = null, more = {}) => ({ from, to, kind, guard, src: { key: 'desk' }, said: guard ? { key: 'skill', line: 139 } : null, ...more });
  return {
    on: true, at: 1798100000000, inForce: inForce ? { flow: inForce, found: true, source: 'file' } : { flow: null, found: false, source: 'default' },
    sources: [{ key: 'skill', name: 'SKILL.md', id: 'f_aaaaaaaaaaaa', read: true, lines: 216 }, { key: 'guard', name: 'guard script', id: null, read: true, lines: 180 }, { key: 'rules', name: 'rules file', id: 'f_0a1b2c3d4e5f', read: true, lines: 116 }, { key: 'desk', name: 'src/flow-chain.mjs', id: null, read: true }],
    levels: LEVELS.map((flow) => ({ flow, label: LABEL[flow], retired: flow === 'fable', sameAs: flow === 'fable' ? 'advanced3' : null, steps: steps(Math.min(LEVELS.indexOf(flow), 3) + 1) })),
    edges: [e('start', 'rewrite', 'forward'), e('rewrite', 'plan', 'forward'), e('plan', 'check', 'forward'), e('check', 'plan', 'back', 'revise'), e('check', 'context', 'back', 'need-context'), e('context', 'plan', 'forward'),
      e('check', 'build', 'ready', 'ready'), e('check', 'test', 'ready', 'ready'), e('build', 'run', 'forward'), e('test', 'run', 'forward'), e('run', 'plan', 'back', 'red'), e('run', 'review', 'forward', 'green'), e('review', 'final', 'forward'),
      e('final', 'rework', 'rework', 'rework'), e('rework', 'run', 'rework'), e('run', 'final', 'forward', 'green', { after: 'rework', said: { key: 'skill', line: 185 } }), e('final', 'end', 'forward', 'clear')],
    order: { read: true, src: { key: 'guard', line: 163 }, rules: [{ role: 'final', needs: ['plan', 'check', 'build', 'run'] }], other: ['plan', 'check'] },
    notes: [{ at: 'check', what: 'round stop', value: 4, said: { key: 'skill', line: 141 } }, { at: 'check', what: 'confidence floor', value: 85, said: { key: 'skill', line: 141 } }, { at: 'final', what: 'round stop', value: null, unread: 'no line found' }],
    findings: [{ kind: 'in-force-text', where: { key: 'skill', line: 204 }, says: 'medium', wordFile: 'advanced2', dated: true }, { kind: 'desk-table', flow: 'medium', role: 'run', variant: null, skill: 'haiku', desk: 'sonnet' }],
    unread: [], notDrawn: ['exceptions for single tickets', 'a level marked as a reading in the skill text'], notCompared: ["the guard's own model tables", 'the model line of the agent files'],
  };
}

/* ---- the ruler ---- */
export const over = (a, b, by = 0.5) => a.x < b.x + b.w - by && b.x < a.x + a.w - by && a.y < b.y + b.h - by && b.y < a.y + a.h - by;
const say = (b) => `${b.type ?? 'label'} ${b.id ?? b.text ?? ''} [${[b.x, b.y, b.w, b.h].map((v) => Math.round(v)).join(' ')}]`;
export const overlaps = (boxes) => { const out = []; boxes.forEach((a, i) => { for (const b of boxes.slice(i + 1)) if (over(a, b)) out.push(`${say(a)} over ${say(b)}`); }); return out; };
export const outside = (boxes, w, h) => boxes.filter((b) => !(b.x >= -0.5 && b.y >= -0.5 && b.x + b.w <= w + 0.5 && b.y + b.h <= h + 0.5)).map(say);
// Does the segment p-q pass through the inside of the box (by px deep)? Liang and Barsky.
export function cuts([x1, y1], [x2, y2], b, by = 1.5) {
  const [l, t, r, m] = [b.x + by, b.y + by, b.x + b.w - by, b.y + b.h - by]; if (l >= r || t >= m) return false;
  let a = 0, z = 1; for (const [d, q] of [[x1 - x2, x1 - l], [x2 - x1, r - x1], [y1 - y2, y1 - t], [y2 - y1, m - y1]]) { if (Math.abs(d) < 1e-9) { if (q <= 0) return false; continue; } const s = q / d; if (d < 0) a = Math.max(a, s); else z = Math.min(z, s); }
  return z - a > 1e-6;
}
const segs = (pts) => pts.slice(1).map((p, i) => [pts[i], p]);
// a line through a box: another box anywhere, its own two ends deeper than the edge
export function throughBoxes(arrows, boxes) {
  const out = [];
  for (const a of arrows) for (const b of boxes) { const own = b.id === a.from || b.id === a.to; if (segs(a.points).some(([p, q]) => cuts(p, q, b, own ? 3 : 1.5))) out.push(`${a.from} > ${a.to} through ${say(b)}`); }
  return out;
}
const onEdge = ([x, y], b, by = 3) => x >= b.x - by && x <= b.x + b.w + by && y >= b.y - by && y <= b.y + b.h + by && !(x > b.x + by && x < b.x + b.w - by && y > b.y + by && y < b.y + b.h - by);
export function looseEnds(arrows, boxes) {
  const at = new Map(boxes.map((b) => [b.id, b])); const out = [];
  for (const a of arrows) for (const [end, p] of [['from', a.points[0]], ['to', a.points.at(-1)]]) { const b = at.get(a[end]); if (!b) out.push(`${a.from} > ${a.to}: no box ${a[end]}`); else if (!onEdge(p, b)) out.push(`${a.from} > ${a.to}: ${end} at ${p.map(Math.round)} is not on ${say(b)}`); }
  return out;
}
// two lines that lie on each other for more than 10 px read as one
export function sharedLines(arrows, least = 1.5) {
  const out = []; const S = arrows.map((a) => segs(a.points));
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) for (const [p, q] of S[i]) for (const [r, s] of S[j]) for (const k of [0, 1]) {
    const o = 1 - k; if (Math.abs(p[k] - q[k]) > 0.01 || Math.abs(r[k] - s[k]) > 0.01 || Math.abs(p[k] - r[k]) >= least) continue;
    const len = Math.min(Math.max(p[o], q[o]), Math.max(r[o], s[o])) - Math.max(Math.min(p[o], q[o]), Math.min(r[o], s[o]));
    if (len > 10) out.push(`${arrows[i].from} > ${arrows[i].to} lies on ${arrows[j].from} > ${arrows[j].to} for ${Math.round(len)} px`);
  }
  return out;
}

/* ---- what was drawn ---- */
export const data = (el, name) => { const k = name.replace(/-(\w)/g, (_, c) => c.toUpperCase()); return el.dataset?.[k] ?? el.getAttribute?.(`data-${name}`) ?? null; };
export const every = (root) => { const out = []; const walk = (n) => { for (const c of n.children) if (c.tagName !== '#TEXT') { out.push(c); walk(c); } }; walk(root); return out; };
export const byId = (root, id) => every(root).filter((n) => data(n, 'testid') === id);
export const text = (el) => String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
export const says = (el) => [...every(el), el].flatMap((n) => [n.children.length ? '' : n.textContent, n.title, n.getAttribute('aria-label')]).join(' | ');
// a style sheet read far enough for one property: last rule whose last part fits the element by its tag, classes and attributes
export function cssRules(file) {
  let css = ''; try { css = readFileSync(new URL(`../public/${file}`, import.meta.url), 'utf8'); } catch { return []; }
  return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, sel, body]) => sel.split(',').map((s) => ({ sel: s.trim(), body: Object.fromEntries(body.split(';').map((d) => d.split(':').map((x) => x.trim())).filter((d) => d.length === 2)) })));
}
const partFits = (el, part) => {
  const attrs = [...part.matchAll(/\[([\w-]+)(?:="?([^"\]]*)"?)?\]/g)], classes = [...part.replace(/\[[^\]]*\]/g, '').matchAll(/\.([\w-]+)/g)], tag = /^[a-z][\w-]*/i.exec(part)?.[0];
  if (/:/.test(part)) return false; if (tag && tag.toLowerCase() !== el.tagName.toLowerCase()) return false;
  return classes.every(([, c]) => el.classList?.contains(c)) && attrs.every(([, k, v]) => { const got = k.startsWith('data-') ? data(el, k.slice(5)) : el.getAttribute(k); return got !== null && (v === undefined || got === v); });
};
const fits = (el, sel) => { const parts = sel.split(/\s*>\s*|\s+/).filter(Boolean); let i = parts.length - 1; if (i < 0 || !partFits(el, parts[i])) return false; i--; for (let n = el.parentNode; i >= 0 && n?.tagName; n = n.parentNode) if (partFits(n, parts[i])) i--; return i < 0; };
export function look(el, prop, rules) {
  const camel = prop.replace(/-(\w)/g, (_, c) => c.toUpperCase());
  for (let n = el; n?.tagName; n = n.parentNode) { const own = n.style?.[camel] || n.style?.getPropertyValue?.(prop) || [...rules].reverse().find((r) => prop in r.body && fits(n, r.sel))?.body[prop] || n.getAttribute(prop); if (own) return String(own); }
  return null;
}
// the line of an arrow as it was drawn (M L H V C Q Z, curves cut in 12), the longest one when the group holds more
export function drawnLine(g) {
  const lines = [...every(g)].map((n) => {
    const t = n.tagName.toLowerCase(); const num = (k) => Number(n.getAttribute(k));
    if (t === 'line') return [[num('x1'), num('y1')], [num('x2'), num('y2')]];
    if (t === 'polyline') { const v = n.getAttribute('points').match(/-?[\d.]+/g).map(Number); return v.flatMap((x, i) => (i % 2 ? [] : [[x, v[i + 1]]])); }
    return t === 'path' ? pathPoints(n.getAttribute('d') ?? '') : [];
  });
  const len = (p) => segs(p).reduce((s, [a, b]) => s + Math.hypot(a[0] - b[0], a[1] - b[1]), 0);
  return lines.sort((a, b) => len(b) - len(a))[0] ?? [];
}
export function pathPoints(d) {
  const out = []; let at = [0, 0];
  for (const [, c, rest] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const v = (rest.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number); const C = c.toUpperCase(), rel = c !== C && C !== 'Z'; const n = { M: 2, L: 2, H: 1, V: 1, C: 6, Q: 4, Z: 0 }[C];
    if (n === undefined) throw new Error(`path command ${c} is not read by the ruler`);
    for (let i = 0; n && i + n <= v.length; i += n) {
      const a = v.slice(i, i + n).map((x, k) => x + (rel ? (C === 'V' ? at[1] : at[k % 2]) : 0));
      const pts = C === 'H' ? [[a[0], at[1]]] : C === 'V' ? [[at[0], a[0]]] : a.flatMap((x, k) => (k % 2 ? [] : [[x, a[k + 1]]])); const from = at;
      if (pts.length > 1) for (let s = 1; s <= 12; s++) { const t = s / 12, u = 1 - t; let row = [from, ...pts]; while (row.length > 1) row = row.slice(1).map((p, k) => [row[k][0] * u + p[0] * t, row[k][1] * u + p[1] * t]); out.push(row[0]); } else out.push(pts[0]);
      at = pts.at(-1);
    }
  }
  return out;
}
// where a drawn text lies: 11 px letters are about 5.8 wide (the "[need-context]" of the plan: 14 letters, 80 px)
export function labelBox(t, rules, size = parseFloat(look(t, 'font-size', rules)) || 11) {
  const words = text(t); const w = words.length * size * 0.53; const anchor = look(t, 'text-anchor', rules) ?? 'start'; const base = look(t, 'dominant-baseline', rules) ?? 'auto';
  const x = Number(t.getAttribute('x')) + Number(t.getAttribute('dx') ?? 0), y = Number(t.getAttribute('y')) + Number(t.getAttribute('dy') ?? 0);
  return { text: words, x: anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x, y: /middle|central/.test(base) ? y - size / 2 : y - size * 0.8, w, h: size };
}
export const labelsOver = (labels, boxes) => labels.flatMap((l) => boxes.filter((b) => over(l, b, 1)).map((b) => `"${l.text}" over ${say(b)}`));
// the guards of a flow diagram; the loop sign (docs-loop, 12 wide, placed by translate) counts with the guard it stands before
export function guardBoxes(host, rules) {
  const signs = byId(host, 'docs-loop').map((n) => (/translate\(\s*(-?[\d.]+)[ ,]+(-?[\d.]+)/.exec(n.getAttribute('transform') ?? '') ?? []).slice(1).map(Number));
  return byId(host, 'docs-guard').map((n) => { const b = labelBox(n, rules); const s = signs.find(([x, y]) => x < b.x && b.x - x < 24 && Math.abs(y - b.y) < 12); return { ...b, guard: data(n, 'guard'), loop: Boolean(s), x: s ? s[0] : b.x, w: s ? b.x + b.w - s[0] : b.w }; });
}
