// CTX-T1 CTX-T2 CTX-T3 CTX-T4 CTX-T5 CTX-T6 CTX-T7 CTX-T8 CTX-T9 [sev:high] Dev Desk T-0137 (T-0138 + T-0139 W3): a node says in plain words what it is doing, and its hover rows.
// Owner words (2026-12-15, verbatim): "I believe the dev des icons for nodes can be still more creative. They still seem pretty much the same. In fact, I would say that is to be done for sure. I'm thinking we have 2 lines. So rather than having 2 different contexts, you can have the same context in 2 lines wrapped up, so that it is much more clearer to understand what is exactly happening with that node. Right now, I'm not able to understand what is happening with the node without clicking it, which is kind of a work. Second is when we hover on the node, it should highlight more details in simple language."
// CTX-T1 lookOf and isLook: "r14" only for { look: "r14" }; null for undefined, {}, { look: "x" }, { look: true }.
// CTX-T2 active sentence per role (11 rows, plan r1 and r2 apart) with object and now-words; no now-words on an ended agent; the 90 char cut.
// CTX-T3 ended verdicts: check ready (with and without confidence), revise, need-context; run red and green (with and without counts, newest target wins); final clear and to rework; accepted as is; other ended agents.
// CTX-T4 placeholders: pending after a check, pending after another step, pending with no in-edge, skipped by lead and by name, the three Done states.
// CTX-T5 blocked with and without text; plain lead and helper; null for ask, ticket, next, fold, group.
// CTX-T6 truth: every sentence is a non-empty string, ASCII only, at most 90 chars, no trailing full stop, never "undefined", "null" or "NaN", and holds no digit the node, its label, its edges or its detail do not hold.
// CTX-T7 hoverRows: row order Who, Doing, Since, Result, Checks, Next; a row is absent when its data is absent; Since words for active and ended; Result for counts, error, verdict; Checks for a final; Next forward and back; [] for group and fold.
// CTX-T8 every hover row but Doing is at most 60 chars for a 200 char label and a 120 char blockedText; Doing at most 90 for ask and ticket.
// CTX-T9 public/chainflow.js still has no import and no DOM word (the FLW-T41 rule for flowshapes.js).
// Seams: public/chainflow.js exports (LOOKS, isLook, lookOf, storyOf, hoverRows).
// Re-pin 12-29 (T-0389): where the desk writes a part of the work it says "part W1" (stepName, the Who row); the input labels (W1 icons) and the stories of an agent card are as before. Earlier ask held: 12-15 "same context in 2 lines".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as CF from '../public/chainflow.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const T = 'T-9301';
const SONNET = 'claude-sonnet-5-5';

const agent = (id, role, label, extra = {}) => ({ id, kind: 'helper', agentId: id, label, state: 'ended', doing: null, blocked: false, model: SONNET,
  loop: { role, round: null, ...(extra.loop ?? {}) }, ...Object.fromEntries(Object.entries(extra).filter(([k]) => k !== 'loop')) });
const stage = (role, st, extra = {}) => ({ id: `stage:${T}:${role}`, kind: 'stage', label: `${role}: ${st.state}`, stage: st, loop: { role, round: null, ...(extra.loop ?? {}) }, blocked: false, model: null,
  ...Object.fromEntries(Object.entries(extra).filter(([k]) => k !== 'loop')) });
const edge = (from, to, loop = 'forward', label) => ({ from, to, loop, ...(label !== undefined ? { label } : {}) });
const graph = (nodes, edges = [], detail) => ({ nodes, edges, ...(detail ? { detail } : {}) });
const story = (n, g, o) => CF.storyOf(n, g ?? graph([n]), o);
const said = (n, g, o) => { const s = story(n, g, o); assert.equal(typeof s, 'string', `storyOf gives a string for ${n.id}`); assert.ok(s.length > 0, 'not empty'); return s; };

test('CTX-T1 lookOf and isLook accept only r14', () => {
  assert.deepEqual(CF.LOOKS, ['r14']);
  assert.equal(CF.lookOf({ look: 'r14' }), 'r14');
  for (const g of [undefined, null, {}, { look: 'x' }, { look: true }, { look: '' }, { look: 'R14' }]) assert.equal(CF.lookOf(g), null, JSON.stringify(g));
  assert.equal(CF.isLook('r14'), true);
  for (const v of ['x', '', true, null, undefined, 14, ['r14']]) assert.equal(CF.isLook(v), false, String(v));
});

// role, label, round, expected sentence with the first-line doing, expected without now-words
const ACTIVE = [
  ['rewrite', `rewrite ${T}: ZZ brief`, null, 'Rewriting the ask: ZZ brief'],
  ['plan', `plan ${T} r1: ZZ plan`, 1, 'Planning: ZZ plan'],
  ['plan', `plan ${T} r2: ZZ plan again`, 2, 'Planning again, round 2: ZZ plan again'],
  ['check', `check ${T} r1: ZZ check`, 1, 'Checking the plan: ZZ check'],
  ['context', `context ${T} r1: ZZ facts`, 1, 'Finding facts for the plan: ZZ facts'],
  ['build', `build ${T}: W1 icons`, null, 'Building W1 icons'],
  ['test', `test ${T}: W1 ZZ tests`, null, 'Writing tests for W1 ZZ tests'],
  ['run', `run ${T}: W1 ZZ run`, null, 'Running the tests: W1 ZZ run'],
  ['review', `review ${T}: ZZ review`, null, 'Reviewing the work: ZZ review'],
  ['final', `final ${T} r1: ZZ consolidate`, 1, 'Running the final review: ZZ consolidate'],
  ['rework', `rework ${T} r1: W1 ZZ rework`, 1, 'Fixing what the review found: W1 ZZ rework'],
];
test('CTX-T2 an active agent says its step, its object and what it does now', () => {
  for (const [role, label, round, base] of ACTIVE) {
    const n = agent(`a-${role}-${round}`, role, label, { state: 'active', loop: { round } });
    assert.equal(said({ ...n, doing: 'working' }), base, `${role} with working`);
    assert.equal(said({ ...n, doing: null }), base, `${role} with no doing`);
    assert.equal(said({ ...n, doing: 'Edit /home/x/public/flowshapes.js' }), `${base}, now editing flowshapes.js`, `${role} edit`);
  }
});
test('CTX-T2 now-words per tool', () => {
  const n = agent('b1', 'build', `build ${T}: W1 icons`, { state: 'active' });
  const cases = [['Edit /a/b/flow.css', 'editing flow.css'], ['Write /a/b/notes.md', 'editing notes.md'], ['MultiEdit /a/flow.js', 'editing flow.js'],
    ['Read /a/b/chainflow.js', 'reading chainflow.js'], ['Bash node --test test/x.mjs', 'running a command'], ['Grep ZZ probe', 'searching the code'], ['Glob test/*.mjs', 'searching the code'],
    ['Agent run the tests', 'waiting on a helper'], ['Task something', 'waiting on a helper'], ['Looking at the build plan', 'writing its answer']];
  for (const [doing, words] of cases) assert.equal(said({ ...n, doing }), `Building W1 icons, now ${words}`, doing);
});
test('CTX-T2 an ended agent never has now-words', () => {
  const n = agent('b1', 'build', `build ${T}: W1 icons`, { state: 'ended', doing: 'Edit /a/b/flow.css' });
  const s = said(n);
  assert.equal(s, 'Finished building W1 icons');
  assert.ok(!/now /.test(s));
});
test('CTX-T2 a sentence over 90 chars is cut at 87 plus three dots', () => {
  const obj = `W1 ${'x'.repeat(150)}`;
  const n = agent('b1', 'build', `build ${T}: ${obj}`, { state: 'active', doing: '' });
  const s = said(n);
  assert.equal(s.length, 90);
  assert.equal(s, `Building ${obj}`.slice(0, 87) + '...');
});

test('CTX-T3 a check that is ready says so, with the confidence when the label has one', () => {
  const c = agent('c1', 'check', `check ${T} r1: ZZ check`);
  const b = stage('build', { state: 'pending' });
  assert.equal(said(c, graph([c, b], [edge('c1', b.id, 'ready', 'ready, confidence 80%')])), 'Check said ready, 80% sure');
  assert.equal(said(c, graph([c, b], [edge('c1', b.id, 'ready', 'ready')])), 'Check said ready');
  const t = stage('test', { state: 'pending' });
  assert.equal(said(c, graph([c, t], [edge('c1', t.id, 'ready', 'ready')])), 'Check said ready');
});
test('CTX-T3 a check that revises or asks for facts', () => {
  const c = agent('c1', 'check', `check ${T} r1: ZZ check`);
  const p = agent('p2', 'plan', `plan ${T} r2: ZZ plan again`, { loop: { round: 2 } });
  const x = agent('x1', 'context', `context ${T} r1: ZZ facts`);
  assert.equal(said(c, graph([c, p], [edge('c1', 'p2', 'back', 'revise')])), 'Check sent the plan back for changes');
  assert.equal(said(c, graph([c, x], [edge('c1', 'x1', 'back', 'need-context')])), 'Check asked for more facts');
});
test('CTX-T3 a run that went red or green, with and without counts', () => {
  const r = agent('r1', 'run', `run ${T}: W1 ZZ run`);
  const p = agent('p2', 'plan', `plan ${T} r2: ZZ plan again`, { loop: { round: 2 } });
  const rv = stage('review', { state: 'pending' });
  const fin = stage('final', { state: 'pending' });
  const red = graph([r, p], [edge('r1', 'p2', 'back', 'red')]);
  assert.equal(said(r, red), 'Tests failed, back to planning');
  assert.equal(said(r, { ...red, detail: { r1: { runCounts: { pass: 41, fail: 2 } } } }), 'Tests failed, 41 pass and 2 fail, back to planning');
  const green = graph([r, rv], [edge('r1', rv.id, 'forward', 'green')]);
  assert.equal(said(r, green), 'Tests passed, on to review');
  assert.equal(said(r, graph([r, fin], [edge('r1', fin.id, 'forward', 'green')])), 'Tests passed, on to final review');
  assert.equal(said(r, { ...green, detail: { r1: { runCounts: { pass: 12, fail: 0 } } } }), 'Tests passed, 12 pass and 0 fail');
});
test('CTX-T3 a run with a red and a green edge: the edge to the newest target wins', () => {
  const r = agent('r1', 'run', `run ${T}: W1 ZZ run`);
  const p = agent('p2', 'plan', `plan ${T} r2: ZZ plan again`, { loop: { round: 2 } });
  const rv = agent('rv', 'review', `review ${T}: ZZ review`);
  const E = [edge('r1', 'p2', 'back', 'red'), edge('r1', 'rv', 'forward', 'green')];
  assert.equal(said(r, graph([r, p, rv], E, { p2: { started: 2000 }, rv: { started: 1000 } })), 'Tests failed, back to planning');
  assert.equal(said(r, graph([r, p, rv], E, { p2: { started: 1000 }, rv: { started: 2000 } })), 'Tests passed, on to review');
  assert.equal(said(r, graph([r, p, rv], E)), 'Tests passed, on to review', 'no times: the last edge wins');
  assert.equal(said(r, graph([r, p, rv], [E[1], E[0]])), 'Tests failed, back to planning', 'no times: the last edge wins');
});
test('CTX-T3 a final that is clear or sent back', () => {
  const f = agent('f1', 'final', `final ${T} r1: ZZ consolidate`, { loop: { round: 1 } });
  const done = stage('done', { state: 'done' });
  const rw = agent('rw', 'rework', `rework ${T} r1: W1 ZZ rework`, { loop: { round: 1 } });
  assert.equal(said(f, graph([f, done], [edge('f1', done.id, 'clear', 'clear')])), 'Final review clear, ready to hand off');
  assert.equal(said(f, graph([f, rw], [edge('f1', 'rw', 'rework', 'rework')])), 'Final review sent it back for fixes');
});
test('CTX-T3 accepted as is, and other ended agents', () => {
  const c = agent('c1', 'check', `check ${T} r1: ZZ check`, { stage: { state: 'accepted' }, doing: 'accepted as is' });
  assert.equal(said(c), 'Check accepted as is');
  const b = agent('b1', 'build', `build ${T}: W2 icons`, { stage: { state: 'accepted' }, doing: 'accepted as is', loop: { module: 'W2' } });
  assert.equal(said(b), 'Build part W2 accepted as is');
  assert.equal(said(agent('p1', 'plan', `plan ${T} r1: ZZ plan`, { loop: { round: 1 } })), 'Finished planning: ZZ plan');
  assert.equal(said(agent('rw', 'rework', `rework ${T} r1: W1 ZZ rework`, { loop: { round: 1 } })), 'Finished fixing what the review found: W1 ZZ rework');
});

test('CTX-T4 pending placeholders', () => {
  const c = agent('c1', 'check', `check ${T} r1: ZZ check`);
  const b = stage('build', { state: 'pending' });
  assert.equal(said(b, graph([c, b], [edge('c1', b.id, 'ready', 'ready')])), 'Build waits for the check to say ready');
  const r = agent('r1', 'run', `run ${T}: W1 ZZ run`);
  const rv = stage('review', { state: 'pending' });
  assert.equal(said(rv, graph([r, rv], [edge('r1', rv.id)])), 'Review waits for the test run to finish');
  assert.equal(said(stage('context', { state: 'pending' }), graph([stage('context', { state: 'pending' })])), 'Fact finding has not started');
  const t3 = stage('test', { state: 'pending' }, { loop: { module: 'W3' } });
  assert.equal(said(t3, graph([t3])), 'Test writing part W3 has not started');
});
test('CTX-T4 skipped placeholders name who skipped', () => {
  const x = stage('context', { state: 'skipped', by: 'lead' });
  assert.equal(said(x, graph([x])), 'Fact finding skipped by lead, no agent ran');
  const y = stage('check', { state: 'skipped', by: 'manager' });
  assert.equal(said(y, graph([y])), 'Check skipped by manager, no agent ran');
  const z = stage('review', { state: 'skipped' });
  assert.equal(said(z, graph([z])), 'Review skipped by lead, no agent ran');
});
test('CTX-T4 the three Done states', () => {
  const d = (state, extra = {}) => ({ id: `done:${T}`, kind: 'stage', label: `done: ${state}`, stage: { state, ...extra }, loop: { role: 'done', round: null }, blocked: false });
  assert.equal(said(d('done')), 'All done, final review clear');
  assert.equal(said(d('pending')), 'Done waits for the final review');
  assert.equal(said(d('skipped', { by: 'lead' })), 'Closed without a final review');
});

test('CTX-T5 a blocked agent says it stopped, with the text when there is one', () => {
  const n = agent('b1', 'build', `build ${T}: W1 icons`, { state: 'active', blocked: true, doing: 'Edit /a/flow.css' });
  assert.equal(said(n, graph([n], [], { b1: { blockedText: 'tests failed to start' } })), 'Stopped by an error: tests failed to start');
  assert.equal(said(n, graph([n])), 'Stopped by an error, needs a look');
  const e = { ...n, state: 'ended' };
  assert.equal(said(e, graph([e], [], { b1: { blockedText: 'out of memory' } })), 'Stopped by an error: out of memory');
});
test('CTX-T5 a plain lead or helper says what it works on', () => {
  const lead = { id: 'L', kind: 'lead', agentId: 'L', label: `lead ${T}`, state: 'active', doing: 'Bash ls', blocked: false, model: SONNET };
  const helper = { id: 'H', kind: 'helper', agentId: 'H', label: 'ZZ probe helper', state: 'active', doing: 'Read /a/b/c.js', blocked: false, model: SONNET };
  assert.equal(said(lead), `Working on lead ${T}, now running a command`);
  assert.equal(said(helper), 'Working on ZZ probe helper, now reading c.js');
  assert.equal(said({ ...helper, doing: 'working' }), 'Working on ZZ probe helper');
});
test('CTX-T5 ask, ticket, next, fold and group have no sentence', () => {
  for (const kind of ['ask', 'ticket', 'next', 'fold', 'group']) {
    const n = { id: `${kind}:x`, kind, label: 'something', state: 'ended', blocked: false };
    assert.equal(CF.storyOf(n, graph([n])), null, kind);
  }
});

// every node of the tables above, as one graph, for the truth rules
function everything() {
  const nodes = []; const edges = []; const detail = {};
  for (const [role, label, round] of ACTIVE) {
    nodes.push(agent(`act-${role}-${round}`, role, label, { state: 'active', loop: { round }, doing: 'Edit /a/b/file7.js' }));
    nodes.push(agent(`end-${role}-${round}`, role, label, { loop: { round } }));
  }
  const c = agent('c1', 'check', `check ${T} r1: ZZ check`); const b = stage('build', { state: 'pending' });
  const r = agent('r1', 'run', `run ${T}: W1 ZZ run`); const p = agent('p2', 'plan', `plan ${T} r2: ZZ plan again`, { loop: { round: 2 } });
  const rv = stage('review', { state: 'pending' }); const f = agent('f1', 'final', `final ${T} r1: ZZ consolidate`, { loop: { round: 1 } });
  const done = stage('done', { state: 'done' }); const bl = agent('bl', 'build', `build ${T}: W3 icons`, { state: 'active', blocked: true });
  nodes.push(c, b, r, p, rv, f, done, bl);
  edges.push(edge('c1', b.id, 'ready', 'ready, confidence 80%'), edge('r1', 'p2', 'back', 'red'), edge('r1', rv.id, 'forward', 'green'), edge('f1', done.id, 'clear', 'clear'));
  detail.r1 = { started: 5000, runCounts: { pass: 41, fail: 2 } }; detail.bl = { blockedText: 'failed on 7 files' };
  return graph(nodes, edges, detail);
}
test('CTX-T6 every sentence is plain, short, ASCII and truthful', () => {
  const g = everything(); let seen = 0;
  for (const n of g.nodes) {
    const s = story(n, g); if (s === null) continue; seen++;
    assert.equal(typeof s, 'string'); assert.ok(s.length > 0, `${n.id} gives words`);
    assert.match(s, /^[\x20-\x7e]+$/, `${n.id} ASCII only`);
    assert.ok(s.length <= 90, `${n.id} at most 90 chars, got ${s.length}`);
    assert.ok(!/\.$/.test(s) || /\.\.\.$/.test(s), `${n.id} no trailing full stop`);
    assert.ok(!/undefined|null|NaN/.test(s), `${n.id} says "${s}"`);
    const mine = JSON.stringify([n, g.edges.filter((e) => e.from === n.id || e.to === n.id), g.detail?.[n.agentId] ?? null]);
    const have = new Set(mine.match(/\d+/g) ?? []);
    for (const d of s.match(/\d+/g) ?? []) assert.ok(have.has(d), `${n.id}: the digit ${d} in "${s}" is not in its node, edges or detail`);
  }
  assert.ok(seen >= 20, `the graph has many sentences, got ${seen}`);
});

const rowsOf = (n, g, o = {}) => { const r = CF.hoverRows(n, g, { now: 10 * DAY, modelLabel: () => 'Sonnet', ...o }); assert.ok(Array.isArray(r)); return r; };
const val = (rows, k) => rows.find((r) => r.k === k)?.v;
const keys = (rows) => rows.map((r) => r.k);

test('CTX-T7 Who and Doing rows for each kind', () => {
  const b = agent('b1', 'build', `build ${T}: W1 icons`, { state: 'active', doing: 'Edit /a/flow.css', loop: { module: 'W1' } });
  const rb = rowsOf(b, graph([b]));
  assert.deepEqual(rb.slice(0, 2), [{ k: 'Who', v: 'Build part W1, Sonnet' }, { k: 'Doing', v: 'Building part W1 icons, now editing flow.css' }]);
  const lead = { id: 'L', kind: 'lead', agentId: 'L', label: `lead ${T}`, state: 'active', doing: null, blocked: false, model: SONNET };
  assert.equal(val(rowsOf(lead, graph([lead])), 'Who'), 'Lead agent, Sonnet');
  const h = { ...lead, id: 'H', kind: 'helper', agentId: 'H', label: 'ZZ helper' };
  assert.equal(val(rowsOf(h, graph([h])), 'Who'), 'Helper agent, Sonnet');
  const st = stage('check', { state: 'pending' }, { expect: 'opus' });
  assert.equal(val(rowsOf(st, graph([st])), 'Who'), 'Check, planned for opus');
  const st2 = stage('check', { state: 'pending' });
  assert.equal(val(rowsOf(st2, graph([st2])), 'Who'), 'Check');
  const ask = { id: 'ask:T', kind: 'ask', label: 'make the graph clearer', state: 'ended', blocked: false };
  assert.deepEqual(rowsOf(ask, graph([ask])), [{ k: 'Who', v: 'Owner asked' }, { k: 'Doing', v: 'make the graph clearer' }]);
  const tk = { id: 'ticket:T', kind: 'ticket', label: `${T} graph look`, state: 'ended', blocked: false };
  assert.deepEqual(rowsOf(tk, graph([tk])), [{ k: 'Who', v: 'Ticket' }, { k: 'Doing', v: `${T} graph look` }]);
});
test('CTX-T7 Since says when an active agent started and how long an ended one ran', () => {
  const NOW = 10 * DAY;
  const act = agent('b1', 'build', `build ${T}: W1 icons`, { state: 'active', doing: 'working' });
  const since = (started) => val(rowsOf(act, graph([act], [], { b1: { started } })), 'Since');
  assert.equal(since(NOW - 45_000), 'Started 45 s ago');
  assert.equal(since(NOW - 12 * MIN), 'Started 12 min ago');
  assert.equal(since(NOW - 3 * HOUR), 'Started 3 h ago');
  assert.equal(since(NOW - 2 * DAY), 'Started 2 d ago');
  const end = agent('b2', 'build', `build ${T}: W2 icons`);
  const ended = (started, last) => val(rowsOf(end, graph([end], [], { b2: { started, last } })), 'Since');
  assert.equal(ended(NOW - 14 * MIN, NOW - 5 * MIN), 'Ended 5 min ago, took 9 min');
  assert.equal(ended(NOW - 70 * MIN, NOW - 5 * MIN), 'Ended 5 min ago, took 1 h 5 min');
});
test('CTX-T7 a row is absent when its data is absent', () => {
  const end = agent('b2', 'build', `build ${T}: W2 icons`);
  const r = rowsOf(end, graph([end]));
  assert.deepEqual(keys(r), ['Who', 'Doing'], 'no times, no result, no checks, no out-edge: two rows');
  const act = agent('b1', 'build', `build ${T}: W1 icons`, { state: 'active' });
  assert.equal(val(rowsOf(act, graph([act], [], { b1: { last: 5 } })), 'Since'), undefined, 'active needs started');
  assert.equal(val(rowsOf(end, graph([end], [], { b2: { started: 1000 } })), 'Since'), undefined, 'ended needs started and last');
});
test('CTX-T7 Result for counts, for an error and for a verdict', () => {
  const r = agent('r1', 'run', `run ${T}: W1 ZZ run`);
  const p = agent('p2', 'plan', `plan ${T} r2: ZZ plan again`, { loop: { round: 2 } });
  const E = graph([r, p], [edge('r1', 'p2', 'back', 'red')], { r1: { runCounts: { pass: 41, fail: 2 } } });
  assert.equal(val(rowsOf(r, E), 'Result'), 'Tests: 41 pass, 2 fail');
  const b = agent('b1', 'build', `build ${T}: W1 icons`, { blocked: true });
  assert.equal(val(rowsOf(b, graph([b], [], { b1: { blockedText: 'out of memory' } })), 'Result'), 'Error: out of memory');
  const c = agent('c1', 'check', `check ${T} r1: ZZ check`); const bs = stage('build', { state: 'pending' });
  assert.equal(val(rowsOf(c, graph([c, bs], [edge('c1', bs.id, 'ready', 'ready, confidence 80%')])), 'Result'), 'Check said ready, 80% sure');
  const f = agent('f1', 'final', `final ${T} r1: ZZ consolidate`, { loop: { round: 1 } }); const dn = stage('done', { state: 'done' });
  assert.equal(val(rowsOf(f, graph([f, dn], [edge('f1', dn.id, 'clear', 'clear')])), 'Result'), 'Final review clear, ready to hand off');
  const plain = agent('b2', 'build', `build ${T}: W2 icons`);
  assert.equal(val(rowsOf(plain, graph([plain])), 'Result'), undefined);
});
test('CTX-T7 Checks lists the reviews of a final', () => {
  const f = agent('f1', 'final', `final ${T} r1: ZZ consolidate`, { loop: { round: 1 }, reviews: ['code-review', 'security-review'] });
  assert.equal(val(rowsOf(f, graph([f])), 'Checks'), 'code-review, security-review');
  const none = agent('f2', 'final', `final ${T} r2: ZZ consolidate`, { loop: { round: 2 } });
  assert.equal(val(rowsOf(none, graph([none])), 'Checks'), undefined);
  const b = agent('b1', 'build', `build ${T}: W1 icons`, { reviews: ['code-review'] });
  assert.equal(val(rowsOf(b, graph([b])), 'Checks'), undefined, 'only a final lists checks');
});
test('CTX-T7 Next names the next step, and "back" for a back edge', () => {
  const c = agent('c1', 'check', `check ${T} r1: ZZ check`); const b = stage('build', { state: 'pending' });
  const fwd = val(rowsOf(c, graph([c, b], [edge('c1', b.id, 'ready', 'ready')])), 'Next');
  assert.ok(fwd && fwd.includes('Build') && !fwd.includes('back to'), fwd);
  const p = agent('p2', 'plan', `plan ${T} r2: ZZ plan again`, { loop: { round: 2 } });
  const back = val(rowsOf(c, graph([c, p], [edge('c1', 'p2', 'back', 'revise')])), 'Next');
  assert.ok(back && back.includes('back to Plan round 2'), back);
  const nx = { id: `next:${T}`, kind: 'next', label: 'ended: owner review', blocked: false };
  const d = stage('done', { state: 'done' }); d.id = `done:${T}`;
  assert.equal(val(rowsOf(d, graph([d, nx], [edge(d.id, nx.id)])), 'Next'), undefined, 'a target that is not a chain step gives no row');
  assert.equal(val(rowsOf(c, graph([c])), 'Next'), undefined, 'no out-edge gives no row');
});
test('CTX-T7 rows come in the order Who, Doing, Since, Result, Checks, Next', () => {
  const f = agent('f1', 'final', `final ${T} r1: ZZ consolidate`, { loop: { round: 1 }, reviews: ['code-review'] });
  const rw = agent('rw', 'rework', `rework ${T} r1: W1 ZZ rework`, { loop: { round: 1 } });
  const g = graph([f, rw], [edge('f1', 'rw', 'rework', 'rework')], { f1: { started: 10 * DAY - 20 * MIN, last: 10 * DAY - 5 * MIN } });
  const rows = rowsOf(f, g);
  assert.deepEqual(keys(rows), ['Who', 'Doing', 'Since', 'Result', 'Checks', 'Next']);
  assert.ok(rows.length <= 6);
});
test('CTX-T7 a group or a fold has no rows', () => {
  for (const kind of ['group', 'fold']) {
    const n = { id: `${kind}:x`, kind, label: '3 earlier rounds', state: 'ended', blocked: false };
    assert.deepEqual(CF.hoverRows(n, graph([n]), { now: 1000 }), [], kind);
  }
});

test('CTX-T8 hover rows other than Doing stay at 60 chars', () => {
  const long = 'x'.repeat(200);
  const b = agent('b1', 'build', `build ${T}: ${long}`, { blocked: true });
  const rows = rowsOf(b, graph([b], [], { b1: { blockedText: 'y'.repeat(120), started: 10 * DAY - 9 * MIN, last: 10 * DAY - MIN } }));
  assert.ok(rows.length >= 3);
  for (const r of rows) {
    assert.ok(typeof r.v === 'string' && r.v.length > 0, r.k);
    if (r.k === 'Doing') assert.ok(r.v.length <= 90, `Doing ${r.v.length}`); else assert.ok(r.v.length <= 60, `${r.k} ${r.v.length}`);
  }
  assert.match(val(rows, 'Result'), /\.\.\.$/, 'the error is cut with dots');
  const ask = { id: 'ask:T', kind: 'ask', label: long, state: 'ended', blocked: false };
  const ar = rowsOf(ask, graph([ask]));
  assert.ok(val(ar, 'Doing').length <= 90 && val(ar, 'Doing').length > 20);
  const tk = { id: 'ticket:T', kind: 'ticket', label: long, state: 'ended', blocked: false };
  assert.ok(val(rowsOf(tk, graph([tk])), 'Doing').length <= 90);
});

test('CTX-T9 chainflow.js has no import and no DOM word', () => {
  const src = readFileSync(join(ROOT, 'public/chainflow.js'), 'utf8').replace(/\/\/[^\n]*/g, '');
  assert.ok(!/^\s*import\b/m.test(src), 'no import');
  assert.ok(!/\b(document|window|navigator|localStorage|HTMLElement|createElement|querySelector)\b/.test(src), 'no DOM word');
});
