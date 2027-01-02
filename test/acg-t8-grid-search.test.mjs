// ACG-T8 [sev:high] Dev Desk T-0447: search in the grid: the place that holds a match is lit, the rest dim, "n of m" counts places.
// Owner words (2026-01-02, verbatim): "let's make the stages ... more columnar kind of a setup. Where the first is the repo and the second is the first ... if there is no agent or have worked on it, then it will pass on directly to the next one."
// §1 the matched cell has .match, every other item .dim, heads and repo boxes neither; a match in no cell lights the prompt. Mutant: dim on heads.
// §2 3 matches in 2 places read "1 of 2"; Enter moves the focus to the next place and wraps. Mutant: m = matches.length.
// §3 R6 a press on a cell while a search is on does not move the view. Mutant: the pick resets the view (focus key of another kind).
// A "previous" control does not exist in the page (only Enter = next); the plan names none: see the report.
// §4 in one open chain n of m counts the boxes of that chain (also a folded one), not of the whole answer. Mutant: m = matches.length.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { worked, chains, withEdges, answer, gridPage, openChain, byClass, byData, dat, camY } from './helpers/grid.mjs';

const marked = (p, c) => byClass(p.svg(), c).map((e) => dat(e, 'cell') ?? dat(e, 'open') ?? dat(e, 'agent') ?? dat(e, 'repo') ?? e.getAttribute('class')).sort();

test('ACG-T8 §1 the matched cell is lit, every other item dim, heads and repo boxes neither', async () => {
  const p = gridPage({ flow: answer(withEdges(worked())), }); p.ref.matches = ['b1']; await p.ready;
  await p.search('build');
  assert.deepEqual(marked(p, 'match'), ['A1|build']);
  const lit = new Set(['A1|build']);
  const items = [...p.cells(), ...p.prompts(), ...byData(p.svg(), 'agent').filter((e) => dat(e, 'agent') === 'L3')];
  for (const it of items) assert.equal(it.classList.contains('dim'), !lit.has(dat(it, 'cell')), `dim on ${dat(it, 'cell') ?? dat(it, 'open') ?? dat(it, 'agent')}`);
  for (const e of [...byData(p.svg(), 'repo'), ...p.repoBoxes(), ...byClass(p.svg(), 'ghead')]) { assert.ok(!e.classList.contains('dim') && !e.classList.contains('match')); }
  p.ref.matches = ['h9']; await p.search('side');
  // builder's accepted deviation (lead, 01-02): the lit "+ helpers" item and the prompt of its row are lit, as ONE place
  assert.deepEqual(marked(p, 'match'), ['A1', 'A1|extra'], 'a helper in no cell lights its item and the prompt of its row');
  assert.equal(p.found(), '1 of 1');
  p.a.destroy();
});

test('ACG-T8 §2 n of m counts the lit places; Enter moves the focus and wraps', async () => {
  const p = gridPage({ flow: answer(withEdges(worked())) }); p.ref.matches = ['p1', 'p2', 'b1']; await p.ready;
  const box = await p.search('demo');
  assert.equal(p.found(), '1 of 2', '3 matches sit in 2 places');
  await p.key(box, 'Enter'); assert.equal(p.found(), '2 of 2');
  assert.deepEqual(marked(p, 'focus'), ['A1|build']);
  await p.key(box, 'Enter'); assert.equal(p.found(), '1 of 2');
  assert.deepEqual(marked(p, 'focus'), ['A1|plan']);
  p.a.destroy();
});

test('ACG-T8 §3 R6 a press on a cell while a search is on keeps the view', async () => {
  const many = chains(Array.from({ length: 24 }, (_, i) => ({ id: `m${i}`, ask: { repo: 'm', ticket: `T-${i}`, label: `prompt ${i}` }, agents: [[`g${i}`, 'build'], [`h${i}`, 'test']] })));
  const p = gridPage({ flow: answer(withEdges(many)) }); p.ref.matches = ['g20', 'g3']; await p.ready;
  await p.search('prompt');
  await p.doc.fire(p.svg(), 'wheel', { deltaY: 120 }); await p.refresh();
  const y = camY(p.svg()); assert.ok(y < 0, `the grid scrolled (y ${y})`);
  await p.press(p.cell('m3|test'));
  assert.equal(camY(p.svg()), y, 'a pick keeps the view');
  assert.equal(p.found().endsWith('of 2'), true);
  p.a.destroy();
});

test('ACG-T8 §4 in an open chain the count and Enter stay in that chain', async () => {
  const g = chains([{ id: 'ask:T-1', ask: { ticket: 'T-1', repo: 'a' }, agents: [['p1', 'plan']] }, { id: 'ask:T-2', ask: { ticket: 'T-2', repo: 'a' }, agents: [['p2', 'plan'], ['b2', 'build']] }]);
  const p = gridPage({ flow: answer(withEdges(g)) }); p.ref.matches = ['p2', 'p1', 'b2']; await p.ready;
  const box = await p.search('x'); assert.equal(p.found(), '1 of 3');
  await openChain(p, 'ask:T-1'); assert.equal(p.found(), '1 of 1');
  await p.key(box, 'Enter'); assert.equal(p.found(), '1 of 1'); assert.deepEqual(byClass(p.svg(), 'focus').map((n) => dat(n, 'node')), ['p1']);
  await p.press(byClass(p.el, 'crumb')[0]); await openChain(p, 'ask:T-2'); assert.equal(p.found(), '1 of 2');
  p.ref.matches = ['p1']; await p.search('y'); assert.equal(p.found(), 'No match'); assert.equal(byClass(p.svg(), 'focus').length, 0);
  p.a.destroy();
});

test('ACG-T8 §4 a match in a folded run of the open chain counts', async () => {
  const g = chains([{ id: 'ask:T-1', ask: { ticket: 'T-1', repo: 'a' }, agents: [['h1', null], ['h2', null], ['h3', null], ['r1', null, { state: 'active' }]] }]);
  const p = gridPage({ flow: answer(withEdges(g)) }); p.ref.matches = ['h2', 'r1']; await p.ready;
  await openChain(p, 'ask:T-1'); assert.ok(!byData(p.svg(), 'node', 'h2').length, 'h2 is folded away');
  await p.search('x'); assert.equal(p.found(), '1 of 2');
  p.a.destroy();
});
