// DGM-T1 [sev:high] Dev Desk T-0252 Docs tab, Diagrams: the way from the owner's prompt to the handoff, joined from the two lists the desk has (src/docs-graph-chain.mjs).
// Owner words (2026-12-25, verbatim): "Alsot the Graph that we made to follow the process og developmet tot test and deployim is not visblae here , it hsould be"
// DGM-T1 s1 24 boxes, each on one place, with every step from the prompt to the handoff. s2 the 32 lines, their labels and which go back; final leads to the local proof.
// DGM-T1 s3 a changed chain list or a changed deployment graph changes the picture; a new step is never lost: it lands in a last band "New".
// DGM-T1 s4 the models are those of the level in force, from the text that was read; nothing is guessed. s5 what a box says of its source, and what never leaves the deployment graph.
// DGM-T1 s6 definitions with no list to join; again-lines; back lines. s7 no flows = said, the input is not changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GRAPHS } from '../src/pipeline.mjs';
import { CHAIN_EDGES, cellOf, flowModel, lineOf, ROWS, skillText } from './fixtures/docs/chain.mjs';
import { SHAPES } from './fixtures/docsgraphs/contract.mjs';

const lib = await import('../src/docs-graph-chain.mjs').catch((e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; });
// The shape of the real definition; its files are made up.
const DEF = { version: 1, id: 'process', order: 1, title: 'Prompt to handoff', kind: 'process', use: ['chain', 'deployment'], drop: ['end'], files: { proof: '~/sample/proof.md', chain: '~/sample/chain.md' },
  over: { start: { title: 'Owner prompt' }, gate: { title: 'Local proof', file: 'proof', rows: [{ id: 'a', read: { list: 'A', under: '## A.' } }] }, ci: { title: 'GitHub CI' } },
  boxes: [{ id: 'screen', title: 'Playwright check', kind: 'step', file: 'proof', read: { line: '- Look at it' } }, { id: 'handoff', title: 'Handoff', kind: 'end', file: 'chain', read: { line: '## Handoff' } }],
  edges: [{ from: 'final', to: 'gate', label: 'clear' }, { from: 'live', to: 'screen' }, { from: 'screen', to: 'handoff' }], place: SHAPES.process.place };
const join = (def = DEF, more = {}) => { assert.equal(typeof lib.joinGraphs, 'function', 'joinGraphs is not there'); return lib.joinGraphs(def, { flows: flowModel(), graphs: GRAPHS, inForce: 'advanced2', ...more }); };
const box = (g, id) => { const b = g.boxes.filter((x) => x.id === id); assert.equal(b.length, 1, `one box ${id}`); return b[0]; };
const say = (e) => `${e.back ? '<' : ''}${e.from}>${e.to}${e.label ? ` ${e.label}` : ''}`;
const lines = (g) => g.edges.map(say).sort();
const rows = (g, id) => box(g, id).rows.map((r) => r.text);
const freeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
const noted = (g) => g.edges.flatMap((e) => [e.from, e.to]);

test('DGM-T1 s1 24 boxes, each on one place, from the prompt to the handoff', () => {
  const g = join(); assert.equal(g.boxes.length, 24); assert.deepEqual(g.boxes.map((b) => b.id).sort(), DEF.place.flat(2).sort()); assert.deepEqual(g.place, DEF.place); assert.ok(!g.bands?.some(Boolean), 'no band "New"');
  const title = (id) => box(g, id).title.toLowerCase();
  for (const id of ['rewrite', 'plan', 'check', 'context', 'build', 'test', 'run', 'review', 'final', 'rework', 'push', 'merge', 'deploy']) assert.ok(title(id).includes(id), `${id} says ${title(id)}`);
  assert.deepEqual(['start', 'gate', 'ci', 'screen', 'handoff'].map((id) => box(g, id).title), ['Owner prompt', 'Local proof', 'GitHub CI', 'Playwright check', 'Handoff']);
  assert.equal(box(g, 'live').title, 'Live on dev'); assert.ok(g.boxes.every((b) => b.title && b.kind && Array.isArray(b.rows)));
});

test('DGM-T1 s2 the 32 lines with their labels; back lines are marked', () => {
  const g = join(); assert.deepEqual(lines(g), SHAPES.process.edges.map(say).sort());
  assert.ok(g.edges.some((e) => e.from === 'final' && e.to === 'gate' && e.label === 'clear' && !e.back), 'the two halves are joined');
  assert.ok(!noted(g).includes('end'), 'the dropped end takes its line with it');
});

test('DGM-T1 s3 a changed source changes the picture, a new step lands in "New"', () => {
  const edges = [...CHAIN_EDGES.filter((e) => !(e.from === 'review' && e.to === 'final')).map((e) => (e.from === 'check' && e.to === 'plan' ? { ...e, guard: 'once more' } : e)), { from: 'review', to: 'audit', guard: null }, { from: 'audit', to: 'final', guard: 'fine' }];
  const a = join(DEF, { flows: flowModel({ edges }) }); assert.ok(lines(a).includes('<check>plan once more')); assert.ok(!lines(a).includes('review>final')); assert.ok(lines(a).some((l) => /review>audit$/.test(l))); assert.ok(lines(a).some((l) => /audit>final fine$/.test(l)));
  assert.equal(a.boxes.length, 25); assert.equal(a.place.length, 4); assert.deepEqual(a.place.at(-1).flat(), ['audit']); assert.equal(a.bands?.at(-1), 'New'); assert.deepEqual(a.place.slice(0, 3), DEF.place); box(a, 'audit');
  const graphs = structuredClone(GRAPHS), dep = graphs.find((x) => x.id === 'deployment'); dep.nodes.find((n) => n.id === 'push').label = 'Send it'; dep.nodes.push({ id: 'canary', label: 'Canary' }); dep.edges = dep.edges.filter((e) => !(e.from === 'pr' && e.to === 'ci')); dep.edges.push({ from: 'live', to: 'canary' });
  const b = join(DEF, { graphs }); assert.equal(box(b, 'push').title, 'Send it'); assert.equal(box(b, 'canary').title, 'Canary'); assert.deepEqual(b.place.at(-1).flat(), ['canary']); assert.ok(!lines(b).includes('pr>ci') && lines(b).some((l) => /live>canary$/.test(l)));
  dep.nodes = dep.nodes.filter((n) => n.id !== 'pr'); dep.edges = dep.edges.filter((e) => e.from !== 'pr' && e.to !== 'pr'); const c = join(DEF, { graphs });
  assert.ok(!c.boxes.some((x) => x.id === 'pr') && !c.place.flat(2).includes('pr') && !noted(c).includes('pr'), 'a step that went away leaves no trace of itself');
});

test('DGM-T1 s4 the models of the level in force, as the text says them', () => {
  const plan = (word) => rows(join(DEF, { inForce: word }), 'plan'); assert.match(plan('advanced2')[0], /^r1: fable\b/); assert.match(plan('advanced2')[1], /^r2\+: fable\b/); assert.equal(plan('advanced2').length, 2);
  const word = (row, flow) => cellOf(flow, ROWS.find((r) => r[0] === row)[2][0]).split(',')[0];
  for (const flow of ['medium', 'advanced', 'advanced3']) { const g = join(DEF, { inForce: flow }); for (const [row, id] of [['build', 'build'], ['run', 'run'], ['context', 'context'], ['review', 'final']]) { assert.equal(rows(g, id).length, 1); assert.ok(rows(g, id)[0].includes(word(row, flow)), `${flow} ${id}: ${rows(g, id)}`); } }
  assert.match(rows(join(DEF, { inForce: 'medium' }), 'build')[0], /medium/, 'the effort is said');
  const skill = skillText({ cells: { 'review/advanced2': 'haiku' } }), g = join(DEF, { flows: flowModel({ skill }) }); assert.match(rows(g, 'review')[0], /haiku/); assert.match(rows(g, 'final')[0], /haiku/); assert.doesNotMatch(rows(g, 'check')[0], /haiku/);
  const odd = join(DEF, { flows: flowModel({ skill: skillText({ cells: { 'run/advanced2': '**whatever fits**' } }) }) }); assert.doesNotMatch(JSON.stringify(box(odd, 'run')), /whatever/); assert.match(JSON.stringify(box(odd, 'run').rows), /unread/, 'a cell that cannot be read is said');
  for (const none of [null, 'nolevel']) { const h = join(DEF, { inForce: none }); assert.equal(h.boxes.length, 24); assert.doesNotMatch(JSON.stringify(h.boxes), /opus|sonnet|haiku|fable/, 'no level = no model'); }
  assert.deepEqual(rows(join(), 'start'), []);
});

test('DGM-T1 s5 each box says its source; commands and long texts stay behind', () => {
  const skill = skillText(), flows = flowModel({ skill }); flows.sources.find((s) => s.key === 'skill').id = 'f_00000000000a'; const g = join(DEF, { flows });
  const { src } = box(g, 'build'); assert.deepEqual([src.name, src.id, src.line], ['SKILL.md', 'f_00000000000a', lineOf(skill, '| build T-n / rework T-n rk |')]); assert.match(box(g, 'push').src.name, /pipeline\.mjs$/);
  assert.equal(box(g, 'gate').file, 'proof'); assert.deepEqual(box(g, 'gate').rows, DEF.over.gate.rows); assert.deepEqual(box(g, 'screen').read, { line: '- Look at it' });
  const all = JSON.stringify(g); for (const n of GRAPHS.find((x) => x.id === 'deployment').nodes) for (const k of ['does', 'command', 'inputs', 'outputs', 'links']) if (n[k]) assert.ok(!all.includes(JSON.stringify(n[k]).slice(1, -1)) || n[k].length < 12, `${k} of ${n.id} leaks`);
  assert.doesNotMatch(all, /"(does|command|links|owner|inputs|outputs|col|row)":/);
});

const LOOPS = { version: 1, id: 'loops', title: 'Loops', kind: 'loops', files: { a: '~/sample/a.sh' }, place: [[['a', 'b'], ['c'], ['d']]],
  boxes: [{ id: 'a', title: 'A', file: 'a', again: true, rows: [{ id: 'when', text: 'daily' }, { id: 'last' }, { id: 'ok', text: 'fine' }, { id: 'bad', text: 'stops' }] }, { id: 'b', title: 'B', again: true, rows: [{ id: 'when', text: 'x' }, { id: 'ok', text: 'y' }, { id: 'last' }] }, { id: 'c', title: 'C', rows: [] }, { id: 'd', title: 'D', rows: [] }],
  edges: [{ from: 'c', to: 'a', label: 'jobs' }, { from: 'd', to: 'c', label: 'red', back: true }, { from: 'a', fromRow: 'ok', to: 'd' }] };
test('DGM-T1 s6 a definition of its own: again-lines, and back only where it says so', () => {
  const g = lib.joinGraphs ? lib.joinGraphs(LOOPS, { flows: null, graphs: GRAPHS, inForce: null }) : assert.fail('joinGraphs is not there'); assert.equal(g.boxes.length, 4); assert.deepEqual(g.place, LOOPS.place);
  const own = g.edges.filter((e) => e.from !== e.to), again = g.edges.filter((e) => e.from === e.to); assert.deepEqual(own.map(say), ['c>a jobs', '<d>c red', 'a>d']); assert.equal(own[2].fromRow, 'ok');
  assert.deepEqual(again.map((e) => [e.from, e.fromRow, e.toRow, e.back]), [['a', 'bad', 'when', false], ['b', 'ok', 'when', false]], 'from the last result back to the trigger, and never a warning');
});

test('DGM-T1 s7 no flows is said, and nothing given is changed', () => {
  for (const flows of [null, { failed: 'unread' }]) assert.throws(() => join(DEF, { flows }), (e) => e.code === 'flows_unread');
  const def = freeze(structuredClone(DEF)), flows = freeze(flowModel()), graphs = freeze(structuredClone(GRAPHS)); assert.deepEqual(join(def, { flows, graphs }), join(structuredClone(DEF))); assert.deepEqual(def, DEF);
});
