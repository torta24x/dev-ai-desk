// RUN-T1 [sev:high] Dev Desk T-0094 / T-0132 (R14-T2): a folded run holds one kind of one ticket AND one step role.
// Owner words (2026-12-08, verbatim): "if they're like nodes between the multiple of such inactive nodes, then the above one
// should be collapsed into one, the below should be collapsed into one."
// RUN-T1 builds W1..W5 (W3 running), tests W1 W2 and a run W1 on one ticket: the run card sits in the build column under W5
//        and used to join the builds below W3 ("3 done" with a Haiku agent); the group holds the two builds only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import * as K from '../src/collector.mjs';
import * as F from '../public/flow.js';

const NOW = Date.parse('2026-12-15T08:00:00Z'), MIN = 60_000, T = 'T-9501';

function graph(runName = `run ${T}: W1 ZZ probe run`) {
  const db = new DatabaseSync(':memory:'); K.listAgents(db);
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine, doing, result, blocked)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?,?,?,?)`);
  const rows = [['rw', `rewrite ${T}: ZZ probe brief`, 'opus'], ['p1', `plan ${T} r1: ZZ probe plan`, 'fable'], ['p2', `plan ${T} r2: ZZ probe plan again`, 'opus'],
    ['c1', `check ${T} r1: ZZ probe check`, 'opus'], ['c2', `check ${T} r2: ZZ probe check again`, 'opus'],
    ...[1, 2, 3, 4, 5].map((k) => [`b${k}`, `build ${T}: W${k} ZZ probe build`, 'sonnet']),
    ['t1', `test ${T}: W1 ZZ probe tests`, 'sonnet'], ['t2', `test ${T}: W2 ZZ probe tests`, 'sonnet'], ['r1', runName, 'haiku']];
  ins.run('L', 'S', 'S', 'lead', 'ZZ probe lead', 'ZZ probe lead', T, 'claude-opus-5-5', 'active', null, NOW - 90 * MIN, NOW, NOW, null, null, null, null);
  rows.forEach(([id, name, m], i) => ins.run(id, 'S', 'L', 'helper', name, name, T, `claude-${m}-5`, id === 'b3' ? 'active' : 'ended', null, NOW - 60 * MIN + i * MIN, NOW - 50 * MIN + i * MIN, NOW, null, null, null, null));
  return K.buildFlow(db, { now: NOW, tickets: [{ key: T, name: 'ZZ probe', status: 'in_progress' }], config: {} });
}

test('RUN-T1 a folded run never joins cards of another step role (the run agent stays out of the build group)', () => {
  const { groups } = F.groupRuns(graph());
  const buildDown = groups.find((g) => g.ids.includes('b4'));
  assert.ok(buildDown, 'the builds below the running W3 fold');
  assert.deepEqual([...buildDown.ids].sort(), ['b4', 'b5'], `the group holds the two builds only (got ${buildDown.ids})`);
  assert.ok(!groups.some((g) => g.ids.includes('r1') && g.ids.some((i) => i !== 'r1')), 'the run agent is never in a group with another role');
  for (const g of groups) {
    const roles = new Set(g.ids.map((i) => graph().nodes.find((n) => n.id === i)?.loop?.role));
    assert.equal(roles.size, 1, `group ${g.id} holds one step role (${[...roles]})`);
  }
});

// RUN-T1b a real run step (round 1) next to builds: "build T: W1" twice, then "run T r1: W1"; the run card is never folded into the build group.
test('RUN-T1b a real run step "run T r1: W1" is not folded into the build group', () => {
  const g = graph(`run ${T} r1: W1 ZZ probe run`);
  const run = g.nodes.find((n) => n.id === 'r1');
  assert.equal(run?.loop?.role, 'run', `r1 parses as a run step (got ${JSON.stringify(run?.loop)})`);
  const { groups } = F.groupRuns(g);
  const buildDown = groups.find((x) => x.ids.includes('b4'));
  assert.deepEqual([...buildDown.ids].sort(), ['b4', 'b5'], `the build group holds builds only (got ${buildDown.ids})`);
  assert.ok(!groups.some((x) => x.ids.includes('r1') && x.ids.some((i) => i !== 'r1')), 'the run card shares no group with a build');
});
