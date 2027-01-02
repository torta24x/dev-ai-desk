// ACG-T2 [sev:high] Dev Desk T-0447 (T-0065 rule): the order of the repos and rows of the Activity grid does not jump.
// Owner words (2026-01-02, verbatim): "And if possible, we can have all the repo name as one. So for example, there are 10 chains working on the same repo. It should have one box as repo and then spanning into all 10 chain first prompt and then all the successive messages in front of it."
// §1 first call: newest first, a tie by first appearance, "no repo" last although newest, apart chains of one repo = ONE entry. Mutants: null repo sorted by time; one entry per run of chains.
// §2 a call with repoOrder keeps the order; a new repo goes above "no repo". Mutant: sort on each call.
// §3 a repo that left and came back takes its old slot; rows of a repo keep graph order. Mutant: the memory forgets a repo that left.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chainRows } from '../public/flowpick.js';
import { chains, deepFreeze } from './helpers/grid.mjs';

const C = (id, repo, agentId, last) => ({ id, ask: { repo }, agents: [[agentId, 'build', { last }]] });
const first = () => chains([C('x1', 'X', 'ax1', 500), C('y1', 'Y', 'ay1', 800), C('x2', 'X', 'ax2', 300), C('p1', 'P', 'ap1', 300), C('q1', 'Q', 'aq1', 300), C('n1', null, 'an1', 900)]);
const labels = (r) => r.repos.map((x) => x.label);

test('ACG-T2 §1 first call: newest first, tie by first appearance, no repo last, apart chains make one entry', () => {
  const g = first(); const r = chainRows(deepFreeze(g), g.detail);
  assert.deepEqual(labels(r), ['Y', 'X', 'P', 'Q', 'no repo']);
  assert.deepEqual(r.repos.map((x) => x.rows), [1, 2, 1, 1, 1]);
  assert.deepEqual(r.repos.map((x) => x.newest), [800, 500, 300, 300, 900]);
  assert.deepEqual(r.rows.map((x) => x.id), ['y1', 'x1', 'x2', 'p1', 'q1', 'n1'], 'rows grouped by repo, graph order inside');
});

test('ACG-T2 §2 a second call keeps the order; a new repo lands above no repo', () => {
  const g = first(); const r1 = chainRows(g, g.detail);
  const g2 = chains([C('x1', 'X', 'ax1', 500), C('y1', 'Y', 'ay1', 800), C('x2', 'X', 'ax2', 300), C('p1', 'P', 'ap1', 300), C('q1', 'Q', 'aq1', 3000), C('w1', 'W', 'aw1', 5000), C('n1', null, 'an1', 9000)]);
  const r2 = chainRows(deepFreeze(g2), g2.detail, { repoOrder: r1.repoOrder });
  assert.deepEqual(labels(r2), ['Y', 'X', 'P', 'Q', 'W', 'no repo']);
  assert.deepEqual(r2.rows.map((x) => x.id), ['y1', 'x1', 'x2', 'p1', 'q1', 'w1', 'n1']);
});

test('ACG-T2 §3 a repo that left and came back takes its old slot; a new chain goes below the old ones of its repo', () => {
  const g = first(); const r1 = chainRows(g, g.detail);
  const gone = chains([C('x1', 'X', 'ax1', 500), C('x2', 'X', 'ax2', 300), C('p1', 'P', 'ap1', 300), C('q1', 'Q', 'aq1', 300), C('n1', null, 'an1', 900)]);
  const r2 = chainRows(deepFreeze(gone), gone.detail, { repoOrder: r1.repoOrder });
  assert.deepEqual(labels(r2), ['X', 'P', 'Q', 'no repo']);
  const back = chains([C('q1', 'Q', 'aq1', 300), C('y1', 'Y', 'ay1', 800), C('x1', 'X', 'ax1', 500), C('x3', 'X', 'ax3', 100), C('n1', null, 'an1', 900)]);
  const r3 = chainRows(deepFreeze(back), back.detail, { repoOrder: r2.repoOrder });
  assert.deepEqual(labels(r3), ['Y', 'X', 'Q', 'no repo']);
  assert.deepEqual(r3.rows.map((x) => x.id), ['y1', 'x1', 'x3', 'q1', 'n1']);
});
