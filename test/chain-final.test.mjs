// DDN-T8 DDN-T9 DDN-T10 DDN-T11 DDN-T12 [sev:high] Dev Desk T-0097: testing per module, the final consolidator, rework loop and Done.
// Owner words (2026-12-05, verbatim): "So in the dev desk graph, I think the testing graphs are missing. I'm not sure, are we doing
// testing? So we need to use /tdd as the testing process. Or skill, for each activity or each code developed by any module, need to
// be reviewed and tested using this. And then goes back and forth until it is done. And I think there should be a final agent that
// consolidates all of them, reviews it on its level, so does the /code-review /mattpocock-skills:code-review
// /pstack:thermo-nuclear-code-quality-review complete this, and then we can say and if there are any changes, it again goes
// back to one of the Opus module to rework on it, and then finally when it is done, it shows up there."
// DDN-T8 loopRole: final and rework need a round; the W<n> module tag is read for build, test, run, rework only.
// DDN-T9 chainEdges: build Wk > test Wk > run Wk, run > every review and the final, review > final, final > rework > run (loop rework).
// DDN-T10 chainStages: final placeholder (and final r<k+1> after a rework), never a rework placeholder, the Done card and its edge.
// DDN-T11 chainStages + buildFlow: per-module test and run placeholders gated by config.flow.moduleSince; final nodes carry
//          config.flow.finalReviews.
// DDN-T12 buildFlow: the T-9001 payload (rework state), Done > next, a role agent with no edge out goes to the final slot,
//          final and rework pulled in, a non-chain ticket unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import * as C from '../src/flow-chain.mjs';
import * as K from '../src/collector.mjs';

const NOW = Date.parse('2026-12-05T08:00:00Z');
const MIN = 60_000, HOUR = 60 * MIN;
const MODEL = { plan: 'claude-fable-5-2', check: 'claude-fable-5-2', context: 'claude-opus-5-5', build: 'claude-opus-5-5', test: 'claude-opus-5-5',
  run: 'claude-sonnet-5-5', review: 'claude-opus-5-5', final: 'claude-opus-5-5', rework: 'claude-opus-5-5' };
// the test's own config: never config.example.json
const REVIEWS = ['rev one alpha', 'rev two beta', 'rev three gamma'];
const CFG = { flow: { chainSince: '2026-12-04', moduleSince: '2026-12-05T09:00:00Z', finalReviews: REVIEWS } };
const AFTER = '2026-12-05T10:00:00Z', BEFORE = '2026-12-05T08:30:00Z';

// ---- seeding (test/chain-nodes.test.mjs pattern) ----
function seed(rows) {
  const db = new DatabaseSync(':memory:'); K.listAgents(db);
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
  for (const r of rows) ins.run(r.id, r.session ?? 'S0', r.parent ?? 'S0', r.kind ?? 'helper', r.name, r.description ?? r.name, r.ticket ?? null, r.model ?? null,
    r.state ?? 'ended', r.prompt ?? null, r.started, r.last ?? r.started + 30_000, NOW, r.machine ?? null);
  return db;
}
const ag = (id, desc, T, i, extra = {}) => {
  const role = C.loopRole(desc)?.role;
  return { id, name: desc, ticket: T, model: MODEL[role] ?? 'claude-opus-5-5', started: NOW - 40 * MIN + i * MIN, ...extra };
};
// chainEdges / chainStages agent shape: [{id, started, role, round, module?}]
const A = (id, role, round, module, i) => ({ id, started: NOW - HOUR + i * MIN, role, round, ...(module ? { module } : {}) });
const edgeKey = (e) => `${e.from}>${e.to}`;
const edgeStr = (e) => `${e.from}>${e.to} ${e.loop}${e.label ? ` [${e.label}]` : ''}`;
const nodeOf = (g, id) => g.nodes.find((n) => n.id === id);
const find = (edges, k) => edges.find((e) => edgeKey(e) === k);

// ---- DDN-T8 ----
// Δ 2026-12-22 (T-0208): names the agents really carry. The round of a build, test or review is read over, as a rewrite's is.
test('DDN-T8 loopRole: build, test and review may carry a round, and a part tag may stand without a colon', () => {
  const L = C.loopRole; const r = (role, more = {}) => ({ role, ticket: 'T-0208', round: null, ...more });
  assert.deepEqual(L('review T-0208 r5: events reader'), r('review')); assert.deepEqual(L('build T-0208 r2: page'), r('build')); assert.deepEqual(L('test T-0208 r2: cases'), r('test'));
  assert.deepEqual(L('build T-0208 r2: W2 page'), r('build', { module: 'W2' }), 'the module is read behind a round too');
  assert.deepEqual(L('build T-0208 B1 reporter'), r('build')); assert.deepEqual(L('test T-0208 TW1 reporter tests'), r('test')); assert.deepEqual(L('build T-0208 W2 page'), r('build', { module: 'W2' }));
  for (const s of ['build T-0208 the page', 'build T-0208', 'build T-0208 B1x page', 'review T-0208 rows', 'plan T-0208: x', 'final T-0208: x', 'run T-0208 B1 x']) assert.equal(L(s), null, s);
});
test('DDN-T8 build, test and run still pair by module when the names carry a round or no colon', () => {
  const names = ['build T-0208 r2: W1 a', 'build T-0208 W2 b', 'test T-0208 r2: W1 c', 'test T-0208 W2 d', 'run T-0208 r1: W1 e', 'run T-0208 r1: W2 f'];
  const agents = names.map((n, i) => { const { ticket, ...role } = C.loopRole(n); return { id: String(i), started: i + 1, ...role }; });
  const edges = C.chainEdges(agents).map((e) => `${e.from}>${e.to}`); for (const e of ['0>2', '1>3', '2>4', '3>5']) assert.ok(edges.includes(e), `${e} in ${edges}`);
  for (const e of ['0>3', '1>2', '2>5', '3>4']) assert.ok(!edges.includes(e), `${e} crosses modules`);
});

test('DDN-T8 loopRole: final and rework need a round, a 4-digit ticket; W<n> module tag on build, test, run, rework only', () => {
  assert.equal(typeof C.loopRole, 'function', 'src/flow-chain.mjs exports loopRole');
  const L = C.loopRole;
  assert.deepEqual(L('final T-0097 r1: consolidate'), { role: 'final', ticket: 'T-0097', round: 1 }, 'final with a round');
  assert.deepEqual(L('final T-0097 r12: consolidate again'), { role: 'final', ticket: 'T-0097', round: 12 });
  assert.equal(L('final T-0097: x'), null, 'final without a round is no role');
  assert.deepEqual(L('rework T-0097 r1: fix the overlap'), { role: 'rework', ticket: 'T-0097', round: 1 }, 'untagged rework: no module key');
  assert.deepEqual(L('rework T-0097 r2: W2 fix the overlap'), { role: 'rework', ticket: 'T-0097', round: 2, module: 'W2' }, 'rework tag');
  assert.equal(L('rework T-0097: W2 x'), null, 'rework without a round is no role');
  assert.equal(L('final T-097 r1: x'), null, 'ticket needs 4 digits');
  assert.equal(L('rework T-97 r1: x'), null, 'ticket needs 4 digits');
  assert.deepEqual(L('build T-0097: W2 page'), { role: 'build', ticket: 'T-0097', round: null, module: 'W2' }, 'build tag');
  assert.deepEqual(L('test T-0097: W1 server tests'), { role: 'test', ticket: 'T-0097', round: null, module: 'W1' }, 'test tag');
  assert.deepEqual(L('run T-0097 r1: w1 server suite'), { role: 'run', ticket: 'T-0097', round: 1, module: 'W1' }, 'lower-case tag, upper-cased');
  assert.deepEqual(L('build T-0097: W12 big module'), { role: 'build', ticket: 'T-0097', round: null, module: 'W12' }, 'two digits');
  assert.deepEqual(L('build T-0097: W123 x'), { role: 'build', ticket: 'T-0097', round: null }, 'three digits is not a tag');
  assert.deepEqual(L('build T-0097: Wizard access'), { role: 'build', ticket: 'T-0097', round: null }, 'Wizard is not a tag');
  assert.deepEqual(L('build T-0097: W1x thing'), { role: 'build', ticket: 'T-0097', round: null }, 'whole word only');
  assert.deepEqual(L('build T-0097: page W1'), { role: 'build', ticket: 'T-0097', round: null }, 'only the first word after the colon');
  assert.ok(!('module' in L('build T-0097: chain rules')), 'no module key when untagged');
  assert.deepEqual(L('plan T-0097 r1: W1 plan'), { role: 'plan', ticket: 'T-0097', round: 1 }, 'plan never carries a module');
  assert.deepEqual(L('check T-0097 r2: W1 check'), { role: 'check', ticket: 'T-0097', round: 2 }, 'check never carries a module');
  assert.deepEqual(L('review T-0097: W1 review'), { role: 'review', ticket: 'T-0097', round: null }, 'review never carries a module');
  assert.deepEqual(L('final T-0097 r1: W1 consolidate'), { role: 'final', ticket: 'T-0097', round: 1 }, 'final never carries a module');
});

// ---- DDN-T9 ----
// the full loop: plan, check, build W1, test W2 (before its build), build W2, test W1, run r1 W1, run r1 W2, two reviews, final r1,
// two reworks r1 (W2), run r2 W2, final r2
const LOOP = [A('p1', 'plan', 1, null, 1), A('c1', 'check', 1, null, 2), A('b1', 'build', null, 'W1', 3), A('t2', 'test', null, 'W2', 4),
  A('b2', 'build', null, 'W2', 5), A('t1', 'test', null, 'W1', 6), A('ra', 'run', 1, 'W1', 7), A('rb', 'run', 1, 'W2', 8),
  A('v1', 'review', null, null, 9), A('v2', 'review', null, null, 10), A('f1', 'final', 1, null, 11), A('w1', 'rework', 1, 'W2', 12),
  A('w2', 'rework', 1, 'W2', 13), A('r2', 'run', 2, 'W2', 14), A('f2', 'final', 2, null, 15)];
// Δ 2026-12-06 (T-0097 rework r1, final review fix 3): edges into and out of a rework were back / forward; the contract
// shared with the page is now loop 'rework' on every such edge (DDN-T22), so these rows moved with it.
const LOOP_EDGES = ['p1>c1 forward', 'c1>b1 ready [ready]', 'c1>t2 ready [ready]', 'c1>b2 ready [ready]', 'c1>t1 ready [ready]',
  'b1>t1 forward', 'b2>t2 forward', 't1>ra forward', 't2>rb forward',
  'ra>v1 forward [green]', 'ra>v2 forward [green]', 'rb>v1 forward [green]', 'rb>v2 forward [green]',
  'ra>f1 forward [green]', 'rb>f1 forward [green]', 'v1>f1 forward', 'v2>f1 forward',
  'f1>w1 rework [rework]', 'f1>w2 rework [rework]', 'w1>r2 rework', 'w2>r2 rework', 'r2>f2 forward [green]'];

test('DDN-T9 chainEdges: per-module build > test > run, every run green to every review and the final, final > rework back, rework > run', () => {
  assert.equal(typeof C.chainEdges, 'function', 'src/flow-chain.mjs exports chainEdges');
  const e = C.chainEdges(LOOP, []);
  assert.deepEqual(e.map(edgeStr).sort(), [...LOOP_EDGES].sort(), 'every row of the contract, nothing else');
  const has = (k) => Boolean(find(e, k));
  for (const k of ['f1>f2', 'w1>f2', 'w2>f2', 'ra>rb', 'rb>ra', 'rb>r2', 'ra>r2', 'b1>ra', 'b2>rb'])
    assert.ok(!has(k), `no ${k} edge`);
  // a promptLoop rework step for round 1 labels and notes BOTH final r1 > rework edges; two steps: last label wins, notes joined
  const one = C.chainEdges(LOOP, [{ round: 1, from: 'final', to: 'rework', verdict: 'rework', note: 'W2 cards overlap' }]);
  for (const k of ['f1>w1', 'f1>w2']) {
    const x = find(one, k);
    assert.deepEqual([x?.loop, x?.label, x?.note], ['rework', 'rework', 'W2 cards overlap'], `${k} carries the step`);
  }
  const two = C.chainEdges(LOOP, [{ round: 1, from: 'final', to: 'rework', verdict: 'rework', note: 'note A' },
    { round: 1, from: 'final', to: 'rework', verdict: 'rework again', note: 'note B' }]);
  for (const k of ['f1>w1', 'f1>w2']) {
    const x = find(two, k);
    assert.deepEqual([x?.loop, x?.label, x?.note], ['rework', 'rework again', 'note A | note B'], `${k}: last label, notes joined`);
  }
  assert.equal(two.filter((x) => x.from === 'f1').length, 2, 'still one edge per rework card');
  // a recorded clear makes no edge
  const clear = C.chainEdges(LOOP, [{ round: 2, from: 'final', to: 'done', verdict: 'clear' }]);
  assert.deepEqual(clear.map(edgeStr).sort(), [...LOOP_EDGES].sort(), 'final > done step: no edge in chainEdges');
  // a rerun of the same module with nothing between keeps its run-to-run edge; only the last run goes green
  const rerun = [A('b1', 'build', null, 'W1', 1), A('t1', 'test', null, 'W1', 2), A('ra', 'run', 1, 'W1', 3), A('rc', 'run', 2, 'W1', 4),
    A('f1', 'final', 1, null, 5)];
  const er = C.chainEdges(rerun, []);
  assert.deepEqual(find(er, 'ra>rc') && [find(er, 'ra>rc').loop, find(er, 'ra>rc').label ?? ''], ['forward', ''], 'rerun edge kept');
  assert.equal(find(er, 'ra>f1'), undefined, 'a rerun run does not go green to the final');
  assert.deepEqual([find(er, 'rc>f1')?.loop, find(er, 'rc>f1')?.label], ['forward', 'green'], 'the last run goes green');
  // a red run (a plan after it, before the next run of its module) gives no green edge
  const red = [A('b1', 'build', null, 'W1', 1), A('t1', 'test', null, 'W1', 2), A('ra', 'run', 1, 'W1', 3), A('p2', 'plan', 2, null, 4),
    A('rc', 'run', 2, 'W1', 5), A('v1', 'review', null, null, 6), A('f1', 'final', 1, null, 7)];
  const ed = C.chainEdges(red, []);
  assert.deepEqual([find(ed, 'ra>p2')?.loop, find(ed, 'ra>p2')?.label], ['back', 'red'], 'red edge');
  for (const k of ['ra>f1', 'ra>v1', 'ra>rc']) assert.equal(find(ed, k), undefined, `red run: no ${k}`);
  assert.equal(find(ed, 'rc>f1')?.label, 'green', 'the run after the red one goes green');
  // untagged build and test keep today's edges; a tagged build with no test of its module links to the run
  const plain = [A('c1', 'check', 1, null, 1), A('b1', 'build', null, null, 2), A('t1', 'test', null, null, 3), A('b3', 'build', null, 'W3', 4),
    A('ra', 'run', 1, null, 5)];
  const ep = C.chainEdges(plain, []);
  for (const k of ['b1>ra', 't1>ra', 'b3>ra']) assert.equal(find(ep, k)?.loop, 'forward', `${k} as today`);
  assert.equal(find(ep, 'b1>t1'), undefined, 'no build > test edge without a shared tag');
});

// ---- DDN-T10 ----
const BASE = [A('p1', 'plan', 1, null, 1), A('c1', 'check', 1, null, 2), A('b1', 'build', null, null, 3), A('t1', 'test', null, null, 4),
  A('ra', 'run', 1, null, 5), A('v1', 'review', null, null, 6)];
const stages = (agents, opts = {}, steps = []) => C.chainStages(agents, C.chainEdges(agents, steps), { ticket: 'T-0400', steps, ...opts });
const P = (x) => `stage:T-0400:${x}`;

test('DDN-T10 chainStages: final placeholder, final r<k+1> after a rework, no rework placeholder, Done card states and its edge', () => {
  assert.equal(typeof C.chainStages, 'function', 'src/flow-chain.mjs exports chainStages');
  assert.equal(C.STAGE_MODEL.final, 'opus'); assert.equal(C.STAGE_MODEL.rework, 'opus');
  // no final agent: a final placeholder, pending; skipped when closed or done
  const r = stages(BASE);
  const fin = r.nodes.find((n) => n.id === P('final'));
  assert.ok(fin, 'final placeholder');
  assert.deepEqual([fin.kind, fin.ticket, fin.loop.role, fin.stage.state, fin.label], ['stage', 'T-0400', 'final', 'pending', 'final: pending']);
  assert.equal(find(r.edges, `v1>${P('final')}`)?.stage, 'pending', 'review > final placeholder edge');
  assert.equal(stages(BASE, { closed: true }).nodes.find((n) => n.id === P('final'))?.stage.state, 'skipped', 'closed: skipped');
  assert.equal(stages(BASE, { status: 'done' }).nodes.find((n) => n.id === P('final'))?.stage.state, 'skipped', 'status done: skipped');
  // never a rework placeholder
  for (const x of [r, stages([...BASE, A('f1', 'final', 1, null, 7)])])
    assert.ok(!x.nodes.some((n) => n.loop?.role === 'rework' || /:rework/.test(n.id)), 'no rework placeholder');
  // after a rework with no final after it: stage:T:final:r2, edge from the rework (no run yet) or from the run after it
  const rw = [...BASE, A('f1', 'final', 1, null, 7), A('w1', 'rework', 1, null, 8)];
  const s1 = stages(rw);
  const f2 = s1.nodes.find((n) => n.id === P('final:r2'));
  assert.ok(f2, 'final r2 placeholder');
  assert.deepEqual([f2.loop.role, f2.loop.round, f2.stage.state], ['final', 2, 'pending']);
  assert.equal(s1.nodes.find((n) => n.id === P('final')), undefined, 'no plain final placeholder once a final ran');
  assert.equal(find(s1.edges, `w1>${P('final:r2')}`)?.stage, 'pending', 'rework > final r2 when no run yet');
  const s2 = stages([...rw, A('rc', 'run', 2, null, 9)]);
  assert.equal(find(s2.edges, `rc>${P('final:r2')}`)?.stage, 'pending', 'run after the rework > final r2');
  assert.equal(find(s2.edges, `w1>${P('final:r2')}`), undefined, 'not from the rework once a run started');
  assert.equal(stages(rw, { closed: true }).nodes.find((n) => n.id === P('final:r2'))?.stage.state, 'skipped', 'closed: skipped');
  // Done: pending by default, edge from the final placeholder
  const d0 = r.nodes.find((n) => n.id === 'done:T-0400');
  assert.ok(d0, 'Done card');
  assert.deepEqual([d0.kind, d0.ticket, d0.loop, d0.stage.state, d0.label, d0.colour, d0.model],
    ['stage', 'T-0400', { role: 'done', round: null }, 'pending', 'done: pending', null, null]);
  const e0 = find(r.edges, `${P('final')}>done:T-0400`);
  assert.deepEqual([e0?.loop, e0?.stage, e0?.label], ['forward', 'pending', undefined], 'final placeholder > done, pending');
  // a recorded clear for the newest final: done, edge clear
  const one = [...BASE, A('f1', 'final', 1, null, 7)];
  const CLEAR1 = [{ round: 1, from: 'final', to: 'done', verdict: 'clear' }];
  const sc = stages(one, {}, CLEAR1);
  const dc = sc.nodes.find((n) => n.id === 'done:T-0400');
  assert.deepEqual([dc.stage.state, dc.label], ['done', 'done: clear']);
  const ec = find(sc.edges, 'f1>done:T-0400');
  assert.deepEqual([ec?.loop, ec?.label], ['clear', 'clear'], 'final > done: clear');
  const sp = stages(one);
  assert.deepEqual([find(sp.edges, 'f1>done:T-0400')?.loop, find(sp.edges, 'f1>done:T-0400')?.stage], ['forward', 'pending'], 'no clear: forward pending');
  // a clear for round 1 while a final r2 exists is stale
  const st = stages([...one, A('w1', 'rework', 1, null, 8), A('rc', 'run', 2, null, 9), A('f2', 'final', 2, null, 10)], {}, CLEAR1);
  assert.equal(st.nodes.find((n) => n.id === 'done:T-0400').stage.state, 'pending', 'stale clear stays pending');
  assert.ok(find(st.edges, 'f2>done:T-0400'), 'Done hangs off the newest final');
  assert.notEqual(find(st.edges, 'f2>done:T-0400').loop, 'clear');
  assert.equal(find(st.edges, 'f1>done:T-0400'), undefined, 'not off the older final');
  // ticket status
  assert.equal(stages(one, { status: 'done' }).nodes.find((n) => n.id === 'done:T-0400').stage.state, 'done', 'status done');
  const dup = stages(one, { status: 'duplicate' }).nodes.find((n) => n.id === 'done:T-0400');
  assert.deepEqual([dup.stage.state, dup.label], ['skipped', 'done: skipped by lead'], 'duplicate: skipped');
});

// ---- DDN-T11 ----
test('DDN-T11 per-module test and run placeholders (perModule, config.flow.moduleSince); final nodes carry config.flow.finalReviews', () => {
  assert.equal(typeof C.chainStages, 'function', 'src/flow-chain.mjs exports chainStages');
  const T = 'T-0410'; const Q = (x) => `stage:${T}:${x}`;
  const mods = [A('p1', 'plan', 1, null, 1), A('c1', 'check', 1, null, 2), A('b1', 'build', null, 'W1', 3), A('b2', 'build', null, 'W2', 4),
    A('t1', 'test', null, 'W1', 5)];
  const run = (agents, opts) => C.chainStages(agents, C.chainEdges(agents, []), { ticket: T, ...opts });
  const on = run(mods, { perModule: true });
  const ph = (x) => on.nodes.find((n) => n.id === Q(x));
  assert.ok(ph('test:W2') && ph('run:W2') && ph('run:W1'), 'test W2, run W2 and run W1 placeholders');
  assert.equal(ph('test:W1'), undefined, 'test W1 ran: no placeholder');
  assert.deepEqual(ph('test:W2').loop, { role: 'test', round: null, module: 'W2' });
  assert.deepEqual(ph('run:W2').loop, { role: 'run', round: null, module: 'W2' });
  for (const x of ['test:W2', 'run:W2', 'run:W1']) { assert.equal(ph(x).kind, 'stage'); assert.equal(ph(x).stage.state, 'pending', `${x} pending`); }
  assert.equal(on.nodes.find((n) => n.id === Q('run')), undefined, 'plain run placeholder not doubled');
  assert.equal(on.nodes.find((n) => n.id === Q('test')), undefined, 'plain test placeholder not doubled');
  assert.equal(find(on.edges, `b2>${Q('test:W2')}`)?.stage, 'pending', 'build W2 > test W2 placeholder');
  assert.equal(find(on.edges, `${Q('test:W2')}>${Q('run:W2')}`)?.stage, 'pending', 'test W2 placeholder > run W2 placeholder');
  assert.equal(find(on.edges, `t1>${Q('run:W1')}`)?.stage, 'pending', 'real test W1 > run W1 placeholder');
  // only builds, perModule: no plain test or run placeholder beside the per-module ones
  const b = run([A('b1', 'build', null, 'W1', 1)], { perModule: true });
  assert.ok(b.nodes.find((n) => n.id === Q('test:W1')) && b.nodes.find((n) => n.id === Q('run:W1')));
  assert.ok(!b.nodes.some((n) => n.id === Q('test') || n.id === Q('run')), 'no plain test or run placeholder');
  // skipped: closed ticket, or a later slot ran
  const closed = run(mods, { perModule: true, closed: true });
  assert.equal(closed.nodes.find((n) => n.id === Q('test:W2'))?.stage.state, 'skipped', 'closed: skipped');
  const reviewed = run([...mods, A('v1', 'review', null, null, 6)], { perModule: true });
  assert.equal(reviewed.nodes.find((n) => n.id === Q('run:W2'))?.stage.state, 'skipped', 'a later slot ran: skipped');
  assert.equal(reviewed.nodes.find((n) => n.id === Q('run:W2'))?.stage.by, 'lead');
  // perModule false or absent: none
  for (const opts of [{ perModule: false }, {}])
    assert.ok(!run(mods, opts).nodes.some((n) => n.loop?.module), `no per-module placeholder with ${JSON.stringify(opts)}`);
  // through buildFlow: only for a ticket created on or after config.flow.moduleSince
  const rows = [ag('p1', `plan ${T} r1: p`, T, 1), ag('c1', `check ${T} r1: c`, T, 2), ag('b1', `build ${T}: W1 server`, T, 3), ag('b2', `build ${T}: W2 page`, T, 4),
    ag('t1', `test ${T}: W1 server tests`, T, 5)];
  const flow = (config, createdAt) => K.buildFlow(seed(rows), { now: NOW, config, tickets: [{ key: T, name: 'x', status: 'in_progress', ...(createdAt ? { createdAt } : {}) }] });
  const g = flow(CFG, AFTER);
  assert.ok(nodeOf(g, Q('test:W2')) && nodeOf(g, Q('run:W2')), 'created after moduleSince: per-module placeholders');
  assert.deepEqual(nodeOf(g, 'b2')?.loop, { role: 'build', round: null, module: 'W2' }, 'node.loop carries the module');
  assert.equal(nodeOf(flow(CFG, CFG.flow.moduleSince), Q('test:W2'))?.kind, 'stage', 'created exactly at moduleSince: on');
  assert.ok(!flow(CFG, BEFORE).nodes.some((n) => n.loop?.module && n.kind === 'stage'), 'created before moduleSince: none');
  assert.ok(!flow(CFG, null).nodes.some((n) => n.loop?.module && n.kind === 'stage'), 'no createdAt: none');
  const noKey = { flow: { chainSince: '2026-12-04', finalReviews: REVIEWS } };
  assert.ok(!flow(noKey, AFTER).nodes.some((n) => n.loop?.module && n.kind === 'stage'), 'no moduleSince key: none');
  // reviews on the final placeholder (from config), absent when the key is absent or not a list of strings
  assert.deepEqual(nodeOf(g, Q('final'))?.reviews, REVIEWS, 'final placeholder carries the configured reviews');
  for (const cfg of [{ flow: { chainSince: '2026-12-04', moduleSince: CFG.flow.moduleSince } }, { flow: { ...CFG.flow, finalReviews: [1, 2] } }, { flow: { ...CFG.flow, finalReviews: 'rev one' } }])
    assert.ok(nodeOf(flow(cfg, AFTER), Q('final')) && !('reviews' in nodeOf(flow(cfg, AFTER), Q('final'))), `no reviews field: ${JSON.stringify(cfg.flow.finalReviews)}`);
  // reviews on a final agent node
  const withFinal = [...rows, ag('f1', `final ${T} r1: consolidate`, T, 6)];
  const gf = K.buildFlow(seed(withFinal), { now: NOW, config: CFG, tickets: [{ key: T, name: 'x', status: 'in_progress', createdAt: AFTER }] });
  assert.deepEqual(nodeOf(gf, 'f1')?.reviews, REVIEWS, 'final agent carries the configured reviews');
  assert.ok(!('reviews' in nodeOf(gf, 'b1')), 'a build carries no reviews');
  const gn = K.buildFlow(seed(withFinal), { now: NOW, config: { flow: { chainSince: '2026-12-04' } }, tickets: [{ key: T, name: 'x', status: 'in_progress' }] });
  assert.ok(!('reviews' in nodeOf(gn, 'f1')), 'no finalReviews key: no reviews field on the final agent');
});

// ---- DDN-T12 ----
const T9 = 'T-9001';
// section 10 state B: rework in progress, final r2 running, a promptLoop rework step with a note
const B_ROWS = [ag('p1', `plan ${T9} r1: final loop`, T9, 1), ag('c1', `check ${T9} r1: final loop`, T9, 2), ag('b1', `build ${T9}: W1 chain rules`, T9, 3),
  ag('b2', `build ${T9}: W2 graph page`, T9, 4), ag('t1', `test ${T9}: W1 server tests`, T9, 5), ag('ra', `run ${T9} r1: W1 server suite`, T9, 6),
  ag('t2', `test ${T9}: W2 page tests`, T9, 7), ag('rb', `run ${T9} r1: W2 page suite`, T9, 8), ag('v1', `review ${T9}: security`, T9, 9),
  ag('f1', `final ${T9} r1: consolidate`, T9, 10), ag('w1', `rework ${T9} r1: W2 overlap`, T9, 11), ag('rc', `run ${T9} r2: W2 page suite`, T9, 12),
  ag('f2', `final ${T9} r2: consolidate`, T9, 13, { state: 'active', last: NOW })];
const B_LOOP = [{ round: 1, from: 'final', to: 'rework', verdict: 'rework', note: 'W2: two cards overlap at 1920' }];

test('DDN-T12 buildFlow: T-9001 rework payload, Done > next only, orphan role agent > final slot, pull-in, a non-chain ticket unchanged', () => {
  assert.equal(typeof K.buildFlow, 'function', 'src/collector.mjs exports buildFlow');
  const g = K.buildFlow(seed(B_ROWS), { now: NOW, config: CFG, tickets: [{ key: T9, name: 'ZZ probe T-0097 final loop', status: 'in_progress', createdAt: AFTER, promptLoop: B_LOOP }] });
  const agentIds = B_ROWS.map((r) => r.id);
  assert.deepEqual(g.nodes.map((n) => n.id).sort(), [`ask:${T9}`, `ticket:${T9}`, ...agentIds, `done:${T9}`, `next:${T9}`].sort(), 'node ids');
  assert.deepEqual(['ask', 'ticket', 'stage', 'next'].map((k) => g.nodes.filter((n) => n.kind === k).map((n) => n.id)),
    [[`ask:${T9}`], [`ticket:${T9}`], [`done:${T9}`], [`next:${T9}`]], 'kinds');
  const loops = Object.fromEntries(g.nodes.filter((n) => n.loop).map((n) => [n.id, n.loop]));
  assert.deepEqual(loops, {
    p1: { role: 'plan', round: 1 }, c1: { role: 'check', round: 1 }, b1: { role: 'build', round: null, module: 'W1' }, b2: { role: 'build', round: null, module: 'W2' },
    t1: { role: 'test', round: null, module: 'W1' }, ra: { role: 'run', round: 1, module: 'W1' }, t2: { role: 'test', round: null, module: 'W2' },
    rb: { role: 'run', round: 1, module: 'W2' }, v1: { role: 'review', round: null }, f1: { role: 'final', round: 1 }, w1: { role: 'rework', round: 1, module: 'W2' },
    rc: { role: 'run', round: 2, module: 'W2' }, f2: { role: 'final', round: 2 }, [`done:${T9}`]: { role: 'done', round: null } }, 'loops');
  const e = (k) => find(g.edges, k);
  assert.deepEqual([e('ra>f1')?.label, e('rb>f1')?.label, e('v1>f1')?.loop], ['green', 'green', 'forward'], 'both runs and the review into final r1');
  assert.equal(e('ra>rb'), undefined, 'no edge between the two module runs');
  assert.deepEqual([e('f1>w1')?.loop, e('f1>w1')?.label, e('f1>w1')?.note], ['rework', 'rework', 'W2: two cards overlap at 1920']);
  assert.ok(e('w1>rc') && e('rc>f2'), 'rework > run r2 > final r2');
  assert.deepEqual([e(`f2>done:${T9}`)?.loop, e(`f2>done:${T9}`)?.stage], ['forward', 'pending'], 'final r2 > Done pending');
  assert.equal(nodeOf(g, `done:${T9}`).stage.state, 'pending');
  assert.ok(e(`done:${T9}>next:${T9}`), 'Done > next');
  assert.deepEqual(g.edges.filter((x) => x.to === `next:${T9}`).map((x) => x.from), [`done:${T9}`], 'nothing but Done links to next');
  // a role agent with no chain edge out goes to the final slot: the final placeholder, or the first final agent after it
  const T = 'T-0420';
  const orphan = [ag('p1', `plan ${T} r1: p`, T, 1), ag('c1', `check ${T} r1: c`, T, 2), ag('b1', `build ${T}: b`, T, 3), ag('t1', `test ${T}: t`, T, 4),
    ag('ra', `run ${T} r1: r`, T, 5), ag('v1', `review ${T}: v`, T, 6), ag('b9', `build ${T}: docs re-stamp`, T, 7)];
  const go = K.buildFlow(seed(orphan), { now: NOW, config: CFG, tickets: [{ key: T, name: 'x', status: 'in_progress' }] });
  assert.ok(find(go.edges, `b9>stage:${T}:final`), 'orphan build > final placeholder');
  assert.equal(find(go.edges, `b9>next:${T}`), undefined, 'never straight to next');
  assert.deepEqual(go.edges.filter((x) => x.to === `next:${T}`).map((x) => x.from), [`done:${T}`]);
  const gf = K.buildFlow(seed([...orphan, ag('f1', `final ${T} r1: consolidate`, T, 8)]), { now: NOW, config: CFG, tickets: [{ key: T, name: 'x', status: 'in_progress' }] });
  assert.ok(find(gf.edges, 'b9>f1'), 'orphan build > the first final agent after it');
  assert.deepEqual(gf.edges.filter((x) => x.to === `next:${T}`).map((x) => x.from), [`done:${T}`]);
  // final and rework outside the window are pulled in, not counted
  const Tp = 'T-0430';
  const old = [ag('f1', `final ${Tp} r1: consolidate`, Tp, 0, { started: NOW - 6 * HOUR, last: NOW - 5 * HOUR - 30 * MIN }),
    ag('w1', `rework ${Tp} r1: W1 fix`, Tp, 0, { started: NOW - 5 * HOUR - 20 * MIN, last: NOW - 5 * HOUR }),
    ag('rc', `run ${Tp} r2: W1 suite`, Tp, 0, { started: NOW - 10 * MIN, last: NOW - MIN, state: 'active' })];
  const gp = K.buildFlow(seed(old), { now: NOW, from: NOW - 2 * HOUR, config: CFG, tickets: [{ key: Tp, name: 'x', status: 'in_progress' }] });
  assert.deepEqual([nodeOf(gp, 'f1')?.loop?.role, nodeOf(gp, 'w1')?.loop?.role], ['final', 'rework'], 'final and rework pulled in');
  assert.deepEqual(gp.agents.map((a) => a.id), ['rc'], 'the window counts only its own agents');
  // a ticket that is not a chain (no role agent, no createdAt): exactly what main 6a717ff gives
  const Tn = 'T-0300';
  const db = seed([{ id: 'h1', name: 'fix the login page', ticket: Tn, model: 'claude-opus-5-5', started: NOW - 30 * MIN, last: NOW - 29 * MIN },
    { id: 'h2', parent: 'h1', name: 'explore the page', ticket: Tn, model: 'claude-sonnet-5-5', started: NOW - 28 * MIN, last: NOW - 27 * MIN }]);
  const gn = K.buildFlow(db, { now: NOW, config: { flow: { ...CFG.flow, finalReviews: ['rev one'] } }, tickets: [{ key: Tn, name: 'login', status: 'in_progress' }] });
  assert.deepEqual({ nodes: gn.nodes, edges: gn.edges }, {
    nodes: [{ id: 'ask:T-0300', kind: 'ask', ticket: 'T-0300', blocked: false, colour: null, label: 'login' },
      { id: 'ticket:T-0300', kind: 'ticket', ticket: 'T-0300', label: 'T-0300 login', blocked: false, colour: null },
      { id: 'h1', kind: 'lead', ticket: 'T-0300', agentId: 'h1', label: 'fix the login page', doing: null, model: 'claude-opus-5-5', colour: 'green', blocked: false, state: 'ended' },
      { id: 'h2', kind: 'helper', ticket: 'T-0300', agentId: 'h2', label: 'explore the page', doing: null, model: 'claude-sonnet-5-5', colour: 'blue', blocked: false, state: 'ended' },
      { id: 'next:T-0300', kind: 'next', ticket: 'T-0300', blocked: false, colour: null, label: 'ended: owner review' }],
    edges: [{ from: 'ask:T-0300', to: 'ticket:T-0300' }, { from: 'ticket:T-0300', to: 'h1' }, { from: 'h1', to: 'h2' }, { from: 'h2', to: 'next:T-0300' }] },
  'non-chain ticket: byte-for-byte main');
});
