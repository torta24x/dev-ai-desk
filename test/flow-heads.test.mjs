// FLW-T61 FLW-T62 FLW-T63 FLW-T64 [sev:high] Dev Desk T-0094 (T-0126, T-0133, T-0097): one source for column heads, build column words, text inside each shape, shape marks.
// Owner words (T-0094, 2026-12-05, verbatim): "Even if it is just passing the prompt and it accepting as it is, we should still need to show to
// Fable branches, show exactly each and every node of the process in the dev desk. Nothing should be skipped. Even there is nothing to show,
// accept it as it is. It should be shown exactly with all the"
// Owner words (T-0133, 2026-12-14, verbatim): "different node need to have different shapes. So the starting node is fine, but the review node, the
// code node, the planning node need to be different shape altogether."
// T-0126 (prompt, no owner words): "Column head words live in chainflow.js ADV/MED, flow.js LOOP_HEAD and more; one source for column heads."
// FLW-T61 flow.js holds no LOOP_HEAD and no 'BUILD (OPUS)' literal; layout.columns labels come from CF.columnHeads(graph) (medium, advanced, both, no flow).
// FLW-T62 a column 3 holding a plain helper (one band) and build W0, W1 (another band) is headed BUILD..., never "HELPER AGENTS (ONE TASK EACH)".
// FLW-T63 every text, badge and PROMPT pill of a card of each of the 10 step kinds lies inside textBox(kind, 256, 76) horizontally; final stays at x 14.
// FLW-T64 marks(kind, w, h) elements are drawn after .fbox with class fmark; none for kind null.
// Seams: public/flow.js layoutFlow + drawFlow, public/chainflow.js columnHeads (contract C2), public/flowshapes.js textBox and marks (C1, C4).
// Red before the build: columnHeads, textBox and marks do not exist (W3 and W2 write them, W1 consumes them).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import * as F from '../public/flow.js';
import * as CF from '../public/chainflow.js';
import * as S from '../public/flowshapes.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OPUS = { colour: 'green', model: 'claude-opus-5-5' };
const T = 'T-9401';
const head = (flow, t = T) => [{ id: `ask:${t}`, kind: 'ask', ticket: t, label: 'ZZ probe ask' }, { id: `ticket:${t}`, kind: 'ticket', ticket: t, label: `${t} ZZ probe`, ...(flow ? { flow } : {}) },
  { id: `L:${t}`, kind: 'lead', ticket: t, agentId: `L:${t}`, label: 'lead', ...OPUS, state: 'ended', blocked: false }];
const ag = (id, role, round, module = null, t = T) => ({ id, kind: 'helper', ticket: t, agentId: id, label: `${role} ${t}: ${role} work`, ...OPUS, state: 'ended', blocked: false,
  loop: { role, round, ...(module ? { module } : {}) } });
const plain = (id, t = T) => ({ id, kind: 'helper', ticket: t, agentId: id, label: id, ...OPUS, state: 'ended', blocked: false });
// a loop chain: plan, check, two builds, two tests, two runs, review, final
function loopGraph(flow, t = T) {
  const nodes = [...head(flow, t), ag('p1', 'plan', 1, null, t), ag('c1', 'check', 1, null, t), ag('bW1', 'build', null, 'W1', t), ag('bW2', 'build', null, 'W2', t), ag('tW1', 'test', null, 'W1', t),
    ag('tW2', 'test', null, 'W2', t), ag('rW1', 'run', 1, 'W1', t), ag('rW2', 'run', 1, 'W2', t), ag('rv', 'review', null, null, t), ag('f1', 'final', 1, null, t)];
  const e = (from, to, loop) => ({ from, to, ...(loop ? { loop } : {}) });
  const edges = [e(`ask:${t}`, `ticket:${t}`), e(`ticket:${t}`, `L:${t}`), e(`L:${t}`, 'p1', 'forward'), e('p1', 'c1', 'forward'), e('c1', 'bW1', 'ready'), e('c1', 'bW2', 'ready'), e('c1', 'tW1', 'ready'),
    e('c1', 'tW2', 'ready'), e('bW1', 'tW1', 'forward'), e('bW2', 'tW2', 'forward'), e('tW1', 'rW1', 'forward'), e('tW2', 'rW2', 'forward'), e('rW1', 'rv', 'forward'), e('rW2', 'rv', 'forward'),
    e('rv', 'f1', 'forward')];
  return { nodes, edges, summary: { active: 0 } };
}
const labels = (g) => F.layoutFlow(structuredClone(g)).columns.map((c) => c.label);

test('FLW-T61 flow.js has no LOOP_HEAD and no BUILD (OPUS) literal; column labels equal CF.columnHeads values for medium, advanced, both and no-flow graphs', () => {
  const src = readFileSync(join(ROOT, 'public/flow.js'), 'utf8');
  assert.equal(src.includes('LOOP_HEAD'), false, 'LOOP_HEAD is gone'); assert.equal(src.includes("'BUILD (OPUS)'"), false, "'BUILD (OPUS)' is gone");
  const med = loopGraph('medium'), adv = loopGraph('advanced', 'T-9402');
  const both = { nodes: [...med.nodes, ...adv.nodes], edges: [...med.edges, ...adv.edges] };
  const none = { nodes: [...head(null), plain('h1')], edges: [{ from: `ask:${T}`, to: `ticket:${T}` }, { from: `ticket:${T}`, to: `L:${T}` }, { from: `L:${T}`, to: 'h1' }] };
  for (const [name, g] of [['medium', med], ['advanced', adv], ['both', both], ['no flow', none]]) {
    const heads = CF.columnHeads(g);
    assert.ok(heads && typeof heads === 'object', `${name}: columnHeads never null`);
    const words = new Set(Object.values(heads));
    for (const l of labels(g)) assert.ok(words.has(l), `${name}: label "${l}" is a columnHeads word`);
  }
  assert.ok(labels(med).includes(CF.columnHeads(med).build), 'medium: the build column carries the build word');
  assert.equal(CF.columnHeads(med).build, 'BUILD (SONNET)'); assert.equal(CF.columnHeads(adv).build, 'BUILD (OPUS)');
  // layoutFlow draws no column that no card uses, so a fixture with no next card has no NEXT column (live behaviour); the words are today's
  assert.deepEqual(labels(none), ['OWNER ASKED', 'TICKET', 'LEAD AGENT', 'HELPER AGENTS (ONE TASK EACH)'], 'a graph with no flow ticket keeps today\'s words');
});

test('FLW-T62 M6: a plain helper in column 3 of one band and build W0, W1 in another: column 3 head starts with BUILD, never "HELPER AGENTS (ONE TASK EACH)"', () => {
  const t2 = 'T-9403';
  const a = { nodes: [...head('medium'), plain('hx')], edges: [{ from: `ask:${T}`, to: `ticket:${T}` }, { from: `ticket:${T}`, to: `L:${T}` }, { from: `L:${T}`, to: 'hx' }] };
  const b = { nodes: [...head('medium', t2), ag('bW0', 'build', null, 'W0', t2), ag('bW1', 'build', null, 'W1', t2)],
    edges: [{ from: `ask:${t2}`, to: `ticket:${t2}` }, { from: `ticket:${t2}`, to: `L:${t2}` }, { from: `L:${t2}`, to: 'bW0', loop: 'ready' }, { from: `L:${t2}`, to: 'bW1', loop: 'ready' }] };
  const l = F.layoutFlow({ nodes: [...a.nodes, ...b.nodes], edges: [...a.edges, ...b.edges] });
  const hx = l.nodes.find((n) => n.id === 'hx'), bw = l.nodes.find((n) => n.id === 'bW0');
  assert.equal(hx.x, bw.x, 'precondition: the plain helper and the build card share column 3');
  const col = l.columns.find((c) => c.x === bw.x);
  assert.match(col.label, /^BUILD/, 'starts with BUILD'); assert.equal(col.label.includes('HELPER AGENTS (ONE TASK EACH)'), false);
});

const KIND_NODE = { plan: ['plan', 1], reprompt: ['plan', 2], check: ['check', 1], context: ['context', 1], build: ['build', null], testwrite: ['test', null], testrun: ['run', 1], review: ['review', null],
  final: ['final', 1], rework: ['rework', 1] };
const num = (v) => Number.parseFloat(v);
function cardOf(kind) {
  const [role, round] = KIND_NODE[kind];
  const n = { id: 'x', kind: 'helper', ticket: T, agentId: 'x', label: `${role} ${T}: a rather long title that has to be cut to fit the card`, ...OPUS, state: 'active', blocked: false, doing: 'reading a long list of things to do',
    loop: { role, round, module: 'W1' }, promptChars: 120, ask: 'a prompt', x: 0, y: 0, w: 256, h: 76 };
  if (role === 'final') n.reviews = ['code-review', 'mattpocock code-review', 'thermo-nuclear review'];
  return n;
}
test('FLW-T63 text, badge and PROMPT pill of a card of each of the 10 step kinds lie inside textBox(kind, 256, 76) horizontally; final review lines stay at x 14', () => {
  assert.equal(Object.keys(KIND_NODE).length, 10);
  for (const kind of Object.keys(KIND_NODE)) {
    const tb = S.textBox(kind, 256, 76); const L = tb.x, R = tb.x + tb.w;
    const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg'); const n = cardOf(kind);
    assert.equal(S.kindOf(n), kind, `${kind}: the fixture is that kind`);
    F.drawFlow(svg, { nodes: [n], edges: [], bands: [], columns: [], width: 300, height: 100 }, { document: doc });
    const g = svg.querySelectorAll('[data-node]')[0]; assert.ok(g, kind);
    for (const t of g.querySelectorAll('text')) {
      if (t.classList.contains('fptext') || t.classList.contains('badgetext')) continue;
      const x = num(t.getAttribute('x')); const len = t.textContent.length;
      assert.ok(x >= L - 0.01, `${kind}: text "${t.textContent}" starts at ${x}, box starts at ${L}`);
      if (t.classList.contains('ft1') || t.classList.contains('ft2') || t.classList.contains('freview')) assert.ok(x + len * 7 <= R + 0.01, `${kind}: "${t.textContent}" ends by ${x + len * 7}, box ends at ${R}`);
    }
    const badge = g.querySelectorAll('.badge')[0]; assert.ok(num(badge.getAttribute('x')) + num(badge.getAttribute('width')) <= R + 0.01, `${kind}: badge inside`);
    assert.ok(num(badge.getAttribute('x')) >= L - 0.01, `${kind}: badge starts inside`);
    const pill = g.querySelectorAll('.fpmark')[0]; const px = num(/translate\(([-\d.]+)/.exec(pill.getAttribute('transform'))[1]);
    assert.ok(px + 54 <= R + 0.01, `${kind}: PROMPT pill right edge ${px + 54} inside ${R}`); assert.ok(px >= L - 0.01, `${kind}: pill inside on the left`);
    if (kind === 'final') { assert.equal(tb.x, 14, 'final text box starts at 14'); for (const t of g.querySelectorAll('.freview')) assert.equal(num(t.getAttribute('x')), 14); }
  }
});

test('FLW-T64 marks(kind, w, h) elements are drawn after .fbox with class fmark; none for kind null', () => {
  assert.deepEqual(S.marks(null, 256, 76), [], 'no marks for no kind');
  const withMarks = Object.keys(KIND_NODE).filter((k) => S.marks(k, 256, 76).length > 0);
  assert.ok(withMarks.includes('final') && withMarks.includes('testwrite'), 'final (inner border) and testwrite (fold line) have marks');
  for (const kind of withMarks) {
    const want = S.marks(kind, 256, 76);
    const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
    F.drawFlow(svg, { nodes: [cardOf(kind)], edges: [], bands: [], columns: [], width: 300, height: 100 }, { document: doc });
    const g = svg.querySelectorAll('[data-node]')[0]; const kids = Array.from(g.children);
    const at = kids.findIndex((k) => k.classList.contains('fbox')); const marks = kids.filter((k) => k.classList.contains('fmark'));
    assert.equal(marks.length, want.length, `${kind}: one drawn mark per marks() entry`);
    for (const m of marks) assert.ok(kids.indexOf(m) > at, `${kind}: mark drawn after the box`);
    assert.deepEqual(marks.map((m) => m.tagName.toLowerCase()), want.map((w) => w.tag), `${kind}: tags match`);
  }
  const plainNode = { id: 'p', kind: 'helper', ticket: T, agentId: 'p', label: 'helper', ...OPUS, state: 'ended', blocked: false, x: 0, y: 0, w: 256, h: 76 };
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  F.drawFlow(svg, { nodes: [plainNode], edges: [], bands: [], columns: [], width: 300, height: 100 }, { document: doc });
  assert.equal(svg.querySelectorAll('.fmark').length, 0, 'a card with no kind has no mark');
});
