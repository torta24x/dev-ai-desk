// FLW-T76 [sev:high] Dev Desk T-0172: the Flow graph tags and judges a fable ticket (buildFlow, mismatch, heads).
// Owner words (2026-12-21 21:20, verbatim): "6 hours, everything will be running via Fable only. Every testing, development,
// prompting, everything will be Fable only. ... Again, after 6 hours, we will go back to advanced mode."
// §1 a ticket started in fable is tagged FABLE; its column heads say FABLE.
// §2 Fable rewrite, plan, build, test and run nodes have no mismatch; an Opus node in the window says WANTS FABLE.
// §3 an agent started after the until is judged by advanced (flowAt per agent start, FLW-T30).
// §4 with a real openChainFlow: fable log line with until, flowAt reads advanced after it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as K from '../src/collector.mjs';
import * as CF from '../src/chain-flow.mjs';
import { kindWord, mismatchWord, columnHeads } from '../public/chainflow.js';

const FABLE = 'claude-fable-5-2', OPUS = 'claude-opus-5-5', SONNET = 'claude-sonnet-5-5';
const NOW = Date.parse('2026-12-21T20:00:00Z');
const MIN = 60_000;
function seed(rows) {
  const db = new DatabaseSync(':memory:'); K.listAgents(db);
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
  for (const r of rows) ins.run(r.id, 'S0', 'S0', 'helper', r.name, r.name, r.ticket, r.model, 'ended', null, r.started, r.started + 30_000, NOW, null);
  return db;
}
const ag = (id, desc, T, at, model) => ({ id, name: desc, ticket: T, model, started: at });

function graphWith(flowAt) {
  const S = NOW - 120 * MIN, U = NOW - 20 * MIN;
  const rows = [
    ag('rw', 'rewrite T-0001: a', 'T-0001', S + 1 * MIN, FABLE),
    ag('p1', 'plan T-0001 r1: a', 'T-0001', S + 2 * MIN, FABLE),
    ag('c1', 'check T-0001 r1: a', 'T-0001', S + 3 * MIN, FABLE),
    ag('b1', 'build T-0001: W1 a', 'T-0001', S + 5 * MIN, FABLE),
    ag('t1', 'test T-0001: W1 a', 'T-0001', S + 5 * MIN, FABLE),
    ag('r1', 'run T-0001 r1: W1 a', 'T-0001', S + 8 * MIN, FABLE),
    ag('b2', 'build T-0001: W2 a', 'T-0001', S + 6 * MIN, OPUS),
    ag('b3', 'build T-0001: W3 a', 'T-0001', U + 2 * MIN, OPUS),
    ag('b4', 'build T-0001: W4 a', 'T-0001', U + 3 * MIN, FABLE),
    ag('r2', 'run T-0001 r2: W1 a', 'T-0001', U + 4 * MIN, SONNET),
  ];
  return K.buildFlow(seed(rows), { now: NOW, from: NOW - 4 * 60 * MIN, tickets: [{ key: 'T-0001', name: 'one', status: 'in_progress' }], chainFlow: { flowAt: flowAt(S, U) } });
}
const fakeFlowAt = (S, U) => (ms) => (ms >= S && ms < U ? 'fable' : 'advanced');

test('FLW-T76 §1-§3 fable ticket tag, heads, mismatch inside and after the window', () => {
  const g = graphWith(fakeFlowAt);
  const n = (id) => g.nodes.find((x) => x.id === id);
  const tk = n('ticket:T-0001');
  assert.equal(tk.flow, 'fable');
  assert.equal(kindWord(tk, 'ticket'), 'TICKET · FABLE');
  const h = columnHeads(g);
  assert.equal(h[2.25], 'PROMPT LOOP: PLAN (FABLE)'); assert.equal(h.build, 'BUILD (FABLE)');
  for (const id of ['rw', 'p1', 'c1', 'b1', 't1', 'r1']) assert.equal('mismatch' in n(id), false, `${id} on fable is right`);
  assert.deepEqual(n('b2').mismatch, { expected: 'fable', got: 'opus' });
  assert.equal(mismatchWord(n('b2')), 'WANTS FABLE');
  assert.equal('mismatch' in n('b3'), false, 'opus build after until is right (advanced)');
  assert.deepEqual(n('b4').mismatch, { expected: 'opus', got: 'fable' }, 'fable build after until wants advanced opus');
  assert.equal('mismatch' in n('r2'), false, 'sonnet run after until is right');
  const ph = g.nodes.filter((x) => x.kind === 'stage' && x.ticket === 'T-0001' && !x.id.startsWith('done:') && 'expect' in x);
  assert.ok(ph.length > 0);
  for (const p of ph) assert.equal(p.expect, 'fable', `${p.id} placeholder expects fable`);
});

test('FLW-T76 §4 real openChainFlow: fable window from the log', () => {
  const d = mkdtempSync(join(tmpdir(), 'fab-g-'));
  const file = join(d, 'chain-flow'), logFile = join(d, 'log.jsonl');
  const graph = graphWith((S, U) => {
    writeFileSync(file, 'advanced\n'); utimesSync(file, new Date(NOW), new Date(NOW)); // the file line lands at NOW, so only the until ends the stretch
    writeFileSync(logFile, [{ at: S - 60 * MIN, flow: 'advanced', by: 'file' }, { at: S, flow: 'fable', by: 'owner', until: U / 1000 }].map((e) => JSON.stringify(e)).join('\n') + '\n');
    const cf = CF.openChainFlow({ file, logFile, now: () => NOW });
    assert.equal(cf.flowAt(S + MIN), 'fable'); assert.equal(cf.flowAt(U), 'advanced'); assert.equal(cf.flowAt(S - 1), 'advanced');
    return cf.flowAt;
  });
  const n = (id) => graph.nodes.find((x) => x.id === id);
  assert.equal(n('ticket:T-0001').flow, 'fable');
  assert.equal(n('b2').mismatch.expected, 'fable');
  assert.equal('mismatch' in n('b3'), false);
});
