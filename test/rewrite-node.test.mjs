// FLW-T37 FLW-T38 FLW-T39 FLW-T40 FLW-T45 Dev Desk T-0121: the rewrite node, server side (W2).
// Owner words (2026-12-13, verbatim): "build the prompt rewrite step first with opus medium ... one of the nodes before the planning ...
// visible in the graph ... a smaller circular disk with rewrite kind of a remark ... different shapes for different kind of operations."
// FLW-T37 loopRole: the rewrite role word, no round, no module, 4-digit ticket rule.
// FLW-T38 chain-flow.mjs: PRE_STEPS.rewrite is opus medium; ADVANCED, MEDIUM, MEDIUM_EFFORT unchanged.
// FLW-T39 chainEdges: rewrite -> plan r1 forward edge, a recorded rewrite > plan hop labels it, a later rewrite has no edge.
// FLW-T40 chainStages + buildFlow: no rewrite = byte-identical graph (fixture from base eaa1806); rewrite node, mismatch, placeholder.
// FLW-T45 serving: /flowshapes.js and /flowshapes.css on both listeners, linked from index.html; test helpers stay private.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PINS } from './fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import * as CF from '../src/chain-flow.mjs';
import * as C from '../src/flow-chain.mjs';
import * as K from '../src/collector.mjs';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const FABLE = 'claude-fable-5-2', OPUS = 'claude-opus-5-5', SONNET = 'claude-sonnet-5-5', HAIKU = 'claude-haiku-4-5';
const NOW = Date.parse('2026-12-13T08:00:00Z');
const MIN = 60_000;

function seed(rows) {
  const db = new DatabaseSync(':memory:'); K.listAgents(db);
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
  for (const r of rows) ins.run(r.id, 'S0', 'S0', 'helper', r.name, r.description ?? r.name, r.ticket ?? null, r.model ?? null, 'ended', null, r.started, r.started + 30_000, NOW, null);
  return db;
}
const ag = (id, desc, T, i, model) => ({ id, name: desc, ticket: T, model, started: NOW - 40 * MIN + i * MIN });
const nodeOf = (g, id) => g.nodes.find((n) => n.id === id);
const edgeOf = (g, from, to) => g.edges.find((e) => e.from === from && e.to === to);
const T = 'T-0200';
const flowOf = (rows, extra = {}, chainFlow) => K.buildFlow(seed(rows), { now: NOW, config: { flow: { chainSince: '2026-12-01' } }, chainFlow, tickets: [{ key: T, name: 'x', status: 'in_progress', ...extra }] });

// ---- FLW-T37 ----
test('FLW-T37 loopRole reads rewrite with no round and no module', () => {
  const want = { role: 'rewrite', ticket: 'T-0121', round: null };
  for (const s of ['rewrite T-0121: x', 'rewrite T-0121 r1: x', 'REWRITE t-0121: x', '  rewrite T-0121: W1 x']) assert.deepEqual(C.loopRole(s), want, s);
  assert.equal('module' in C.loopRole('rewrite T-0121: W1 x'), false, 'no module even with W1 after the colon');
  for (const s of ['rewrite T-121: x', 'rewriter T-0001: x', 'rewrite: x']) assert.equal(C.loopRole(s), null, s);
});

// ---- FLW-T38 ----
test('FLW-T38 PRE_STEPS.rewrite is opus medium and the nine-stage tables are untouched', () => {
  assert.equal(Object.keys(CF.ADVANCED).length, 9); assert.equal(Object.keys(CF.MEDIUM).length, 9);
  assert.equal('rewrite' in CF.ADVANCED, false); assert.equal('rewrite' in CF.MEDIUM, false);
  assert.deepEqual(CF.MEDIUM_EFFORT, { build: 'medium', rework: 'medium' });
  assert.deepEqual(CF.PRE_STEPS.rewrite, { model: 'opus', effort: 'medium' });
  for (const f of ['medium', 'advanced']) {
    assert.equal(CF.expectedModel(f, 'rewrite'), 'opus', `${f} model`);
    assert.equal(CF.expectedEffort(f, 'rewrite'), 'medium', `${f} effort`);
    assert.equal(CF.stageModels(f).rewrite, 'opus', `${f} stageModels`);
  }
  assert.deepEqual(CF.modelMismatch({ flow: 'medium', role: 'rewrite', model: 'claude-sonnet-5-5' }), { expected: 'opus', got: 'sonnet' });
  assert.equal(CF.modelMismatch({ flow: 'medium', role: 'rewrite', model: 'claude-opus-5-5' }), null);
});

// ---- FLW-T39 ----
test('FLW-T39 chainEdges: rewrite to plan r1 forward; a recorded hop labels it and never makes a plan r2 edge; a later rewrite has none', () => {
  const rw = { id: 'rw', started: 1, role: 'rewrite', round: null };
  const p1 = { id: 'p1', started: 2, role: 'plan', round: 1 }, c1 = { id: 'c1', started: 3, role: 'check', round: 1 }, p2 = { id: 'p2', started: 4, role: 'plan', round: 2 };
  const plain = C.chainEdges([rw, p1, c1]);
  const e = plain.find((x) => x.from === 'rw' && x.to === 'p1');
  assert.ok(e, 'rewrite -> plan r1'); assert.equal(e.loop, 'forward'); assert.equal('label' in e, false);
  const hop = { round: 1, from: 'rewrite', to: 'plan', verdict: 'brief', note: 'n' };
  const rec = C.chainEdges([rw, p1, c1, p2], [hop]);
  const l = rec.find((x) => x.from === 'rw' && x.to === 'p1');
  assert.equal(l.label, 'brief'); assert.equal(l.note, 'n');
  assert.equal(rec.some((x) => x.from === 'rw' && x.to === 'p2'), false, 'no rewrite -> plan r2');
  const late = C.chainEdges([{ ...p1, started: 1 }, { ...rw, started: 2 }]);
  assert.equal(late.some((x) => x.from === 'rw' || x.to === 'rw'), false, 'a rewrite after the plan has no edge');
});

test('FLW-T39 buildFlow: a rewrite recorded after plan r1 has no out edge to the final slot', () => {
  const g = flowOf([ag('pl', `plan ${T} r1: x`, T, 1, FABLE), ag('rw', `rewrite ${T}: x`, T, 2, OPUS), ag('ck', `check ${T} r1: x`, T, 3, FABLE)]);
  assert.equal(g.edges.some((e) => e.from === 'rw'), false, 'late rewrite draws nothing out');
});

// ---- FLW-T40 ----
test('FLW-T40 no rewrite: graph equals the base fixture', () => {
  const rows = ['a-plan1|plan T-0200 r1: x|claude-fable-5-2|1', 'a-check1|check T-0200 r1: x|claude-fable-5-2|2', 'a-build|build T-0200: W1 x|claude-sonnet-5-5|3',
    'a-test|test T-0200: W1 x|claude-sonnet-5-5|4', 'a-run|run T-0200 r1: W1 x|claude-haiku-4-5|5'].map((s) => s.split('|')).map(([id, d, m, i]) => ag(id, d, T, Number(i), m));
  const tickets = [{ key: T, name: 'x', status: 'in_progress' }, { key: 'T-0201', name: 'no agents', status: 'inbox', createdAt: '2026-12-13T07:00:00Z' }];
  const got = K.buildFlow(seed(rows), { now: NOW, config: { flow: { ...PINS.flow, chainSince: '2026-12-01' } }, tickets });
  assert.deepEqual(JSON.parse(JSON.stringify(got)), JSON.parse(readFileSync(join(HERE, 'fixtures', 't0121-flow-before.json'), 'utf8')));
});

test('FLW-T40 rewrite agent: ticket -> rewrite -> plan r1, colour, mismatch, placeholder', () => {
  const base = [ag('pl', `plan ${T} r1: x`, T, 2, FABLE), ag('ck', `check ${T} r1: x`, T, 3, FABLE)];
  const g = flowOf([ag('rw', `rewrite ${T}: x`, T, 1, OPUS), ...base]);
  assert.ok(edgeOf(g, `ticket:${T}`, 'rw'), 'ticket -> rewrite');
  assert.ok(edgeOf(g, 'rw', 'pl'), 'rewrite -> plan r1');
  assert.equal(edgeOf(g, `ticket:${T}`, 'pl'), undefined, 'no ticket -> plan r1');
  assert.deepEqual(nodeOf(g, 'rw').loop, { role: 'rewrite', round: null });
  assert.equal(nodeOf(g, 'rw').colour, 'green');
  const m = flowOf([ag('rw', `rewrite ${T}: x`, T, 1, SONNET), ...base], {}, { flowAt: () => 'medium' });
  assert.equal(nodeOf(m, 'rw').mismatch?.expected, 'opus');
  const ph = flowOf(base, { promptLoop: [{ round: 1, from: 'rewrite', to: 'plan' }] });
  const n = nodeOf(ph, `stage:${T}:rewrite`);
  assert.ok(n, 'placeholder'); assert.equal(n.kind, 'stage'); assert.equal(n.loop.role, 'rewrite');
  assert.ok(edgeOf(ph, `stage:${T}:rewrite`, 'pl'), 'placeholder -> plan r1');
  assert.ok(edgeOf(ph, `ticket:${T}`, `stage:${T}:rewrite`), 'ticket -> placeholder');
});

// ---- FLW-T45 ----
test('FLW-T45 /flowshapes.js and /flowshapes.css are served on both listeners; index links the css; helpers stay private', async (t) => {
  const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'desk-pass-')), 'passcodes.json')); passcodes.set('owner', 'correct horse battery');
  const start = async (opts) => { const s = createDeskServer(openStore(':memory:', CONFIG), opts); await new Promise((r) => s.listen(0, '127.0.0.1', r)); t.after(() => { s.closeAllConnections(); s.close(); }); return `http://127.0.0.1:${s.address().port}`; };
  const local = await start({}), pub = await start({ publicMode: true, passcodes });
  const login = await fetch(pub + '/login', { method: 'POST', body: JSON.stringify({ user: 'owner', passcode: 'correct horse battery' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const cases = [[local, { 'x-desk-user': 'manager' }], [pub, { cookie }]];
  for (const [base, h] of cases) {
    const js = await fetch(base + '/flowshapes.js', { headers: h }), css = await fetch(base + '/flowshapes.css', { headers: h });
    assert.equal(js.status, 200, base + ' js'); assert.match(js.headers.get('content-type'), /text\/javascript/);
    assert.equal(css.status, 200, base + ' css'); assert.match(css.headers.get('content-type'), /text\/css/);
    for (const p of ['/flowshapes.txt', '/fake-dom.mjs']) assert.notEqual((await fetch(base + p, { headers: h })).status, 200, p);
  }
  assert.match(readFileSync(join(HERE, '..', 'public', 'index.html'), 'utf8'), /href="\/flowshapes\.css"/);
});
