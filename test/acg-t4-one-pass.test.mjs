// ACG-T4 [sev:high] Dev Desk T-0447: chainRows makes ONE pass over the nodes and never reads the edges (400 chains x 11 nodes).
// Owner words (2026-01-02, verbatim): "take best guess by the context and work uninterrupted"
// §1 index reads on the nodes <= 3 x length; edges never touched; no limit in ms (trap 4). Mutant: a find or filter inside the loop (reads grow with length squared).
// §2 the answer is right: 400 rows, 1 ask + 10 agents each, 10 cells used.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chainRows } from '../public/flowpick.js';
import { GRID_STAGES } from '../public/flowpick.js';
import { agent, ask } from './helpers/grid.mjs';

function big() {
  const nodes = []; const detail = {};
  for (let c = 0; c < 400; c++) {
    nodes.push(ask(`a${c}`, { repo: `repo${c % 7}`, ticket: `T-${c}`, label: `prompt ${c}` }));
    for (let k = 0; k < 10; k++) { const id = `g${c}-${k}`; nodes.push(agent(id, GRID_STAGES[k], { repo: `repo${c % 7}` })); detail[id] = { started: c * 100 + k, last: c * 100 + k + 1 }; }
  }
  return { nodes, detail };
}

test('ACG-T4 §1 one pass: reads by index stay within 3 x length, edges are never read', () => {
  const { nodes, detail } = big(); let reads = 0; let edgeReads = 0;
  const watched = new Proxy(nodes, { get(t, k, r) { if (typeof k === 'string' && /^\d+$/.test(k)) reads++; return Reflect.get(t, k, r); } });
  const edges = new Proxy([], { get() { edgeReads++; throw new Error('edges must not be read'); }, has() { edgeReads++; return true; }, ownKeys() { edgeReads++; return []; } });
  const out = chainRows({ nodes: watched, edges, summary: {} }, detail);
  assert.equal(nodes.length, 4400);
  assert.ok(reads <= 3 * nodes.length, `${reads} reads for ${nodes.length} nodes`);
  assert.equal(edgeReads, 0);
  assert.equal(out.rows.length, 400);
});

test('ACG-T4 §2 the big answer is right', () => {
  const { nodes, detail } = big(); const out = chainRows({ nodes, edges: [], summary: {} }, detail);
  assert.ok(out.rows.every((r) => r.cells.filter(Boolean).length === 10 && r.last === 9));
  assert.equal(out.repos.length, 7); assert.equal(out.repos.reduce((n, r) => n + r.rows, 0), 400);
});
