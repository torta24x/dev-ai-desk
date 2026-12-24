// DOC-T8 [sev:high] Dev Desk T-0241 Docs tab: where everything stands on the map (public/docs-map-layout.js).
// Owner words (2026-12-24, verbatim): "I want you to add doc section in dev desk with UML like diagram for all MD file and links and the strcuture of mdeium , advnce mode as UML diagram"
// DOC-T8 s1 homes: 1, 9 and 12 at 1920 and 1366: columns 5 and 4, package 240x168, 12 homes = 632 px, all in the stage, no box over a box. A home that is off is not there.
// DOC-T8 s2 home lines: at most 12, the strongest; every pair of 12 homes is drawn once: no line through a box that is not its end, no line on another, both ends on the edge of their box.
// DOC-T8 s3 the count of a line lies over no box and over no other count (as drawn).
// DOC-T8 s4 a package of 20, 141 and 340 files: rows, open and folded bands, the archive, the "n more" tile, never over 150 boxes in a step.
// DOC-T8 s5 a picked file: lines only at 12 or fewer linked boxes in sight, at most 12 stubs, nothing over anything.
// DOC-T8 s6 neighbours: 105 out and 66 in; the side with one far group stands open or can be opened; every line ends at its row and crosses no box.
// DOC-T8 s7 the same input gives the same picture and is not changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { BIG, byId, cssRules, data, fid, flat, HOMES12, homesMap, hubMap, labelBox, labelsOver, looseEnds, makeMap, outside, over, overlaps, pid, repoFiles, sharedLines, SIZES, SMALL, state, text, throughBoxes } from './doc-geo.mjs';

const lib = await import('../public/docs-map-layout.js').catch((e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; });
const draw = await import('../public/docs-map.js').catch((e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; });
const need = (from, name) => { assert.equal(typeof from[name], 'function', `${name} is not there`); return from[name]; };
const homes = (map, st, size) => need(lib, 'layoutHomes')(map, state(st), size);
const pack = (map, st, size) => need(lib, 'layoutPackage')(map, state({ view: 'package', ...st }), size);
const near = (map, st, size) => need(lib, 'layoutNear')(map, state({ view: 'near', ...st }), size);
const of = (lay, ...types) => lay.boxes.filter((b) => types.includes(b.type));
const none = (list, why) => assert.deepEqual(list.slice(0, 6), [], `${why}: ${list.length}`);
const rowsOf = (boxes) => new Set(boxes.map((b) => Math.round(b.y))).size;
const drawn = (map, lay, st) => { const document = makeDocument(); const host = document.createElement('div'); document.body.append(host); const no = () => {}; need(draw, 'drawMap')(host, lay, { document, map, state: state(st), matches: null, onPick: no, onOpen: no, onNear: no, onBand: no, onMore: no, onGroup: no, onStub: no }); return host; };
const rules = cssRules('docs-map.css');
const labels = (host) => byId(host, 'docs-arrow').flatMap((g) => [...g.querySelectorAll('text')].filter((t) => t.textContent).map((t) => labelBox(t, rules)));
const PAIRS = HOMES12.flatMap((_, a) => HOMES12.slice(a + 1).map((_, i) => [a, a + 1 + i]));
// every pair of n homes in turns of 12, once in order and once spread, and one home that points to all others
const turns = (n) => { const all = PAIRS.filter(([, b]) => b < n); const spread = all.map((p, i) => [p, (i * 29) % 66]).sort((x, y) => x[1] - y[1]).map(([p]) => p); const cut = (l) => l.flatMap((_, i) => (i % 12 ? [] : [l.slice(i, i + 12)])); return [...cut(all), ...cut(spread), ...[0, n >> 1, n - 1].map((h) => all.filter((p) => p.includes(h)))]; };

// with the panel open the neighbours stand beside it: 560 and 410 less
const BESIDE = [...SIZES, ['1920 beside the panel', { w: 1312, h: 972 }], ['1366 beside the panel', { w: 908, h: 660 }]];
for (const [name, size] of SIZES) {
  test(`DOC-T8 s1 ${name}: 1, 9 and 12 homes stand whole in the stage`, () => {
    for (const n of [1, 9, 12]) {
      const lay = homes(homesMap(n), {}, size); const boxes = of(lay, 'home'); assert.equal(boxes.length, n); none(overlaps(lay.boxes), `${n} homes, box over box`); none(outside(lay.boxes, size.w, size.h), `${n} homes, outside`);
      for (const b of boxes) assert.deepEqual([b.w, b.h], [240, 168]);
      const cols = size === BIG ? 5 : 4; assert.equal(new Set(boxes.map((b) => Math.round(b.x))).size, Math.min(n, cols)); assert.equal(rowsOf(boxes), Math.ceil(n / cols));
      if (n === 12) assert.equal(Math.max(...boxes.map((b) => b.y + b.h)) - Math.min(...boxes.map((b) => b.y)), 632);
      assert.deepEqual(boxes.map((b) => b.id), HOMES12.slice(0, n).map((h) => pid(h)), 'in the order of the config, by the id of the root group');
    }
  });
  test(`DOC-T8 s2 ${name}: no line between homes goes through a box or lies on another line`, () => {
    for (const n of [2, 9, 12]) for (const pairs of turns(n)) {
      const lay = homes(homesMap(n, pairs), {}, size); const boxes = of(lay, 'home'); const why = `${n} homes, pairs ${pairs.map((p) => p.join('-')).join(' ')}`;
      assert.equal(lay.arrows.length, pairs.length, why); none(throughBoxes(lay.arrows, boxes), `${why}: line through box`); none(looseEnds(lay.arrows, boxes), `${why}: loose end`); none(sharedLines(lay.arrows), `${why}: line on line`);
      none(outside(lay.arrows.flatMap((a) => a.points.map(([x, y]) => ({ id: `${a.from} > ${a.to}`, x, y, w: 0, h: 0 }))), size.w, size.h), `${why}: line outside`);
    }
  });
  test(`DOC-T8 s3 ${name}: the count of a line lies over no box and over no other count`, () => {
    for (const n of [2, 9, 12]) for (const pairs of turns(n)) { const map = homesMap(n, pairs); const lay = homes(map, {}, size); const got = labels(drawn(map, lay, {})); assert.equal(got.length, pairs.length, 'one count for each line'); const why = `${n} homes, pairs ${pairs.map((p) => p.join('-')).join(' ')}`; none(labelsOver(got, of(lay, 'home')), `${why}: count over box`); none(overlaps(got), `${why}: count over count`); none(outside(got, size.w, size.h), `${why}: count outside`); }
  });
  test(`DOC-T8 s4 ${name}: 20 files are in sight, 141 are one band that pans`, () => {
    for (const [n, rows] of [[20, [3, 4]], [141, [21, 29]]]) {
      const map = makeMap([{ id: 'notes', kind: 'memory', files: flat(n) }]); const lay = pack(map, { pkg: pid('notes') }, size); const boxes = of(lay, 'class'); assert.equal(boxes.length, n);
      for (const b of boxes) assert.deepEqual([b.w, b.h], [220, 76]); assert.equal(rowsOf(boxes), rows[size === BIG ? 0 : 1]);
      none(overlaps(lay.boxes), 'box over box'); none(outside(lay.boxes, size.w, n === 20 ? size.h : Math.max(size.h, lay.h)), 'outside'); assert.equal(lay.arrows.length, 0, 'no line at rest');
    }
  });
  test(`DOC-T8 s4 ${name}: 20 skills, each in its own folder, are in sight too`, () => {
    const files = Array.from({ length: 20 }, (_, i) => ({ path: `skill-${i}/SKILL.md`, group: `skill-${i}` })); const lay = pack(makeMap([{ id: 'skills', kind: 'skill', files }]), { pkg: pid('skills') }, size);
    assert.equal(of(lay, 'class').length, 20); assert.equal(rowsOf(of(lay, 'class')), size === BIG ? 3 : 4); none(overlaps(lay.boxes), 'box over box'); none(outside(lay.boxes, size.w, size.h), 'outside');
  });
  test(`DOC-T8 s4 ${name}: a repo of 340 opens its small folders and folds the rest`, () => {
    const map = makeMap([{ id: 'alpha', files: repoFiles(), archive: ['docs/03-archive'] }]); const st = { pkg: pid('alpha') }; const first = pack(map, st, size); const seen = (lay) => new Set(of(lay, 'class').map((b) => b.id));
    const shown = seen(first); for (const f of map.files) { const g = map.packages[f[1]].path; if (g === 'docs/02-next' || g === 'docs/03-archive') assert.ok(!shown.has(f[0]), `${f[3]} is folded`); else if (g !== 'packages') assert.ok(shown.has(f[0]), `${f[3]} is in sight`); }
    const host = drawn(map, first, { view: 'package', ...st }); const heads = byId(host, 'docs-band'); const head = (word) => heads.find((b) => b.textContent.includes(word));
    assert.equal(head('docs/02-next')?.getAttribute('aria-expanded'), 'false'); assert.match(head('docs/02-next').textContent, /132/); assert.equal(head('docs/03-archive')?.getAttribute('aria-expanded'), 'false'); assert.match(head('docs/03-archive').textContent, /150/); assert.equal(head('docs/01-built')?.getAttribute('aria-expanded'), 'true');
    const bands = of(first, 'band').sort((a, b) => a.y - b.y).map((b) => text(heads.find((h) => data(h, 'key') === (b.key ?? b.id)))); assert.ok(bands.findIndex((t) => t.includes('docs/01-built')) < bands.findIndex((t) => t.includes('docs/02-next')) && bands.findIndex((t) => t.includes('docs/02-next')) < bands.findIndex((t) => t.includes('docs/03-archive')), `bands in path order: ${bands}`); none(overlaps(first.boxes), 'box over box'); none(outside(first.boxes, size.w, Math.max(size.h, first.h)), 'outside');
    const next = pack(map, { ...st, bands: { [data(head('docs/02-next'), 'key')]: true } }, size); assert.equal([...seen(next)].filter((x) => !shown.has(x)).length, 132); none(overlaps(next.boxes), 'one more band open: box over box');
    const arch = pack(map, { ...st, bands: { [data(head('docs/03-archive'), 'key')]: true } }, size); none(overlaps(arch.boxes), 'archive open: box over box'); assert.ok(of(arch, 'band').length >= of(first, 'band').length + 3, 'the archive opens to its three folders'); assert.equal(seen(arch).size, shown.size, 'and they stand folded');
  });
  test(`DOC-T8 s4 ${name}: a flat folder of 200 gives 150 and a tile, then all`, () => {
    const map = makeMap([{ id: 'notes', files: flat(200), kind: 'memory' }]); const st = { pkg: pid('notes') }; let lay = pack(map, st, size);
    if (!of(lay, 'class').length) { const key = data(byId(drawn(map, lay, { view: 'package', ...st }), 'docs-band')[0], 'key'); st.bands = { [key]: true }; lay = pack(map, st, size); }
    assert.equal(of(lay, 'class').length, 150); const tile = byId(drawn(map, lay, { view: 'package', ...st }), 'docs-more'); assert.equal(tile.length, 1); assert.match(tile[0].textContent, /50/); none(overlaps(lay.boxes), 'box over box'); assert.equal(rowsOf(of(lay, 'class')), size === BIG ? 22 : 30);
    const all = pack(map, { ...st, shown: { [data(tile[0], 'key')]: 300 } }, size); assert.equal(of(all, 'class').length, 200); assert.equal(of(all, 'more').length, 0); none(overlaps(all.boxes), 'all: box over box');
  });
  test(`DOC-T8 s5 ${name}: a picked file has lines at 12 linked boxes and none at 13`, () => {
    for (const [n, links] of [[20, 3], [20, 12], [20, 13], [141, 12]]) for (const at of [0, 9, 19]) {
      const files = flat(n); const id = (i) => fid('notes', files[i % n].path); const map = makeMap([{ id: 'notes', kind: 'memory', files }], Array.from({ length: links }, (_, i) => [id(at), id(at + 1 + i), 'memory']));
      const st = { pkg: pid('notes'), file: id(at) }; const lay = pack(map, st, size); const why = `${n} files, box ${at}, ${links} links`; const boxes = of(lay, 'class');
      assert.equal(lay.arrows.length, links > 12 ? 0 : links, why); none(throughBoxes(lay.arrows, boxes), `${why}: line through box`); none(looseEnds(lay.arrows, boxes), `${why}: loose end`);
      const host = drawn(map, lay, { view: 'package', ...st }); assert.equal(byId(host, 'docs-file').filter((b) => data(b, 'mark') === 'out').length, links, `${why}: marks`); const got = labels(host); none(labelsOver(got, boxes), `${why}: word over box`); none(overlaps(got), `${why}: word over word`);
    }
  });
  test(`DOC-T8 s5 ${name}: links that leave the package give at most 12 stubs that lie over nothing`, () => {
    for (const far of [1, 12, 15]) {
      const others = Array.from({ length: far }, (_, i) => ({ id: `far-${i}`, files: flat(2, `far${i}`) })); const mine = flat(20); const me = fid('notes', mine[2].path); const map = makeMap([{ id: 'notes', kind: 'memory', files: mine }, ...others], others.map((o) => [me, fid(o.id, o.files[0].path)]));
      const lay = pack(map, { pkg: pid('notes'), file: me }, size); assert.equal(of(lay, 'stub').length, Math.min(far, 12)); for (const b of of(lay, 'stub')) assert.deepEqual([b.w, b.h], [180, 28]); none(overlaps(lay.boxes), `${far} packages: box over box`); none(outside(lay.boxes, size.w, Math.max(size.h, lay.h)), `${far} packages: outside`); none(throughBoxes(lay.arrows, lay.boxes), `${far} packages: line through box`);
    }
  });
}
for (const [name, size] of BESIDE) {
  test(`DOC-T8 s6 ${name}: the neighbours of a file with 105 out and 66 in`, () => {
    const { map, hub, out, into } = hubMap(); const st = { file: hub, pkg: pid('notes') }; const host0 = drawn(map, near(map, st, size), { view: 'near', ...st });
    const check = (lay, why) => { const solid = lay.boxes.filter((b) => b.type !== 'more'); none(overlaps(lay.boxes), `${why}: box over box`); none(throughBoxes(lay.arrows, solid), `${why}: line through box`); none(looseEnds(lay.arrows, lay.boxes), `${why}: loose end`); none(outside(lay.boxes, size.w, Math.max(size.h, lay.h)), `${why}: outside`); const c = lay.boxes.find((b) => b.id === hub); assert.ok(c, 'the file itself'); assert.deepEqual([c.w, c.h], [220, 76]); for (const b of lay.boxes) if (b.type === 'row' || b.type === 'ghost') assert.deepEqual([b.w, b.h], [220, 28]); return c; };
    const first = near(map, st, size); check(first, 'at first');
    const groups = byId(host0, 'docs-near-group'); assert.ok(groups.filter((g) => data(g, 'side') === 'in').length >= 3, '66 in stand in their packages'); assert.equal(byId(host0, 'docs-near-row').filter((r) => data(r, 'side') === 'in').length, 0, 'folded');
    // the numbers on the folded groups add up: nothing is lost without a word
    const sum = groups.filter((g) => data(g, 'side') === 'in').reduce((s, g) => s + Number(/(\d+)\s*$/.exec(g.textContent.trim())?.[1] ?? NaN), 0); assert.equal(sum, into.length);
    const big = groups.filter((g) => data(g, 'side') === 'out' && /104\s*$/.test(g.textContent.trim())); assert.equal(big.length, 1); assert.equal(big[0].getAttribute('aria-expanded'), 'true', 'the one group of the out side stands open at once');
    const turned = Object.fromEntries(groups.filter((g) => g.getAttribute('aria-expanded') === 'false').map((g) => [data(g, 'key'), true])); const all = near(map, { ...st, groups: turned }, size); const c = check(all, 'groups open'); const rows = byId(drawn(map, all, { view: 'near', ...st, groups: turned }), 'docs-near-row');
    assert.deepEqual(new Set(rows.filter((r) => data(r, 'side') === 'in').map((r) => data(r, 'id'))), new Set(into));
    assert.deepEqual(new Set(rows.filter((r) => data(r, 'side') === 'out' && data(r, 'id')).map((r) => data(r, 'id'))), new Set(out));
    let seen = 0; for (const b of all.boxes) if (into.includes(b.file ?? b.id)) { seen++; assert.ok(b.x + b.w < c.x, 'in = left'); } else if (out.includes(b.file ?? b.id)) { seen++; assert.ok(b.x > c.x + c.w, 'out = right'); } assert.equal(seen, 171);
  });
  test(`DOC-T8 s6 ${name}: a side with one package stands open at once, a small one has a line for each row`, () => {
    const { notes, me } = { notes: flat(105), me: fid('notes', 'note-000.md') }; const map = makeMap([{ id: 'notes', kind: 'memory', files: notes }], notes.slice(1).map((f) => [me, fid('notes', f.path), 'memory'])); const lay = near(map, { file: me, pkg: pid('notes') }, size);
    assert.equal(of(lay, 'row').length, 104); none(overlaps(lay.boxes), 'box over box'); none(throughBoxes(lay.arrows, of(lay, 'row', 'class', 'group')), 'line through box');
    const few = makeMap([{ id: 'notes', kind: 'memory', files: flat(12) }], [[1, 0], [2, 0], [3, 0], [0, 4], [0, 5], [0, 6], [0, 7]].map(([a, b], i) => [fid('notes', notes[a].path), fid('notes', notes[b].path), ['import', 'memory', 'link', 'skill', 'path'][i % 5]])); const st = { file: me, pkg: pid('notes') }; const l2 = near(few, st, size);
    assert.equal(l2.arrows.length, 7); assert.equal(of(l2, 'row').length, 7); none(outside(l2.boxes, size.w, size.h), 'outside'); none(throughBoxes(l2.arrows, l2.boxes), 'few: line through box'); none(looseEnds(l2.arrows, l2.boxes), 'few: loose end'); const got = labels(drawn(few, l2, { view: 'near', ...st })); assert.equal(got.length, 7); none(labelsOver(got, l2.boxes), 'few: word over box'); none(overlaps(got), 'few: word over word');
  });
}
test('DOC-T8 s1 a home that is switched off is not in the picture, nor its lines', () => { const map = homesMap(4, [[0, 1], [1, 2], [2, 3]]); const lay = homes(map, { off: ['birch'] }, BIG); assert.deepEqual(of(lay, 'home').map((b) => b.id), ['ash', 'cedar', 'elm'].map((h) => pid(h))); assert.equal(lay.arrows.length, 1); });
test('DOC-T8 s2 of 66 pairs the 12 strongest are drawn', () => {
  const weak = PAIRS.filter((_, i) => i % 5), strong = PAIRS.filter((_, i) => i % 5 === 0).slice(0, 12); const id = (h, k) => fid(HOMES12[h], `${HOMES12[h]}-00${k}.md`);
  const map = makeMap(HOMES12.map((h) => ({ id: h, files: flat(3, h) })), [...weak.map(([a, b]) => [id(a, 0), id(b, 0), 'link', 2]), ...strong.map(([a, b]) => [id(b, 1), id(a, 1), 'path', 50])]);
  const lay = homes(map, {}, BIG); const word = (a, b) => [a, b].sort().join(' '); assert.deepEqual(lay.arrows.map((a) => word(a.from, a.to)).sort(), strong.map(([a, b]) => word(pid(HOMES12[a]), pid(HOMES12[b]))).sort());
});
test('DOC-T8 s7 the same input gives the same picture and stays as it was', () => {
  const { map, hub } = hubMap(); const before = JSON.stringify(map);
  for (const f of [() => homes(map, {}, BIG), () => pack(map, { pkg: pid('alpha') }, SMALL), () => near(map, { file: hub, pkg: pid('notes') }, BIG)]) assert.deepEqual(f(), f()); assert.equal(JSON.stringify(map), before);
});
test('DOC-T8 s7 the ruler sees a box over a box and a line through a box', () => {
  const a = { id: 'a', x: 0, y: 0, w: 10, h: 10 }, b = { id: 'b', x: 30, y: 0, w: 10, h: 10 }, c = { id: 'c', x: 15, y: 0, w: 10, h: 10 }; assert.ok(!over(a, b)); assert.equal(overlaps([a, { ...b, x: 8 }]).length, 1);
  const line = { from: 'a', to: 'b', points: [[10, 5], [30, 5]] }; assert.equal(throughBoxes([line], [a, b]).length, 0); assert.equal(throughBoxes([line], [a, b, c]).length, 1); assert.equal(looseEnds([line], [a, b]).length, 0); assert.equal(looseEnds([{ ...line, points: [[15, 5], [30, 5]] }], [a, b]).length, 1); assert.equal(sharedLines([line, { ...line, points: [[12, 5.5], [28, 5.5]] }]).length, 1); assert.equal(outside([b], 35, 20).length, 1);
});
