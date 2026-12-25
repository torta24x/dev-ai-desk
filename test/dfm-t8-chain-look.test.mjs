// DFM-T8 [sev:mid] Dev Desk T-0251: the chain modes of the Docs tab in the look of the file boxes (public/docs-flow.js, public/docs-flow.css, public/docs-box.css).
// Owner words (2026-12-24, verbatim): "even improvis ethe doc with better view to undersntad relation better use AC ERP uml diagram stup"
// DFM-T8 s1 on all five levels a step is one button with a title row (the role) and a row (model, effort), at the place of the layout. s2 a second row says what the level in force has.
// DFM-T8 s3 a step that could not be read says so and looks different. s4 the look, from the css in 3 themes: edge and tint of the model colour, ground, radius and shadow of a file box; the parts fit the height; hover keeps the tint.
// DFM-T8 s5 filled heads of 9 px in the tone of the line, loops amber. What DOC-T10 and DOC-T11 hold is not said again here; they stay as they are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BIG, byId, data, every, flowModel, LEVELS, pathPoints, SMALL, text } from './doc-geo.mjs';
import { makeDocument } from './fake-dom.mjs';
import { contrast, makeSheets, pageSheets } from './fixtures/docs/css.mjs';
import { layoutFlow } from '../public/docs-flow-layout.js';
import { drawFlow } from '../public/docs-flow.js';

const SHEETS = pageSheets(); const cls = (n, c) => every(n).filter((x) => x.classList.contains(c));
function show(flow, { model = flowModel(), w = BIG.w, theme = 'dark' } = {}) {
  const document = makeDocument(); const html = document.createElement('html'); html.dataset.theme = theme; document.body.append(html); const host = document.createElement('div'); html.append(host); const lay = layoutFlow(model, flow, { w }); const calls = [];
  drawFlow(host, lay, { document, model, flow, inForce: model.inForce, onLevel() {}, onSource: (s) => calls.push(s.line), onList() {} }); const steps = byId(host, 'docs-step');
  return { document, host, lay, steps, calls, step: (role, variant = null) => steps.find((s) => data(s, 'role') === role && data(s, 'variant') === variant) };
}
const rows = (s) => cls(s, 'uml-row').map(text); const head = (s) => { const h = cls(s, 'uml-head'); assert.equal(h.length, 1, `one title row in ${text(s)}`); return h[0]; };
// typed from the table of the owner of 2026-12-24: rewrite, plan r1, plan r2+, check, context, build, rework, test, run, review, final
const OF = {
  medium: ['opus, medium', 'fable', 'opus', 'opus', 'sonnet', 'sonnet, medium', 'sonnet, medium', 'sonnet', 'haiku', 'opus', 'opus'], advanced: ['opus, medium', 'fable', 'fable', 'fable', 'opus', 'opus', 'opus', 'opus', 'sonnet', 'opus', 'opus'],
  advanced2: ['opus, medium', 'fable', 'fable', 'fable', 'fable', 'opus', 'opus', 'opus', 'sonnet', 'fable', 'fable'], advanced3: Array(11).fill('fable'), fable: Array(11).fill('fable'),
};
const ROLES = [['rewrite'], ['plan', 'r1'], ['plan', 'r2+'], ['check'], ['context'], ['build'], ['rework'], ['test'], ['run'], ['review'], ['final']];

test('DFM-T8 s1 every step on five levels: a title row with the role, a row with model and effort, at its place', () => {
  assert.deepEqual(LEVELS, Object.keys(OF));
  for (const flow of LEVELS) for (const { w } of [BIG, SMALL]) {
    const p = show(flow, { w }); assert.equal(p.steps.length, 11); const got = ROLES.map(([r, v]) => p.step(r, v)); assert.ok(got.every(Boolean), flow); assert.deepEqual(got.map((s) => rows(s)[0]), OF[flow], flow); assert.deepEqual(got.map((s) => text(head(s))), ROLES.map((r) => r.join(' ')), flow);
    for (const s of p.steps) {
      assert.equal(s.tagName, 'BUTTON'); assert.ok(s.classList.contains('dfw-step') && s.classList.contains('uml-box')); assert.ok(!every(s).some((n) => /^(button|a)$/i.test(n.tagName) || n.getAttribute('tabindex') !== null), 'one tab stop'); assert.ok(every(s).every((n) => /^(span|#text)$/i.test(n.tagName)), 'spans only inside a button'); assert.ok(every(s).indexOf(head(s)) < every(s).indexOf(cls(s, 'uml-row')[0]), 'the title row first');
      const b = p.lay.boxes.find((x) => x.type === 'step' && x.role === data(s, 'role') && (x.variant ?? null) === data(s, 'variant')); assert.deepEqual(['x', 'y', 'w', 'h'].map((k) => s.style.getPropertyValue(`--${k}`)), [b.x, b.y, b.w, b.h].map((v) => `${v}px`)); assert.equal(b.h, rows(s).length === 2 ? 62 : 48);
    }
  }
});
test('DFM-T8 s1 a click on the title row and on a row opens the source line, once', async () => { const p = show('medium'); const s = p.step('rewrite'); for (const n of [head(s), cls(s, 'uml-row')[0]]) await p.document.fire(n, 'click'); assert.deepEqual(p.calls, [23, 23]); });
test('DFM-T8 s2 a second row says what the level in force has, only where it differs', () => {
  const p = show('medium'); assert.deepEqual(ROLES.map(([r, v]) => rows(p.step(r, v))[1] ?? null), [null, null, 'in force: fable', 'in force: fable', 'in force: fable', 'in force: opus', 'in force: opus', 'in force: opus', 'in force: sonnet', 'in force: fable', 'in force: fable']);
  assert.ok(show('advanced2').steps.every((s) => rows(s).length === 1)); assert.ok(show('medium', { model: flowModel(null) }).steps.every((s) => rows(s).length === 1), 'no level in force, no second row');
});

const broken = () => { const m = flowModel(); Object.assign(m.levels[0].steps.find((s) => s.role === 'run'), { model: null, effort: null, unread: 'cell not recognised' }); return m; };
test('DFM-T8 s3 a step that could not be read', () => {
  const p = show('medium', { model: broken() }); const s = p.step('run'), good = p.step('test'); assert.equal(text(head(s)), 'run'); assert.equal(rows(s)[0], 'could not be read'); const css = makeSheets(SHEETS); const line = (n) => `${css.raw(n, 'border')} ${css.raw(n, 'border-style')}`; assert.match(line(s), /dashed/); assert.doesNotMatch(line(good), /dashed/); assert.notEqual(css.get(head(s), 'background-color'), css.get(head(good), 'background-color'), 'no model, no tint of a model');
});

const px = (v) => parseFloat(v); const MODEL = { fable: '--m-fable', opus: '--m-opus', sonnet: '--m-other', haiku: '--m-haiku' };
for (const theme of ['dark', 'light', 'warm']) test(`DFM-T8 s4 ${theme}: edge and tint of the model, the rest as a file box, all parts inside`, () => {
  const p = show('medium', { theme }); const css = makeSheets(SHEETS), hover = makeSheets(SHEETS, ['hover']); const tints = new Map();
  for (const s of p.steps) {
    const v = (k) => css.custom(s, k), h = head(s), name = text(h); const edge = css.get(s, 'border-left-color'), tint = css.get(h, 'background-color'); assert.equal(px(css.get(s, 'border-left-width')), 4, name); assert.equal(edge, v(MODEL[data(s, 'model')]), `${name}: the edge has the colour of ${data(s, 'model')}`); assert.ok(contrast(edge, v('--surface')) >= 3, `${name}: edge ${contrast(edge, v('--surface')).toFixed(2)}`); assert.ok(tint, `${name}: the title row has a tint`); tints.set(data(s, 'model'), tint);
    assert.equal(css.get(s, 'background-color'), v('--surface'), `${name}: ground`); assert.equal(css.raw(s, 'border-radius'), v('--radius'), `${name}: radius`); assert.equal(css.raw(s, 'box-shadow'), v('--elev-1'), `${name}: shadow`);
    const c = contrast(css.get(h, 'color'), tint); assert.ok(c >= 4.5, `${name}: title ${c.toFixed(2)}`); for (const r of cls(s, 'uml-row')) { const t = every(r).filter((n) => n.tagName !== '#TEXT').at(-1) ?? r; assert.ok(contrast(css.get(t, 'color'), v('--surface')) >= 4.5, `${name}: ${text(r)}`); }
    const high = px(css.get(h, 'height')) + cls(s, 'uml-row').reduce((n, r) => n + px(css.get(r, 'height')), 0), room = px(s.style.getPropertyValue('--h')) - 2 * px(css.get(s, 'border-top-width')); assert.ok(high <= room, `${name}: ${high} px of parts in ${room}`); for (const k of ['padding', 'padding-top', 'padding-bottom']) assert.ok(!px(css.raw(s, k) ?? '0'), `${name}: ${k} pushes the parts out`);
    assert.equal(hover.get(h, 'background-color'), tint, `${name}: hover keeps the tint`); assert.equal(hover.get(s, 'border-left-color'), edge, `${name}: hover keeps the edge`);
  }
  assert.equal(new Set(tints.values()).size, 4, 'four models, four tints');
});

test('DFM-T8 s5 heads are filled, 9 px, in the tone of the line; loops are amber', () => {
  const p = show('medium'); const css = makeSheets(SHEETS); const arrows = byId(p.host, 'docs-flow-arrow'); assert.equal(arrows.length, p.lay.arrows.length); const seen = new Set();
  arrows.forEach((g, i) => {
    const [line] = cls(g, 'dfw-line'), [tip] = cls(g, 'dfw-tip'); const loop = Boolean(p.lay.arrows[i].loop); seen.add(loop); const tone = css.get(line, 'stroke'), name = `${data(g, 'from')} > ${data(g, 'to')}`; assert.equal(tone === css.custom(g, '--status-warn'), loop, name); assert.equal(css.get(tip, 'fill'), tone, `${name}: filled in the tone of the line`); assert.equal(css.get(line, 'fill'), 'none', 'the line itself is not filled');
    const d = tip.getAttribute('d'); assert.match(d, /Z\s*$/i, `${name}: closed`); const pts = pathPoints(d), [x, y] = p.lay.arrows[i].points.at(-1); assert.ok(pts.some((q) => Math.hypot(q[0] - x, q[1] - y) < 0.6), `${name}: the tip is at the end`); const back = pts.map((q) => Math.max(Math.abs(q[0] - x), Math.abs(q[1] - y))).filter((n) => n > 0.6); assert.ok(back.length >= 2 && back.every((n) => Math.abs(n - 9) < 0.6), `${name}: 9 px long on both sides: ${back}`);
  });
  assert.equal(seen.size, 2);
});
