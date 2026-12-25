// DFM-T5 [sev:high] Dev Desk T-0251 Docs tab: where folders, files and neighbours stand (public/docs-map-place.js).
// Owner words (2026-12-25, verbatim): "even improvis ethe doc with better view to undersntad relation better use AC ERP uml diagram stup"
// DFM-T5 s1 kindOf: a table of paths, the first hit wins.
// DFM-T5 s2 the start: 43 folders of 11 homes in frames at four window sizes; whole at 1920; the foot; 12 lines, the strongest, the others in rest.
// DFM-T5 s3 an open folder: no box over a box, all in the drawing, each file counted once; 339, 142, an archive, flat 150, 151 and 200.
// DFM-T5 s4 rows of a file with 0, 7, 12, 41 and 99 headings; 12 rows or link headings only, on both sides of 2 windows.
// DFM-T5 s5 lines of an open folder: 80 and 81; one line for each heading, target and kind; none ends at a row that is not there.
// DFM-T5 s6 near: all neighbours in the height of the window, by columns, then without rows, then titles alone; gaps at 1872, 1318, 1312 and 908; a hub with 105 out and 66 in; both ways; nobody linked; not found; no line under a box; the words In n and Out n.
// DFM-T5 s7 one and two hops, with closed folders and filters.
// DFM-T5 s8 homes off, kinds off, only one folder, only one subfolder, everything off.
// DFM-T5 s9 the same map gives the same picture and is not changed; a map of an older scan; the way to each file.
// DFM-T5 s10 60 made-up maps from a fixed seed: everything above that must always hold.
// Moved from DOC-T8 (its file goes with docs-map-layout.js): s1 whole in the stage, s2 at most 12 lines, s4 the cap of 150, s6 the hub, s7 same in, same out.
// Not moved: the right-angled lines and their labels (the drawer has its own curve, DFM-T3), bands and stubs (they are gone).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const lib = await import('../public/docs-map-place.js').catch((e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; });
const { draw } = await import('./fixtures/docs/box.mjs');
const { pathPoints } = await import('./doc-geo.mjs');
const need = (name) => { assert.equal(typeof lib[name], 'function', `${name} is not there`); return lib[name]; };
const homes = (map, st, size) => need('layoutHomes')(map, { view: 'homes', ...st }, size);
const pack = (map, st, size) => need('layoutPackage')(map, { view: 'package', ...st }, size);
const near = (map, st, size) => { const { detail = null, ...s } = st; return need('layoutNear')(map, { view: 'near', ...s }, { ...size, detail }); };

/* ---- made-up maps in the shape of /api/docs/map ---- */
const KINDS = ['import', 'memory', 'link', 'skill', 'path'];
const FILE_COLS = ['id', 'pkg', 'name', 'path', 'purpose', 'lines', 'bytes', 'rev', 'big', 'in', 'out', 'missing', 'ambiguous', 'outside', 'notHere'];
const fid = (home, path) => `f_${home}:${path}`;
const pid = (home, group) => `p_${home}:${group}`;
// homes: [{ id, label, kind, groups: [{ path, archive, files: [{ path, heads: count of headings, lines, missing, ambiguous }] }] }], a file path is below its home
// links: [{ a, b, kind, at: [[heading of a, heading of b, times]] }], heading 0 = the title
function makeMap(list, links = []) {
  const packages = [], files = [], at = new Map();
  list.forEach((h, home) => { for (const g of h.groups) {
    const pkg = packages.length; packages.push({ id: pid(h.id, g.path), home, path: g.path, label: g.path || h.label, archive: Boolean(g.archive), files: g.files.length, missing: 0, ambiguous: 0, outside: 0, notHere: 0 });
    for (const f of g.files) { const id = fid(h.id, f.path); assert.ok(!at.has(id), `twice in the made-up map: ${id}`); at.set(id, files.length); files.push({ purpose: '', lines: 40, bytes: 900, rev: 'r_1', big: 0, missing: 0, ambiguous: 0, outside: 0, notHere: 0, heads: 0, ...f, id, pkg, name: f.path.split('/').at(-1), into: new Set(), out: new Set(), used: new Set() }); }
  } });
  const rows = links.map(({ a, b, kind = 'link', at: ends = [[0, 0, 1]] }) => {
    const [i, k] = [at.get(a), at.get(b)]; assert.ok(i !== undefined && k !== undefined, `no such file in the made-up map: ${a} ${b}`); files[i].out.add(k); files[k].into.add(i);
    for (const [p, q] of ends) { files[i].used.add(p); files[k].used.add(q); }
    return [i, k, KINDS.indexOf(kind), ends.reduce((n, e) => n + e[2], 0), 3, ends.map(([p, q, n]) => [p, q, n, 3 + p])];
  });
  return {
    on: true, stamp: 's_1', at: 1798100000000, ms: 5, partial: false, kinds: [...KINDS], homes: list.map((h) => ({ id: h.id, label: h.label, kind: h.kind, copies: false, files: h.groups.reduce((n, g) => n + g.files.length, 0), found: !h.gone, leftOut: {} })), packages,
    fileCols: [...FILE_COLS], files: files.map((f) => FILE_COLS.map((c) => (c === 'in' ? f.into.size : c === 'out' ? f.out.size : f[c]))), linkCols: ['from', 'to', 'kind', 'n', 'line', 'at'], links: rows,
    // as the scan sends them: each heading that carries a link or is a target, then the first others up to 12, in the order of the file
    heads: files.map((f) => { const keep = new Set([...f.used].filter(Boolean)); for (let n = 1; n <= f.heads && keep.size < 12; n++) keep.add(n); return [f.heads, ...[...keep].sort((x, y) => x - y).map((n) => [n, n % 3 ? 2 : 3, `Part ${n}`])]; }),
  };
}
const flat = (n, group = '', more = {}) => Array.from({ length: n }, (_, i) => ({ path: `${group ? `${group}/` : ''}n${String(i).padStart(3, '0')}.md`, ...more }));
const one = (files, more = {}) => ({ id: 'solo', label: 'Solo', kind: 'repo', groups: [{ path: '', files }], ...more });
const SOLO = pid('solo', '');
const solo = (i) => fid('solo', `n${String(i).padStart(3, '0')}.md`);
function dice(seed) { let s = seed >>> 0; const r = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return { r, int: (a, b) => a + Math.floor(r() * (b - a + 1)), pick: (l) => l[Math.floor(r() * l.length)] }; }

// The size of the live homes: 43 folders in 11 of 14 homes, one of 339 files (187, 137, 7, 5, 2 and 1), 142, 132, 28 and small ones, about 3,000 links, a hub with 105 out and 66 in
const SHAPE = [['rules', 'rule', [9, 4, 3]], ['mema', 'memory', [132, 3]], ['none1', 'repo', []], ['memb', 'memory', [12, 12]], ['skills', 'skill', [9]], ['kit', 'kit', [11, 8, 4, 3]], ['one', 'repo', [339, 13, 9, 8, 7, 6, 5, 4, 3, 2, 2, 1]], ['two', 'repo', [142, 28, 8, 5, 4, 2]], ['none2', 'repo', []], ['three', 'repo', [7, 4, 3]], ['four', 'repo', [6, 3, 2]], ['five', 'repo', [5, 2, 2, 1]], ['none3', 'rule', []], ['six', 'repo', [4, 1, 1]]];
const HUB = fid('two', 'n000.md');
const BIGGEST = pid('one', 'docs/big');
function wide() {
  const d = dice(251); const heads = () => { const r = d.r(); return r < 0.24 ? 0 : r < 0.8 ? d.int(1, 12) : r < 0.96 ? d.int(13, 40) : d.int(41, 99); };
  const list = SHAPE.map(([id, kind, sizes]) => ({ id, label: `Home ${id}`, kind, groups: sizes.map((n, g) => {
    if (n === 339) return { path: 'docs/big', files: [['aa', 187], ['bb', 137], ['cc', 7], ['dd', 5], ['ee', 2]].flatMap(([s, k]) => flat(k, `docs/big/${s}`)).concat(flat(1, 'docs/big')).map((f) => ({ ...f, heads: heads() })) };
    const path = g === (id === 'one' ? 1 : 0) ? '' : `part${g}/sub`; return { path, files: flat(n, path).map((f) => ({ ...f, heads: heads(), lines: d.int(2, 900) })) };
  }) }));
  const groups = list.flatMap((h) => h.groups.map((g) => ({ files: g.files.map((f) => ({ id: fid(h.id, f.path), heads: f.heads })) }))); const seen = new Set(); const links = [];
  const add = (a, b, kind) => { const k = `${a.id} ${b.id}`; if (a === b || a.id === HUB || b.id === HUB || seen.has(k)) return false; seen.add(k); links.push({ a: a.id, b: b.id, kind: kind ?? d.pick(KINDS), at: [[a.heads && d.r() < 0.7 ? d.int(1, Math.min(a.heads, 40)) : 0, b.heads && d.r() < 0.02 ? d.int(1, b.heads) : 0, 1]] }); return true; };
  for (const g of groups) { const n = g.files.length; if (n < 2) continue; const goal = n > 300 ? 2013 : n > 100 ? Math.round(n * 2.6) : Math.round(n * 0.8); for (let i = 0, k = 0; i < goal && k < goal * 9; k++) if (add(d.pick(g.files), d.r() < 0.4 ? g.files[d.int(0, Math.floor(n / 12))] : d.pick(g.files))) i++; }
  for (let p = 0; p < 61; p++) { const a = groups[p % 43], b = d.pick(groups); if (a !== b) for (let k = d.int(1, 9); k; k--) add(d.pick(a.files), d.pick(b.files)); }
  const all = groups.flatMap((g) => g.files).filter((f) => f.id !== HUB); const far = [...all].sort((x, y) => (x.id < y.id ? -1 : 1)).filter((_, i) => i % 4 === 0);
  far.slice(0, 105).forEach((f) => links.push({ a: HUB, b: f.id, at: [[0, 0, 1]] })); far.slice(105, 171).forEach((f) => links.push({ a: f.id, b: HUB, at: [[f.heads ? 1 : 0, 0, 1]] }));
  return makeMap(list, links);
}
const WIDE = wide();
const SIZES = { 1920: { w: 1872, h: 972 }, 1366: { w: 1318, h: 660 }, 'the panel at 1920': { w: 1312, h: 972 }, 'the panel at 1366': { w: 908, h: 660 } };
const each = (what, fn) => { for (const [name, size] of Object.entries(SIZES)) test(`DFM-T5 ${what} (${name})`, (t) => fn(size, t)); };

/* ---- the map read by the test itself, so that the code is not its own witness ---- */
function facts(map, { off = [], kinds = [] } = {}) {
  const col = (c) => map.fileCols.indexOf(c); const files = map.files.map((r, i) => { const p = map.packages[r[col('pkg')]]; const h = map.homes[p.home]; return { i, id: r[0], group: p.id, home: h.id, path: r[col('path')], name: r[col('name')], below: r[col('path')].slice(p.path ? p.path.length + 1 : 0), in: r[col('in')], out: r[col('out')], gone: off.includes(h.id) || (kinds.length > 0 && kinds.includes(need('kindOf')({ path: r[col('path')], name: r[col('name')], group: p.path }, h))) }; });
  const here = files.filter((f) => !f.gone); const links = map.links.map((l) => ({ a: files[l[0]], b: files[l[1]], kind: map.kinds[l[2]], n: l[3], at: l[5] ?? [[0, 0, l[3]]] })).filter((l) => !l.a.gone && !l.b.gone);
  return { all: files, here, links, groups: Map.groupBy(here, (f) => f.group), of: new Map(files.map((f) => [f.id, f])) };
}
const FACTS = facts(WIDE);
const sum = (list) => list.reduce((n, x) => n + x, 0);
const filesIn = (b) => (b.type === 'file' ? 1 : b.type === 'more' ? b.count : Number(/^([\d,]+) files?\b/.exec(b.foot)?.[1].replace(',', '')));
const say = (b) => `${b.type} ${b.id} [${[b.x, b.y, b.w, b.h].map(Math.round).join(' ')}]`;
const hits = (a, b) => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;
const within = (b, f, by = 0.01) => b.x >= f.x - by && b.y >= f.y - by && b.x + b.w <= f.x + f.w + by && b.y + b.h <= f.y + f.h + by;
const colsOf = (boxes) => [...new Set(boxes.map((b) => Math.round(b.x)))].sort((a, b) => a - b);
const fit = (w) => Math.floor((w + 28) / 254);

// what holds for every picture
function sound(lay, why) {
  const bad = []; const at = new Map(lay.boxes.map((b) => [b.id, b])); if (at.size !== lay.boxes.length) bad.push('an id stands twice');
  for (const b of lay.boxes) {
    if (![b.x, b.y, b.w, b.h].every(Number.isFinite)) bad.push(`no place: ${say(b)}`); if (!within(b, { x: 0, y: 0, w: lay.w, h: lay.h })) bad.push(`outside ${lay.w}x${lay.h}: ${say(b)}`);
    if (b.w !== 226) bad.push(`not 226 wide: ${say(b)}`); if (b.type === 'folder' && (b.h !== 51 || b.rows.length)) bad.push(`folder: ${say(b)}`);
    if (b.type === 'file' && b.h !== (b.foot || lay.tight !== 2 ? 51 : 33) + 19 * (b.rows.length + (b.more > 0 ? 1 : 0))) bad.push(`height of ${b.rows.length} rows, ${b.more ?? 0} more: ${say(b)}`);
  }
  lay.boxes.forEach((a, i) => { for (const b of lay.boxes.slice(i + 1)) if (hits(a, b)) bad.push(`${say(a)} over ${say(b)}`); });
  (lay.frames ?? []).forEach((a, i) => { if (!within(a, { x: 0, y: 0, w: lay.w, h: lay.h })) bad.push(`frame outside: ${a.title}`); for (const b of lay.frames.slice(i + 1)) if (hits(a, b)) bad.push(`frame ${a.title} over ${b.title}`); });
  const lines = new Set();
  for (const e of [...lay.edges, ...lay.rest]) {
    const k = [e.from, e.fromRow, e.to, e.toRow, e.kind].join(' '); if (lines.has(k)) bad.push(`line twice: ${k}`); lines.add(k); if (!(e.n >= 1)) bad.push(`no count: ${k}`);
    if (e.points) bad.push(`the drawer makes the curve: ${k}`);
    for (const [end, row] of [[at.get(e.from), e.fromRow], [at.get(e.to), e.toRow]]) { if (!end) bad.push(`line to no box: ${k}`); else if (row !== null && !end.rows.some((r) => r.id === row) && !(end.more > 0)) bad.push(`line to no row: ${k}`); }
  }
  assert.deepEqual(bad.slice(0, 5), [], `${why}: ${bad.length} faults`);
}

/* ---- s1 ---- */
test('DFM-T5 s1 the kind of a file: the first rule that fits wins', () => {
  const table = [['CLAUDE.md', 'claude'], ['apps/web/CLAUDE.md', 'claude'], ['CLAUDE.local.md', 'claude'], ['AGENTS.md', 'claude'], ['references/CLAUDE.md', 'claude'], ['MY-CLAUDE.md', 'doc'], ['reviews/SKILL.md', 'skill'], ['references/T-0251/SKILL.md', 'skill'],
    ['T-0251.md', 'ticket'], ['docs/T-123-notes.md', 'ticket'], ['references/T-0251.md', 'ticket'], ['runbooks/T-0251.md', 'ticket'], ['T-12.md', 'doc'], ['T-12345.md', 'doc'], ['WAT-0251.md', 'doc'],
    ['runbook/restart.md', 'runbook'], ['ops/runbooks/restart.md', 'runbook'], ['ops/deploy-playbook.md', 'runbook'], ['playbooks/a.md', 'runbook'], ['reference/runbook-a.md', 'runbook'], ['ops/runbooking.md', 'doc'],
    ['docs/reference/api.md', 'reference'], ['references/api.md', 'reference'], ['docs/preference/api.md', 'doc'], ['docs/reference.md', 'doc'], ['docs/api.md', 'doc']];
  const kindOf = need('kindOf'); const file = (path) => ({ path, name: path.split('/').at(-1), group: path.split('/').slice(0, -1).join('/') });
  assert.deepEqual(table.map(([path]) => [path, kindOf(file(path), { kind: 'repo' })]), table);
  assert.deepEqual(['rule', 'memory', 'skill', 'kit', 'repo'].map((kind) => kindOf(file('plain.md'), { kind })), ['rule', 'memory', 'skill', 'kit', 'doc'], 'no rule fits: the kind of the home');
  assert.equal(kindOf(file('T-0251.md'), { kind: 'memory' }), 'ticket');
  assert.deepEqual(Object.fromEntries(lib.FILE_KINDS.map((k) => [k.kind, k.sigil])), { claude: 'CL', skill: 'SK', ticket: 'TK', runbook: 'RB', reference: 'RE', rule: 'RU', memory: 'ME', kit: 'KI', doc: 'MD' });
});

/* ---- s2 ---- */
test('DFM-T5 s2 the made-up map has the size of the live one', () => { assert.equal(WIDE.packages.length, 43); assert.equal(WIDE.homes.length, 14); assert.equal(Math.max(...WIDE.packages.map((p) => p.files)), 339); assert.ok(WIDE.links.length > 2700, `${WIDE.links.length} links`); assert.deepEqual([FACTS.of.get(HUB).out, FACTS.of.get(HUB).in], [105, 66]); });
each('s2 the start: each folder once, in the frame of its home', (size) => {
  const lay = homes(WIDE, {}, size); sound(lay, 'start'); assert.equal(lay.boxes.length, 43); assert.deepEqual(lay.boxes.map((b) => b.id).sort(), WIDE.packages.map((p) => p.id).sort()); assert.ok(lay.boxes.every((b) => b.type === 'folder'));
  assert.equal(sum(lay.boxes.map(filesIn)), WIDE.files.length, 'every file is counted once');
  assert.deepEqual(lay.frames.map((f) => f.title), WIDE.homes.filter((h) => h.files).map((h) => h.label), 'in the order of the config, no frame for a home without files'); assert.deepEqual(lay.frames.map((f) => Number(f.count)), WIDE.homes.filter((h) => h.files).map((h) => h.files));
  for (const [i, h] of WIDE.homes.filter((x) => x.files).entries()) {
    const f = lay.frames[i]; const mine = lay.boxes.filter((b) => WIDE.homes[WIDE.packages.find((p) => p.id === b.id).home] === h); assert.ok(mine.every((b) => within(b, f)), h.label); assert.equal(lay.boxes.filter((b) => hits(b, f)).length, mine.length, `a stranger in ${h.label}`);
    assert.equal(Math.min(...mine.map((b) => b.x)) - f.x, 10); assert.equal(f.y + f.h - Math.max(...mine.map((b) => b.y + b.h)), 10); assert.ok(Math.min(...mine.map((b) => b.y)) - f.y >= 28, 'room for the title of the frame');
    for (const x of colsOf(mine)) { const ys = mine.filter((b) => Math.round(b.x) === x).map((b) => b.y).sort((a, b) => a - b); for (let k = 1; k < ys.length; k++) assert.equal(ys[k] - ys[k - 1], 63, '12 px between rows'); }
  }
  assert.ok(Math.abs(lay.scale - Math.min(1, size.w / lay.w, size.h / lay.h)) < 1e-9, 'the scale that shows it whole'); assert.deepEqual(lay.first, { fit: 1 });
  if (size === SIZES[1920]) assert.equal(lay.scale, 1); if (size === SIZES[1366]) assert.ok(lay.scale >= 0.8, `only ${lay.scale} at 1366`);
});
test('DFM-T5 s2 title and foot of a folder', () => {
  const map = makeMap([{ id: 'a', label: 'Alpha', kind: 'repo', groups: [{ path: '', files: flat(3) }, { path: 'old/x', archive: true, files: flat(1, 'old/x') }] }, { id: 'b', label: 'Beta', kind: 'rule', groups: [{ path: '', files: [] }, { path: 'part', files: flat(2, 'part') }] }],
    [{ a: fid('a', 'n000.md'), b: fid('b', 'part/n000.md') }, { a: fid('a', 'n001.md'), b: fid('b', 'part/n000.md') }, { a: fid('b', 'part/n001.md'), b: fid('a', 'n000.md') }, { a: fid('a', 'n000.md'), b: fid('a', 'n001.md') }]);
  const lay = homes(map, {}, SIZES[1920]); sound(lay, 'small'); const by = Object.fromEntries(lay.boxes.map((b) => [b.id, [b.title, b.foot]]));
  assert.deepEqual(by, { [pid('a', '')]: ['Alpha', '3 files, 1 in, 2 out'], [pid('a', 'old/x')]: ['old/x', '1 file, 0 in, 0 out, archive'], [pid('b', 'part')]: ['part', '2 files, 2 in, 1 out'] });
});
test('DFM-T5 s2 one line for a pair of folders, both ways in one; 12 at the start, the strongest, the others in rest', () => {
  const names = 'abcdefgh'.split(''); const f = (h, i = 0) => fid(h, `n00${i}.md`); const list = names.map((id) => ({ id, label: id, kind: 'repo', groups: [{ path: '', files: flat(2) }] }));
  const pairs = names.flatMap((a, i) => names.slice(i + 1).map((b) => [a, b])).slice(0, 15); const links = pairs.map(([a, b], i) => ({ a: f(a), b: f(b), at: [[0, 0, i + 1]] })); links.push({ a: f('b', 1), b: f('a', 1), kind: 'path', at: [[0, 0, 40]] });
  const lay = homes(makeMap(list, links), {}, SIZES[1920]); sound(lay, '15 pairs'); assert.deepEqual([lay.edges.length, lay.rest.length], [12, 3]); assert.deepEqual(lay.lines, { drawn: 12, all: 15 });
  const n = (e) => e.n; assert.deepEqual(lay.edges.map(n).sort((x, y) => y - x), [41, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5]); assert.deepEqual(lay.rest.map(n).sort((x, y) => y - x), [4, 3, 2]);
  assert.deepEqual([...lay.edges, ...lay.rest].filter((e) => e.both).map((e) => [e.from, e.to].sort()), [[pid('a', ''), pid('b', '')]], 'both heads only where links go both ways');
  const single = lay.edges.find((e) => e.n === 15); const [a, b] = pairs[14]; assert.deepEqual([single.from, single.to], [pid(a, ''), pid(b, '')], 'a line of one way points that way');
});
each('s2 the lines of the live size', (size) => {
  const pairs = new Map(); for (const l of FACTS.links) if (l.a.group !== l.b.group) { const k = [l.a.group, l.b.group].sort().join(' '); pairs.set(k, (pairs.get(k) ?? 0) + l.n); } const lay = homes(WIDE, {}, size);
  assert.equal(lay.edges.length, 12); assert.deepEqual(new Map([...lay.edges, ...lay.rest].map((e) => [[e.from, e.to].sort().join(' '), e.n]).sort()), new Map([...pairs].sort())); assert.ok(Math.min(...lay.edges.map((e) => e.n)) >= Math.max(...lay.rest.map((e) => e.n)));
});

/* ---- s3 ---- */
// the boxes of the folder itself stand in its frame, under the ones it links with (packages, and beside an open subfolder the other parts of its folder)
const inside = (lay) => lay.boxes.filter((b) => b.y > lay.frames[0]?.y);
const topOf = (lay) => lay.boxes.filter((b) => !inside(lay).includes(b));
function opened(map, st, size, why, f = facts(map, st)) {
  const lay = pack(map, st, size); sound(lay, why); const mine = inside(lay); const top = topOf(lay); assert.ok(top.every((b) => b.type === 'folder'), `${why}: only folders on top`); const files = mine.filter((b) => b.type === 'file');
  assert.equal(sum(mine.map(filesIn)), (f.groups.get(st.pkg) ?? []).filter((x) => !st.sub || x.path.startsWith(`${st.sub}/`)).length, `${why}: each file once`); assert.ok(lay.w <= Math.max(size.w, fit(size.w) * 254 - 8) + 0.01, `${why}: ${lay.w} wide`); // the columns and 10 px of frame on each side
  if (mine.length) { assert.equal(lay.frames.length, 1, why); assert.ok(mine.every((b) => within(b, lay.frames[0])), `${why}: in the frame`); assert.ok(top.every((b) => !hits(b, lay.frames[0]) && b.y < lay.frames[0].y), `${why}: the others above it`); }
  const ways = new Map(); if (!st.sub) for (const l of f.links) if ((l.a.group === st.pkg) !== (l.b.group === st.pkg)) { const o = l.a.group === st.pkg ? l.b.group : l.a.group; ways.set(o, (ways.get(o) ?? 0) + 1); }
  if (!st.sub && !st.only) { const most = 2 * fit(size.w); assert.equal(top.length, Math.min(ways.size, most), `${why}: folders on top`); assert.equal(lay.moreFolders, ways.size - top.length, `${why}: folders left out`); const inOrder = top.map((b) => ways.get(b.id)); assert.deepEqual(inOrder, [...ways.values()].sort((a, b) => b - a).slice(0, most), `${why}: most links first`); assert.ok(new Set(top.map((b) => b.y)).size <= 2); }
  const order = files.map((b) => f.of.get(b.id).path); const byPath = !st.shown && !mine.some((b) => b.type === 'more'); if (byPath) assert.deepEqual(order, [...order].sort(), `${why}: by path`); for (let i = 1; i < files.length; i++) if (byPath) assert.ok(files[i].y >= files[i - 1].y - 0.01, `${why}: ${files[i].id} is not in the shortest column`);
  if (files.length >= fit(size.w)) assert.equal(colsOf(files).length, fit(size.w), `${why}: columns`);
  assert.equal(lay.first.cx, lay.w / 2); assert.ok(Math.abs(lay.first.cy - Math.min(lay.h / 2, size.h / 1.84)) < 0.01, `${why}: starts at its top`); assert.ok(files.length <= 150 || st.shown, `${why}: ${files.length} file boxes in one step`);
  if (lay.rowsMode === 'all') assert.ok(lay.h <= 2 * size.h + 0.01, `${why}: 12 rows, but ${lay.h} high`);
  return { lay, mine, top, files };
}
each('s3 each of the 43 folders opens', (size, t) => { let worst = 0; for (const p of WIDE.packages) { const t0 = performance.now(); pack(WIDE, { pkg: p.id }, size); worst = Math.max(worst, performance.now() - t0); opened(WIDE, { pkg: p.id }, size, `${p.id}, ${p.files} files`, FACTS); } t.diagnostic(`slowest folder ${worst.toFixed(1)} ms (budget 50)`); });
each('s3 339 files: five subfolders and one file, then 187 and 137', (size) => {
  const { mine, files } = opened(WIDE, { pkg: BIGGEST }, size, '339', FACTS); const subs = mine.filter((b) => b.type === 'folder'); assert.deepEqual(subs.map((b) => [b.id, filesIn(b)]), [['aa', 187], ['bb', 137], ['cc', 7], ['dd', 5], ['ee', 2]].map(([s, n]) => [`${BIGGEST}/${s}`, n])); assert.equal(files.length, 1);
  assert.ok(files[0].y >= Math.max(...subs.map((b) => b.y)) - 0.01, 'the subfolders come first');
  const a = opened(WIDE, { pkg: BIGGEST, sub: 'docs/big/aa' }, size, '187', FACTS); assert.equal(a.files.length, 150); assert.deepEqual(a.mine.filter((b) => b.type === 'more').map((b) => b.count), [37]);
  assert.equal(opened(WIDE, { pkg: BIGGEST, sub: 'docs/big/bb' }, size, '137', FACTS).files.length, 137);
});
each('s3 flat 150, 151, 200 and 460: 150 in a step, the most linked first', (size) => {
  for (const [n, steps] of [[150, [150]], [151, [150, 151]], [200, [150, 200]], [460, [150, 300, 450, 460]]]) {
    const linked = Array.from({ length: 12 }, (_, i) => solo(n - 1 - i)); const map = makeMap([one(flat(n)), { id: 'src', label: 'Src', kind: 'repo', groups: [{ path: '', files: flat(1) }] }], linked.map((b) => ({ a: fid('src', 'n000.md'), b })));
    const shown = {}; for (const want of steps) { const { mine, files } = opened(map, { pkg: SOLO, ...(Object.keys(shown).length && { shown }) }, size, `flat ${n}`); assert.equal(files.length, want); const more = mine.filter((b) => b.type === 'more'); assert.equal(more.length, want < n ? 1 : 0); assert.ok(linked.every((id) => files.some((b) => b.id === id)), `flat ${n}: a linked file waits`); if (more.length) { assert.equal(more[0].count, n - want); assert.ok(more[0].key, 'the more box names its key'); shown[more[0].key] = want + 150; } }
  }
});
test('DFM-T5 s3 an archive opens to its subfolders, however small; a subfolder opens the same way', () => {
  const files = [...flat(4, 'old/y1'), ...flat(3, 'old/y2/a'), ...flat(2, 'old/y2'), ...flat(2, 'old')]; const mk = (archive) => makeMap([one([], { groups: [{ path: 'old', archive, files }] })]); const pkg = pid('solo', 'old');
  const arch = opened(mk(true), { pkg }, SIZES[1920], 'archive'); assert.deepEqual(arch.mine.filter((b) => b.type === 'folder').map((b) => [b.id, filesIn(b)]), [[`${pkg}/y1`, 4], [`${pkg}/y2`, 5]]); assert.equal(arch.files.length, 2);
  const deep = opened(mk(true), { pkg, sub: 'old/y2' }, SIZES[1920], 'archive y2'); assert.deepEqual(deep.mine.filter((b) => b.type === 'folder').map(filesIn), [3]); assert.equal(deep.files.length, 2);
  assert.equal(opened(mk(false), { pkg }, SIZES[1920], 'no archive').files.length, 11, 'a small folder shows its files at once');
});

test('DFM-T5 s3 an open subfolder: the parts of its folder that it links with stand on top, and the hops name them', () => {
  const pkg = pid('solo', 'old'); const f = (p) => fid('solo', `old/${p}`); const map = makeMap([one([], { groups: [{ path: 'old', archive: true, files: [...flat(2, 'old/y1'), ...flat(3, 'old/y2'), ...flat(2, 'old/y3'), ...flat(2, 'old')] }] })],
    [{ a: f('y1/n000.md'), b: f('y2/n000.md') }, { a: f('y2/n001.md'), b: f('y1/n000.md') }, { a: f('n000.md'), b: f('y1/n000.md') }]);
  const st = { pkg, sub: 'old/y1' }; const { lay, top, files } = opened(map, st, SIZES[1920], 'y1'); assert.deepEqual(top.map((b) => [b.id, b.title]), [[`${pkg}/y2`, 'old/y2'], [pkg, 'old/*.md']]); assert.equal(files.length, 2);
  assert.deepEqual([...lay.edges, ...lay.rest].map((e) => `${e.from} ${e.to}`).sort(), [`${f('y1/n000.md')} ${pkg}/y2`, `${pkg}/y2 ${f('y1/n000.md')}`, `${pkg} ${f('y1/n000.md')}`].sort());
  const h = need('hopsOf')(map, { view: 'package', ...st, file: f('y1/n000.md') }, f('y1/n000.md')); assert.deepEqual([[...h.one].sort(), [...h.badges].sort(), h.count.one], [[pkg, `${pkg}/y2`].sort(), [[pkg, '1 linked'], [`${pkg}/y2`, '2 linked']].sort(), 3]);
});

/* ---- s4 ---- */
test('DFM-T5 s4 rows: carriers first, 12 at most, in the order of the file, then n more', () => {
  const size = SIZES[1920]; const heads = [0, 7, 12, 41, 99, 13]; const files = heads.map((n, i) => ({ path: `n00${i}.md`, heads: n, lines: i ? 214 : 1, missing: i === 3 ? 2 : 0 })).concat({ path: 't1.md' }, { path: 't2.md' }, { path: 't3.md' });
  const t = (i) => fid('solo', `t${i}.md`); const at = (h) => [[h, 0, 1]];
  const map = makeMap([one(files)], [{ a: solo(1), b: t(1), at: [[5, 0, 2]] }, { a: solo(3), b: t(1), at: [[30, 0, 1], [41, 0, 1]] }, { a: solo(3), b: t(2), at: at(30) }, { a: solo(3), b: t(3), at: at(30) }, { a: solo(4), b: t(1), at: Array.from({ length: 14 }, (_, i) => [40 + i, 0, 1]) }, { a: solo(0), b: t(1) }]);
  const { lay } = opened(map, { pkg: SOLO }, size, 'rows'); assert.equal(lay.rowsMode, 'all'); const box = (i) => lay.boxes.find((b) => b.id === solo(i)); const ids = (i) => box(i).rows.map((r) => r.id); const to = (n) => Array.from({ length: n }, (_, i) => i + 1);
  assert.deepEqual([ids(0), box(0).more || 0, box(0).h], [[], 0, 51]); assert.deepEqual([ids(1), box(1).more || 0], [to(7), 0]); assert.deepEqual([ids(2), box(2).more || 0], [to(12), 0]); assert.deepEqual([ids(5), box(5).more], [to(12), 1]);
  assert.deepEqual([ids(3), box(3).more], [[...to(10), 30, 41], 29]); assert.equal(ids(4).length, 12); assert.ok(ids(4).every((n) => n >= 40 && n < 54), 'only carriers when there are more than 12'); assert.deepEqual(ids(4), [...ids(4)].sort((a, b) => a - b)); assert.equal(box(4).more, 87);
  assert.deepEqual(box(3).rows.map((r) => r.on === true), [...to(10).map(() => false), true, true]); assert.equal(box(3).rows[10].end, '3 links'); assert.equal(box(3).rows[11].end, 't1.md', 'one target: its name'); assert.equal(box(1).rows[4].end, 't1.md'); assert.ok(!box(3).rows[0].end);
  assert.deepEqual(box(1).rows.map((r) => [r.text, r.level]).slice(0, 3), [['Part 1', 2], ['Part 2', 2], ['Part 3', 3]]);
  assert.deepEqual([0, 1, 3].map((i) => box(i).foot), ['1 line, 0 in, 1 out', '214 lines, 0 in, 1 out', '214 lines, 0 in, 3 out, 2 missing']);
  const hidden = lay.edges.filter((e) => e.from === solo(4) && !ids(4).includes(e.fromRow)); assert.equal(lay.edges.filter((e) => e.from === solo(4)).length, 14); assert.equal(hidden.length, 2, 'two lines leave the "n more" row');
});
test('DFM-T5 s4 a heading that is only a target gives way to the ones that carry a link', () => {
  const map = makeMap([one([{ path: 'n000.md', heads: 20 }, { path: 'n001.md', heads: 2 }])], [{ a: solo(1), b: solo(0), at: [[1, 1, 1], [1, 2, 1], [1, 3, 1], [1, 4, 1]] }, { a: solo(0), b: solo(1), at: Array.from({ length: 11 }, (_, i) => [10 + i, 0, 1]) }]);
  assert.equal(map.heads[0].length, 16, 'the made-up map sends 15 of the 20'); const box = opened(map, { pkg: SOLO }, SIZES[1920], 'targets').lay.boxes.find((b) => b.id === solo(0));
  assert.deepEqual(box.rows.filter((r) => r.on).map((r) => r.id), Array.from({ length: 11 }, (_, i) => 10 + i)); assert.deepEqual([box.rows.length, box.more], [12, 8]); assert.ok(box.rows[0].id <= 4, 'in the order of the file');
});
test('DFM-T5 s4 12 rows up to 2 windows, then link headings only, 5 at most, for all files of the folder', () => {
  const size = SIZES[1920]; // 7 columns; a box of 12 rows is 279 high: 6 of them fit under 1944, 7 are 1953
  const mk = (n) => makeMap([one(flat(n, '', { heads: 12 }))], [{ a: solo(0), b: solo(1), at: [2, 3, 5, 7, 9, 11].map((h) => [h, 0, 1]) }, { a: solo(2), b: solo(1), at: [[4, 0, 1]] }]);
  const low = opened(mk(42), { pkg: SOLO }, size, '6 rows of boxes'); assert.equal(low.lay.rowsMode, 'all'); assert.ok(low.files.every((b) => b.rows.length === 12 && b.h === 279));
  const high = opened(mk(43), { pkg: SOLO }, size, '7 rows of boxes'); assert.equal(high.lay.rowsMode, 'links'); assert.ok(high.files.every((b) => b.rows.length <= 5 && !b.more && b.rows.every((r) => r.on)));
  const box = (i) => high.files.find((b) => b.id === solo(i)); assert.equal(box(0).rows.length, 5); assert.deepEqual(box(2).rows.map((r) => r.id), [4]); assert.deepEqual([box(5).rows.length, box(5).h], [0, 51]); assert.deepEqual([0, 1].map((i) => box(i).foot), ['12 headings, 0 in, 1 out', '12 headings, 2 in, 0 out']);
  assert.equal(sum([...high.lay.edges, ...high.lay.rest].filter((e) => e.from === solo(0)).map((e) => e.n)), 6, 'the line of a heading that is not shown leaves the title');
  assert.equal(opened(mk(43), { pkg: SOLO }, { w: 1872, h: 1400 }, 'a higher window').lay.rowsMode, 'all');
});

/* ---- s5 ---- */
test('DFM-T5 s5 80 lines are drawn at rest, 81 are not', () => {
  for (const n of [79, 80, 81]) { const map = makeMap([one(flat(100))], Array.from({ length: n }, (_, i) => ({ a: solo(i), b: solo(i + 1) }))); const { lay } = opened(map, { pkg: SOLO }, SIZES[1920], `${n} lines`); assert.equal(lay.inside, n); assert.deepEqual([lay.edges.length, lay.rest.length], n > 80 ? [0, n] : [n, 0]); }
});
test('DFM-T5 s5 one line for each heading, target and kind, with its count', () => {
  const map = makeMap([one(flat(3, '', { heads: 9 }))], [{ a: solo(0), b: solo(1), at: [[0, 0, 2], [3, 0, 1], [3, 4, 5]] }, { a: solo(0), b: solo(1), kind: 'path', at: [[3, 0, 7]] }, { a: solo(1), b: solo(0), at: [[2, 0, 1]] }]);
  const { lay } = opened(map, { pkg: SOLO }, SIZES[1920], 'headings'); assert.deepEqual(lay.edges.map((e) => [e.from, e.fromRow, e.to, e.toRow, e.kind, e.n]).sort(), [[solo(0), null, solo(1), null, 'link', 2], [solo(0), 3, solo(1), null, 'link', 1], [solo(0), 3, solo(1), 4, 'link', 5], [solo(0), 3, solo(1), null, 'path', 7], [solo(1), 2, solo(0), null, 'link', 1]].sort());
});
each('s5 every link of a folder has a line, also to the folders on top', (size) => {
  const tally = (list) => { const m = new Map(); for (const [k, n] of list) m.set(k, (m.get(k) ?? 0) + n); return new Map([...m].sort()); };
  for (const p of WIDE.packages) { const lay = pack(WIDE, { pkg: p.id }, size); const at = new Set(lay.boxes.map((b) => b.id)); const seen = (x) => (x.group === p.id ? x.id : x.group); if (p.files > 150) continue;
    const want = FACTS.links.filter((l) => (l.a.group === p.id || l.b.group === p.id) && at.has(seen(l.a)) && at.has(seen(l.b))).map((l) => [`${seen(l.a)} ${seen(l.b)}`, l.n]); assert.deepEqual(tally([...lay.edges, ...lay.rest].map((e) => [`${e.from} ${e.to}`, e.n])), tally(want), p.id); }
});
test('DFM-T5 s5 picking a file moves no box', () => { for (const pkg of [pid('two', ''), pid('mema', ''), pid('kit', '')]) { const place = (l) => l.boxes.map((b) => [b.id, b.x, b.y, b.h]); const file = FACTS.groups.get(pkg)[3].id; assert.deepEqual(place(pack(WIDE, { pkg, file }, SIZES[1920])), place(pack(WIDE, { pkg }, SIZES[1920]))); } });

/* ---- s6 ---- */
// Δ 2026-12-25 (T-0251, rework 2 a): every line as the drawer draws it, walked in steps of 2 px: which boxes lie on it? The edge of a box, where a line ends, is not in it.
const TOP = 28; // the words "In n" and "Out n" over a side
function crossed(lay) {
  const p = draw({ w: lay.w, h: lay.h, boxes: lay.boxes, edges: lay.edges, frames: lay.frames }, { maxRows: Infinity }); const nth = new Map(), bad = [];
  for (const e of lay.edges) {
    const k = `${e.from} ${e.to}`; nth.set(k, (nth.get(k) ?? -1) + 1); const pts = pathPoints(p.d(e.from, e.to, nth.get(k))); let hit = null;
    for (let i = 1; i < pts.length && !hit; i++) { const [[x0, y0], [x1, y1]] = [pts[i - 1], pts[i]]; const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2)); for (let t = 0; t <= n && !hit; t++) { const x = x0 + (x1 - x0) * t / n, y = y0 + (y1 - y0) * t / n; hit = lay.boxes.find((b) => x > b.x + 0.6 && x < b.x + b.w - 0.6 && y > b.y + 0.6 && y < b.y + b.h - 0.6); if (!hit && (y < -0.01 || y > lay.h + 0.01)) hit = { id: 'out of the drawing' }; } }
    if (hit) bad.push(`${k} through ${hit.id}`);
  }
  return bad;
}
const hubOf = (n) => { const into = Math.floor(n * 0.29); return makeMap([one(flat(n + 1, '', { heads: 40 }))], Array.from({ length: n }, (_, i) => (i < into ? { a: solo(i + 1), b: solo(0), at: [[2, 0, 1]] } : { a: solo(0), b: solo(i + 1), at: [[1 + ((i * 7) % 40), 0, 1]] }))); };
each('s6 no line lies under a box, for 1, 12, 41, 112 and 171 neighbours', (size, t) => {
  for (const n of [1, 12, 41, 112, 171]) { const map = hubOf(n); near(map, { file: solo(0) }, size); let lay, ms = Infinity; for (let i = 0; i < 5; i++) { const t0 = performance.now(); lay = near(map, { file: solo(0) }, size); ms = Math.min(ms, performance.now() - t0); } const bad = crossed(lay); /* best of five (T-0294): one look measured the load of the server */ assert.deepEqual(bad.slice(0, 3), [], `${n}: ${bad.length} of ${lay.edges.length} lines through a box`); assert.ok(ms < 20, `${n}: placed in ${ms.toFixed(1)} ms`); t.diagnostic(`${n}: 0 of ${lay.edges.length}, ${ms.toFixed(1)} ms`); }
});
test('DFM-T5 s6 the words In n and Out n stand over the sides, and the lines keep the colour of their kind', () => {
  const words = (lay) => lay.frames.map((f) => [f.id, f.title, String(f.count), Boolean(f.bare)]); const size = SIZES[1920];
  assert.deepEqual(words(near(hubOf(112), { file: solo(0) }, size)), [['in', 'In', '32', true], ['out', 'Out', '80', true]]); assert.deepEqual(words(near(hubOf(1), { file: solo(0) }, size)), [['out', 'Out', '1', true]]);
  const both = makeMap([one([...flat(3), { path: 'n003.md', missing: 2 }, ...flat(5).slice(4)])], [{ a: solo(0), b: solo(1) }, { a: solo(1), b: solo(0) }, { a: solo(2), b: solo(0) }, { a: solo(4), b: solo(3) }]);
  assert.deepEqual(words(near(both, { file: solo(0) }, size)), [['in', 'In', '2 (1 also out)', true], ['out', 'Out', '1', true]], 'the number is all that link to it, as at its foot'); assert.deepEqual(words(near(both, { file: solo(3) }, size)), [['in', 'In', '1', true]], 'nothing out: no word over what was not found'); assert.deepEqual(words(near(both, { file: solo(2), off: ['solo'] }, size)), []);
  const over = near(hubOf(171), { file: solo(0) }, size); assert.deepEqual(words(over).map((w) => w[2]), ['49', '122'], 'the ones left out are counted too'); assert.equal(over.moreFiles, 22);
  assert.ok(over.edges.every((e) => e.keep === true)); assert.ok(pack(WIDE, { pkg: pid('kit', '') }, size).edges.every((e) => !e.keep && !e.via));
});
function around(map, st, size, why, f = facts(map, st)) {
  const lay = near(map, st, size); sound(lay, why); const mid = lay.boxes.find((b) => b.id === st.file); assert.ok(mid, `${why}: the file itself`); const files = lay.boxes.filter((b) => b.type === 'file' && b !== mid);
  const out = new Map(), into = new Map(); for (const l of f.links) { if (l.a.id === st.file) out.set(l.b.id, [...(out.get(l.b.id) ?? []), l]); if (l.b.id === st.file) into.set(l.a.id, [...(into.get(l.a.id) ?? []), l]); }
  const all = new Set([...out.keys(), ...into.keys()]); assert.ok(files.length + 1 <= 150, `${why}: ${files.length + 1} file boxes`); assert.equal(files.length, Math.min(149, all.size), `${why}: neighbours`); assert.equal(lay.moreFiles ?? 0, all.size - files.length, `${why}: left out`);
  const full = new Map(); for (const b of files) { assert.ok(all.has(b.id), `${why}: a stranger`); if (out.has(b.id)) assert.ok(b.x >= mid.x + mid.w, `${why}: out stands right`); else assert.ok(b.x + b.w <= mid.x, `${why}: in stands left`);
    const rows = new Set([...(into.get(b.id) ?? []).flatMap((l) => l.at.map((a) => a[0])), ...(out.get(b.id) ?? []).flatMap((l) => l.at.map((a) => a[1]))].filter(Boolean)); assert.deepEqual(b.rows.map((r) => r.id), lay.tight ? [] : [...rows].sort((x, y) => x - y), `${why}: only the rows that link with it`); full.set(b.id, 51 + 19 * rows.size); }
  const carry = new Set(f.links.filter((l) => l.a.id === st.file).flatMap((l) => l.at.map((a) => a[0])).filter(Boolean)); assert.ok([...carry].every((n) => mid.rows.some((r) => r.id === n)), `${why}: all its carrying rows`); assert.ok(!mid.more, `${why}: no row of the middle file waits`);
  const shown = new Set(files.map((b) => b.id)); assert.equal(sum(lay.edges.filter((e) => shown.has(e.from) || shown.has(e.to)).map((e) => e.n)), sum([...out, ...into].filter(([id]) => shown.has(id)).flatMap(([, l]) => l.map((x) => x.n))), `${why}: every line is drawn`);
  const bad = crossed(lay); assert.deepEqual(bad.slice(0, 3), [], `${why}: ${bad.length} of ${lay.edges.length} lines through a box`); for (const f of lay.frames) { assert.equal(f.h, TOP); assert.ok(lay.boxes.every((b) => !hits(b, f)), `${why}: a box over the word ${f.title}`); const side = lay.boxes.filter((b) => (f.id === 'in' ? b.x < mid.x : b.x > mid.x)); assert.deepEqual([f.x, f.y + TOP, f.x + f.w], [Math.min(...side.map((b) => b.x)), Math.min(...side.map((b) => b.y)), Math.max(...side.map((b) => b.x + b.w))], `${why}: ${f.title} stands right over its side`); }
  const [cl, cr] = [colsOf(lay.boxes.filter((b) => b.x < mid.x)), colsOf(lay.boxes.filter((b) => b.x > mid.x))]; for (const side of [cl, cr]) for (let i = 1; i < side.length; i++) assert.ok(Math.abs(side[i] - side[i - 1] - 254) <= 1, `${why}: 28 px between columns of a side`);
  const gaps = [cl.length ? mid.x - cl.at(-1) - 226 : null, cr.length ? cr[0] - mid.x - 226 : null]; const count = cl.length + cr.length + 1; if (count > 3) assert.ok(lay.w <= size.w + 0.01, `${why}: ${lay.w} wide in ${size.w}`); for (const g of gaps) if (g !== null) assert.ok(g >= 60 - 0.01 && g <= 240 + 0.01, `${why}: a gap of ${g}`);
  for (const side of [cl, cr]) if (side.length > 1) { const mine = lay.boxes.filter((b) => side.includes(Math.round(b.x))); assert.ok(sum(mine.map((b) => b.h)) + (lay.tight === 2 ? 6 : 14) * (mine.length - 1) > size.h - 30 - TOP - 14, `${why}: a second column that is not needed`); }
  assert.ok(Math.abs(lay.first.cx - mid.x - mid.w / 2) < 1 && Math.abs(lay.first.cy - mid.y - mid.h / 2) < 1, `${why}: the middle file comes first`);
  // all neighbours in the height of the window: more columns, then no rows (tight 1), then titles alone (tight 2); never earlier than needed
  const high = Math.max(...[cl, cr].flat().map((x) => { const c = lay.boxes.filter((b) => Math.round(b.x) === x); return Math.max(...c.map((b) => b.y + b.h)) - Math.min(...c.map((b) => b.y)); }), 0); assert.ok([0, 1, 2].includes(lay.tight), `${why}: tight ${lay.tight}`); if (lay.tight < 2) assert.ok(high <= size.h + 0.01, `${why}: a side of ${high} in ${size.h}, tight ${lay.tight}`);
  if (lay.tight && !lay.boxes.some((b) => b.type === 'lost')) {
    const sides = [files.filter((b) => b.x < mid.x), files.filter((b) => b.x > mid.x)].map((l) => l.map((b) => (lay.tight === 2 ? 51 : full.get(b.id)))); const roomy = (hs, c) => !hs.length || (sum(hs) + 14 * hs.length) / c + Math.max(...hs) <= size.h - TOP - 14; const extra = Math.max(0, Math.floor((size.w - 822) / 254));
    for (let k = 0; k <= extra; k++) assert.ok(!(roomy(sides[0], 1 + k) && roomy(sides[1], 1 + extra - k)), `${why}: tight ${lay.tight} with room for less`);
  }
  assert.ok(Math.abs(lay.scale - Math.min(1, size.w / lay.w, size.h / lay.h)) < 1e-9, `${why}: scale`); assert.equal(lay.whole, lay.scale >= 0.92, `${why}: whole`);
  return { lay, mid, files, gaps, count };
}
test('DFM-T5 s6 three columns, the gap by the width of the window', () => {
  const map = makeMap([one(flat(5, '', { heads: 45 }))], [{ a: solo(0), b: solo(1), at: Array.from({ length: 41 }, (_, i) => [i + 3, 0, 1]) }, { a: solo(0), b: solo(2), at: [[9, 7, 1]] }, { a: solo(3), b: solo(0), at: [[5, 0, 1]] }, { a: solo(2), b: solo(0), at: [[8, 2, 1]] }, { a: solo(3), b: solo(4) }]);
  for (const [w, gap] of [[1872, 240], [1318, 240], [1312, 240], [1100, 199], [908, 103], [800, 60]]) { const { lay, mid, gaps, count } = around(map, { file: solo(0) }, { w, h: 660 }, `gap at ${w}`); assert.deepEqual(gaps, [gap, gap], `at ${w}`); assert.equal(count, 3); assert.ok(mid.rows.length >= 41, 'no cap on the rows in the middle'); assert.deepEqual(lay.boxes.map((b) => b.id).sort(), [0, 1, 2, 3].map(solo)); }
});
each('s6 a hub with 105 out and 66 in, and every kind of side', (size) => {
  const cols = { 1872: 7, 1318: 4, 1312: 4, 908: 3 }[size.w]; assert.equal(around(WIDE, { file: HUB }, size, 'hub', FACTS).count, cols, 'columns in all');
  for (let i = 0; i < FACTS.here.length; i += 23) around(WIDE, { file: FACTS.here[i].id }, size, FACTS.here[i].id, FACTS);
});
test('DFM-T5 s6 rows while they fit, then feet, then titles alone', () => {
  const star = (n) => makeMap([one(flat(n + 2, '', { heads: 4 }))], [{ a: solo(0), b: solo(n + 1) }, ...Array.from({ length: n }, (_, i) => ({ a: solo(i + 1), b: solo(0), at: [[2, 0, 1]] }))]); const size = SIZES['the panel at 1366']; // one column a side and no room for more, 660 high
  // 28 for the word over the side leave 632; a box with its row is 70 high, without 51, the title alone 33; 14, 14 and 6 between them
  assert.deepEqual([1, 7, 8, 9, 10, 17, 40].map((n) => { const { lay } = around(star(n), { file: solo(0) }, size, `${n} in`); return [n, lay.tight, lay.whole]; }), [[1, 0, true], [7, 0, true], [8, 1, true], [9, 1, true], [10, 2, true], [17, 2, true], [40, 2, false]]);
  assert.equal(around(WIDE, { file: HUB }, SIZES[1920], 'hub', FACTS).lay.whole, true, 'all 171 neighbours of the hub in one window at 1920');
});
test('DFM-T5 s6 ringIn: is each of these boxes whole in what the reader sees', () => {
  const lay = { boxes: [{ id: 'a', x: 10, y: 20, w: 226, h: 51 }, { id: 'b', x: 300, y: 20, w: 226, h: 51 }] }; const ringIn = need('ringIn'); const see = (ids, x, y, w, h) => ringIn(lay, new Set(ids), { x, y, w, h });
  assert.deepEqual([see(['a'], 10, 20, 226, 51), see(['a', 'b'], 0, 0, 526, 71), see([], 0, 0, 1, 1)], [true, true, true]);
  assert.deepEqual([see(['a'], 11, 20, 400, 400), see(['a'], 10, 21, 400, 400), see(['a'], 0, 0, 235, 400), see(['a'], 0, 0, 400, 70), see(['a', 'b'], 0, 0, 500, 400), see(['a', 'none'], 0, 0, 900, 900)], [false, false, false, false, false, false]);
});
test('DFM-T5 s6 nobody linked; what was not found stands in one dashed box, with names once the file was read', () => {
  const map = makeMap([one([{ path: 'n000.md', heads: 2 }, { path: 'n001.md', missing: 2, ambiguous: 1 }])]); const lone = around(map, { file: solo(0) }, SIZES[1920], 'alone'); assert.deepEqual([lone.lay.boxes.length, lone.lay.edges.length], [1, 0]);
  const lost = (detail) => around(map, { file: solo(1), detail }, SIZES[1366], 'lost').lay.boxes.filter((b) => b.type === 'lost'); assert.deepEqual(lost(null).map((b) => b.title), ['Not found 3']);
  const u = (want, why, line) => ({ kind: 'link', why, want, line, n: 1 }); const [box] = lost({ unresolved: [u('gone-a.md', 'missing', 4), u('gone-b.md', 'missing', 9), u('twice', 'ambiguous', 11), u('far.md', 'outside', 12)] });
  assert.equal(box.title, 'Not found 3'); assert.deepEqual(box.rows.map((r) => r.text), ['gone-a.md', 'gone-b.md', 'twice']); assert.ok(box.h >= 32 + 57);
});

/* ---- s7 ---- */
test('DFM-T5 s7 one hop, two hops, closed folders with a count, filters', () => {
  const g = (id, n, kind = 'repo') => ({ id, label: id, kind, groups: [{ path: '', files: flat(n) }] }); const f = (h, i) => fid(h, `n00${i}.md`);
  const map = makeMap([g('a', 7), g('b', 4), g('c', 3), g('d', 2, 'memory')], [{ a: f('a', 0), b: f('a', 1) }, { a: f('a', 2), b: f('a', 0) }, { a: f('a', 0), b: f('b', 0) }, { a: f('b', 1), b: f('a', 0) }, { a: f('a', 0), b: f('b', 1) }, { a: f('a', 1), b: f('a', 3) }, { a: f('b', 0), b: f('b', 2) }, { a: f('b', 0), b: f('c', 0) }, { a: f('c', 1), b: f('a', 1) }, { a: f('a', 3), b: f('a', 4) }, { a: f('a', 0), b: f('d', 0) }, { a: f('d', 0), b: f('a', 5) }]);
  const see = (st) => { const h = need('hopsOf')(map, { view: 'package', pkg: pid('a', ''), file: f('a', 0), ...st }, f('a', 0)); return { one: [...h.one].sort(), two: [...h.two].sort(), badges: [...h.badges].sort(), count: h.count }; }; const p = (h) => pid(h, '');
  assert.deepEqual(see({}), { one: [f('a', 1), f('a', 2), p('b'), p('d')].sort(), two: [f('a', 3), f('a', 5), p('c')].sort(), badges: [[p('b'), '2 linked'], [p('d'), '1 linked']], count: { one: 5, two: 5 } });
  const without = { one: [f('a', 1), f('a', 2), p('b')].sort(), two: [f('a', 3), p('c')].sort(), badges: [[p('b'), '2 linked']], count: { one: 4, two: 4 } }; assert.deepEqual(see({ off: ['d'] }), without, 'home off'); assert.deepEqual(see({ kinds: ['memory'] }), without, 'kind off');
  const big = need('hopsOf')(WIDE, { view: 'package', pkg: pid('two', ''), file: HUB }, HUB); assert.equal(big.count.one, 171);
});

/* ---- s8 ---- */
each('s8 homes off, kinds off, one folder only, everything off', (size) => {
  const off = ['one', 'mema']; const lay = homes(WIDE, { off }, size); sound(lay, 'homes off'); assert.equal(lay.boxes.length, 43 - 14); assert.equal(lay.frames.length, 9); assert.equal(sum(lay.boxes.map(filesIn)), facts(WIDE, { off }).here.length); assert.ok([...lay.edges, ...lay.rest].length > 0);
  const kinds = ['memory']; const some = homes(WIDE, { kinds }, size); sound(some, 'kind off'); assert.equal(sum(some.boxes.map(filesIn)), facts(WIDE, { kinds }).here.length); assert.equal(some.frames.length, 9, 'a home with no file left has no frame');
  opened(WIDE, { pkg: pid('two', ''), off, kinds }, size, 'an open folder, homes off'); around(WIDE, { file: HUB, off, kinds }, size, 'near, homes off');
  const only = opened(WIDE, { pkg: pid('two', ''), only: pid('two', '') }, size, 'only this folder', FACTS); assert.equal(only.top.length, 0); assert.equal(only.files.length, 142);
  for (const st of [{ off: WIDE.homes.map((h) => h.id) }, { kinds: ['claude', 'skill', 'ticket', 'runbook', 'reference', 'rule', 'memory', 'kit', 'doc'] }]) { const none = homes(WIDE, st, size); assert.deepEqual([none.boxes, none.edges, none.rest, none.frames], [[], [], [], []]); assert.ok(Number.isFinite(none.scale)); }
});
// Δ 2026-12-25 (T-0251, rework 1 point 6): "Only this folder" on a subfolder is only it, in the open folder, near, the hops and the start.
function onlyMap() {
  const f = (p) => fid('solo', `old/${p}`); const away = fid('src', 'n000.md'); const me = f('y1/n000.md');
  const map = makeMap([one([], { groups: [{ path: 'old', archive: true, files: [...flat(3, 'old/y1'), ...flat(1, 'old/y1/deep'), ...flat(3, 'old/y10'), ...flat(2, 'old/y2'), ...flat(1, 'old')] }] }), { id: 'src', label: 'Src', kind: 'repo', groups: [{ path: '', files: flat(1) }] }],
    [{ a: me, b: f('y1/n001.md') }, { a: f('y1/deep/n000.md'), b: me }, { a: me, b: f('y2/n000.md') }, { a: f('y10/n000.md'), b: me }, { a: f('n000.md'), b: me }, { a: me, b: away }, { a: f('y1/n001.md'), b: f('y2/n001.md') }, { a: f('y1/n001.md'), b: f('y1/n002.md') }]);
  const pkg = pid('solo', 'old'); return { map, f, me, pkg, away, st: { pkg, sub: 'old/y1', file: me, only: pkg, onlySub: 'old/y1' } };
}
each('s8 only a subfolder: no folder on top and no line out of it', (size) => {
  const { map, f, me, pkg, st } = onlyMap(); const lay = pack(map, st, size); sound(lay, 'only y1');
  assert.deepEqual(lay.boxes.map((b) => b.id).sort(), [me, f('y1/n001.md'), f('y1/n002.md'), `${pkg}/y1/deep`].sort()); assert.equal(lay.moreFolders, 0); assert.equal([...lay.edges, ...lay.rest].length, 3); assert.deepEqual([lay.frames[0].title, lay.frames[0].count], ['old/y1', 4]);
});
test('DFM-T5 s8 only a subfolder: near and the hops stay in it, also from a deeper folder; the start counts only it', () => {
  const { map, f, me, pkg, st } = onlyMap(); const size = SIZES[1920]; const ids = (s) => near(map, s, size).boxes.map((b) => b.id).sort(); const mine = [me, f('y1/n001.md'), f('y1/deep/n000.md')].sort();
  assert.deepEqual(ids(st), mine); assert.deepEqual(ids({ ...st, sub: 'old/y1/deep' }), mine, 'the filter is not the open folder');
  const h = need('hopsOf')(map, { view: 'package', ...st }, me); assert.deepEqual([[...h.one].sort(), [...h.two], h.count], [[f('y1/n001.md'), `${pkg}/y1/deep`].sort(), [f('y1/n002.md')], { one: 2, two: 1 }]);
  const n = need('hopsOf')(map, { ...st, view: 'near' }, me); assert.deepEqual([...n.one].sort(), mine.filter((id) => id !== me));
  const start = homes(map, st, size); assert.deepEqual(start.boxes.map((b) => [b.id, filesIn(b)]), [[pkg, 4]]);
});
test('DFM-T5 s8 only a whole folder keeps its subfolders; without a folder the subfolder hides nothing', () => {
  const { map, me, away, st } = onlyMap(); const size = SIZES[1920]; const all = near(map, { file: me }, size).boxes.map((b) => b.id); assert.equal(all.length, 7);
  assert.deepEqual(near(map, { ...st, onlySub: null }, size).boxes.map((b) => b.id), all.filter((id) => id !== away)); assert.equal(near(map, { ...st, only: null }, size).boxes.length, 7);
});
test('DFM-T5 s8 the way to a file: "only" stays for a file in the subfolder and goes, whole, for one outside it', () => {
  const { map, f, me, pkg, away, st } = onlyMap(); const way = (id) => { const to = need('wayTo')(map, st, id); assert.ok(pack(map, to, SIZES[1920]).boxes.some((b) => b.id === id), `no box for ${id}`); return [to.pkg, to.sub, to.only, to.onlySub]; };
  assert.deepEqual(way(me), [pkg, 'old/y1', pkg, 'old/y1']); assert.deepEqual(way(f('y1/deep/n000.md')), [pkg, 'old/y1/deep', pkg, 'old/y1']);
  assert.deepEqual(way(f('y10/n000.md')), [pkg, 'old/y10', null, null]); assert.deepEqual(way(away), [pid('src', ''), null, null, null]);
});

/* ---- s9 ---- */
test('DFM-T5 s9 the same map gives the same picture, and nothing in the map is changed', () => {
  const was = JSON.stringify(WIDE); const size = SIZES[1366]; const run = (m) => [homes(m, {}, size), pack(m, { pkg: pid('two', ''), file: HUB }, size), pack(m, { pkg: BIGGEST }, size), near(m, { file: HUB }, size), need('hopsOf')(m, { view: 'package', pkg: pid('two', ''), file: HUB }, HUB)];
  const first = run(WIDE); pack(WIDE, { pkg: pid('kit', '') }, SIZES[1920]); assert.deepEqual(run(WIDE), first); assert.deepEqual(run(structuredClone(WIDE)), first); assert.equal(JSON.stringify(WIDE), was);
  const st = Object.freeze({ view: 'package', pkg: BIGGEST, off: Object.freeze([]), kinds: Object.freeze([]), shown: Object.freeze({}) }); need('wayTo')(WIDE, st, HUB); pack(WIDE, st, size);
});
test('DFM-T5 s9 a map of an older scan, without headings: boxes with no rows, lines from title to title', () => {
  const old = structuredClone(WIDE); delete old.heads; old.linkCols = old.linkCols.slice(0, 5); old.links = old.links.map((l) => l.slice(0, 5));
  for (const lay of [homes(old, {}, SIZES[1920]), pack(old, { pkg: pid('kit', '') }, SIZES[1920]), near(old, { file: HUB }, SIZES[1920])]) { sound(lay, `old map, ${lay.view}`); assert.ok(lay.boxes.every((b) => !b.rows.length && !b.more)); assert.ok([...lay.edges, ...lay.rest].every((e) => e.fromRow === null && e.toRow === null)); }
});
test('DFM-T5 s9 the way to a file: the state in which its box stands', () => {
  const start = { view: 'homes', off: ['one', 'two'], kinds: [], shown: {} };
  for (const f of FACTS.here.filter((x, i) => i % (x.group === BIGGEST ? 5 : 11) === 0)) { const st = need('wayTo')(WIDE, start, f.id); assert.equal(st.pkg, f.group); assert.ok(pack(WIDE, st, SIZES[1366]).boxes.some((b) => b.id === f.id), `no box for ${f.id}`); }
  assert.equal(need('wayTo')(WIDE, start, 'f_nobody'), null);
});

/* ---- s10 ---- */
test('DFM-T5 s10 60 made-up maps from a fixed seed, each at a window of its own', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const d = dice(seed * 7919); const kinds = ['rule', 'memory', 'skill', 'kit', 'repo'];
    const list = Array.from({ length: d.int(1, 14) }, (_, h) => ({ id: `h${h}`, label: `Home ${h}`, kind: d.pick(kinds), groups: Array.from({ length: d.int(0, 9) }, (_, g) => { const path = g ? `g${g}` : ''; const n = d.r() < 0.05 ? d.int(140, 260) : d.int(0, 14); const deep = d.r() < 0.4; return { path, archive: g > 0 && d.r() < 0.1, files: Array.from({ length: n }, (_, i) => ({ path: [path, g && deep ? `s${i % 4}` : '', `n${String(i).padStart(3, '0')}.md`].filter(Boolean).join('/'), heads: d.r() < 0.3 ? 0 : d.int(1, d.r() < 0.1 ? 99 : 14), missing: d.r() < 0.1 ? d.int(1, 3) : 0 })) }; }) }));
    const all = list.flatMap((h) => h.groups.flatMap((g) => g.files.map((f) => ({ id: fid(h.id, f.path), heads: f.heads })))); if (!all.length) continue; const links = new Map();
    for (let k = d.int(0, all.length * 2); k; k--) { const a = d.pick(all), b = d.r() < 0.3 ? all[0] : d.pick(all), kind = d.pick(KINDS); if (a !== b) links.set(`${a.id} ${b.id} ${kind}`, { a: a.id, b: b.id, kind, at: [...new Map(Array.from({ length: d.int(1, 3) }, () => { const [p, q] = [d.int(0, a.heads), d.r() < 0.8 ? 0 : d.int(0, b.heads)]; return [`${p} ${q}`, [p, q, d.int(1, 3)]]; })).values()] }); }
    const map = makeMap(list, [...links.values()]); const size = { w: d.int(800, 3800), h: d.int(420, 2000) }; const f = facts(map); const why = `seed ${seed}, ${size.w}x${size.h}`;
    const start = homes(map, {}, size); sound(start, why); assert.equal(sum(start.boxes.map(filesIn)), all.length, why); assert.equal(start.boxes.length, f.groups.size, why); assert.ok(start.edges.length <= 12, why); assert.ok(Math.abs(start.scale - Math.min(1, size.w / start.w, size.h / start.h)) < 1e-9, why);
    for (const p of map.packages.filter((x) => x.files).slice(0, 12)) { const { mine } = opened(map, { pkg: p.id }, size, `${why}, ${p.id}`, f); for (const b of mine.filter((x) => x.type === 'folder')) opened(map, { pkg: p.id, sub: [p.path, b.id.slice(p.id.length + 1)].filter(Boolean).join('/') }, size, `${why}, ${b.id}`, f); }
    for (let k = 0; k < 6; k++) around(map, { file: k ? d.pick(all).id : all[0].id }, size, `${why}, near`, f);
  }
});
