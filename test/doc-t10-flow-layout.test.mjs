// DOC-T10 [sev:high] Dev Desk T-0241 Docs tab: where everything stands in the flow diagrams (public/docs-flow-layout.js).
// Owner words (2026-12-24, verbatim): "I want you to add doc section in dev desk with UML like diagram for all MD file and links and the strcuture of mdeium , advnce mode as UML diagram"
// DOC-T10 s1 a lane for each model in the order of first use, one lane at level 3; each step stands in the lane of its model; a step with no model has a lane of its own.
// DOC-T10 s2 at 1366 a step is 119 wide and the diagram 1315, at 1920 148 and 1656; whole in the stage at all five levels.
// DOC-T10 s3 steps of one lane and column stack; a marked step is 62 high, another 48; bars of fork and join span build and test.
// DOC-T10 s4 no box over a box, no line through a box that is not its end, both ends on an edge, no line on another line.
// DOC-T10 s5 a guard lies over no step, sign, note or other guard. s6 every road of the model is drawn: from each step the next one can be reached through signs only.
// DOC-T10 s9 the same rules hold for 300 made-up tables: the owner can give any role any model tomorrow.
// DOC-T10 s7 what differs from the level in force. s8 the same input gives the same picture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeDocument } from './fake-dom.mjs';
import { cssRules, flowModel, guardBoxes, labelsOver, LEVELS, looseEnds, outside, overlaps, sharedLines, SIZES, SMALL, throughBoxes } from './doc-geo.mjs';

const get = (f) => import(f).catch((e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; }); const lib = await get('../public/docs-flow-layout.js'), page = await get('../public/docs-flow.js'); const rules = cssRules('docs-flow.css');
const lay = (model, flow, size = SMALL) => { assert.equal(typeof lib.layoutFlow, 'function', 'layoutFlow is not there'); return lib.layoutFlow(model, flow, { w: size.w }); };
const of = (l, ...t) => l.boxes.filter((b) => t.includes(b.type)); const none = (list, why) => assert.deepEqual(list.slice(0, 6), [], `${why}: ${list.length}`);
const role = (b) => b.role ?? b.step?.role, variant = (b) => b.variant ?? b.step?.variant ?? null, modelOf = (b) => (b.step ? b.step.model : b.model) ?? null;
const at = (l, r, v) => { const got = of(l, 'step').filter((b) => role(b) === r && (v === undefined || variant(b) === v)); assert.equal(got.length, 1, `one step ${r} ${v ?? ''}`); return got[0]; };
const SOLID = ['step', 'start', 'end', 'decision', 'fork', 'join', 'note'];
const inside = (b, lane) => b.y >= lane.y - 0.5 && b.y + b.h <= lane.y + lane.h + 0.5;
const all = (f) => { for (const [name, size] of SIZES) for (const force of ['advanced2', 'medium', null]) for (const flow of LEVELS) { const m = flowModel(force); f(m, flow, size, `${name}, ${flow}, in force ${force}`); } };
const drawn = (m, flow, l) => { assert.equal(typeof page.drawFlow, 'function', 'drawFlow is not there'); const document = makeDocument(); const host = document.createElement('div'); document.body.append(host); page.drawFlow(host, l, { document, model: m, flow, inForce: m.inForce, onLevel() {}, onSource() {}, onList() {} }); return host; };

test('DOC-T10 s1 lanes stand in the order in which the models are first used', () => {
  for (const [flow, want] of [['medium', ['opus', 'fable', 'sonnet', 'haiku']], ['advanced', ['opus', 'fable', 'sonnet']], ['advanced2', ['opus', 'fable', 'sonnet']], ['advanced3', ['fable']], ['fable', ['fable']]]) {
    const l = lay(flowModel(), flow); const lanes = of(l, 'lane').sort((a, b) => a.y - b.y); assert.deepEqual(lanes.map(modelOf), want, flow); assert.equal(of(l, 'step').length, 11, flow); for (const s of of(l, 'step')) assert.ok(inside(s, lanes.find((x) => modelOf(x) === modelOf(s))), `${flow}: ${role(s)} in the lane of ${modelOf(s)}`); none(overlaps(lanes), 'lane over lane');
  }
});
test('DOC-T10 s1 a step whose model could not be read has its own lane, the others stay', () => { const m = flowModel(); Object.assign(m.levels[0].steps.find((s) => s.role === 'run'), { model: null, unread: 'cell not recognised' }); const l = lay(m, 'medium'); const lane = of(l, 'lane').filter((b) => modelOf(b) === null); assert.equal(lane.length, 1); assert.ok(inside(at(l, 'run'), lane[0])); assert.equal(of(l, 'step').length, 11); none(overlaps(of(l, ...SOLID)), 'box over box'); });
test('DOC-T10 s2 steps and diagram have the planned width and are whole in the stage', () => all((m, flow, size, why) => {
  const l = lay(m, flow, size); const wide = size === SMALL ? 119 : 148; for (const s of of(l, 'step')) assert.ok(Math.abs(s.w - wide) <= 1, `${why}: step ${s.w}`); const xs = of(l, 'lane', ...SOLID); const span = Math.max(...xs.map((b) => b.x + b.w)) - Math.min(...xs.map((b) => b.x)); assert.ok(Math.abs(span - (size === SMALL ? 1315 : 1656)) <= 3, `${why}: diagram ${span}`);
  none(outside(l.boxes, size.w, size.h - 32 - 28), `${why}: outside`); none(outside(l.arrows.flatMap((a) => a.points.map(([x, y]) => ({ id: `${a.from} > ${a.to}`, x, y, w: 0, h: 0 }))), size.w, l.h), `${why}: line outside`);
}));
test('DOC-T10 s3 a marked step is 62 high, another 48, and steps of one lane and column stack', () => all((m, flow, size, why) => {
  const l = lay(m, flow, size); const force = m.levels.find((x) => x.flow === m.inForce.flow)?.steps; for (const s of of(l, 'step')) { const f = force?.find((x) => x.role === role(s) && x.variant === variant(s)); const mine = m.levels.find((x) => x.flow === flow).steps.find((x) => x.role === role(s) && x.variant === variant(s)); assert.equal(s.h, f && (f.model !== mine.model || f.effort !== mine.effort) ? 62 : 48, `${why}: ${role(s)}`); }
  for (const [a, b] of [[at(l, 'plan', 'r1'), at(l, 'plan', 'r2+')], [at(l, 'check'), at(l, 'context')], [at(l, 'review'), at(l, 'rework')], [at(l, 'build'), at(l, 'test')]]) assert.equal(Math.round(a.x), Math.round(b.x), `${why}: ${role(a)} and ${role(b)} share a column`); assert.ok(at(l, 'test').y > at(l, 'build').y, `${why}: build over test`);
  const order = ['rewrite', 'plan', 'check', 'build', 'run', 'review', 'final'].map((r) => of(l, 'step').find((b) => role(b) === r).x); assert.deepEqual(order, [...order].sort((a, b) => a - b), `${why}: from left to right`);
}));
test('DOC-T10 s3 the bars of fork and join reach from build to test', () => all((m, flow, size, why) => { const l = lay(m, flow, size); const [b, t] = [at(l, 'build'), at(l, 'test')]; for (const type of ['fork', 'join']) { const [bar] = of(l, type); assert.ok(bar, `${why}: ${type}`); assert.ok(bar.w <= 12 && bar.y <= b.y + b.h / 2 && bar.y + bar.h >= t.y + t.h / 2, `${why}: ${type} from ${bar.y} to ${bar.y + bar.h}, build ${b.y}, test ${t.y}`); assert.ok(type === 'fork' ? bar.x + bar.w <= b.x : bar.x >= b.x + b.w, `${why}: ${type} side`); } }));
test('DOC-T10 s4 no box over a box', () => all((m, flow, size, why) => none(overlaps(of(lay(m, flow, size), ...SOLID)), why)));
test('DOC-T10 s4 no line through a box that is not its end, and no loose end', () => all((m, flow, size, why) => { const l = lay(m, flow, size); none(throughBoxes(l.arrows, of(l, ...SOLID)), `${why}: line through box`); none(looseEnds(l.arrows, of(l, ...SOLID)), `${why}: loose end`); }));
test('DOC-T10 s4 no line lies on another line', () => all((m, flow, size, why) => none(sharedLines(lay(m, flow, size).arrows), why)));
test('DOC-T10 s5 a guard lies over no box and over no other guard', () => all((m, flow, size, why) => { const l = lay(m, flow, size); const got = guardBoxes(drawn(m, flow, l), rules); assert.ok(got.length >= 7, `${why}: ${got.length} guards`); none(labelsOver(got, of(l, ...SOLID)), `${why}: guard over box`); none(overlaps(got), `${why}: guard over guard`); none(outside(got, size.w, l.h), `${why}: guard outside`); }));
test('DOC-T10 s6 every road of the model is drawn', () => all((m, flow, size, why) => {
  const l = lay(m, flow, size); const type = new Map(l.boxes.map((b) => [b.id, b])); const ends = (r) => new Set(l.boxes.filter((b) => (r === 'start' || r === 'end' ? b.type === r : b.type === 'step' && role(b) === r)).map((b) => b.id));
  for (const e of m.edges) { const goal = ends(e.to); const seen = new Set(), todo = [...ends(e.from)]; let ok = false; while (todo.length && !ok) { const x = todo.pop(); for (const a of l.arrows.filter((q) => q.from === x)) { if (goal.has(a.to)) { ok = true; break; } if (!seen.has(a.to) && ['decision', 'fork', 'join'].includes(type.get(a.to)?.type)) { seen.add(a.to); todo.push(a.to); } } } assert.ok(ok, `${why}: ${e.from} > ${e.to}`); }
}));
test('DOC-T10 s7 what differs from the level in force', () => {
  assert.equal(typeof lib.diffOf, 'function', 'diffOf is not there'); const m = flowModel(); const level = (f) => m.levels.find((x) => x.flow === f); const n = (f, g = 'advanced2') => { const d = lib.diffOf(level(f), level(g)); return typeof d === 'number' ? d : d.length ?? d.size ?? Object.keys(d).length; };
  assert.deepEqual([n('advanced2'), n('advanced'), n('advanced3'), n('medium')], [0, 3, 5, 9]); assert.equal(n('advanced', 'advanced3'), 8); level('advanced').steps.find((s) => s.role === 'build').effort = 'high'; assert.equal(n('advanced'), 4, 'the effort counts too');
});
test('DOC-T10 s8 the same input gives the same picture and stays as it was', () => { const m = flowModel(); const before = JSON.stringify(m); assert.deepEqual(lay(m, 'medium'), lay(m, 'medium')); assert.equal(JSON.stringify(m), before); });
test('DOC-T10 s9 any table: a box over a box, a line through a box, a guard over a box', () => {
  let seed = 7; const next = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); }; const found = { 'box over box': [], 'line through box': [], 'loose end': [], 'line on line': [], 'guard over box': [], 'guard over guard': [], 'build over test': [] };
  for (let i = 0; i < 300; i++) {
    const m = flowModel(i % 2 ? 'advanced2' : null); const steps = m.levels[0].steps; for (const s of steps) { s.model = ['opus', 'fable', 'sonnet', 'haiku', null][next(i % 5 ? 4 : 5)]; if (!s.model) s.unread = 'cell not recognised'; } if (i % 3 === 0) steps.reverse();
    const l = lay(m, 'medium', SIZES[i % 2][1]); const solid = of(l, ...SOLID); const guards = guardBoxes(drawn(m, 'medium', l), rules); const table = steps.map((s) => `${s.role}${s.variant ?? ''}=${s.model}`).join(' ');
    const add = (k, list) => { if (list.length) found[k].push(`${list[0]} in ${table}`); };
    add('box over box', overlaps(solid)); add('line through box', throughBoxes(l.arrows, solid)); add('loose end', looseEnds(l.arrows, solid)); add('line on line', sharedLines(l.arrows)); add('guard over box', labelsOver(guards, solid)); add('guard over guard', overlaps(guards));
    if (modelOf(at(l, 'build')) === modelOf(at(l, 'test')) && at(l, 'test').y < at(l, 'build').y) add('build over test', ['test stands over build']);
  }
  assert.deepEqual(Object.entries(found).filter(([, v]) => v.length).map(([k, v]) => `${k}: ${v.length} of 300, first: ${v[0]}`), []);
});
