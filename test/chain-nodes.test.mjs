// DDN-T1 DDN-T2 DDN-T3 DDN-T4 DDN-T5 DDN-T6 DDN-T7 [sev:high] Dev Desk T-0094: every chain node always drawn.
// Owner words (2026-12-05, verbatim): "have been not implemented to Fable chain to retrospect a given prompt. Even if it is
// just passing the prompt and it accepting as it is, we should still need to show to Fable branches, show exactly each and
// every node of the process in the dev desk. Nothing should be skipped. Even there is nothing to show, accept it as it is.
// It should be shown exactly with all the"
// DDN-T1 chainStages: a missing step before a real one is "skipped by lead"; after it, "pending"; ids stage:<T>:<role>; edges in chain order.
// DDN-T2 chainStages via buildFlow: pending vs skipped, chainSkips by owner, the promptLoop "skipped" record and its note, closed tickets.
// DDN-T3 chainEdges + chainStages + buildFlow: "accepted as is" only when nothing was revised; same-card revise back arrows; one ticket edge.
// DDN-T4 buildFlow: chain agents outside the window are pulled in, not counted; the next card carries the handoff state.
// DDN-T5 collect + buildFlow + search: Mac agents join their ticket (and are backfilled); helpers stay helpers; chainSince is config only.
// DDN-T6 layoutFlow + drawFlow: placeholder columns, words, classes, hover note; an old payload with no stage draws as before.
// DDN-T7 foldLoops + activeOnly: a placeholder takes the highest round, never folds away, and stays with a running agent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, readdirSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import * as C from '../src/flow-chain.mjs';
import * as K from '../src/collector.mjs';
import * as F from '../public/flow.js';
import { makeDocument } from './fake-dom.mjs';

const NOW = Date.parse('2026-12-05T08:00:00Z');
const MIN = 60_000, HOUR = 60 * MIN;
const MODEL = { plan: 'claude-fable-5-2', check: 'claude-fable-5-2', context: 'claude-opus-5-5', build: 'claude-opus-5-5', test: 'claude-opus-5-5', run: 'claude-sonnet-5-5', review: 'claude-opus-5-5' };

// ---- seeding: agents straight into flow_agent (test/windows.test.mjs pattern) ----
function seed(rows) {
  const db = new DatabaseSync(':memory:'); K.listAgents(db); // creates the tables
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
  for (const r of rows) ins.run(r.id, r.session ?? 'S0', r.parent ?? 'S0', r.kind ?? 'helper', r.name, r.description ?? r.name, r.ticket ?? null, r.model ?? null,
    r.state ?? 'ended', r.prompt ?? null, r.started, r.last ?? r.started + 30_000, NOW, r.machine ?? null);
  return db;
}
// one agent of a ticket: i orders them (a minute apart, the last one 10 min before NOW)
const ag = (id, desc, T, i, extra = {}) => {
  const role = C.loopRole(desc)?.role;
  return { id, name: desc, ticket: T, model: MODEL[role] ?? 'claude-opus-5-5', started: NOW - 40 * MIN + i * MIN, ...extra };
};
const ids = (list) => list.map((x) => x.id);
const edgeKey = (e) => `${e.from}>${e.to}`;
const nodeOf = (g, id) => g.nodes.find((n) => n.id === id);
const stagesOf = (g, T) => g.nodes.filter((n) => n.kind === 'stage' && n.ticket === T);
const ticketEdges = (g, T) => g.edges.filter((e) => e.from === `ticket:${T}`).map((e) => e.to);

// ---- DDN-T1 ----
test('DDN-T1 chainStages: only a context r1 agent: plan and check skipped by lead, build, test, run, review pending, edges in chain order', () => {
  assert.equal(typeof C.chainStages, 'function', 'src/flow-chain.mjs exports chainStages');
  const T = 'T-0093';
  const agents = [{ id: 'x1', started: NOW - HOUR, role: 'context', round: 1, state: 'ended' }];
  const r = C.chainStages(agents, C.chainEdges(agents, []), { ticket: T });
  const s = (role) => r.nodes.find((n) => n.id === `stage:${T}:${role}`);
  // re-pin T-0097 reasons 1, 2 (plan section 9): every chain now ends with a final placeholder and the Done card, Done > next
  assert.deepEqual(r.nodes.map((n) => n.id).sort(), [`done:${T}`, ...['build', 'check', 'final', 'plan', 'review', 'run', 'test'].map((x) => `stage:${T}:${x}`)],
    'seven placeholders and Done, no context placeholder when a context agent ran');
  for (const role of ['plan', 'check']) {
    assert.equal(s(role).kind, 'stage'); assert.equal(s(role).ticket, T);
    assert.equal(s(role).stage.state, 'skipped', `${role} is skipped: a later slot has an agent`);
    assert.equal(s(role).stage.by, 'lead', `${role} skipped by the lead by default`);
    assert.equal(s(role).label, `${role}: skipped by lead`);
    assert.deepEqual(s(role).loop, { role, round: 1 });
  }
  for (const role of ['build', 'test', 'run', 'review']) {
    assert.equal(s(role).stage.state, 'pending', `${role} is pending`);
    assert.equal(s(role).label, `${role}: pending`);
    assert.deepEqual(s(role).loop, { role, round: null });
    assert.equal(s(role).model, null); assert.equal(s(role).blocked, false);
  }
  assert.deepEqual([s('plan').colour, s('build').colour, s('run').colour], ['orange', 'green', 'purple'], 'expected model colour per role'); // Δ 2026-12-29 (T-0390, owner: "use more of Sonnet and Haiku, especially for testing")
  const P = (x) => `stage:${T}:${x}`;
  assert.deepEqual(r.edges.map(edgeKey).sort(), [`${P('plan')}>${P('check')}`, `${P('check')}>x1`, `x1>${P('build')}`, `x1>${P('test')}`,
    `${P('build')}>${P('run')}`, `${P('test')}>${P('run')}`, `${P('run')}>${P('review')}`, `${P('review')}>${P('final')}`, `${P('final')}>done:${T}`].sort()); // re-pin T-0097 reasons 1, 2
  for (const e of r.edges) assert.equal(e.loop, 'forward', `${edgeKey(e)} forward`);
  const st = (k) => r.edges.find((e) => edgeKey(e) === k).stage;
  assert.deepEqual([st(`${P('plan')}>${P('check')}`), st(`${P('check')}>x1`), st(`x1>${P('build')}`), st(`${P('run')}>${P('review')}`)],
    ['skipped', 'skipped', 'pending', 'pending']);
  // no context placeholder is invented when none ran and none was asked
  const pc = [{ id: 'p1', started: NOW - HOUR, role: 'plan', round: 1 }];
  assert.ok(!C.chainStages(pc, C.chainEdges(pc, []), { ticket: T }).nodes.some((n) => n.loop?.role === 'context'));
});

// ---- DDN-T2 ----
const T93_LOOP = [{ round: 1, from: 'plan', to: 'check', verdict: 'skipped', note: 'lead skipped plan and check (before the 12-05 order gate); context agent sent straight' }];
test('DDN-T2 pending vs skipped: plan + running check gives four pending; chainSkips by owner; the T-0093 skipped record; closed tickets', () => {
  assert.equal(typeof C.chainStages, 'function', 'src/flow-chain.mjs exports chainStages');
  const T = 'T-0200';
  const agents = [{ id: 'p1', started: NOW - 20 * MIN, role: 'plan', round: 1, state: 'ended' }, { id: 'c1', started: NOW - 10 * MIN, role: 'check', round: 1, state: 'active' }];
  const r = C.chainStages(agents, C.chainEdges(agents, []), { ticket: T });
  assert.deepEqual(r.nodes.map((n) => `${n.loop.role} ${n.stage.state}`).sort(), ['build pending', 'done pending', 'final pending', 'review pending', 'run pending', 'test pending']); // re-pin T-0097 reasons 1, 2
  // the same through buildFlow, with chainSkips naming the owner for review, and a record on a stage that has an agent
  const rows = [ag('p1', `plan ${T} r1: shape it`, T, 1), ag('c1', `check ${T} r1: check it`, T, 2, { state: 'active' })];
  const skips = [{ stage: 'review', by: 'owner', note: 'owner reviews on the call' }, { stage: 'plan', by: 'owner', note: 'never' }, { stage: 'deploy', by: 'owner' }];
  const g = K.buildFlow(seed(rows), { now: NOW, tickets: [{ key: T, name: 'x', status: 'in_progress', chainSkips: skips }] });
  const rv = nodeOf(g, `stage:${T}:review`);
  assert.ok(rv, 'review placeholder drawn');
  assert.deepEqual([rv.stage.state, rv.stage.by, rv.stage.note, rv.label], ['skipped', 'owner', 'owner reviews on the call', 'review: skipped by owner']);
  assert.equal(nodeOf(g, `stage:${T}:plan`), undefined, 'a record never turns a stage that has an agent into skipped');
  assert.deepEqual(stagesOf(g, T).map((n) => `${n.loop.role} ${n.stage.state}`).sort(), ['build pending', 'done pending', 'final pending', 'review skipped', 'run pending', 'test pending'], 'unknown stage ignored'); // re-pin T-0097 reasons 1, 2
  // T-0093 as recorded: plan > check verdict skipped, with a note: both skipped by lead, the note on both, no edge from the record
  const T3 = 'T-0093';
  const g3 = K.buildFlow(seed([ag('mac-x1', 'context T-0093 r1: nightly scan empty assistant page RCA', T3, 1, { machine: 'mac', description: null })]),
    { now: NOW, tickets: [{ key: T3, name: 'nightly scan', status: 'inbox', promptLoop: T93_LOOP }] });
  for (const role of ['plan', 'check']) {
    const n = nodeOf(g3, `stage:${T3}:${role}`);
    assert.ok(n, `${role} placeholder`);
    assert.deepEqual([n.stage.state, n.stage.by, n.stage.note], ['skipped', 'lead', T93_LOOP[0].note], `${role} carries the recorded note`);
  }
  assert.ok(!g3.edges.some((e) => e.label === 'skipped'), 'a skipped record makes no edge');
  // a closed ticket: every missing step is skipped
  const gd = K.buildFlow(seed(rows.map((x) => ({ ...x, state: 'ended' }))), { now: NOW, tickets: [{ key: T, name: 'x', status: 'done' }] });
  assert.deepEqual(stagesOf(gd, T).map((n) => `${n.loop.role} ${n.stage.state}`).sort(), ['build skipped', 'done done', 'final skipped', 'review skipped', 'run skipped', 'test skipped']); // re-pin T-0097 reasons 1, 2: status done lights Done
});

// ---- DDN-T3 ----
const T92_LOOP = [{ round: 1, from: 'plan', to: 'check', verdict: 'sent', note: 'plan r1' }, { round: 1, from: 'check', to: 'plan', verdict: 'revise', note: '6 gaps' },
  { round: 2, from: 'plan', to: 'check', verdict: 'sent', note: 'plan r2, gaps closed' }, { round: 2, from: 'check', to: 'build', verdict: 'ready', note: 'confidence 91' }];
const T89_LOOP = [{ round: 1, from: 'plan', to: 'check', verdict: 'ready', note: 'C1 86; C2 68, A1-A5' }, { round: 2, from: 'check', to: 'plan', verdict: 'revise', note: 'G1-G4 guard base, env, CIT-T67 compare' },
  { round: 3, from: 'check', to: 'build', verdict: 'ready', note: '88' }];
const flowOf = (T, rows, promptLoop, extra = {}) => K.buildFlow(seed(rows), { now: NOW, tickets: [{ key: T, name: 'x', status: 'in_progress', promptLoop, ...extra }] });
const accepted = (g, id) => nodeOf(g, id)?.stage?.state === 'accepted' || nodeOf(g, id)?.doing === 'accepted as is';
// fixture DDL-T1 (test/prompt-loop.test.mjs): an agent for every round
const LOOPFIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'loop');
const SID = '22222222-aaaa-4bbb-8ccc-000000000002';
const LNOW = Date.parse('2026-11-21T10:30:00Z');
const DDL_LOOP = [
  { round: 1, from: 'plan', to: 'check' }, { round: 1, from: 'check', to: 'plan', verdict: 'revise', note: 'acceptance missing' },
  { round: 2, from: 'check', to: 'context', verdict: 'need-context', note: 'which seam owns the guard' }, { round: 2, from: 'context', to: 'plan' },
  { round: 3, from: 'check', to: 'build', verdict: 'ready', note: 'confidence 90%' }, { round: 3, from: 'check', to: 'test', verdict: 'ready', confidence: 0.9 },
  { round: 1, from: 'run', to: 'plan', verdict: 'red', note: '2 tests red' }];
async function ddlGraph(promptLoop) {
  const dir = mkdtempSync(join(tmpdir(), 'desk-ddn-')); cpSync(LOOPFIX, dir, { recursive: true });
  const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else { const t = new Date(LNOW - 600_000); utimesSync(p, t, t); } } };
  walk(dir);
  const db = new DatabaseSync(':memory:');
  await K.collect({ db, claudeProjectsDir: join(dir, 'projects'), procRoot: '/nonexistent', now: LNOW, config: {}, runGit: async () => null, boardTickets: [{ key: 'T-0050', name: 'Guard change' }] });
  return K.buildFlow(db, { now: LNOW, tickets: [{ key: 'T-0050', name: 'Guard change', ownerWords: 'loop the prompt', promptLoop }] });
}
const A = (i) => `b${String(i).padStart(2, '0')}00000000000000`;
const edgeList = (g) => g.edges.map((e) => `${e.from}>${e.to}${e.loop ? ` ${e.loop}` : ''}${e.label ? ` [${e.label}]` : ''}`).sort();
const ddlChain = (ready) => [
  'ask:T-0050>ticket:T-0050', `ticket:T-0050>${SID}`, `${SID}>${A(1)} forward`, `${SID}>${A(16)}`, `${SID}>${A(17)}`, `${A(16)}>next:T-0050`, `${A(17)}>next:T-0050`,
  `${A(1)}>${A(2)} forward`, `${A(2)}>${A(3)} back [revise]`, `${A(3)}>${A(4)} forward`, `${A(4)}>${A(5)} back [need-context]`,
  `${A(5)}>${A(6)} forward`, `${A(6)}>${A(7)} forward`, `${A(7)}>${A(8)} ready [${ready}]`, `${A(7)}>${A(9)} ready [${ready}]`,
  `${A(8)}>${A(10)} forward`, `${A(9)}>${A(10)} forward`, `${A(10)}>${A(11)} back [red]`, `${A(11)}>${A(12)} forward`,
  `${A(12)}>${A(13)} ready [ready]`, `${A(13)}>${A(14)} forward`, `${A(14)}>${A(15)} forward [green]`,
  `${A(15)}>stage:T-0050:final forward`, 'stage:T-0050:final>done:T-0050 forward', 'done:T-0050>next:T-0050'].sort(); // re-pin T-0097 reasons 1, 2

test('DDN-T3 "accepted as is" only when the check passed the prompt unchanged; a recorded revise is a same-card back arrow; one ticket edge', async () => {
  // (a) plan r1, check r1, build, no record: accepted as is, ready edge unchanged
  const Ta = 'T-0210';
  const ga = flowOf(Ta, [ag('p1', `plan ${Ta} r1: p`, Ta, 1), ag('c1', `check ${Ta} r1: c`, Ta, 2), ag('b1', `build ${Ta}: b`, Ta, 3)], undefined);
  assert.equal(nodeOf(ga, 'c1')?.stage?.state, 'accepted', '(a) check accepted');
  assert.equal(nodeOf(ga, 'c1').doing, 'accepted as is', '(a) the card says accepted as is');
  const ready = ga.edges.find((e) => edgeKey(e) === 'c1>b1');
  assert.deepEqual([ready.loop, ready.label], ['ready', 'ready'], '(a) ready edge label unchanged');
  // (b) T-0092, word for word: plan r1 and check r1 only, the revise re-prompted the same planner
  const Tb = 'T-0092';
  const gb = flowOf(Tb, [ag('p1', 'plan T-0092 r1: bigger Dev Desk graph cards', Tb, 1), ag('c1', 'check T-0092 r1: bigger cards plan', Tb, 2)], T92_LOOP);
  assert.ok(!accepted(gb, 'c1'), '(b) a revised prompt is not accepted as is');
  const back = gb.edges.filter((e) => e.from === 'c1' && e.to === 'p1');
  assert.equal(back.length, 1, '(b) one back edge check r1 > plan r1');
  assert.deepEqual([back[0].loop, back[0].label, back[0].note], ['back', 'revise', '6 gaps']);
  const rb = gb.edges.find((e) => edgeKey(e) === `c1>stage:${Tb}:build`);
  assert.ok(rb, '(b) ready edge into the build placeholder');
  assert.deepEqual([rb.loop, rb.label], ['ready', 'ready, confidence 91%']);
  const rt = gb.edges.find((e) => edgeKey(e) === `c1>stage:${Tb}:test`);
  assert.deepEqual([rt?.loop, rt?.label], ['ready', 'ready'], '(b) plain ready into the test placeholder');
  assert.deepEqual(ticketEdges(gb, Tb), ['p1'], '(b) the ticket card has one edge, to plan r1');
  assert.equal(stagesOf(gb, Tb).filter((n) => n.stage.state === 'skipped').length, 0, '(b) nothing skipped');
  // (c) T-0089: two builds and a test; r2 revise and r3 ready recorded with no r2 or r3 check agent
  const Tc = 'T-0089';
  const gc = flowOf(Tc, [ag('p1', 'plan T-0089 r1: date bomb 2 sweep', Tc, 1), ag('c1', 'check T-0089 r1: date bomb 2 sweep', Tc, 2),
    ag('b1', 'build T-0089: W2 prg-t01 prg-t02 prg-t05', Tc, 3), ag('b2', 'build T-0089: W1 dsr-t02 mrv-t04 mrv-t06', Tc, 4), ag('t1', 'test T-0089: W3 clock-ahead guard', Tc, 5)], T89_LOOP);
  assert.ok(!accepted(gc, 'c1'), '(c) not accepted');
  const bc = gc.edges.filter((e) => e.from === 'c1' && e.to === 'p1');
  assert.deepEqual(bc.map((e) => [e.loop, e.label]), [['back', 'revise']], '(c) back edge check r1 > plan r1');
  for (const to of ['b1', 'b2', 't1']) assert.equal(gc.edges.find((e) => edgeKey(e) === `c1>${to}`)?.loop, 'ready', `(c) ready into ${to}`);
  assert.deepEqual(ticketEdges(gc, Tc), ['p1'], '(c) the ticket card has one edge, to plan r1');
  // (d) two recorded revises between the same two cards: one edge, revise x2, notes joined
  const Td = 'T-0211';
  const gd = flowOf(Td, [ag('p1', `plan ${Td} r1: p`, Td, 1), ag('c1', `check ${Td} r1: c`, Td, 2), ag('b1', `build ${Td}: b`, Td, 3)],
    [{ round: 1, from: 'check', to: 'plan', verdict: 'revise', note: 'gap A' }, { round: 2, from: 'check', to: 'plan', verdict: 'revise', note: 'gap B' }]);
  const bd = gd.edges.filter((e) => e.from === 'c1' && e.to === 'p1');
  assert.deepEqual(bd.map((e) => [e.loop, e.label, e.note]), [['back', 'revise x2', 'gap A | gap B']], '(d) one edge revise x2');
  // (e) an agent per round: not accepted, the edge as today
  const Te = 'T-0212';
  const ge = flowOf(Te, [ag('p1', `plan ${Te} r1: p`, Te, 1), ag('c1', `check ${Te} r1: c`, Te, 2), ag('p2', `plan ${Te} r2: p`, Te, 3),
    ag('c2', `check ${Te} r2: c`, Te, 4), ag('b1', `build ${Te}: b`, Te, 5)], undefined);
  assert.ok(!accepted(ge, 'c1') && !accepted(ge, 'c2'), '(e) a revised prompt is not accepted');
  assert.deepEqual(ge.edges.filter((e) => e.from === 'c1' && (e.to === 'p1' || e.to === 'p2')).map((e) => `${edgeKey(e)} ${e.loop} ${e.label}`), ['c1>p2 back revise'], '(e) edge as today');
  // (e2) a back arrow alone (need-context by the agents' order), a ready step recorded, no revise record, no plan round 2: not accepted
  const Tf = 'T-0213';
  const gf = flowOf(Tf, [ag('p1', `plan ${Tf} r1: p`, Tf, 1), ag('c1', `check ${Tf} r1: c`, Tf, 2), ag('x1', `context ${Tf} r1: x`, Tf, 3), ag('b1', `build ${Tf}: b`, Tf, 4)],
    [{ round: 1, from: 'check', to: 'build', verdict: 'ready' }]);
  assert.equal(gf.edges.find((e) => edgeKey(e) === 'c1>x1')?.loop, 'back');
  assert.equal(gf.edges.find((e) => edgeKey(e) === 'c1>b1')?.loop, 'ready');
  assert.ok(!accepted(gf, 'c1'), '(e2) a check with a back arrow is not accepted');
  // (h) a recorded revise that resolves to no card still means the prompt was not accepted as is
  const Th = 'T-0214';
  const gh = flowOf(Th, [ag('c1', `check ${Th} r1: c`, Th, 1), ag('b1', `build ${Th}: b`, Th, 2)], [{ round: 1, from: 'check', to: 'plan', verdict: 'revise', note: 'x' }]);
  assert.equal(gh.edges.find((e) => edgeKey(e) === 'c1>b1')?.loop, 'ready');
  assert.ok(!accepted(gh, 'c1'), '(h) a recorded revise is never accepted as is');
  // (f) the DDL-T1 fixture: an agent for every role, with and without promptLoop: no placeholder, the same edge list
  for (const [loop, label] of [[DDL_LOOP, 'ready, confidence 90%'], [undefined, 'ready']]) {
    const g = await ddlGraph(loop);
    // re-pin T-0097 reasons 1, 2: an agent for every T-0094 role still gets the final placeholder and Done (no final agent ran)
    assert.deepEqual(g.nodes.filter((n) => n.kind === 'stage').map((n) => n.id).sort(), ['done:T-0050', 'stage:T-0050:final'], '(f) only final and Done');
    assert.deepEqual(edgeList(g), ddlChain(label), '(f) DDL-T1 edge list unchanged');
  }
});

// ---- DDN-T4 ----
test('DDN-T4 buildFlow: chain agents outside the window are drawn, not counted; one ticket edge; next carries the handoff', () => {
  const T = 'T-0220';
  const rows = [ag('p1', `plan ${T} r1: p`, T, 0, { started: NOW - 6 * HOUR, last: NOW - 5 * HOUR - 10 * MIN }),
    ag('c1', `check ${T} r1: c`, T, 0, { started: NOW - 5 * HOUR - 5 * MIN, last: NOW - 5 * HOUR }),
    ag('r1', `run ${T} r1: run`, T, 0, { started: NOW - 10 * MIN, last: NOW - MIN, state: 'active' })];
  const flow = (status) => K.buildFlow(seed(rows), { now: NOW, from: NOW - 2 * HOUR, tickets: [{ key: T, name: 'x', status }] });
  const g = flow('in_progress');
  for (const id of ['p1', 'c1']) {
    assert.ok(nodeOf(g, id), `${id} pulled into the chain`);
    assert.notEqual(nodeOf(g, id).kind, 'stage', `${id} is a real card`);
  }
  assert.equal(nodeOf(g, `stage:${T}:plan`), undefined); assert.equal(nodeOf(g, `stage:${T}:check`), undefined);
  assert.deepEqual(ids(g.agents), ['r1'], 'the window counts only its own agents');
  assert.equal(g.chains.length, 1);
  assert.deepEqual(ticketEdges(g, T), ['p1'], 'one edge from the ticket card');
  assert.ok(!g.edges.some((e) => e.from === 'c1' && e.to === `next:${T}`), 'no check > next edge');
  assert.ok(g.edges.some((e) => e.from === 'c1' && e.to === `stage:${T}:build`), 'check leads to the build step');
  assert.deepEqual(nodeOf(g, `next:${T}`).stage, { role: 'handoff', state: 'pending' });
  assert.deepEqual(nodeOf(flow('review'), `next:${T}`).stage, { role: 'handoff', state: 'done' });
});

// ---- DDN-T5 ----
test('DDN-T5 collect: Mac agents join their ticket and are backfilled; ops stays a helper; chainSince only from config; search finds pulled-in cards', async () => {
  const root = mkdtempSync(join(tmpdir(), 'desk-ddn5-'));
  const projects = join(root, 'projects'); mkdirSync(projects);
  const inbox = join(root, 'inbox'); mkdirSync(inbox);
  const t = (m) => NOW - m * MIN;
  const snap = { machine: 'mac', at: NOW, agents: [
    { id: 'a4000000000000001', session: 'S9', parent: 'S9', kind: 'helper', title: 'context T-0093 r1: x', model: 'claude-opus-5-5', state: 'ended', started: t(30), last: t(20) },
    { id: 'a4000000000000002', session: 'S9', parent: 'S9', kind: 'helper', title: 'ops: T-0093 probe', model: 'claude-sonnet-5-5', state: 'ended', started: t(19), last: t(18) },
    { id: 'L5', session: 'L5', kind: 'lead', title: 'T-0095 lead session', model: 'claude-opus-5-5', state: 'ended', started: t(30), last: t(10) },
    { id: 'a5000000000000001', session: 'L5', parent: 'L5', kind: 'helper', title: 'child work', model: 'claude-opus-5-5', state: 'ended', started: t(25), last: t(15) },
    { id: 'L6', session: 'L6', kind: 'lead', title: 'T-0096 builder', model: 'claude-opus-5-5', state: 'ended', started: t(30), last: t(10) },
    { id: 'L7', session: 'L7', kind: 'lead', title: 'T-0097 builder', model: 'claude-opus-5-5', state: 'ended', started: t(30), last: t(10) },
    // a Mac lead that only mentions a ticket in its ask line, and its helper: neither joins that ticket (re-prompt r4)
    { id: 'L8', session: 'L8', kind: 'lead', title: 'Login page fix', ask: 'continue T-0092', model: 'claude-opus-5-5', state: 'ended', started: t(30), last: t(10) },
    { id: 'a8000000000000001', session: 'L8', parent: 'L8', kind: 'helper', title: 'explore: map the page', model: 'claude-sonnet-5-5', state: 'ended', started: t(25), last: t(15) }] };
  writeFileSync(join(inbox, 'mac.json'), JSON.stringify(snap));
  const db = new DatabaseSync(':memory:'); K.listAgents(db);
  // a Mac row stored before this change, with no ticket, whose agent has already left the Mac snapshot
  db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, ticket, model, state, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES ('mac-old1','mac-S8','mac-S8','helper','plan T-0095 r1: old work',NULL,'claude-fable-5-2','ended','[]','{}','{}',0,?,?,?,'mac')`).run(t(40), t(35), t(35));
  // a stale Mac row: ticket T-0092 stored, but no key in its name or description and none up its parent chain
  db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, ticket, model, state, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES ('mac-stale1','mac-S7','mac-S7','helper','plain work','T-0092','claude-opus-5-5','ended','[]','{}','{}',0,?,?,?,'mac')`).run(t(40), t(35), t(35));
  const board = ['T-0092', 'T-0093', 'T-0095', 'T-0096', 'T-0097', 'T-0098'].map((key) => ({ key, name: key }));
  const run = () => K.collect({ db, claudeProjectsDir: projects, procRoot: '/nonexistent', now: NOW, config: {}, runGit: async () => null, inboxDir: inbox, boardTickets: board });
  await run();
  const row = (id) => K.listAgents(db).find((a) => a.id === id);
  const promptOnly = ['mac-L8', 'mac-a8000000000000001', 'mac-stale1'];
  assert.deepEqual(promptOnly.map((id) => row(id)?.ticket ?? null), [null, null, null], 'a ticket named only in the ask line, or stale, is not the agent\'s ticket');
  const g92 = K.buildFlow(db, { now: NOW, tickets: [{ key: 'T-0092', name: 'x', status: 'inbox' }] });
  assert.ok(!g92.nodes.some((n) => promptOnly.includes(n.id) && n.ticket === 'T-0092'), 'neither sits in the T-0092 row');
  await run();
  assert.deepEqual(promptOnly.map((id) => row(id)?.ticket ?? null), [null, null, null], 'still no ticket after a second collect');
  assert.equal(row('mac-a4000000000000001')?.ticket, 'T-0093', 'a Mac agent named for its ticket joins it');
  assert.equal(row('mac-a5000000000000001')?.ticket, 'T-0095', 'a Mac helper inherits its parent\'s ticket');
  assert.equal(row('mac-old1')?.ticket, 'T-0095', 'a stored Mac row with no ticket is backfilled');
  const tickets = [{ key: 'T-0093', name: 'x', status: 'inbox' }, { key: 'T-0095', name: 'x', status: 'inbox' },
    { key: 'T-0096', name: 'x', status: 'inbox', createdAt: '2026-12-05T06:00:00.000Z' }, { key: 'T-0097', name: 'x', status: 'inbox' }];
  const g = K.buildFlow(db, { now: NOW, config: { flow: { chainSince: '2026-12-04' } }, tickets });
  const ctx = nodeOf(g, 'mac-a4000000000000001');
  assert.deepEqual([ctx?.ticket, ctx?.loop?.role, ctx?.loop?.round], ['T-0093', 'context', 1], 'the Mac context agent sits in the T-0093 chain');
  const ops = nodeOf(g, 'mac-a4000000000000002');
  assert.deepEqual([ops?.ticket, ops?.kind, ops?.loop], ['T-0093', 'helper', undefined], 'ops: stays a helper in the T-0093 row');
  assert.deepEqual(stagesOf(g, 'T-0096').map((n) => `${n.loop.role} ${n.stage.state}`).sort(),
    ['build pending', 'check pending', 'done pending', 'final pending', 'plan pending', 'review pending', 'run pending', 'test pending'], 'a ticket made after chainSince gets eight pending steps'); // re-pin T-0097 reasons 1, 2
  assert.equal(stagesOf(g, 'T-0097').length, 0, 'no createdAt and no role agent: drawn as today');
  assert.equal(stagesOf(K.buildFlow(db, { now: NOW, config: {}, tickets }), 'T-0096').length, 0, 'no chainSince in config: no date rule');
  // search: a pulled-in plan agent outside the window is found by its description
  db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, files, tokens, by_model, context, started, last, seen_at)
    VALUES (?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?)`).run('q-plan', 'S1', 'S1', 'helper', 'shape planner', 'plan T-0098 r1: draft the prompt', 'T-0098', 'claude-fable-5-2', 'ended', NOW - 6 * HOUR, NOW - 5 * HOUR, NOW);
  db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, files, tokens, by_model, context, started, last, seen_at)
    VALUES (?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?)`).run('q-run', 'S1', 'S1', 'helper', 'runner', 'run T-0098 r1: run', 'T-0098', 'claude-sonnet-5-5', 'active', NOW - 10 * MIN, NOW - MIN, NOW);
  const gs = K.buildFlow(db, { now: NOW, from: NOW - 2 * HOUR, config: {}, tickets: [{ key: 'T-0098', name: 'x', status: 'inbox' }], q: 'draft the prompt' });
  assert.ok(gs.matches.includes('q-plan'), 'search finds the pulled-in card by its description');
});

// ---- DDN-T6 ----
const STAGE_RE = /\bs-(pending|skipped|accepted)\b|\bk-stage\b/;
function t93Graph() {
  const T = 'T-0093';
  return K.buildFlow(seed([ag('mac-x1', 'context T-0093 r1: nightly scan empty assistant page RCA', T, 1, { machine: 'mac', description: null })]),
    { now: NOW, tickets: [{ key: T, name: 'nightly scan', status: 'inbox', promptLoop: T93_LOOP }] });
}
// what a server still on the old src/ sends: no stage anywhere
function oldPayload(g) {
  const gone = new Set(g.nodes.filter((n) => n.kind === 'stage').map((n) => n.id));
  return { ...g, nodes: g.nodes.filter((n) => !gone.has(n.id)).map(({ stage, ...n }) => n),
    edges: g.edges.filter((e) => !gone.has(e.from) && !gone.has(e.to)).map(({ stage, ...e }) => e) };
}
test('DDN-T6 layout and drawing: placeholder columns, words, classes and hover note; an old payload with no stage draws as before', () => {
  const g = t93Graph(); const T = 'T-0093'; const P = (r) => `stage:${T}:${r}`;
  for (const r of ['plan', 'check', 'build', 'test', 'run', 'review']) assert.ok(nodeOf(g, P(r)), `${r} placeholder in the graph`);
  const lay = F.layoutFlow(g);
  const at = (id) => lay.nodes.find((n) => n.id === id);
  assert.ok(at(P('plan')).x < at(P('check')).x && at(P('check')).x < at('mac-x1').x && at('mac-x1').x < at(P('build')).x
    && at(P('build')).x < at(P('run')).x && at(P('run')).x < at(P('review')).x, 'plan, check, context, build, run, review left to right');
  // re-pin T-0097 reason 3 (plan section 9): build and test no longer share one column; the test column sits right of build
  assert.ok(at(P('build')).x < at(P('test')).x && at(P('test')).x < at(P('run')).x, 'build, then test, then run, each its own column');
  assert.equal(lay.bands.length, 1, 'one band');
  for (const p of lay.nodes) for (const q of lay.nodes) if (p !== q) {
    assert.ok(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y, `${p.id} overlaps ${q.id}`);
  }
  const doc = makeDocument(); const svg = doc.createElementNS(F.SVG, 'svg');
  F.drawFlow(svg, lay, { document: doc });
  const card = (id) => svg.querySelectorAll('[data-node]').find((x) => x.dataset.node === id);
  const texts = (id) => card(id).querySelectorAll('text').map((x) => x.textContent);
  const cls = (id) => card(id).getAttribute('class');
  assert.match(cls(P('plan')), /\bk-stage\b/); assert.match(cls(P('plan')), /\bs-skipped\b/);
  assert.doesNotMatch(cls(P('plan')), /\bm-(fable|opus|other)\b/, 'no model class on a stage card');
  assert.ok(texts(P('plan')).includes('PLAN (FABLE)'), 'top word: role and expected model');
  assert.ok(texts(P('plan')).includes('no agent ran'));
  assert.ok(texts(P('plan')).includes('SKIPPED BY LEAD'));
  assert.match(card(P('plan')).getAttribute('aria-label'), /skipped by lead/);
  const title = card(P('plan')).querySelectorAll('title')[0];
  assert.ok(title && title.textContent.startsWith('lead skipped plan and check'), 'the skipped card carries the hover note');
  assert.match(cls(P('build')), /\bs-pending\b/);
  assert.ok(texts(P('build')).includes('PENDING') && texts(P('build')).includes('not started'));
  assert.ok(texts(P('run')).includes('RUN (HAIKU)') && texts(P('test')).includes('TEST (SONNET)')); // Δ 2026-12-29 (T-0390, owner: "use more of Sonnet and Haiku, especially for testing")
  const path = (k) => svg.querySelectorAll('[data-edge]').find((p) => p.dataset.edge === k);
  assert.match(path(`mac-x1>${P('build')}`).getAttribute('class'), /\bpend\b/, 'an edge into a pending step');
  assert.match(path(`${P('plan')}>${P('check')}`).getAttribute('class'), /\bskip\b/, 'an edge between skipped steps');
  assert.ok(card(`next:${T}`).querySelectorAll('text').some((x) => x.textContent === 'HANDOFF PENDING'), 'next says HANDOFF PENDING');
  // old payload
  const old = oldPayload(g);
  const doc2 = makeDocument(); const svg2 = doc2.createElementNS(F.SVG, 'svg');
  assert.doesNotThrow(() => F.drawFlow(svg2, F.layoutFlow(old), { document: doc2 }));
  for (const n of svg2.querySelectorAll('[data-node]')) assert.doesNotMatch(n.getAttribute('class'), STAGE_RE, `${n.dataset.node} old payload class`);
  for (const p of svg2.querySelectorAll('[data-edge]')) assert.doesNotMatch(p.getAttribute('class'), /\b(pend|skip)\b/);
  assert.ok(!svg2.querySelectorAll('text').some((x) => /HANDOFF|HANDED OFF/.test(x.textContent)), 'no handoff word on an old payload');
});

// ---- DDN-T7 ----
test('DDN-T7 six plan rounds with no check: earlier rounds fold, the check placeholder stays at round 6; Active now keeps every placeholder', () => {
  const T = 'T-0230';
  const rows = [1, 2, 3, 4, 5, 6].map((k) => ag(`p${k}`, `plan ${T} r${k}: p`, T, k, k === 6 ? { state: 'active' } : {}));
  const g = K.buildFlow(seed(rows), { now: NOW, tickets: [{ key: T, name: 'x', status: 'in_progress' }] });
  const P = (r) => `stage:${T}:${r}`;
  assert.deepEqual(nodeOf(g, P('check'))?.loop, { role: 'check', round: 6 }, 'the check placeholder takes the highest round');
  const lay = F.layoutFlow(g); const shown = new Set(lay.nodes.map((n) => n.id));
  assert.equal(lay.nodes.find((n) => n.kind === 'fold')?.label, '2 earlier rounds');
  assert.ok(!shown.has('p1') && !shown.has('p2') && shown.has('p3') && shown.has('p6'), 'rounds 3 to 6 shown');
  for (const r of ['check', 'build', 'test', 'run', 'review']) assert.ok(shown.has(P(r)), `${r} placeholder shown`);
  const act = F.activeOnly(g);
  const keptIds = new Set(act.nodes.map((n) => n.id));
  for (const n of stagesOf(g, T)) assert.ok(keptIds.has(n.id), `Active now keeps ${n.id}`);
  assert.equal(F.layoutFlow(act).bands.length, 1, 'one band');
});
