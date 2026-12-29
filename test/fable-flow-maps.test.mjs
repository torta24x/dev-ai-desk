// FLW-T72 [sev:high] Dev Desk T-0172: the third chain flow "fable" in the pure maps (public/chainflow.js).
// Owner words (2026-12-21 21:20, verbatim): "6 hours, everything will be running via Fable only. Every testing, development,
// prompting, everything will be Fable only. Make this as a setting in dev desk in front of advanced, and deploy it for all changes.
// Again, after 6 hours, we will go back to advanced mode."
// Δ 2026-12-22 (T-0206): FLOWS grows to five words, FABLE_HOURS is gone (FLW-T78). Owner: "Fable-only with timer : not needed , insted lets ahev 3 level in advance from current advance to 3rd level with fable only".
// §1 FLOWS has fable; FABLE = the 9 roles, all fable.
// §2 expectedModel fable for every role incl. rewrite; expectedEffort null; unknown flow still advanced; unknown role null.
// §3 stageModels: fable all fable; medium and advanced byte-equal to main ab40417; allStageModels keyed by FLOWS.
// §4 heads for a fable ticket; kindWord TICKET · FABLE; config accepts a fable model exception.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../public/chainflow.js';
import * as CF from '../src/chain-flow.mjs';
import { applyDefaults, validateConfig } from '../src/config.mjs';

const ROLES = ['plan', 'check', 'context', 'build', 'test', 'review', 'run', 'final', 'rework'];
// copied from main ab40417 (stageModels output, key order kept)
const MEDIUM_MAIN = '{"plan":"fable","planLater":"opus","rewrite":"opus","check":"opus","context":"sonnet","build":"sonnet","test":"sonnet","run":"haiku","review":"opus","final":"opus","rework":"sonnet"}';
const ADVANCED_MAIN = '{"plan":"fable","planLater":"fable","rewrite":"opus","check":"fable","context":"opus","build":"opus","test":"sonnet","run":"haiku","review":"opus","final":"opus","rework":"opus"}'; // Δ 2026-12-29 (T-0390, owner: "use more of Sonnet and Haiku, especially for testing")

test('FLW-T72 §1 FLOWS, FABLE; src re-exports them', () => {
  assert.deepEqual(P.FLOWS, ['medium', 'advanced', 'advanced2', 'advanced3', 'fable']); // Δ 2026-12-22 (T-0206)
  assert.equal(P.isFlow('fable'), true); assert.equal(P.isFlow('fast'), false);
  assert.deepEqual(Object.keys(P.FABLE).sort(), [...ROLES].sort());
  for (const r of ROLES) assert.equal(P.FABLE[r], 'fable', r);
  assert.equal('rewrite' in P.FABLE, false, 'FABLE has the 9 role keys only');
  assert.equal(CF.FABLE, P.FABLE); assert.equal(CF.allStageModels, P.allStageModels);
  assert.deepEqual(P.PRE_STEPS, { rewrite: { model: 'opus', effort: 'medium' } }, 'PRE_STEPS unchanged');
});

test('FLW-T72 §2 expectedModel and expectedEffort for fable', () => {
  for (const r of ROLES) for (const round of [1, 2, 5, null]) assert.equal(P.expectedModel('fable', r, round), 'fable', `${r} r${round}`);
  assert.equal(P.expectedModel('fable', 'rewrite'), 'fable', 'rewrite on fable in the fable flow');
  assert.equal(P.expectedModel('fable', 'nonsense'), null);
  assert.equal(P.expectedModel('medium', 'rewrite'), 'opus'); assert.equal(P.expectedModel('advanced', 'rewrite'), 'opus');
  assert.equal(P.expectedModel('fast', 'build'), 'opus', 'unknown flow still advanced');
  for (const r of [...ROLES, 'rewrite']) assert.equal(P.expectedEffort('fable', r), null, `${r} no effort`);
  assert.equal(P.expectedEffort('medium', 'rewrite'), 'medium'); assert.equal(P.expectedEffort('advanced', 'rewrite'), 'medium');
  assert.equal(P.expectedEffort('medium', 'build'), 'medium');
});

test('FLW-T72 §3 stageModels and allStageModels', () => {
  const f = P.stageModels('fable');
  assert.equal(Object.keys(f).length, 11);
  for (const [k, v] of Object.entries(f)) assert.equal(v, 'fable', k);
  assert.equal(JSON.stringify(P.stageModels('medium')), MEDIUM_MAIN);
  assert.equal(JSON.stringify(P.stageModels('advanced')), ADVANCED_MAIN);
  const all = P.allStageModels();
  assert.deepEqual(Object.keys(all), ['medium', 'advanced', 'advanced2', 'advanced3', 'fable']); // Δ 2026-12-22 (T-0206)
  for (const w of P.FLOWS) assert.deepEqual(all[w], P.stageModels(w), w);
});

test('FLW-T72 §4 heads and kind word for a fable ticket; config accepts fable', () => {
  const g = { nodes: [{ kind: 'ticket', flow: 'fable' }] };
  const h = P.columnHeads(g);
  assert.equal(h[2.25], 'PROMPT LOOP: PLAN (FABLE)');
  assert.equal(h[2.5], 'CHECK (FABLE)');
  assert.equal(h[3.2], 'TEST (FABLE, TDD)');
  assert.equal(h.build, 'BUILD (FABLE)');
  assert.equal(h[3.4], 'TEST RUN (FABLE)');
  assert.equal(P.kindWord({ kind: 'ticket', flow: 'fable' }, 'ticket'), 'TICKET · FABLE');
  const ok = validateConfig(applyDefaults({ flow: { modelExceptions: [{ flow: 'fable', role: 'build', tickets: [], models: [] }] } }, { home: '/h' }));
  assert.equal(ok.flow.modelExceptions[0].flow, 'fable');
  assert.throws(() => validateConfig(applyDefaults({ flow: { modelExceptions: [{ flow: 'fast', role: 'build', tickets: [], models: [] }] } }, { home: '/h' })),
    /be medium, advanced, advanced2, advanced3 or fable/);
});
