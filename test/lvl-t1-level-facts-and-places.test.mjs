// LVL-T1 [sev:high] Dev Desk T-0330: what the read table says of each chain level, and where each step stands (public/docs-flow-layout.js).
// Owner words (2026-12-29, verbatim): "I think documentation needs an update. So we have the advanced L1, L2, L3 versions of things that is not reflected anywhere. I need it to be like a graph format. Like how we have created a deployment graph, the similar way it has to be there with slight level of animation. Think it from a customer user perspective, it is very difficult."
// LVL-T1 s1 the made-up skill of today has one arrow without a sentence. s2 the counts of each level, the top model. s3 a changed cell changes one step; an unreadable one is counted nowhere.
// LVL-T1 s4 a box stands at the same place on every table; none covers another; three forms by width (ruling R9). s5 no arrow of the desk is lost; plan to check is one edge and two arrows (R12); the way of the dot.
// LVL-T1 s6 under 1270 px a list, in the order of the work. s7 no model and no level is typed in the code of the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_LEGEND, FLOWS } from '../public/chainflow.js';
import { cuts, overlaps, outside, pathPoints } from './doc-geo.mjs';
import { flowModel as read, skillText, AS_TODAY } from './fixtures/docs/chain.mjs';
import { COUNT, has, later, LIB, model, SET, STEPS, TABLE } from './lvl-lib.mjs';

const facts = (m) => { has(LIB, 'levelFacts'); const f = LIB.levelFacts(m); assert.ok(f?.levels?.length, 'levelFacts gives levels'); return f; };
const place = (m, w) => { has(LIB, 'layoutLevels'); const l = LIB.layoutLevels(m, { w }); assert.ok(l?.boxes?.length, `layoutLevels gives boxes at ${w}`); return l; };
const at = (f, flow) => f.levels.find((l) => l.flow === flow); const stepOf = (l, role, again = false) => l.steps.find((s) => s.role === role && (role !== 'plan' || later(s) === again));
const word = (s) => (s.model == null ? null : `${s.model[0].toUpperCase()}${s.model.slice(1)}${s.effort ? `, ${s.effort} effort` : ''}`);
const WIDE = 1872, SMALL = 1318;
const OTHER = { cells: { 'build/advanced2': 'haiku', 'plan2/medium': 'zeta', 'run/advanced3': 'see below', 'rewrite/advanced': 'sonnet, effort high' } };

test('LVL-T1 s1 the skill of today: one arrow without a sentence, run to review; the older fixture has none', () => {
  const m = read({ skill: skillText({ replace: AS_TODAY }) }); assert.deepEqual(m.unread.map((u) => [u.what, u.guard]), [['said', 'green']]); const e = (to, after) => m.edges.find((x) => x.from === 'run' && x.to === to && (x.after ?? null) === after);
  assert.equal(e('review', null).said ?? null, null); assert.ok(e('final', 'rework').said?.line > 0, 'after a fix is said'); assert.deepEqual(read().unread, []);
});

test('LVL-T1 s2 the four levels that can be set, 11 steps each, and how many each model does', () => {
  const f = facts(model()); assert.equal(f.total, 11); assert.deepEqual(f.levels.map((l) => l.flow), SET, 'no retired level'); assert.deepEqual([...f.models].sort(), ['fable', 'haiku', 'opus', 'sonnet']); assert.deepEqual([f.top, f.rising], ['fable', true]); assert.deepEqual(f.levels.filter((l) => l.inUse).map((l) => l.flow), ['advanced2']);
  for (const flow of SET) { const l = at(f, flow); assert.equal(l.steps.length, 11); assert.deepEqual(Object.fromEntries(['fable', 'opus', 'sonnet', 'haiku'].map((k) => [k, l.count[k] ?? 0])), COUNT[flow], flow); assert.deepEqual(STEPS.map(([r, a]) => word(stepOf(l, r, a))), TABLE[flow], flow); }
  assert.deepEqual(facts(model({ force: null })).levels.filter((l) => l.inUse), [], 'no level in use when the word cannot be read');
});

test('LVL-T1 s2 a step is marked as changed against the level before it, by model or by effort', () => {
  const f = facts(model()); const marked = (flow) => at(f, flow).steps.filter((s) => s.changed).map((s) => s.role).sort();
  assert.deepEqual(marked('medium'), [], 'the first level has nothing before it'); assert.deepEqual(marked('advanced'), ['build', 'check', 'context', 'plan', 'rework']) /* 12-29 (T-0390): test Sonnet and run Haiku are the same as at Medium, so not marked */; assert.deepEqual(marked('advanced2'), ['context', 'final', 'review']); assert.deepEqual(marked('advanced3'), ['build', 'rework', 'rewrite', 'run', 'test']);
  const g = facts(model({ cells: { 'plan1/advanced': 'fable, effort high' } })); assert.equal(stepOf(at(g, 'advanced'), 'plan').changed, true, 'the same model with another effort');
});

test('LVL-T1 s2 the top model is the one with the most steps at the last level; not every table rises', () => {
  const f = facts(model({ cells: Object.fromEntries(['rewrite', 'plan1', 'plan2', 'check', 'context', 'build', 'test'].map((r) => [`${r}/advanced3`, 'opus'])) })); assert.deepEqual([f.top, f.rising], ['opus', false], 'opus does 5, 7, 4 and 8 steps');
});

test('LVL-T1 s3 a changed cell changes that step, its count and its mark, and nothing else', () => {
  const f = facts(model({ cells: { 'run/advanced2': 'opus' } })), l = at(f, 'advanced2'); assert.deepEqual([word(stepOf(l, 'run')), stepOf(l, 'run').changed, l.count.opus, l.count.haiku ?? 0], ['Opus', true, 4, 0]); /* 12-29 (T-0390): run is Haiku at L2 now, so the changed cell is Opus (L2 has 3 Opus steps, so 4) */
  for (const flow of ['medium', 'advanced', 'advanced3']) assert.deepEqual(STEPS.map(([r, a]) => word(stepOf(at(f, flow), r, a))), TABLE[flow], flow);
});
test('LVL-T1 s3 a cell that cannot be read is no model, in no count, and no change on either side', () => {
  const f = facts(model({ cells: { 'run/advanced2': 'see below' } })), l = at(f, 'advanced2'), s = stepOf(l, 'run'); assert.equal(s.model ?? null, null); assert.ok(s.unread); assert.equal(Object.values(l.count).reduce((a, b) => a + b, 0), 10); assert.equal(l.count.haiku ?? 0, 0); assert.deepEqual([s.changed, stepOf(at(f, 'advanced3'), 'run').changed], [false, false]);
});

test('LVL-T1 s4 11 steps and 2 caps; the same place on every table; no box over another', () => {
  for (const w of [WIDE, SMALL]) {
    const all = [model(), model({ force: 'medium' }), model(OTHER), model({ force: null, cells: { 'plan1/medium': 'see below', 'review/advanced': 'haiku' } })].map((m) => place(m, w)); const [a] = all; const spot = (l) => l.boxes.map((b) => [b.id, b.x, b.y, b.w, b.h]);
    assert.deepEqual([a.mode, a.boxes.filter((b) => b.type === 'step').length, a.boxes.filter((b) => b.type === 'cap').length], ['graph', 11, 2]); for (const [r, again] of STEPS) assert.equal(a.boxes.filter((b) => b.type === 'step' && b.role === r && (r !== 'plan' || later(b) === again)).length, 1, `${r} ${again}`);
    for (const l of all.slice(1)) assert.deepEqual(spot(l), spot(a), `the same places at ${w}`); assert.deepEqual(overlaps(a.boxes), []); assert.deepEqual(outside(a.boxes, a.w, a.h), []);
    const row = (n) => a.boxes.filter((b) => b.row === n); assert.equal(new Set(row(0).map((b) => b.y)).size, 1, 'the main path is straight'); assert.deepEqual([...row(0)].sort((p, q) => p.x - q.x).map((b) => b.role ?? b.at), ['start', 'rewrite', 'plan', 'check', 'build', 'run', 'review', 'final', 'end']);
  }
});
test('LVL-T1 s4 three forms by width: the whole path stands at 92 percent or more, without a pan', () => {
  const m = model(); const form = (w) => { const l = place(m, w), b = l.boxes[0]; return [l.mode, b.w, b.h]; };
  assert.deepEqual([form(1872), form(1720)], [['graph', 180, 84], ['graph', 180, 84]]); assert.deepEqual([form(1719), form(1318), form(1270)], Array(3).fill(['graph', 132, 76])); assert.equal(place(m, 1269).mode, 'list');
  for (const w of [1720, 1872, 1270, 1318, 1719]) { const l = place(m, w); assert.ok(w / l.w >= 0.92, `at ${w} the picture is ${l.w} wide`); }
});

const key = (e) => `${e.from}>${e.to}${e.after ? ' after' : ''}`;
test('LVL-T1 s5 every arrow of the desk is drawn; plan to check from both plans; the way back ends at the plan of a later round', () => {
  for (const w of [WIDE, SMALL]) {
    const m = model(), l = place(m, w); assert.deepEqual([...new Set(l.arrows.map(key))].sort(), m.edges.map(key).sort()); assert.deepEqual([l.unrouted, l.unplaced], [[], []]); assert.equal(l.arrows.length, m.edges.length + 1); assert.equal(l.arrows.filter((a) => key(a) === 'plan>check').length, 2);
    const kinds = Object.fromEntries(l.arrows.map((a) => [key(a), a.kind])); for (const k of ['check>plan', 'check>context', 'context>plan', 'run>plan', 'final>rework', 'rework>run']) assert.equal(kinds[k], 'back', k); assert.equal(kinds['run>final after'], 'after'); for (const k of ['start>rewrite', 'plan>check', 'check>build', 'test>run', 'run>review', 'final>end']) assert.equal(kinds[k], 'forward', k);
    const again = l.boxes.find(later); for (const k of ['check>plan', 'context>plan', 'run>plan']) { const [x, y] = l.arrows.find((a) => key(a) === k).points.at(-1); assert.ok(x >= again.x - 1 && x <= again.x + again.w + 1 && y >= again.y - 1 && y <= again.y + again.h + 1, `${k} ends at Plan again`); }
  }
});
test('LVL-T1 s5 no arrow goes through a box', () => {
  for (const w of [WIDE, SMALL]) { const l = place(model(), w); const bad = []; for (const a of l.arrows) for (const b of l.boxes) a.points.slice(1).forEach((p, i) => { if (cuts(a.points[i], p, b)) bad.push(`${key(a)} through ${b.id}`); }); assert.deepEqual([...new Set(bad)], [], `at ${w}`); }
});
test('LVL-T1 s5 what has no place is named, not lost; without a later round the ways back end at Plan', () => {
  const m = model(); m.edges.push({ from: 'final', to: 'start', kind: 'back', guard: 'moon', src: { key: 'desk' }, said: null }); for (const l of m.levels) if (l.steps.length) l.steps.push({ role: 'sweep', variant: null, model: 'opus', effort: null, src: null }); const l = place(m, WIDE); assert.equal(l.unrouted.length, 1); assert.match(l.unplaced.join(), /sweep/); assert.ok(!l.arrows.some((a) => a.guard === 'moon'));
  const one = place(model({ drop: ['plan2'] }), WIDE); assert.ok(!one.boxes.some(later)); const plan = one.boxes.find((b) => b.role === 'plan'); assert.equal(one.arrows.filter((a) => key(a) === 'plan>check').length, 1); for (const k of ['check>plan', 'run>plan']) { const [x, y] = one.arrows.find((a) => key(a) === k).points.at(-1); assert.ok(x >= plan.x - 1 && x <= plan.x + plan.w + 1 && y >= plan.y - 1 && y <= plan.y + plan.h + 1, `${k} ends at Plan`); }
});
test('LVL-T1 s5 the way of the dot: along the main path, from the middle of the first cap to the middle of the last', () => {
  for (const w of [WIDE, SMALL]) { const l = place(model(), w), p = pathPoints(l.way), mid = (b) => [b.x + b.w / 2, b.y + b.h / 2]; const [a, z] = ['start', 'end'].map((x) => l.boxes.find((b) => b.at === x)); assert.deepEqual(p[0], mid(a)); assert.deepEqual(p.at(-1), mid(z)); assert.equal(new Set(p.map((q) => q[1])).size, 1, 'straight'); }
});

test('LVL-T1 s6 under 1270 px a list in the order of the work', () => {
  for (const w of [390, 1269]) { const l = place(model(), w); assert.equal(l.mode, 'list'); assert.deepEqual(l.boxes.map((b) => b.at ?? (later(b) ? 'plan again' : b.role)), ['start', 'rewrite', 'plan', 'plan again', 'check', 'context', 'build', 'test', 'run', 'review', 'final', 'rework', 'end']); }
});

test('LVL-T1 s7 no model word and no level word is typed in the code of the page', () => {
  const models = DEFAULT_LEGEND.flatMap((l) => l.models); assert.ok(models.length >= 4);
  for (const f of ['docs.js', 'docs-flow.js', 'docs-flow-layout.js']) {
    const code = readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;{}()])\/\/[^\n]*/g, '$1'); assert.ok(code.includes('export'), f);
    for (const w of models) assert.ok(!new RegExp(`\\b${w}\\b`, 'i').test(code), `${f} holds the model word ${w}`); for (const w of FLOWS) assert.ok(!new RegExp(`(['"\`])${w}\\1`).test(code), `${f} holds the level word ${w}`); assert.ok(!/Advanced L\d|\bL[123]\b/.test(code), `${f} holds a level name`);
  }
});
