// DOC-T6 [sev:high] Dev Desk T-0241: the reader of the chain flows (src/docs-flows.mjs, CHAIN_EDGES of src/flow-chain.mjs).
// Owner words (2026-12-24, verbatim): "I want you to add doc section in dev desk with UML like diagram for all MD file and links and the strcuture of mdeium , advnce mode as UML diagram"
// DOC-T6 s1 the table: 9 rows give 11 steps a level, 44 in all, each with its model, effort and source line.
// DOC-T6 s2 one changed cell changes that step only; the way a cell is written.
// DOC-T6 s3 what cannot be read is said and never filled in: a bad cell, a missing column, an unknown level word, no table, no file.
// DOC-T6 s4 the retired level is a copy of level 3. s5 the edges are the desk's one list, with their guards.
// DOC-T6 s6 the lines that say a guard: body only, backticks first. s7 the order rules of the guard script, checked against the edges.
// DOC-T6 s8 the round stops and the confidence floor are numbers from the text. s9 lines that call another level in force.
// DOC-T6 s10 the sources, what is not drawn and not compared; the same input gives the same answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SET_FLOWS, allStageModels, expectedEffort } from '../public/chainflow.js';
import { CHAIN_EDGES, ROWS, flowModel, guardText, lineOf, rulesText, skillText } from './fixtures/docs/chain.mjs';

const level = (m, flow) => m.levels.find((l) => l.flow === flow);
const step = (m, flow, role, variant = null) => level(m, flow)?.steps.find((s) => s.role === role && (s.variant ?? null) === variant);
const bare = (m) => SET_FLOWS.flatMap((f) => (level(m, f)?.steps ?? []).map((s) => `${f} ${s.role} ${s.variant ?? '-'} ${s.model} ${s.effort ?? '-'}`));
const changed = (a, b) => { const x = bare(a), y = bare(b); assert.equal(y.length, x.length, 'no step came or went'); return y.filter((s, i) => s !== x[i]); };
const saysSo = (v) => typeof v === 'string' && v.trim().length > 3;
const edge = (m, from, to) => m.edges.find((e) => e.from === from && e.to === to);
const note = (m, at, what) => m.notes.find((n) => n.at === at && n.what === what);

test('DOC-T6 s1 9 rows give 11 steps a level and 44 in all, none unread', () => {
  const skill = skillText(); const m = flowModel({ skill });
  assert.deepEqual(m.levels.filter((l) => !l.retired).map((l) => l.flow), SET_FLOWS);
  const want = ROWS.flatMap(([, , roles]) => roles.map(([role, variant]) => `${role} ${variant ?? '-'}`));
  assert.equal(want.length, 11);
  for (const f of SET_FLOWS) {
    assert.deepEqual(level(m, f).steps.map((s) => `${s.role} ${s.variant ?? '-'}`), want, `${f}: roles in the order of the table, "(note)" and "rk" dropped`);
    assert.equal(level(m, f).sameAs ?? null, null);
    for (const [, first, roles] of ROWS) for (const [role, variant, key] of roles) {
      const s = step(m, f, role, variant);
      assert.equal(s.model, allStageModels()[f][key], `${f} ${role} ${variant}`);
      assert.equal(s.effort, expectedEffort(f, role), `${f} ${role} effort; none in the text = null`);
      assert.equal(s.unread ?? null, null);
      assert.deepEqual(s.src, { key: 'skill', line: lineOf(skill, `| ${first} |`) });
    }
  }
  assert.equal(bare(m).length, 44);
  assert.equal(level(m, 'medium').label, 'Medium'); assert.match(level(m, 'advanced2').label, /L2/);
  assert.deepEqual(m.unread, []);
});

test('DOC-T6 s2 one changed cell changes one step and nothing else', () => {
  const base = flowModel(); const cell = (key, text) => changed(base, flowModel({ skill: skillText({ cells: { [key]: text } }) }));
  assert.deepEqual(cell('check/advanced', 'newmodel-7.1'), ['advanced check - newmodel-7.1 -'], 'a model that nobody knows is shown as written');
  assert.deepEqual(cell('run/medium', 'haiku, effort low'), ['medium run - haiku low']);
  assert.deepEqual(cell('rewrite/medium', 'opus, no effort'), ['medium rewrite - opus -']);
  assert.deepEqual(cell('plan2/medium', 'sonnet'), ['medium plan r2+ sonnet -'], 'r1 stays');
  assert.deepEqual(cell('build/advanced2', 'haiku'), ['advanced2 build - haiku -', 'advanced2 rework - haiku -'], 'two roles in one row');
  assert.deepEqual(changed(base, flowModel({ skill: skillText({ heads: { medium: 'Medium', advanced3: 'Level three (ADVANCED3)' } }) })), [], 'head words are case-blind');
  const row = '| review T-n / final T-n rk |'; const extra = flowModel({ skill: skillText({ replace: [[row, `| audit T-n (a new role) | opus | opus | opus | opus |\n${row}`]] }) });
  assert.equal(step(extra, 'medium', 'audit')?.model, 'opus', 'roles come from the table, not from a list in the code');
});

test('DOC-T6 s3 a cell that is not a model is one unread step, the others stand', () => {
  const base = flowModel();
  for (const bad of ['opus or sonnet', 'opus (was sonnet)', 'opus, effort', '', '?', 'the best one']) {
    const m = flowModel({ skill: skillText({ cells: { 'run/medium': bad } }) }); const s = step(m, 'medium', 'run');
    assert.equal(s.model, null, `"${bad}"`); assert.equal(s.effort ?? null, null, `"${bad}"`); assert.ok(saysSo(s.unread), `"${bad}" is said`);
    assert.deepEqual(changed(base, m), ['medium run - null -'], `"${bad}"`);
  }
});

// a level that the table does not name: no model on any step, and the answer says so (in unread, on the level or on each step)
function levelUnread(m, flow, why) {
  const l = level(m, flow); const steps = l?.steps ?? [];
  assert.deepEqual(steps.filter((s) => s.model != null || s.effort != null), [], `${why}: nothing filled in for ${flow}`);
  assert.ok(JSON.stringify(m.unread).includes(flow) || saysSo(l?.unread) || (steps.length > 0 && steps.every((s) => saysSo(s.unread))), `${why}: ${flow} is said to be unread`);
}
test('DOC-T6 s3 a missing column and an unknown level word leave that level unread', () => {
  const base = flowModel(); const others = (m, not) => assert.deepEqual(bare(m).filter((s) => !s.startsWith(`${not} `)), bare(base).filter((s) => !s.startsWith(`${not} `)), 'the other levels stand');
  const gone = flowModel({ skill: skillText({ heads: { advanced2: null } }) }); levelUnread(gone, 'advanced2', 'column gone'); others(gone, 'advanced2');
  const odd = flowModel({ skill: skillText({ heads: { advanced2: 'ADVANCED L9 (advanced9)' } }) }); levelUnread(odd, 'advanced2', 'unknown word'); others(odd, 'advanced2');
  assert.equal(level(odd, 'advanced9'), undefined, 'a word that is no flow makes no level');
  const top = flowModel({ skill: skillText({ heads: { advanced3: null } }) }); levelUnread(top, 'advanced3', 'column gone');
  assert.deepEqual((level(top, 'fable')?.steps ?? []).filter((s) => s.model != null), [], 'the retired copy is not filled in either');
});

test('DOC-T6 s3 no table and no file: no models, and it is said', () => {
  for (const [name, m] of [['no table', flowModel({ skill: skillText({ table: false }) })], ['no file', flowModel({ skill: null })], ['empty file', flowModel({ skill: '' })]]) {
    assert.deepEqual(m.levels.flatMap((l) => l.steps).filter((s) => s.model != null), [], name);
    const u = m.unread.find((x) => x.what === 'models'); assert.ok(u, `${name}: models are unread`); assert.equal(u.key, 'skill'); assert.ok(saysSo(u.why), name);
    assert.deepEqual(m.findings.filter((f) => f.kind === 'desk-table'), [], `${name}: nothing to compare`);
  }
  const src = (m, key) => m.sources.find((s) => s.key === key);
  assert.equal(src(flowModel({ skill: null }), 'skill').read, false); assert.equal(src(flowModel(), 'skill').read, true);
});

test('DOC-T6 s4 the retired level comes last and copies level 3 as read', () => {
  const m = flowModel({ skill: skillText({ cells: { 'run/advanced3': 'haiku, effort low' } }) }); const old = m.levels.at(-1);
  assert.equal(old.flow, 'fable'); assert.equal(old.retired, true); assert.equal(old.sameAs, 'advanced3'); assert.match(old.label, /fable/i);
  assert.equal(old.steps.length, 11); assert.deepEqual(old.steps, level(m, 'advanced3').steps);
  assert.equal(old.steps.find((s) => s.role === 'run').model, 'haiku');
  assert.deepEqual(m.levels.map((l) => Boolean(l.retired)), [false, false, false, false, true]);
});

const EDGES = ['start>rewrite', 'rewrite>plan', 'plan>check', 'check>plan revise', 'check>context need-context', 'context>plan', 'check>build ready', 'check>test ready',
  'build>run', 'test>run', 'run>plan red', 'run>review green', 'review>final', 'final>rework rework', 'rework>run', 'run>final green after rework', 'final>end clear'];
const written = (e) => `${e.from}>${e.to}${e.guard ? ` ${e.guard}` : ''}${e.after ? ` after ${e.after}` : ''}`;
test('DOC-T6 s5 the edges are the one list of src/flow-chain.mjs', () => {
  assert.ok(Array.isArray(CHAIN_EDGES), 'src/flow-chain.mjs exports CHAIN_EDGES');
  assert.deepEqual(CHAIN_EDGES.map(written).sort(), [...EDGES].sort());
  const m = flowModel(); assert.deepEqual(m.edges.map(written).sort(), [...EDGES].sort());
  for (const e of m.edges) assert.equal(e.src.key, 'desk', `${written(e)} says where it comes from`);
  assert.deepEqual(['check>plan', 'check>context', 'run>plan', 'check>build', 'run>review', 'final>rework', 'rework>run'].map((k) => edge(m, ...k.split('>')).kind), ['back', 'back', 'back', 'ready', 'forward', 'rework', 'rework']);
  assert.equal(edge(m, 'run', 'final').kind, 'forward');
  const less = flowModel({ edges: CHAIN_EDGES.filter((e) => !(e.from === 'run' && e.to === 'plan')) });
  assert.equal(edge(less, 'run', 'plan'), undefined, 'the reader has no second list of its own');
});

test('DOC-T6 s6 each guard names the line of the text that says it', () => {
  const skill = skillText(); const m = flowModel({ skill }); const at = (from, to) => edge(m, from, to).said;
  const want = { 'check>plan': '- `revise` +', 'check>context': '- `need-context` +', 'check>build': '- `ready` +', 'check>test': '- `ready` +', 'run>plan': 'Any red ->', 'run>review': 'All green ->', 'final>rework': '- `rework` ->', 'final>end': '- `clear` ->' };
  for (const [k, part] of Object.entries(want)) assert.deepEqual(at(...k.split('>')), { key: 'skill', line: lineOf(skill, part) }, k);
});

test('DOC-T6 s6 a reworded loop: backticks first, then the whole word, then nothing', () => {
  const later = skillText({ replace: [['## Check\n', '## Check\nA revise -> is what it says when parts are missing.\n']] });
  assert.equal(edge(flowModel({ skill: later }), 'check', 'plan').said.line, lineOf(later, '- `revise` +'), 'the word in backticks wins over an earlier line without them');
  const back = skillText({ replace: [['- `revise` + the gaps -> the SAME planner', '- `revise` goes back to the SAME planner']] });
  assert.equal(edge(flowModel({ skill: back }), 'check', 'plan').said.line, lineOf(back, '- `revise` goes'), '"back to" counts as an arrow');
  const part = skillText({ replace: [['All green ->', 'All greenish ->']] });
  assert.equal(edge(flowModel({ skill: part }), 'run', 'review').said, null, 'a part of a word is no line');
  const gone = skillText({ replace: [['- `clear` -> the ticket is done.', 'The ticket is done.']] });
  const m = flowModel({ skill: gone }); assert.equal(edge(m, 'final', 'end').said, null, 'the frontmatter line is never taken'); assert.equal(edge(m, 'final', 'end').guard, 'clear', 'the edge stands');
  const none = flowModel({ skill: null }); assert.deepEqual(none.edges.filter((e) => e.said), [], 'no file, no lines');
});

const rules = (m) => Object.fromEntries(m.order.rules.map((r) => [r.role, r.needs]));
test('DOC-T6 s7 the order rules are read from the guard script', () => {
  const guard = guardText(); const m = flowModel({ guard });
  assert.equal(m.order.read, true); assert.deepEqual(m.order.src, { key: 'guard', line: lineOf(guard, 'need = {') });
  const { rewrite = [], plan = [], ...rest } = rules(m); assert.deepEqual([rewrite, plan], [[], []]);
  assert.deepEqual(rest, { check: ['plan'], context: ['plan'], final: ['plan', 'check', 'build', 'run'], rework: ['plan', 'check', 'final'] });
  assert.deepEqual(m.order.other, ['plan', 'check']); assert.deepEqual(m.findings.filter((f) => f.kind === 'order'), []);
  const one = flowModel({ guard: 'x = 1\nneed = {"final": ["run"]}.get(role, ["plan"])\n' });
  assert.deepEqual([one.order.read, one.order.src.line, rules(one), one.order.other], [true, 2, { final: ['run'] }, ['plan']], 'a literal on one line');
});
test('DOC-T6 s7 a rule that the edges do not show is a finding; a literal that is not plain is unread', () => {
  const odd = flowModel({ guard: guardText({ replace: [['"rewrite": []', '"rewrite": ["final"]']] }) }).findings.filter((f) => f.kind === 'order');
  assert.deepEqual(odd.map((f) => [f.role, f.needs]), [['rewrite', 'final']]); assert.ok(saysSo(odd[0].edgeTable));
  const strange = flowModel({ guard: guardText({ replace: [['"final": ["plan",', '"final": ["deploy", "plan",']] }) }).findings.filter((f) => f.kind === 'order');
  assert.deepEqual(strange.map((f) => [f.role, f.needs]), [['final', 'deploy']], 'a step that is on no edge');
  for (const [name, guard] of [['code in the literal', guardText({ replace: [['"check": ["plan"]', '"check": list(FIRST)']] })], ['no literal', 'print("no rules")\n'], ['no file', null]]) {
    const m = flowModel({ guard }); assert.equal(m.order.read, false, name); assert.deepEqual(m.order.rules ?? [], [], `${name}: nothing filled in`); assert.deepEqual(m.order.other ?? [], [], name);
    assert.deepEqual(m.findings.filter((f) => f.kind === 'order'), [], name); assert.equal(bare(m).length, 44, `${name}: the models stand`);
  }
});

test('DOC-T6 s8 the round stops and the confidence floor carry the number and the line of the text', () => {
  const skill = skillText(); const m = flowModel({ skill }); const check = lineOf(skill, 'Round 4 without ready'), final = lineOf(skill, 'Round 6 without clear');
  const flat = (n) => [n?.value, n?.said?.key, n?.said?.line];
  assert.deepEqual(flat(note(m, 'check', 'round stop')), [4, 'skill', check]); assert.deepEqual(flat(note(m, 'final', 'round stop')), [6, 'skill', final]);
  assert.deepEqual(flat(note(m, 'check', 'confidence floor')), [85, 'skill', check]);
  const other = flowModel({ skill: skillText({ replace: [['confidence 85 or more', 'Confidence 70 or more'], ['Round 4 without', 'round 12 without']] }) });
  assert.equal(note(other, 'check', 'confidence floor').value, 70); assert.equal(note(other, 'check', 'round stop').value, 12); assert.equal(note(other, 'final', 'round stop').value, 6);
});
test('DOC-T6 s8 a reworded stop is null and said, never the old number', () => {
  const m = flowModel({ skill: skillText({ replace: [['Round 6 without clear', 'After six rounds'], ['confidence 85 or more', 'high confidence']] }) });
  for (const n of [note(m, 'final', 'round stop'), note(m, 'check', 'confidence floor')]) { assert.ok(n, 'the note stands'); assert.equal(n.value, null); assert.ok(saysSo(n.unread)); }
  assert.equal(note(m, 'check', 'round stop').value, 4, 'the stop of the check is not taken for the final');
  const c = flowModel({ skill: skillText({ replace: [['Round 4 without ready', 'After four rounds']] }) });
  assert.equal(note(c, 'check', 'round stop').value, null); assert.equal(note(c, 'final', 'round stop').value, 6);
});

test('DOC-T6 s9 lines that call another level in force, with their line and the day mark', () => {
  const skill = skillText(), rulesT = rulesText(); const m = flowModel({ skill, rules: rulesT });
  const got = m.findings.filter((f) => f.kind === 'in-force-text').map((f) => `${f.where.key} ${f.where.line} ${f.says} ${f.dated}`).sort();
  assert.deepEqual(got, [
    `skill ${lineOf(skill, 'description:')} medium true`, `skill ${lineOf(skill, '## Levels')} medium true`, `skill ${lineOf(skill, 'Models (MEDIUM')} medium false`,
    `rules ${lineOf(rulesT, 'MEDIUM is in force')} medium true`, `rules ${lineOf(rulesT, 'ADVANCED L3 in force')} advanced3 true`, `rules ${lineOf(rulesT, 'The old way')} fable false`,
  ].sort());
  assert.ok(m.findings.filter((f) => f.kind === 'in-force-text').every((f) => f.wordFile === 'advanced2'));
  const said = (word) => flowModel({ skill, rules: rulesT, inForce: word }).findings.filter((f) => f.kind === 'in-force-text').map((f) => f.says).sort();
  assert.deepEqual(said('medium'), ['advanced2', 'advanced3', 'fable'], 'the level in force itself is no finding'); assert.deepEqual(said('advanced'), ['advanced2', 'advanced3', 'fable', 'medium', 'medium', 'medium', 'medium']);
  const blind = flowModel({ skill, rules: rulesT, inForce: null }).findings.filter((f) => f.kind === 'in-force-text');
  assert.deepEqual(blind.filter((f) => f.wordFile !== null), [], 'no word was read: no finding claims one');
  const calm = flowModel({ skill: skill.replace('Models (MEDIUM, in force)', 'Models (MEDIUM)'), rules: null }).findings.filter((f) => f.kind === 'in-force-text' && !f.dated);
  assert.deepEqual(calm, [], 'a reworded line is no longer a finding');
});

test('DOC-T6 s10 sources, fixed lists, and no state between two calls', () => {
  const m = flowModel(); const src = Object.fromEntries(m.sources.map((s) => [s.key, s.read]));
  assert.deepEqual(src, { skill: true, guard: true, rules: true, desk: true });
  const none = flowModel({ guard: null, rules: null }); assert.deepEqual(none.sources.filter((s) => !s.read).map((s) => s.key).sort(), ['guard', 'rules']);
  assert.deepEqual(m.notDrawn, ['exceptions for single tickets', 'a level marked as a reading in the skill text']);
  assert.deepEqual(m.notCompared, ["the guard's own model tables", 'the model line of the agent files']);
  const strip = ({ at, ...x }) => x; assert.deepEqual(strip(flowModel()), strip(m));
  assert.doesNotThrow(() => JSON.stringify(m)); assert.equal('inForce' in m, false, 'the level in force is added per request');
});
