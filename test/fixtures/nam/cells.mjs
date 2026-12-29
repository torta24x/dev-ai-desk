// Table 6.3 of the plan (names-plan-r2.md): the room in px for the agent's name on each card kind, model and state, and which of the full
// or the short name fits for a 1-digit and a 2-digit number. Used by NAM-T7 (fake DOM) and NAM-T9 (real browser). Order of the 8 columns: ended F O S H, live F O S H.
// Table 6.3 of the plan: room in px, full/short for a 1-digit and a 2-digit number. Order of the 8 columns: ended F O S H, live F O S H.
const TABLE = `Plan r1 (plan) | 110.3 full/full | 118.3 full/full | 102.3 full/full | 110.3 full/full | 94.3 full/full | 102.3 full/full | 86.3 full/short | 94.3 full/full
Plan r2+ (reprompt) | 129.7 full/full | 137.7 full/full | 121.7 full/full | 129.7 full/full | 113.7 full/full | 121.7 full/full | 105.7 full/full | 113.7 full/full
Check | 113.4 full/full | 121.4 full/full | 105.4 full/full | 113.4 full/full | 97.4 full/short | 105.4 full/full | 89.4 short/short | 97.4 full/short
Context | 139.6 full/full | 147.6 full/full | 131.6 full/full | 139.6 full/full | 123.6 full/full | 131.6 full/full | 115.6 full/full | 123.6 full/full
Build | 131.6 full/full | 139.6 full/full | 123.6 full/full | 131.6 full/full | 115.6 full/full | 123.6 full/full | 107.6 full/full | 115.6 full/full
Test written (testwrite) | 124.8 full/full | 132.8 full/full | 116.8 full/full | 124.8 full/full | 108.8 full/full | 116.8 full/full | 100.8 full/full | 108.8 full/full
Test run (testrun) | 131.3 full/full | 139.3 full/full | 123.3 full/full | 131.3 full/full | 115.3 full/full | 123.3 full/full | 107.3 full/full | 115.3 full/full
Review | 107.3 full/full | 115.3 full/full | 99.3 full/short | 107.3 full/full | 91.3 short/short | 99.3 full/short | 83.3 short/short | 91.3 short/short
Final | 140.0 full/full | 148.0 full/full | 132.0 full/full | 140.0 full/full | 124.0 full/full | 132.0 full/full | 116.0 full/full | 124.0 full/full
Rework | 123.2 full/full | 131.2 full/full | 115.2 full/full | 123.2 full/full | 107.2 full/full | 115.2 full/full | 99.2 full/full | 107.2 full/full`;
const KINDS = { 'Plan r1 (plan)': ['plan', 1], 'Plan r2+ (reprompt)': ['plan', 2], Check: ['check', 1], Context: ['context', 1], Build: ['build', null], 'Test written (testwrite)': ['test', null],
  'Test run (testrun)': ['run', 1], Review: ['review', null], Final: ['final', 1], Rework: ['rework', 1] };
const COLS = [['Fable', false], ['Opus', false], ['Sonnet', false], ['Haiku', false], ['Fable', true], ['Opus', true], ['Sonnet', true], ['Haiku', true]];
export const CELLS = TABLE.split('\n').flatMap((line) => { const [label, ...c] = line.split(' | '); return c.map((x, i) => { const [room, fs] = x.split(' '); const [one, two] = fs.split('/'); return { label, role: KINDS[label][0], round: KINDS[label][1], model: COLS[i][0], live: COLS[i][1], room: Number(room), one, two }; }); });
// The cell of the table for a card: its role and round, the model word (Fable, Opus, Sonnet, Haiku) and whether it runs now. null: no such cell.
export const cellFor = (role, round, model, live) => {
  const label = Object.entries(KINDS).find(([, [r, n]]) => r === role && (role !== 'plan' || (n === 1) === !(round > 1)))?.[0];
  return CELLS.find((c) => c.label === label && c.model === model && c.live === Boolean(live)) ?? null;
};
