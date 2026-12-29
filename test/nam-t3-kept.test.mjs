// NAM-T3 [sev:high] Dev Desk T-0389 (D13): a name is kept for good. Nobody moves; a number is never given twice.
// Owner words (12-29, verbatim): "In the whole graph system where we're doing the agents definition, let's have them named. So a reviewer will
// have its own name, right? But have an initial. So R is for review, D for development, T is for testing, something of that sort,
// and have a generic name to them, agent, so that it is very clearly understandable."
// Plan section 3.4, one test for each row of its table, with the real collect(); flow_name is never updated and never deleted from.
// NAM-T3 s1 late agent with an older start · s2 resumed, started again · s3 ended, out of window, transcript gone, folder out of the board's repos
// NAM-T3 s4 a restart of the desk · s5 flow_agent row deleted · s6 words later name another role · s7 a ticket the board learns later
// NAM-T3 s8 two rounds at once on one handle · s9 a quiet round writes nothing; no UPDATE, no DELETE, no DO UPDATE on flow_name, ever
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world } from './helpers/pse-fixture.mjs';
import { tree, needNames, namesOf, tableRows, sameNames, spy, mac, macFile, hasTable, NOW, EXPECT } from './helpers/nam-kit.mjs';
import { plant, plantOne, T0, LEAD, ROWS, board } from './fixtures/nam/tree.mjs';
import { ticket } from './helpers/pse-fixture.mjs';

const MOD = 'claude-sonnet-zz';
test('NAM-T3 s1 a late agent with an older start (another machine) gets the next free number, and nobody moves', async (t) => {
  const w = await tree(t); needNames(w);
  w.inbox('late.json', macFile([mac('mlate', 'build T-0108: W10 comes late', T0 + 15_000)]), w.now); await w.collectNew();
  const late = [...w.nu.listNames(w.dbs[1])].find(([id]) => id.endsWith('mlate'));
  assert.ok(late, 'the late agent is named'); assert.equal(`${late[1].letter}${late[1].n}`, 'D11', 'older start, but the next number');
  sameNames(w, EXPECT, 'nobody moves:');
});

test('NAM-T3 s2 resumed (same id) keeps its name; started again (new id, same words) takes the next number', async (t) => {
  const w = await tree(t, { live: [] }); needNames(w);
  plantOne(w, 'zb5', 'build T-0108: W2 amend', 10_030, MOD, true); w.add(`-work-nam/${LEAD}/subagents/agent-zb5.jsonl`, [], w.now - 2_000); await w.collectNew();
  assert.equal(namesOf(w).get('zb5'), 'D2', 'the same id, active again: the same name');
  plantOne(w, 'zz-again', 'build T-0108: W2 amend', 200_000, MOD, false); await w.collectNew();
  assert.equal(namesOf(w).get('zz-again'), 'D11', 'a new id with the same words is another agent');
  plantOne(w, 'zz-again2', 'build T-0108: W2 amend', 200_000, MOD, false); await w.collectNew();
  assert.equal(namesOf(w).get('zz-again2'), 'D12', 'same words twice = two numbers');
  sameNames(w, EXPECT);
});

test('NAM-T3 s3 ended, out of the window, transcript gone, folder no longer one of the repos: the same names', async (t) => {
  const w = await tree(t); needNames(w); const before = JSON.stringify(tableRows(w.dbs[1]));
  w.now += 3 * 60 * 60 * 1000; await w.collectNew(); assert.equal(JSON.stringify(tableRows(w.dbs[1])), before, 'much later, all ended');
  w.gone(`-work-nam/${LEAD}/subagents`); await w.collectNew();
  assert.equal(JSON.stringify(tableRows(w.dbs[1])), before, 'transcripts gone');
  w.repos = ['/somewhere/else']; await w.collectNew(); // rows of /work/nam leave flow_agent
  assert.equal(w.dbs[1].prepare("SELECT count(*) AS c FROM flow_agent WHERE cwd LIKE '/work/nam%'").get().c, 0, 'the fixture really loses the agent rows');
  assert.equal(JSON.stringify(tableRows(w.dbs[1])), before, 'the agent rows are gone and the names stay');
  assert.equal(w.nu.listNames(w.dbs[1]).size, Object.keys(EXPECT).length);
});

test('NAM-T3 s4 a restart of the desk: the same names, and new agents go on from there', async (t) => {
  const w = await tree(t, { onDisk: true }); needNames(w); const before = JSON.stringify(tableRows(w.dbs[1]));
  await w.restart(); assert.equal(JSON.stringify(tableRows(w.dbs[1])), before, 'the table is on the disk');
  await w.collectNew(); assert.equal(JSON.stringify(tableRows(w.dbs[1])), before, 'a round of a new collector changes nothing');
  plantOne(w, 'zz-after', 'review T-0108: after the restart', 300_000, MOD); await w.collectNew();
  assert.equal(namesOf(w).get('zz-after'), 'R5');
});

test('NAM-T3 s5 a deleted flow_agent row: its number stays taken; the same id back has its old name', async (t) => {
  const w = await tree(t); needNames(w);
  w.dbs[1].prepare("DELETE FROM flow_agent WHERE id = 'zb1'").run(); w.gone(`-work-nam/${LEAD}/subagents/agent-zb1.jsonl`);
  plantOne(w, 'zz-new', 'build T-0108: W3 again', 250_000, MOD); await w.collectNew();
  assert.equal(namesOf(w).get('zz-new'), 'D11', 'D3 is not given again');
  assert.equal(namesOf(w).get('zb1'), 'D3', 'the row of the deleted agent stays');
  plantOne(w, 'zb1', 'build T-0108: W3 made-up page', 10_060, MOD); await w.collectNew();
  assert.equal(w.row('zb1')?.id, 'zb1', 'the agent is back'); assert.equal(namesOf(w).get('zb1'), 'D3', 'the same id, its old name');
});

test('NAM-T3 s6 words that later name another role: the row stays; the number is not reused', async (t) => {
  const w = await tree(t); needNames(w);
  plantOne(w, 'zb5', 'review T-0108: the words moved to another role', 10_030, MOD); await w.collectNew();
  assert.equal(namesOf(w).get('zb5'), 'D2', 'the stored name stays');
  plantOne(w, 'zz-next', 'build T-0108: W2 amend again', 260_000, MOD); await w.collectNew();
  assert.equal(namesOf(w).get('zz-next'), 'D11');
  assert.equal(namesOf(w).get('zb5'), 'D2');
});

test('NAM-T3 s7 a ticket the board does not know has no name until a round knows it; then the next number', async (t) => {
  const w = await tree(t); needNames(w); assert.equal(namesOf(w).has('zo5'), false, 'T-0999 is not on the board');
  w.tickets = [...board(), ticket('T-0999', { name: 'made-up late ticket' })]; await w.collectNew();
  assert.equal(namesOf(w).get('zo5'), 'D1', 'now D1 of T-0999');
  assert.equal(w.nu.listNames(w.dbs[1]).get('zo5').ticket, 'T-0999');
  sameNames(w, EXPECT);
});

test('NAM-T3 s8 two rounds at once on one handle: no throw, no number twice', async (t) => {
  const w = await world(t, { empty: true }); plant(w);
  const both = await Promise.allSettled([w.collectNew(), w.collectNew()]);
  for (const r of both) assert.equal(r.status, 'fulfilled', `a round: ${r.reason?.message}`);
  needNames(w);
  const rows = tableRows(w.dbs[1]); assert.equal(rows.length, Object.keys(EXPECT).length, 'every agent once');
  const seen = new Set(); for (const r of rows) { const k = `${r.ticket} ${r.letter} ${r.n}`; assert.equal(seen.has(k), false, `${k} twice`); seen.add(k); }
  for (const [id, name] of Object.entries(EXPECT)) assert.equal(namesOf(w).get(id), name, id);
});

test('NAM-T3 s9 a quiet round writes nothing; flow_name gets only inserts that never update', async (t) => {
  const w = await world(t, { empty: true }); plant(w); const s = spy(w.dbs[1]);
  await w.collectNew({ db: s.db }); needNames(w);
  const first = s.writesToNames(); assert.ok(first.length > 0, 'the first round wrote names');
  assert.ok(first.every((q) => /^\s*INSERT\b/i.test(q)), 'only INSERT');
  assert.ok(first.every((q) => !/\bDO\s+UPDATE\b/i.test(q)), 'no ON CONFLICT DO UPDATE: a name is never rewritten');
  s.log.length = 0; w.now += 30_000; await w.collectNew({ db: s.db });
  assert.deepEqual(s.writesToNames(), [], 'a quiet round: no write to flow_name');
  // a long run with everything that can happen to an agent: ends, goes, comes back, another folder
  const before = JSON.stringify(tableRows(w.dbs[1]));
  w.now += 3 * 3_600_000; await w.collectNew({ db: s.db }); w.gone(`-work-nam/${LEAD}/subagents`); await w.collectNew({ db: s.db }); w.repos = ['/else']; await w.collectNew({ db: s.db });
  assert.deepEqual(s.writesToNames().filter((q) => !/^\s*INSERT\b/i.test(q) || /DO\s+UPDATE/i.test(q)), [], 'never an UPDATE or a DELETE on flow_name');
  assert.equal(JSON.stringify(tableRows(w.dbs[1])), before);
  assert.ok(hasTable(w.dbs[1])); void ROWS; void NOW;
});
