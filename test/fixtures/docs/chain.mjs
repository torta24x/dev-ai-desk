// T-0241: a made-up chain skill, guard script and rules file in the shapes of the real ones, for DOC-T6, DOC-T7 and the page tests.
// The model table is rendered from public/chainflow.js, so nothing here repeats a model by hand. No real sentence, name or path.
// skillText(o): o.cells { '<row>/<flow>': 'text' } replaces one cell; o.heads { <flow>: 'text' } one head cell (null = the whole
// column is gone); o.drop ['<row>'] leaves rows out; o.table false = no table; o.replace [[from, to], ...] rewords the text (a `from` that is not there throws).
import { SET_FLOWS, allStageModels, expectedEffort } from '../../../public/chainflow.js';

// row key, first cell, the roles in it as [role, variant, key in stageModels()]
export const ROWS = [
  ['rewrite', 'rewrite T-n (makes a short brief of the ask)', [['rewrite', null, 'rewrite']]],
  ['plan1', 'plan T-n r1', [['plan', 'r1', 'plan']]],
  ['plan2', 'plan T-n r2+ (again after a red / a revise)', [['plan', 'r2+', 'planLater']]],
  ['check', 'check T-n rk (reads the plan, gives a verdict)', [['check', null, 'check']]],
  ['context', 'context T-n rk', [['context', null, 'context']]],
  ['build', 'build T-n / rework T-n rk', [['build', null, 'build'], ['rework', null, 'rework']]],
  ['test', 'test T-n (writes tests)', [['test', null, 'test']]],
  ['run', 'run T-n rk (runs tests)', [['run', null, 'run']]],
  ['review', 'review T-n / final T-n rk', [['review', null, 'review'], ['final', null, 'final']]],
];
const HEADS = { medium: 'MEDIUM', advanced: 'ADVANCED L1 (advanced)', advanced2: 'ADVANCED L2 (advanced2)', advanced3: 'ADVANCED L3 (advanced3)' };
export const cellOf = (flow, [role, , key]) => {
  const effort = expectedEffort(flow, role);
  return `${allStageModels()[flow][key]}${effort ? `, effort ${effort}` : role === 'rewrite' ? ', no effort' : ''}`;
};
const row = (cells) => `| ${cells.join(' | ')} |`;
function table({ cells = {}, heads = {}, drop = [] }) {
  for (const k of Object.keys(cells)) { const [r, f] = k.split('/'); if (!ROWS.some((x) => x[0] === r) || !SET_FLOWS.includes(f)) throw new Error(`chain fixture: no cell ${k}`); }
  const flows = SET_FLOWS.filter((f) => heads[f] !== null);
  return [row(['Role (prefix)', ...flows.map((f) => heads[f] ?? HEADS[f])]), `|${'---|'.repeat(flows.length + 1)}`,
    ...ROWS.filter(([key]) => !drop.includes(key)).map(([key, first, roles]) => row([first, ...flows.map((f) => cells[`${key}/${f}`] ?? cellOf(f, roles[0]))]))].join('\n');
}
function reword(text, pairs = []) {
  for (const [from, to] of pairs) { if (!text.includes(from)) throw new Error(`chain fixture: not in the text: ${from}`); text = text.replace(from, () => to); }
  return text;
}

export const skillText = (o = {}) => reword(`---
name: sample-chain
description: How a sample task runs. MEDIUM (in force since 2026-11-02) is the cheap way. The check loops until \`ready\` -> build, a run is green -> review, and the last step says \`clear\` -> done.
---

# Sample chain

The words \`ready\`, \`clear\`, \`revise\` and \`rework\` are verdicts. A red lamp is not a verdict.

| Folder | MEDIUM | Use |
|---|---|---|
| one | haiku | not a table of roles |

## Levels (day 2026-11-02): MEDIUM in force, ADVANCED on a word

${o.table === false ? 'The table moved to another page.' : table(o)}

- Two old tickets may build on another model.

## Check
- \`ready\` + a number -> build and test start together
- \`revise\` + the gaps -> the SAME planner
- \`need-context\` + questions -> an explorer answers
Loop until \`ready\` with confidence 85 or more. Round 4 without ready = ask the owner.

## Run
Any red -> back to the planner for a new prompt.
All green -> the review reads the diff.

## Final
- \`rework\` -> one fix, then its run, then final again. Round 6 without clear = ask the owner.
- \`clear\` -> the ticket is done.

Models (MEDIUM, in force): see the table.
`, o.replace);

export const guardText = (o = {}) => reword(`import json, sys

# medium is the default when the word file is gone
MODELS = {"plan": "fable"}

def gate(role, seen):
    # final needs build and run, rework needs final
    need = {"rewrite": [], "plan": [], "check": ["plan"], "context": ["plan"], "final": ["plan", "check", "build", "run"],
            "rework": ["plan", "check", "final"]}.get(role, ["plan", "check"])
    return [r for r in need if r not in seen]
`, o.replace);

export const rulesText = (o = {}) => reword(`# Sample rules
- Levels (owner 11-02): MEDIUM is in force and wins over the older lines.
- ADVANCED L3 in force for one evening (owner 11-20).
- Level now: advanced level 2 is in force.
- The old way: fable is in force when nobody says a word.
- MEDIUM is one level. The level in force is in the word file.
`, o.replace);

// Delta 2026-12-29 (T-0330): the made-up skill in the shape of the real one of today: no sentence for run to review,
// and the final step named in a heading "after every module is green". With it the missing proof line shows.
export const AS_TODAY = [['All green -> the review reads the diff.', 'The review reads the diff.'], ['## Final\n', '## Final, one for each task, after every module is green\n']];

// 1-based line of the one line that holds the text
export function lineOf(text, part) {
  const at = text.split('\n').flatMap((l, i) => (l.includes(part) ? [i + 1] : []));
  if (at.length !== 1) throw new Error(`chain fixture: ${at.length} lines hold: ${part}`);
  return at[0];
}

// The one place where the tests call the reader (plan section 6, function seams). A text left out = the sample text, null = no source.
// inForce = the word of the level in force, or null when it cannot be read (the reader gets the word, src/docs-worker.mjs sends it).
const load = (p) => import(p).catch((e) => ({ missing: e.message }));
const D = await load('../../../src/docs-flows.mjs'); const F = await load('../../../src/flow-chain.mjs'); const C = await import('../../../public/chainflow.js');
export const CHAIN_EDGES = F.CHAIN_EDGES;
export function flowModel({ skill = skillText(), guard = guardText(), rules = rulesText(), inForce = 'advanced2', ...more } = {}) {
  if (typeof D.readFlows !== 'function') throw new Error(`src/docs-flows.mjs has no readFlows (${D.missing ?? 'not exported'})`);
  const src = (text) => (text == null ? null : { text });
  return D.readFlows({ skill: src(skill), guard: src(guard), rules: src(rules), flows: C.FLOWS, setFlows: C.SET_FLOWS, labels: C.FLOW_LABELS,
    stageModels: C.allStageModels(), effortOf: C.expectedEffort, edges: F.CHAIN_EDGES, kindOf: F.kindOf, inForce, ...more });
}
