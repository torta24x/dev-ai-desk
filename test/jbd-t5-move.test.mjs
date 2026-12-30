// JBD-T5 [sev:high] Dev Desk T-0396: a card that changes column is seen to move: the slide of DeskMove, on made-up boxes.
// Owner words (2026-12-30, verbatim): "For the board, let's take more inspiration from Jira. Right now it is compact, but it is too compact to understand what is happening. So let's take inspiration from design perspective, feature perspective from Jira board and implement it here. When moving a board or task, author should have the animation, should have the details in the card, the way Jira shows it, or have the configuration for it. Don't make it too complicated. Make it slightly more spacious, isolated, so that things are readable. They are not crammed into each other."
// JBD-T5 s1 plan gives null, and reads no box, when no card moves, for more than 12, with reduced motion, a hidden tab, no animate, no matchMedia.
// JBD-T5 s2 plan gives null when the Board is not on screen (all boxes 0). s3 a slide: the mover from its old box, neighbours by dy only, zIndex on the mover only, 180 ms, the desk's ease.
// JBD-T5 s4 a card that was let go starts there; another key, or no number, starts at the old box. s5 reads: only movers and at most 8 cards a touched column.
// JBD-T5 s6 off screen: out at the edge, fade in 150 ms, nothing. s7 cancel twice, no timer, no request, no scroll, no class.
// Planted fault: the slide gives zIndex to the neighbours too (they would hide the mover).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDesk, has, pub, BASE } from './helpers/jbd-kit.mjs';
import { makeBoard, shift, boxAt, WINDOW, CARD } from './helpers/jbd-board.mjs';

const make = (opts) => { const w = makeBoard(opts); const { M } = loadDesk({ document: w.doc, win: w.win, scripts: ['board-move.js'] }); assert.equal(typeof M?.create, 'function', 'no function: DeskMove.create'); w.mover = M.create({ win: w.win, document: w.doc }); return w; };
const SIX = { ready: ['A', 'B', 'C'], building: ['D'] }, AFTER = { ready: ['B', 'C'], building: ['A', 'D'] };
// plan, draw the next layout, play: as the page does at a changed beat
const run = (w, before, after, letGo = null) => { w.redraw(before); const rec = w.mover.plan(w.board, w.nextOf(after), letGo); const readsAfterPlan = w.reads.n; w.redraw(after); w.mover.play(w.board, rec); return { rec, readsAfterPlan }; };
const anim = (w, key) => w.anims.filter((a) => a.key === key);

test('JBD-T5 s1 no mover, more than 12, reduced motion, a hidden tab, no animate, no matchMedia: null and no box read', () => {
  const same = (w) => { w.redraw(SIX); const rec = w.mover.plan(w.board, w.nextOf(SIX), null); return [rec, w.reads.n]; };
  assert.deepEqual(same(make()), [null, 0], 'no card moves'); const many = (n) => { const keys = Array.from({ length: n }, (_, i) => `M${i}`); const w = make(); w.redraw({ ready: keys }); return [w.mover.plan(w.board, w.nextOf({ building: keys }), null), w.reads.n, w]; };
  const twelve = many(12); assert.notEqual(twelve[0], null, '12 movers are drawn'); const thirteen = many(13); assert.equal(thirteen[0], null, '13 movers are not'); assert.equal(thirteen[1], 0, 'and no box was read to find out');
  for (const [why, opts] of [['reduced motion', { reduced: true }], ['a hidden tab', { hidden: true }], ['no animate', { animate: false }], ['no matchMedia', { noWindow: true }]]) { const w = make(opts); w.redraw(SIX); let rec; assert.doesNotThrow(() => { rec = w.mover.plan(w.board, w.nextOf(AFTER), null); }, why); assert.equal(rec, null, why); assert.equal(w.reads.n, 0, `${why}: no box read`); assert.doesNotThrow(() => w.mover.play(w.board, rec)); assert.equal(w.anims.length, 0, why); }
});
test('JBD-T5 s2 the Board is not on screen (Activity in front, every box 0): no slide', () => {
  const w = make({ zero: true }); w.redraw(SIX); const rec = w.mover.plan(w.board, w.nextOf(AFTER), null); assert.equal(rec, null); w.redraw(AFTER); w.mover.play(w.board, rec); assert.equal(w.anims.length, 0);
});
test('JBD-T5 s3 the mover slides from its old box, the cards around it by dy only; zIndex on the mover only; 180 ms; the desk ease', () => {
  const w = make(); run(w, SIX, AFTER); const a = anim(w, 'A'); assert.ok(a.length >= 1, 'the mover has an animation');
  const from = boxAt(1, 0), to = boxAt(2, 0); assert.deepEqual(shift(a[0].keyframes[0]), [from.left - to.left, from.top - to.top], 'its first frame is its old place'); const last = a[0].keyframes.at(-1); assert.deepEqual(shift(last) ?? [0, 0], [0, 0], 'its last frame is its new place');
  assert.deepEqual(JSON.parse(JSON.stringify(a[0].keyframes)).map((k) => k.zIndex), [2, 2], 'both frames of the mover carry zIndex 2 (R5), else it passes under the columns to its right'); assert.equal(a[0].options.duration, 180); assert.match(String(a[0].options.easing), /cubic-bezier\(\s*0?\.2\s*,\s*0?\.8\s*,\s*0?\.4\s*,\s*1\s*\)/); assert.ok([undefined, 'none'].includes(a[0].options.fill), 'fill none: it ends by itself');
  for (const [key, dy] of [['B', boxAt(1, 1).top - boxAt(1, 0).top], ['C', boxAt(1, 2).top - boxAt(1, 1).top], ['D', boxAt(2, 0).top - boxAt(2, 1).top]]) { const n = anim(w, key); assert.equal(n.length, 1, `${key} makes room or closes up`); const [x, y] = shift(n[0].keyframes[0]); assert.equal(x, 0, `${key}: no sideways move`); assert.equal(y, dy, `${key}: dy`); assert.ok(n[0].keyframes.every((k) => k.zIndex === undefined), `${key}: no zIndex`); }
  assert.equal(w.anims.length, 4, 'only these four cards move');
});
test('JBD-T5 s3b a card under 1 px of change, and a column nobody touched, make no animation and no read', () => {
  const w = make(); const layout = { ready: ['A', 'B'], building: ['D'], done: ['Z1', 'Z2'] }; const { rec } = run(w, layout, { ready: ['B'], building: ['A', 'D'], done: ['Z1', 'Z2'] }); assert.notEqual(rec, null);
  assert.ok(!w.opened().includes('Z1') && !w.opened().includes('Z2'), 'the untouched column does not move'); assert.ok(!w.reads.keys.slice(0, 6).includes('Z1'), 'and was not read by the plan');
});
test('JBD-T5 s4 a card let go starts where it was let go; another key or no number starts at the old box', () => {
  const to = boxAt(2, 0), old = boxAt(1, 0); const start = (letGo) => { const w = make(); run(w, SIX, AFTER, letGo); return shift(anim(w, 'A')[0].keyframes[0]); };
  assert.deepEqual(start({ key: 'A', left: 400, top: 300 }), [400 - to.left, 300 - to.top], 'from the place of the drop'); const oldStart = [old.left - to.left, old.top - to.top];
  assert.deepEqual(start(null), oldStart, 'an M move or an agent move: the old box'); assert.deepEqual(start({ key: 'B', left: 400, top: 300 }), oldStart, 'the drop of another card'); assert.deepEqual(start({ key: 'A', left: NaN, top: 300 }), oldStart, 'no finite number'); assert.deepEqual(start({ key: 'A' }), oldStart);
  const w = make(); run(w, SIX, AFTER, { key: 'A', left: 400, top: 300 }); w.mover.cancel(); w.anims.length = 0; run(w, AFTER, SIX); assert.deepEqual(shift(anim(w, 'A')[0].keyframes[0]), [boxAt(2, 0).left - boxAt(1, 0).left, 0], 'a later move with no let-go starts at its old box');
});
test('JBD-T5 s5 the plan reads the movers and at most 8 cards for each touched column', () => {
  const w = make(); const keys = Array.from({ length: 100 }, (_, i) => `K${String(i).padStart(3, '0')}`); const before = { ready: keys }; const after = { ready: keys.filter((k) => k !== 'K050'), building: ['K050'] };
  const { readsAfterPlan } = run(w, before, after); assert.ok(readsAfterPlan >= 1, 'it read the mover'); assert.ok(readsAfterPlan <= 12 + 8 * 2 + 2, `${readsAfterPlan} reads in plan for 100 cards`);
});
test('JBD-T5 s6 off screen: out at the edge (no long flight); only the new place in sight: a fade of 150 ms; neither: nothing', () => {
  const far = 30; const layout = (n) => ({ ready: Array.from({ length: n }, (_, i) => `R${i}`), building: [] }); const bottom = WINDOW.top + WINDOW.height;
  { const w = make(); const before = { ready: ['A', ...layout(40).ready.slice(1)] }; const after = { ready: layout(40).ready.slice(1), building: Array.from({ length: far }, (_, i) => `B${i}`).concat(['A']) }; // A to row 30 of Building: out of sight
    w.redraw(before); const rec = w.mover.plan(w.board, w.nextOf(after), null); w.redraw(after); w.mover.play(w.board, rec); const a = anim(w, 'A'); assert.ok(a.length >= 1, 'it slides out'); const n = boxAt(2, far); const top = (kf) => n.top + (shift(kf)?.[1] ?? 0);
    assert.equal(top(a[0].keyframes[0]), boxAt(1, 0).top, 'it starts at its old place'); for (const kf of a[0].keyframes) assert.ok(top(kf) <= bottom + CARD.h + 1, `a frame ${top(kf)} is more than a card under the window ${bottom}`); assert.ok(a[0].options.duration <= 200); }
  { const w = make(); const before = { building: ['A', ...Array.from({ length: far }, (_, i) => `B${i}`)] }; const after = { ready: ['A'], building: before.building.slice(1) }; // A from row 30 (out of sight) to row 0
    w.redraw({ ready: [], building: Array.from({ length: far }, (_, i) => `B${i}`).concat(['A']) }); const rec = w.mover.plan(w.board, w.nextOf(after), null); w.redraw(after); w.mover.play(w.board, rec); const a = anim(w, 'A'); assert.equal(a.length, 1); assert.equal(a[0].options.duration, 150, 'a fade of 150 ms');
    assert.ok(a[0].keyframes.some((k) => k.opacity !== undefined), 'it fades'); assert.ok(a[0].keyframes.every((k) => !shift(k) || shift(k).every((v) => v === 0)), 'no flight'); }
  { const w = make(); const rows = Array.from({ length: 40 }, (_, i) => `B${i}`); w.redraw({ ready: [], building: rows.concat(['A']) }); const after = { ready: [], building: rows, paused: ['A'] }; const rec = w.mover.plan(w.board, w.nextOf({ ...after, paused: ['A'] }), null); w.redraw({ ...after, paused: Array.from({ length: far }, (_, i) => `P${i}`).concat(['A']) }); w.mover.play(w.board, rec); assert.equal(anim(w, 'A').length, 0, 'out of sight before and after: nothing'); }
});
test('JBD-T5 s7 cancel twice and before any plan throws nothing and cancels each animation once; no timer, request, scroll or class', () => {
  const w = make(); assert.doesNotThrow(() => w.mover.cancel()); run(w, SIX, AFTER); const n = w.anims.length; assert.ok(n >= 1); w.mover.cancel(); assert.equal(w.cancels, n, 'each one cancelled'); assert.doesNotThrow(() => w.mover.cancel()); assert.equal(w.cancels, n, 'a second cancel does nothing');
  assert.equal(w.sets.scrollTop, 0, 'scrollTop is never set'); assert.ok(w.anims.every((a) => !/\b(lift|sent|dragging|moving)\b/.test(a.el.className)), 'no class left on a card');
  const src = BASE ? '' : (assert.ok(has('board-move.js'), 'public/board-move.js'), pub('board-move.js')).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  if (!BASE) { assert.doesNotMatch(src, /setInterval|requestAnimationFrame|\bfetch\s*\(|XMLHttpRequest|scrollTop\s*=|scrollTo|scrollBy|classList|\.className\s*[+]?=|document\.write/, 'no interval, request, scroll or class in the module'); }
  else assert.ok(has('board-move.js'), 'the module is there');
});
test('JBD-T5 s8 the 21st card of a column of 60, in sight: the cards under it that are in sight slide too, those out of the window do not', () => {
  const keys = Array.from({ length: 60 }, (_, i) => `K${String(i).padStart(2, '0')}`); const scroll = 2000; const w = make({ scroll }); const after = { ready: keys.filter((k) => k !== 'K20'), building: ['K20'] };
  const { rec } = run(w, { ready: keys }, after); assert.notEqual(rec, null); const seen = new Set(w.opened()); const bottom = WINDOW.top + WINDOW.height; const inSight = (k) => { const b = boxAt(1, keys.indexOf(k), scroll); return b.top + b.height > WINDOW.top && b.top < bottom; };
  assert.ok(seen.has('K20'), 'the mover slides'); for (const k of keys.slice(21)) { const nowAt = boxAt(1, keys.indexOf(k) - 1, scroll); const vis = inSight(k) || (nowAt.top + nowAt.height > WINDOW.top && nowAt.top < bottom); assert.equal(seen.has(k), vis, `${k}: ${vis ? 'in sight, it slides up' : 'out of the window, it stays'}`); }
  assert.ok(keys.slice(21).filter((k) => seen.has(k)).length >= 4, 'at least four neighbours slide'); assert.ok(!keys.slice(0, 20).some((k) => seen.has(k)), 'the cards above it stay');
});
// the plan of a move that enters or leaves the middle of a long column that has been scrolled: the cards in sight at the place slide, none jumps
const jumped = (w, before, after, scroll) => { const bottom = WINDOW.top + WINDOW.height; const col = (l) => new Map(Object.entries(l).flatMap(([s, ks]) => ks.map((k, r) => [k, boxAt(['inbox', 'ready', 'building', 'paused', 'review', 'waiting_owner', 'done'].indexOf(s), r, scroll)])));
  const a = col(before), b = col(after); const seen = new Set(w.opened()); const sight = (x) => x.top + x.height > WINDOW.top && x.top < bottom; const bad = [];
  for (const [k, n] of b) { const o = a.get(k); if (!o) continue; if ((Math.abs(o.top - n.top) >= 1 || Math.abs(o.left - n.left) >= 1) && (sight(o) || sight(n)) && !seen.has(k)) bad.push(k); } return bad; };
test('JBD-T5 s9 a card that ENTERS the middle of a scrolled column of 60: the cards in sight under its place slide, none jumps, at most 45 boxes are read', () => {
  const keys = Array.from({ length: 60 }, (_, i) => `K${String(i).padStart(2, '0')}`); const scroll = 2000; const w = make({ scroll }); const before = { ready: keys, building: ['M'] }; const after = { ready: [...keys.slice(0, 20), 'M', ...keys.slice(20)], building: [] }; // row 20 stands at 320 px in the window 40 to 1000 (112 px a row, scrolled 2000)
  const { rec, readsAfterPlan } = run(w, before, after); assert.notEqual(rec, null); assert.ok(readsAfterPlan <= 45, `${readsAfterPlan} boxes read by the plan (a window holds about 20 cards, cap 32 a column)`); const seen = new Set(w.opened()); assert.ok(seen.has('K20') && seen.has('K21'), 'the cards in sight under its place slide');
  assert.deepEqual(jumped(w, before, after, scroll), [], 'a card in sight changed place with no slide: it jumps'); assert.ok(!seen.has('K59'), 'a card out of the window stays');
});
test('JBD-T5 s10 a card that LEAVES a scrolled column of 60 from far above the window: the cards in sight that close up slide, none jumps, at most 45 boxes are read', () => {
  const keys = Array.from({ length: 60 }, (_, i) => `K${String(i).padStart(2, '0')}`); const scroll = 2000; const w = make({ scroll }); const before = { ready: keys }; const after = { ready: keys.filter((k) => k !== 'K02'), building: ['K02'] };
  const { rec, readsAfterPlan } = run(w, before, after); assert.notEqual(rec, null); assert.ok(readsAfterPlan <= 45, `${readsAfterPlan} boxes read by the plan (a window holds about 20 cards, cap 32 a column)`); const seen = new Set(w.opened()); assert.ok(seen.has('K22'), 'a card in sight that closes up slides');
  assert.deepEqual(jumped(w, before, after, scroll), [], 'a card in sight changed place with no slide: it jumps');
});
