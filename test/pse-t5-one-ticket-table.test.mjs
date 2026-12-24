// PSE-T5 [sev:high] Dev Desk T-0237: the tickets are laid out once per round, not once per agent.
// Owner words: none (a session finding: 240 tickets were put in a new table for each of 4,000 agents, 0.1 s in every round).
// §1 500 agents, 240 tickets: one table, and the tickets' keys are read a few times, not 500 times
// §2 every agent gets the ticket the old collector gives, in every order of the list
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { world, user, said, title, ticket, macAgent, macFile, NOW, S, HOUR } from './helpers/pse-fixture.mjs';

const T = NOW - HOUR, N = 500; const id = (i) => `00000000-zzzz-4bbb-8ccc-${String(i).padStart(12, '0')}`;
async function desk(t) {
  const w = await world(t, { empty: true });
  for (let i = 0; i < N; i++) w.write(`-work-p/${id(i)}.jsonl`, [title(i % 4 ? `agent ${i % 250}` : `T-${1000 + i} by key`), user(i % 7 ? 'words' : `see T-${1100 + (i % 200)}`, T, { branch: i % 3 ? `feature/zz-${i % 240}` : 'main' }), said(`m${i}`, T, { branch: i % 3 ? `feature/zz-${i % 240}` : 'main' })], i % 10 ? NOW - HOUR : NOW - S);
  w.tickets = Array.from({ length: 240 }, (_, i) => ticket(`T-${1000 + i}`, [{ agent: `agent ${i}` }, { branch: `feature/zz-${(i * 7) % 240}` }, { agent: `agent ${(i * 3) % 250}`, branch: `feature/zz-${i}` }, { branch: 'main', agent: `agent ${i}` }][i % 4])); return w;
}

test('PSE-T5 §1 one table per round, first and later', async (t) => {
  const w = await desk(t); w.inbox('mac.json', macFile(Array.from({ length: 60 }, (_, i) => macAgent(`q${i}`, { title: `agent ${i}` })))); let reads = 0;
  const boardTickets = w.tickets.map(({ key, ...x }) => Object.defineProperty({ ...x }, 'key', { enumerable: true, get() { reads++; return key; } }));
  for (const label of ['first', 'quiet', 'third']) { reads = 0; await w.collectNew({ boardTickets }); assert.equal(typeof w.nu.lastWork, 'function', 'collector.mjs exports lastWork'); assert.equal(w.nu.lastWork().ticketIndexes, 1, label); assert.ok(reads >= 240 && reads <= 240 * 10, `${label}: ${reads} reads of a key (240 tickets, ${N} agents)`); w.now += 30 * S; }
});

test('PSE-T5 §2 the same ticket for every agent, whatever the order', async (t) => {
  const w = await desk(t); const next = async (label) => { await w.check(label); w.now += 5 * S; }; await next('first'); await next('quiet');
  const linked = () => w.dbs[1].prepare('SELECT count(*) AS n, count(DISTINCT ticket) AS d FROM flow_agent WHERE ticket IS NOT NULL').get(); assert.ok(linked().n > 300 && linked().d > 100, JSON.stringify(linked()));
  w.tickets = [...w.tickets].reverse(); await next('turned round'); w.tickets = [...w.tickets.slice(120), ...w.tickets.slice(0, 120)]; await next('moved'); w.tickets = w.tickets.map((x, i) => (i % 5 ? x : { ...x, agent: `agent ${i}`, branch: null })); await next('48 with another agent'); w.tickets = w.tickets.filter((_, i) => i % 9); await next('some gone');
});
