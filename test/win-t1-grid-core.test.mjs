// WIN-T1 [sev:critical] Dev Desk T-0218: the pure card grid of public/panes.js. Two cards never overlap.
// Owner words (2026-12-22, verbatim): "It should be more dynamic, should be placeable anywhere."
// Lead decision: no rise. A card stays in the cell where the person put it; a move only pushes the cards it covers down.
// §1 columns and snapping · §2 overlaps() sees an overlap and not a shared edge · §3 a move: stays put, pushes, pushes on, touches nothing else
// §4 a resize: at least 3 x 3, inside the columns · §5 2000 random moves and resizes · §6 settle: new cards, absent cards, input untouched · §7 the seed
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../public/panes.js';

const need = (n) => { assert.equal(typeof P[n], 'function', `panes.js exports ${n}`); return P[n]; };
const grid = () => { const g = P.GRIDS?.find((x) => x.id === 'machines'); assert.ok(g, 'GRIDS holds machines'); return g; };
const c = (x, y, w, h) => ({ x, y, w, h });
// the test's own overlap check, written apart from overlaps()
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const clash = (l) => { const e = Object.entries(l); return e.flatMap(([i, a], n) => e.slice(n + 1).filter(([, b]) => hit(a, b)).map(([j]) => `${i}+${j}`)); };
const four = () => ({ a: c(0, 0, 6, 10), b: c(6, 0, 6, 10), u: c(0, 10, 6, 4), t: c(6, 10, 6, 4) });

test('WIN-T1 §1 12 columns from 1280, 6 from 800; a length snaps to the nearest cell', () => {
  const cols = need('colsFor'); assert.deepEqual([3840, 1920, 1366, 1280, 1279, 1024, 800].map((w) => cols(w)), [12, 12, 12, 12, 6, 6, 6]);
  const snap = need('snapCell'); assert.deepEqual([0, 31, 33, 64, 95, 97, 640].map((px) => snap(px, 64)), [0, 0, 1, 1, 1, 2, 10]);
  const g = grid(); assert.deepEqual([g.tab, g.cols, g.rowPx, g.gap, g.minW, g.minH], ['system', 12, 48, 16, 3, 3]);
});

test('WIN-T1 §2 overlaps() names an overlap, and cards that share an edge do not overlap', () => {
  const o = need('overlaps'); assert.equal(o(four()).length, 0); assert.ok(o({ a: c(0, 0, 6, 6), b: c(5, 5, 6, 6) }).length > 0); assert.ok(o({ a: c(0, 0, 12, 12), b: c(3, 3, 3, 3) }).length > 0, 'one inside the other');
});

test('WIN-T1 §3 a moved card stays where it is put, pushes only what it covers, and nothing rises', () => {
  const move = need('moveCard'); const g = grid();
  const free = move(four(), 'u', 3, 30, g); assert.deepEqual(free, { ...four(), u: c(3, 30, 6, 4) }, 'free space above, beside and below stays');
  const over = move(four(), 'a', 6, 0, g); assert.deepEqual(over.a, c(6, 0, 6, 10)); assert.deepEqual(over.b, c(6, 10, 6, 10), 'b goes below a'); assert.deepEqual(over.t, c(6, 20, 6, 4), 'and pushes t below itself');
  assert.deepEqual(over.u, c(0, 10, 6, 4), 'u keeps its place: the hole above it stays');
  const back = move(over, 'a', 0, 0, g); assert.deepEqual(back, { ...over, a: c(0, 0, 6, 10) }, 'moving back lifts nobody');
  const mid = move(four(), 'u', 6, 4, g); assert.deepEqual(mid.u, c(6, 4, 6, 4), 'dropped on the middle of a card: the moved card has the cell'); assert.deepEqual(mid.b, c(6, 8, 6, 10)); assert.deepEqual(mid.a, four().a);
  const edge = move(four(), 'a', 99, -5, g).a; assert.deepEqual([edge.x, edge.y, edge.w], [6, 0, 6], 'kept inside the page');
  const src = four(); move(src, 'a', 6, 0, g); assert.deepEqual(src, four(), 'the given layout is not changed');
});

test('WIN-T1 §4 a card is never under 3 x 3 or over the last column, and a wider card pushes', () => {
  const size = need('resizeCard'); const g = grid();
  const small = size(four(), 'a', 1, 2, g).a; assert.deepEqual([small.w, small.h, small.x, small.y], [3, 3, 0, 0]);
  const wide = size(four(), 'b', 50, 10, g).b; assert.ok(wide.x + wide.w <= 12 && wide.x === 6, `x ${wide.x} w ${wide.w}`);
  const r = size(four(), 'a', 8, 10, g); assert.deepEqual(r.a, c(0, 0, 8, 10)); assert.deepEqual(r.b, c(6, 10, 6, 10)); assert.deepEqual(r.t, c(6, 20, 6, 4)); assert.deepEqual(r.u, four().u);
});

test('WIN-T1 §5 no two cards overlap after any of 2000 random moves and resizes; the moved card has its place; only covered cards move, and only down', () => {
  const move = need('moveCard'), size = need('resizeCard'), over = need('overlaps'); const g = grid();
  for (let seed = 1; seed <= 10; seed++) {
    let s = seed * 7919; const rnd = (n) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * n); };
    let l = { ...four(), n1: c(0, 14, 3, 3), n2: c(3, 14, 3, 5) }; const ids = Object.keys(l);
    for (let i = 0; i < 200; i++) {
      const id = ids[rnd(ids.length)], was = l, at = `seed ${seed} step ${i} ${id}`; const mv = rnd(2) === 0;
      const x = rnd(15) - 1, y = rnd(30) - 1, w = rnd(14), h = rnd(16); l = mv ? move(was, id, x, y, g) : size(was, id, w, h, g);
      assert.deepEqual(clash(l), [], at); assert.equal(over(l).length, 0, at); assert.deepEqual(Object.keys(l).sort(), [...ids].sort(), at);
      const me = l[id], b = was[id];
      if (mv) assert.deepEqual(me, c(Math.min(Math.max(x, 0), 12 - b.w), Math.max(y, 0), b.w, b.h), at);
      else { assert.deepEqual([me.x, me.y], [b.x, b.y], at); assert.equal(me.h, Math.max(3, h), at); assert.equal(me.w, Math.min(12 - b.x, Math.max(3, w)), at); }
      const others = ids.filter((k) => k !== id); const covered = others.some((k) => hit(me, was[k]));
      for (const k of others) { assert.deepEqual([l[k].x, l[k].w, l[k].h], [was[k].x, was[k].w, was[k].h], `${at}: ${k} keeps column and size`); assert.ok(l[k].y >= was[k].y, `${at}: ${k} never rises`); if (!covered) assert.equal(l[k].y, was[k].y, `${at}: ${k} was not covered`); }
      for (const k of Object.keys(l)) assert.ok(l[k].x >= 0 && l[k].y >= 0 && l[k].x + l[k].w <= 12 && l[k].w >= 3 && l[k].h >= 3, at);
    }
  }
});

test('WIN-T1 §6 settle: a new card goes to a free place, an absent card leaves its place empty, and the given layout is not changed', () => {
  const settle = need('settle'); const g = grid(); const l = four();
  const added = settle(l, ['a', 'b', 'u', 't', 'new'], g); assert.deepEqual([added.new.w, added.new.h], [6, 6]); assert.deepEqual(clash(added), []); for (const k of 'abut') assert.deepEqual(added[k], l[k], k);
  const gone = settle(l, ['b', 'u', 't'], g); for (const k of 'but') assert.deepEqual(gone[k], l[k], `${k} does not rise or slide`);
  assert.deepEqual(settle(settle(l, ['b', 'u', 't'], g), ['a', 'b', 'u', 't'], g).a, l.a, 'back in its own cell');
  const bad = settle({ a: c(0, 0, 6, 6), b: c(3, 3, 6, 6), u: c(0, 5, 12, 3) }, ['a', 'b', 'u'], g); assert.deepEqual(clash(bad), [], 'a saved overlap is pushed apart');
  assert.deepEqual(l, four());
});
