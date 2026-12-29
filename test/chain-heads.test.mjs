// FLW-T65 FLW-T66 FLW-T67 FLW-T68 FLW-T69 FLW-T70 FLW-T71 [sev:high] Dev Desk T-0126 / T-0094 W3 (r14 team 1): one source for column head words.
// Owner words: T-0126 has none (prompt, verbatim): "Column head words live in chainflow.js ADV/MED, flow.js LOOP_HEAD and more; one source for column heads."
// Related owner words (rewrite step, 2026-12-13, verbatim): "build the prompt rewrite step first with opus medium ... one of the nodes before the planning ... visible in the graph".
// FLW-T65 head words live in one table in public/chainflow.js; flow.js keeps no head map (its part stays red until W1 item 3 lands).
// FLW-T66 every head model suffix equals expectedModel(flow, role) (plan: round 1 and round 2).
// FLW-T67 exact strings: advanced, medium and both head sets equal live-1214's ADV, MED, BOTH.
// FLW-T68 public/chainflow.js columnHeads(graph) (contract C2): never null; keys 0..4, next, build and the 9 loop columns; no flow ticket = the advanced words; COLUMN_WORDS exported.
// FLW-T69 loopHeads: null for no nodes and no flow ticket; else the loop part of columnHeads.
// FLW-T70 src/chain-flow.mjs ADVANCED, MEDIUM, PRE_STEPS are the same objects as public/chainflow.js exports.
// FLW-T71 public/chainflow.js has no import, no node: and no document.
// Seams: the exports of public/chainflow.js (pure ES module, no DOM).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as PF from '../public/chainflow.js';
import * as CF from '../src/chain-flow.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = (f) => readFileSync(join(ROOT, 'public', f), 'utf8');

const LOOP_KEYS = ['2.1', '2.25', '2.5', '2.75', '3.2', '3.4', '3.7', '3.8', '3.9'];
const ticket = (flow) => ({ nodes: [{ id: 'ticket:T-0300', kind: 'ticket', flow }] });
const ADVANCED_WORDS = { 2.1: 'REWRITE', 2.25: 'PROMPT LOOP: PLAN (FABLE)', 2.5: 'CHECK (FABLE)', 2.75: 'CONTEXT (OPUS)', 3.2: 'TEST (SONNET, TDD)', 3.4: 'TEST RUN (HAIKU)', 3.7: 'REVIEW', 3.8: 'FINAL REVIEW (OPUS)', 3.9: 'DONE', build: 'BUILD (OPUS)' }; // Δ 2026-12-29 (T-0390, owner: "use more of Sonnet and Haiku, especially for testing")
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

const MEDIUM_WORDS = { 2.1: 'REWRITE', 2.25: 'PROMPT LOOP: PLAN (FABLE R1, THEN OPUS)', 2.5: 'CHECK (OPUS)', 2.75: 'CONTEXT (SONNET)', 3.2: 'TEST (SONNET, TDD)', 3.4: 'TEST RUN (HAIKU)', 3.7: 'REVIEW', 3.8: 'FINAL REVIEW (OPUS)', 3.9: 'DONE', build: 'BUILD (SONNET)' };
const BOTH_WORDS = { 2.1: 'REWRITE', 2.25: 'PROMPT LOOP: PLAN', 2.5: 'CHECK', 2.75: 'CONTEXT', 3.2: 'TEST (TDD)', 3.4: 'TEST RUN', 3.7: 'REVIEW', 3.8: 'FINAL REVIEW', 3.9: 'DONE', build: 'BUILD' };
const both = { nodes: [{ kind: 'ticket', flow: 'medium' }, { kind: 'ticket', flow: 'advanced' }] };
const noCode = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|\s)\/\/.*$/, '')).join('\n');
const count = (src, word) => (src.match(new RegExp(`(['"\`])${word.replace(/[()]/g, '\\$&')}\\1`, 'g')) ?? []).length;

test('FLW-T65 head words are in one table in public/chainflow.js and nowhere else in public', () => {
  const chain = pub('chainflow.js');
  const words = ['REWRITE', 'PROMPT LOOP: PLAN', 'CHECK', 'CONTEXT', 'BUILD', 'TEST', 'TEST RUN', 'REVIEW', 'FINAL REVIEW', 'DONE'];
  for (const w of words) assert.equal(count(noCode(chain), w), 1, `${w}: one literal in chainflow.js`);
  for (const w of PF.COLUMN_WORDS ?? []) assert.equal(count(noCode(chain), w), 1, `${w}: one literal in chainflow.js`);
  assert.ok((PF.COLUMN_WORDS ?? []).length === 6, 'COLUMN_WORDS has the 6 words');
  for (const bad of [/\bADV\b/, /\bMED\b/, /\bBOTH\b/, /BUILD \(OPUS\)/]) assert.equal(bad.test(noCode(chain)), false, `chainflow.js: ${bad}`);
  const flow = noCode(pub('flow.js'));
  assert.equal(/\bLOOP_HEAD\b/.test(flow), false, 'flow.js: no LOOP_HEAD');
  assert.equal(flow.includes('BUILD (OPUS)'), false, 'flow.js: no BUILD (OPUS)');
  for (const w of ['OWNER ASKED', 'TICKET', 'LEAD AGENT', 'HELPER AGENTS (ONE TASK EACH)', 'HANDS OFF TO', 'NEXT']) assert.equal(count(flow, w), 0, `flow.js: no ${w} literal`);
  for (const f of readdirSync(join(ROOT, 'public')).filter((x) => x.endsWith('.js') && x !== 'chainflow.js' && x !== 'flow.js')) {
    const src = noCode(pub(f));
    for (const w of words.filter((x) => x !== 'REWRITE' && x !== 'DONE')) assert.equal(count(src, w), 0, `${f}: no ${w} head literal`);
  }
});

test('FLW-T66 every head model suffix equals expectedModel(flow, role), plan for round 1 and round 2', () => {
  const roleOf = { 2.25: 'plan', 2.5: 'check', 2.75: 'context', 3.2: 'test', 3.4: 'run', 3.8: 'final', build: 'build' };
  for (const flow of ['medium', 'advanced']) {
    const h = PF.loopHeads(ticket(flow));
    for (const [k, role] of Object.entries(roleOf)) {
      if (role === 'plan') {
        const r1 = CF.expectedModel(flow, 'plan', 1).toUpperCase(), r2 = CF.expectedModel(flow, 'plan', 2).toUpperCase();
        assert.ok(h[k].includes(`(${r1}`), `${flow} plan round 1 ${r1}: ${h[k]}`);
        assert.equal(h[k].includes(`THEN ${r2})`), r1 !== r2, `${flow} plan round 2 ${r2}: ${h[k]}`);
        continue;
      }
      const model = /\((\w+)/.exec(h[k])?.[1];
      assert.equal(model, CF.expectedModel(flow, role).toUpperCase(), `${flow} ${role}: ${h[k]}`);
    }
    for (const k of ['2.1', '3.7', '3.9']) assert.equal(h[k].includes('('), false, `${flow} ${k} carries no model`);
  }
});

test('FLW-T67 head strings equal live-1214 ADV, MED and BOTH, exactly', () => {
  assert.deepEqual({ ...PF.loopHeads(ticket('advanced')) }, ADVANCED_WORDS);
  assert.deepEqual({ ...PF.loopHeads(ticket('medium')) }, MEDIUM_WORDS);
  assert.deepEqual({ ...PF.loopHeads(both) }, BOTH_WORDS);
});

test('FLW-T69 loopHeads: null with no flow ticket; else the loop part of columnHeads', () => {
  for (const g of [undefined, null, { nodes: [] }, { nodes: [{ kind: 'ticket' }, { kind: 'agent', flow: 'medium' }] }]) assert.equal(PF.loopHeads(g), null);
  for (const g of [ticket('medium'), ticket('advanced'), both]) {
    const h = PF.loopHeads(g);
    assert.deepEqual(Object.keys(h).sort(), ['build', ...LOOP_KEYS].sort());
    if (typeof PF.columnHeads === 'function') { const c = PF.columnHeads(g); for (const k of Object.keys(h)) assert.equal(c[k], h[k], `columnHeads ${k}`); }
  }
});

test('FLW-T70 src/chain-flow.mjs and public/chainflow.js share one set of stage-model tables', () => {
  for (const n of ['ADVANCED', 'MEDIUM', 'PRE_STEPS']) { assert.ok(PF[n], `${n} exported by chainflow.js`); assert.equal(CF[n], PF[n], `${n} is the same object`); }
  assert.equal(typeof PF.expectedModel, 'function');
  for (const f of ['medium', 'advanced']) for (const r of ['plan', 'check', 'context', 'build', 'test', 'run', 'review', 'final', 'rework', 'rewrite']) for (const n of [1, 2]) assert.equal(PF.expectedModel(f, r, n), CF.expectedModel(f, r, n), `${f} ${r} ${n}`);
});

test('FLW-T71 public/chainflow.js imports nothing and touches no node: or document', () => {
  const code = noCode(pub('chainflow.js'));
  assert.equal(/^\s*import\b/m.test(code), false, 'no import statement');
  assert.equal(/\bimport\s*\(/.test(code), false, 'no dynamic import');
  assert.equal(code.includes('node:'), false, 'no node: specifier');
  assert.equal(/\bdocument\b/.test(code), false, 'no document');
});
