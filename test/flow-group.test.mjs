// GRP-T1 GRP-T2 GRP-T3 GRP-T4 GRP-T5 GRP-T6 GRP-T7 GRP-T8 [sev:high] Dev Desk T-0113: quiet looks and runs folded into group cards.
// Owner words (2026-12-08, verbatim): "So collapse and inactive or done should be in different color. But both of them need to
// be like 20% opacity only. And then both of them should be collapsed into their segments. So if they're like nodes between the
// multiple of such inactive nodes, then the above one should be collapsed into one, the below should be collapsed into one."
// Seam: public/flowgroup.js (contract C0, plan T-0113 section 3): quietKind, groupLabel, groupRuns, frameGroups. Pure data.
// Payloads are hand-built in the T-0097 plan shape (node.loop = {role, round, module?}, kind 'stage' placeholders).
// GRP-T5 and the 6-round case of GRP-T6 lean on W2 (kindOf in layoutFlow, idempotent foldLoops, commit 4cff404).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../public/flow.js';

const OPUS = ['green', 'claude-opus-5-5'], SONNET = ['blue', 'claude-sonnet-5-5'], FABLE = ['orange', 'claude-fable-5-2'];

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); }
  return o;
}
const E = (from, to, loop, label, extra = {}) => ({ from, to, ...(loop ? { loop } : {}), ...(label ? { label } : {}), ...extra });
const head = (T, leadState = 'active') => [{ id: `ask:${T}`, kind: 'ask', ticket: T, label: 'probe ask' }, { id: `ticket:${T}`, kind: 'ticket', ticket: T, label: `${T} probe` },
  { id: `L:${T}`, kind: 'lead', ticket: T, agentId: `L:${T}`, label: 'lead', colour: 'green', model: 'claude-opus-5-5', state: leadState, blocked: false }];
// a plain helper under the lead
const hp = (id, T, state, [colour, model] = OPUS, extra = {}) => ({ id, kind: 'helper', ticket: T, agentId: id, label: id, colour, model, state, blocked: false, ...extra });
// a loop agent card
const ag = (id, T, role, round, module, state = 'ended', [colour, model] = OPUS) => ({ id, kind: 'helper', ticket: T, agentId: id, label: `${role} ${T}`, colour, model, state, blocked: false,
  loop: { role, round, ...(module ? { module } : {}) } });
// a step placeholder
const ph = (id, T, role, round, module, state = 'pending') => ({ id, kind: 'stage', ticket: T, label: `${role}: ${state}`, colour: null, model: null, blocked: false,
  loop: { role, round, ...(module ? { module } : {}) }, stage: { state } });
const byId = (graph, id) => graph.nodes.find((n) => n.id === id);
const ids = (graph) => graph.nodes.map((n) => n.id);
const pairs = (graph) => graph.edges.map((e) => `${e.from}>${e.to}`);

// GRP-T2 base: a running lead with plain helpers ended, ended, RUNNING, ended, ended, ended (h5>h4 links two members)
function sixHelpers({ extra = [], running = ['h3'] } = {}) {
  const T = 'T-9101';
  const models = { h1: OPUS, h2: OPUS, h3: OPUS, h4: OPUS, h5: SONNET, h6: SONNET, h7: OPUS };
  const hs = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', ...extra];
  const nodes = [...head(T), ...hs.map((h) => hp(h, T, running.includes(h) ? 'active' : 'ended', models[h]))];
  const edges = [E(`ask:${T}`, `ticket:${T}`), E(`ticket:${T}`, `L:${T}`), ...hs.map((h) => E(`L:${T}`, h, null, 'started')), E('h5', 'h4')];
  return { nodes, edges, summary: { active: 1 } };
}

test('GRP-T1: quietKind gives done, planned or null for every card kind, in a live and in a quiet chain', () => {
  for (const live of [true, false]) {
    assert.equal(F.quietKind({ kind: 'helper', state: 'ended', blocked: true }, live), null, 'a blocked ended agent is never quiet');
    assert.equal(F.quietKind({ kind: 'lead', state: 'active', blocked: true }, live), null);
    assert.equal(F.quietKind({ kind: 'stage', stage: { state: 'pending' }, blocked: true }, live), null, 'a blocked step is never quiet');
    assert.equal(F.quietKind({ kind: 'next', blocked: true }, live), null, 'a blocked next is never quiet');
    assert.equal(F.quietKind({ kind: 'lead', state: 'active' }, live), null);
    assert.equal(F.quietKind({ kind: 'helper', state: 'active' }, live), null);
    assert.equal(F.quietKind({ kind: 'lead', state: 'ended' }, live), 'done');
    assert.equal(F.quietKind({ kind: 'helper', state: 'ended' }, live), 'done');
    assert.equal(F.quietKind({ kind: 'helper', state: 'dead' }, live), 'done', 'any state but active is done');
    assert.equal(F.quietKind({ kind: 'stage', stage: { state: 'pending' } }, live), 'planned');
    assert.equal(F.quietKind({ kind: 'stage', stage: { state: 'skipped' } }, live), 'done');
    assert.equal(F.quietKind({ kind: 'stage', stage: { state: 'done' } }, live), 'done');
    assert.equal(F.quietKind({ kind: 'fold', label: '2 earlier rounds' }, live), 'done');
    for (const kind of ['ask', 'ticket', 'next']) assert.equal(F.quietKind({ kind }, live), live ? null : 'done', `${kind} in a ${live ? 'live' : 'quiet'} chain`);
    assert.equal(F.quietKind({ kind: 'group', q: 'done', group: { kind: 'done', count: 2 } }, live), null, 'a group card is not tagged again');
    assert.equal(F.quietKind({ kind: 'mystery' }, live), null);
  }
  assert.equal(F.groupLabel('done', 7), '7 done');
  assert.equal(F.groupLabel('planned', 4), '4 planned');
  assert.equal(F.GROUP_MIN, 2);
});

test('GRP-T2: a running helper between ended ones splits them into the group above and the group below; edges move; input untouched', () => {
  const g = sixHelpers();
  const before = structuredClone(g);
  deepFreeze(g);
  const { graph, groups } = F.groupRuns(g);
  assert.deepEqual(g, before, 'the input graph is not changed');
  assert.deepEqual(ids(graph), ['ask:T-9101', 'ticket:T-9101', 'L:T-9101', 'group:h1', 'h3', 'group:h4'], 'group above, running card, group below, in that order');
  const up = byId(graph, 'group:h1'), down = byId(graph, 'group:h4');
  for (const [n, count, members, summary] of [[up, 2, ['h1', 'h2'], '2 Opus'], [down, 3, ['h4', 'h5', 'h6'], '2 Sonnet, 1 Opus']]) {
    assert.equal(n.kind, 'group'); assert.equal(n.q, 'done'); assert.equal(n.ticket, 'T-9101');
    assert.equal(n.label, `${count} done`);
    assert.deepEqual(n.group, { kind: 'done', count, ids: members, as: 'helper', summary });
    for (const k of ['state', 'colour', 'model', 'loop']) assert.ok(!(k in n), `a group card has no ${k}`);
  }
  assert.equal(byId(graph, 'h3').q, undefined, 'the running card is not tagged');
  assert.equal(byId(graph, 'L:T-9101').q, undefined, 'the running lead is not tagged');
  assert.deepEqual(pairs(graph), ['ask:T-9101>ticket:T-9101', 'ticket:T-9101>L:T-9101', 'L:T-9101>group:h1', 'L:T-9101>h3', 'L:T-9101>group:h4'],
    'edge ends move to the group; no group-to-itself edge; one edge per from>to; order kept');
  assert.equal(graph.edges[2].label, 'started', 'a moved edge keeps its fields');
  assert.deepEqual(graph.summary, { active: 1 }, 'other graph fields are kept');
  assert.deepEqual(groups, [{ id: 'group:h1', kind: 'done', count: 2, ids: ['h1', 'h2'], open: false }, { id: 'group:h4', kind: 'done', count: 3, ids: ['h4', 'h5', 'h6'], open: false }]);
});

// Review of 3a8ca0a (blocking): a run is read per column, not per ticket in that column, so any card between two runs ends them.
test('GRP-T2b: a running helper of another ticket (or none) between ended helpers splits them: 1 card, running, "2 done" group; never one group of 3', () => {
  for (const other of ['T-9199', null]) {
    const T = 'T-9102';
    const nodes = [...head(T), hp('a', T, 'ended'), { ...hp('b', T, 'active'), ticket: other }, hp('c', T, 'ended'), hp('d', T, 'ended')];
    const edges = [E(`ask:${T}`, `ticket:${T}`), E(`ticket:${T}`, `L:${T}`), ...['a', 'b', 'c', 'd'].map((x) => E(`L:${T}`, x))];
    const { graph, groups } = F.groupRuns({ nodes, edges });
    assert.deepEqual(groups.map((x) => [x.id, x.ids]), [['group:c', ['c', 'd']]], `ticket ${other}: the running card ends the run above it`);
    assert.deepEqual(ids(graph), [`ask:${T}`, `ticket:${T}`, `L:${T}`, 'a', 'b', 'group:c'], `ticket ${other}: card, running card, group below`);
    assert.equal(byId(graph, 'a').q, 'done', 'a run of 1 stays a faded card');
    const L = F.layoutFlow(graph); const y = (id) => L.nodes.find((n) => n.id === id).y;
    assert.ok(y('a') < y('b') && y('b') < y('group:c'), `ticket ${other}: above one, below one`);
  }
});

// Review of 3a8ca0a (nit 6): only edges moved onto a group are deduped; a repeated edge between two plain cards stays.
test('GRP-T2c: a duplicate edge between two plain cards survives when a group folds elsewhere', () => {
  const g = sixHelpers();
  g.edges.push(E('ask:T-9101', 'ticket:T-9101', null, 'again'), E('L:T-9101', 'h3', null, 'again'));
  const { graph, groups } = F.groupRuns(g);
  assert.ok(groups.some((x) => !x.open), 'a group folds');
  assert.equal(pairs(graph).filter((p) => p === 'ask:T-9101>ticket:T-9101').length, 2, 'ask>ticket twice, as given');
  assert.equal(pairs(graph).filter((p) => p === 'L:T-9101>h3').length, 2, 'lead>running helper twice, as given');
  assert.equal(pairs(graph).filter((p) => p === 'L:T-9101>group:h4').length, 1, 'edges moved onto a group are still one per from>to');
});

// a loop ticket whose TEST column holds the given cards (one per module W1..), builds all running
function testColumn(T, kinds) {
  const nodes = [...head(T), ag(`p1:${T}`, T, 'plan', 1, null, 'ended', FABLE), ag(`c1:${T}`, T, 'check', 1, null, 'ended', FABLE)];
  const edges = [E(`ask:${T}`, `ticket:${T}`), E(`ticket:${T}`, `L:${T}`), E(`L:${T}`, `p1:${T}`, 'forward'), E(`p1:${T}`, `c1:${T}`, 'forward')];
  kinds.forEach((k, i) => {
    const m = `W${i + 1}`, b = `b${m}:${T}`, t = k === 'done' ? `t${m}:${T}` : `stage:${T}:test:${m}`;
    nodes.push(ag(b, T, 'build', null, m, 'active'), k === 'done' ? ag(t, T, 'test', null, m) : ph(t, T, 'test', null, m));
    edges.push(E(`c1:${T}`, b, 'ready', 'ready'), E(b, t, 'forward', null, k === 'done' ? {} : { stage: 'pending' }));
  });
  return { nodes, edges };
}

test('GRP-T3: one column done, done, planned, planned gives one group per kind; done, planned, done gives three plain cards; a run of 1 is never a group', () => {
  const T = 'T-9103';
  const { graph, groups } = F.groupRuns(testColumn(T, ['done', 'done', 'planned', 'planned']));
  assert.deepEqual(groups.map((x) => [x.id, x.kind, x.count, x.ids]), [[`group:tW1:${T}`, 'done', 2, [`tW1:${T}`, `tW2:${T}`]],
    [`group:stage:${T}:test:W3`, 'planned', 2, [`stage:${T}:test:W3`, `stage:${T}:test:W4`]]]);
  const done = byId(graph, `group:tW1:${T}`), planned = byId(graph, `group:stage:${T}:test:W3`);
  assert.equal(done.label, '2 done'); assert.equal(done.q, 'done'); assert.equal(done.group.as, 'helper'); assert.equal(done.group.summary, '2 Opus');
  assert.deepEqual(done.loop, { role: 'test', round: null, module: 'W1' }, 'a group whose first member has a loop carries a copy of it');
  assert.equal(planned.label, '2 planned'); assert.equal(planned.q, 'planned'); assert.equal(planned.group.as, 'stage'); assert.equal(planned.group.summary, 'test');
  assert.equal(byId(graph, `p1:${T}`).q, 'done', 'a single ended plan card stays a card, tagged');
  assert.equal(byId(graph, `c1:${T}`).q, 'done');
  assert.equal(graph.nodes.filter((n) => n.kind === 'group').length, 2);

  const T2 = 'T-9104';
  const mixed = F.groupRuns(testColumn(T2, ['done', 'planned', 'done']));
  assert.deepEqual(mixed.groups, [], 'done, planned, done: no run of two of one kind');
  assert.ok(!mixed.graph.nodes.some((n) => n.kind === 'group'), 'a run of 1 is never a group');
  assert.deepEqual([`tW1:${T2}`, `stage:${T2}:test:W2`, `tW3:${T2}`].map((id) => byId(mixed.graph, id)?.q), ['done', 'planned', 'done']);
});

test('GRP-T4: open state comes from any member id in shown or reveal; it survives a split and a run that grows; off gives the graph back', () => {
  const g = sixHelpers();
  const open = F.groupRuns(g, { shown: new Set(['h2']) });
  assert.deepEqual(open.groups.map((x) => [x.id, x.open]), [['group:h1', true], ['group:h4', false]], 'a middle member id opens its group');
  assert.deepEqual(ids(open.graph), ['ask:T-9101', 'ticket:T-9101', 'L:T-9101', 'h1', 'h2', 'h3', 'group:h4']);
  for (const id of ['h1', 'h2']) { const n = byId(open.graph, id); assert.equal(n.q, 'done'); assert.equal(n.groupId, 'group:h1'); }
  assert.notEqual(byId(open.graph, 'h1'), g.nodes.find((n) => n.id === 'h1'), 'a tagged node is a new object');
  assert.ok(!('groupId' in byId(open.graph, 'h3')));

  // five ended in a row, all opened; then the middle one starts running: both halves stay open
  const T = 'T-9105';
  const five = (mid) => ({ nodes: [...head(T), ...['e1', 'e2', 'e3', 'e4', 'e5'].map((id) => hp(id, T, id === mid ? 'active' : 'ended'))],
    edges: [E(`ask:${T}`, `ticket:${T}`), E(`ticket:${T}`, `L:${T}`), ...['e1', 'e2', 'e3', 'e4', 'e5'].map((id) => E(`L:${T}`, id))] });
  const shown = new Set(['e1', 'e2', 'e3', 'e4', 'e5']);
  assert.deepEqual(F.groupRuns(five(null), { shown }).groups.map((x) => [x.id, x.count, x.open]), [['group:e1', 5, true]]);
  const split = F.groupRuns(five('e3'), { shown });
  assert.deepEqual(split.groups.map((x) => [x.id, x.ids, x.open]), [['group:e1', ['e1', 'e2'], true], ['group:e4', ['e4', 'e5'], true]], 'both halves stay open');
  assert.equal(byId(split.graph, 'e5').groupId, 'group:e4');

  // a new ended card next to an open run joins it, open
  const grown = F.groupRuns(sixHelpers({ extra: ['h7'] }), { shown: new Set(['h4', 'h5', 'h6']) });
  assert.deepEqual(grown.groups.find((x) => x.id === 'group:h4'), { id: 'group:h4', kind: 'done', count: 4, ids: ['h4', 'h5', 'h6', 'h7'], open: true });
  assert.equal(byId(grown.graph, 'h7').groupId, 'group:h4');

  const revealed = F.groupRuns(g, { reveal: new Set(['h5']) });
  assert.deepEqual(revealed.groups.map((x) => [x.id, x.open]), [['group:h1', false], ['group:h4', true]], 'an id in reveal opens its group');
  assert.ok(byId(revealed.graph, 'h5') && !byId(revealed.graph, 'group:h4'));

  const off = F.groupRuns(g, { shown: new Set(['h1']), off: true });
  assert.equal(off.graph, g, 'off: the same graph object');
  assert.deepEqual(off.groups, []);
});

// a full T-0097 chain: plan r1 r2, check r1 r2, build/test/run W1 to W5 with build W3 running, pending review, final, Done
function fullChain() {
  const T = 'T-9106';
  const mods = ['W1', 'W2', 'W3', 'W4', 'W5'];
  const nodes = [...head(T, 'ended'), ag('p1', T, 'plan', 1, null, 'ended', FABLE), ag('c1', T, 'check', 1, null, 'ended', FABLE),
    ag('p2', T, 'plan', 2, null, 'ended', FABLE), ag('c2', T, 'check', 2, null, 'ended', FABLE),
    ...mods.flatMap((m) => [ag(`b${m}`, T, 'build', null, m, m === 'W3' ? 'active' : 'ended'), ag(`t${m}`, T, 'test', null, m), ag(`r${m}`, T, 'run', 1, m, 'ended', SONNET)]),
    ph(`stage:${T}:review`, T, 'review', null, null), ph(`stage:${T}:final`, T, 'final', 1, null), ph(`done:${T}`, T, 'done', null, null),
    { id: `next:${T}`, kind: 'next', ticket: T, label: 'running' }];
  const edges = [E(`ask:${T}`, `ticket:${T}`), E(`ticket:${T}`, `L:${T}`), E(`L:${T}`, 'p1', 'forward'), E('p1', 'c1', 'forward'), E('c1', 'p2', 'back', 'revise'),
    E('p2', 'c2', 'forward'), ...mods.flatMap((m) => [E('c2', `b${m}`, 'ready', 'ready'), E(`b${m}`, `t${m}`, 'forward'), E(`t${m}`, `r${m}`, 'forward'),
      E(`r${m}`, `stage:${T}:review`, 'forward', null, { stage: 'pending' })]),
    E(`stage:${T}:review`, `stage:${T}:final`, 'forward', null, { stage: 'pending' }), E(`stage:${T}:final`, `done:${T}`, 'forward', null, { stage: 'pending' }), E(`done:${T}`, `next:${T}`)];
  return { nodes, edges };
}
// the T-0097 rework payload: final r1 sends W2 back to rework; everything ended but the lead
function reworkChain() {
  const T = 'T-9107';
  const nodes = [...head(T), ag('p1', T, 'plan', 1, null, 'ended', FABLE), ag('c1', T, 'check', 1, null, 'ended', FABLE),
    ag('bW1', T, 'build', null, 'W1'), ag('bW2', T, 'build', null, 'W2'), ag('tW1', T, 'test', null, 'W1'), ag('tW2', T, 'test', null, 'W2'),
    ag('r1W1', T, 'run', 1, 'W1', 'ended', SONNET), ag('r1W2', T, 'run', 1, 'W2', 'ended', SONNET), ag('rv', T, 'review', null, null),
    ag('f1', T, 'final', 1, null), ag('rw1', T, 'rework', 1, 'W2'), ag('r2W2', T, 'run', 2, 'W2', 'ended', SONNET), ag('f2', T, 'final', 2, null),
    ph(`done:${T}`, T, 'done', null, null), { id: `next:${T}`, kind: 'next', ticket: T, label: 'running' }];
  const edges = [E(`ask:${T}`, `ticket:${T}`), E(`ticket:${T}`, `L:${T}`), E(`L:${T}`, 'p1', 'forward'), E('p1', 'c1', 'forward'),
    E('c1', 'bW1', 'ready', 'ready'), E('c1', 'bW2', 'ready', 'ready'), E('bW1', 'tW1', 'forward'), E('bW2', 'tW2', 'forward'), E('tW1', 'r1W1', 'forward'), E('tW2', 'r1W2', 'forward'),
    E('r1W1', 'rv', 'forward', 'green'), E('r1W2', 'rv', 'forward', 'green'), E('rv', 'f1', 'forward'), E('f1', 'rw1', 'rework', 'rework', { note: 'W2 misses a case' }),
    E('rw1', 'r2W2', 'forward'), E('r2W2', 'f2', 'forward', 'green'), E('f2', `done:${T}`, 'forward', null, { stage: 'pending' }), E(`done:${T}`, `next:${T}`)];
  return { nodes, edges };
}
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
// per ticket and column x, the card ids top to bottom
function columns(layout) {
  const cols = new Map();
  for (const n of [...layout.nodes].sort((a, b) => a.y - b.y)) { const k = `${n.ticket}|${n.x}`; if (!cols.has(k)) cols.set(k, []); cols.get(k).push(n.id); }
  return cols;
}

test('GRP-T5: the folded graph lays out with no overlap, each group in its first member\'s column and place, every edge drawn, rework edge kept', () => {
  for (const [name, g] of [['full chain', fullChain()], ['rework', reworkChain()]]) {
    const { graph, groups } = F.groupRuns(g);
    assert.ok(groups.length >= 3, `${name}: runs were folded`);
    const L0 = F.layoutFlow(g), L1 = F.layoutFlow(graph);
    for (let i = 0; i < L1.nodes.length; i++) for (let j = i + 1; j < L1.nodes.length; j++)
      assert.ok(!overlap(L1.nodes[i], L1.nodes[j]), `${name}: ${L1.nodes[i].id} and ${L1.nodes[j].id} overlap`);
    const drawn = new Set(L1.nodes.map((n) => n.id));
    for (const e of graph.edges) assert.ok(drawn.has(e.from) && drawn.has(e.to), `${name}: edge ${e.from}>${e.to} has both ends drawn`);
    assert.equal(L1.edges.length, graph.edges.length, `${name}: every edge is drawn`);
    const memberOf = new Map(groups.flatMap((x) => x.ids.map((id) => [id, x.id])));
    for (const x of groups) {
      const first = L0.nodes.find((n) => n.id === x.ids[0]), card = L1.nodes.find((n) => n.id === x.id);
      assert.equal(card.x, first.x, `${name}: ${x.id} sits in its first member's column`);
    }
    // y order per column: the unfolded column with each run collapsed to its group id, read top to bottom
    const before = columns(L0), after = columns(L1);
    for (const [k, col] of before) {
      const folded = col.map((id) => memberOf.get(id) ?? id).filter((id, i, a) => i === 0 || a[i - 1] !== id);
      assert.deepEqual(after.get(k), folded, `${name}: column ${k} keeps its order with groups in their first member's place`);
    }
  }
  const { graph, groups } = F.groupRuns(reworkChain());
  const gf = groups.find((x) => x.ids.includes('f1')), gr = groups.find((x) => x.ids.includes('rw1'));
  assert.ok(gf && gr && gf.id !== gr.id, 'final r1 and the rework sit in two different groups');
  const L = F.layoutFlow(graph);
  const back = L.edges.find((e) => e.from === gf.id && e.to === gr.id);
  assert.ok(back, 'the rework edge between the two groups is still there');
  assert.equal(back.loop, 'rework'); assert.equal(back.label, 'rework');
});

// a ticket with 6 prompt-loop rounds: foldLoops folds rounds 1 and 2 into one "2 earlier rounds" card
function sixRounds() {
  const T = 'T-9108';
  const nodes = [...head(T)]; const edges = [E(`ask:${T}`, `ticket:${T}`), E(`ticket:${T}`, `L:${T}`), E(`L:${T}`, 'p1', 'forward')];
  for (let r = 1; r <= 6; r++) {
    nodes.push(ag(`p${r}`, T, 'plan', r, null, 'ended', FABLE), ag(`c${r}`, T, 'check', r, null, 'ended', FABLE));
    edges.push(E(`p${r}`, `c${r}`, 'forward'), ...(r < 6 ? [E(`c${r}`, `p${r + 1}`, 'back', 'revise')] : []));
  }
  return { nodes, edges };
}

test('GRP-T6: quietKind of a fold card is done', () => {
  const fold = { id: 'fold:T-1', kind: 'fold', ticket: 'T-1', label: '2 earlier rounds', loop: { role: 'fold', round: 2 } };
  assert.equal(F.quietKind(fold, true), 'done');
  assert.equal(F.quietKind(fold, false), 'done');
});

test('GRP-T6: on a 6-round ticket there is one "earlier rounds" card, tagged done, in no group, and it ends the run under it', () => {
  const { graph, groups } = F.groupRuns(sixRounds());
  const folds = graph.nodes.filter((n) => n.kind === 'fold');
  assert.equal(folds.length, 1, 'exactly one earlier-rounds card');
  assert.equal(folds[0].q, 'done');
  assert.ok(!groups.some((x) => x.ids.includes(folds[0].id)), 'the fold card is in no group');
  assert.deepEqual(groups.map((x) => [x.id, x.ids]).sort(), [['group:c3', ['c3', 'c4', 'c5', 'c6']], ['group:p3', ['p3', 'p4', 'p5', 'p6']]]);
  assert.equal(F.layoutFlow(graph).nodes.filter((n) => n.kind === 'fold').length, 1, 'the layout does not fold a second time');
});

test('GRP-T7: frameGroups frames each open group (members box + 6, tab 22 high 17 above), none for a folded one; the layout is not changed', () => {
  const r = F.groupRuns(sixHelpers(), { shown: new Set(['h4', 'h5', 'h6']) });
  const L = F.layoutFlow(r.graph);
  const before = structuredClone(L);
  const out = F.frameGroups(L, r.groups);
  assert.deepEqual(L, before, 'the layout given is not changed');
  assert.ok(!('groups' in L));
  assert.equal(out.nodes, L.nodes); assert.equal(out.edges, L.edges);
  assert.equal(out.groups.length, 1, 'only the open group gets a frame');
  const fr = out.groups[0];
  const [h4, h5, h6] = ['h4', 'h5', 'h6'].map((id) => L.nodes.find((n) => n.id === id));
  assert.deepEqual([fr.id, fr.kind, fr.count, fr.label], ['group:h4', 'done', 3, '3 done']);
  assert.deepEqual([fr.x, fr.y, fr.w, fr.h], [h4.x - 6, h4.y - 6, h4.w + 12, h6.y + h6.h - h4.y + 12], 'frame = the members\' box plus 6 px each side');
  for (const m of [h4, h5, h6]) assert.ok(m.x >= fr.x && m.y >= fr.y && m.x + m.w <= fr.x + fr.w && m.y + m.h <= fr.y + fr.h, `${m.id} inside the frame`);
  for (const other of L.nodes.filter((n) => n.x === h4.x && !['h4', 'h5', 'h6'].includes(n.id))) assert.ok(!overlap(other, fr), `${other.id} is outside the frame`);
  assert.equal(fr.tab.h, 22); assert.equal(fr.tab.y, h4.y - 17); assert.equal(fr.tab.x, fr.x + 10); assert.ok(fr.tab.w >= 84);
  assert.deepEqual(F.frameGroups(L, r.groups), out, 'given twice, the same answer');
  assert.deepEqual(L, before);
  const folded = F.groupRuns(sixHelpers());
  assert.deepEqual(F.frameGroups(F.layoutFlow(folded.graph), folded.groups).groups, [], 'a folded group gets no frame');
});

test('GRP-T8: ask, ticket and next fade in a chain with nothing running and are never members; a blocked next does not; a live chain tags none', () => {
  const T = 'T-9109';
  const quiet = (nextBlocked) => ({ nodes: [...head(T, 'ended'), hp('q1', T, 'ended'), hp('q2', T, 'ended'), { id: `next:${T}`, kind: 'next', ticket: T, label: 'next', ...(nextBlocked ? { blocked: true } : {}) }],
    edges: [E(`ask:${T}`, `ticket:${T}`), E(`ticket:${T}`, `L:${T}`), E(`L:${T}`, 'q1'), E(`L:${T}`, 'q2'), E('q1', `next:${T}`), E('q2', `next:${T}`)] });
  const a = F.groupRuns(quiet(false));
  for (const id of [`ask:${T}`, `ticket:${T}`, `next:${T}`]) assert.equal(byId(a.graph, id).q, 'done', `${id} fades in a quiet chain`);
  assert.deepEqual(a.groups.map((x) => x.ids), [['q1', 'q2']], 'only the agents are members');
  assert.equal(byId(a.graph, `L:${T}`).q, 'done');
  const b = F.groupRuns(quiet(true));
  assert.equal(byId(b.graph, `next:${T}`).q, undefined, 'a blocked next is not tagged');
  assert.equal(byId(b.graph, `ask:${T}`).q, undefined, 'a blocked card makes the chain live');
  const live = quiet(false); live.nodes = live.nodes.map((n) => (n.id === 'q2' ? { ...n, state: 'active' } : n));
  const c = F.groupRuns(live);
  for (const id of [`ask:${T}`, `ticket:${T}`, `next:${T}`]) assert.equal(byId(c.graph, id).q, undefined, `${id} keeps its look in a live chain`);
});
