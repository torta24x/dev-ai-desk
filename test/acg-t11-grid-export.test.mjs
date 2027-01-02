// ACG-T11 [sev:high] Dev Desk T-0447 (brief 12): Export image of the grid holds the whole grid; nothing to export with no row.
// Owner words (2026-01-02, verbatim): "take best guess by the context and work uninterrupted"
// §1 exportSvg of a grid layout holds the 12 heads, every repo name and every row, also with a search on. Mutant: only the rows inside the stage.
// §2 no head shift in the image. Mutant: the head shift written by paintGrid.
// §3 no row: Export is off with today's words. Mutant: Export left on.
// §4 a prompt, a ticket and a repo of wide letters end inside their column, by the estimated width (no clip in the image). Mutant: cut by the count of letters.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../public/flow.js';
import * as X from '../public/flowexport.js';
import { makeDocument } from './fake-dom.mjs';
import { chains, withEdges, answer, gridPage, byClass, byData, textOf, deepFreeze } from './helpers/grid.mjs';

const V = { fill: 'rgb(10, 20, 30)', stroke: 'rgb(40, 50, 60)', 'stroke-width': '1.6px', 'stroke-dasharray': 'none', opacity: '1', 'font-family': 'sans-serif', 'font-size': '13px', 'font-weight': '600',
  color: 'rgb(1, 1, 1)', 'background-color': 'rgb(247, 249, 252)', 'border-top-style': 'none', 'border-top-color': 'rgb(9, 9, 9)', filter: 'none' };
const getStyle = () => ({ getPropertyValue: (p) => V[p] ?? '' });
const REPOS = ['north-repo', 'south-repo', 'east-repo'];
const big = () => chains(Array.from({ length: 30 }, (_, i) => ({ id: `r${i}`, ask: { repo: REPOS[i % 3], ticket: `T-${i}`, label: `row prompt ${String(i).padStart(2, '0')}` }, agents: [[`ra${i}`, 'build'], [`rb${i}`, 'test']] })));
const words = (xml) => [...xml.matchAll(/>([^<>]+)<\/text>/g)].map((m) => m[1]);

for (const [what, withMatches] of [['no search', false], ['a search on', true]]) {
  test(`ACG-T11 §1 every row, head and repo box is in the image (${what})`, () => {
    const g = deepFreeze(big()); const layout = F.layoutGrid(F.chainRows(g, g.detail), { w: 1840, matches: withMatches ? Object.assign(['ra3'], { has: (x) => x === 'ra3' }) : null }); // array and Set in one: the contract says 'has'
    assert.equal(layout.rows.length, 30); assert.ok(layout.height > 1300, 'taller than any stage');
    const doc = makeDocument(); const act = doc.createElement('div'); act.className = 'act'; doc.body.append(act);
    const out = X.exportSvg({ doc, layout, matches: withMatches ? new Set(['ra3', 'r3|build']) : null, host: act, getStyle, title: 'Flow, all', time: 'now', legend: [], look: { stage: act, title: act, small: act } });
    const w = words(out.xml);
    for (const h of F.GRID_HEADS) assert.ok(w.includes(h), `head ${h}`);
    for (const r of REPOS) assert.ok(w.some((x) => x.startsWith(r)), `repo ${r}`);
    for (let i = 0; i < 30; i++) assert.ok(w.some((x) => x.includes(`row prompt ${String(i).padStart(2, '0')}`)), `row ${i}`);
    assert.ok(out.height >= layout.height); assert.ok(out.width >= layout.width);
    assert.ok(!/translate\([^)]*-\d/.test(out.xml), 'no head shift, no scroll, in the image');
  });
}

test('ACG-T11 §2 the screen heads shift with the scroll, the image heads do not', async () => {
  const p = gridPage({ flow: answer(withEdges(big())) }); await p.ready;
  await p.doc.fire(p.svg(), 'wheel', { deltaY: 300 }); await p.refresh();
  const heads = byClass(p.svg(), 'gheads')[0]; assert.match(heads.getAttribute('transform') ?? '', /translate\(\s*0[\s,]+300/, 'on the screen the heads stay on top');
  p.a.destroy();
});

test('ACG-T11 §3 no row: Export is off with today\'s words', async () => {
  const p = gridPage({ flow: answer({ nodes: [], edges: [] }) }); await p.ready;
  const btn = byClass(p.el, 'fexpbtn')[0];
  assert.equal(btn.disabled, true); assert.equal(btn.title, 'Nothing to export: the graph has no boxes');
  assert.equal(textOf(byClass(p.el, 'fempty')[0]), 'No agent ran in this window.');
  p.a.destroy();
});

test('ACG-T11 §4 wide letters are cut before the next column; plain letters are cut where they were', () => {
  // widths in em of the widest sans fonts for these letters, at 13 px and 11 px
  const em = (s) => [...s].reduce((w, c) => w + (c === '.' ? 0.3 : /[WM@]/.test(c) ? 0.95 : /[A-Z]/.test(c) ? 0.72 : c.codePointAt(0) > 0x2e7f ? 1 : 0.56), 0);
  for (const ch of ['W', 'M', 'N', '\u6f22', '\u{1f600}']) for (const w of [1840, 1000, 390]) {
    const g = chains([{ id: 'a', ask: { repo: ch.repeat(40), ticket: ch.repeat(60), label: ch.repeat(120) }, agents: [['x', null, { kind: 'lead', label: ch.repeat(90) }], ['h', null]] }]);
    const l = F.layoutGrid(F.chainRows(g, g.detail), { w }); const r = l.rows[0]; const at = `${ch} at ${w}`;
    assert.ok(8 + em(r.prompt.label) * 13 <= r.prompt.w, `prompt ${at}`); assert.ok(em(l.repos[0].label) * 13 <= l.repos[0].w, `repo ${at}`);
    assert.ok(8 + em(r.prompt.sub) * 11 <= (w >= 900 ? r.extra.x : r.prompt.x + r.prompt.w) - r.prompt.x, `ticket ${at}`); assert.ok(8 + em(r.lead.label) * 13 <= r.lead.w, `lead ${at}`);
    for (const s of [r.prompt.label, l.repos[0].label]) assert.ok(s.endsWith('...') && !/[\ud800-\udbff]\.\.\.$/.test(s), `whole letters ${at}`);
  }
  const plain = chains([{ id: 'a', ask: { repo: 'r', ticket: 'T-1', label: 'abcde '.repeat(40) }, agents: [['x', 'plan']] }]);
  assert.equal(F.layoutGrid(F.chainRows(plain), { w: 1840 }).rows[0].prompt.label.length, 41, 'floor((313 - 12) / 7.2)');
});
