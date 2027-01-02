// ACG-T10 [sev:high] Dev Desk T-0447 (T-0065 rule): a refresh of the grid does not jump.
// Owner words (2026-01-02, verbatim): "take best guess by the context and work uninterrupted"
// §1 the same answer paints nothing: no replaceChildren on the grid layers, the same elements. Mutant: a repaint on each refresh.
// §2 a changed answer keeps the view y and the order of [data-row]; a new chain lands below the old ones of its repo. Mutant: fit on each redraw.
// §3 the focused item keeps the focus (same data key) after the paint. Mutant: focus lost on a repaint.
// §4 the same content under a new round and time keeps the elements, so a press held over the refresh opens; any change in what shows is painted. Mutant: no signature; a signature without the colour; one kept over an open chain.
// §5 the focused item is gone after the paint: the focus goes to the svg, never to the page. Mutant: no fall back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chains, withEdges, answer, gridPage, openChain, byClass, walk, dat, camY } from './helpers/grid.mjs';

const spec = (i, state = 'ended') => ({ id: `m${i}`, ask: { repo: ['alpha', 'beta', 'gamma'][i % 3], ticket: `T-${i}`, label: `prompt ${i}` }, agents: [[`g${i}`, 'plan', { last: 1000 - i }], [`h${i}`, 'build', { state, last: 1000 - i }]] });
const flow = (n, state) => answer(withEdges(chains(Array.from({ length: n }, (_, i) => spec(i, state(i))))));

test('ACG-T10 §1 the same answer paints nothing', async () => {
  const p = gridPage({ flow: flow(12, () => 'ended') }); await p.ready;
  const layers = [p.svg(), p.svg().querySelector('.fcam'), ...byClass(p.svg(), 'ggrid')]; let calls = 0;
  for (const l of layers) { const orig = l.replaceChildren.bind(l); l.replaceChildren = (...k) => { calls++; return orig(...k); }; }
  const before = [...walk(p.svg())];
  await p.refresh(); await p.refresh();
  assert.equal(calls, 0);
  const after = [...walk(p.svg())];
  assert.equal(after.length, before.length); assert.ok(after.every((e, i) => e === before[i]), 'the same elements');
  p.a.destroy();
});

test('ACG-T10 §2 a changed answer keeps the view y and the row order; a new chain goes below the old ones of its repo', async () => {
  const p = gridPage({ flow: flow(24, () => 'ended') }); await p.ready;
  await p.doc.fire(p.svg(), 'wheel', { deltaY: 150 }); await p.refresh();
  const y = camY(p.svg()); assert.ok(y < 0); const rows = p.rowIds();
  await p.refresh(flow(24, (i) => (i === 4 ? 'active' : 'ended')));
  assert.deepEqual(p.rowIds(), rows); assert.equal(camY(p.svg()), y);
  await p.refresh(answer(withEdges(chains([...Array.from({ length: 24 }, (_, i) => spec(i)), { id: 'late', ask: { repo: 'alpha', ticket: 'T-900', label: 'a late one' }, agents: [['gl', 'plan', { last: 1 }]] }]))));
  const now = p.rowIds(); assert.equal(now.length, 25);
  const alpha = rows.filter((id) => Number(id.slice(1)) % 3 === 0);
  const last = alpha.at(-1); assert.equal(now[now.indexOf(last) + 1], 'late', 'below the old chains of alpha');
  assert.deepEqual(now.filter((id) => id !== 'late'), rows); assert.equal(camY(p.svg()), y);
  p.a.destroy();
});

test('ACG-T10 §3 the focused item keeps the focus after the paint', async () => {
  const p = gridPage({ flow: flow(6, () => 'ended') }); await p.ready;
  const cell = p.cell('m2|build'); cell.focus(); assert.equal(p.focused(), cell);
  await p.refresh(flow(6, (i) => (i === 2 ? 'active' : 'ended')));
  const now = p.focused(); assert.ok(now && now.ownerDocument === p.doc, 'something has the focus');
  assert.equal(dat(now, 'cell'), 'm2|build');
  assert.ok(now.classList.contains('active'), 'and it is the new element, drawn from the new answer');
  p.a.destroy();
});

test('ACG-T10 §4 a new round with the same content keeps every element; a held press opens its agent', async () => {
  const p = gridPage({ flow: flow(6, (i) => (i === 1 ? 'active' : 'ended')) }); await p.ready;
  const cell = p.cell('m2|build'); const before = [...walk(p.svg())];
  await p.doc.fire(cell, 'pointerdown', { button: 0, pointerId: 1, clientX: 5, clientY: 5 });
  await p.refresh(flow(6, (i) => (i === 1 ? 'active' : 'ended')));
  const after = [...walk(p.svg())]; assert.equal(after.length, before.length); assert.ok(after.every((x, i) => x === before[i]), 'the same elements');
  await p.doc.fire(p.svg(), 'pointerup', {}); assert.ok(p.svg().contains(cell)); await p.press(cell);
  assert.equal(p.opened.length, 1);
  p.a.destroy();
});

test('ACG-T10 §4 a changed colour, state or block alone is painted; a chain that was open and shut is painted', async () => {
  const p = gridPage({ flow: flow(3, () => 'ended') }); await p.ready;
  const change = async (o) => { const f = flow(3, () => 'ended'); Object.assign(f.nodes.find((n) => n.id === 'h1'), o); await p.refresh(f); return p.cell('m1|build').getAttribute('class'); };
  const plain = p.cell('m1|build').getAttribute('class');
  const seen = [plain, await change({ colour: 'orange' }), await change({ state: 'active' }), await change({ blocked: 'limit' })];
  assert.equal(new Set(seen).size, 4, seen.join(' | ')); assert.equal(await change({}), plain);
  await openChain(p, 'm1'); await p.press(byClass(p.el, 'crumb')[0]);
  assert.deepEqual([p.rowIds().length, p.cells().length], [3, 6]);
  p.a.destroy();
});

test('ACG-T10 §5 the focused item is gone: the focus is on the svg; a focus outside the graph is left alone', async () => {
  const gone = async (p, el) => { const real = p.svg(); el.focus(); await p.refresh(flow(3, () => 'ended')); return [p.doc.activeElement, real]; };
  const p = gridPage({ flow: flow(6, () => 'ended') }); await p.ready;
  const [now, svg] = await gone(p, p.cell('m5|build')); assert.ok(now === svg, 'the grid: the focus is on the svg');
  await p.refresh(flow(6, () => 'ended')); const box = byClass(p.el, 'crumb')[0]; const [same] = await gone(p, box); assert.ok(same === box, 'a control outside keeps it');
  await p.refresh(flow(6, () => 'ended')); await openChain(p, 'm5');
  const [chain] = await gone(p, byClass(p.svg(), 'fnode')[0]); assert.ok(chain === svg, 'an open chain that left the answer: the same');
  p.a.destroy();
});
