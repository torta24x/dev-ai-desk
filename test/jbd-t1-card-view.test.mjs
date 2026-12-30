// JBD-T1 [sev:high] Dev Desk T-0396: the Board card says what the ticket is: type, priority, the agent on it, and why it waits.
// Owner words (2026-12-30, verbatim): "For the board, let's take more inspiration from Jira. Right now it is compact, but it is too compact to understand what is happening. So let's take inspiration from design perspective, feature perspective from Jira board and implement it here. When moving a board or task, author should have the animation, should have the details in the card, the way Jira shows it, or have the configuration for it. Don't make it too complicated. Make it slightly more spacious, isolated, so that things are readable. They are not crammed into each other."
// JBD-T1 s1 priorityOf: the nine spellings of the desk. s2 typeOf: the desk's own words, taskType first, then category.
// JBD-T1 s3 view(): the state word of a ticket that stands in another column, the whole blocker words, a guest, a ticket with no name.
// JBD-T1 s4 agentsOf on the answer of the REAL desk: one id once, the ones that are away or not active left out, ids sorted.
// JBD-T1 s5 avatarOf: the ids of the agents while it runs, "You" when it waits, never an id for running 0.
// Planted fault: priorityOf maps `normal` to High.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dom, mk, NOW, iso, SHAPES, TEXT_BLOCK } from './helpers/crd-fixture.mjs';
import { loadDesk, plainOf } from './helpers/jbd-kit.mjs';
import { openDesk } from './helpers/clk-page.mjs';
import { putAgent } from './fixtures/pse/flow-rows.mjs';

const { document } = dom(); const { D, P } = loadDesk({ document });
const need = (...names) => { for (const n of names) assert.equal(typeof D?.[n], 'function', `no function: DeskCard.${n}`); };
const view = (t, o = {}) => { need('view'); return D.view(plainOf(t), { now: NOW, guest: false, column: t.status, agents: new Map(), ...o }); };

test('JBD-T1 s1 priorityOf reads the nine spellings and keeps an unknown word as it is', () => {
  need('priorityOf');
  const want = { normal: 'Medium', high: 'High', P1: 'High', P2: 'Medium', P3: 'Low', low: 'Low', P0: 'Highest', medium: 'Medium', urgent: 'Highest' };
  const levels = new Map();
  for (const [word, label] of Object.entries(want)) { const p = D.priorityOf(word); assert.equal(p.label, label, `${word} reads ${label}`); assert.notEqual(p.level, null, `${word} has a level`); levels.set(label, p.level); }
  assert.equal(new Set(levels.values()).size, 4, 'four labels, four levels');
  for (const [a, b] of [['normal', 'P2'], ['high', 'P1'], ['low', 'P3'], ['urgent', 'P0'], ['normal', 'medium']]) assert.equal(D.priorityOf(a).level, D.priorityOf(b).level, `${a} and ${b} are one level`);
  const odd = D.priorityOf('zz-odd'); assert.equal(odd.level, null, 'no level, so no icon'); assert.equal(odd.label, 'zz-odd', 'the stored word is the label');
  assert.equal(D.priorityOf('normal').stored, 'normal', 'the stored word stays for the tooltip');
});
test('JBD-T1 s2 typeOf: the desk words feature, bug fix, chore and docs; taskType first, then category; a Junior issue has none', () => {
  need('typeOf'); const of = (taskType, category = 'Rooms') => D.typeOf(plainOf(mk({ category }, taskType === undefined ? {} : { taskType })));
  assert.equal(of('feature'), 'feature'); assert.equal(of('bug'), 'bug'); assert.equal(of('bug fix'), 'bug', 'bug fix is a Bug'); assert.equal(of('bugfix'), 'bug'); assert.equal(of('fix'), 'bug'); assert.equal(of('Bug Fix'), 'bug', 'any case');
  assert.equal(of('doc'), 'docs'); assert.equal(of('docs'), 'docs'); assert.equal(of('chore'), 'chore', 'chore is a Chore');
  assert.equal(of(undefined, 'bug fix'), 'bug', 'the category by the same list'); assert.equal(of(undefined, 'Docs'), 'docs'); assert.equal(of(undefined, 'Junior issue'), null, 'a Junior issue has no type');
  assert.equal(of('zz-unknown', 'Rooms'), null); assert.equal(of('zz-unknown', 'chore'), 'chore', 'an unknown taskType falls back to the category'); assert.equal(of('feature', 'bug'), 'feature', 'taskType wins');
  assert.equal(D.typeOf(plainOf(mk({ category: null }))), null, 'nothing at all');
});
test('JBD-T1 s3 view(): the state word of a ticket in another column, the blocker whole, a stuck test loop, no name', () => {
  assert.equal(view(SHAPES.backlog(), { column: 'inbox' }).foreign, 'backlog', 'the 4 backlog tickets keep their word in Inbox');
  assert.ok(!view(SHAPES.backlog(), { column: 'backlog' }).foreign, 'in its own column no word'); assert.ok(!view(mk({ status: 'review' }), { column: 'review' }).foreign, 'no state chip in its own column');
  assert.equal(view(SHAPES.blockedText()).blockTitle, `Blocked: ${TEXT_BLOCK}`, 'the whole text, as the desk says it'); assert.equal(view(SHAPES.blockedText(), { guest: true }).blockTitle, 'Blocked', 'a guest reads only the word');
  const stuck = mk({ status: 'building' }, { expectedSheet: [{ n: 1, expected: 'The shelf is level.' }], testVerdict: { state: 'mismatch', round: 4, sheetRev: 1, stuck: true }, testRuns: [{ round: 4, sheetRev: 1, item: 1, match: 'n', actual: 'tilted', expected: 'The shelf is level.' }] });
  assert.equal(view(stuck).blockTitle, P.tileView(plainOf(stuck), NOW, false).blockTitle, 'the line of tileView, never rebuilt'); assert.match(view(stuck).blockTitle, /^Testing: round 4, /);
  const v = view(mk({ name: null })); assert.equal(v.title ?? '', ''); assert.equal(v.key, 'T-0901', 'the key still shows');
  assert.equal(view(SHAPES.waitingNoWord()).blockTitle ?? '', '', 'waiting is not a blocker'); const q = view(mk({ status: 'building', running: 2 })); assert.equal(q.running, 2);
});
const NAMES = 'CREATE TABLE IF NOT EXISTS flow_name (id TEXT PRIMARY KEY, ticket TEXT NOT NULL, letter TEXT NOT NULL, n INTEGER NOT NULL, role TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE (ticket, letter, n))';
// The answer of the real desk (its flow tables, its names), never a hand-made { graph }.
async function realFlow(t, rows) {
  const d = openDesk(t, { tickets: 2 }); d.db.exec(NAMES); const now = Date.now(); const [a, b] = d.keys;
  for (const r of rows) { const key = r.ticket ?? a; const text = `${r.role} ${key}: made-up job`; putAgent(d.db, { id: r.id, session: r.id, state: r.state ?? 'active', last: now, started: now - 60_000, name: text, description: text, ticket: key });
    d.db.prepare('INSERT INTO flow_name (id, ticket, letter, n, role, at) VALUES (?,?,?,?,?,?)').run(r.id, key, r.letter ?? 'D', r.n, r.role, now); }
  await d.cache.refresh(); return { flow: await d.get('/api/flow'), a, b };
}
test('JBD-T1 s4 agentsOf on the real answer: ids sorted, one agent once, away and ended ones left out', async (t) => {
  need('agentsOf');
  const { flow, a, b } = await realFlow(t, [{ id: 'x2', n: 2, role: 'build' }, { id: 'x1', n: 1, role: 'build' }, { id: 'x3', n: 1, role: 'test', letter: 'T' }, { id: 'x4', n: 3, role: 'build', state: 'ended' }]);
  assert.ok(Array.isArray(flow.nodes) && flow.graph === undefined, 'the answer has nodes at the top, no graph');
  const m = D.agentsOf(plainOf(flow)); assert.equal(Object.prototype.toString.call(m), '[object Map]', 'a Map'); const ids = (k) => [...(m.get(k) ?? [])].map((x) => x.id);
  assert.deepEqual(ids(a), ['D1', 'D2', 'T1'], 'the live ones, sorted');
  assert.ok(!ids(a).includes('D3'), 'an ended agent is no agent at work'); assert.ok(typeof [...m.get(a)][0].name === 'string' && [...m.get(a)][0].name.length > 0, 'a name');
  assert.deepEqual(ids(a), [...ids(a)].sort(), 'ids are sorted'); assert.equal(m.get(b), undefined, 'a ticket with no agent has no entry');
  const two = plainOf(flow); const box = two.nodes.find((n) => n.agentId === 'x1'); two.nodes.push({ ...box, id: 'copy-of-x1' });
  assert.deepEqual([...D.agentsOf(two).get(a)].map((x) => x.id), ids(a), 'one agent in two boxes is counted once');
  const gone = plainOf(flow); gone.nodes.find((n) => n.agentId === 'x2').who.away = true; assert.ok(![...D.agentsOf(gone).get(a)].some((x) => x.id === 'D2'), 'an agent that is away is left out');
  const bare = plainOf(flow); delete bare.nodes.find((n) => n.agentId === 'x1').who; assert.ok(![...D.agentsOf(bare).get(a)].some((x) => x.id === 'D1'), 'no who, no id');
  assert.equal(D.agentsOf({ graph: { nodes: flow.nodes } }).size, 0, 'the old shape of the plan finds nothing'); assert.equal(D.agentsOf(null).size, 0, 'no answer, no entry'); assert.equal(D.agentsOf({}).size, 0);
});
test('JBD-T1 s5 avatarOf: the ids while it runs, You when it waits, never an id for running 0', () => {
  need('avatarOf'); const A = (...ids) => new Map([['T-0901', ids.map((id) => ({ id, name: `${id} agent` }))]]);
  const of = (t, agents, o = {}) => D.avatarOf(plainOf(t), view(t, { agents, ...o }), agents);
  const one = of(mk({ status: 'building', running: 2 }), A('D4')); assert.equal(one.text, 'D4'); assert.equal(one.you, false);
  assert.equal(of(mk({ status: 'building', running: 2 }), A('D4', 'T1')).text, 'D4 +1'); assert.equal(of(mk({ status: 'building', running: 3 }), A('D4', 'D5', 'T1')).text, 'D4 +2');
  assert.equal(of(mk({ status: 'review', running: 0 }), A('D4')), null, 'running 0: never an id, also when the map is old');
  const wait = of(mk({ status: 'waiting_owner', running: 0 }), A('D4')); assert.equal(wait.text, 'You'); assert.equal(wait.you, true);
  assert.equal(of(SHAPES.blockedText(), new Map()).text, 'You', 'blocked'); assert.equal(of(mk({ status: 'building', running: 2 }), new Map()), null, 'running with no id known: no avatar');
  assert.equal(of(mk({ status: 'review' }), new Map()), null);
});
test('JBD-T1 s6 a category or priority such as Constructor, __proto__, toString, a number, a list or null gives no type and no priority icon', () => {
  need('typeOf', 'priorityOf'); const odd = ['Constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', 7, [], ['bug'], null, {}, true];
  for (const w of odd) { assert.equal(D.typeOf(plainOf(mk({ category: w }, { taskType: w }))), null, `type of ${JSON.stringify(w)}`); const p = D.priorityOf(w); assert.equal(p.level, null, `priority ${JSON.stringify(w)} has no level`); assert.equal(typeof p.label, 'string'); }
});
