// ACG-T3 [sev:high] Dev Desk T-0447: layoutGrid, the geometry of the Activity grid from the stage width (pure).
// Owner words (2026-01-02, verbatim): "let's make the stages ... more columnar kind of a setup. Where the first is the repo and the second is the first ... if there is no agent or have worked on it, then it will pass on directly to the next one."
// §1 numbers at w 1840 and 1300 as written in plan section 3 (and w 1000, the fake page). Mutant: a fixed px stage column.
// §2 no sideways scroll at every wide width; the line ends at the right edge of the last box; none for last -1 or leadOnly. Mutants: line to the row end; box count off by one.
// §3 R1 the mode turns at 900. Mutant: the turn at 640.
// §4 narrow 390: four chips to a line, width 390, every target 44 high. Mutant: five to a line.
// §5 a repo name of 40 letters and a prompt of 300 are cut and the whole text is kept; 30 agents give n 30; 120 give "99+" on the page. Mutant: text not cut.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../public/flow.js';
import { worked, chains, withEdges, answer, gridPage, deepFreeze, textOf, titleOf, walk, STAGES } from './helpers/grid.mjs';

const data = () => { const g = deepFreeze(worked()); return F.chainRows(g, g.detail); };
const lay = (w, d = data(), o = {}) => F.layoutGrid(d, { w, ...o });
const strings = (o, out = []) => { if (typeof o === 'string') out.push(o); else if (o && typeof o === 'object') for (const v of Object.values(o)) strings(v, out); return out; };

test('ACG-T3 §1 numbers at w 1840, 1300 and 1000', () => {
  const L = lay(1840);
  assert.equal(L.grid, true); assert.equal(L.mode, 'wide'); assert.equal(L.width, 1840); assert.equal(L.height, 232);
  assert.deepEqual(L.heads.map((h) => h.text), F.GRID_HEADS);
  assert.deepEqual(L.repos.map((r) => [r.label, r.count, r.x, r.y, r.h]), [['AG_ERP', 2, 12, 47, 82], ['dev-desk', 1, 12, 135, 38], ['no repo', 1, 12, 179, 38]]);
  assert.equal(L.repos[0].w, 96);
  assert.deepEqual(L.rows.map((r) => [r.id, r.y, r.h]), [['A1', 44, 44], ['A4', 88, 44], ['A2', 132, 44], ['A3', 176, 44]]);
  assert.deepEqual(L.rows[0].line, { x1: 437, x2: 1077.5, y: 66 });
  assert.deepEqual(L.rows[1].line, { x1: 437, x2: 1216.5, y: 110 });
  const pr = L.heads[1]; assert.equal(pr.w, 313); assert.equal(pr.x, 116);
  assert.equal(L.heads[2].x, 437); assert.equal(L.heads[3].x, 437 + 139);
  const M = lay(1300); assert.equal(M.rows[0].line.x1, 333); assert.equal(M.rows[0].line.x2, 775.5); assert.equal(M.heads[1].w, 221); assert.equal(M.heads[2].w, 95); assert.equal(M.repos[0].w, 84);
  const S = lay(1000); assert.equal(S.rows[0].line.x1, 332); assert.equal(S.rows[0].line.x2, 639.5); assert.equal(S.heads[2].w, 65); assert.equal(S.heads[1].w, 220);
});

test('ACG-T3 §2 no sideways scroll; the line ends at the last box; no line for last -1', () => {
  for (const w of [900, 1000, 1300, 1366, 1840, 1920, 2560]) {
    const L = lay(w); const [r, p, wS] = [L.repos[0].w, L.heads[1].w, L.heads[2].w];
    assert.ok(12 + r + 8 + p + 8 + 10 * wS <= w - 12, `w ${w}`);
    assert.equal(L.heads.length, 12);
    for (let i = 1; i < 12; i++) assert.ok(L.heads[i - 1].x + L.heads[i - 1].w <= L.heads[i].x, `heads ${i} at ${w} overlap`);
    const x0 = 12 + r + 8 + p + 8;
    assert.equal(L.rows[0].line.x2, x0 + 4 * wS + (wS - 30) / 2 + 30, `A1 line end at ${w}`);
    assert.equal(L.rows[2].line.x2, x0 + 0 * wS + (wS - 30) / 2 + 30, 'A2: only the rewrite cell');
    assert.equal(L.rows[3].line, null, 'A3 lead only: no line');
  }
  const L = lay(1840); assert.equal(L.nodes.filter((n) => n.kind === 'cell').length, 3 + 1 + 1, 'cells: A1 3, A4 1, A2 1');
  assert.deepEqual(L.nodes.filter((n) => n.kind === 'lead').map((n) => n.id), ['A3|lead']);
  assert.ok(L.nodes.some((n) => n.id === 'A1|build' && n.kind === 'cell' && n.ids.join() === 'b1'));
  assert.ok(L.nodes.some((n) => n.id === 'A1|extra' && n.kind === 'extra'));
});

test('ACG-T3 §3 R1: w 899 is narrow, w 900 is wide', () => {
  assert.equal(lay(899).mode, 'narrow'); assert.equal(lay(900).mode, 'wide'); assert.equal(lay(640).mode, 'narrow');
  const L = lay(900); assert.ok(L.heads[2].w >= 52, `a head of 7 capitals needs about 52 px, wS is ${L.heads[2].w}`);
});

test('ACG-T3 §4 narrow at 390: four chips to a line, 390 wide, every target 44 high', () => {
  const g = chains([{ id: 'F1', ask: { repo: 'kit', ticket: 'T-9', label: 'five stages' }, agents: STAGES.slice(0, 5).map((s, i) => [`f${i}`, s]) },
    { id: 'F2', ask: { repo: null, label: 'lead only' }, agents: [['fl', null, { kind: 'lead' }]] }]);
  const L = lay(390, F.chainRows(deepFreeze(g), g.detail));
  assert.equal(L.mode, 'narrow'); assert.equal(L.width, 390); assert.ok(!L.heads?.length, 'no head row');
  assert.ok(L.rows.every((r) => r.line == null), 'no line');
  const chips = L.nodes.filter((n) => n.kind === 'cell');
  assert.equal(chips.length, 5);
  assert.ok(chips.every((c) => c.w === 84 && c.h === 44));
  const lines = [...new Set(chips.map((c) => c.y))].sort((a, b) => a - b);
  assert.equal(lines.length, 2); assert.equal(chips.filter((c) => c.y === lines[0]).length, 4); assert.ok(lines[1] - lines[0] >= 44);
  const top = chips.filter((c) => c.y === lines[0]).map((c) => c.x);
  assert.deepEqual(top.slice(1).map((x, i) => x - top[i]), [92, 92, 92]);
  assert.ok(Math.max(...chips.map((c) => c.x + c.w)) <= 390);
  assert.ok(L.nodes.every((n) => n.h >= 44), 'targets 44 high');
  assert.ok(L.nodes.every((n) => n.x + n.w <= 390), 'nothing past the edge');
  assert.ok(L.nodes.some((n) => n.kind === 'lead'));
});

test('ACG-T3 §5 a long repo name and prompt are cut, whole in the title; 30 agents give 30, 120 give 99+', async () => {
  const repo = 'r'.repeat(40); const prompt = 'word '.repeat(60).trim();
  const g = chains([{ id: 'C1', ask: { repo, ticket: 'T-1', label: prompt }, agents: [['c', 'plan']] }]);
  for (const w of [1840, 390]) {
    const L = lay(w, F.chainRows(deepFreeze(g), g.detail)); const s = strings(L);
    assert.ok(s.includes(repo) && s.includes(prompt), `the whole text is in the layout at ${w}`);
    // plan section 3: the narrow repo heading spans the whole width (390 px at 6.2 px a letter holds 40 letters): cut in the wide box only
    if (w === 1840) assert.ok(s.some((x) => x.endsWith('...') && repo.startsWith(x.slice(0, -3)) && x.length < 40), `repo cut at ${w}`);
    assert.ok(s.some((x) => x.endsWith('...') && prompt.startsWith(x.slice(0, -3)) && x.length < 300), `prompt cut at ${w}`);
  }
  const many = (n) => { const x = chains([{ id: 'M1', ask: { repo: 'm', ticket: 'T-2' }, agents: Array.from({ length: n }, (_, i) => [`m${i}`, 'build']) }]); return F.chainRows(deepFreeze(x), x.detail); };
  assert.equal(many(30).rows[0].cells[4].n, 30); assert.equal(many(120).rows[0].cells[4].n, 120);
  for (const [n, word] of [[30, '30'], [120, '99+']]) {
    const x = chains([{ id: 'M1', ask: { repo: 'm', ticket: 'T-2' }, agents: Array.from({ length: n }, (_, i) => [`m${i}`, 'build']) }]);
    const p = gridPage({ flow: answer(withEdges(x)) }); await p.ready;
    const cell = p.cell('M1|build'); assert.ok(cell, 'the cell is drawn');
    assert.ok(cell.querySelectorAll('.gnum').some((t) => textOf(t) === word), `the number reads ${word}`);
    assert.equal(p.idsOf(cell).length, n);
    if (n === 120) assert.ok([cell, ...walk(cell)].some((e) => titleOf(e).includes('120')), 'the title holds the real number');
    p.a.destroy();
  }
});
