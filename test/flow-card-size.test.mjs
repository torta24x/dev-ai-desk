// DDC-T1 to DDC-T4, Dev Desk Flow graph card size (T-0092, 2026-12-05). Owner words, verbatim: "bigger cards"
// At a 1920 window the stage is 1727 px; a loop chain was shrunk to fit (0.627 on a full loop), so cards and their
// text were tiny. Seams: layoutFlow (card size), public/flow.css (text sizes), fitView + FIT_MIN (fit floor),
// drawFlow/nodeBody (text and badge inside the card).
// DDC-T1 card size: every card at least 256 x 76, no overlap, round rows h + 60 apart, stacked cards 16 px apart.
// DDC-T2 text size: graph text rules in flow.css at least the T-0092 sizes.
// DDC-T3 fit floor: FIT_MIN 0.85, a full loop keeps readable cards, a running agent stays in view, short chains centre.
// DDC-T4 text stays in the card: badge inside, baselines ordered 16 px apart, a long title cut with "..." in the width.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDocument } from './fake-dom.mjs';
import * as F from '../public/flow.js';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const STAGE = { w: 1727, h: 828 }; // the graph stage at a 1920 x 1080 window (measured 12-05)

// A plain chain: ask, ticket, lead, three stacked helpers (one hands off), next.
const PLAIN = {
  nodes: [
    { id: 'ask', kind: 'ask', ticket: 'T-0001', label: 'make it so' }, { id: 'ticket', kind: 'ticket', ticket: 'T-0001', label: 'T-0001 a ticket' },
    { id: 'L', kind: 'lead', ticket: 'T-0001', label: 'manager', colour: 'green', model: 'claude-opus-5-5', state: 'ended' },
    { id: 'H1', kind: 'helper', ticket: 'T-0001', label: 'builder', colour: 'green', model: 'claude-opus-5-5', state: 'ended' },
    { id: 'H2', kind: 'helper', ticket: 'T-0001', label: 'tester', colour: 'blue', model: 'claude-sonnet-5-5', state: 'ended' },
    { id: 'H3', kind: 'helper', ticket: 'T-0001', label: 'checker', colour: 'orange', model: 'claude-fable-1', state: 'ended' },
    { id: 'H4', kind: 'helper', ticket: 'T-0001', label: 'reviewer', colour: 'blue', model: 'claude-haiku-4-5', state: 'ended' },
    { id: 'next', kind: 'next', ticket: 'T-0001', label: 'done' },
  ],
  edges: [['ask', 'ticket'], ['ticket', 'L'], ['L', 'H1'], ['L', 'H2'], ['L', 'H3'], ['H3', 'H4'], ['H1', 'next'], ['H2', 'next'], ['H4', 'next']].map(([from, to]) => ({ from, to })),
};

// A 5-column chain: ask, ticket, lead, one helper, next.
const SHORT = {
  nodes: PLAIN.nodes.filter((n) => ['ask', 'ticket', 'L', 'H1', 'next'].includes(n.id)),
  edges: [['ask', 'ticket'], ['ticket', 'L'], ['L', 'H1'], ['H1', 'next']].map(([from, to]) => ({ from, to })),
};

// A fable-chain loop: plan, check, context one row per round, then build + test, run, review, next.
const MODEL = { plan: ['orange', 'claude-fable-1'], check: ['orange', 'claude-fable-1'], context: ['green', 'claude-opus-5-5'],
  build: ['green', 'claude-opus-5-5'], test: ['green', 'claude-opus-5-5'], run: ['blue', 'claude-sonnet-5-5'], review: ['orange', 'claude-fable-1'] };
function loopChain(rounds, active = null) {
  const T = 'T-0099';
  const agent = (role, round) => {
    const id = round != null ? `${role}:r${round}` : role; const [colour, model] = MODEL[role];
    return { id, kind: 'helper', ticket: T, loop: { role, ...(round != null ? { round } : {}) }, colour, model, state: id === active ? 'active' : 'ended',
      label: `${role} ${T}${round != null ? ' r' + round : ''}: ${role} the bigger cards work` };
  };
  const nodes = [{ id: 'ask', kind: 'ask', ticket: T, label: 'bigger cards' }, { id: 'ticket', kind: 'ticket', ticket: T, label: `${T} bigger cards` },
    { id: 'L', kind: 'lead', ticket: T, label: 'lead', colour: 'green', model: 'claude-opus-5-5', state: 'ended' }];
  const edges = [{ from: 'ask', to: 'ticket' }, { from: 'ticket', to: 'L' }, { from: 'L', to: 'plan:r1' }];
  for (let r = 1; r <= rounds; r++) {
    nodes.push(agent('plan', r), agent('check', r), agent('context', r));
    edges.push({ from: `plan:r${r}`, to: `check:r${r}`, loop: 'step' });
    if (r < rounds) edges.push({ from: `check:r${r}`, to: `context:r${r}`, loop: 'back', label: 'need-context' }, { from: `context:r${r}`, to: `plan:r${r + 1}`, loop: 'back' });
  }
  nodes.push(agent('build'), agent('test'), agent('run', 1), agent('review'), { id: 'next', kind: 'next', ticket: T, label: 'running' });
  edges.push({ from: `check:r${rounds}`, to: 'build', loop: 'ready', label: 'ready, confidence 90%' }, { from: `check:r${rounds}`, to: 'test', loop: 'ready', label: 'ready' },
    { from: 'build', to: 'run:r1', loop: 'step' }, { from: 'test', to: 'run:r1', loop: 'step' }, { from: 'run:r1', to: 'review', loop: 'step' }, { from: 'review', to: 'next' });
  return { nodes, edges };
}

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('DDC-T1 card size: every card is at least 256 x 76, cards never overlap, round rows and stacked cards keep their gap', () => {
  for (const [name, graph] of [['plain', PLAIN], ['loop', loopChain(4)]]) {
    const L = F.layoutFlow(graph);
    assert.equal(L.nodes.length, graph.nodes.length, `${name}: every node placed`);
    for (const n of L.nodes) { assert.ok(n.w >= 256, `${name} ${n.id}: card width ${n.w} >= 256`); assert.ok(n.h >= 76, `${name} ${n.id}: card height ${n.h} >= 76`); }
    for (let i = 0; i < L.nodes.length; i++) for (let j = i + 1; j < L.nodes.length; j++)
      assert.ok(!overlap(L.nodes[i], L.nodes[j]), `${name}: ${L.nodes[i].id} and ${L.nodes[j].id} overlap`);
    // cards in one column: at least 16 px clear between them
    const byCol = new Map(); for (const n of L.nodes) { if (!byCol.has(n.x)) byCol.set(n.x, []); byCol.get(n.x).push(n); }
    for (const col of byCol.values()) {
      col.sort((a, b) => a.y - b.y);
      for (let i = 1; i < col.length; i++) assert.ok(col[i].y - (col[i - 1].y + col[i - 1].h) >= 16, `${name}: ${col[i - 1].id} to ${col[i].id} gap ${col[i].y - (col[i - 1].y + col[i - 1].h)} >= 16`);
    }
  }
  // round rows: one round's plan card to the next round's is at least a card height plus 60 (room for the back arrow and verdict)
  const L = F.layoutFlow(loopChain(4)); const y = (id) => L.nodes.find((n) => n.id === id).y;
  const h = L.nodes[0].h;
  for (let r = 1; r < 4; r++) assert.ok(y(`plan:r${r + 1}`) - y(`plan:r${r}`) >= h + 60, `round ${r} to ${r + 1}: ${y(`plan:r${r + 1}`) - y(`plan:r${r}`)} >= ${h + 60}`);
});

test('DDC-T2 text size: every graph text rule in flow.css is at least the T-0092 size, still calc(N + var(--fs-bump))', () => {
  const css = readFileSync(join(PUBLIC, 'flow.css'), 'utf8');
  const MIN = { '.fnode .ft1': 14, '.fnode .ft2': 11.5, '.fnode .ft3': 10.5, '.fnode .badgetext': 10.5, '.fnode .fblocked': 10.5, '.fcolhead': 11.5, '.felabel': 11 };
  for (const [sel, min] of Object.entries(MIN)) {
    const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`(?:^|[\\s}])${esc}\\s*\\{[^}]*calc\\(\\s*([\\d.]+)px\\s*\\+\\s*var\\(--fs-bump\\)\\s*\\)`).exec(css);
    assert.ok(m, `${sel}: a calc(Npx + var(--fs-bump)) size`);
    assert.ok(Number(m[1]) >= min, `${sel}: ${m[1]}px >= ${min}px`);
  }
});

test('DDC-T3 fit floor: a full loop at a 1920 window keeps cards readable, pans from the left, keeps a running agent in view', () => {
  assert.equal(F.FIT_MIN, 0.85);
  // a full loop, nothing running: the floor holds, the owner ask is at the left edge
  const L = F.layoutFlow(loopChain(4));
  assert.ok(L.width * 0.85 > STAGE.w, `the full loop (${L.width}) is wider than the stage at the floor`);
  const v = F.fitView(L, STAGE);
  assert.ok(v.k >= 0.85 && v.k <= 1, `fit zoom ${v.k} in 0.85..1`);
  const card = L.nodes[0];
  assert.ok(card.w * v.k >= 217 && card.h * v.k >= 64, `card on screen ${card.w * v.k} x ${card.h * v.k} >= 217 x 64`);
  assert.equal(v.x, 0); assert.equal(v.y, 0);
  // the run agent running: its right edge is on the stage, and the graph end never comes past the stage edge
  const LA = F.layoutFlow(loopChain(4, 'run:r1')); const va = F.fitView(LA, STAGE);
  const run = LA.nodes.find((n) => n.id === 'run:r1');
  assert.ok(va.k >= 0.85, `fit zoom ${va.k} >= 0.85 with a running agent`);
  assert.ok((run.x + run.w) * va.k + va.x <= STAGE.w, `running card right edge ${(run.x + run.w) * va.k + va.x} inside ${STAGE.w}`);
  assert.ok(run.x * va.k + va.x >= 0, 'running card left edge on the stage');
  assert.ok(va.x >= STAGE.w - LA.width * va.k - 1e-9, `x ${va.x} never past the graph end`);
  // a bare { width, height } still fits (no nodes)
  const bare = F.fitView({ width: 3000, height: 500 }, STAGE);
  assert.ok(bare.k >= 0.85 && bare.k <= 1 && bare.x === 0, `bare layout fit ${JSON.stringify(bare)}`);
  // a 5-column chain: full size, centred
  const S = F.layoutFlow(SHORT); const vs = F.fitView(S, STAGE);
  assert.equal(S.columns.length, 5);
  assert.equal(vs.k, 1); assert.ok(Math.abs(vs.x - (STAGE.w - S.width) / 2) < 1e-9, `centred x ${vs.x}`); assert.equal(vs.y, 0);
  // never above full size, even on a huge stage
  for (const G of [L, LA, S]) assert.ok(F.fitView(G, { w: 9000, h: 3000 }).k <= 1);
  // a 7-round loop still folds: the loop is never taller than 5 round rows
  const L7 = F.layoutFlow(loopChain(7));
  assert.ok(L7.nodes.some((n) => n.kind === 'fold'), 'earlier rounds fold into one card');
  const rows = new Set(L7.nodes.filter((n) => n.kind === 'fold' || ['plan', 'check', 'context'].includes(n.loop?.role)).map((n) => n.y));
  assert.ok(rows.size <= 5, `loop rows ${rows.size} <= 5`);
  const v7 = F.fitView(L7, STAGE); assert.ok(v7.k >= 0.85 && v7.k <= 1);
});

test('DDC-T4 text stays in the card: badge inside, baselines in order 16 px apart, a long title cut with "..." in the width', () => {
  const title = 'x'.repeat(10) + ' a very long title for the bigger cards test ' + 'y'.repeat(5); // 60 characters
  assert.equal(title.length, 60);
  const G = {
    nodes: [
      { id: 'C', kind: 'helper', ticket: 'T-0099', loop: { role: 'context', round: 12 }, colour: 'green', model: 'claude-opus-5-5', state: 'active',
        label: `context T-0099 r12: ${title}`, doing: 'reading public/flow.js and public/flow.css to measure every card and every label in the graph' },
      { id: 'B', kind: 'helper', ticket: 'T-0098', colour: 'orange', model: 'claude-fable-1', state: 'ended', blocked: true, label: title, doing: 'waiting on the owner word for the go-live step of the bigger cards' },
    ],
    edges: [],
  };
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  const L = F.layoutFlow(G); F.drawFlow(svg, L, { document: doc });
  const num = (el, k) => Number(el.getAttribute(k));
  for (const n of L.nodes) {
    const g = svg.querySelectorAll('[data-node]').find((x) => x.dataset.node === n.id);
    const badge = g.querySelector('.badge');
    assert.ok(num(badge, 'x') >= 0 && num(badge, 'x') + num(badge, 'width') <= n.w, `${n.id}: badge inside 0..${n.w}`);
    assert.ok(num(badge, 'y') >= 0 && num(badge, 'y') + num(badge, 'height') <= n.h, `${n.id}: badge inside 0..${n.h}`);
    const t1 = g.querySelector('.ft1'), t2 = g.querySelector('.ft2'), t3 = g.querySelector(n.blocked ? '.fblocked' : '.ft3');
    if (!n.blocked) assert.equal(t3.textContent, 'CONTEXT R12');
    const ys = [t1, t2, t3].map((t) => num(t, 'y'));
    for (const y of ys) assert.ok(y > 0 && y <= n.h, `${n.id}: baseline ${y} inside 0..${n.h}`);
    assert.ok(ys[1] - ys[0] >= 16 && ys[2] - ys[1] >= 16, `${n.id}: baselines ${ys.join(', ')} at least 16 px apart, in order`);
    const shown = t1.textContent;
    assert.ok(shown.endsWith('...'), `${n.id}: long title cut with "..." (${shown})`);
    assert.ok(shown.length * 9 <= n.w - 20, `${n.id}: title ${shown.length} chars x 9 = ${shown.length * 9} <= ${n.w - 20}`);
  }
});
