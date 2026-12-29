// DDN-T13 DDN-T14 DDN-T15 DDN-T16 DDN-T17 [sev:high] Dev Desk T-0097: testing per module, the final consolidator, the rework loop and Done, drawn.
// Owner words (2026-12-05, verbatim): "So in the dev desk graph, I think the testing graphs are missing. I'm not sure, are we
// doing testing? So we need to use /tdd as the testing process. Or skill, for each activity or each code developed by any
// module, need to be reviewed and tested using this. And then goes back and forth until it is done. And I think there should
// be a final agent that consolidates all of them, reviews it on its level, so does the /code-review
// /mattpocock-skills:code-review /pstack:thermo-nuclear-code-quality-review complete this, and then we can say and if there
// are any changes, it again goes back to one of the Opus module to rework on it, and then finally when it is done, it shows
// up there."
// DDN-T13 layoutFlow: own columns build < test < run < review < final < done < next, six headers, module rows, rework rows, Done row, no overlap, an old payload keeps its places.
// DDN-T14 drawFlow + flow.css + legend: final card review lines, bottom-row words, placeholder and Done words, rework and clear edges, legend entries, an old payload draws as before.
// DDN-T15 foldLoops + activeOnly: plan rounds fold, final, rework and Done never fold and keep their places; Active now keeps them with the chain.
// Payloads are hand-built in the T-0097 plan section 6 shape (node.loop = {role, round, module?}, kind 'stage' placeholders, done:<T>).
// Re-pin 12-29 (T-0389, owner: "R is for review, D for development ... so that it is very clearly understandable"): a placeholder says "PART W2" (W stays the Rewrite letter, so W2 alone could read as an agent). Same test; the 12-05 ask (testing per module) holds. The bottom row of a card with no name (BUILD W2, REWORK R1 W2) is unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import * as F from '../public/flow.js';
import { DatabaseSync } from 'node:sqlite';
import * as K from '../src/collector.mjs';
import { flowRoute } from '../src/flowapi.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const T = 'T-9001';
const REVIEWS = ['a one', 'b two', 'c three'];
const MODEL = { plan: ['orange', 'claude-fable-5-2'], check: ['orange', 'claude-fable-5-2'], build: ['green', 'claude-opus-5-5'], test: ['green', 'claude-opus-5-5'],
  run: ['blue', 'claude-sonnet-5-5'], review: ['green', 'claude-opus-5-5'], final: ['green', 'claude-opus-5-5'], rework: ['green', 'claude-opus-5-5'] };

// an agent card: role, round (null for build, test, review), module tag or null
function ag(id, role, round, module = null, extra = {}) {
  const [colour, model] = MODEL[role];
  return { id, kind: 'helper', ticket: T, agentId: id, loop: { role, round, ...(module ? { module } : {}) }, colour, model, state: 'ended', blocked: false,
    label: `${role} ${T}${round != null ? ' r' + round : ''}: ${module ? module + ' ' : ''}${role} work`, doing: 'ended', ...extra };
}
function ph(id, role, round, module, state, extra = {}) {
  return { id, kind: 'stage', ticket: T, loop: { role, round, ...(module ? { module } : {}) }, stage: { state, ...(state === 'skipped' ? { by: 'lead' } : {}) },
    label: `${role}: ${state === 'skipped' ? 'skipped by lead' : 'pending'}`, colour: null, model: null, blocked: false, ...extra };
}
const head = () => [{ id: `ask:${T}`, kind: 'ask', ticket: T, label: 'ZZ probe T-0097 final loop' }, { id: `ticket:${T}`, kind: 'ticket', ticket: T, label: `${T} ZZ probe T-0097 final loop` },
  { id: 'L', kind: 'lead', ticket: T, agentId: 'L', label: 'lead', colour: 'green', model: 'claude-opus-5-5', state: 'ended', blocked: false, doing: 'ended' }];
const E = (from, to, loop, label, extra = {}) => ({ from, to, ...(loop ? { loop } : {}), ...(label ? { label } : {}), ...extra });

// State B (plan section 10): two modules, one review, final r1 sends W2 back to rework, run r2 W2, final r2 running.
function stateB() {
  const nodes = [...head(), ag('p1', 'plan', 1), ag('c1', 'check', 1),
    ag('bW1', 'build', null, 'W1'), ag('bW2', 'build', null, 'W2'), ag('tW1', 'test', null, 'W1'), ag('tW2', 'test', null, 'W2'),
    ag('r1W1', 'run', 1, 'W1'), ag('r1W2', 'run', 1, 'W2'), ag('rv', 'review', null),
    ag('f1', 'final', 1, null, { reviews: [...REVIEWS], label: `final ${T} r1: consolidate the module work`, doing: 'reading the three reviews' }),
    ag('rw1', 'rework', 1, 'W2'), ag('r2W2', 'run', 2, 'W2'),
    ag('f2', 'final', 2, null, { reviews: [...REVIEWS], state: 'active', doing: 'working' }),
    ph(`done:${T}`, 'done', null, null, 'pending', { label: 'done: pending' }),
    { id: `next:${T}`, kind: 'next', ticket: T, label: 'running', stage: { role: 'handoff', state: 'pending' } }];
  const edges = [E(`ask:${T}`, `ticket:${T}`), E(`ticket:${T}`, 'L'), E('L', 'p1', 'forward'), E('p1', 'c1', 'forward'),
    E('c1', 'bW1', 'ready', 'ready'), E('c1', 'bW2', 'ready', 'ready'), E('c1', 'tW1', 'ready', 'ready'), E('c1', 'tW2', 'ready', 'ready'),
    E('bW1', 'tW1', 'forward'), E('bW2', 'tW2', 'forward'), E('tW1', 'r1W1', 'forward'), E('tW2', 'r1W2', 'forward'),
    E('r1W1', 'rv', 'forward', 'green'), E('r1W2', 'rv', 'forward', 'green'), E('r1W1', 'f1', 'forward', 'green'), E('r1W2', 'f1', 'forward', 'green'),
    E('rv', 'f1', 'forward'), E('f1', 'rw1', 'rework', 'rework', { note: 'W2 misses the empty-list case' }), E('rw1', 'r2W2', 'forward'),
    E('r2W2', 'f2', 'forward', 'green'), E('f2', `done:${T}`, 'forward', null, { stage: 'pending' }), E(`done:${T}`, `next:${T}`)];
  return { nodes, edges };
}
// State A (plan section 10): W2 has no test and no run yet: per-module placeholders on its row; final and Done pending.
function stateA() {
  const nodes = [...head(), ag('p1', 'plan', 1), ag('c1', 'check', 1),
    ag('bW1', 'build', null, 'W1'), ag('bW2', 'build', null, 'W2', { state: 'active', doing: 'working' }), ag('tW1', 'test', null, 'W1'), ag('r1W1', 'run', 1, 'W1'),
    ph(`stage:${T}:test:W2`, 'test', null, 'W2', 'pending'), ph(`stage:${T}:run:W2`, 'run', null, 'W2', 'pending'),
    ph(`stage:${T}:review`, 'review', null, null, 'pending'), ph(`stage:${T}:final`, 'final', 1, null, 'pending', { reviews: [...REVIEWS] }),
    ph(`done:${T}`, 'done', null, null, 'pending', { label: 'done: pending' }),
    { id: `next:${T}`, kind: 'next', ticket: T, label: 'running', stage: { role: 'handoff', state: 'pending' } }];
  const edges = [E(`ask:${T}`, `ticket:${T}`), E(`ticket:${T}`, 'L'), E('L', 'p1', 'forward'), E('p1', 'c1', 'forward'),
    E('c1', 'bW1', 'ready', 'ready'), E('c1', 'bW2', 'ready', 'ready'), E('c1', 'tW1', 'ready', 'ready'),
    E('bW1', 'tW1', 'forward'), E('tW1', 'r1W1', 'forward'), E('bW2', `stage:${T}:test:W2`, 'forward', null, { stage: 'pending' }),
    E(`stage:${T}:test:W2`, `stage:${T}:run:W2`, 'forward', null, { stage: 'pending' }),
    E('r1W1', `stage:${T}:review`, 'forward', null, { stage: 'pending' }), E(`stage:${T}:run:W2`, `stage:${T}:review`, 'forward', null, { stage: 'pending' }),
    E(`stage:${T}:review`, `stage:${T}:final`, 'forward', null, { stage: 'pending' }), E(`stage:${T}:final`, `done:${T}`, 'forward', null, { stage: 'pending' }),
    E(`done:${T}`, `next:${T}`)];
  return { nodes, edges };
}
// State C: B with final r2 ended and a recorded clear: Done is done, the final r2 to Done edge is "clear".
function stateC() {
  const g = stateB();
  return { nodes: g.nodes.map((n) => (n.id === 'f2' ? { ...n, state: 'ended', doing: 'ended' } : n.id === `done:${T}` ? { ...n, stage: { state: 'done' }, label: 'done: clear' } : n)),
    edges: g.edges.map((e) => (e.to === `done:${T}` ? { from: 'f2', to: `done:${T}`, loop: 'clear', label: 'clear' } : e)) };
}

// What main gives today: no module, final, rework or done fields (layout values measured on main 6a717ff, 2026-12-05).
const T2 = 'T-9002';
const oa = (id, role, round, colour, model) => ({ id, kind: 'helper', ticket: T2, agentId: id, loop: { role, round }, colour, model, state: 'ended', label: `${role} ${T2}: x`, doing: 'ended' });
const OLD = { nodes: [
  { id: 'ask', kind: 'ask', ticket: T2, label: 'old ask' }, { id: 'ticket', kind: 'ticket', ticket: T2, label: `${T2} old` },
  { id: 'L', kind: 'lead', ticket: T2, label: 'lead', colour: 'green', model: 'claude-opus-5-5', state: 'ended' },
  oa('plan', 'plan', 1, 'orange', 'claude-fable-5-2'), oa('check', 'check', 1, 'orange', 'claude-fable-5-2'),
  oa('build', 'build', null, 'green', 'claude-opus-5-5'), oa('test', 'test', null, 'green', 'claude-opus-5-5'),
  oa('run', 'run', 1, 'blue', 'claude-sonnet-5-5'), oa('review', 'review', null, 'green', 'claude-opus-5-5'),
  { id: 'next', kind: 'next', ticket: T2, label: 'ended: owner review' }],
edges: [['ask', 'ticket'], ['ticket', 'L'], ['L', 'plan', 'forward'], ['plan', 'check', 'forward'], ['check', 'build', 'ready', 'ready'], ['check', 'test', 'ready', 'ready'],
  ['build', 'run', 'forward'], ['test', 'run', 'forward'], ['run', 'review', 'forward', 'green'], ['review', 'next']].map(([from, to, loop, label]) => E(from, to, loop, label)) };
// main 6a717ff layoutFlow(OLD): [x, y]
const MAIN_POS = { plan: [964, 54], check: [1280, 54], build: [1596, 54], test: [1596, 195], run: [1912, 54], review: [2228, 54], L: [648, 124.5], ticket: [332, 124.5], ask: [16, 124.5], next: [2544, 54] };
const COL = 256 + 60;

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const at = (L, id) => { const n = L.nodes.find((x) => x.id === id); assert.ok(n, `${id} placed`); return n; };
function draw(layout, doc = makeDocument(), svg = doc.createElementNS(F.SVG, 'svg')) {
  F.drawFlow(svg, layout, { document: doc });
  const card = (id) => svg.querySelectorAll('[data-node]').find((x) => x.dataset.node === id);
  const texts = (id, sel = 'text') => card(id).querySelectorAll(sel).map((x) => x.textContent);
  const cls = (id) => card(id).getAttribute('class').split(/\s+/);
  const path = (k) => svg.querySelectorAll('[data-edge]').find((p) => p.dataset.edge === k);
  return { doc, svg, card, texts, cls, path };
}

// ---- DDN-T13 ----
test('DDN-T13 layout: own columns build < test < run < review < final < done < next, six headers, module rows, rework rows, Done on the newest final row, no overlap', () => {
  assert.equal(typeof F.layoutFlow, 'function');
  const L = F.layoutFlow(stateB());
  for (const n of L.nodes) assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y), `${n.id} has a place (${n.x}, ${n.y})`);
  const x = (id) => at(L, id).x, y = (id) => at(L, id).y;
  const order = ['bW1', 'tW1', 'r1W1', 'rv', 'f1', `done:${T}`, `next:${T}`];
  for (let i = 1; i < order.length; i++) assert.ok(x(order[i - 1]) < x(order[i]), `${order[i - 1]} (${x(order[i - 1])}) left of ${order[i]} (${x(order[i])})`);
  // every role sits in its own column
  assert.equal(x('bW1'), x('bW2')); assert.equal(x('tW1'), x('tW2')); assert.equal(x('r1W1'), x('r1W2')); assert.equal(x('r1W1'), x('r2W2')); assert.equal(x('f1'), x('f2'));
  // the six headers, each over its own column
  const headAt = (label) => L.columns.find((c) => c.label === label);
  for (const [label, id] of [['BUILD (OPUS)', 'bW1'], ['TEST (SONNET, TDD)', 'tW1'], ['TEST RUN (HAIKU)', 'r1W1'], ['REVIEW', 'rv'], ['FINAL REVIEW (OPUS)', 'f1'], ['DONE', `done:${T}`]]) { // Δ 2026-12-29 (T-0390, owner: "use more of Sonnet and Haiku, especially for testing")
    assert.ok(headAt(label), `header ${label}`); assert.equal(headAt(label).x, x(id), `header ${label} over ${id}`);
  }
  assert.ok(!L.columns.some((c) => c.label === 'BUILD AND TEST (OPUS)'), 'the shared BUILD AND TEST header is gone');
  // module rows: build, test and run of one module on one row; two modules on two rows
  assert.equal(y('bW1'), y('tW1')); assert.equal(y('bW1'), y('r1W1'));
  assert.equal(y('bW2'), y('tW2')); assert.equal(y('bW2'), y('r1W2'));
  assert.notEqual(y('bW1'), y('bW2'), 'two modules, two rows');
  assert.equal(y('f1'), Math.min(y('bW1'), y('bW2')), 'final r1 on the first module row');
  // the rework round: BUILD column, a new row below every round-1 card; the run after it and final r2 on that row
  assert.equal(x('rw1'), x('bW1'), 'rework in the BUILD column');
  const round1 = ['bW1', 'bW2', 'tW1', 'tW2', 'r1W1', 'r1W2', 'rv', 'f1'];
  for (const id of round1) assert.ok(y('rw1') > y(id), `rework y ${y('rw1')} below ${id} (${y(id)})`);
  assert.equal(y('r2W2'), y('rw1'), 'run r2 on the rework row');
  assert.equal(y('f2'), y('rw1'), 'final r2 on the rework row');
  assert.equal(y(`done:${T}`), y('f2'), 'Done on the newest final row');
  for (let i = 0; i < L.nodes.length; i++) for (let j = i + 1; j < L.nodes.length; j++) assert.ok(!overlap(L.nodes[i], L.nodes[j]), `${L.nodes[i].id} overlaps ${L.nodes[j].id}`);
  // state A: the per-module placeholders of W2 on W2's row, in the TEST and RUN columns
  const A = F.layoutFlow(stateA());
  assert.equal(at(A, `stage:${T}:test:W2`).y, at(A, 'bW2').y); assert.equal(at(A, `stage:${T}:run:W2`).y, at(A, 'bW2').y);
  assert.equal(at(A, `stage:${T}:test:W2`).x, at(A, 'tW1').x); assert.equal(at(A, `stage:${T}:run:W2`).x, at(A, 'r1W1').x);
  assert.ok(at(A, `stage:${T}:final`).x > at(A, `stage:${T}:review`).x && at(A, `done:${T}`).x > at(A, `stage:${T}:final`).x, 'final and Done placeholders in their columns');
  for (let i = 0; i < A.nodes.length; i++) for (let j = i + 1; j < A.nodes.length; j++) assert.ok(!overlap(A.nodes[i], A.nodes[j]), `A: ${A.nodes[i].id} overlaps ${A.nodes[j].id}`);
});

test('DDN-T13 an old payload (no module, final, rework or done fields) keeps main places, apart from test getting its own column', () => {
  const L = F.layoutFlow(OLD);
  const buildX = MAIN_POS.build[0];
  for (const n of L.nodes) {
    if (n.id === 'test') continue;
    const [mx, my] = MAIN_POS[n.id];
    assert.equal(n.x, mx > buildX ? mx + COL : mx, `${n.id} x: main ${mx}${mx > buildX ? ' plus one column' : ''}`);
    // the lead, ticket and ask centre on the loop's rows, which no longer hold a stacked test row
    if (!['L', 'ticket', 'ask'].includes(n.id)) assert.equal(n.y, my, `${n.id} y as main`);
  }
  assert.equal(at(L, 'test').x, buildX + COL, 'test in its own column right of build');
  assert.deepEqual(L.columns.map((c) => c.label), ['OWNER ASKED', 'TICKET', 'LEAD AGENT', 'PROMPT LOOP: PLAN (FABLE)', 'CHECK (FABLE)', 'BUILD (OPUS)', 'TEST (SONNET, TDD)', 'TEST RUN (HAIKU)', 'REVIEW', 'NEXT'], // Δ 2026-12-29 (T-0390, owner: "use more of Sonnet and Haiku, especially for testing")
    'no FINAL or DONE column when the payload has none');
  for (let i = 0; i < L.nodes.length; i++) for (let j = i + 1; j < L.nodes.length; j++) assert.ok(!overlap(L.nodes[i], L.nodes[j]), `${L.nodes[i].id} overlaps ${L.nodes[j].id}`);
});

// ---- DDN-T14 ----
test('DDN-T14 the FINAL agent card lists its reviews as three lines in the unchanged 256 x 76 card; its title and doing move to the hover title', () => {
  assert.equal(typeof F.drawFlow, 'function');
  const L = F.layoutFlow(stateB()); const d = draw(L); const n = at(L, 'f1');
  const lines = d.card('f1').querySelectorAll('.freview');
  assert.deepEqual(lines.map((t) => t.textContent), REVIEWS, 'three review lines, in order');
  for (const t of lines) { assert.ok(t.getAttribute('class').split(/\s+/).includes('ft3'), 'class ft3 freview'); assert.equal(t.getAttribute('x'), '14'); }
  assert.deepEqual(lines.map((t) => t.getAttribute('y')), ['16', '30', '44'], 'baselines 16, 30, 44');
  assert.equal(d.card('f1').querySelectorAll('.ft1').length, 0, 'no title row'); assert.equal(d.card('f1').querySelectorAll('.ft2').length, 0, 'no doing row');
  const bottom = d.card('f1').querySelectorAll('.ft3').filter((t) => !t.getAttribute('class').split(/\s+/).includes('freview'));
  assert.deepEqual(bottom.map((t) => [t.textContent, t.getAttribute('y')]), [['FINAL R1', String(n.h - 10)]], 'bottom row FINAL R1');
  const box = d.card('f1').querySelector('.fbox'); assert.equal(box.getAttribute('width'), '256'); assert.equal(box.getAttribute('height'), '76');
  const badge = d.card('f1').querySelector('.badge'); const num = (k) => Number(badge.getAttribute(k));
  assert.ok(num('x') >= 0 && num('x') + num('width') <= 256 && num('y') >= 0 && num('y') + num('height') <= 76, 'badge inside the card');
  const title = d.card('f1').querySelectorAll('title').map((t) => t.textContent).join('\n');
  assert.ok(title.includes('consolidate the module work') && title.includes('reading the three reviews') && title.includes(' | '), `hover title holds title | doing (${title})`);
  // the running final r2 keeps its live dot and its own bottom row
  assert.equal(d.card('f2').querySelectorAll('.flive').length, 1, 'live dot on a running final');
  assert.ok(d.texts('f2').includes('FINAL R2'));
  // four entries draw three; a long one is cut to the card width
  const long = 'z'.repeat(80);
  const G4 = stateB(); G4.nodes = G4.nodes.map((x) => (x.id === 'f1' ? { ...x, reviews: [long, 'b two', 'c three', 'd four'] } : x));
  const d4 = draw(F.layoutFlow(G4)); const l4 = d4.card('f1').querySelectorAll('.freview').map((t) => t.textContent);
  assert.equal(l4.length, 3, 'four entries draw three');
  assert.deepEqual(l4.slice(1), ['b two', 'c three']);
  assert.ok(l4[0].endsWith('...') && l4[0].length < 40, `a long review cut with "..." (${l4[0]})`);
  // no reviews: the normal three rows
  const G0 = stateB(); G0.nodes = G0.nodes.map(({ reviews, ...x }) => x);
  const d0 = draw(F.layoutFlow(G0));
  assert.equal(d0.card('f1').querySelectorAll('.freview').length, 0);
  assert.equal(d0.card('f1').querySelectorAll('.ft1').length, 1); assert.equal(d0.card('f1').querySelectorAll('.ft2').length, 1);
  assert.ok(d0.texts('f1').includes('FINAL R1'));
});

test('DDN-T14 no review name in flow.js, the .freview css rule, the final placeholder keeps its words and lists the reviews in its hover title', () => {
  const cfg = JSON.parse(read('config.example.json'));
  assert.ok(Array.isArray(cfg.flow?.finalReviews) && cfg.flow.finalReviews.length === 3, 'config.example.json flow.finalReviews lists three reviews');
  const js = read('public/flow.js');
  for (const name of cfg.flow.finalReviews) assert.ok(!js.includes(name), `flow.js does not name "${name}"`);
  const css = read('public/flow.css');
  const rule = /\.fnode \.freview\s*\{([^}]*)\}/.exec(css);
  assert.ok(rule, 'css rule .fnode .freview'); assert.match(rule[1], /fill:\s*var\(--ink\)/);
  // the final placeholder (state A): T-0094 words, reviews in the hover title
  const d = draw(F.layoutFlow(stateA())); const P = `stage:${T}:final`;
  assert.deepEqual(d.texts(P), ['FINAL (OPUS)', 'not started', 'PENDING']);
  assert.equal(d.card(P).querySelectorAll('.freview').length, 0, 'a placeholder draws no review lines');
  assert.ok(d.cls(P).includes('k-stage') && d.cls(P).includes('s-pending'));
  assert.equal(d.card(P).querySelectorAll('title').map((t) => t.textContent).join(' '), 'will run: a one, b two, c three');
  // skipped, with a note: the note first, then the reviews
  const G = stateA(); G.nodes = G.nodes.map((x) => (x.id === P ? { ...x, stage: { state: 'skipped', by: 'lead', note: 'lead closed it early' } } : x));
  const ds = draw(F.layoutFlow(G)); const t = ds.card(P).querySelectorAll('title').map((x) => x.textContent).join(' ');
  assert.ok(ds.texts(P).includes('SKIPPED BY LEAD'));
  assert.ok(t.startsWith('lead closed it early') && t.endsWith('will run: a one, b two, c three'), `skip note then reviews (${t})`);
});

test('DDN-T14 bottom-row words with round and module; per-module and Done placeholder words and classes', () => {
  const dB = draw(F.layoutFlow(stateB()));
  const bottom = (d, id) => d.card(id).querySelectorAll('.ft3').map((x) => x.textContent).filter((s) => /^[A-Z0-9 ]+$/.test(s));
  for (const [id, word] of [['f2', 'FINAL R2'], ['rw1', 'REWORK R1 W2'], ['tW1', 'TEST W1'], ['bW2', 'BUILD W2'], ['r1W1', 'RUN R1 W1'], ['r2W2', 'RUN R2 W2'], ['rv', 'REVIEW']])
    assert.ok(bottom(dB, id).includes(word), `${id} bottom row ${word} (got ${bottom(dB, id)})`);
  assert.deepEqual(dB.texts(`done:${T}`), ['DONE', 'waits for the final review', 'PENDING']);
  assert.ok(dB.cls(`done:${T}`).includes('s-pending'));
  const dA = draw(F.layoutFlow(stateA()));
  assert.deepEqual(dA.texts(`stage:${T}:test:W2`), ['TEST PART W2 (SONNET)', 'not started', 'PENDING']);
  assert.deepEqual(dA.texts(`stage:${T}:run:W2`), ['RUN PART W2 (HAIKU)', 'not started', 'PENDING']);
  const GS = stateA(); GS.nodes = GS.nodes.map((x) => (x.id === `stage:${T}:run:W2` ? { ...x, stage: { state: 'skipped', by: 'lead' } } : x.id === `done:${T}` ? { ...x, stage: { state: 'skipped', by: 'lead' } } : x));
  const dS = draw(F.layoutFlow(GS));
  assert.deepEqual(dS.texts(`stage:${T}:run:W2`), ['RUN PART W2 (HAIKU)', 'no agent ran', 'SKIPPED BY LEAD']);
  assert.ok(dS.texts(`done:${T}`).includes('SKIPPED BY LEAD') && dS.cls(`done:${T}`).includes('s-skipped'), 'Done skipped by lead');
  const dC = draw(F.layoutFlow(stateC()));
  assert.deepEqual(dC.texts(`done:${T}`), ['DONE', 'final review clear', 'DONE']);
  assert.ok(dC.cls(`done:${T}`).includes('s-done') && dC.cls(`done:${T}`).includes('k-stage'));
  assert.ok(!dC.cls(`done:${T}`).some((c) => /^m-/.test(c)), 'no model colour on the Done card');
});

test('DDN-T14 edges: the rework back arrow is its own class and marker with its hover note; clear has its class; Fable back arrows unchanged', () => {
  const G = stateB(); G.nodes.push(ag('p2', 'plan', 2)); G.edges.push(E('c1', 'p2', 'back', 'revise'));
  const d = draw(F.layoutFlow(G));
  const rw = d.path('f1>rw1'); const c = rw.getAttribute('class').split(/\s+/);
  // Δ 2026-12-06 (T-0097 rework r1, fix 3): re-pinned: a rework edge is its own kind (edge.loop rework), no longer also 'back'
  assert.ok(c.includes('fedge') && c.includes('rework') && !c.includes('back'), `rework edge class (${c})`);
  assert.equal(rw.getAttribute('marker-end'), 'url(#flow-rework)');
  assert.ok(d.svg.querySelectorAll('marker').some((m) => m.getAttribute('id') === 'flow-rework'), 'marker flow-rework defined');
  assert.equal(rw.querySelectorAll('title')[0]?.textContent, 'W2 misses the empty-list case', 'hover note on the rework edge');
  const lab = d.svg.querySelectorAll('.felabel').find((t) => t.textContent === 'rework');
  assert.ok(lab && lab.getAttribute('class').split(/\s+/).includes('rework'), 'label class felabel rework');
  const rev = d.path('c1>p2').getAttribute('class').split(/\s+/);
  assert.ok(rev.includes('back') && !rev.includes('rework'), 'a revise back arrow is not a rework arrow');
  assert.equal(d.path('c1>p2').getAttribute('marker-end'), 'url(#flow-back)');
  const dC = draw(F.layoutFlow(stateC()));
  const cl = dC.path(`f2>done:${T}`).getAttribute('class').split(/\s+/);
  assert.ok(cl.includes('fedge') && cl.includes('clear'), `clear edge class (${cl})`);
  const cll = dC.svg.querySelectorAll('.felabel').find((t) => t.textContent === 'clear');
  assert.ok(cll && cll.getAttribute('class').split(/\s+/).includes('clear'), 'label class felabel clear');
  const css = read('public/flow.css');
  const body = (sel) => { const m = new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(css); assert.ok(m, `css rule ${sel}`); return m[1]; };
  assert.match(body('.fedge.rework'), /var\(--m-opus\)/); assert.match(body('.fedge.rework'), /stroke-dasharray/);
  assert.match(body('.fedge.clear'), /var\(--m-opus\)/);
  body('.fnode.k-stage.s-done');
  // Δ 2026-12-06 (T-0097 rework r1 nit): the rework key is the base .edgekey (dashed Opus green); its duplicate .edgekey.rework rule is gone
  assert.match(body('.edgekey'), /dashed var\(--m-opus\)/, 'the base legend key (the rework key) is dashed Opus green');
  for (const key of ['.edgekey.clear', '.stagekey.done']) assert.ok(css.includes(key), `css legend key ${key}`);
});

test('DDN-T14 a changed module tag or review list redraws the card; an old payload draws as before', () => {
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  const d = draw(F.layoutFlow(stateB()), doc, svg);
  assert.ok(d.texts('bW1').includes('BUILD W1'));
  const G = stateB(); G.nodes = G.nodes.map((x) => (x.id === 'bW1' ? { ...x, loop: { ...x.loop, module: 'W3' } } : x.id === 'f1' ? { ...x, reviews: ['x ray', 'y ray', 'z ray'] } : x));
  const d2 = draw(F.layoutFlow(G), doc, svg);
  assert.ok(d2.texts('bW1').includes('BUILD W3'), 'the tag change redraws');
  assert.deepEqual(d2.card('f1').querySelectorAll('.freview').map((t) => t.textContent), ['x ray', 'y ray', 'z ray'], 'the review change redraws');
  // old payload
  const o = draw(F.layoutFlow(OLD));
  assert.equal(o.svg.querySelectorAll('.freview').length, 0);
  for (const p of o.svg.querySelectorAll('[data-edge]')) {
    assert.ok(!/\b(rework|clear)\b/.test(p.getAttribute('class')), `${p.dataset.edge} no new class`); assert.notEqual(p.getAttribute('marker-end'), 'url(#flow-rework)');
  }
  for (const [id, word] of [['plan', 'PLAN R1'], ['check', 'CHECK R1'], ['build', 'BUILD'], ['test', 'TEST'], ['run', 'RUN R1'], ['review', 'REVIEW']]) {
    assert.ok(o.texts(id).includes(word), `${id} bottom row ${word}`);
    assert.equal(o.card(id).querySelectorAll('.ft1').length, 1); assert.equal(o.card(id).querySelectorAll('.ft2').length, 1);
  }
  assert.ok(!o.svg.querySelectorAll('[data-node]').some((g) => g.dataset.node.startsWith('done:')), 'no Done card');
});

test('DDN-T14 legend: Rework, Final clear and Done follow "Skipped step", each with its key class', async () => {
  const doc = makeDocument(); globalThis.document = doc;
  const { wireCards } = await import('../public/cards.js');
  const FLOW = { ...stateB(), summary: { active: 1, chains: 1, blocked: 0, tokens: 0, models: [], needYou: 0 } };
  const root = doc.createElement('div'); doc.body.append(root);
  const filters = doc.createElement('section'); filters.className = 'filters'; const main = doc.createElement('main'); doc.body.append(filters, main);
  const api = async (path) => {
    if (path === '/api/flow' || path.startsWith('/api/flow?')) return FLOW; if (path.startsWith('/api/flow/agents')) return []; if (path.startsWith('/api/flow/tasks')) return [];
    if (path === '/api/flow/usage') return { byModel: {}, bySource: {}, total: 0 }; throw new Error('no ' + path);
  };
  const board = { config: () => ({ dual: { focused: 0.8 } }), tickets: () => [], cols: [['inbox', 'Inbox']], viewer: () => 'owner', busy: () => false, parts: [filters, main], render: () => {} };
  const cards = wireCards({ document: doc, root, board, api, storage: null, now: () => Date.parse('2026-12-05T12:00:00Z'), schedule: () => () => {} });
  try {
    await cards.dual.focus('activity'); await new Promise((r) => setTimeout(r, 20));
    const legend = root.querySelectorAll('.flegend')[0]; assert.ok(legend, 'legend drawn');
    const items = [...legend.children]; const words = items.map((x) => x.textContent);
    const i = words.indexOf('Skipped step'); assert.ok(i >= 0, `Skipped step in ${words}`);
    assert.deepEqual(words.slice(i + 1, i + 4), ['Rework: back to Opus', 'Final clear', 'Done'], `legend order (${words})`);
    const key = (k) => items[i + 1 + k].querySelectorAll('span')[0].getAttribute('class').split(/\s+/);
    assert.ok(key(0).includes('edgekey') && key(0).includes('rework'), `rework key (${key(0)})`);
    assert.ok(key(1).includes('edgekey') && key(1).includes('clear'), `clear key (${key(1)})`);
    assert.ok(key(2).includes('stagekey') && key(2).includes('done'), `done key (${key(2)})`);
  } finally { cards.destroy(); root.remove(); }
});

// ---- DDN-T15 ----
function foldable() {
  const nodes = [...head()]; const edges = [E(`ask:${T}`, `ticket:${T}`), E(`ticket:${T}`, 'L'), E('L', 'p1', 'forward')];
  for (let r = 1; r <= 5; r++) {
    nodes.push(ag(`p${r}`, 'plan', r), ag(`c${r}`, 'check', r)); edges.push(E(`p${r}`, `c${r}`, 'forward'));
    if (r < 5) edges.push(E(`c${r}`, `p${r + 1}`, 'back', 'revise'));
  }
  nodes.push(ag('bW1', 'build', null, 'W1'), ag('tW1', 'test', null, 'W1'), ag('r1W1', 'run', 1, 'W1'), ag('rv', 'review', null),
    ag('f1', 'final', 1, null, { reviews: [...REVIEWS] }), ag('rw1', 'rework', 1, 'W1', { state: 'active', doing: 'working' }),
    ph(`stage:${T}:final:r2`, 'final', 2, null, 'pending', { reviews: [...REVIEWS] }), ph(`done:${T}`, 'done', null, null, 'pending'),
    { id: `next:${T}`, kind: 'next', ticket: T, label: 'running' },
    // another ticket, all ended: Active now drops it
    { id: 'ask:T-9003', kind: 'ask', ticket: 'T-9003', label: 'other' }, { id: 'H9', kind: 'helper', ticket: 'T-9003', label: 'old helper', colour: 'blue', model: 'claude-sonnet-5-5', state: 'ended' },
    { id: 'next:T-9003', kind: 'next', ticket: 'T-9003', label: 'ended' });
  edges.push(E('c5', 'bW1', 'ready', 'ready'), E('c5', 'tW1', 'ready', 'ready'), E('bW1', 'tW1', 'forward'), E('tW1', 'r1W1', 'forward'),
    E('r1W1', 'rv', 'forward', 'green'), E('r1W1', 'f1', 'forward', 'green'), E('rv', 'f1', 'forward'), E('f1', 'rw1', 'rework', 'rework'),
    E('rw1', `stage:${T}:final:r2`, 'forward', null, { stage: 'pending' }), E(`stage:${T}:final:r2`, `done:${T}`, 'forward', null, { stage: 'pending' }), E(`done:${T}`, `next:${T}`),
    E('ask:T-9003', 'H9'), E('H9', 'next:T-9003'));
  return { nodes, edges };
}
const KEEP = ['f1', 'rw1', `stage:${T}:final:r2`, `done:${T}`];
test('DDN-T15 five plan rounds fold; final, rework, the final placeholder and Done never fold and keep their columns', () => {
  assert.equal(typeof F.foldLoops, 'function');
  const g = F.foldLoops(foldable()); const ids = new Set(g.nodes.map((n) => n.id));
  assert.equal(g.nodes.find((n) => n.kind === 'fold')?.label, '1 earlier rounds', 'round 1 folds');
  assert.ok(!ids.has('p1') && ids.has('p2'), 'plan r1 folded, r2 shown');
  for (const id of KEEP) assert.ok(ids.has(id), `${id} never folds`);
  const L = F.layoutFlow(foldable());
  for (const id of KEEP) { const n = at(L, id); assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y), `${id} placed (${n.x}, ${n.y})`); }
  assert.ok(at(L, 'f1').x > at(L, 'rv').x, 'final right of review');
  assert.equal(at(L, `stage:${T}:final:r2`).x, at(L, 'f1').x, 'the final placeholder in the FINAL column');
  assert.ok(at(L, `done:${T}`).x > at(L, 'f1').x, 'Done right of final');
  assert.equal(at(L, 'rw1').x, at(L, 'bW1').x, 'rework in the BUILD column');
});

test('DDN-T15 Active now: one running rework keeps the final placeholder, Done and the whole chain; an ended chain goes', () => {
  assert.equal(typeof F.activeOnly, 'function');
  const g = foldable(); const act = F.activeOnly(g); const kept = new Set(act.nodes.map((n) => n.id));
  for (const n of g.nodes.filter((x) => x.ticket === T)) assert.ok(kept.has(n.id), `Active now keeps ${n.id}`);
  for (const id of ['ask:T-9003', 'H9', 'next:T-9003']) assert.ok(!kept.has(id), `Active now drops ${id}`);
  const L = F.layoutFlow(act);
  assert.equal(L.bands.length, 1, 'one band');
  for (const id of KEEP) { const n = at(L, id); assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y), `${id} placed after Active now`); }
  assert.ok(at(L, 'rv').x < at(L, 'f1').x && at(L, 'f1').x < at(L, `done:${T}`).x && at(L, `done:${T}`).x < at(L, `next:${T}`).x, 'review, final, Done, next left to right after Active now');
});

// ---- DDN-T16 DDN-T17 (plan section 15, r4: the 1920 shot B-right showed the rework arrow and a ready edge behind cards) ----
// DDN-T16 guard pin: the state B payload built by the worktree's own buildFlow (seeded as shots.mjs seeds it) pairs build Wk
// with test Wk only, and the check to test Wk 'ready' edges are true data. DDN-T17: layoutFlow routes every edge around
// the cards that are not its own ends; the rework arrow ends on the rework card's right edge with its label on open ground.

const SB_NOW = Date.parse('2026-12-05T12:00:00Z'); const SB_MIN = 60_000;
const SB_MODEL = { plan: 'claude-fable-5-2', check: 'claude-fable-5-2', build: 'claude-opus-5-5', test: 'claude-opus-5-5', run: 'claude-sonnet-5-5', review: 'claude-opus-5-5', final: 'claude-opus-5-5', rework: 'claude-opus-5-5' };
const SB_AGENTS = [['zz97-plan1', `plan ${T} r1: ZZ probe plan the final loop`], ['zz97-check1', `check ${T} r1: ZZ probe check the prompt`],
  ['zz97-bW1', `build ${T}: W1 ZZ probe chain rules`], ['zz97-bW2', `build ${T}: W2 ZZ probe graph page`], ['zz97-tW1', `test ${T}: W1 ZZ probe server tests`],
  ['zz97-r1W1', `run ${T} r1: W1 ZZ probe server suite`], ['zz97-tW2', `test ${T}: W2 ZZ probe page tests`], ['zz97-r1W2', `run ${T} r1: W2 ZZ probe page suite`],
  ['zz97-rv', `review ${T}: ZZ probe security and permissions`], ['zz97-f1', `final ${T} r1: ZZ probe consolidate`], ['zz97-rw1', `rework ${T} r1: W2 ZZ probe empty list case`],
  ['zz97-r2W2', `run ${T} r2: W2 ZZ probe page suite again`], ['zz97-f2', `final ${T} r2: ZZ probe consolidate again`]];
// shots.mjs state b-rework: same agents, same order, a minute apart, final r2 running, promptLoop ready then rework
function builtStateB() {
  const db = new DatabaseSync(':memory:'); K.listAgents(db);
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
  const start = SB_NOW - 50 * SB_MIN;
  ins.run('zz97-lead', 'S9001', 'S9001', 'lead', 'ZZ probe lead T-9001', 'ZZ probe lead T-9001', T, 'claude-opus-5-5', 'active', null, start, SB_NOW, SB_NOW, null);
  SB_AGENTS.forEach(([id, desc], i) => {
    const role = desc.split(' ')[0]; const active = id === 'zz97-f2'; const s = start + (i + 1) * 2 * SB_MIN;
    ins.run(id, 'S9001', 'zz97-lead', 'helper', desc, desc, T, SB_MODEL[role], active ? 'active' : 'ended', null, s, active ? SB_NOW : s + SB_MIN, SB_NOW, null);
  });
  const cfg = JSON.parse(read('config.example.json'));
  const config = { flow: { ...(cfg.flow ?? {}), moduleSince: '2026-12-05T09:00:00Z' } };
  const ticket = { key: T, agent: 'manager', branch: null, name: 'ZZ probe T-0097 final loop', ownerWords: 'ZZ probe T-0097 final loop', status: 'building', blocker: false,
    promptLoop: [{ round: 1, from: 'check', to: 'build', verdict: 'ready', confidence: 88 }, { round: 1, from: 'final', to: 'rework', verdict: 'rework', note: 'W2 misses the empty-list case' }],
    createdAt: '2026-12-05T10:00:00Z', chainSkips: null };
  const p = flowRoute({ db, config, now: () => SB_NOW, tickets: () => [ticket] }, '/api/flow', new URLSearchParams('window=24h'));
  return { nodes: p.nodes, edges: p.edges };
}

test('DDN-T16 guard: state B from buildFlow has both check to test Wk ready edges, build Wk to test Wk only, and test W2 is entered only by check (ready) and build W2', () => {
  const g = builtStateB(); const has = (f, t) => g.edges.find((e) => e.from === f && e.to === t);
  for (const k of ['W1', 'W2']) {
    const r = has('zz97-check1', `zz97-t${k}`); assert.ok(r, `check to test ${k} edge present`); assert.equal(r.loop, 'ready', `check to test ${k} is a ready edge`);
    assert.ok(has(`zz97-b${k}`, `zz97-t${k}`), `build ${k} to test ${k} present`);
  }
  const role = (id) => g.nodes.find((n) => n.id === id)?.loop;
  const cross = g.edges.filter((e) => role(e.from)?.role === 'build' && role(e.to)?.role === 'test' && role(e.from).module !== role(e.to).module);
  assert.deepEqual(cross.map((e) => `${e.from}>${e.to}`), [], 'no build Wi to test Wj edge with i not j');
  assert.deepEqual(g.edges.filter((e) => e.to === 'zz97-tW2').map((e) => `${e.from}>${e.to} ${e.loop ?? ''}`).sort(), ['zz97-bW2>zz97-tW2 forward', 'zz97-check1>zz97-tW2 ready'],
    'the edges into test W2 are exactly check (ready) and build W2');
});

// points along an SVG path (M L H V C S Q T A Z, absolute and relative; an arc is taken as its chord), n of them evenly spaced by length
function pathPoints(d, n = 40) {
  const tok = String(d).match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? []; const poly = []; let i = 0, cmd = null, x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0;
  const num = () => Number(tok[i++]); const push = (px, py) => poly.push([px, py]);
  const curve = (f) => { for (let s = 1; s <= 24; s++) push(...f(s / 24)); };
  while (i < tok.length) {
    if (/[a-zA-Z]/.test(tok[i])) cmd = tok[i++];
    const rel = cmd === cmd.toLowerCase(); const ox = rel ? x : 0, oy = rel ? y : 0; const C = cmd.toUpperCase();
    if (C === 'Z') { push(sx, sy); x = sx; y = sy; continue; }
    if (C === 'M') { x = ox + num(); y = oy + num(); sx = x; sy = y; push(x, y); cmd = rel ? 'l' : 'L'; cx = x; cy = y; continue; }
    if (C === 'L') { x = ox + num(); y = oy + num(); push(x, y); cx = x; cy = y; continue; }
    if (C === 'H') { x = ox + num(); push(x, y); cx = x; cy = y; continue; }
    if (C === 'V') { y = oy + num(); push(x, y); cx = x; cy = y; continue; }
    if (C === 'C' || C === 'S') {
      const [x0, y0] = [x, y]; let x1, y1; if (C === 'C') { x1 = ox + num(); y1 = oy + num(); } else { x1 = 2 * x - cx; y1 = 2 * y - cy; }
      const x2 = ox + num(), y2 = oy + num(), x3 = ox + num(), y3 = oy + num();
      curve((t) => { const u = 1 - t; return [u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3]; });
      x = x3; y = y3; cx = x2; cy = y2; continue;
    }
    if (C === 'Q' || C === 'T') {
      const [x0, y0] = [x, y]; let x1, y1; if (C === 'Q') { x1 = ox + num(); y1 = oy + num(); } else { x1 = 2 * x - cx; y1 = 2 * y - cy; }
      const x2 = ox + num(), y2 = oy + num();
      curve((t) => { const u = 1 - t; return [u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * y0 + 2 * u * t * y1 + t * t * y2]; });
      x = x2; y = y2; cx = x1; cy = y1; continue;
    }
    if (C === 'A') { num(); num(); num(); num(); num(); x = ox + num(); y = oy + num(); push(x, y); cx = x; cy = y; continue; }
    throw new Error(`path command ${cmd} in ${d}`);
  }
  const len = [0]; for (let k = 1; k < poly.length; k++) len.push(len[k - 1] + Math.hypot(poly[k][0] - poly[k - 1][0], poly[k][1] - poly[k - 1][1]));
  const total = len.at(-1); const out = [];
  for (let s = 0; s < n; s++) {
    const want = (total * s) / (n - 1); let k = 1; while (k < poly.length - 1 && len[k] < want) k++;
    const seg = len[k] - len[k - 1] || 1; const f = Math.min(1, Math.max(0, (want - len[k - 1]) / seg));
    out.push([poly[k - 1][0] + (poly[k][0] - poly[k - 1][0]) * f, poly[k - 1][1] + (poly[k][1] - poly[k - 1][1]) * f]);
  }
  return poly.length === 1 ? [poly[0]] : out;
}
const inBox = ([px, py], c) => px > c.x && px < c.x + c.w && py > c.y && py < c.y + c.h;
// two rework cards of one round: final r1 sends W1 and W2 back
function twoRework() {
  const g = stateB();
  g.nodes.push(ag('rw1a', 'rework', 1, 'W1'), ag('r2W1', 'run', 2, 'W1'));
  g.edges.push(E('f1', 'rw1a', 'rework', 'rework', { note: 'W1 misses the null case' }), E('rw1a', 'r2W1', 'forward'), E('r2W1', 'f2', 'forward', 'green'));
  return g;
}
const roleOf = (L, id) => L.nodes.find((n) => n.id === id)?.loop?.role;

test('DDN-T17 part 1: every final to rework arrow leaves the final bottom centre, ends on the rework card right edge at a quarter height, its rework label on open ground inside the graph', () => {
  assert.equal(typeof F.layoutFlow, 'function');
  for (const [name, g, want] of [['state B', stateB(), 1], ['two-rework', twoRework(), 2]]) {
    const L = F.layoutFlow(g);
    const rw = L.edges.filter((e) => roleOf(L, e.from) === 'final' && roleOf(L, e.to) === 'rework');
    assert.equal(rw.length, want, `${name}: ${want} final to rework edge(s)`);
    for (const e of rw) {
      const f = at(L, e.from), r = at(L, e.to); const pts = pathPoints(e.d, 40); const [s, z] = [pts[0], pts.at(-1)];
      assert.ok(Math.abs(s[0] - (f.x + f.w / 2)) <= 1 && Math.abs(s[1] - (f.y + f.h)) <= 1, `${name} ${e.from}>${e.to} starts at the final bottom centre (${s}) want (${f.x + f.w / 2}, ${f.y + f.h})`);
      // Δ 2026-12-06 (T-0097 rework r1, final review 4): re-pinned from mid height to a quarter height, clear of the outgoing edge
      assert.ok(Math.abs(z[0] - (r.x + r.w)) <= 8 && Math.abs(z[1] - (r.y + r.h * 0.25)) <= 1, `${name} ${e.from}>${e.to} ends on the rework right edge (${z}) want (${r.x + r.w}, ${r.y + r.h * 0.25})`);
      assert.equal(e.label, 'rework', `${name} ${e.from}>${e.to} label`);
      const half = (e.label.length * 7) / 2; const lx0 = e.anchor === 'start' ? e.lx : e.anchor === 'end' ? e.lx - 2 * half : e.lx - half;
      const box = { x: lx0, y: e.ly - 12, w: 2 * half, h: 16 };
      const under = L.nodes.filter((c) => overlap(box, c)).map((c) => c.id);
      assert.deepEqual(under, [], `${name} ${e.from}>${e.to} label box (${box.x}, ${box.y}, ${box.w} x ${box.h}) overlaps no card`);
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.w <= L.width && box.y + box.h <= L.height, `${name} label box inside the graph ${L.width} x ${L.height}`);
    }
  }
});

test('DDN-T17 part 2: no edge passes inside a card that is not its own end; check to test ready edges end on the test card left edge; two skip-column ready edges stay 6 px apart across BUILD', () => {
  assert.equal(typeof F.layoutFlow, 'function');
  const bad = [];
  for (const [name, g] of [['A', stateA()], ['B', stateB()], ['C', stateC()], ['two-rework', twoRework()], ['buildFlow B', builtStateB()]]) {
    const L = F.layoutFlow(g);
    for (const e of L.edges) {
      const pts = pathPoints(e.d, 40);
      const hit = L.nodes.filter((c) => c.id !== e.from && c.id !== e.to && pts.some((p) => inBox(p, c))).map((c) => c.id);
      if (hit.length) bad.push(`${name} ${e.from}>${e.to} through ${hit.join(', ')}`);
    }
    const ready = L.edges.filter((e) => e.loop === 'ready' && roleOf(L, e.from) === 'check' && roleOf(L, e.to) === 'test');
    for (const e of ready) {
      const b = at(L, e.to); const z = pathPoints(e.d, 40).at(-1);
      if (!(Math.abs(z[0] - b.x) <= 8 && Math.abs(z[1] - (b.y + b.h / 2)) <= 1)) bad.push(`${name} ${e.from}>${e.to} ends at (${z}), not on the test card left edge at mid height (${b.x}, ${b.y + b.h / 2})`);
    }
    const skip = L.edges.filter((e) => e.loop === 'ready' && at(L, e.to).x - (at(L, e.from).x + at(L, e.from).w) > 100);
    const build = L.nodes.find((n) => n.loop?.role === 'build');
    for (let i = 0; i < skip.length; i++) for (let j = i + 1; j < skip.length; j++) {
      if (!build) break;
      const span = (e) => pathPoints(e.d, 400).filter(([px]) => px >= build.x && px <= build.x + build.w);
      const p = span(skip[i]), q = span(skip[j]);
      const gap = Math.min(Infinity, ...p.map(([ax, ay]) => Math.min(...q.map(([bx, by]) => Math.hypot(ax - bx, ay - by)))));
      if (!(gap >= 6)) bad.push(`${name} ${skip[i].from}>${skip[i].to} and ${skip[j].from}>${skip[j].to} come ${gap.toFixed(1)} px close across BUILD`);
    }
  }
  assert.deepEqual(bad, [], 'edges through a card that is not their own end, ready edges off the test card left edge, skip-column ready edges closer than 6 px');
});

// ---- T-0097 rework r1 (final review fixes 2, 3, 4) ----
// fix 2: red-loop runs and rework runs share the run r counter; a run joins the rework row only when a rework feeds it.
// State B plus a red loop that reached run r2 W1 before final r1: that pre-final r2 stays in round 1, above the rework row.
function redThenRework() {
  const g = stateB();
  g.nodes.push(ag('r2W1', 'run', 2, 'W1'));
  g.edges.push(E('bW1', 'r2W1', 'forward'), E('r2W1', 'f1', 'forward', 'green'));
  return g;
}
test('DDN-T13 fix 2: a pre-final red-loop run r2 stays on its module row in round 1; only the run fed by the rework sits on the rework row', () => {
  const L = F.layoutFlow(redThenRework()); const y = (id) => at(L, id).y;
  assert.ok(y('r2W1') < y('rw1'), `pre-final run r2 W1 (y ${y('r2W1')}) above the rework row (y ${y('rw1')})`);
  assert.ok(y('r2W1') >= y('bW1') && y('r2W1') < y('bW2'), `pre-final run r2 W1 (y ${y('r2W1')}) inside module W1's rows (${y('bW1')}..${y('bW2')})`);
  assert.equal(y('r2W2'), y('rw1'), 'run r2 W2, fed by the rework, on the rework row');
  assert.equal(y('f2'), y('rw1'), 'final r2 on the rework row');
  for (let i = 0; i < L.nodes.length; i++) for (let j = i + 1; j < L.nodes.length; j++) assert.ok(!overlap(L.nodes[i], L.nodes[j]), `${L.nodes[i].id} overlaps ${L.nodes[j].id}`);
});

// rework r2, review 2 fix 1: a rerun links to the run before it (chainEdges ns link), not to the rework. State B with run r2 W2
// flaky and rerun r3 W2 before final r2: r3 W2's only parent is r2 W2, and it still belongs on the rework rows.
function reworkRerun() {
  const g = stateB();
  g.nodes.push(ag('r3W2', 'run', 3, 'W2'));
  g.edges = [...g.edges.filter((e) => !(e.from === 'r2W2' && e.to === 'f2')), E('r2W2', 'r3W2', 'forward'), E('r3W2', 'f2', 'forward', 'green')];
  return g;
}
test('DDN-T13 rework r2 fix 1: a rerun fed only by a rework run stays on the rework rows, below the rework run, never back on the module row', () => {
  const L = F.layoutFlow(reworkRerun()); const y = (id) => at(L, id).y;
  assert.equal(y('r2W2'), y('rw1'), 'run r2 W2, fed by the rework, on the rework row');
  assert.equal(y('f2'), y('rw1'), 'final r2 on the rework row');
  assert.ok(y('r3W2') > y('r2W2'), `rerun r3 W2 (y ${y('r3W2')}) on the rework rows, below run r2 W2 (y ${y('r2W2')}), not up in round 1`);
  for (let i = 0; i < L.nodes.length; i++) for (let j = i + 1; j < L.nodes.length; j++) assert.ok(!overlap(L.nodes[i], L.nodes[j]), `${L.nodes[i].id} overlaps ${L.nodes[j].id}`);
});

// fix 3: the server marks every rework edge loop: 'rework'; the client reads only that field, never the label text.
function reworkLabelled(loop, label) {
  const g = stateB();
  g.edges = g.edges.map((e) => (e.from === 'f1' && e.to === 'rw1' ? { ...e, loop, label } : e));
  return g;
}
test('DDN-T14 fix 3: a rework edge is known by edge.loop only: "Rework: fix X" draws Opus green and takes the gutter route; a back edge labelled rework stays a Fable back arrow', () => {
  const L = F.layoutFlow(reworkLabelled('rework', 'Rework: fix X')); const d = draw(L);
  const c = d.path('f1>rw1').getAttribute('class').split(/\s+/);
  assert.ok(c.includes('rework'), `"Rework: fix X" edge has the rework class (${c})`);
  assert.equal(d.path('f1>rw1').getAttribute('marker-end'), 'url(#flow-rework)', 'rework marker');
  const lab = d.svg.querySelectorAll('.felabel').find((t) => t.textContent === 'Rework: fix X');
  assert.ok(lab && lab.getAttribute('class').split(/\s+/).includes('rework'), 'label class felabel rework');
  const e = L.edges.find((x) => x.from === 'f1' && x.to === 'rw1'); const f = at(L, 'f1'), r = at(L, 'rw1');
  const pts = pathPoints(e.d, 40); const [s, z] = [pts[0], pts.at(-1)];
  assert.ok(Math.abs(s[0] - (f.x + f.w / 2)) <= 1 && Math.abs(s[1] - (f.y + f.h)) <= 1, `gutter route leaves the final bottom centre (${s})`);
  assert.ok(Math.abs(z[0] - (r.x + r.w)) <= 8, `gutter route ends on the rework card right edge (${z})`);
  // the label alone never makes a rework edge
  const B = draw(F.layoutFlow(reworkLabelled('back', 'rework')));
  const bc = B.path('f1>rw1').getAttribute('class').split(/\s+/);
  assert.ok(bc.includes('back') && !bc.includes('rework'), `a back edge labelled rework is a Fable back arrow (${bc})`);
  assert.equal(B.path('f1>rw1').getAttribute('marker-end'), 'url(#flow-back)');
});

const D_GAP = 30; // half the 60 px column gap: the stretch where the rework arrow's last leg runs
// fix 4: the incoming rework arrow enters the rework card's right edge at a quarter of its height, clear of the outgoing
// forward edge that starts at mid height; its last leg keeps at least 12 px from that edge.
test('DDN-T17 fix 4: the rework arrow enters the right edge at y + h/4, its last leg 12 px or more from the rework card outgoing edge', () => {
  for (const [name, g] of [['state B', stateB()], ['two-rework', twoRework()], ['red then rework', redThenRework()]]) {
    const L = F.layoutFlow(g);
    for (const e of L.edges.filter((x) => x.loop === 'rework')) {
      const r = at(L, e.to); const pts = pathPoints(e.d, 400); const z = pts.at(-1);
      assert.ok(Math.abs(z[0] - (r.x + r.w)) <= 8 && Math.abs(z[1] - (r.y + r.h * 0.25)) <= 1, `${name} ${e.from}>${e.to} ends at (${z}) want (${r.x + r.w}, ${r.y + r.h * 0.25})`);
      const leg = pts.filter(([px, py]) => Math.abs(py - z[1]) <= 0.5 && px >= r.x + r.w);
      for (const o of L.edges.filter((x) => x.from === e.to)) {
        const op = pathPoints(o.d, 400).filter(([px]) => px <= r.x + r.w + D_GAP);
        const gap = Math.min(...leg.map(([ax, ay]) => Math.min(...op.map(([bx, by]) => Math.hypot(ax - bx, ay - by)))));
        assert.ok(gap >= 12, `${name} ${e.from}>${e.to} last leg ${gap.toFixed(1)} px from ${o.from}>${o.to}`);
      }
    }
  }
});

// fix 3, second half: the server (W1 11f2b0d) marks every edge into OR out of a rework loop 'rework'. Only the final to
// rework arrow goes back; a rework to run edge goes forward and enters the run card's left edge like any forward edge.
test('DDN-T14 fix 3: a forward rework edge (rework to run, loop rework) enters the run card left edge at mid height, drawn rework, not back', () => {
  const g = stateB(); g.edges = g.edges.map((e) => (e.from === 'rw1' && e.to === 'r2W2' ? { ...e, loop: 'rework' } : e));
  for (const [name, L] of [['hand-built', F.layoutFlow(g)], ['buildFlow B', F.layoutFlow(builtStateB())]]) {
    const out = L.edges.filter((e) => roleOf(L, e.from) === 'rework' && roleOf(L, e.to) === 'run');
    assert.ok(out.length >= 1, `${name}: a rework to run edge`);
    for (const e of out) {
      assert.equal(e.loop, 'rework', `${name} ${e.from}>${e.to} is loop rework`);
      const b = at(L, e.to); const z = pathPoints(e.d, 40).at(-1);
      assert.ok(Math.abs(z[0] - b.x) <= 8 && Math.abs(z[1] - (b.y + b.h / 2)) <= 1, `${name} ${e.from}>${e.to} ends at (${z}), want the run card left edge (${b.x}, ${b.y + b.h / 2})`);
      const c = draw(L).path(`${e.from}>${e.to}`).getAttribute('class').split(/\s+/);
      assert.ok(c.includes('rework') && !c.includes('back'), `${name} ${e.from}>${e.to} class (${c})`);
    }
  }
});
