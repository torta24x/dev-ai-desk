// FLW-T01 FLW-T02 FLW-T03 FLW-T04 FLW-T05 FLW-T06 FLW-T07 FLW-T08 FLW-T09 FLW-T10 Dev Desk T-0119: chain flows medium / advanced, server side.
// Δ 2026-12-21 (T-0172): a third flow word, fable (timed), joins FLOWS; its own pins live in FLW-T72, T73, T76, T77 (fable-flow-*.test.mjs).
// Δ 2026-12-22 (T-0206): advanced2 and advanced3 join FLOWS, the fable timer goes (FLW-T78..T83). Owner: "Fable-only with timer : not needed , insted lets ahev 3 level in advance from current advance to 3rd level with fable only".
// Owner words (2026-12-12, verbatim): "two versions, the existing version, new version ... the advanced and medium flow graph.
// And we'll follow the medium right now. If required, we'll switch back to advanced."
// FLW-T01 chain-flow.mjs tables: ADVANCED, MEDIUM, MEDIUM_EFFORT, FLOWS (medium, advanced, advanced2, advanced3, fable), isFlow; STAGE_MODEL is ADVANCED.
// FLW-T02 expectedModel, expectedEffort, stageModels.
// FLW-T03 readFlowWord: the word in the file, medium when missing, empty or garbage.
// FLW-T04 openChainFlow: current, the log, flowAt, pinned, a corrupt log line.
// FLW-T05 openChainFlow.set: file, outbox, log line, refusals, outbox mirror, mac().
// FLW-T06 ticketFlow: which flow a ticket belongs to.
// FLW-T07 modelMismatch: wrong model for the flow, T-0102 / T-0103 exception.
// FLW-T08 chainStages: expect and colour on placeholders when a flow is given.
// FLW-T09 buildFlow: flow on ticket nodes, mismatch on agent nodes, expect on placeholders; no keys without chainFlow.
// FLW-T10 DEFAULT_COLOURS, modelColour, flowRoute legend and chainFlow answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, statSync, utimesSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as CF from '../src/chain-flow.mjs';
import * as C from '../src/flow-chain.mjs';
import * as K from '../src/collector.mjs';
import { flowRoute } from '../src/flowapi.mjs';

const REAL_WORD = join(userInfo().homedir, '.claude', 'hooks', 'chain-flow');
const realState = () => ({ word: existsSync(REAL_WORD) ? readFileSync(REAL_WORD, 'utf8') : null, mtime: existsSync(REAL_WORD) ? statSync(REAL_WORD).mtimeMs : null, until: existsSync(REAL_WORD + '-until') });
const REAL_BEFORE = realState();
const FABLE = 'claude-fable-5-2', OPUS = 'claude-opus-5-5', SONNET = 'claude-sonnet-5-5', HAIKU = 'claude-haiku-4-5';
const NOW = Date.parse('2026-12-12T08:00:00Z');
const MIN = 60_000;
const tmp = () => mkdtempSync(join(tmpdir(), 'flw-'));
const secs = (ms) => new Date(ms); // utimesSync takes Date
const setMtime = (file, ms) => utimesSync(file, secs(ms), secs(ms));
const lines = (file) => readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

function seed(rows) {
  const db = new DatabaseSync(':memory:'); K.listAgents(db);
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
  for (const r of rows) ins.run(r.id, r.session ?? 'S0', r.parent ?? 'S0', r.kind ?? 'helper', r.name, r.description ?? r.name, r.ticket ?? null, r.model ?? null,
    r.state ?? 'ended', r.prompt ?? null, r.started, r.last ?? r.started + 30_000, NOW, r.machine ?? null);
  return db;
}
const ag = (id, desc, T, at, model, extra = {}) => ({ id, name: desc, ticket: T, model, started: at, ...extra });

// ---- FLW-T01 ----
test('FLW-T01 the two flow tables, effort, flow words and the advanced map as STAGE_MODEL', () => {
  assert.deepEqual(CF.ADVANCED, { plan: 'fable', check: 'fable', context: 'opus', build: 'opus', test: 'sonnet', review: 'opus', run: 'haiku', final: 'opus', rework: 'opus' }); // Δ 2026-12-29 (T-0390, owner: "use more of Sonnet and Haiku, especially for testing")
  assert.deepEqual(CF.MEDIUM, { plan: 'opus', check: 'opus', context: 'sonnet', build: 'sonnet', test: 'sonnet', review: 'opus', run: 'haiku', final: 'opus', rework: 'sonnet' });
  assert.equal(Object.keys(CF.ADVANCED).length, 9); assert.equal(Object.keys(CF.MEDIUM).length, 9);
  assert.deepEqual(CF.MEDIUM_EFFORT, { build: 'medium', rework: 'medium' });
  assert.deepEqual(CF.FLOWS, ['medium', 'advanced', 'advanced2', 'advanced3', 'fable']); // Δ 2026-12-22 (T-0206): the flow list grows to five words (FLW-T78)
  assert.equal(CF.isFlow('medium'), true); assert.equal(CF.isFlow('advanced'), true);
  assert.equal(CF.isFlow('fast'), false);
  assert.deepEqual(C.STAGE_MODEL, CF.ADVANCED);
});

// ---- FLW-T02 ----
test('FLW-T02 expectedModel, expectedEffort, stageModels', () => {
  for (const f of ['medium', 'advanced']) {
    assert.equal(CF.expectedModel(f, 'plan', 1), 'fable', `${f} plan r1`);
    assert.equal(CF.expectedModel(f, 'plan', null), 'fable', `${f} plan null`);
    assert.equal(CF.expectedModel(f, 'plan', 0), 'fable', `${f} plan 0`);
    assert.equal(CF.expectedModel(f, 'plan'), 'fable', `${f} plan default round`);
    const map = f === 'medium' ? CF.MEDIUM : CF.ADVANCED;
    for (const role of ['check', 'context', 'build', 'test', 'review', 'run', 'final', 'rework']) assert.equal(CF.expectedModel(f, role, 1), map[role], `${f} ${role}`);
  }
  assert.equal(CF.expectedModel('medium', 'plan', 2), 'opus');
  assert.equal(CF.expectedModel('medium', 'plan', 5), 'opus');
  assert.equal(CF.expectedModel('advanced', 'plan', 2), 'fable');
  assert.equal(CF.expectedModel('advanced', 'plan', 5), 'fable');
  assert.equal(CF.expectedModel('fast', 'build'), 'opus', 'unknown flow is advanced');
  assert.equal(CF.expectedModel('medium', 'nonsense'), null);
  assert.equal(CF.expectedEffort('medium', 'build'), 'medium');
  assert.equal(CF.expectedEffort('medium', 'rework'), 'medium');
  assert.equal(CF.expectedEffort('advanced', 'build'), null);
  assert.equal(CF.expectedEffort('medium', 'test'), null);
  const m = CF.stageModels('medium');
  assert.equal(m.plan, 'fable'); assert.equal(m.planLater, 'opus'); assert.equal(m.run, 'haiku');
  assert.equal(CF.stageModels('advanced').planLater, 'fable');
});

// ---- FLW-T03 ----
test('FLW-T03 readFlowWord: file word, medium on anything else', () => {
  const d = tmp(); const f = join(d, 'chain-flow');
  writeFileSync(f, 'medium\n'); assert.deepEqual(CF.readFlowWord(f), { flow: 'medium', found: true });
  writeFileSync(f, ' ADVANCED \n'); assert.deepEqual(CF.readFlowWord(f), { flow: 'advanced', found: true });
  assert.deepEqual(CF.readFlowWord(join(d, 'missing')), { flow: 'medium', found: false });
  writeFileSync(f, ''); assert.deepEqual(CF.readFlowWord(f), { flow: 'medium', found: false });
  writeFileSync(f, 'fast'); assert.deepEqual(CF.readFlowWord(f), { flow: 'medium', found: false });
});

// ---- FLW-T04 ----
test('FLW-T04 openChainFlow: current, log, flowAt, pinned, corrupt log line', () => {
  const d = tmp(); const file = join(d, 'chain-flow'), logFile = join(d, 'log.jsonl');
  const T0 = NOW - 60 * MIN, T1 = NOW - 10 * MIN;
  writeFileSync(file, 'medium\n'); setMtime(file, T0);
  const cf = CF.openChainFlow({ file, logFile, now: () => NOW });
  assert.deepEqual(cf.current(), { flow: 'medium', source: 'file', since: T0 });
  assert.deepEqual(lines(logFile), [{ at: T0, flow: 'medium', by: 'file' }]);
  cf.current();
  assert.equal(lines(logFile).length, 1, 'a second current adds nothing');
  writeFileSync(file, 'advanced\n'); setMtime(file, T1);
  assert.equal(cf.current().flow, 'advanced');
  const l = lines(logFile);
  assert.equal(l.length, 2); assert.deepEqual(l[1], { at: T1, flow: 'advanced', by: 'file' });
  assert.equal(cf.flowAt(T0 - 1), 'advanced', 'before the log: default advanced');
  assert.equal(cf.flowAt(T0), 'medium'); assert.equal(cf.flowAt((T0 + T1) / 2), 'medium');
  assert.equal(cf.flowAt(T1), 'advanced'); assert.equal(cf.flowAt(NOW), 'advanced');
  // before: medium
  const d2 = tmp(); const f2 = join(d2, 'chain-flow'); writeFileSync(f2, 'medium\n'); setMtime(f2, T0);
  const cb = CF.openChainFlow({ file: f2, logFile: join(d2, 'log.jsonl'), before: 'medium', now: () => NOW });
  assert.equal(cb.flowAt(T0 - 1), 'medium');
  // missing file
  const d3 = tmp();
  const cm = CF.openChainFlow({ file: join(d3, 'none'), logFile: join(d3, 'log.jsonl'), now: () => NOW });
  const cur = cm.current(); assert.equal(cur.source, 'default'); assert.equal(cur.flow, 'medium');
  // pinned
  const d4 = tmp(); const f4 = join(d4, 'chain-flow'); writeFileSync(f4, 'medium\n'); setMtime(f4, T0);
  const cp = CF.openChainFlow({ file: f4, logFile: join(d4, 'log.jsonl'), pinned: 'advanced', now: () => NOW });
  assert.deepEqual(cp.current(), { flow: 'advanced', source: 'config', since: null });
  assert.equal(cp.flowAt(0), 'advanced'); assert.equal(cp.flowAt(NOW), 'advanced');
  // corrupt line between two good ones
  const d5 = tmp(); const f5 = join(d5, 'chain-flow'), l5 = join(d5, 'log.jsonl');
  writeFileSync(f5, 'advanced\n'); setMtime(f5, T1);
  writeFileSync(l5, `${JSON.stringify({ at: T0, flow: 'medium', by: 'owner' })}\n{not json\n${JSON.stringify({ at: T1, flow: 'advanced', by: 'file' })}\n`);
  const cc = CF.openChainFlow({ file: f5, logFile: l5, now: () => NOW });
  assert.equal(cc.log().length, 2);
  assert.deepEqual(cc.log().map((x) => x.flow), ['medium', 'advanced']);
});

// ---- FLW-T05 ----
test('FLW-T05 set writes file, outbox and log; refuses bad words and pin; mirrors the outbox; mac()', () => {
  const d = tmp(); const file = join(d, 'chain-flow'), logFile = join(d, 'log.jsonl'), outbox = join(d, 'new-folder', 'chain-flow');
  writeFileSync(file, 'medium\n'); setMtime(file, NOW - 60 * MIN);
  const cf = CF.openChainFlow({ file, logFile, outboxFile: outbox, now: () => NOW });
  const r = cf.set('advanced', 'owner');
  assert.equal(r.flow, 'advanced');
  assert.equal(readFileSync(file, 'utf8'), 'advanced\n');
  assert.equal(readFileSync(outbox, 'utf8'), 'advanced\n');
  assert.equal(readdirSync(d).some((n) => n.endsWith('.part')), false);
  assert.equal(readdirSync(join(d, 'new-folder')).some((n) => n.endsWith('.part')), false);
  assert.deepEqual(lines(logFile).at(-1), { at: NOW, flow: 'advanced', by: 'owner' });
  const n = lines(logFile).length;
  cf.set('advanced', 'owner');
  assert.equal(lines(logFile).length, n, 'same word again: no new log line');
  for (const bad of ['fast', undefined]) {
    assert.throws(() => cf.set(bad, 'owner'), (e) => e.code === 'bad_query');
  }
  assert.equal(readFileSync(file, 'utf8'), 'advanced\n'); assert.equal(readFileSync(outbox, 'utf8'), 'advanced\n');
  // pinned
  const dp = tmp(); const fp = join(dp, 'chain-flow'); writeFileSync(fp, 'medium\n');
  const cp = CF.openChainFlow({ file: fp, logFile: join(dp, 'log.jsonl'), pinned: 'advanced', now: () => NOW });
  assert.throws(() => cp.set('medium', 'owner'), (e) => e.code === 'flow_pinned');
  assert.equal(readFileSync(fp, 'utf8'), 'medium\n');
  // outbox mirror of a hand edit
  const dm = tmp(); const fm = join(dm, 'chain-flow'), om = join(dm, 'outbox-chain-flow');
  writeFileSync(fm, 'medium\n'); writeFileSync(om, 'medium\n');
  const cm = CF.openChainFlow({ file: fm, logFile: join(dm, 'log.jsonl'), outboxFile: om, now: () => NOW });
  cm.current();
  writeFileSync(fm, 'advanced\n');
  cm.current();
  assert.equal(readFileSync(om, 'utf8'), 'advanced\n');
  // mac()
  assert.deepEqual(cm.mac(), { flow: null, at: null, synced: false });
  const di = tmp(); const fi = join(di, 'chain-flow'); writeFileSync(fi, 'advanced\n');
  const inbox = join(di, 'inbox'); mkdirSync(inbox);
  const mk = (body, ageMs = 0) => { const p = join(inbox, 'mac.json'); writeFileSync(p, body); setMtime(p, NOW - ageMs); };
  const ci = CF.openChainFlow({ file: fi, logFile: join(di, 'log.jsonl'), inboxDir: inbox, other: 'mac', now: () => NOW }); // other: T-0425, the machine of flow.machines
  mk('{"chainFlow":"advanced","agents":[]}', 0);
  const m1 = ci.mac(); assert.equal(m1.flow, 'advanced'); assert.equal(m1.synced, true);
  mk('{"chainFlow":"advanced","agents":[]}', 4 * MIN);
  assert.equal(ci.mac().synced, false, 'older than 3 min');
  mk('{"chainFlow":"rm -rf","agents":[]}', 0);
  assert.equal(ci.mac().flow, null);
  mk('not json', 0);
  assert.deepEqual(ci.mac(), { flow: null, at: null, synced: false });
});

// ---- FLW-T06 ----
test('FLW-T06 ticketFlow: field, plan r1, earliest agent, createdAt, now', () => {
  const S = NOW;
  const flowAt = (ms) => (ms < S ? 'advanced' : 'medium');
  const before = S - 10 * MIN, after = S + 10 * MIN;
  assert.equal(CF.ticketFlow({ fieldFlow: 'advanced', agents: [{ role: 'plan', round: 1, started: after }], flowAt, now: after }), 'advanced');
  assert.equal(CF.ticketFlow({ fieldFlow: 'fast', agents: [{ role: 'plan', round: 1, started: after }], flowAt, now: after }), 'medium', 'invalid field ignored');
  assert.equal(CF.ticketFlow({ agents: [{ role: 'plan', round: 1, started: before }, { role: 'plan', round: 2, started: after }], flowAt, now: after }), 'advanced');
  assert.equal(CF.ticketFlow({ agents: [{ role: 'plan', round: null, started: before }], flowAt, now: after }), 'advanced', 'null round counts as r1');
  assert.equal(CF.ticketFlow({ agents: [{ role: 'check', round: 1, started: after }], flowAt, now: after }), 'medium');
  assert.equal(CF.ticketFlow({ agents: [], createdAt: new Date(before).toISOString(), flowAt, now: after }), 'advanced');
  assert.equal(CF.ticketFlow({ agents: [], createdAt: after, flowAt, now: after }), 'medium');
  assert.equal(CF.ticketFlow({ flowAt, now: after }), 'medium');
});

// ---- FLW-T07 ----
test('FLW-T07 modelMismatch', () => {
  const mm = CF.modelMismatch;
  assert.equal(mm({ flow: 'medium', role: 'build', model: SONNET }) === null, true);
  assert.deepEqual(mm({ flow: 'medium', role: 'build', model: OPUS }), { expected: 'sonnet', got: 'opus' });
  assert.deepEqual(mm({ flow: 'advanced', role: 'build', model: SONNET, ticket: 'T-0001' }), { expected: 'opus', got: 'sonnet' });
  for (const t of ['T-0102', 'T-0103', 'T-102']) assert.equal(mm({ flow: 'advanced', role: 'build', model: SONNET, ticket: t }) === null, true, t);
  assert.notEqual(mm({ flow: 'advanced', role: 'build', model: SONNET, ticket: 'T-0104' }), null);
  assert.equal(mm({ flow: 'medium', role: 'plan', round: 1, model: FABLE }) === null, true);
  assert.deepEqual(mm({ flow: 'medium', role: 'plan', round: 2, model: FABLE }), { expected: 'opus', got: 'fable' });
  assert.equal(mm({ flow: 'advanced', role: 'plan', round: 2, model: FABLE }) === null, true);
  assert.equal(mm({ flow: 'medium', role: 'run', model: HAIKU }) === null, true);
  assert.deepEqual(mm({ flow: 'medium', role: 'run', model: SONNET }), { expected: 'haiku', got: 'sonnet' });
  assert.equal(mm({ flow: 'medium', role: 'build', model: null }) === null, true);
  assert.equal(mm({ flow: 'medium', role: 'build', model: '' }) === null, true);
  assert.equal(mm({ flow: 'medium', role: 'nonsense', model: OPUS }) === null, true);
  assert.equal(mm({ flow: 'fast', role: 'build', model: OPUS }) === null, true);
  assert.equal(mm({ flow: 'medium', role: 'build', model: 'gpt-x' }).got, 'gpt-x');
});

// ---- FLW-T08 ----
test('FLW-T08 chainStages: expect and colour per flow; nothing without flow', () => {
  const T = 'T-0001';
  const node = (r, role) => r.nodes.find((n) => n.id === `stage:${T}:${role}`);
  const m = C.chainStages([], [], { ticket: T, flow: 'medium' });
  assert.equal(node(m, 'build').expect, 'sonnet'); assert.equal(node(m, 'build').colour, 'blue');
  assert.equal(node(m, 'run').expect, 'haiku'); assert.equal(node(m, 'run').colour, 'purple');
  assert.equal(node(m, 'check').expect, 'opus'); assert.equal(node(m, 'check').colour, 'green');
  assert.equal(node(m, 'plan').expect, 'fable'); assert.equal(node(m, 'plan').colour, 'orange');
  assert.equal('expect' in m.nodes.find((n) => n.id === `done:${T}`), false, 'Done has no expect');
  // plan placeholder at card round 2 in medium
  const agents = [{ id: 'c2', role: 'check', round: 2, started: NOW - 5 * MIN, state: 'ended' }];
  const m2 = C.chainStages(agents, C.chainEdges(agents, []), { ticket: T, flow: 'medium' });
  const p2 = node(m2, 'plan');
  assert.equal(p2.expect, 'opus'); assert.equal(p2.colour, 'green');
  const a = C.chainStages([], [], { ticket: T, flow: 'advanced' });
  assert.equal(node(a, 'build').expect, 'opus'); assert.equal(node(a, 'build').colour, 'green');
  assert.equal(node(a, 'run').expect, 'haiku'); assert.equal(node(a, 'run').colour, 'purple'); assert.equal(node(a, 'test').expect, 'sonnet'); assert.equal(node(a, 'test').colour, 'blue'); // Δ 2026-12-29 (T-0390, owner: "use more of Sonnet and Haiku, especially for testing")
  assert.equal(node(a, 'check').expect, 'fable'); assert.equal(node(a, 'check').colour, 'orange');
  assert.equal('expect' in a.nodes.find((n) => n.id === `done:${T}`), false);
  const none = C.chainStages([], [], { ticket: T });
  for (const n of none.nodes) assert.equal('expect' in n, false, `${n.id} has no expect without flow`);
  assert.deepEqual([node(none, 'plan').colour, node(none, 'build').colour, node(none, 'run').colour], ['orange', 'green', 'purple']); // Δ 2026-12-29 (T-0390, owner: "use more of Sonnet and Haiku, especially for testing")
});

// ---- FLW-T09 ----
test('FLW-T09 buildFlow: flow, mismatch and expect per ticket; no new keys without chainFlow', () => {
  const S = NOW - 100 * MIN;
  const chainFlow = { flowAt: (ms) => (ms < S ? 'advanced' : 'medium') };
  const at = (min) => NOW - min * MIN;
  const rows = [
    ag('a1', 'plan T-0001 r1: a', 'T-0001', S - 5 * MIN, FABLE),
    ag('a2', 'check T-0001 r1: a', 'T-0001', S - 3 * MIN, FABLE),
    ag('a3', 'build T-0001: W1 x', 'T-0001', S + 5 * MIN, OPUS),
    ag('b1', 'plan T-0002 r1: b', 'T-0002', at(50), FABLE),
    ag('b2', 'check T-0002 r1: b', 'T-0002', at(48), OPUS),
    ag('b3', 'build T-0002: W1 b', 'T-0002', at(45), SONNET),
    ag('b4', 'test T-0002: W1 b', 'T-0002', at(45), SONNET),
    ag('b5', 'run T-0002 r1: W1 b', 'T-0002', at(40), HAIKU),
    ag('b6', 'build T-0002: W2 y', 'T-0002', at(44), OPUS),
    ag('b7', 'check T-0002 r2: b', 'T-0002', at(30), FABLE),
    ag('b8', 'explore: map', 'T-0002', at(35), OPUS, { description: 'explore: map' }),
    ag('c1', 'plan T-0003 r1: c', 'T-0003', at(20), FABLE),
  ];
  const tickets = [{ key: 'T-0001', name: 'one', status: 'in_progress' }, { key: 'T-0002', name: 'two', status: 'in_progress' },
    { key: 'T-0003', name: 'three', status: 'in_progress', chainFlow: 'advanced' }];
  const g = K.buildFlow(seed(rows), { now: NOW, from: NOW - 4 * 60 * MIN, tickets, chainFlow });
  const n = (id) => g.nodes.find((x) => x.id === id);
  assert.equal(n('ticket:T-0001').flow, 'advanced');
  assert.deepEqual(n('a3').mismatch, { expected: 'sonnet', got: 'opus' }, 'judged by the flow at its own start (medium after S)');
  assert.equal('mismatch' in n('a1'), false); assert.equal('mismatch' in n('a2'), false);
  assert.equal(n('ticket:T-0002').flow, 'medium');
  for (const id of ['b3', 'b4', 'b5', 'b1', 'b2']) assert.equal('mismatch' in n(id), false, `${id} fine`);
  assert.equal(n('b6').mismatch.expected, 'sonnet');
  assert.equal(n('b7').mismatch.expected, 'opus');
  assert.equal('mismatch' in n('b8'), false, 'a helper with no role is never flagged');
  assert.equal(n('ticket:T-0003').flow, 'advanced', 'board ticket field wins');
  const ph = g.nodes.filter((x) => x.kind === 'stage' && x.ticket === 'T-0002' && !x.id.startsWith('done:'));
  assert.ok(ph.length > 0);
  for (const p of ph) assert.equal(typeof p.expect, 'string', `${p.id} has expect`);
  // no chainFlow: no new keys
  const plain = K.buildFlow(seed(rows), { now: NOW, from: NOW - 4 * 60 * MIN, tickets });
  for (const x of plain.nodes) for (const k of ['flow', 'mismatch', 'expect']) assert.equal(k in x, false, `${x.id} has no ${k}`);
});

// ---- FLW-T10 ----
test('FLW-T10 colours, legend and the chainFlow answer of /api/flow', () => {
  assert.deepEqual(C.DEFAULT_COLOURS, { orange: ['fable'], green: ['opus'], blue: ['sonnet'], purple: ['haiku'] });
  assert.equal(C.modelColour(HAIKU, {}), 'purple');
  assert.equal(C.modelColour(SONNET, {}), 'blue');
  assert.equal(C.modelColour(null, {}), 'blue');
  assert.equal(C.modelColour('gpt-x', {}), 'blue');
  assert.equal(C.modelColour(HAIKU, { flow: { colours: { orange: ['sonnet'], green: ['haiku'] } } }), 'green');
  const db = seed([]);
  const r = flowRoute({ db, config: {} }, '/api/flow', new URLSearchParams());
  assert.deepEqual(r.legend, [{ colour: 'orange', models: ['fable'] }, { colour: 'green', models: ['opus'] }, { colour: 'blue', models: ['sonnet'] }, { colour: 'purple', models: ['haiku'] }]);
  assert.equal('chainFlow' in r, false);
  const d = tmp(); const file = join(d, 'chain-flow'); writeFileSync(file, 'medium\n'); setMtime(file, NOW - 60 * MIN);
  const chainFlow = CF.openChainFlow({ file, logFile: join(d, 'log.jsonl'), now: () => NOW });
  const r2 = flowRoute({ db, config: {}, chainFlow }, '/api/flow', new URLSearchParams());
  assert.equal(r2.chainFlow.flow, 'medium'); assert.equal(r2.chainFlow.source, 'file');
  assert.equal(r2.chainFlow.models.medium.run, 'haiku');
  assert.equal(r2.chainFlow.models.medium.planLater, 'opus');
  assert.equal(r2.chainFlow.models.advanced.check, 'fable');
});

// ---- FLW-T30 (review r1) a node is judged against the flow in force when the agent started ----
test('FLW-T30 buildFlow: mismatch uses the flow at the agent spawn time; the ticket label stays the plan r1 flow', () => {
  const S = NOW - 60 * MIN; // owner switches medium -> advanced at S
  const chainFlow = { flowAt: (ms) => (ms < S ? 'medium' : 'advanced') };
  const rows = [
    ag('p1', 'plan T-0001 r1: a', 'T-0001', S - 10 * MIN, FABLE),
    ag('b1', 'build T-0001: W1 a', 'T-0001', S + 5 * MIN, OPUS),
    ag('r1', 'run T-0001 r1: W1 a', 'T-0001', S + 6 * MIN, SONNET),
    ag('b2', 'build T-0001: W2 a', 'T-0001', S + 7 * MIN, SONNET),
    ag('b0', 'build T-0001: W3 a', 'T-0001', S - 5 * MIN, SONNET), // before the switch, medium: fine
  ];
  const g = K.buildFlow(seed(rows), { now: NOW, from: NOW - 4 * 60 * MIN, tickets: [{ key: 'T-0001', name: 'one', status: 'in_progress' }], chainFlow });
  const n = (id) => g.nodes.find((x) => x.id === id);
  assert.equal(n('ticket:T-0001').flow, 'medium', 'label is the flow at plan r1');
  assert.equal('mismatch' in n('b1'), false, 'opus build after the switch to advanced is right');
  assert.equal('mismatch' in n('r1'), false, 'sonnet run after the switch to advanced is right');
  assert.equal('mismatch' in n('b0'), false, 'sonnet build before the switch is right');
  assert.deepEqual(n('b2').mismatch, { expected: 'opus', got: 'sonnet' }, 'sonnet build after the switch is wrong');
});

// ---- FLW-T31 (review r1) the log stays in time order ----
test('FLW-T31 reconcile keeps the log sorted when the file mtime is older than the last entry', () => {
  const d = tmp(); const file = join(d, 'chain-flow'), logFile = join(d, 'log.jsonl');
  writeFileSync(file, 'medium\n'); setMtime(file, 700_000);
  writeFileSync(logFile, `${JSON.stringify({ at: 2_000_000, flow: 'advanced', by: 'owner' })}\n`);
  const cf = CF.openChainFlow({ file, logFile, now: () => 3_000_000 });
  cf.current();
  const at = cf.log().map((x) => x.at);
  assert.deepEqual(at, [...at].sort((a, b) => a - b), 'log ascending');
  assert.equal(cf.flowAt(2_500_000), 'advanced');
  assert.equal(cf.flowAt(800_000), 'medium');
});

// ---- FLW-T32 (review r1) the first ever action is a switch ----
test('FLW-T32 set as the very first action records the old flow first', () => {
  const d = tmp(); const file = join(d, 'chain-flow'), logFile = join(d, 'log.jsonl');
  writeFileSync(file, 'medium\n'); setMtime(file, 100_000);
  const cf = CF.openChainFlow({ file, logFile, now: () => 200_000 });
  cf.set('advanced', 'owner');
  const l = cf.log();
  assert.equal(l.length, 2);
  assert.equal(l[0].flow, 'medium'); assert.equal(l[1].flow, 'advanced');
  assert.equal(cf.flowAt(150_000), 'medium');
  assert.equal(cf.flowAt(200_000), 'advanced');
});

// Δ 2026-12-22 (T-0206): the tests above write only temp files; the real word file must not move (userInfo ignores HOME)
test('FLW-T01 last: the real ~/.claude/hooks/chain-flow is untouched and no chain-flow-until appeared', () => { assert.deepEqual(realState(), REAL_BEFORE); });
