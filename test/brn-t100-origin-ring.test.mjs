// BRN-T100 [sev:high] Dev Desk T-0297: one outer ring on the dial that says from where each branch was cut (public/branch-origin.js, public/branch-dial.js, public/branch-dial.css).
// Owner words (2026-12-26, verbatim): "Just have one outer circle up on the radial part, which shows which branch from where it has been pulled".
// Changed 12-29 (T-0392), owner: "In DevDesk, it is very essential in the branches section to one highlight the name of the repo, even if it is a small space. ... Second is what branch have been just pulled from, right? Main, dev, any other feature branch, that should be clearly highlighted, and it's hard to have its own slightly thicker ring. Right now it's very thin ring overall."
//   The T-0297 ask is still held: it is still ONE outer circle that says from where each branch was pulled, now a band 16 px wide of segments with words (BRN-T105 pins its numbers). What was the lead's design and not owner words went:
//   the hairline at outer + 7, the dot, the triangle and the question mark (s1 to s4, s9), and the arcs at rest (s2, s6); an arc to the parent shows on hover and focus only. The earlier ask of 12-26 is the reason s1 to s4 stay as tests, in the new form.
// Plan dial-plan-r1.md section 12 and the rulings C11 (the pin of s7), C12 of dial-check-r1.md.
// BRN-T100 s1 from the base: the row lies under one main or dev segment that carries the word; a trunk has no segment. s2 from a branch: a segment named after the parent, and one arc from the child to the parent on the lane outer + 21.5 (outer + 11 in the thin form), hidden at rest.
// BRN-T100 s3 not known (no key, or key with no name): a not-known segment, no name; a guess is hollow and dashed 4 3, its arc dashed 4 3, a sure one is not.
// BRN-T100 s4 a parent with no line on the dial: a named segment, no arc, no data-from. s5 chain, loops and a row that is its own parent: no hang, one arc for each child; two projects never join, one project chosen joins.
// BRN-T100 s6 60 branches, 20 from branches: 20 arcs, none at rest (rest 0, folded 20, crossings 0), the band and the arcs inside outer + 1 to nameR - 3 and over no name.
// Changed 12-29 (T-0389): s7 the letters inside agent-step tags are the letters of the agents; the pin turns them back to the old ones, see fingerprint().
// BRN-T100 s7 nothing inside changes: with and without origins at 1888 x 960, 1334 x 620 and 550 x 654 the drawing outside the repo band and the source band is the same; the six values of bc500e6 are a pin.
// BRN-T100 s8 a thin dial hides its arcs and draws the band thin; s9 only path, g, text and textpath in the band; segments of five looks; the css takes no pointer on the group and has no animation.
process.env.TZ = 'Asia/Kolkata'; // the drawing holds clock times and s7 pins its text: the test box runs on UTC
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { nameBoxes, pointsOf } from './brn-round.mjs';
import { SHAPES, dialOf } from './brn-shapes.mjs';
import { CSS, arcOf, arcsOf, armOf, bare, branchRow, dashOf, fromAway, fromBase, fromRow, geoOf, layOf, lookOf, originsOf, projectOf, ringOfLay, sixty, trace, unknownOf, walk } from './brn-origin.mjs';
import { bandWords, expectSegs, hitsOf, segsOf } from './brn-band.mjs';

const spokeOf = (lay, id) => lay.spokes.find((s) => s.id === id);
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a.toFixed(2)}, wanted ${b.toFixed(2)} (+-${by})`);
const cloneAs = (shape, i, repo = 'library', more = {}) => ({ ...structuredClone(SHAPES()[shape]), id: branchRow(i).id, branch: branchRow(i).branch, repo, ...more });
const under = (segs, s) => segs.filter((q) => s.from >= q.from - 0.5 && s.to <= q.to + 0.5); // 0.5 degree: a segment is cut 0.75 px where it touches the next, 0.26 degree on the smallest dial
const first = (segs, s) => { const m = under(segs, s); assert.ok(m.length >= 1, 'a segment lies under the row'); return m[0]; };
const sureOf = (n) => n.dataset.sure ?? 'exact';

test('BRN-T100 s1 from the base: every row lies under one dev segment with the word dev; the segment is one for all of them', async () => {
  const rows = projectOf(8); const box = await dialOf(rows); const lay = layOf(rows); const g = geoOf(box); const segs = segsOf(box); assert.equal(g.outer, lay.outer, 'the same layout');
  assert.equal(segs.length, 1, 'eight neighbours from one source are one segment'); assert.equal(segs[0].src, 'dev'); assert.equal(segs[0].name, 'dev'); assert.ok(sureOf(segs[0].n) !== 'guessed');
  for (const r of rows) assert.equal(under(segs, spokeOf(lay, r.id)).length, 1, `${r.branch} lies under the segment`);
  assert.ok(bandWords(box).length >= 1, 'it says its word'); assert.ok(bandWords(box).every((w) => w.text === 'dev'), 'the word is dev');
});
test('BRN-T100 s1 a project without dev says main; two projects have a segment each; a trunk row has none and ends the run', async () => {
  const main = (r) => ({ ...r, origin: { ...r.origin, branch: 'main' } }); const lamp = [...projectOf(6, 'lamp').map(main), { ...cloneAs('trunk', 40, 'lamp'), movedAt: 1_900_000_000_000 - 900 * 3_600_000 }]; const rows = [...projectOf(6, 'library'), ...projectOf(5, 'shelf').map(main), ...lamp];
  const box = await dialOf(rows); const lay = layOf(rows); const segs = segsOf(box); assert.deepEqual([...new Set(segs.map((s) => s.name))].sort(), ['dev', 'main'], 'library says dev, shelf and lamp say main'); assert.equal(segs.filter((s) => s.src === 'main').length, 2, 'one for shelf, one for lamp');
  const trunk = lamp.at(-1); const t = spokeOf(lay, trunk.id); assert.ok(t.m?.trunk); assert.equal(under(segs, t).length, 0, 'nothing over a trunk'); assert.equal(segs.length, expectSegs(lay, rows).length);
});

for (const [what, parent] of [['a plain parent', () => cloneAs('local', 50)], ['a parent in another state (CI running)', () => cloneAs('running', 51)]]) test(`BRN-T100 s2 from a branch (${what}): a segment named after the parent and one arc to it, hidden at rest`, async () => {
  const base = projectOf(3); const p = parent(); const c = fromRow(branchRow(60), p); const rows = [...base, fromBase(p), c, ...projectOf(2)];
  const box = await dialOf(rows); const lay = layOf(rows); const rl = ringOfLay(lay); const segs = segsOf(box); const mine = under(segs, spokeOf(lay, c.id)); assert.equal(mine.length, 1); assert.equal(mine[0].src, 'branch'); assert.equal(mine[0].name, p.branch);
  assert.equal(arcsOf(box).length, 1, 'one arc'); const arc = arcOf(box, c.id); assert.equal(arc.dataset.from, p.id); assert.equal(arc.dataset.rest, '0', 'hidden at rest'); assert.ok(sureOf(arc) !== 'guessed');
  const a = armOf(box, arc); near(a.rLane, rl.lane, 0.7, 'the lane'); const ps = spokeOf(lay, p.id); const cs = spokeOf(lay, c.id); const [x, y] = a.ends; const inSpan = (d, s) => d >= s.from - 0.01 && d <= s.to + 0.01;
  assert.ok((inSpan(x, cs) && inSpan(y, ps)) || (inSpan(y, cs) && inSpan(x, ps)), `the two ends (${x.toFixed(2)}, ${y.toFixed(2)}) stand in the spans of the child and the parent`);
});
test('BRN-T100 s2 the arc goes the direct way, never over 12 o\'clock, and says a long way with the large-arc flag', async () => {
  const first = branchRow(70); const last = branchRow(71); const rows = [first, ...projectOf(4), last].map((r, i, all) => (i === 0 ? fromBase(r) : i === all.length - 1 ? fromRow(r, all[0]) : r));
  const lay = layOf(rows); const [a, z] = [lay.spokes[0], lay.spokes.at(-1)]; assert.ok(Math.abs(z.angle - a.angle) > 180, 'the two ends are far apart on the dial');
  const box = await dialOf(rows); const kidRow = rows.at(-1); const arm = armOf(box, arcOf(box, kidRow.id)); const [from, to] = arm.ends; assert.equal(arm.large, Math.abs(to - from) > 180 ? 1 : 0, 'the large-arc flag follows the sweep'); assert.equal(arm.sweep, to > from ? 1 : 0);
  const mid = trace(box, arcOf(box, kidRow.id).getAttribute('d')).map((p) => geoOf(box).deg(p)); assert.ok(!mid.some((deg) => deg < 3 || deg > 357), 'it never crosses 12 o\'clock');
});

test('BRN-T100 s3 not known: a segment of no source and no name; the band is not cut', async () => {
  const none = branchRow(80); const empty = unknownOf(branchRow(81)); const rows = [...projectOf(3), none, empty, ...projectOf(3)]; const box = await dialOf(rows); const lay = layOf(rows); const segs = segsOf(box);
  for (const r of [none, empty]) { const mine = under(segs, spokeOf(lay, r.id)); assert.equal(mine.length, 1); assert.equal(mine[0].src, 'none'); assert.equal(mine[0].name, undefined); }
  assert.equal(segs.filter((s) => s.src === 'none').length, 1, 'two neighbours with no source are one segment'); assert.equal(segs.filter((s) => s.src === 'dev').length, 2, 'dev before and after it'); assert.equal(arcsOf(box).length, 0);
});
test('BRN-T100 s3 a guess is hollow and dashed 4 3; the arc of a guess is dashed 4 3, a sure one is not', async () => {
  const p = branchRow(90); const gb = fromBase(branchRow(91), 'guessed'); const eb = fromBase(branchRow(92)); const gt = fromRow(branchRow(93), p, 'guessed'); const et = fromRow(branchRow(94), p);
  const rows = [...projectOf(2), fromBase(p), eb, gb, gt, et, ...projectOf(2)]; const box = await dialOf(rows); const css = CSS(); const lay = layOf(rows); const segs = segsOf(box); const of = (r) => first(segs, spokeOf(lay, r.id));
  assert.equal(of(gb).sure, 'guessed'); assert.equal(of(gb).src, 'dev'); assert.notEqual(lookOf(of(gb).n, css), lookOf(of(eb).n, css), 'a hollow one is told from a filled one'); assert.equal(dashOf(of(gb).n, css), '4 3'); assert.equal(dashOf(of(eb).n, css), '');
  assert.equal(of(gt).sure, 'guessed'); assert.equal(of(gt).src, 'branch'); assert.equal(arcOf(box, gt.id).dataset.sure, 'guessed'); assert.equal(dashOf(arcOf(box, gt.id), css), '4 3'); assert.equal(dashOf(arcOf(box, et.id), css), '', 'a sure arc is solid');
});

test('BRN-T100 s4 a parent with no line on the dial: a named segment, no arc and no data-from', async () => {
  const hidden = fromAway(branchRow(101), 'work/hidden-by-the-desk'); const guess = fromAway(branchRow(102), 'work/guessed-away', 'guessed'); const gone = { ...branchRow(103), origin: { branch: 'work/not-sent', sure: 'exact', base: false, row: 'f'.repeat(16) } };
  const rows = [...projectOf(3), hidden, guess, gone, fromBase(branchRow(100)), ...projectOf(2)]; const box = await dialOf(rows); const lay = layOf(rows); const segs = segsOf(box);
  for (const [r, name] of [[hidden, 'work/hidden-by-the-desk'], [guess, 'work/guessed-away'], [gone, 'work/not-sent']]) { const s = first(segs, spokeOf(lay, r.id)); assert.equal(s.src, 'branch'); assert.equal(s.name, name, 'its full name'); assert.equal(arcOf(box, r.id), undefined, 'nothing runs to an empty place'); }
  assert.equal(first(segs, spokeOf(lay, guess.id)).sure, 'guessed'); assert.equal(arcsOf(box).length, 0); assert.equal(walk(originsOf(box)).filter((n) => n.dataset.from !== undefined).length, 0);
});

test('BRN-T100 s5 a chain C, B, A: one arc for each child; C never goes to A', async () => {
  const a = fromBase(branchRow(110)); const b = fromRow(branchRow(111), a); const c = fromRow(branchRow(112), b); const rows = [...projectOf(2), a, b, c, ...projectOf(2)]; const box = await dialOf(rows);
  assert.deepEqual(arcsOf(box).map((n) => [n.dataset.origin, n.dataset.from]).sort(), [[b.id, a.id], [c.id, b.id]].sort()); assert.equal(arcOf(box, a.id), undefined);
});
test('BRN-T100 s5 a loop of two or three, and a row that is its own parent: no hang, one arc for each child, self is not known', async () => {
  await dialOf(projectOf(2)); const made = (n) => { const ids = Array.from({ length: n }, (_, i) => branchRow(120 + i)); return ids.map((r, i) => ({ ...r, origin: { branch: ids[(i + 1) % n].branch, sure: 'exact', base: false, row: ids[(i + 1) % n].id } })); };
  for (const n of [2, 3]) { const loop = made(n); const rows = [...projectOf(3), ...loop]; const t0 = performance.now(); const box = await dialOf(rows); assert.ok(performance.now() - t0 < 600, `${(performance.now() - t0).toFixed(0)} ms`); const arcs = arcsOf(box); assert.equal(arcs.length, n); assert.equal(new Set(arcs.map((x) => x.dataset.origin)).size, n, 'one path for each id'); }
  const me = branchRow(130); const self = { ...me, origin: { branch: me.branch, sure: 'exact', base: false, row: me.id } }; const rows = [...projectOf(3), self]; const box = await dialOf(rows); const lay = layOf(rows); assert.equal(first(segsOf(box), spokeOf(lay, me.id)).src, 'none'); assert.equal(arcsOf(box).length, 0);
});
test('BRN-T100 s5 two projects never join, whatever the answer says; one project chosen joins a parent of another category', async () => {
  const lib = projectOf(4, 'library'); const shelf = projectOf(4, 'shelf'); const hostile = { ...branchRow(150), origin: { branch: shelf[0].branch, sure: 'exact', base: false, row: shelf[0].id } }; const rows = [...lib, hostile, ...shelf];
  const box = await dialOf(rows); const lay = layOf(rows); assert.equal(arcsOf(box).length, 0, 'no path joins two sectors'); assert.equal(first(segsOf(box), spokeOf(lay, hostile.id)).src, 'branch', 'the segment stays');
  const segs = segsOf(box); const gaps = lay.sectors.slice(1).map((s, i) => [lay.sectors[i].to, s.from]); for (const p of segs) for (const [a, b] of gaps) assert.ok(!(p.from < a + 0.01 && p.to > b - 0.01), 'a segment is never one piece over a gap between two projects');
  const parent = fromBase(branchRow(160, 'library', { kind: 'feature' })); const kidRow = fromRow(branchRow(161, 'library', { kind: 'fix' }), parent); const more = [...projectOf(2, 'library', { kind: 'feature' }), parent, kidRow, ...projectOf(2, 'library', { kind: 'fix' })];
  const zoomed = await dialOf(more, { zoom: 'library' }); const arc = arcOf(zoomed, kidRow.id); assert.ok(arc, 'joined in another part'); assert.equal(arc.dataset.from, parent.id); assert.notEqual(layOf(more, { zoom: 'library' }).spokes.find((s) => s.id === kidRow.id).kind, layOf(more, { zoom: 'library' }).spokes.find((s) => s.id === parent.id).kind);
});

test('BRN-T100 s6 60 branches, 20 from branches, at 1888 x 960: 20 arcs and none at rest; the band and the arcs lie inside the room and over no name', async () => {
  const { rows, children } = sixty(); assert.equal(rows.length, 60); assert.equal(children.length, 20);
  const box = await dialOf(rows); const lay = layOf(rows); const g = geoOf(box); const rl = ringOfLay(lay); assert.equal(g.outer, lay.outer); const group = originsOf(box); const arcs = arcsOf(box);
  assert.equal(arcs.length, 20); assert.equal(new Set(arcs.map((n) => n.dataset.origin)).size, 20); assert.deepEqual(arcs.map((n) => n.dataset.origin).sort(), [...children].sort()); assert.ok(arcs.every((n) => n.dataset.rest === '0'), 'every arc is hidden at rest');
  assert.equal(group.dataset.rest, '0'); assert.equal(group.dataset.folded, '20'); assert.equal(group.dataset.crossings, '0');
  const boxes = nameBoxes(box); const shapes = [...arcs, ...segsOf(box).map((s) => s.n)]; for (const n of shapes) for (const [x, y] of trace(box, n.getAttribute('d'))) {
    const far = g.far([x, y]); assert.ok(far >= lay.outer + 1 - 0.01 && far <= lay.nameR - 3 + 0.01 + (n.dataset.from ? 0.7 : 0), `${n.dataset.origin ?? n.dataset.src} at ${far.toFixed(1)}, the room is ${lay.outer + 1} to ${lay.nameR - 3}`); for (const b of boxes) assert.ok(!(x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1), `over the name ${b.text}`);
  }
  for (const n of arcs) near(armOf(box, n).rLane, rl.lane, 0.7, 'the lane of a lit arc');
});

// PIN: what the dial of these rows was at bc500e6: the middle, the rim, and a hash of the name boxes, of the points and of the rest of the drawing. The rows are the 60 of sixty() in ONE project, so no chip is needed.
// Taken on a scratch copy of bc500e6 (git archive), the last value over the drawing without .brband, .brorigins and .brorghits (the repo band and the source band change on purpose; BRN-T104 and BRN-T105 pin them). Nothing else may move.
const hash = (v) => createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 12);
// Delta 2026-12-31 (T-0402, D21): the finished rows of a sector now stand in one last part "Done", so the drawing moves: these are the new prints of the three sizes (the old ones, of bc500e6: 1888x960 944 480 446 09befd488d88 8167da9f2fd5 e5bbad58a0cd; 1334x620 667 310 276 978ceaa0316f f8dcb0e803a4 e32f0f1a8204; 550x654 366 436 189 921c09894796 495889a0e080 ea11c1a7f933). With and without origins they are still equal.
const BEFORE = { '1888x960': ['944', '480', '446', '7e6a1ef01ff9', 'c6e25ab60f0d', 'f79998ae6531'], '1334x620': ['727', '337', '303', '730a42d8b7f3', '1deee89ab0d7', '86d5097c0643'], '550x654': ['566', '390', '334', 'f055e338f741', '4bfac76c44c1', '57a4ae1519cf'] };
const SKIP = ['brorigins', 'brorghits', 'brband'];
// Re-pin 12-29 (T-0389, owner: "R is for review, D for development, T is for testing ... have a generic name to them, agent"): the letter inside an agent-step tag is now the letter of its agent (PCXWDTTRRD), no longer the old PCXEBTRVFW. That is the only thing that moved in the hash at 1888 x 960 and 1334 x 620 (the 550 x 654 drawing has no tags). The earlier ask it holds is C11: nothing else inside changes.
// T-0425 (plan 4b, public/branch-dial.js): the title of the centre says "on the dev server", no longer whose; the fingerprint turns that word back in the same way.
// Proof kept in the test: fingerprint(box, true) turns each tag letter back to the old one by the role of its g (data-step), and then the hash is the one of bc500e6.
const OLD_LETTER = { plan: 'P', check: 'C', context: 'X', rewrite: 'E', build: 'B', test: 'T', run: 'R', review: 'V', final: 'F', rework: 'W' };
const fingerprint = (box, old = false) => { const svg = box.querySelector('.brdialsvg'); const out = []; const into = (n, inside, role) => { for (const c of n.children) { if (c.tagName === '#TEXT') continue; const skip = inside || SKIP.some((k) => c.classList.contains(k)); const r = c.dataset?.step ?? role; const letter = old && c.classList.contains('bgletter') && OLD_LETTER[r]; if (!skip) out.push([c.tagName, c.getAttribute('class'), c.getAttribute('d'), c.getAttribute('r'), c.getAttribute('cx'), c.getAttribute('cy'), c.getAttribute('x'), c.getAttribute('y'), c.getAttribute('transform'), c.getAttribute('style'), c.kids.length ? null : letter || (old ? c.textContent.replace('on the dev server', 'on the AWS dev server') : c.textContent)]); into(c, skip, r); } }; into(svg, false, null); return out; };
const oneRepo = (rows) => rows.map((r) => ({ ...r, repo: 'library' }));
for (const [width, height] of [[1888, 960], [1334, 620], [550, 654]]) test(`BRN-T100 s7 at ${width} x ${height} nothing inside the bands changes: with and without origins the rest of the drawing is the same, and it is the drawing of bc500e6`, async () => {
  const rows = oneRepo(sixty().rows); const a = await dialOf(rows, { width, height }); const b = await dialOf(bare(rows), { width, height });
  assert.ok(originsOf(a), 'the band is there'); assert.equal(a.dataset.origins, '1'); assert.equal(originsOf(b), null, 'an older server: no band at all'); assert.equal(hitsOf(b), null); assert.equal(b.dataset.origins, undefined);
  for (const k of ['cx', 'cy', 'r', 'fs', 'fit', 'small']) assert.equal(a.dataset[k], b.dataset[k], k); assert.deepEqual(nameBoxes(a), nameBoxes(b), 'every name box'); assert.deepEqual(pointsOf(a).map(({ n, ...p }) => p), pointsOf(b).map(({ n, ...p }) => p), 'every point');
  const spokes = (x) => x.querySelectorAll('[data-spoke]').map((s) => [s.dataset.spoke, s.querySelectorAll('path').map((p) => p.getAttribute('d'))]); assert.deepEqual(spokes(a), spokes(b), 'every path of every line'); assert.deepEqual(fingerprint(a), fingerprint(b), 'the rest of the drawing');
  const now = (x) => [x.dataset.cx, x.dataset.cy, x.dataset.r, hash(nameBoxes(x)), hash(pointsOf(x).map(({ n, ...p }) => p)), hash(fingerprint(x, true))]; assert.deepEqual(now(a), BEFORE[`${width}x${height}`], 'pin: the same as at bc500e6, with the letters of the agent steps turned back'); assert.deepEqual(now(b), BEFORE[`${width}x${height}`]);
  const letters = (x) => fingerprint(x).filter((e) => /bgletter/.test(e[1])).map((e) => e[10]); if (width !== 550) assert.ok(letters(a).some((l) => 'DTRXW'.includes(l)), 'the new letters are really in the drawing (else the turning back proves nothing)');
});
test('BRN-T100 s7 with and without origins on the mixed rows of sixty(): the middle, the rim and every name box are equal', async () => {
  const { rows } = sixty(); for (const [width, height] of [[1888, 960], [1334, 620], [550, 654]]) { const a = await dialOf(rows, { width, height }); const b = await dialOf(bare(rows), { width, height }); for (const k of ['cx', 'cy', 'r', 'fs', 'fit', 'small']) assert.equal(a.dataset[k], b.dataset[k], `${width}: ${k}`); assert.deepEqual(nameBoxes(a), nameBoxes(b), `${width}: every name box`); }
});

test('BRN-T100 s8 a thin dial (small, or the names less than 20 px away) hides its arcs at rest, draws the band thin and keeps a segment for every row', async () => {
  let thin = 0;
  for (const [width, height, n] of [[550, 654, 12], [1334, 620, 57], [420, 420, 10]]) {
    const base = n === 57 ? sixty().rows : projectOf(n - 4); const rows = n === 57 ? base : [...base, ...[0, 1, 2, 3].map((i) => fromRow(branchRow(140 + i), base[i]))];
    const lay = layOf(rows, { width, height }); const rl = ringOfLay(lay); if (!rl.thin) continue; thin++; const box = await dialOf(rows, { width, height }); const group = originsOf(box); const segs = segsOf(box);
    assert.ok(arcsOf(box).every((x) => x.dataset.rest === '0'), `${width}: arcs are hidden at rest`); assert.equal(group.dataset.rest, '0'); for (const s of lay.spokes) assert.equal(under(segs, s).length, s.m?.trunk ? 0 : 1, 'a segment for every row');
    for (const s of segs) assert.ok(s.width >= 5 && s.width <= 7, `thin: ${s.width.toFixed(1)} px`); for (const x of arcsOf(box)) near(armOf(box, x).rLane, rl.lane, 0.7, 'lit at outer + 11');
  }
  assert.ok(thin > 0, 'no thin dial was measured');
});

test('BRN-T100 s9 inside the band only path, g and the word text; no tab stop; main, dev, a branch, a guess and not known have five looks', async () => {
  const p = fromBase(branchRow(170), 'exact', 'main'); const rows = [...projectOf(3), p, fromRow(branchRow(171), p), fromRow(branchRow(172), p, 'guessed'), fromBase(branchRow(173), 'guessed'), unknownOf(branchRow(174)), ...projectOf(2)];
  const box = await dialOf(rows); const group = originsOf(box); const all = walk(group);
  for (const n of all) { const tag = n.tagName.toLowerCase(); assert.ok(['path', 'g', 'text', 'textpath'].includes(tag), `${tag} in the band`); if (tag === 'text') assert.ok(n.classList.contains('brorgword'), 'text of a word'); assert.equal(n.getAttribute('tabindex'), null, 'no new Tab stop'); assert.notEqual(tag, 'title', 'the title is on the hit layer'); }
  const segs = segsOf(box); const css = CSS(); const looks = new Set(segs.map((s) => `${s.src}|${s.sure === 'guessed'}|${lookOf(s.n, css)}`)); for (const k of ['dev', 'main', 'branch', 'none']) assert.ok(segs.map((s) => s.src).includes(k), `a ${k} segment`);
  assert.ok(looks.size >= 5, `five looks: ${looks.size}`);
});
test('BRN-T100 s9 pin: the css has no animation for the band; its group takes no pointer, an arc is hidden at rest and shows when lit, and it uses tokens only', () => {
  const css = CSS(); const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]]); const own = rules.filter(([sel]) => sel.includes('brorigins') || sel.includes('data-rest') || sel.includes('brorg'));
  assert.ok(own.length > 0, 'the css says something of the band'); assert.match(rules.filter(([s]) => /\.brorigins\s*$/.test(s) || /^\.brorigins\s*,/.test(s)).map((x) => x[1]).join(';'), /pointer-events:\s*none/); for (const [sel, body] of own) { assert.doesNotMatch(body, /animation/, sel); assert.doesNotMatch(body, /#[0-9a-fA-F]{3,8}\b/, `${sel}: a colour of its own`); }
  assert.match(css, /data-rest="0"\]\s*\{[^}]*display:\s*none/); assert.match(css, /\.hot\[data-rest="0"\]\s*\{[^}]*display:\s*inline/);
  const motion = /@media \(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?\})\s*\}/.exec(css)?.[1] ?? ''; assert.match(motion, /brorigins/, 'under reduced motion the band is still');
});
