// FLW-T78 [sev:high] Dev Desk T-0206: the pure maps of the three Advanced levels (public/chainflow.js).
// Owner words (2026-12-22 08:30, verbatim): "Dev Desk flow switch: Fable-only with timer : not needed , insted lets ahev 3 level
// in advance from current advance to 3rd level with fable only and then deploy"
// §1 SET_FLOWS (the switch may set) and FLOWS (history may hold); fable is readable, not settable.
// §2 L1 = the ADVANCED of before, byte-equal.
// §3 the model and effort of every role at every word, plan r1 and later rounds.
// §4 the ticket tag, the aria tail and the column heads per level; config takes a level in modelExceptions.
// §5 the timer's hours are gone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import * as P from '../public/chainflow.js';
import * as F from '../public/flow.js';
import * as CF from '../src/chain-flow.mjs';
import { applyDefaults, validateConfig } from '../src/config.mjs';

// stageModels('advanced') as printed at 44013e7, before the levels
const L1_BEFORE = '{"plan":"fable","planLater":"fable","rewrite":"opus","check":"fable","context":"opus","build":"opus","test":"sonnet","run":"haiku","review":"opus","final":"opus","rework":"opus"}'; // Δ 2026-12-29 (T-0390, owner: "use more of Sonnet and Haiku, especially for testing")
// the lead's table (plan 2.2), typed by hand: [medium, advanced, advanced2, advanced3, fable]
const WORDS = ['medium', 'advanced', 'advanced2', 'advanced3', 'fable'];
const TABLE = {
  rewrite: ['opus', 'opus', 'opus', 'fable', 'fable'],
  'plan r1': ['fable', 'fable', 'fable', 'fable', 'fable'],
  'plan r2': ['opus', 'fable', 'fable', 'fable', 'fable'],
  check: ['opus', 'fable', 'fable', 'fable', 'fable'],
  context: ['sonnet', 'opus', 'fable', 'fable', 'fable'],
  build: ['sonnet', 'opus', 'opus', 'fable', 'fable'],
  rework: ['sonnet', 'opus', 'opus', 'fable', 'fable'],
  test: ['sonnet', 'sonnet', 'sonnet', 'fable', 'fable'], // Δ 2026-12-29 (T-0390, owner: "use more of Sonnet and Haiku, especially for testing")
  run: ['haiku', 'haiku', 'haiku', 'fable', 'fable'], // Δ 2026-12-29 (T-0390, owner: "use more of Sonnet and Haiku, especially for testing")
  review: ['opus', 'opus', 'fable', 'fable', 'fable'],
  final: ['opus', 'opus', 'fable', 'fable', 'fable'],
};
const roleOf = (row) => { const [role, r] = row.split(' r'); return [role, r ? Number(r) : 1]; };

test('FLW-T78 §1 four words can be set, five can be read', () => {
  assert.deepEqual(P.SET_FLOWS, ['medium', 'advanced', 'advanced2', 'advanced3']);
  assert.deepEqual(P.FLOWS, ['medium', 'advanced', 'advanced2', 'advanced3', 'fable']);
  for (const w of P.SET_FLOWS) { assert.equal(P.canSetFlow(w), true, w); assert.equal(P.isFlow(w), true, w); }
  assert.equal(P.canSetFlow('fable'), false); assert.equal(P.isFlow('fable'), true);
  for (const w of ['advanced1', 'advanced4', 'L2', '', null, undefined]) { assert.equal(P.canSetFlow(w), false, String(w)); assert.equal(P.isFlow(w), false, String(w)); }
  for (const k of ['SET_FLOWS', 'ADVANCED2', 'canSetFlow']) { assert.ok(P[k], k); assert.equal(CF[k], P[k], `src re-exports ${k}`); }
});

test('FLW-T78 §2 level 1 is the advanced of before, byte for byte', () => {
  assert.equal(JSON.stringify(P.stageModels('advanced')), L1_BEFORE);
});

test('FLW-T78 §3 model and effort of every role at every word', () => {
  WORDS.forEach((w, i) => {
    for (const [row, want] of Object.entries(TABLE)) { const [role, round] = roleOf(row); assert.equal(P.expectedModel(w, role, round), want[i], `${w} ${row}`); }
    assert.equal(P.expectedModel(w, 'nonsense'), null, `${w} unknown role`);
  });
  const effort = { medium: ['rewrite', 'build', 'rework'], advanced: ['rewrite'], advanced2: ['rewrite'], advanced3: [], fable: [] };
  for (const w of WORDS) for (const row of Object.keys(TABLE)) {
    const [role] = roleOf(row); assert.equal(P.expectedEffort(w, role), effort[w].includes(role) ? 'medium' : null, `${w} ${role} effort`);
  }
  assert.deepEqual(Object.keys(P.allStageModels()), WORDS, 'the chip gets a map for every word');
});

test('FLW-T78 §4 ticket tag, aria tail, column heads, config exceptions', () => {
  const drawn = (flow) => {
    const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
    F.drawFlow(svg, F.layoutFlow({ nodes: [{ id: 'ask', kind: 'ask', ticket: 'T-9101', label: 'an ask' }, { id: 'ticket', kind: 'ticket', ticket: 'T-9101', label: 'T-9101 a ticket', flow }], edges: [{ from: 'ask', to: 'ticket' }] }), { document: doc });
    const g = svg.querySelectorAll('[data-node]').find((x) => x.dataset.node === 'ticket');
    return [g.querySelectorAll('text')[0].textContent, g.getAttribute('aria-label')];
  };
  const words = { medium: ['MEDIUM', 'medium'], advanced: ['ADVANCED', 'advanced'], advanced2: ['ADVANCED L2', 'advanced L2'], advanced3: ['ADVANCED L3', 'advanced L3'], fable: ['FABLE', 'fable'] };
  for (const [flow, [tag, tail]] of Object.entries(words)) {
    const [top, aria] = drawn(flow);
    assert.equal(top, `TICKET \u00b7 ${tag}`, flow); assert.ok(aria.endsWith(`, ${tail} flow`), `${flow}: ${aria}`);
  }
  const h = P.columnHeads({ nodes: [{ kind: 'ticket', flow: 'advanced2' }] });
  assert.equal(h[2.25], 'PROMPT LOOP: PLAN (FABLE)'); assert.equal(h[2.5], 'CHECK (FABLE)'); assert.equal(h[2.75], 'CONTEXT (FABLE)');
  assert.equal(h.build, 'BUILD (OPUS)'); assert.equal(h[3.4], 'TEST RUN (HAIKU)'); assert.equal(h[3.8], 'FINAL REVIEW (FABLE)'); // Δ 2026-12-29 (T-0390, owner: "use more of Sonnet and Haiku, especially for testing")
  const cfg = (flow) => validateConfig(applyDefaults({ flow: { modelExceptions: [{ flow, role: 'build', tickets: [], models: [] }] } }, { home: '/h' }));
  for (const w of WORDS) assert.equal(cfg(w).flow.modelExceptions[0].flow, w);
  assert.throws(() => cfg('advanced4'), /modelExceptions/);
});

test('FLW-T78 §5 no timer hours left in the maps', () => {
  assert.equal('FABLE_HOURS' in P, false); assert.equal('FABLE_HOURS' in CF, false);
});
