// Prompt loop (owner 2026-12-04): "after Fable generates a prompt, it gives to another Fable which interrogates or
// rechecks ... update if required, or go back to Opus to get a better understanding and context. And then again loop it
// till ... confident ... then it fires to the Opus ... If there has been a back and forth, it should be again shown inside
// the same dev dashboard with the proper graph and the line, the arrow marks." and "all the nodes ... need to be existing in the graph".
// Seams: collect + buildFlow (src/collector.mjs) link the fable-chain naming contract ("plan|check|context|run T-<n> r<k>:",
// "build|test|review T-<n>:") into one chain per ticket, with the ticket's fields.promptLoop for verdicts; "ops:" and
// "explore:" stay plain helpers. layoutFlow + drawFlow (public/flow.js) draw it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readdirSync, statSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { collect, buildFlow, loopRole } from '../src/collector.mjs';
import { makeDocument } from './fake-dom.mjs';
import * as F from '../public/flow.js';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'loop');
const SID = '22222222-aaaa-4bbb-8ccc-000000000002';
const NOW = Date.parse('2026-11-21T10:30:00Z');
function copy() {
  const dir = mkdtempSync(join(tmpdir(), 'desk-loop-'));
  cpSync(FIX, dir, { recursive: true });
  const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else { const t = new Date(NOW - 600_000); utimesSync(p, t, t); } } };
  walk(dir);
  return join(dir, 'projects');
}
const LOOP = [
  { round: 1, from: 'plan', to: 'check' },
  { round: 1, from: 'check', to: 'plan', verdict: 'revise', note: 'acceptance missing' },
  { round: 2, from: 'check', to: 'context', verdict: 'need-context', note: 'which seam owns the guard' },
  { round: 2, from: 'context', to: 'plan' },
  { round: 3, from: 'check', to: 'build', verdict: 'ready', note: 'confidence 90%' },
  { round: 3, from: 'check', to: 'test', verdict: 'ready', confidence: 0.9 },
  { round: 1, from: 'run', to: 'plan', verdict: 'red', note: '2 tests red' },
];
async function graph(promptLoop) {
  const db = new DatabaseSync(':memory:');
  await collect({ db, claudeProjectsDir: copy(), procRoot: '/nonexistent', now: NOW, config: {}, runGit: async () => null,
    boardTickets: [{ key: 'T-0050', name: 'Guard change' }] });
  return buildFlow(db, { now: NOW, tickets: [{ key: 'T-0050', name: 'Guard change', ownerWords: 'loop the prompt', promptLoop }] });
}
const A = (i) => `b${String(i).padStart(2, '0')}00000000000000`;
const edgeList = (g) => g.edges.map((e) => `${e.from}>${e.to}${e.loop ? ` ${e.loop}` : ''}${e.label ? ` [${e.label}]` : ''}`).sort();
// re-pin T-0097 reasons 1, 2 (plan section 9): every chain now ends with a final placeholder and the Done card, Done > next
const chain = (ready) => [
  'ask:T-0050>ticket:T-0050', `ticket:T-0050>${SID}`, `${SID}>${A(1)} forward`, `${SID}>${A(16)}`, `${SID}>${A(17)}`, `${A(16)}>next:T-0050`, `${A(17)}>next:T-0050`,
  `${A(1)}>${A(2)} forward`, `${A(2)}>${A(3)} back [revise]`, `${A(3)}>${A(4)} forward`, `${A(4)}>${A(5)} back [need-context]`,
  `${A(5)}>${A(6)} forward`, `${A(6)}>${A(7)} forward`, `${A(7)}>${A(8)} ready [${ready}]`, `${A(7)}>${A(9)} ready [${ready}]`,
  `${A(8)}>${A(10)} forward`, `${A(9)}>${A(10)} forward`, `${A(10)}>${A(11)} back [red]`, `${A(11)}>${A(12)} forward`,
  `${A(12)}>${A(13)} ready [ready]`, `${A(13)}>${A(14)} forward`, `${A(14)}>${A(15)} forward [green]`,
  `${A(15)}>stage:T-0050:final forward`, 'stage:T-0050:final>done:T-0050 forward', 'done:T-0050>next:T-0050'].sort();

test('DDL-T1 collector: plan/check/context/build/test/run/review descriptions and the ticket promptLoop link into one chain per ticket', async () => {
  assert.deepEqual(loopRole('plan T-0050 r2: revise the build prompt'), { role: 'plan', ticket: 'T-0050', round: 2 });
  assert.deepEqual(loopRole('run T-0050 r1: run the suite'), { role: 'run', ticket: 'T-0050', round: 1 });
  assert.deepEqual(loopRole('build T-0050: build it'), { role: 'build', ticket: 'T-0050', round: null });
  assert.deepEqual(loopRole('review T-0050: review'), { role: 'review', ticket: 'T-0050', round: null });
  for (const s of ['T-0042 builder: flow collector', 'ops: relay', 'explore: map', 'plan T-0050: no round']) assert.equal(loopRole(s), null);
  const g = await graph(LOOP);
  const node = (id) => g.nodes.find((n) => n.id === id);
  assert.equal(g.chains.length, 1); assert.equal(g.nodes.filter((n) => n.kind === 'ask').length, 1);
  for (let i = 1; i <= 17; i++) assert.ok(node(A(i)), `agent ${i} is in the graph`);
  assert.deepEqual([1, 4, 5, 8, 9, 10, 15].map((i) => node(A(i)).loop), [{ role: 'plan', round: 1 }, { role: 'check', round: 2 },
    { role: 'context', round: 2 }, { role: 'build', round: null }, { role: 'test', round: null }, { role: 'run', round: 1 }, { role: 'review', round: null }]);
  assert.equal(node(A(16)).loop, undefined, 'ops: is a plain helper');
  assert.deepEqual([2, 5, 9, 10].map((i) => node(A(i)).colour), ['orange', 'green', 'green', 'blue']);
  assert.deepEqual(edgeList(g), chain('ready, confidence 90%'));
  // no promptLoop on the ticket: the order of the agents gives the same chain, verdicts named by the step they lead to
  assert.deepEqual(edgeList(await graph(undefined)), chain('ready'));
});

// The client side: a chain with the shape the collector gives. Rounds n: revise each round, but round 2 asks for
// context; round n-1 is ready (build and test), the run is red and goes back to plan n, whose check is ready again for
// the same builder; the second run is green into the review.
const L = 'lead', P = (k) => `p${k}`, C = (k) => `c${k}`;
function loopGraph(n, { buildActive = false } = {}) {
  const T = 'T-0050'; const ag = (id, label, colour, model, loop, state = 'ended') => ({ id, kind: 'helper', ticket: T, label, colour, model, state, loop });
  const nodes = [{ id: 'ask:T-0050', kind: 'ask', ticket: T, label: 'loop the prompt' }, { id: 'ticket:T-0050', kind: 'ticket', ticket: T, label: T },
    { id: L, kind: 'lead', ticket: T, label: 'lead', colour: 'green', model: 'claude-opus-5-5', state: 'ended' }];
  const edges = [{ from: 'ask:T-0050', to: 'ticket:T-0050' }, { from: 'ticket:T-0050', to: L }];
  const e = (from, to, loop, label) => edges.push({ from, to, ...(loop ? { loop } : {}), ...(label ? { label } : {}) });
  e(L, P(1), 'forward');
  for (let k = 1; k <= n; k++) {
    nodes.push(ag(P(k), `draft ${k}`, 'orange', 'claude-fable-5', { role: 'plan', round: k }), ag(C(k), `check ${k}`, 'orange', 'claude-fable-5', { role: 'check', round: k }));
    e(P(k), C(k), 'forward');
    if (k === 2) { nodes.push(ag('x2', 'seam', 'green', 'claude-opus-5-5', { role: 'context', round: 2 })); e(C(2), 'x2', 'back', 'need-context'); e('x2', P(3), 'forward'); }
    else if (k < n - 1) e(C(k), P(k + 1), 'back', 'revise');
  }
  nodes.push(ag('B', 'build', 'green', 'claude-opus-5-5', { role: 'build', round: null }, buildActive ? 'active' : 'ended'),
    ag('T', 'tests', 'green', 'claude-opus-5-5', { role: 'test', round: null }), ag('R1', 'run 1', 'blue', 'claude-sonnet-5-5', { role: 'run', round: 1 }),
    ag('R2', 'run 2', 'blue', 'claude-sonnet-5-5', { role: 'run', round: 2 }), ag('V', 'review', 'green', 'claude-opus-5-5', { role: 'review', round: null }),
    { id: 'next:T-0050', kind: 'next', ticket: T, label: 'running' });
  e(C(n - 1), 'B', 'ready', 'ready, confidence 90%'); e(C(n - 1), 'T', 'ready', 'ready, confidence 90%'); e('B', 'R1', 'forward'); e('T', 'R1', 'forward');
  e('R1', P(n), 'back', 'red'); e(C(n), 'B', 'ready', 'ready'); e('B', 'R2', 'forward'); e('R2', 'V', 'forward', 'green'); e('V', 'next:T-0050');
  return { nodes, edges };
}

test('DDL-T2 render: a Prompt loop stage between lead and builder, Fable round cards, curved back arrows labelled with the verdict, ready into the build', () => {
  const lay = F.layoutFlow(loopGraph(4));
  const at = (id) => lay.nodes.find((n) => n.id === id);
  for (const h of [/^PROMPT LOOP/, /^TEST RUN/, /^REVIEW/]) assert.ok(lay.columns.some((c) => h.test(c.label)), `column ${h}`);
  assert.ok(at(L).x < at(P(1)).x && at(P(1)).x < at(C(1)).x && at(C(1)).x < at('x2').x && at('x2').x < at('B').x && at('B').x < at('R1').x && at('R1').x < at('V').x,
    'lead, plan, check, context, build, run, review left to right');
  // re-pin T-0097 reason 3 (plan section 9): build and test no longer share one column; the test column sits right of build
  assert.ok(at('B').x < at('T').x && at('T').x < at('R1').x, 'build, then test, then run, each its own column');
  assert.ok(at(P(1)).y < at(P(2)).y && at(P(2)).y < at(P(4)).y && at(P(1)).x === at(P(4)).x, 'each round its own card, stacked');
  assert.equal(lay.bands.length, 1, 'one row per chain');
  for (const p of lay.nodes) for (const q of lay.nodes) if (p !== q) {
    assert.ok(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y, `${p.id} overlaps ${q.id}`);
  }
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  F.drawFlow(svg, lay, { document: doc });
  const path = (k) => svg.querySelectorAll('[data-edge]').find((p) => p.dataset.edge === k);
  for (const k of [`${C(1)}>${P(2)}`, `${C(2)}>x2`, `R1>${P(4)}`]) {
    assert.match(path(k).getAttribute('class'), /\bback\b/, `${k} is a back arrow`);
    assert.match(path(k).getAttribute('d'), /^M[\d.-]+ [\d.-]+ C/, `${k} is curved`);
    assert.equal(path(k).getAttribute('marker-end'), 'url(#flow-back)');
  }
  assert.match(path(`${C(3)}>B`).getAttribute('class'), /\bready\b/);
  assert.doesNotMatch(path(`${P(1)}>${C(1)}`).getAttribute('class'), /\bback\b/);
  const labels = svg.querySelectorAll('text').filter((t) => /felabel/.test(t.getAttribute('class') ?? '')).map((t) => t.textContent);
  for (const w of ['revise', 'need-context', 'red', 'green', 'ready, confidence 90%']) assert.ok(labels.includes(w), `label ${w}`);
  const card = (id) => svg.querySelectorAll('[data-node]').find((x) => x.dataset.node === id);
  const says = (id, w) => card(id).querySelectorAll('text').some((t) => t.textContent === w);
  assert.match(card(P(2)).getAttribute('class'), /m-fable/); assert.match(card(P(2)).getAttribute('class'), /k-loop/);
  assert.match(card('R1').getAttribute('class'), /m-other/); assert.match(card('B').getAttribute('class'), /m-opus/);
  for (const [id, w] of [[P(2), 'PLAN R2'], ['R1', 'RUN R1'], ['T', 'TEST'], ['V', 'REVIEW'], ['B', 'BUILD']]) assert.ok(says(id, w), `${id} says ${w}`);
});

test('DDL-T3 over four rounds, the earlier ones fold into one card with a count; Active now keeps the whole loop chain in one row', () => {
  const lay = F.layoutFlow(loopGraph(7));
  const ids = new Set(lay.nodes.map((n) => n.id));
  assert.ok(!ids.has(P(1)) && !ids.has(C(3)) && ids.has(P(4)) && ids.has(C(7)) && ids.has('R1'), 'the last four rounds are shown');
  const fold = lay.nodes.find((n) => n.kind === 'fold');
  assert.equal(fold.label, '3 earlier rounds');
  assert.ok(lay.edges.some((e) => e.from === L && e.to === fold.id) && lay.edges.some((e) => e.from === fold.id && e.to === P(4)));
  assert.equal(lay.bands.length, 1);
  const act = F.activeOnly(loopGraph(4, { buildActive: true }));
  assert.ok([P(1), C(1), 'x2', C(4), 'B', 'T', 'R1', 'V', L].every((id) => act.nodes.some((n) => n.id === id)), 'the loop stays with its running builder');
  assert.equal(F.layoutFlow(act).bands.length, 1);
});
