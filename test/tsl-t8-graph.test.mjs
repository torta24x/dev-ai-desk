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
  const set = (fn) => g.sql((db) => { const row = db.prepare('SELECT fields FROM tickets WHERE id=1').get(); const f = JSON.parse(row.fields); fn(f); db.prepare('UPDATE tickets SET fields=? WHERE id=1').run(JSON.stringify(f)); });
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
