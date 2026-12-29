// TSL-T8 [sev:high] Dev Desk T-0391: the graph's test stage learns the verdict; a stuck ticket is counted as needing the owner.
// Owner words (2026-12-29, verbatim): "If they match of what is expected as an output, we close saying the testing has been successful.
// If not, then we continue iterating until the expected output has been matched in that case."
// DESK PART (this file now; the page part testingWord / s-done / closed look joins it when the page is built, see the report):
// TSL-T8 s1 the Flow answer: `testing` {state, round, matched, of} only on the test and run placeholders of its ticket and on the newest run card;
//   no sheet = no key anywhere; stage states, labels, edges, ids are as before (mutant: `testing` put on every card of the ticket).
// TSL-T8 s2 (R1, mutant: the stored verdict is trusted) a typed or stale "matched" is sent as open; a verdict or runs of another form count as none.
// TSL-T8 s3 (R4) a stuck open ticket is in ids.needYou and its count; matched, closed, below round 4 and no sheet are not; a hand blocker still counts.
// TSL-T8 s4 buildFlow alone: the hunk puts `testing` on the placeholders (also per module) and the newest run card of the ticket it is given, not on others.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { rig as bmvRig, serve, MIN } from './fixtures/bmv/desk.mjs';
import { createDeskServer } from '../src/server.mjs';
import { buildFlow, listAgents } from '../src/collector.mjs';
import { SHEET } from './helpers/tsl-fixture.mjs';

const FLOW = { chainSince: '2026-12-04', rewriteSince: '2026-12-13', moduleSince: '2026-12-05T09:00:00Z', refreshMs: 30000, finalReviews: ['code-review'], colours: {}, contextWindow: 200000, activeMs: 90000 };
const CONFIG = { flow: FLOW };

// A desk with a real store and the collector's agent table; tickets get a plan, build, test and two run agents (r2 started later).
async function desk(t, n = 1) {
  const g = await bmvRig(t, { config: CONFIG }); const keys = [];
  for (let i = 0; i < n; i++) {
    const key = g.ticket(); keys.push(key);
    g.agent(`plan ${key} r1: x`, { model: 'claude-opus-5-5' }); g.agent(`build ${key}: W1`); g.agent(`test ${key}: t`);
    g.agent(`run ${key} r1: first`, { state: 'ended', started: Date.now() - 20 * MIN }); g.agent(`run ${key} r2: second`, { state: 'ended', started: Date.now() - 5 * MIN });
  }
  const base = await serve(t, createDeskServer(g.store, { flow: { db: g.db, config: g.cfg, status: () => ({}) } }));
  g.flow = async () => { const r = await fetch(base + '/api/flow?window=48h', { headers: { 'x-desk-user': 'pat' } }); assert.equal(r.status, 200); return r.json(); };
  return g;
}
// The sheet and the rows of the example, written by the real path as an agent; the picture files sit in a temp folder.
const withLoop = async (t, n = 1) => {
  const g = await desk(t, n); const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'tsl8-')); t.after(() => rmSync(dir, { recursive: true, force: true })); mkdirSync(join(dir, 'p'));
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
  for (let r = 1; r <= 8; r++) for (let i = 1; i <= 3; i++) writeFileSync(join(dir, 'p', `r${r}-${i}.png`), png);
  g.sheetOn = (key, list = SHEET) => g.store.update(key, { sheetBase: g.store.get(key).fields.testVerdict?.sheetRev ?? 0, fields: { expectedSheet: list } }, 'manager');
  g.round = (key, round, matches) => { const rev = g.store.get(key).fields.testVerdict?.sheetRev; assert.ok(rev, `${key} holds a testVerdict made by the desk`);
    g.store.update(key, { addRuns: Object.entries(matches).map(([item, match]) => ({ round, item: Number(item), sheetRev: rev, actual: `r${round} line ${item} seen`, match, shot: join(dir, 'p', `r${round}-${item}.png`) })) }, 'manager'); };
  g.sql = (fn) => { const db = new DatabaseSync(g.dir + '/desk.sqlite'); try { return fn(db); } finally { db.close(); } };
  return g;
};
const testingOf = (b) => Object.fromEntries(b.nodes.filter((n) => 'testing' in n).map((n) => [n.id, n.testing]));
const strip = (b) => JSON.parse(JSON.stringify({ nodes: b.nodes.map(({ testing: _t, ...n }) => n), edges: b.edges }));

test('TSL-T8 s1 no sheet: no node has a `testing` key', async (t) => {
  const g = await withLoop(t); const b = await g.flow();
  assert.deepEqual(testingOf(b), {}); assert.ok(b.nodes.some((n) => n.kind === 'stage'), 'the graph is drawn');
});

test('TSL-T8 s1 (mutant: testing on every card of the ticket) matched: `testing` on the test and run placeholders and the newest run card only; the rest of the answer is unchanged', async (t) => {
  const g = await withLoop(t); const [key] = [g.store.list()[0].key]; const before = strip(await g.flow());
  g.sheetOn(key); g.round(key, 1, { 1: 'y', 2: 'n', 3: 'y' });
  const mid = await g.flow(); assert.deepEqual(Object.values(testingOf(mid)).map((x) => x.state), ['mismatch', 'mismatch', 'mismatch']);
  g.round(key, 2, { 1: 'y', 2: 'y', 3: 'y' });
  const b = await g.flow(); const got = testingOf(b); const want = { state: 'matched', round: 2, matched: 3, of: 3 };
  assert.deepEqual(Object.keys(got).sort(), [`run-${key}-r2-second`, `stage:${key}:run:W1`, `stage:${key}:test:W1`].sort(), 'test and run placeholders, and the newest run agent');
  for (const v of Object.values(got)) assert.deepEqual(v, want);
  assert.deepEqual(strip(b), before, 'stage state, labels, edges and ids are those of a ticket with no sheet');
  for (const n of b.nodes.filter((x) => x.kind === 'stage' && ['review', 'final', 'check', 'rewrite', 'done'].includes(x.role))) assert.equal('testing' in n, false, `${n.id} is not a test or run stage`);
  assert.equal('testing' in b.nodes.find((n) => n.id === `test-${key}-t`), false, 'the test agent card holds none');
  assert.equal('testing' in b.nodes.find((n) => n.id === `run-${key}-r1-first`), false, 'an older run card holds none');
  assert.equal('testing' in b.nodes.find((n) => n.id === `plan-${key}-r1-x`), false);
});

test('TSL-T8 s1 each ticket carries its own `testing`; a ticket with no sheet beside one with a sheet holds none', async (t) => {
  const g = await withLoop(t, 2); const [a, b2] = g.store.list().map((x) => x.key);
  g.sheetOn(a); g.round(a, 1, { 1: 'y', 2: 'y', 3: 'n' }); const out = await g.flow(); const got = testingOf(out);
  assert.ok(Object.keys(got).length > 0 && Object.keys(got).every((id) => id.includes(a)), 'only ticket A'); assert.equal(Object.keys(got).some((id) => id.includes(b2)), false);
  for (const v of Object.values(got)) assert.deepEqual(v, { state: 'mismatch', round: 1, matched: 2, of: 3 });
});

test('TSL-T8 s2 (R1) a typed "matched" that does not add up is sent as open, in the same shape', async (t) => {
  const g = await withLoop(t); const key = g.store.list()[0].key; g.sheetOn(key); g.round(key, 1, { 1: 'y', 2: 'n', 3: 'y' });
  let turn = 0; const set = (fn) => g.sql((db) => { const row = db.prepare('SELECT fields FROM tickets WHERE id=1').get(); const f = JSON.parse(row.fields); fn(f); db.prepare('UPDATE tickets SET fields=?, updated_at=? WHERE id=1').run(JSON.stringify(f), `2099-01-01T00:00:00.${String(++turn).padStart(3, '0')}Z`); }); // a new stamp, as each write of the desk has: store.kept() reads by it (T-0237)
  set((f) => { f.testVerdict = { ...f.testVerdict, state: 'matched', matched: 3 }; }); // the stored verdict says matched, a row says n
  for (const v of Object.values(testingOf(await g.flow()))) assert.equal(v.state, 'open', 'a verdict that does not add up reads open');
  set((f) => { f.testVerdict = { ...f.testVerdict, state: 'matched', round: 5, matched: 3 }; });
  for (const v of Object.values(testingOf(await g.flow()))) assert.equal(v.state, 'open', 'a matched verdict of a round with no rows');
  set((f) => { f.testRuns = f.testRuns.map((r) => ({ ...r, match: 'y' })); f.testVerdict = { ...f.testVerdict, state: 'matched', round: 1, matched: 3 }; }); // rows say y with a picture each
  for (const v of Object.values(testingOf(await g.flow()))) assert.equal(v.state, 'matched', 'a verdict that adds up reads matched');
  set((f) => { f.expectedSheet[1] = { n: 2, expected: 'Reworded behind the desk back' }; }); // the sheet of now differs from the rows' text
  for (const v of Object.values(testingOf(await g.flow()))) assert.equal(v.state, 'open', 'a reworded line with old rows and the old revision');
  set((f) => { f.testRuns = 'not a list'; });
  assert.deepEqual(testingOf(await g.flow()), {}, 'runs of another form count as none');
  set((f) => { f.testRuns = []; delete f.testVerdict; });
  assert.deepEqual(testingOf(await g.flow()), {}, 'a sheet with no verdict counts as none');
});

test('TSL-T8 s3 (R4) a stuck open ticket is in the need-you list and its count; matched, closed, below round 4 and no sheet are not', async (t) => {
  const g = await withLoop(t, 5); const [stuck, low, matched, closed, plain] = g.store.list().map((x) => x.key);
  const needs = async () => { const b = await g.flow(); return [b.summary.ids.needYou, b.summary.needYou]; };
  const base = await needs(); assert.deepEqual(base, [[], 0], 'nothing needs the owner at first');
  const failRounds = (key, to) => { g.sheetOn(key, SHEET.slice(0, 1)); for (let r = 1; r <= to; r++) g.round(key, r, { 1: 'n' }); };
  failRounds(low, 3); assert.deepEqual(await needs(), base, 'round 3 with an n does not ask');
  failRounds(stuck, 4); assert.deepEqual(await needs(), [[stuck], 1], 'round 4 with an n: needs you');
  failRounds(matched, 4); g.round(matched, 5, { 1: 'y' }); assert.deepEqual(await needs(), [[stuck], 1], 'a full match takes it off');
  failRounds(closed, 4); assert.deepEqual((await needs())[0].sort(), [closed, stuck].sort()); g.store.move(closed, 'duplicate', 'manager', { duplicateOf: plain });
  assert.deepEqual(await needs(), [[stuck], 1], 'a closed ticket is not counted');
  g.store.update(plain, { fields: { blocker: { what: 'waiting for a key' } } }, 'manager'); assert.deepEqual((await needs())[0].sort(), [plain, stuck].sort(), 'a hand blocker still counts');
  g.store.update(plain, { fields: { blocker: null } }, 'manager'); g.round(stuck, 5, { 1: 'n' }); assert.deepEqual(await needs(), [[stuck], 1], 'a ticket in the list once, not twice');
});

test('TSL-T8 s3 (R4) a sheet taken to a full match by a later round clears the need; a reword after a match does not bring it back', async (t) => {
  const g = await withLoop(t); const key = g.store.list()[0].key; const one = [{ n: 1, expected: 'Only line of the lamp list sheet' }];
  g.sheetOn(key, one); for (let r = 1; r <= 4; r++) g.round(key, r, { 1: 'n' });
  assert.deepEqual((await g.flow()).summary.ids.needYou, [key]);
  g.round(key, 5, { 1: 'y' }); assert.deepEqual((await g.flow()).summary.ids.needYou, []);
  g.sheetOn(key, [{ n: 1, expected: 'Only line of the lamp list sheet, said again' }]); assert.deepEqual((await g.flow()).summary.ids.needYou, [], 'the reword after the match: no false ask');
});

test('TSL-T8 s4 buildFlow alone: `testing` of the ticket goes on the placeholders (per module too) and the newest run card, nothing else', async () => {
  const db = new DatabaseSync(':memory:'); listAgents(db); const NOW = Date.now();
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
  const add = (name, ticket, started) => ins.run(name.replace(/\W+/g, '-'), 'S0', 'S0', 'helper', name, name, ticket, 'claude-sonnet-5-5', 'ended', null, started, started + 30_000, NOW, null);
  add('build T-0801: W1', 'T-0801', NOW - 50 * MIN); add('test T-0801: W1', 'T-0801', NOW - 40 * MIN); add('run T-0801 r1: a', 'T-0801', NOW - 30 * MIN); add('run T-0801 r2: b', 'T-0801', NOW - 10 * MIN);
  add('build T-0802: W1', 'T-0802', NOW - 50 * MIN); add('run T-0802 r1: a', 'T-0802', NOW - 30 * MIN); add('build T-0803: W1', 'T-0803', NOW - 50 * MIN);
  const tk = (key, more = {}) => ({ key, agent: null, branch: null, repo: null, name: key, ownerWords: key, status: 'building', blocker: false, promptLoop: null, createdAt: '2026-12-10T09:00:00Z', chainSkips: null, chainFlow: null, ...more });
  const testing = { state: 'mismatch', round: 1, matched: 2, of: 3 };
  const g = buildFlow(db, { config: { flow: FLOW }, now: NOW, from: NOW - 48 * 60 * MIN, tickets: [tk('T-0801', { testing }), tk('T-0802'), tk('T-0803', { testing })] });
  const got = Object.fromEntries(g.nodes.filter((n) => 'testing' in n).map((n) => [n.id, n.testing]));
  assert.ok(Object.keys(got).every((id) => /0801|0803/.test(id)), 'T-0802 has none'); assert.deepEqual(Object.values(got).every((v) => JSON.stringify(v) === JSON.stringify(testing)), true);
  assert.ok(got['run-T-0801-r2-b'], 'the newest run card'); assert.equal(got['run-T-0801-r1-a'], undefined, 'not an older one'); assert.equal(got['test-T-0801-W1'], undefined, 'not the test card');
  assert.ok(got['stage:T-0801:run:W1'], 'the run placeholder of T-0801 (its test stage has a real agent)');
  assert.ok(Object.keys(got).some((id) => id.startsWith('stage:T-0803:test')) && Object.keys(got).some((id) => id.startsWith('stage:T-0803:run')), 'both placeholders of a ticket with neither agent');
  assert.deepEqual(Object.keys(got).filter((id) => id.includes('0803') && !id.startsWith('stage:')), [], 'no agent card of T-0803 holds it: it has no run agent');
  for (const id of Object.keys(got).filter((id) => id.startsWith('stage:'))) assert.match(id, /:(test|run)(:|$)/, `${id} is a test or run stage`);
  const plainFlow = buildFlow(db, { config: { flow: FLOW }, now: NOW, from: NOW - 48 * 60 * MIN, tickets: [tk('T-0801'), tk('T-0802'), tk('T-0803')] });
  assert.deepEqual(JSON.parse(JSON.stringify(g.nodes.map(({ testing: _t, ...n }) => n))), JSON.parse(JSON.stringify(plainFlow.nodes)), 'stage states are not changed by it');
  assert.deepEqual(g.edges, plainFlow.edges);
});

// ---- PAGE PART (T-0391, test writer B): public/flow.js draws the verdict that the desk part above sends ----
// TSL-T8 s5 testingWord: matched "TESTING SUCCESSFUL 3 OF 3", mismatch "ROUND 1: 2 OF 3 MATCH", open or none null.
// TSL-T8 s6 (mutant: `testing` read on every card) a matched ticket: the test and run placeholders read s-done, with the words, and the aria reading says "all lines match" (R11); the agent card says the word.
// TSL-T8 s7 a mismatch: the round words on the run placeholder, the stage stays pending. s8 a reworded sheet (state open): drawn as before, not closed. s9 edges at a matched stage node are neither pend nor skip.
// TSL-T8 s10 (mutant: testing missing from sig) a card is drawn again when only its verdict changed. s11 quietKind: a matched stage is done, a mismatch stays planned.
import * as FP from '../public/flow.js';
import { makeDocument } from './fake-dom.mjs';

const pageGraph = (testing) => {
  const db = new DatabaseSync(':memory:'); listAgents(db); const NOW = Date.parse('2026-12-29T12:00:00Z'); // fixed: two graphs built a millisecond apart could differ in a time-based class (the one s9 failure Writer B saw, not seen again in 20 runs)
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
  const add = (name, ticket, started) => ins.run(name.replace(/\W+/g, '-'), 'S0', 'S0', 'helper', name, name, ticket, 'claude-sonnet-5-5', 'ended', null, started, started + 30_000, NOW, null);
  add('build T-0801: W1', 'T-0801', NOW - 50 * MIN); add('run T-0801 r1: a', 'T-0801', NOW - 30 * MIN); add('run T-0801 r2: b', 'T-0801', NOW - 10 * MIN); add('build T-0803: W1', 'T-0803', NOW - 50 * MIN);
  const tk = (key, more = {}) => ({ key, agent: null, branch: null, repo: null, name: key, ownerWords: key, status: 'building', blocker: false, promptLoop: null, createdAt: '2026-12-10T09:00:00Z', chainSkips: null, chainFlow: null, ...more });
  return buildFlow(db, { config: { flow: FLOW }, now: NOW, from: NOW - 48 * 60 * MIN, tickets: [tk('T-0801', testing ? { testing } : {}), tk('T-0803', testing ? { testing } : {})] });
};
const MATCHED = { state: 'matched', round: 2, matched: 3, of: 3 }, MISMATCH = { state: 'mismatch', round: 1, matched: 2, of: 3 }, OPEN = { state: 'open', round: 2, matched: 0, of: 3 };
const draw = (g, svg = null, doc = null) => { doc ??= makeDocument(); svg ??= doc.createElementNS(FP.SVG, 'svg'); FP.drawFlow(svg, FP.layoutFlow(g), { document: doc }); return { svg, doc }; };
const cardOf = (svg, id) => svg.querySelectorAll('[data-node]').find((x) => x.dataset.node === id);
const wordsOf = (svg, id) => cardOf(svg, id).querySelectorAll('text').map((x) => x.textContent);
const stageId = (g, ticket, role) => g.nodes.find((n) => n.id.startsWith(`stage:${ticket}:${role}`))?.id;

test('TSL-T8 s5 testingWord says the state in capitals, and nothing for an open one', () => {
  assert.equal(typeof FP.testingWord, 'function', 'public/flow.js exports testingWord');
  assert.equal(FP.testingWord(MATCHED), 'TESTING SUCCESSFUL 3 OF 3'); assert.equal(FP.testingWord(MISMATCH), 'ROUND 1: 2 OF 3 MATCH');
  assert.equal(FP.testingWord(OPEN), null); assert.equal(FP.testingWord(null), null); assert.equal(FP.testingWord(undefined), null); assert.equal(FP.testingWord({ state: 'matched', round: 1, matched: 1, of: 1 }), 'TESTING SUCCESSFUL 1 OF 1');
});

test('TSL-T8 s6 (R11) a matched ticket: the test and run steps read closed, with the words; the aria reading says all lines match; the run card says the word', () => {
  const g = pageGraph(MATCHED); const { svg } = draw(g); const tid = stageId(g, 'T-0803', 'test'), rid = stageId(g, 'T-0803', 'run'); assert.ok(tid && rid, 'both placeholders of T-0803');
  for (const id of [tid, rid]) { const c = cardOf(svg, id).getAttribute('class'); assert.match(c, /\bs-done\b/, `${id}: ${c}`); assert.doesNotMatch(c, /\bs-pending\b/, id);
    const w = wordsOf(svg, id); assert.ok(w.includes('TESTING SUCCESSFUL 3 OF 3'), `${id}: ${w}`); assert.ok(w.includes('all lines match'), id); assert.ok(!w.includes('PENDING') && !w.includes('not started'), `${id}: ${w}`); assert.ok(!w.some((x) => /^SKIPPED BY/.test(x)), id);
    const aria = cardOf(svg, id).getAttribute('aria-label'); assert.match(aria, /all lines match/, aria); assert.doesNotMatch(aria, /pending/, aria); }
  assert.match(cardOf(svg, tid).getAttribute('aria-label'), /test: all lines match/); assert.match(cardOf(svg, rid).getAttribute('aria-label'), /run: all lines match/);
  assert.ok(wordsOf(svg, 'run-T-0801-r2-b').some((x) => x.includes('TESTING SUCCESSFUL 3 OF 3')), 'the newest run card says the state'); assert.ok(!wordsOf(svg, 'run-T-0801-r1-a').some((x) => /TESTING/.test(x)), 'an older run card does not');
  assert.ok(svg.querySelectorAll('[data-node]').length === g.nodes.length, 'every node stays drawn (owner, 5 Dec)');
  const other = g.nodes.find((n) => n.id.startsWith('stage:T-0803:review')); if (other) assert.doesNotMatch(cardOf(svg, other.id).getAttribute('class'), /\bs-done\b/, 'only test and run close');
});

test('TSL-T8 s7 a mismatch: the round words on the cards, the steps stay open in words', () => {
  const g = pageGraph(MISMATCH); const { svg } = draw(g); const tid = stageId(g, 'T-0803', 'test'), rid = stageId(g, 'T-0803', 'run');
  for (const id of [tid, rid]) { assert.match(cardOf(svg, id).getAttribute('class'), /\bs-pending\b/, id); assert.doesNotMatch(cardOf(svg, id).getAttribute('class'), /\bs-done\b/, id); assert.ok(wordsOf(svg, id).includes('ROUND 1: 2 OF 3 MATCH'), `${id}: ${wordsOf(svg, id)}`); assert.ok(!wordsOf(svg, id).includes('TESTING SUCCESSFUL 3 OF 3')); const aria = cardOf(svg, id).getAttribute('aria-label'); assert.doesNotMatch(aria, /(?<!not )all lines match/, `${id}: the whole statement "all lines match" is refused: ${aria}`); assert.ok(aria.includes('not all lines match yet'), `${id}: the aria label says "${aria}"`); }
  assert.ok(wordsOf(svg, 'run-T-0801-r2-b').some((x) => x.includes('ROUND 1: 2 OF 3 MATCH')), 'the run card');
});

test('TSL-T8 s8 a reworded sheet (state open) and a ticket with no sheet are drawn exactly as before, not closed', () => {
  const none = draw(pageGraph(null)); const open = draw(pageGraph(OPEN)); const cls = (d) => Object.fromEntries(d.svg.querySelectorAll('[data-node]').map((n) => [n.dataset.node, n.getAttribute('class')]));
  const txt = (d) => Object.fromEntries(d.svg.querySelectorAll('[data-node]').map((n) => [n.dataset.node, n.querySelectorAll('text').map((x) => x.textContent)]));
  assert.deepEqual(cls(open), cls(none)); assert.deepEqual(txt(open), txt(none), 'no word is added');
  for (const [id, c] of Object.entries(cls(open))) if (/^stage:T-0803:(test|run)/.test(id)) assert.match(c, /\bs-pending\b/, `${id} stays open`);
  const e = (d) => Object.fromEntries(d.svg.querySelectorAll('[data-edge]').map((p) => [p.dataset.edge, p.getAttribute('class')])); assert.deepEqual(e(open), e(none));
});

test('TSL-T8 s9 an edge with a matched step at either end is neither pend nor skip; the edges of an open one are as before', () => {
  const g = pageGraph(MATCHED); const base = draw(pageGraph(null)); const { svg } = draw(g); const edges = svg.querySelectorAll('[data-edge]'); const baseEdge = (k) => base.svg.querySelectorAll('[data-edge]').find((p) => p.dataset.edge === k);
  const closed = new Set(g.nodes.filter((n) => n.kind === 'stage' && /^stage:T-080\d:(test|run)/.test(n.id)).map((n) => n.id)); assert.ok(closed.size >= 3, 'the test and run steps of both tickets'); const touching = edges.filter((p) => { const [a, b] = p.dataset.edge.split('>'); return closed.has(a) || closed.has(b); });
  assert.ok(touching.length >= 2, `edges at the closed steps: ${touching.length}`); assert.ok(baseEdge(touching[0].dataset.edge)?.getAttribute('class').match(/\b(pend|skip)\b/), 'the same edge was pend or skip before (so this is not an empty proof)');
  for (const p of touching) assert.doesNotMatch(p.getAttribute('class'), /\b(pend|skip)\b/, p.dataset.edge);
  for (const p of edges.filter((x) => !touching.includes(x))) assert.equal(p.getAttribute('class'), baseEdge(p.dataset.edge)?.getAttribute('class'), `${p.dataset.edge} is not touched`);
});

test('TSL-T8 s10 (mutant: the verdict is not in sig) a card that is drawn already is drawn again when its verdict changes, and back', () => {
  const doc = makeDocument(); const svg = doc.createElementNS(FP.SVG, 'svg'); const first = pageGraph(MISMATCH); const id = stageId(first, 'T-0803', 'run');
  draw(first, svg, doc); assert.ok(wordsOf(svg, id).includes('ROUND 1: 2 OF 3 MATCH'));
  draw(pageGraph(MATCHED), svg, doc); assert.ok(wordsOf(svg, id).includes('TESTING SUCCESSFUL 3 OF 3'), `still: ${wordsOf(svg, id)}`); assert.match(cardOf(svg, id).getAttribute('class'), /\bs-done\b/);
  draw(pageGraph(OPEN), svg, doc); assert.ok(!wordsOf(svg, id).some((x) => /TESTING|ROUND 1/.test(x)), `a sheet reworded opens it again: ${wordsOf(svg, id)}`); assert.match(cardOf(svg, id).getAttribute('class'), /\bs-pending\b/);
  draw(pageGraph(MATCHED), svg, doc); const r = 'run-T-0801-r2-b'; draw(pageGraph({ ...MATCHED, round: 3 }), svg, doc); assert.ok(wordsOf(svg, id).includes('TESTING SUCCESSFUL 3 OF 3'));
  draw(pageGraph({ ...MISMATCH, matched: 1 }), svg, doc); assert.ok(wordsOf(svg, r).some((x) => x.includes('ROUND 1: 1 OF 3 MATCH')), 'the matched count is in sig too');
});

test('TSL-T8 s11 quietKind: a matched test or run step is a done card, a mismatch stays planned', () => {
  const stage = (testing) => ({ kind: 'stage', id: 'x', stage: { state: 'pending' }, loop: { role: 'test' }, ...(testing ? { testing } : {}) });
  assert.equal(FP.quietKind(stage(null), false), 'planned'); assert.equal(FP.quietKind(stage(MATCHED), false), 'done'); assert.equal(FP.quietKind(stage(MISMATCH), false), 'planned'); assert.equal(FP.quietKind(stage(OPEN), false), 'planned');
});

// ---- REWORK (T-0391 review, test writer B): the look the live desk uses (r14), the grouped graph, and the hover ----
// TSL-T8 s12 (mutant: story ignores `testing`) in the r14 look the story (and so the hover's "Doing" line) and the aria label say "all lines match" for matched, "not all lines match yet" for a round with results
//   that is not a full match (a mismatch, or an open round with a y); never "waits for ..." or "not started" beside a round. A reworded sheet (round with no results) reads as before.
// TSL-T8 s13 (mutant: word on the run card only) the normal chain, one test agent and two ended run agents, drawn WITH groupRuns (an svg of class fgraph): the testing word is on a card that is drawn.
// TSL-T8 s14 a step skipped by the lead shows the round word, not only "no agent ran", in the plain and in the r14 look.
import * as CFp from '../public/chainflow.js';

const lookGraph = (testing, mut = (g) => g) => mut({ ...pageGraph(testing), look: 'r14', detail: {} });
const HALF = { state: 'open', round: 1, matched: 1, of: 3 };
const TEXTS = (svg, id) => cardOf(svg, id).querySelectorAll('text').map((x) => x.textContent).join(' | ');
const doingOf = (layout, id) => CFp.hoverRows(layout.nodes.find((n) => n.id === id), layout.source.graph, { now: Date.now(), modelLabel: FP.modelLabel }).find((r) => r.k === 'Doing')?.v;
const BAD = /waits for|has not started|not started/i;

test('TSL-T8 s12 the r14 look: the story, the hover Doing line and the aria label say what the test loop says', () => {
  for (const [name, testing, want] of [['matched', MATCHED, 'all lines match'], ['a mismatch', MISMATCH, 'not all lines match yet'], ['an open round with a y', HALF, 'not all lines match yet']]) {
    const g = lookGraph(testing); const lay = FP.layoutFlow(g); const doc = makeDocument(); const svg = doc.createElementNS(FP.SVG, 'svg'); FP.drawFlow(svg, lay, { document: doc });
    for (const role of ['test', 'run']) {
      const id = stageId(g, 'T-0803', role); assert.ok(id, `${name}: the ${role} step`); const words = TEXTS(svg, id); const doing = doingOf(lay, id); const aria = cardOf(svg, id).getAttribute('aria-label');
      for (const [where, s] of [['the drawn words', words], ['the hover Doing line', doing], ['the aria label', aria]]) {
        assert.ok(s && s.includes(want), `${name}, ${role}: ${where} says "${s}", want "${want}"`); assert.doesNotMatch(s, BAD, `${name}, ${role}: ${where} still says the step waits: ${s}`);
        if (want === 'all lines match') assert.ok(!s.includes('not all lines match'), `${name}, ${role}: ${where}`); }
    }
  }
  // a round with no results (the sheet was reworded) reads as before: no word of the loop in the story
  const base = lookGraph(null); const open = lookGraph(OPEN); const draw = (g) => { const doc = makeDocument(); const svg = doc.createElementNS(FP.SVG, 'svg'); FP.drawFlow(svg, FP.layoutFlow(g), { document: doc }); return svg; };
  const a = draw(base), b = draw(open); for (const role of ['test', 'run']) { const id = stageId(base, 'T-0803', role); assert.equal(TEXTS(b, id), TEXTS(a, id), `${role}: a reworded sheet reads as before`); assert.equal(cardOf(b, id).getAttribute('aria-label'), cardOf(a, id).getAttribute('aria-label')); }
});

test('TSL-T8 s13 the normal chain (one test agent, two ended run agents) drawn with groupRuns: the testing word is on a card that is drawn', () => {
  const chain = (testing) => {
    const db = new DatabaseSync(':memory:'); listAgents(db); const NOW = Date.parse('2026-12-29T12:00:00Z');
    const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
      VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
    [['plan T-0811 r1: x', 90], ['check T-0811 r1: x', 85], ['build T-0811: W1', 80], ['test T-0811: W1', 70], ['run T-0811 r1: a', 50], ['run T-0811 r2: b', 20]]
      .forEach(([name, min]) => ins.run(name.replace(/\W+/g, '-'), 'S0', 'S0', 'helper', name, name, 'T-0811', 'claude-sonnet-5-5', 'ended', null, NOW - min * MIN, NOW - min * MIN + 30_000, NOW, null));
    const t = { key: 'T-0811', agent: null, branch: null, repo: null, name: 'T-0811', ownerWords: 'x', status: 'building', blocker: false, promptLoop: null, createdAt: '2026-12-10T09:00:00Z', chainSkips: null, chainFlow: null, ...(testing ? { testing } : {}) };
    return { ...buildFlow(db, { config: { flow: FLOW }, now: NOW, from: NOW - 48 * 60 * MIN, tickets: [t] }), look: 'r14', detail: {} };
  };
  for (const [name, testing, word] of [['matched', MATCHED, 'TESTING SUCCESSFUL 3 OF 3'], ['a mismatch', MISMATCH, 'ROUND 1: 2 OF 3 MATCH']]) {
    const doc = makeDocument(); const svg = doc.createElementNS(FP.SVG, 'svg'); svg.setAttribute('class', 'fgraph'); FP.drawFlow(svg, FP.layoutFlow(chain(testing)), { document: doc });
    const cards = svg.querySelectorAll('[data-node], [data-group]'); const all = cards.map((c) => c.querySelectorAll('text').map((x) => x.textContent).join(' | '));
    assert.ok(cards.some((c) => c.dataset.group), `${name}: the ended cards are folded into a group (this is the grouped look)`);
    assert.ok(all.some((t) => t.includes(word)), `${name}: no drawn card says "${word}"; drawn: ${all.map((t) => t.slice(0, 50)).join(' // ')}`);
  }
  const doc = makeDocument(); const svg = doc.createElementNS(FP.SVG, 'svg'); svg.setAttribute('class', 'fgraph'); FP.drawFlow(svg, FP.layoutFlow(chain(null)), { document: doc });
  assert.ok(!svg.querySelectorAll('[data-node], [data-group]').some((c) => /TESTING SUCCESSFUL|OF 3 MATCH/.test(c.textContent)), 'no word without a verdict');
});

test('TSL-T8 s14 a step skipped by the lead shows the round word, not only "no agent ran"', () => {
  const skip = (g) => ({ ...g, nodes: g.nodes.map((n) => (n.id.startsWith('stage:T-0803:test') ? { ...n, stage: { ...n.stage, state: 'skipped', by: 'lead' } } : n)) });
  for (const [name, testing, word] of [['a mismatch', MISMATCH, 'ROUND 1: 2 OF 3 MATCH'], ['matched', MATCHED, 'TESTING SUCCESSFUL 3 OF 3']]) {
    for (const look of [false, true]) {
      const g = skip(look ? lookGraph(testing) : pageGraph(testing)); const { svg } = draw(g); const id = stageId(g, 'T-0803', 'test'); const words = TEXTS(svg, id);
      assert.ok(words.includes(word), `${name}, ${look ? 'r14 look' : 'plain'}: "${words}" lacks "${word}"`);
    }
  }
  const g0 = skip(pageGraph(null)); assert.ok(TEXTS(draw(g0).svg, stageId(g0, 'T-0803', 'test')).includes('SKIPPED BY LEAD'), 'with no verdict it reads as before');
});
