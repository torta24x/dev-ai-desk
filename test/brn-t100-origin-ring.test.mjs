// BRN-T100 [sev:high] Dev Desk T-0297: one outer ring on the dial that says from where each branch was cut (public/branch-origin.js, public/branch-dial.js, public/branch-dial.css).
// Owner words (2026-12-26, verbatim): "Just have one outer circle up on the radial part, which shows which branch from where it has been pulled".
// Plan with the corrections of the check (C1 to C5): three signs, round dot = from the base, triangle = from a branch (and an arc to the parent when it has a spoke), "?" = not known; a guess is the same sign hollow, its arc dashed 4 3.
// Every number is measured from the drawing: RING = outer + 7 (outer + 6 when the names are less than 20 px away), lanes outer + 13 + 4k, stubs end at RING + 2.5 (child) and RING + 4 (parent).
// BRN-T100 s1 from the base: a round dot on the ring at the angle of its line, the ring unbroken over its span, the word "dev" (or "main" for a project without dev); a trunk has no mark.
// BRN-T100 s2 from a branch: a triangle, one path from child to parent, the child end at RING + 2.5, the parent end at RING + 4, the lane at its radius; the same when the parent has other state.
// BRN-T100 s3 not known (no key, or key with no name): a "?", the ring cut over its span, never a dot; a guess is the same sign hollow, and its arc is dashed 4 3.
// BRN-T100 s4 a parent with no line on the dial: the triangle only, no path, no data-from. s5 chain, loops and a row that is its own parent: no hang, one path per child.
// BRN-T100 s6 60 branches, 20 from branches: no two resting arcs of a lane overlap, no stub angle repeats, all inside the room (outer + 1 to nameR - 3), over no name; data-crossings is the count worked out here, 20 or less; rest + folded = 20.
// BRN-T100 s7 nothing inside changes (the numbers of 7dc702f are a pin): with and without origins at 1888 x 960, 1334 x 620 and 550 x 654, the drawing outside the ring is the same; no origins in the answer: no .brorigins.
// BRN-T100 s8 a quiet dial draws marks only; two projects never join; one project chosen joins a parent in another category. s9 only path, g, text; three shapes; the css.
process.env.TZ = 'Asia/Kolkata'; // the drawing holds clock times and s7 pins its text: the test box runs on UTC
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { nameBoxes, pointsOf } from './brn-round.mjs';
import { SHAPES, dialOf } from './brn-shapes.mjs';
import { CSS, arcOf, arcsOf, armOf, bare, branchRow, centreOf, crossingsOf, dashOf, fromAway, fromBase, fromRow, geoOf, insideOf, layOf, lookOf, markOf, marksOf, originsOf, projectOf, ringOfLay, ringPieces, sixty, steps, trace, unknownOf, walk, wordsOf } from './brn-origin.mjs';

const spokeOf = (lay, id) => lay.spokes.find((s) => s.id === id);
const spanOf = (lay, id) => { const s = spokeOf(lay, id); return [s.from, s.to]; };
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a.toFixed(2)}, wanted ${b.toFixed(2)} (+-${by})`);
// The first spoke of each sector has the ring word beside it: the ring is only asked for over the others.
const notFirst = (lay, id) => { const s = spokeOf(lay, id); return lay.spokes.findIndex((q) => q.sector === s.sector) !== lay.spokes.indexOf(s); };
const cloneAs = (shape, i, repo = 'library', more = {}) => ({ ...structuredClone(SHAPES()[shape]), id: branchRow(i).id, branch: branchRow(i).branch, repo, ...more });

test('BRN-T100 s1 from the base: a round dot on the ring at the angle of its line, the ring whole over its span, the word dev', async () => {
  const rows = projectOf(8); const box = await dialOf(rows); const lay = layOf(rows); const g = geoOf(box); const { ring } = ringOfLay(lay); assert.equal(g.outer, lay.outer, 'the same layout');
  for (const r of rows) {
    const m = markOf(box, r.id); assert.ok(m, `a mark for ${r.branch}`); assert.equal(m.dataset.sign, 'base'); assert.ok(!m.dataset.sure || m.dataset.sure === 'exact');
    const c = centreOf(m, originsOf(box)); near(g.far(c), ring, 1.5, 'on the ring'); near(g.deg(c), spokeOf(lay, r.id).angle, 0.6, 'on the angle of its line');
    const reach = Math.max(...walk(m).concat([m]).flatMap((q) => (q.tagName.toLowerCase() === 'path' ? steps(q.getAttribute('d')).filter((s) => s.x != null).map((s) => Math.hypot(s.x - c[0], s.y - c[1])) : []))); assert.ok(reach <= 3.6, `a dot of radius 3, ${reach.toFixed(1)}`);
    if (notFirst(lay, r.id)) { const [a, b] = spanOf(lay, r.id); assert.deepEqual(insideOf(box, a + 0.1, b - 0.1, ring).filter((x) => !x), [], `the ring is whole over ${r.branch}`); }
  }
  assert.deepEqual(wordsOf(box).map((w) => w.textContent), ['dev'], 'one word for one project');
  assert.ok(ringPieces(box).length > 0 && ringPieces(box).every((p) => Math.abs(p.r - ring) < 1.5), 'the ring is at outer + 7');
});
test('BRN-T100 s1 a project without dev says main; two projects have a word each; a trunk row has no mark', async () => {
  const lamp = [...projectOf(6, 'lamp'), { ...cloneAs('trunk', 40, 'lamp'), movedAt: 1_900_000_000_000 - 900 * 3_600_000 }]; const shelf = projectOf(5, 'shelf', { }); const rows = [...projectOf(6, 'library'), ...shelf, ...lamp];
  const box = await dialOf(rows); const lay = layOf(rows); const { ring } = ringOfLay(lay);
  assert.deepEqual(wordsOf(box).map((w) => w.textContent).sort(), ['dev', 'main', 'main'], 'only library has dev: shelf and lamp say main');
  const trunk = lamp.at(-1); assert.equal(markOf(box, trunk.id), undefined, 'no mark on a trunk'); const [a, b] = spanOf(lay, trunk.id); assert.ok(notFirst(lay, trunk.id)); assert.deepEqual(insideOf(box, a + 0.1, b - 0.1, ring).filter((x) => !x), [], 'the ring runs through');
  assert.equal(marksOf(box).length, rows.length - 1);
});

for (const [what, parent] of [['a plain parent', () => cloneAs('local', 50)], ['a parent in another state (CI running)', () => cloneAs('running', 51)]]) test(`BRN-T100 s2 from a branch (${what}): a triangle and one path from the child to the parent`, async () => {
  const base = projectOf(3); const p = parent(); const c = fromRow(branchRow(60), p); const rows = [...base, fromBase(p), c, ...projectOf(2)];
  const box = await dialOf(rows); const lay = layOf(rows); const g = geoOf(box); const rl = ringOfLay(lay);
  const m = markOf(box, c.id); assert.equal(m.dataset.sign, 'branch'); const d = m.getAttribute('d') ?? walk(m)[0].getAttribute('d'); assert.match(d, /l/i); assert.doesNotMatch(d, /a/i, 'a triangle, no dot');
  near(g.far(centreOf(m, originsOf(box))), rl.ring, 4, 'on the ring'); near(g.deg(centreOf(m, originsOf(box))), spokeOf(lay, c.id).angle, 1, 'on its line');
  assert.equal(arcsOf(box).length, 1, 'one path'); const arc = arcOf(box, c.id); assert.equal(arc.dataset.from, p.id); assert.equal(arc.dataset.sign, 'branch'); assert.ok(!arc.dataset.sure || arc.dataset.sure === 'exact');
  const a = armOf(box, arc); near(a.rChild, rl.ring + 2.5, 0.6, 'the child end'); near(a.rParent, rl.ring + 4, 0.6, 'the parent end'); near(a.child, spokeOf(lay, c.id).angle, 0.1, 'on the line of the child');
  const ps = spokeOf(lay, p.id); assert.ok(a.parent >= ps.from - 0.01 && a.parent <= ps.to + 0.01, `the parent end ${a.parent.toFixed(2)} is in the span of the parent ${ps.from.toFixed(2)} to ${ps.to.toFixed(2)}`); assert.ok(Math.abs(a.parent - ps.angle) > 0.01, 'it is moved toward the child, so it never shares the stub of the parent');
  const lane = Number(arc.dataset.lane); assert.ok(Number.isInteger(lane) && lane >= 0 && lane < rl.K); near(a.rLane, rl.lane(lane), 0.6, 'the lane'); assert.equal(arc.dataset.rest === '0', rl.quiet);
  const [x, y] = spanOf(lay, c.id); assert.deepEqual(insideOf(box, x + 0.1, y - 0.1, rl.ring).filter(Boolean), [], 'the ring is cut over a branch that was cut from a branch');
});
test('BRN-T100 s2 the arc goes the direct way, never over 12 o\'clock, and says a long way with the large-arc flag', async () => {
  const first = branchRow(70); const last = branchRow(71); const rows = [first, ...projectOf(4), last].map((r, i, all) => (i === 0 ? fromBase(r) : i === all.length - 1 ? fromRow(r, all[0]) : r));
  const lay = layOf(rows); const [a, z] = [lay.spokes[0], lay.spokes.at(-1)]; assert.ok(Math.abs(z.angle - a.angle) > 180, 'the two ends are far apart on the dial');
  const box = await dialOf(rows); const kid = rows.at(-1); const spoke = lay.spokes.find((s) => s.id === kid.id); const parent = lay.spokes.find((s) => s.id === rows[0].id); const arm = armOf(box, arcOf(box, kid.id));
  const [from, to] = arm.firstIsChild ? [spoke.angle, parent.angle] : [parent.angle, spoke.angle]; assert.equal(arm.large, Math.abs(to - from) > 180 ? 1 : 0, 'the large-arc flag follows the sweep'); assert.equal(arm.sweep, to > from ? 1 : 0);
  const mid = trace(box, arcOf(box, kid.id).getAttribute('d')).map((p) => geoOf(box).deg(p)); assert.ok(!mid.some((deg) => deg < 3 || deg > 357), 'it never crosses 12 o\'clock');
});

test('BRN-T100 s3 not known: a "?" on the ring, the ring cut over its span, never a dot', async () => {
  const none = branchRow(80); const empty = unknownOf(branchRow(81)); const rows = [...projectOf(3), none, empty, ...projectOf(3)]; // `none` has no key at all
  const box = await dialOf(rows); const lay = layOf(rows); const g = geoOf(box); const rl = ringOfLay(lay);
  for (const r of [none, empty]) {
    const m = markOf(box, r.id); assert.ok(m, 'a mark'); assert.equal(m.dataset.sign, 'none'); assert.equal(m.tagName.toLowerCase(), 'text'); assert.ok(m.classList.contains('brorgask')); assert.equal(m.textContent, '?');
    near(g.far(centreOf(m, originsOf(box))), rl.ring, 5, 'at the ring'); const [a, b] = spanOf(lay, r.id); assert.deepEqual(insideOf(box, a + 0.1, b - 0.1, rl.ring).filter(Boolean), [], 'the ring is cut');
  }
  assert.equal(marksOf(box).filter((m) => m.dataset.sign === 'base').length, 6, 'a dot only for the six from the base'); assert.equal(arcsOf(box).length, 0);
});
test('BRN-T100 s3 a guess is the same sign hollow; the arc of a guess is dashed 4 3, a sure one is not', async () => {
  const p = branchRow(90); const gb = fromBase(branchRow(91), 'guessed'); const eb = fromBase(branchRow(92)); const gt = fromRow(branchRow(93), p, 'guessed'); const et = fromRow(branchRow(94), p);
  const rows = [...projectOf(2), fromBase(p), eb, gb, gt, et, ...projectOf(2)]; const box = await dialOf(rows); const css = CSS();
  assert.equal(markOf(box, gb.id).dataset.sign, 'base'); assert.equal(markOf(box, gb.id).dataset.sure, 'guessed'); assert.notEqual(lookOf(markOf(box, gb.id)), lookOf(markOf(box, eb.id)), 'a hollow dot is told from a filled one');
  assert.equal(markOf(box, gt.id).dataset.sign, 'branch'); assert.equal(markOf(box, gt.id).dataset.sure, 'guessed'); assert.notEqual(lookOf(markOf(box, gt.id)), lookOf(markOf(box, et.id)), 'a hollow triangle is told from a filled one');
  assert.equal(arcOf(box, gt.id).dataset.sure, 'guessed'); assert.equal(dashOf(arcOf(box, gt.id), css), '4 3'); assert.equal(dashOf(arcOf(box, et.id), css), '', 'a sure arc is solid');
});

test('BRN-T100 s4 a parent with no line on the dial: the triangle only, no path and no data-from', async () => {
  const hidden = fromAway(branchRow(101), 'work/hidden-by-the-desk'); const guess = fromAway(branchRow(102), 'work/guessed-away', 'guessed'); const gone = { ...branchRow(103), origin: { branch: 'work/not-sent', sure: 'exact', base: false, row: 'f'.repeat(16) } };
  const rows = [...projectOf(3), hidden, guess, gone, fromBase(branchRow(100)), ...projectOf(2)]; const box = await dialOf(rows);
  for (const r of [hidden, guess, gone]) { assert.equal(markOf(box, r.id).dataset.sign, 'branch'); assert.equal(arcOf(box, r.id), undefined, 'nothing runs to an empty place'); }
  assert.equal(markOf(box, guess.id).dataset.sure, 'guessed'); assert.equal(arcsOf(box).length, 0); assert.equal(walk(originsOf(box)).filter((n) => n.dataset.from !== undefined).length, 0);
});

test('BRN-T100 s5 a chain C, B, A: one path for each child; C never goes to A', async () => {
  const a = fromBase(branchRow(110)); const b = fromRow(branchRow(111), a); const c = fromRow(branchRow(112), b); const rows = [...projectOf(2), a, b, c, ...projectOf(2)]; const box = await dialOf(rows);
  assert.deepEqual(arcsOf(box).map((n) => [n.dataset.origin, n.dataset.from]).sort(), [[b.id, a.id], [c.id, b.id]].sort()); assert.equal(markOf(box, a.id).dataset.sign, 'base'); assert.equal(arcOf(box, a.id), undefined);
});
test('BRN-T100 s5 a loop of two or three, and a row that is its own parent: no hang, one path for each child, self is "?"', async () => {
  await dialOf(projectOf(2)); const made = (n) => { const ids = Array.from({ length: n }, (_, i) => branchRow(120 + i)); return ids.map((r, i) => ({ ...r, origin: { branch: ids[(i + 1) % n].branch, sure: 'exact', base: false, row: ids[(i + 1) % n].id } })); };
  for (const n of [2, 3]) { const loop = made(n); const rows = [...projectOf(3), ...loop]; const t0 = performance.now(); const box = await dialOf(rows); assert.ok(performance.now() - t0 < 200, `${(performance.now() - t0).toFixed(0)} ms`); const arcs = arcsOf(box); assert.equal(arcs.length, n); assert.equal(new Set(arcs.map((x) => x.dataset.origin)).size, n, 'one path for each id'); }
  const me = branchRow(130); const self = { ...me, origin: { branch: me.branch, sure: 'exact', base: false, row: me.id } }; const box = await dialOf([...projectOf(3), self]); assert.equal(markOf(box, me.id).dataset.sign, 'none'); assert.equal(arcsOf(box).length, 0);
});

test('BRN-T100 s6 60 branches, 20 from branches, at 1888 x 960: no overlap in a lane, no repeated stub, inside the room, over no name; the crossings are counted', async () => {
  const { rows, children } = sixty(); assert.equal(rows.length, 60); assert.equal(children.length, 20);
  const box = await dialOf(rows); const lay = layOf(rows); const g = geoOf(box); const rl = ringOfLay(lay); assert.equal(g.outer, lay.outer); const group = originsOf(box); const arcs = arcsOf(box);
  assert.equal(arcs.length, 20); assert.equal(new Set(arcs.map((n) => n.dataset.origin)).size, 20); assert.deepEqual(arcs.map((n) => n.dataset.origin).sort(), [...children].sort());
  const resting = arcs.filter((n) => n.dataset.rest !== '0'); const rest = Number(group.dataset.rest), folded = Number(group.dataset.folded);
  assert.equal(rest, resting.length); assert.equal(rest + folded, 20, 'every arc rests or is folded'); assert.ok(rest >= 1, 'at least one rests'); const crossings = crossingsOf(box); assert.equal(Number(group.dataset.crossings), crossings, 'the count is the one worked out here'); assert.ok(crossings <= 20, `${crossings} crossings`);
  const lanes = new Map(); for (const n of resting) { const k = Number(n.dataset.lane); assert.ok(k >= 0 && k < rl.K, `lane ${k} of ${rl.K}`); const a = armOf(box, n); near(a.rLane, rl.lane(k), 0.6, 'the radius of its lane'); lanes.set(k, [...(lanes.get(k) ?? []), [Math.min(a.child, a.parent), Math.max(a.child, a.parent), n.dataset.origin]]); }
  for (const [k, list] of lanes) { list.sort((x, y) => x[0] - y[0]); for (let i = 1; i < list.length; i++) assert.ok(list[i][0] > list[i - 1][1], `lane ${k}: two arcs share a stretch (${list[i - 1][0].toFixed(2)} to ${list[i - 1][1].toFixed(2)} and ${list[i][0].toFixed(2)} to ${list[i][1].toFixed(2)})`); }
  const ends = arcs.flatMap((n) => { const a = armOf(box, n); return [[a.child, n.dataset.origin], [a.parent, n.dataset.origin]]; }); for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) if (ends[i][1] !== ends[j][1]) assert.ok(Math.abs(ends[i][0] - ends[j][0]) > 0.05, `two stubs at ${ends[i][0].toFixed(3)}`);
  const boxes = nameBoxes(box); const shapes = [...arcs, ...marksOf(box)]; for (const n of shapes) for (const [x, y] of n.tagName.toLowerCase() === 'text' ? [centreOf(n, group)] : trace(box, n.getAttribute('d') ?? walk(n)[0].getAttribute('d'))) {
    const far = g.far([x, y]); assert.ok(far >= lay.outer + 1 - 0.01 && far <= lay.nameR - 3 + 0.01, `${n.dataset.origin} at ${far.toFixed(1)}, the room is ${lay.outer + 1} to ${lay.nameR - 3}`); for (const b of boxes) assert.ok(!(x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1), `over the name ${b.text}`);
  }
});

// PIN: what the dial of these rows was at 7dc702f, before the ring: the middle, the rim, and a hash of the name boxes, of the points and of the rest of the drawing. Nothing inside may move.
const hash = (v) => createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 12);
const BEFORE = { '1888x960': ['944', '480', '446', '2a97fab45d7d', 'a6e7a05d1d75', 'ad5983dc3fa1'], '1334x620': ['697', '323', '289', '8ccb51b57f8d', 'c4a42466d59b', 'c1afc12388de'], '550x654': ['366', '436', '193', '64f92d1816c9', 'b4cf1f766272', '8fb440e35a34'] };
const fingerprint = (box) => { const svg = box.querySelector('.brdialsvg'); const out = []; const into = (n, inside) => { for (const c of n.children) { if (c.tagName === '#TEXT') continue; const skip = inside || c.classList.contains('brorigins'); if (!skip) out.push([c.tagName, c.getAttribute('class'), c.getAttribute('d'), c.getAttribute('r'), c.getAttribute('cx'), c.getAttribute('cy'), c.getAttribute('x'), c.getAttribute('y'), c.getAttribute('transform'), c.getAttribute('style'), c.kids.length ? null : c.textContent]); into(c, skip); } }; into(svg, false); return out; };
for (const [width, height] of [[1888, 960], [1334, 620], [550, 654]]) test(`BRN-T100 s7 at ${width} x ${height} nothing inside the ring changes: with and without origins the rest of the drawing is the same`, async () => {
  const { rows } = sixty(); const a = await dialOf(rows, { width, height }); const b = await dialOf(bare(rows), { width, height });
  assert.ok(originsOf(a), 'the ring is there'); assert.equal(a.dataset.origins, '1'); assert.equal(originsOf(b), null, 'an older server: no ring at all'); assert.equal(b.dataset.origins, undefined); assert.equal(b.querySelectorAll('.brorigins').length, 0);
  for (const k of ['cx', 'cy', 'r', 'fs', 'fit', 'small']) assert.equal(a.dataset[k], b.dataset[k], k); assert.deepEqual(nameBoxes(a), nameBoxes(b), 'every name box'); assert.deepEqual(pointsOf(a).map(({ n, ...p }) => p), pointsOf(b).map(({ n, ...p }) => p), 'every point');
  const spokes = (x) => x.querySelectorAll('[data-spoke]').map((s) => [s.dataset.spoke, s.querySelectorAll('path').map((p) => p.getAttribute('d'))]); assert.deepEqual(spokes(a), spokes(b), 'every path of every line'); assert.deepEqual(fingerprint(a), fingerprint(b), 'the rest of the drawing');
  const now = (x) => [x.dataset.cx, x.dataset.cy, x.dataset.r, hash(nameBoxes(x)), hash(pointsOf(x).map(({ n, ...p }) => p)), hash(fingerprint(x))]; assert.deepEqual(now(a), BEFORE[`${width}x${height}`], 'pin: the same as before the ring'); assert.deepEqual(now(b), BEFORE[`${width}x${height}`]);
});

test('BRN-T100 s8 a quiet dial (small, or the names less than 20 px away) draws the marks only: every arc rests nowhere and every row keeps its mark', async () => {
  let quiet = 0;
  for (const [width, height, n] of [[550, 654, 12], [1334, 620, 57], [420, 420, 10]]) {
    const base = n === 57 ? sixty().rows : projectOf(n - 4).concat([]); const rows = n === 57 ? base : [...base, ...[0, 1, 2, 3].map((i) => fromRow(branchRow(140 + i), base[i]))];
    const lay = layOf(rows, { width, height }); const rl = ringOfLay(lay); if (!rl.quiet) continue; quiet++; const box = await dialOf(rows, { width, height }); const group = originsOf(box);
    assert.ok(arcsOf(box).every((x) => x.dataset.rest === '0'), `${width}: arcs fold away at rest`); assert.equal(Number(group.dataset.rest), 0); assert.equal(marksOf(box).length, rows.filter((r) => !r.want?.trunk).length, 'a mark for every row');
    for (const x of arcsOf(box)) near(armOf(box, x).rLane, rl.lane(0), 0.6, 'shown at lane 0 when lit');
  }
  assert.ok(quiet > 0, 'no quiet dial was measured');
});
test('BRN-T100 s8 two projects never join, whatever the answer says; one project chosen joins a parent of another category', async () => {
  const lib = projectOf(4, 'library'); const shelf = projectOf(4, 'shelf'); const hostile = { ...branchRow(150), origin: { branch: shelf[0].branch, sure: 'exact', base: false, row: shelf[0].id } }; const rows = [...lib, hostile, ...shelf];
  const box = await dialOf(rows); const lay = layOf(rows); assert.equal(arcsOf(box).length, 0, 'no path joins two sectors'); assert.equal(markOf(box, hostile.id).dataset.sign, 'branch', 'the sign stays');
  const ring = ringOfLay(lay).ring; const gaps = lay.sectors.slice(1).map((s, i) => [lay.sectors[i].to, s.from]); for (const p of ringPieces(box)) for (const [a, b] of gaps) assert.ok(!(p.from < a + 0.01 && p.to > b - 0.01), 'the ring is never one piece over a gap');
  assert.ok(Math.abs(ringPieces(box)[0].r - ring) < 1.5);
  const parent = fromBase(branchRow(160, 'library', { kind: 'feature' })); const kid = fromRow(branchRow(161, 'library', { kind: 'fix' }), parent); const more = [...projectOf(2, 'library', { kind: 'feature' }), parent, kid, ...projectOf(2, 'library', { kind: 'fix' })];
  const zoomed = await dialOf(more, { zoom: 'library' }); const arc = arcOf(zoomed, kid.id); assert.ok(arc, 'joined in another part'); assert.equal(arc.dataset.from, parent.id); assert.notEqual(layOf(more, { zoom: 'library' }).spokes.find((s) => s.id === kid.id).kind, layOf(more, { zoom: 'library' }).spokes.find((s) => s.id === parent.id).kind);
});

test('BRN-T100 s9 inside the ring only path, g and the two kinds of text; no tab stop; three signs with three shapes', async () => {
  const p = fromBase(branchRow(170)); const rows = [...projectOf(3), p, fromRow(branchRow(171), p), fromRow(branchRow(172), p, 'guessed'), fromBase(branchRow(173), 'guessed'), unknownOf(branchRow(174)), ...projectOf(2)];
  const box = await dialOf(rows); const group = originsOf(box); const all = walk(group);
  for (const n of all) { const tag = n.tagName.toLowerCase(); assert.ok(['path', 'g', 'text', 'textpath'].includes(tag), `${tag} in the ring`); if (tag === 'text') assert.ok(n.classList.contains('brorgword') || n.classList.contains('brorgask'), 'text of a word or a question mark'); assert.equal(n.getAttribute('tabindex'), null, 'no new Tab stop'); assert.notEqual(tag, 'title', 'the ring takes no pointer: a title could not show'); }
  const marks = marksOf(box); assert.deepEqual([...new Set(marks.map((m) => m.dataset.sign))].sort(), ['base', 'branch', 'none']);
  const of = (sign, sure) => marks.find((m) => m.dataset.sign === sign && (m.dataset.sure ?? 'exact') === sure); const d = (m) => m.getAttribute('d') ?? walk(m)[0].getAttribute('d');
  assert.match(d(of('base', 'exact')), /a/i); assert.doesNotMatch(d(of('base', 'exact')), /l/i); assert.match(d(of('branch', 'exact')), /l/i); assert.doesNotMatch(d(of('branch', 'exact')), /a/i); assert.equal(of('none', 'unknown')?.tagName.toLowerCase() ?? of('none', 'exact').tagName.toLowerCase(), 'text');
  assert.notEqual(lookOf(of('base', 'exact')), lookOf(of('base', 'guessed'))); assert.notEqual(lookOf(of('branch', 'exact')), lookOf(of('branch', 'guessed')));
});
test('BRN-T100 s9 pin: the css has no animation for the ring; it takes no pointer, is hidden at rest when folded, and uses tokens only', () => {
  const css = CSS(); const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]]); const own = rules.filter(([sel]) => sel.includes('brorigins') || sel.includes('data-rest') || sel.includes('brorg'));
  assert.ok(own.length > 0, 'the css says something of the ring'); assert.match(rules.filter(([s]) => /\.brorigins\s*$/.test(s) || /^\.brorigins\s*,/.test(s)).map((x) => x[1]).join(';'), /pointer-events:\s*none/); for (const [sel, body] of own) { assert.doesNotMatch(body, /animation/, sel); assert.doesNotMatch(body, /#[0-9a-fA-F]{3,8}\b/, `${sel}: a colour of its own`); }
  assert.match(css, /data-rest="0"\]\s*\{[^}]*display:\s*none/); assert.match(css, /\.hot\[data-rest="0"\]\s*\{[^}]*display:\s*inline/); assert.match(own.map((x) => x[1]).join(';'), /var\(--bc-line\)/);
  const motion = /@media \(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?\})\s*\}/.exec(css)?.[1] ?? ''; assert.match(motion, /brorigins/, 'under reduced motion the ring is still');
});
