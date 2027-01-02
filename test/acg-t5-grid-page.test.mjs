// ACG-T5 [sev:high] Dev Desk T-0447: the Activity page draws "All chains" as a grid (public/activity.js + flow.js in the fake page).
// Owner words (2026-01-02, verbatim): "In the dev desk, we have the activity. In activity, the start is owner as, right? Rather than owner as, it should be the repo. Name, right, in a very short box. A repo name and then the following content. And if possible, we can have all the repo name as one. So for example, there are 10 chains working on the same repo. It should have one box as repo and then spanning into all 10 chain first prompt and then all the successive messages in front of it."
// Owner words (line 2, verbatim): "let's make the stages ... more columnar kind of a setup. Where the first is the repo and the second is the first ... if there is no agent or have worked on it, then it will pass on directly to the next one."
// §1 the 12 heads in order; no "OWNER ASKED"; no [data-node]; no .k-group. Mutant: the old boxes still drawn.
// §2 one repo box over 10 chains: height 10 x 44 - 6, count "10"; "no prompt found". Mutant: a box per row.
// §3 an empty cell has no element and ONE path.gline passes the row. Mutant: an empty cell drawn.
// §4 R3 the head background rect first in .gheads. Mutant: no background rect.
// §5 R5 aria-labels of cell, prompt, repo box, svg. Mutant: a cell label with no ticket.
// §6 an answer with no detail (a view user) draws, with no new request. Mutant: detail read without a guard.
// §6 a lead and a helper item say running and blocked by a mark and in words; more leads: the running one and + n. Mutants: the first lead shown; no mark.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { worked, chains, withEdges, answer, gridPage, byTest, byData, byClass, dat, textOf, all } from './helpers/grid.mjs';

const HEADS = ['REPO', 'FIRST PROMPT', 'REWRITE', 'PLAN', 'CHECK', 'CONTEXT', 'BUILD', 'TEST', 'RUN', 'REVIEW', 'FINAL', 'REWORK'];
const workedPage = () => { const w = worked(); return gridPage({ flow: answer(withEdges(w)) }); };

test('ACG-T5 §1 the 12 heads in order; no OWNER ASKED, no [data-node], no group card', async () => {
  const p = await workedPage(); await p.ready;
  assert.deepEqual(p.heads(), HEADS);
  assert.ok(!/OWNER ASKED/i.test(textOf(p.el)));
  assert.equal(byData(p.el, 'node').length, 0);
  assert.equal(byClass(p.el, 'k-group').length, 0);
  assert.deepEqual(p.rowIds(), ['A1', 'A4', 'A2', 'A3']);
  p.a.destroy();
});

test('ACG-T5 §2 one repo box over 10 chains, height 10 x 44 - 6, count 10; an empty prompt says no prompt found', async () => {
  const g = chains([...Array.from({ length: 10 }, (_, i) => ({ id: `k${i}`, ask: { repo: 'one-repo', ticket: `T-${i}`, label: i === 3 ? '' : `prompt ${i}` }, agents: [[`ka${i}`, 'build']] })),
    { id: 'solo', ask: { repo: 'other', ticket: 'T-77', label: 'alone' }, agents: [['sa', 'plan']] }]);
  const p = gridPage({ flow: answer(withEdges(g)) }); await p.ready;
  const boxes = p.repoBoxes(); assert.equal(boxes.length, 2, 'one box for each repo, never one for each row');
  const big = boxes.find((b) => dat(b, 'repo') === 'one-repo');
  assert.equal(textOf(byTest(big, 'grid-repo-count')[0]), '10');
  assert.equal(byClass(big, 'grbox')[0].getAttribute('height'), String(10 * 44 - 6));
  const small = boxes.find((b) => dat(b, 'repo') === 'other');
  assert.equal(textOf(byTest(small, 'grid-repo-count')[0]), '1'); assert.equal(byClass(small, 'grbox')[0].getAttribute('height'), '38');
  assert.ok(textOf(p.prompt('k3')).includes('no prompt found'));
  assert.ok(!all(p.el, (e) => e.classList.contains('gp1') && textOf(e) === '').length, 'no empty prompt cell');
  p.a.destroy();
});

test('ACG-T5 §3 a cell with no agent has no element; one path.gline passes the row', async () => {
  const g = chains([{ id: 'E1', ask: { repo: 'r', ticket: 'T-3', label: 'gap' }, agents: [['e1', 'build'], ['e2', 'review']] }]);
  const p = gridPage({ flow: answer(withEdges(g)) }); await p.ready;
  assert.deepEqual(p.cells().map((c) => dat(c, 'cell')), ['E1|build', 'E1|review']);
  const lines = byClass(p.svg(), 'gline'); assert.equal(lines.length, 1); assert.equal(lines[0].tagName, 'path');
  p.a.destroy();
});

test('ACG-T5 §4 R3 the head row starts with a background rect', async () => {
  const p = await workedPage(); await p.ready;
  const heads = byClass(p.svg(), 'gheads')[0];
  const bg = heads.children[0]; assert.ok(bg.classList.contains('gheadbg')); assert.equal(bg.tagName, 'rect');
  assert.deepEqual([bg.getAttribute('x'), bg.getAttribute('y'), bg.getAttribute('height')], ['0', '0', '44']);
  // plan 4 / check R3: fill var(--stage); the painter writes it as style="fill:var(--stage)" (flow.js 1059), so read the style or the attribute
  assert.match(`${bg.getAttribute('fill') ?? ''} ${bg.getAttribute('style') ?? ''}`, /var\(--stage\)/);
  p.a.destroy();
});

test('ACG-T5 §5 R5 aria-labels name the chain and the state', async () => {
  const p = await workedPage(); await p.ready;
  const lab = (e) => e.getAttribute('aria-label');
  assert.match(lab(p.cell('A1|build')), /^BUILD, 1 agents?, T-0419, AG_ERP$/);
  assert.match(lab(p.cell('A1|plan')), /^PLAN, 2 agents, T-0419, AG_ERP$/);
  assert.match(lab(p.cell('A1|check')), /^CHECK, 1 agents?, running, T-0419, AG_ERP$/);
  assert.match(lab(p.cell('A2|rewrite')), /^REWRITE, 1 agents?, T-0437, dev-desk$/);
  assert.equal(lab(p.prompt('A1')), 'Open chain T-0419: Make the site demo');
  assert.equal(lab(p.prompt('A3')), 'Open chain no ticket: Move the kit');
  const box = p.repoBoxes().find((b) => dat(b, 'repo') === 'AG_ERP'); assert.equal(box.getAttribute('role'), 'img'); assert.equal(lab(box), 'Repo AG_ERP, 2 chains');
  assert.equal(lab(p.svg()), 'Activity grid, 4 chains in 3 repos');
  const nt = chains([{ id: 'N1', ask: { repo: null, label: 'no ticket chain' }, agents: [['n1', 'plan']] }]);
  const q = gridPage({ flow: answer(withEdges(nt)) }); await q.ready;
  assert.match(q.cell('N1|plan').getAttribute('aria-label'), /^PLAN, 1 agents?, no ticket, no repo$/);
  p.a.destroy(); q.a.destroy();
});

test('ACG-T5 §6 an answer with no detail draws, and asks for nothing more than today', async () => {
  const w = worked(); delete w.detail;
  const p = gridPage({ flow: answer(withEdges(w)) }); await p.ready;
  assert.deepEqual(p.rowIds(), ['A1', 'A4', 'A2', 'A3']);
  assert.equal(p.cells().length, 5);
  assert.ok(p.asked.every((a) => a.startsWith('/api/flow')), p.asked.join());
  assert.equal(p.asked.filter((a) => a.startsWith('/api/flow/agents/')).length, 0);
  p.a.destroy();
});

test('ACG-T5 §6 running and blocked on the lead and on the helpers: a mark and the words; more leads say + n', async () => {
  const g = chains([{ id: 'D', ask: { repo: 'x', ticket: 'T-4', label: 'two leads' }, agents: [['La', null, { kind: 'lead' }], ['Lb', null, { kind: 'lead', state: 'active', blocked: 'limit' }], ['h1', null, { state: 'active' }], ['h2', null, { blocked: 'limit' }]] },
    { id: 'E', ask: { repo: 'x', ticket: 'T-5', label: 'quiet' }, agents: [['Lc', null, { kind: 'lead' }], ['h3', null]] }]);
  for (const w of [1000, 390]) {
    const p = gridPage({ flow: answer(withEdges(g)) }); p.svg().getBoundingClientRect = () => ({ width: w, height: 460, left: 0, top: 0 }); await p.ready; await p.refresh(answer(withEdges(g)));
    const item = (row, c) => byClass(byData(p.el, 'row', row)[0], c)[0]; const marks = (x) => [byClass(x, 'glive').length, x.classList.contains('blocked')];
    const lead = item('D', 'gleadbox'), help = item('D', 'gextrabox');
    assert.equal(dat(lead, 'agent'), 'Lb'); assert.match(textOf(byClass(lead, 'glead')[0]), /^Lb agent \+ 1$/);
    assert.deepEqual(marks(lead), [1, true]); assert.deepEqual(marks(help), [1, true]);
    assert.equal(lead.getAttribute('aria-label'), 'Lead Lb agent, running, blocked, 1 more lead, T-4, x');
    assert.equal(help.getAttribute('aria-label'), '2 helpers, running, blocked, T-4, x');
    const lead2 = item('E', 'gleadbox'), help2 = item('E', 'gextrabox');
    assert.deepEqual([marks(lead2), marks(help2)], [[0, false], [0, false]]); assert.equal(textOf(byClass(lead2, 'glead')[0]), 'Lc agent');
    assert.deepEqual([lead2, help2].map((x) => x.getAttribute('aria-label')), ['Lead Lc agent, T-5, x', '1 helper, T-5, x']);
    p.a.destroy();
  }
});
