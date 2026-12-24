// BRN-T45 [sev:med] Dev Desk T-0208 clarity 2: words in place of letters, "n steps" and a bare "differs" (public/branch-progress.js, public/branch-graph.js).
// Owner words (2026-12-22, verbatim): 16:20 "the curretn dev desk barch UI is more confusion , use playwrite to agive acces sto a agent haiku withjout any context ... then you improvide on it 2 tmes"
// 17:27 "use more meuted color for backround"
// BRN-T45 s1 "differs from GitHub"; the four sentences of a base branch name their project and stay within 60 characters. s2 the word of a round of agent steps, and its count.
// BRN-T45 s3 a letter only when it is asked for. s4 no sentence and no short word says "Base" or "differs" alone. s5 the key line. s6 the window's graph: a round says what the agents did, what is still to come says "Not yet".
// Changed 12-24 (T-0235), owner: "the representation seems the other way around", "As of now, it is not clear": s5 the key line of the Dial says the new direction.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { NOT_FINISHED, NOW as SHAPES_NOW, shapes } from './brn-shapes.mjs';

const P = await import('../public/branch-progress.js'); const G = await import('../public/branch-graph.js');
const c = (s, tone, word = s, note = '') => ({ s, tone, word, at: null, note }); const none = c('none', 'none');
const trunk = (pushed, repo) => ({ state: 'open', branch: 'main', repo, cells: { local: c('trunk', 'info'), pushed, main: c('trunk', 'info') } }); const text = (...a) => P.sentenceOf(trunk(...a)).text;

test('BRN-T45 s1 a base branch names its project, and the difference names GitHub', () => {
  assert.equal(G.plainWord('differs'), 'differs from GitHub');
  const four = [[c('na', 'na'), 'Nothing to do here'], [c('behind', 'run', '27 unpushed'), '27 commits not pushed. Next: push'], [c('differs', 'info'), 'Differs from GitHub. Next: compare them'], [c('unread', 'unknown'), 'GitHub was not read']];
  for (const [cell, rest] of four) {
    assert.equal(text(cell, 'blog'), `Base branch of blog. ${rest}`); assert.equal(text(cell), `Base branch. ${rest}`);
    for (const n of [24, 40]) { const t = text(cell, 'p'.repeat(n)); assert.ok(t.length <= 60, `${t.length} ${t}`); assert.ok(t.endsWith(rest)); if (n === 40) assert.equal(t, `Base branch. ${rest}`); }
  }
  assert.equal(P.sentenceOf(trunk(c('differs', 'info'), 'x')).group, 'base');
  assert.equal(P.sentenceOf({ state: 'open', cells: { local: c('commits', 'good'), pushed: c('differs', 'info') } }).text, 'Differs from GitHub. Next: compare them');
});

test('BRN-T45 s2 what a round of agent steps did', () => {
  assert.equal(G.roundWord(['context', 'context']), 'Code read'); assert.equal(G.roundWord(['run']), 'Tests run'); assert.equal(G.roundWord(['rework', 'run', 'review']), 'Fixes');
  assert.equal(G.roundWord(['plan', 'check', 'build', 'test', 'run']), 'Plan and build'); assert.equal(G.roundWord(['rework', 'build', 'run']), 'Plan and build'); assert.equal(G.roundWord(['review', 'final']), 'Agent work');
  for (const odd of [[], ['constructor'], ['step', 'step'], [undefined]]) assert.equal(G.roundWord(odd), 'Agent work');
  assert.equal(G.stepCount(1), '1 agent step'); assert.equal(G.stepCount(7), '7 agent steps');
});

test('BRN-T45 s3 a letter only when it is asked for', () => {
  const d = makeDocument(); const letters = (...a) => G.point(d, { role: 'build', state: 'done' }, ...a).querySelectorAll('.bgletter').length;
  assert.equal(letters(), 0); assert.equal(letters(true), 0); assert.equal(letters(false, true), 1);
});

test('BRN-T45 s4 no word stands alone that needs a second one', () => {
  const rows = [...shapes(), ...Object.entries(NOT_FINISHED())].map(([, r]) => r); for (const p of [none, c('behind', 'run', '2 unpushed'), c('differs', 'info'), c('unread', 'unknown')]) rows.push(trunk(p, 'x'));
  for (const r of rows) for (const t of [P.sentenceOf(r, SHAPES_NOW).text, P.shortOf(r, SHAPES_NOW).text]) { assert.doesNotMatch(t, /\bBase\b(?! branch)/); assert.doesNotMatch(t, /differs?\b(?! from)/i); }
  const short = (r) => P.shortOf(r).text; assert.equal(short(trunk(none)), 'Base branch'); assert.equal(short(trunk(c('behind', 'run', '2 unpushed'))), 'Base branch, not pushed');
  const pr = (more) => short({ state: 'stuck', cells: { local: c('commits', 'good'), pushed: c('pushed', 'good'), pr: c('open', 'good'), ci: c('green', 'good'), ...more } });
  assert.deepEqual([pr(), pr({ review: c('approved', 'good') }), pr({ pr: c('draft', 'info') }), pr({ pushed: c('behind', 'run', '3 unpushed') })], ['Review needed', 'Ready to merge', 'Draft, mark ready', 'Not pushed']);
});

test('BRN-T45 s5 the key line of each view and its four signs', () => {
  // T-0235 (12-24), owner: "the representation seems the other way around", "As of now, it is not clear"
  assert.deepEqual(P.KEY_LINES, { dial: 'One line = one branch. It starts at the rim and moves in. The centre = deployed.', stages: 'One row = one branch. Further right = further along.', yard: 'One track = one branch. Further right = further along. A shut gate = it waits.' /* 12-23, the 3D view */ });
  assert.deepEqual(P.KEY_SHAPES, { early: 'already there, branch not finished', unread: 'could not be read', skipped: 'step skipped' }, 'the shapes of the 3D view'); assert.doesNotMatch(Object.values(P.KEY_SHAPES).join(), /[A-Z]{2}|stage|milestone|early/);
  assert.deepEqual(P.KEY_SIGNS, [['here', 'here now'], ['check', 'passed or finished'], ['bad', 'failed'], ['stuck', 'waits for a person']]);
});

test('BRN-T45 s6 the window of a base branch has no line "trunk"', () => {
  const ids = ['local', 'pushed', 'main']; const row = { ...trunk(c('pushed', 'good')), at: 'main', trail: { git: [['commit', 1797900000, null]], steps: [] } }; row.cells.main.at = 1797900000_000; const rows = G.graphRows({ row, stages: ids.map((id) => ({ id, label: id })), base: 'main' });
  assert.ok(!rows.some((r) => /trunk/.test(`${r.word} ${r.label}`)), rows.map((r) => r.word).join()); assert.ok(!rows.some((r) => !r.ahead && r.stages.includes('main')));
  const bare = G.graphRows({ row: { ...row, trail: null }, stages: ['local', 'pushed', 'dev', 'main'].map((id) => ({ id, label: id })), base: 'main' }); assert.deepEqual(bare.map((r) => r.stage), ['local', 'pushed'], 'nothing was merged into it, also before its life is read');
});
test('BRN-T45 s6 before its life is read, a branch in use that is not merged does not show "In dev" as reached', () => {
  const ids = ['local', 'dev', 'deployed', 'main']; const row = { state: 'open', at: 'deployed', trail: null, cells: { local: c('commits', 'good'), dev: none, deployed: c('live', 'good'), main: none } }; const rows = G.graphRows({ row, stages: ids.map((id) => ({ id, label: id })) }); assert.deepEqual(rows.map((r) => r.ahead), [false, true, false, true]);
  row.cells.dev = c('unread', 'unknown'); assert.equal(G.graphRows({ row, stages: ids.map((id) => ({ id, label: id })) })[1].ahead, true, 'not read is not reached');
});
test('BRN-T45 s6 the lines of the window', () => {
  const T = 1797900000; const cells = Object.fromEntries(['local', 'proof', 'pushed', 'pr', 'ci', 'review', 'dev', 'deployed', 'main'].map((id) => [id, none])); const row = { state: 'open', at: 'local', cells: { ...cells, local: c('commits', 'good') }, trail: { git: [['cut', T, null], ['commit', T + 1, null]], steps: ['plan', 'check', 'build', 'test', 'run'].map((r, i) => [r, T + 60 * (i + 1), 1000, 'done', null]) } };
  const stages = Object.keys(cells).map((id) => ({ id, label: id })); const rows = G.graphRows({ row, stages }); const round = rows.find((r) => r.group && r.step);
  assert.deepEqual([round.word, round.note], ['Plan and build', '5 agent steps']); assert.equal(rows.at(-1).note, 'Not yet: Pull request, CI tests, In dev, In use, In main');
  const d = makeDocument(); const g = G.drawGraph({ document: d }); g.set({ row, stages, events: null, base: 'dev' }); assert.equal(g.list.querySelectorAll('.bgletter').length, 0); assert.match(g.legend.textContent, /agent step/); assert.doesNotMatch(g.legend.textContent, /work step/);
});
