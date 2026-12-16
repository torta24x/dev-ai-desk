// DDN-T34 [sev:med] Dev Desk T-0094 L3 (r14 lead merge): buildFlow hands the ticket's createdAt to chainStages.
// Owner words (rewrite step, 2026-12-13, verbatim): "build the prompt rewrite step first with opus medium ... one of the nodes before the planning ... visible in the graph".
// DDN-T34 config.flow.rewriteSince + chainSince, a ticket created after both with no chain agent yet: the rewrite placeholder stage:<T>:rewrite is drawn;
//         a ticket created before rewriteSince: none. (DDN-T28 covers chainStages; this covers the collector wiring.)
// Seam: buildFlow(db, opts) public nodes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import * as K from '../src/collector.mjs';

const NOW = Date.parse('2026-12-14T12:00:00Z'), T = 'T-0301';
const config = { flow: { chainSince: '2026-12-01', rewriteSince: '2026-12-13' } };
const flow = (createdAt) => { const db = new DatabaseSync(':memory:'); K.listAgents(db);
  // one plain helper of the ticket (no chain role): it puts the ticket in the graph, but gives chainStages no agent to date the chain from
  db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`).run('h1', 'S0', 'S0', 'helper', 'ZZ probe helper', 'ZZ probe helper', T, 'claude-sonnet-5-5', 'active', null, NOW - 60_000, NOW, NOW, null);
  return K.buildFlow(db, { now: NOW, config, tickets: [{ key: T, name: 'ZZ probe', status: 'in_progress', createdAt }] }); };

test('DDN-T34 buildFlow draws the rewrite placeholder for a new ticket with no chain agent (createdAt reaches chainStages)', () => {
  const g = flow('2026-12-14T07:00:00Z');
  const n = g.nodes.find((x) => x.id === `stage:${T}:rewrite`);
  assert.ok(n, 'rewrite placeholder drawn from createdAt');
  assert.equal(flow('2026-12-10T07:00:00Z').nodes.some((x) => x.id === `stage:${T}:rewrite`), false, 'a ticket created before rewriteSince: no rewrite slot');
});
