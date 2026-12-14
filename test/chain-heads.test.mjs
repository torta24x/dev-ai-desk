// FLW-T68 [sev:high] Dev Desk T-0126 / T-0094 W3 (r14 team 1): one source for column head words.
// Owner words: T-0126 has none (prompt, verbatim): "Column head words live in chainflow.js ADV/MED, flow.js LOOP_HEAD and more; one source for column heads."
// Related owner words (rewrite step, 2026-12-13, verbatim): "build the prompt rewrite step first with opus medium ... one of the nodes before the planning ... visible in the graph".
// FLW-T68 public/chainflow.js columnHeads(graph) (contract C2): never null; keys 0..4, next, build and the 9 loop columns; no flow ticket = the advanced words; COLUMN_WORDS exported.
// Seams: the exports of public/chainflow.js (pure ES module, no DOM).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as PF from '../public/chainflow.js';

const LOOP_KEYS = ['2.1', '2.25', '2.5', '2.75', '3.2', '3.4', '3.7', '3.8', '3.9'];
const ticket = (flow) => ({ nodes: [{ id: 'ticket:T-0300', kind: 'ticket', flow }] });
const ADVANCED_WORDS = { 2.1: 'REWRITE', 2.25: 'PROMPT LOOP: PLAN (FABLE)', 2.5: 'CHECK (FABLE)', 2.75: 'CONTEXT (OPUS)', 3.2: 'TEST (OPUS, TDD)', 3.4: 'TEST RUN (SONNET)', 3.7: 'REVIEW', 3.8: 'FINAL REVIEW (OPUS)', 3.9: 'DONE', build: 'BUILD (OPUS)' };
const COLUMNS = ['OWNER ASKED', 'TICKET', 'LEAD AGENT', 'HELPER AGENTS (ONE TASK EACH)', 'HANDS OFF TO', 'NEXT'];

test('FLW-T68 columnHeads is never null, holds every key, and falls back to the advanced words', () => {
  assert.equal(typeof PF.columnHeads, 'function', 'columnHeads exported');
  assert.deepEqual(PF.COLUMN_WORDS, COLUMNS, 'COLUMN_WORDS exported, the six column words in order');
  const want = ['0', '1', '2', '3', '4', 'next', 'build', ...LOOP_KEYS].sort();
  for (const [name, g] of [['no graph', undefined], ['null', null], ['no nodes', { nodes: [] }], ['no flow ticket', { nodes: [{ kind: 'ticket' }, { kind: 'agent' }] }],
    ['medium', ticket('medium')], ['advanced', ticket('advanced')], ['both', { nodes: [{ kind: 'ticket', flow: 'medium' }, { kind: 'ticket', flow: 'advanced' }] }]]) {
    const h = PF.columnHeads(g);
    assert.ok(h && typeof h === 'object', `${name}: never null`);
    assert.deepEqual(Object.keys(h).sort(), want, `${name}: keys`);
    COLUMNS.forEach((w, i) => assert.equal(h[i < 5 ? i : 'next'], w, `${name}: column word ${w}`));
  }
  for (const g of [undefined, { nodes: [] }, { nodes: [{ kind: 'ticket' }] }]) {
    const h = PF.columnHeads(g);
    for (const [k, w] of Object.entries(ADVANCED_WORDS)) assert.equal(h[k], w, `no flow ticket: ${k} is the advanced word`);
  }
  assert.equal(PF.columnHeads(ticket('medium'))[3.2], 'TEST (SONNET, TDD)', 'a medium ticket gets the medium words');
});
