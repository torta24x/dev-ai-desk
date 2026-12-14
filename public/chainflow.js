// T-0119: pure helpers for the medium / advanced chain-flow words on the Flow graph. No DOM, no imports.
export const COLOUR_CLASS = { orange: 'm-fable', green: 'm-opus', blue: 'm-other', purple: 'm-haiku' };
export const DEFAULT_LEGEND = [{ colour: 'orange', models: ['fable'] }, { colour: 'green', models: ['opus'] }, { colour: 'blue', models: ['sonnet'] }, { colour: 'purple', models: ['haiku'] }];
// Δ 2026-12-15 (T-0126): the stage-model tables live here (src/chain-flow.mjs re-exports them): one source for flows, models and head words
export const FLOWS = ['medium', 'advanced'];
export const ADVANCED = { plan: 'fable', check: 'fable', context: 'opus', build: 'opus', test: 'opus', review: 'opus', run: 'sonnet', final: 'opus', rework: 'opus' };
export const MEDIUM = { plan: 'opus', check: 'opus', context: 'sonnet', build: 'sonnet', test: 'sonnet', review: 'opus', run: 'haiku', final: 'opus', rework: 'sonnet' };
export const MEDIUM_EFFORT = { build: 'medium', rework: 'medium' };
export const PRE_STEPS = { rewrite: { model: 'opus', effort: 'medium' } };
export const isFlow = (f) => FLOWS.includes(f);
export function expectedModel(flow, role, round = 1) {
  if (role in PRE_STEPS) return PRE_STEPS[role].model;
  const map = flow === 'medium' ? MEDIUM : ADVANCED;
  if (!(role in map)) return null;
  if (role === 'plan' && (round == null || round <= 1)) return 'fable';
  return map[role];
}
export const expectedEffort = (flow, role) => PRE_STEPS[role]?.effort ?? (flow === 'medium' ? (MEDIUM_EFFORT[role] ?? null) : null);
export function stageModels(flow) {
  const out = { plan: 'fable', planLater: expectedModel(flow, 'plan', 2), rewrite: expectedModel(flow, 'rewrite') };
  for (const r of ['check', 'context', 'build', 'test', 'run', 'review', 'final', 'rework']) out[r] = expectedModel(flow, r, 1);
  return out;
}
export function kindWord(n, base) { const b = String(base).toUpperCase(); return n?.kind === 'ticket' && isFlow(n.flow) ? `${b} · ${n.flow.toUpperCase()}` : b; }
export const mismatchWord = (n) => n?.mismatch?.expected ? `WANTS ${String(n.mismatch.expected).toUpperCase()}` : null;
export const mismatchLabel = (n) => n?.mismatch?.expected ? `, wrong model: expected ${n.mismatch.expected}, got ${n.mismatch.got}` : '';
export const stageModelWord = (n, fallback) => n?.expect ? String(n.expect).toUpperCase() : fallback;
export const sigOf = (n) => [n.flow ?? null, n.mismatch?.expected ?? null, n.mismatch?.got ?? null, n.expect ?? null];
export function bottomWord(role, n, room) { const w = mismatchWord(n); if (!w) return role; const s = `${role} ${w}`; return s.length <= room ? s : w; }
// Δ 2026-12-15 (T-0126): the one head-word table; the model suffix is computed from stageModels, never typed
const HEAD_WORDS = { rewrite: 'REWRITE', plan: 'PROMPT LOOP: PLAN', check: 'CHECK', context: 'CONTEXT', build: 'BUILD', test: 'TEST', run: 'TEST RUN', review: 'REVIEW', final: 'FINAL REVIEW', done: 'DONE' };
const up = (m) => String(m).toUpperCase();
function headsFor(flows) {
  const one = flows.length === 1 ? stageModels(flows[0]) : null;
  const w = (key, suffix) => (one && suffix ? `${HEAD_WORDS[key]} (${suffix})` : HEAD_WORDS[key]);
  const plan = one ? (one.planLater === one.plan ? `(${up(one.plan)})` : `(${up(one.plan)} R1, THEN ${up(one.planLater)})`) : null;
  return {
    2.1: w('rewrite'), 2.25: one ? `${HEAD_WORDS.plan} ${plan}` : HEAD_WORDS.plan, 2.5: w('check', one && up(one.check)),
    2.75: w('context', one && up(one.context)), 3.2: one ? w('test', `${up(one.test)}, TDD`) : `${HEAD_WORDS.test} (TDD)`,
    3.4: w('run', one && up(one.run)), 3.7: w('review'), 3.8: w('final', one && up(one.final)), 3.9: w('done'), build: w('build', one && up(one.build)),
  };
}
export function loopHeads(graph) {
  const flows = new Set((graph?.nodes ?? []).filter((n) => n.kind === 'ticket' && isFlow(n.flow)).map((n) => n.flow));
  if (!flows.size) return null;
  return headsFor([...flows].length > 1 ? [...flows] : [[...flows][0]]);
}
// Δ 2026-12-15 (T-0126): column heads contract for flow.js; never null, advanced words when no flow ticket
export const COLUMN_WORDS = ['OWNER ASKED', 'TICKET', 'LEAD AGENT', 'HELPER AGENTS (ONE TASK EACH)', 'HANDS OFF TO', 'NEXT'];
export function columnHeads(graph) {
  const loop = loopHeads(graph) ?? headsFor(['advanced']);
  return { 0: COLUMN_WORDS[0], 1: COLUMN_WORDS[1], 2: COLUMN_WORDS[2], 3: COLUMN_WORDS[3], 4: COLUMN_WORDS[4], next: COLUMN_WORDS[5], ...loop };
}
// Δ 2026-12-15 (T-0137): contract stubs for the r14 look; bodies land after the red tests (T-0138 words, T-0139 hover rows)
export const LOOKS = ['r14'];
export const isLook = (v) => typeof v === 'string' && LOOKS.includes(v);
export const lookOf = (graph) => (graph && isLook(graph.look) ? graph.look : null);
export function storyOf(n, graph, opts) { return null; }
export function hoverRows(n, graph, opts) { return []; }
