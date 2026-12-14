// T-0119: pure helpers for the medium / advanced chain-flow words on the Flow graph. No DOM, no imports.
export const COLOUR_CLASS = { orange: 'm-fable', green: 'm-opus', blue: 'm-other', purple: 'm-haiku' };
export const DEFAULT_LEGEND = [{ colour: 'orange', models: ['fable'] }, { colour: 'green', models: ['opus'] }, { colour: 'blue', models: ['sonnet'] }, { colour: 'purple', models: ['haiku'] }];
const isFlow = (f) => f === 'medium' || f === 'advanced';
export function kindWord(n, base) { const b = String(base).toUpperCase(); return n?.kind === 'ticket' && isFlow(n.flow) ? `${b} · ${n.flow.toUpperCase()}` : b; }
export const mismatchWord = (n) => n?.mismatch?.expected ? `WANTS ${String(n.mismatch.expected).toUpperCase()}` : null;
export const mismatchLabel = (n) => n?.mismatch?.expected ? `, wrong model: expected ${n.mismatch.expected}, got ${n.mismatch.got}` : '';
export const stageModelWord = (n, fallback) => n?.expect ? String(n.expect).toUpperCase() : fallback;
export const sigOf = (n) => [n.flow ?? null, n.mismatch?.expected ?? null, n.mismatch?.got ?? null, n.expect ?? null];
export function bottomWord(role, n, room) { const w = mismatchWord(n); if (!w) return role; const s = `${role} ${w}`; return s.length <= room ? s : w; }
// Δ 2026-12-13 (T-0121 r2): head fits the disk column; model shown by disk colour and title
const ADV = { 2.1: 'REWRITE', 2.25: 'PROMPT LOOP: PLAN (FABLE)', 2.5: 'CHECK (FABLE)', 2.75: 'CONTEXT (OPUS)', 3.2: 'TEST (OPUS, TDD)', 3.4: 'TEST RUN (SONNET)', 3.7: 'REVIEW', 3.8: 'FINAL REVIEW (OPUS)', 3.9: 'DONE', build: 'BUILD (OPUS)' };
const MED = { 2.1: 'REWRITE', 2.25: 'PROMPT LOOP: PLAN (FABLE R1, THEN OPUS)', 2.5: 'CHECK (OPUS)', 2.75: 'CONTEXT (SONNET)', 3.2: 'TEST (SONNET, TDD)', 3.4: 'TEST RUN (HAIKU)', 3.7: 'REVIEW', 3.8: 'FINAL REVIEW (OPUS)', 3.9: 'DONE', build: 'BUILD (SONNET)' };
const BOTH = { 2.1: 'REWRITE', 2.25: 'PROMPT LOOP: PLAN', 2.5: 'CHECK', 2.75: 'CONTEXT', 3.2: 'TEST (TDD)', 3.4: 'TEST RUN', 3.7: 'REVIEW', 3.8: 'FINAL REVIEW', 3.9: 'DONE', build: 'BUILD' };
export function loopHeads(graph) {
  const flows = new Set((graph?.nodes ?? []).filter((n) => n.kind === 'ticket' && isFlow(n.flow)).map((n) => n.flow));
  if (!flows.size) return null;
  return flows.size > 1 ? { ...BOTH } : flows.has('medium') ? { ...MED } : { ...ADV };
}
// Δ 2026-12-15 (T-0126): column heads contract for flow.js; never null, advanced words when no flow ticket
export const COLUMN_WORDS = ['OWNER ASKED', 'TICKET', 'LEAD AGENT', 'HELPER AGENTS (ONE TASK EACH)', 'HANDS OFF TO', 'NEXT'];
export function columnHeads(graph) {
  const loop = loopHeads(graph) ?? { ...ADV };
  return { 0: COLUMN_WORDS[0], 1: COLUMN_WORDS[1], 2: COLUMN_WORDS[2], 3: COLUMN_WORDS[3], 4: COLUMN_WORDS[4], next: COLUMN_WORDS[5], ...loop };
}
