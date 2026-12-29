// FLW-T80 [sev:high] Dev Desk T-0206: the hours that ran on Fable stay Fable on the graph after fable leaves the switch.
// Owner words (2026-12-22 08:30, verbatim): "Dev Desk flow switch: Fable-only with timer : not needed , insted lets ahev 3 level
// in advance from current advance to 3rd level with fable only and then deploy"
// §1 the live log of 2026-12-22 (13 lines, 2 of them fable) is read whole; flowAt inside, at and after the fable stretches.
// §2 a ticket planned in a fable stretch is tagged FABLE and its Fable agents carry no wrong-model flag.
// §3 the wrong-model flag per level: the T-0102 / T-0103 Sonnet build, a Fable review, an Opus review.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, statSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as K from '../src/collector.mjs';
import * as CF from '../src/chain-flow.mjs';
import { kindWord } from '../public/chainflow.js';

// the real word file of this account (userInfo ignores HOME): bytes, mtime and the until file must not move
const REAL_WORD = join(userInfo().homedir, '.claude', 'hooks', 'chain-flow');
const realState = () => ({ word: existsSync(REAL_WORD) ? readFileSync(REAL_WORD, 'utf8') : null, mtime: existsSync(REAL_WORD) ? statSync(REAL_WORD).mtimeMs : null, until: existsSync(REAL_WORD + '-until') });
const REAL_BEFORE = realState();

// copied from the live data/chain-flow-log.jsonl on 2026-12-22 14:13 IST
const LIVE = [
  { at: 1797092752000, flow: 'medium', by: 'owner 12-12' },
  { at: 1797830512736.4875, flow: 'advanced', by: 'file' },
  { at: 1797868211687.531, flow: 'fable', by: 'file', until: 1797889811 },
  { at: 1797869038155.114, flow: 'advanced', by: 'file' },
  { at: 1797869511047, flow: 'medium', by: 'owner' },
  { at: 1797870553000, flow: 'fable', by: 'mac lead: owner 12-21 fable 6h, undo of 21:41:51 medium' },
  { at: 1797876219414, flow: 'advanced', by: 'owner' },
  { at: 1797879011904.1067, flow: 'medium', by: 'file' },
  { at: 1797879223027.445, flow: 'advanced', by: 'file' },
  { at: 1797879296627.211, flow: 'medium', by: 'file' },
  { at: 1797880125411, flow: 'advanced', by: 'owner' },
  { at: 1797904762203, flow: 'medium', by: 'owner' },
  { at: 1797904763596, flow: 'advanced', by: 'owner' },
];
const NOW = 1797930000000, MIN = 60_000;
const FABLE = 'claude-fable-5-2', OPUS = 'claude-opus-5-5', SONNET = 'claude-sonnet-5-5';
function open(t, entries = LIVE) {
  const d = mkdtempSync(join(tmpdir(), 'flw80-')); t.after(() => rmSync(d, { recursive: true, force: true }));
  const file = join(d, 'chain-flow'), logFile = join(d, 'log.jsonl');
  writeFileSync(file, 'advanced\n'); utimesSync(file, new Date(NOW), new Date(NOW));
  writeFileSync(logFile, entries.map((e) => JSON.stringify(e)).join('\n') + '\n');
  return { cf: CF.openChainFlow({ file, logFile, now: () => NOW }), logFile };
}

test('FLW-T80 §1 the live log is read whole and never rewritten; flowAt keeps both fable stretches', (t) => {
  const { cf, logFile } = open(t); const before = readFileSync(logFile, 'utf8');
  assert.equal(cf.log().length, 13); assert.equal(cf.log().filter((e) => e.flow === 'fable').length, 2);
  assert.equal(cf.flowAt(1797868211687), 'advanced', 'just before line 3');
  assert.equal(cf.flowAt(1797868600000), 'fable', 'inside line 3'); assert.equal(cf.flowAt(1797869100000), 'advanced', 'line 4 ended it early');
  assert.equal(cf.flowAt(1797870553000), 'fable', 'line 6 starts'); assert.equal(cf.flowAt(1797876219413), 'fable', 'line 6 has no until: it runs to line 7');
  assert.equal(cf.flowAt(1797876219414), 'advanced', 'line 7'); assert.equal(cf.flowAt(1797889811000), 'advanced');
  assert.equal(readFileSync(logFile, 'utf8'), before);
  const cut = open(t, LIVE.slice(0, 3)).cf; // line 3 with nothing after it: only its own until ends it
  assert.equal(cut.flowAt(1797889811000 - 1), 'fable'); assert.equal(cut.flowAt(1797889811000), 'advanced', 'at its until');
});

test('FLW-T80 §2 a ticket planned in the line 6 stretch stays FABLE with no false flag', (t) => {
  const { cf } = open(t); const S = 1797870553000, E = 1797876219414;
  const db = new DatabaseSync(':memory:'); K.listAgents(db); t.after(() => db.close());
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
  const add = (id, name, model, at) => ins.run(id, 'S0', 'S0', 'helper', name, name, 'T-0001', model, 'ended', null, at, at + 30_000, NOW, null);
  add('rw', 'rewrite T-0001: a', FABLE, S + MIN); add('p1', 'plan T-0001 r1: a', FABLE, S + 2 * MIN); add('c1', 'check T-0001 r1: a', FABLE, S + 3 * MIN);
  add('b1', 'build T-0001: W1 a', FABLE, S + 4 * MIN); add('r1', 'run T-0001 r1: W1 a', FABLE, S + 5 * MIN);
  add('b2', 'build T-0001: W2 a', OPUS, S + 6 * MIN); add('b3', 'build T-0001: W3 a', OPUS, E + MIN);
  const g = K.buildFlow(db, { now: NOW, from: S - 60 * MIN, tickets: [{ key: 'T-0001', name: 'one', status: 'in_progress' }], chainFlow: { flowAt: cf.flowAt } });
  const n = (id) => g.nodes.find((x) => x.id === id);
  assert.equal(n('ticket:T-0001').flow, 'fable'); assert.equal(kindWord(n('ticket:T-0001'), 'ticket'), 'TICKET \u00b7 FABLE');
  for (const id of ['rw', 'p1', 'c1', 'b1', 'r1']) assert.equal('mismatch' in n(id), false, `${id} on Fable is right`);
  assert.deepEqual(n('b2').mismatch, { expected: 'fable', got: 'opus' }); assert.equal('mismatch' in n('b3'), false, 'Opus after line 7 is right');
});

test('FLW-T80 §3 the wrong-model flag follows the level', () => {
  const flag = (flow, role, model, ticket = 'T-0001') => CF.modelMismatch({ flow, role, round: 1, model, ticket });
  for (const key of ['T-0102', 'T-0103']) {
    assert.equal(flag('advanced', 'build', SONNET, key), null); assert.equal(flag('advanced2', 'build', SONNET, key), null, `${key} at level 2`);
    assert.deepEqual(flag('advanced3', 'build', SONNET, key), { expected: 'fable', got: 'sonnet' }, `${key} at level 3`);
    assert.deepEqual(flag('fable', 'build', SONNET, key), { expected: 'fable', got: 'sonnet' });
  }
  assert.deepEqual(flag('advanced2', 'build', SONNET), { expected: 'opus', got: 'sonnet' }, 'other tickets get no exception');
  assert.deepEqual(flag('advanced2', 'rework', SONNET, 'T-0103'), { expected: 'opus', got: 'sonnet' }, 'build only'); assert.equal(flag('advanced2', 'test', SONNET, 'T-0103'), null); // Δ 2026-12-29 (T-0390, owner: "use more of Sonnet and Haiku, especially for testing")
  for (const role of ['review', 'final', 'context']) {
    assert.deepEqual(flag('advanced', role, FABLE), { expected: 'opus', got: 'fable' }, role);
    assert.equal(flag('advanced2', role, FABLE), null, role); assert.deepEqual(flag('advanced2', role, OPUS), { expected: 'fable', got: 'opus' }, role);
  }
});

test('FLW-T80 last: the real ~/.claude/hooks/chain-flow is untouched and no chain-flow-until appeared', () => {
  assert.deepEqual(realState(), REAL_BEFORE);
});
