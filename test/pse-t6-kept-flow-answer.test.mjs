// PSE-T6 [sev:high] Dev Desk T-0237: a kept Flow answer is the answer the old code would give now, never a stale one.
// Owner words: none (a session finding: one GET /api/flow held the desk 0.28 to 0.39 s, for each page, each 30 s).
// "Old" = test/fixtures/pse/flowapi-cbcd13b.mjs and collector-cbcd13b.mjs, on the same rows, tickets and clock. In each
// comparison the new route is asked FIRST: the old one reads the chain flow file, which would hide a missed switch.
// §1 each window and search, usage and the board's number are the old ones · §2 one build per round, whoever asks
// §3 each ticket field that changes the old answer changes the new one at once · §4 so does each kind of new round
// §5 so does a chain flow switch, also one made in the file by hand · §6 so does the clock: at 31 s, and at once for "last seen"
// §7 two pages never get each other's answer; 16 answers are kept · §8 over HTTP: a 304 costs nothing, a changed answer is never a 304
// §9 a caller cannot change the kept answer · §10 the order of equal and empty times, pages of 400, no half list
// §11 before the first round the answer is not an empty board · §12 the real server: a fault in a round leaves list and database in step
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { PINS } from './fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, utimesSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as api from '../src/flowapi.mjs';
import { openChainFlow } from '../src/chain-flow.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';
import { flowRoute as oldRoute } from './fixtures/pse/flowapi-cbcd13b.mjs';
import { CONFIG, FLOW_CONFIG, H, MIN, openDb, putAgent, putTask } from './fixtures/pse/flow-rows.mjs';

const NOW = Date.parse('2026-12-24T09:00:00Z');
const WINDOWS = ['5m', '30m', '2h', '6h', '12h', '24h', '48h'];
const made = []; const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'desk-pse6-')); made.push(d); return d; };
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const turn = () => new Promise((r) => setImmediate(r));
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const onWire = (x) => JSON.parse(JSON.stringify(x)); // what a page gets
// 2027-01-01 (T-0007): the row of steps of a ticket is new on its ask box (SOT-T1); all else is held against the frozen code as before.
const shown = ({ at, ...rest }) => (Array.isArray(rest.nodes) ? { ...rest, nodes: rest.nodes.map(({ strip, ...n }) => { assert.ok(strip === undefined || n.kind === 'ask'); return n; }) } : rest);

function rows(db) {
  const a = (id, o) => putAgent(db, { id, ...o });
  a('zz-lead-1', { session: 'zz-lead-1', ticket: 'T-0201', name: 'zz-lead-1', state: 'active', started: NOW - 3 * H, last: NOW - 10_000, model: 'claude-fable-zz' });
  a('zz-plan-1', { session: 'zz-lead-1', parent: 'zz-lead-1', kind: 'helper', ticket: 'T-0201', name: 'plan T-0201 r1: cards', description: 'plan T-0201 r1: cards', model: 'claude-opus-zz', started: NOW - 170 * MIN, last: NOW - 160 * MIN });
  a('zz-build-1', { session: 'zz-lead-1', parent: 'zz-lead-1', kind: 'helper', ticket: 'T-0201', name: 'build T-0201: W1 cards', description: 'build T-0201: W1 cards', model: 'claude-sonnet-zz', state: 'active', started: NOW - 50 * MIN, last: NOW - 5_000, result: '# pass 12\n# fail 3\n' });
  a('zz-run-1', { session: 'zz-lead-1', parent: 'zz-lead-1', kind: 'helper', ticket: 'T-0201', name: 'run T-0201 r1: tests', description: 'run T-0201 r1: tests', model: 'claude-opus-zz', started: null, last: NOW - 20 * MIN, blocked: 'zz limit\nreached' });
  a('zz-lead-2', { session: 'zz-lead-2', ticket: 'T-0202', started: NOW - 5 * H, last: NOW - 100 * MIN, repo: 'zz-beta', cwd: '/work/zz-beta', prompt: 'Find the Pelican invoice' });
  a('zz-lead-3', { session: 'zz-lead-3', started: NOW - 30 * H, last: NOW - 29 * H, repo: null, cwd: null, result: '7 passed, 2 failed' });
  a('zz-lead-4', { session: 'zz-lead-4', started: NOW - 11 * H, last: NOW - 10 * H, model: 'claude-haiku-zz', repo: 'zz-gamma', cwd: '/work/zz-gamma', tokens: { input: 4000, output: 700, cacheRead: 9, cacheWrite: 60 } });
  a('boxa-w1', { session: 'boxa-w1', machine: 'boxa', state: 'active', ticket: 'T-0202', started: NOW - 40 * MIN, last: NOW - 60_000, repo: 'zz-beta', cwd: 'boxa/zz-beta', model: 'claude-fable-zz', byModel: {} });
  a('zz-edge', { session: 'zz-edge', started: NOW - 3 * H, last: NOW - 2 * H + 25_000, repo: 'zz-alpha' }); // leaves the 2 h window 25 s from now
  a('zz-old', { session: 'zz-old', started: NOW - 90 * H, last: NOW - 80 * H, ticket: 'T-0203' });
  putTask(db, { id: 'zz-plan-1', finished: NOW - 160 * MIN, ticket: 'T-0201' }); putTask(db, { id: 'zz-t2', finished: NOW - 20 * MIN });
}
const TICKETS = () => [
  { key: 'T-0201', agent: 'zz-lead-1', branch: 'feature/zz-cards', repo: 'zz-alpha', name: 'Cards', ownerWords: 'show the cards', status: 'building', blocker: false, promptLoop: null, createdAt: '2026-12-20T09:00:00Z', chainSkips: null, chainFlow: null },
  { key: 'T-0202', agent: null, branch: null, repo: '/work/zz-beta/', name: 'Invoices', ownerWords: 'find invoices', status: 'waiting_owner', blocker: false, promptLoop: null, createdAt: null, chainSkips: null, chainFlow: null },
  { key: 'T-0203', agent: null, branch: null, repo: null, name: 'Old one', ownerWords: 'old', status: 'done', blocker: false, promptLoop: null, createdAt: null, chainSkips: null, chainFlow: null },
  { key: 'T-0205', agent: null, branch: null, repo: null, name: 'Second one that waits', ownerWords: 'wait', status: 'waiting_owner', blocker: false, promptLoop: null, createdAt: null, chainSkips: null, chainFlow: null }];

async function rig({ fill = rows, refresh = true, chain = true, file } = {}) {
  assert.equal(typeof api.openFlowCache, 'function', 'src/flowapi.mjs gives openFlowCache');
  const dir = tmp(); const inboxDir = join(dir, 'inbox'); mkdirSync(inboxDir);
  const clock = { t: NOW }; const now = () => clock.t; const db = openDb(file); fill(db);
  const wordFile = join(dir, 'chain-flow'); writeFileSync(wordFile, 'advanced\n'); utimesSync(wordFile, new Date(NOW - 100 * H), new Date(NOW - 100 * H));
  const cred = join(dir, 'cred.json'); writeFileSync(cred, JSON.stringify({ claudeAiOauth: { subscriptionType: 'max', rateLimitTier: 'zz_20x' } }));
  const boxa = join(inboxDir, 'boxa.json'); writeFileSync(boxa, '{"agents":[]}'); utimesSync(boxa, new Date(NOW - 170_000), new Date(NOW - 170_000)); // stale 10 s from now
  const chainFlow = chain ? openChainFlow({ file: wordFile, logFile: join(dir, 'log.jsonl'), inboxDir, now }) : null; chainFlow?.current();
  const config = FLOW_CONFIG(); const state = { runs: 1, lastAt: NOW - 1000 }; const r = { dir, db, clock, config, cred, wordFile, chainFlow, state, tickets: TICKETS() };
  const plain = { inboxDir, db, config, credentialsFile: cred, status: () => ({ ...state }), chainFlow, now };
  r.cache = api.openFlowCache({ db, config, maxAgeMs: 30_000, now }); r.flow = { ...plain, cache: r.cache };
  if (refresh) await r.cache.refresh();
  const call = (route, flow, query, path) => onWire(route({ ...flow, tickets: () => r.tickets.map((t) => ({ ...t })) }, path, new URLSearchParams(query)));
  r.fresh = (query = '', path = '/api/flow') => call(api.flowRoute, r.flow, query, path);
  r.old = (query = '', path = '/api/flow') => call(oldRoute, plain, query, path);
  r.same = (query = '', path = '/api/flow') => { const got = r.fresh(query, path), want = r.old(query, path); assert.deepEqual(shown(got), shown(want), `${path}?${query}`); return want; };
  r.usage = () => { const want = r.same('', '/api/flow/usage'), got = r.fresh('', '/api/flow/usage'); for (const k of ['byModel', 'bySource']) assert.deepEqual(Object.keys(got[k]), Object.keys(want[k]), `${k}: the order shown`); return want; };
  r.round = async () => { r.state.runs++; await r.cache.refresh(); r.state.lastAt = clock.t; };
  const n = (k) => () => r.cache.stats()[k]; r.builds = n('builds'); r.usageBuilds = n('usageBuilds'); r.hashes = n('tagHashes');
  return r;
}
const graph = ({ nodes, edges, detail }) => JSON.stringify([nodes, edges, detail]);

test('PSE-T6 §1 each window and search, usage and the summary are the same as before', async () => {
  const r = await rig(); const seen = new Set();
  for (const w of [null, ...WINDOWS]) for (const q of [null, '', 'pelican', 'PELICAN ', 'T-0201', 'zz_lead', 'opus', 'no such thing', '%', 'x'.repeat(300)]) {
    const p = new URLSearchParams({ ...(w ? { window: w } : {}), ...(q != null ? { q } : {}) }).toString();
    seen.add(JSON.stringify(shown(r.same(p)))); r.same(p); // the built one, then the kept one
  }
  assert.ok(seen.size >= 15, `the cases differ: ${seen.size}`);
  const u = r.usage(); assert.equal(u.agents, 10); assert.equal(u.plan.type, 'max');
  for (const bad of ['window=3h', 'window=2h%20', 'window=toString']) { const code = (f) => { try { f(bad); return 'an answer'; } catch (e) { return `${e.code} ${e.message}`; } }; assert.equal(code(r.fresh), code(r.old)); assert.match(code(r.fresh), /bad_query/); }
  for (const path of ['/api/flow/agents', '/api/flow/tasks', '/api/flow/agents/zz-build-1']) for (const q of ['', 'state=all&window=6h']) assert.deepEqual(r.fresh(q, path), r.old(q, path), path);
});

test('PSE-T6 §1 a quiet board shows its newest chain, and an empty one nothing, as before', async () => {
  const quiet = await rig({ fill: (db) => { for (const [id, last] of [['zz-a', 70], ['zz-b', 60], ['zz-c', 61]]) putAgent(db, { id, session: id === 'zz-c' ? 'zz-b' : id, ticket: id === 'zz-a' ? 'T-0201' : 'T-0202', started: NOW - 90 * H, last: NOW - last * H }); } });
  for (const w of WINDOWS) assert.equal(quiet.same(`window=${w}`).newest.outside, true); quiet.usage();
  const empty = await rig({ fill: () => {} }); for (const w of WINDOWS) empty.same(`window=${w}`); empty.usage();
  putAgent(empty.db, { id: 'zz-first', state: 'active', last: NOW }); await empty.round(); assert.equal(empty.same().summary.active, 1);
});

test('PSE-T6 §2 one round, one build per window, whoever asks and however often', async () => {
  const r = await rig(); const b = r.builds();
  for (let i = 0; i < 5; i++) r.same(); assert.equal(r.builds(), b + 1, 'five pages, one build');
  r.same('window=2h'); r.same('q='); r.same('window=2h&q='); assert.equal(r.builds(), b + 1, 'no word and the default word are one answer');
  r.same('window=48h'); r.same('window=48h'); assert.equal(r.builds(), b + 2);
  const u = r.usageBuilds(); for (let i = 0; i < 5; i++) r.usage(); assert.equal(r.usageBuilds(), u + 1, 'five times usage, one sum');
  await r.round(); for (let i = 0; i < 5; i++) { r.same(); r.usage(); } assert.equal(r.builds(), b + 3); assert.equal(r.usageBuilds(), u + 2);
  writeFileSync(r.cred, JSON.stringify({ claudeAiOauth: { subscriptionType: 'pro', rateLimitTier: 'zz_1x' } })); assert.equal(r.usage().plan.type, 'pro'); assert.equal(r.usageBuilds(), u + 2, 'the plan is read each time, the sum is not');
});

const EDITS = { // a name says what a person or an agent did; each must change the old answer, else the case proves nothing
  name: (t) => { t[0].name = 'Better cards'; }, 'owner words': (t) => { t[0].ownerWords = 'show the big cards'; }, status: (t) => { t[0].status = 'review'; },
  'a blocker': (t) => { t[0].blocker = true; }, repo: (t) => { t[0].repo = 'zz-delta'; }, 'repo of another ticket': (t) => { t[2].repo = 'zz-delta'; },
  'a verdict': (t) => { t[0].promptLoop = [{ round: 1, from: 'plan', to: 'build', verdict: 'ready', note: 'go', confidence: 0.9 }]; },
  'a skipped step': (t) => { t[0].chainSkips = [{ stage: 'final', by: 'lead', note: 'small' }]; }, 'its own flow word': (t) => { t[0].chainFlow = 'medium'; },
  'the created date': (t) => { t[1].createdAt = '2026-12-23T09:00:00Z'; }, 'a new ticket': (t) => { t.push({ ...t[1], key: 'T-0204', name: 'New' }); },
  'a ticket gone': (t) => { t.splice(1, 1); }, 'two tickets change places': (t) => { t.reverse(); }, 'a new key': (t) => { t[1].key = 'T-0209'; } };
test('PSE-T6 §3 a ticket change shows in the very next answer, in the middle of a round', async () => {
  for (const [what, edit] of Object.entries(EDITS)) {
    const r = await rig(); const before = {}; for (const q of ['', 'window=48h', 'q=cards']) before[q] = r.same(q);
    edit(r.tickets); let changed = 0; for (const q in before) if (JSON.stringify(shown(r.same(q))) !== JSON.stringify(shown(before[q]))) changed++;
    assert.ok(changed, `"${what}" changes the old answer`);
    const b = r.builds(); r.same(); assert.equal(r.builds(), b, `"${what}": built once, then kept`);
  }
});

const set = (col, v, id) => (db) => db.prepare(`UPDATE flow_agent SET ${col} = ? WHERE id = ?`).run(v, id);
const ROUNDS = { 'an agent ends': set('state', 'ended', 'zz-build-1'), 'an agent starts again': set('state', 'active', 'zz-lead-2'), 'a new time': set('last', NOW - 1, 'zz-lead-4'), 'a blocker': set('blocked', 'zz stop', 'zz-lead-1'),
  'a new name': set('name', 'zz-renamed', 'zz-lead-1'), 'a new first line': set('prompt', 'Other job', 'zz-lead-1'), 'another model': set('model', 'claude-haiku-zz', 'zz-lead-1'), 'another ticket': set('ticket', 'T-0202', 'zz-lead-1'), 'now doing': set('doing', 'Edit b.txt', 'zz-lead-1'),
  'a run result': set('result', '9 passed, 1 failed', 'zz-build-1'), 'another repo': set('repo', 'zz-delta', 'zz-edge'), 'more tokens': set('tokens', '{"input":999,"output":1,"cacheRead":0,"cacheWrite":0}', 'zz-lead-1'),
  'more tokens of a model': set('by_model', '{"claude-opus-zz":{"input":5000,"output":0,"cacheRead":0,"cacheWrite":0}}', 'zz-old'),
  'a new agent': (db) => putAgent(db, { id: 'zz-new', state: 'active', last: NOW }), 'an agent gone': (db) => db.exec("DELETE FROM flow_agent WHERE id = 'zz-lead-2'"), 'a done task': (db) => putTask(db, { id: 'zz-t3', finished: NOW - 1000 }) };
test('PSE-T6 §4 a new round shows in the very next answer, and not one bit of it before the round is over', async () => {
  for (const [what, change] of Object.entries(ROUNDS)) {
    const r = await rig(); const asks = [['', '/api/flow'], ['window=48h&q=zz', '/api/flow'], ['', '/api/flow/usage']]; const before = asks.map((a) => r.same(...a));
    const other = r.old('window=6h'); change(r.db);
    if (what !== 'a done task') { // the rows are in the database, the round is not over: all get the last finished round, also a window nobody asked for yet
      asks.forEach((a, i) => assert.deepEqual(shown(r.fresh(...a)), shown(before[i]), `"${what}" too early: ${a}`)); assert.deepEqual(shown(r.fresh('window=6h')), shown(other), `"${what}" too early in a new window`); }
    await r.round(); const now = asks.map((a) => r.same(...a)); r.usage(); r.same('window=6h');
    const plain = (x) => JSON.stringify({ ...shown(x), collector: 0, summary: { ...x.summary, figure: { ...x.summary?.figure, at: 0 } } });
    assert.ok(now.some((x, i) => plain(x) !== plain(before[i])), `"${what}" changes the old answer`);
    if (what !== 'a done task') assert.equal(r.same().summary.figure.at, r.clock.t, 'the time of the figure is the time of this round');
  }
});

test('PSE-T6 §5 a chain flow switch changes the boxes in the very next answer, not only the word', async () => {
  // a ticket with no date and agents with no start take the word of now
  const fill = (db) => { putAgent(db, { id: 'zz-l', ticket: 'T-0202', state: 'active', last: NOW }); putAgent(db, { id: 'zz-b', session: 'zz-l', parent: 'zz-l', kind: 'helper', ticket: 'T-0202', name: 'build T-0202: W1 x', description: 'build T-0202: W1 x', model: 'claude-sonnet-zz', last: NOW }); };
  const steps = {
    'set on the page': (r) => { r.clock.t += 1000; r.chainFlow.set('medium', 'zz-owner'); },
    'written in the file by hand': (r) => { r.clock.t += 1000; writeFileSync(r.wordFile, 'medium\n'); utimesSync(r.wordFile, new Date(r.clock.t), new Date(r.clock.t)); },
    'written by hand with an old file time': (r) => { writeFileSync(r.wordFile, 'medium\n'); utimesSync(r.wordFile, new Date(NOW - 50 * H), new Date(NOW - 50 * H)); } };
  for (const [what, step] of Object.entries(steps)) {
    const r = await rig({ fill }); const before = r.same(); step(r); const got = r.same();
    assert.notEqual(graph(got), graph(before), `"${what}" changes the old boxes`); assert.equal(got.chainFlow.flow, 'medium');
    const b = r.builds(); r.same(); assert.equal(r.builds(), b, 'built once, then kept');
  }
  // the word moves and the log does not: an old file time puts "medium" behind the newest entry, then the word goes back to that entry's
  const r = await rig({ fill }); r.clock.t += 1000; r.chainFlow.set('medium', 'zz-owner'); r.clock.t += 1000; r.chainFlow.set('advanced', 'zz-owner'); r.same();
  const hand = (w, t) => { writeFileSync(r.wordFile, `${w}\n`); utimesSync(r.wordFile, new Date(t), new Date(t)); };
  hand('medium', NOW - 40 * H); const mid = r.same(); const log = r.chainFlow.log().length; hand('advanced', NOW - 39 * H); const end = r.same();
  assert.equal(r.chainFlow.log().length, log, 'the log did not grow'); assert.notEqual(graph(end), graph(mid), 'the old boxes changed');
});

test('PSE-T6 §6 the clock alone: a kept answer lives 30 s, and a machine is stale at once', async () => {
  const r = await rig(); const before = r.same(); const at2h = (x) => x.summary.counts.all; const b = r.builds();
  assert.equal(before.machines[0].stale, false); r.clock.t = NOW + 11_000; assert.equal(r.same().machines[0].stale, true, 'last seen is of now'); assert.equal(r.builds(), b, 'and costs no build');
  r.clock.t = NOW + 31_000; const later = r.same(); assert.equal(at2h(later), at2h(before) - 1, 'one agent left the window'); assert.equal(r.builds(), b + 1);
  r.clock.t = NOW + 60_000; r.same(); assert.equal(r.builds(), b + 1, '29 s old: kept'); r.clock.t = NOW + 20 * H; for (const w of WINDOWS) r.same(`window=${w}`);
  r.config.flow.look = 'r14'; assert.equal(r.same().look, 'r14'); r.state.runs = 77; r.state.lastError = 'zz'; assert.equal(r.same().collector.runs, 77);
});

test('PSE-T6 §7 two pages with different windows or searches never get each other\'s answer', async () => {
  const r = await rig(); const asks = [];
  for (const w of ['5m', '48h', '2h']) for (const q of ['', 'pelican', 'zz-lead']) asks.push(`window=${w}&q=${q}`);
  for (let i = 0; i < 3; i++) { for (const a of asks) r.same(a); for (const a of [...asks].reverse()) r.same(a); }
  // over 200 characters: never kept, and never another long search that starts the same
  const x = 'p'.repeat(200); putAgent(r.db, { id: 'zz-long', state: 'active', last: NOW, name: `${x}aa` }); await r.round();
  const hits = (q) => r.same(new URLSearchParams({ q }).toString()).matches.length; const b = r.builds();
  assert.equal(hits(`${x}aa`), 1); assert.equal(hits(`${x}ab`), 0); assert.equal(hits(x), 1); assert.equal(hits(`${x}aa`), 1); assert.equal(r.builds(), b + 4, 'the long ones are built each time');
});

test('PSE-T6 §7 sixteen answers are kept, the oldest goes first', async () => {
  const r = await rig(); const b = r.builds(); const ask = (i) => r.same(`q=zz${i}`);
  for (let i = 0; i < 16; i++) ask(i); for (let i = 0; i < 16; i++) ask(i); assert.equal(r.builds(), b + 16, 'sixteen fit');
  ask(16); assert.equal(r.builds(), b + 17); ask(16); ask(15); assert.equal(r.builds(), b + 17); ask(0); assert.equal(r.builds(), b + 18, 'the seventeenth took the place of the first');
});

// Delta 2026-12-29 (T-0328, owner "the whole dashboard need to refresh at a specific rate ... bot h of them have to be in sync"): the graph carries one new
// key, round. It is taken out here and checked on its own; all else is compared with the old answer as before (the ask of T-0237).
const noRound = (d, path, body) => { if (!/^\/api\/flow(\?|$)/.test(path)) return body; assert.ok('round' in body, `${path}: says its round`); const { round, ...x } = body; assert.equal(round, d.cache.round(), path); assert.ok(round === null || Number.isInteger(round), `${path}: round ${round}`); return x; };
// The real routes of a desk over HTTP, with the board's own tickets.
async function desk(t) {
  const r = await rig(); const store = openStore(':memory:', CONFIG); const keys = ['Cards', 'Invoices'].map((name) => store.createTicket({ version: 'zz', category: 'zz', feature: 'zz', name, ownerWords: name }, 'manager').key);
  r.db.prepare('UPDATE flow_agent SET ticket = ? WHERE ticket = ?').run(keys[0], 'T-0201'); r.db.prepare('UPDATE flow_agent SET ticket = ? WHERE ticket = ?').run(keys[1], 'T-0202'); await r.round();
  const flowTicket = (x) => ({ key: x.key, agent: x.agent, branch: x.branch, repo: x.repo ?? null, name: x.name, ownerWords: x.ownerWords, status: x.status, blocker: Boolean(x.fields?.blocker), // server.mjs at c1e6cff
    promptLoop: Array.isArray(x.fields?.promptLoop) ? x.fields.promptLoop : null, createdAt: x.createdAt ?? null, chainSkips: Array.isArray(x.fields?.chainSkips) ? x.fields.chainSkips : null, chainFlow: x.fields?.chainFlow ?? null });
  const server = createDeskServer(store, { flow: r.flow }); await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); t.after(() => { server.closeAllConnections(); server.close(); });
  const get = async (path, tag) => { const a = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { headers: { 'x-desk-user': 'manager', ...(tag ? { 'if-none-match': tag } : {}) } }); const text = await a.text(); return { status: a.status, tag: a.headers.get('etag'), text, body: text ? JSON.parse(text) : null }; };
  const want = (path) => { const u = new URL(path, 'http://zz'); r.tickets = store.list().map(flowTicket); return r.old(u.searchParams, u.pathname); };
  return { ...r, r, store, keys, get, want };
}

test('PSE-T6 §8 a GET that names the last answer gets a 304 with no body, no build and no hash', async (t) => {
  const d = await desk(t);
  for (const path of ['/api/flow', '/api/flow?window=48h&q=pelican', '/api/flow/usage']) {
    const first = await d.get(path); assert.equal(first.status, 200); assert.ok(first.tag); assert.deepEqual(shown(noRound(d, path, first.body)), shown(d.want(path)));
    const s = { ...d.cache.stats() };
    for (let i = 0; i < 4; i++) { d.state.runs++; d.state.lastMs = i; const again = await d.get(path, first.tag); assert.equal(again.status, 304, path); assert.equal(again.text, ''); assert.equal(again.tag, first.tag); }
    const e = d.cache.stats(); assert.equal(e.builds, s.builds, path); assert.equal(e.usageBuilds, s.usageBuilds, path); if (path !== '/api/flow/usage') assert.equal(e.tagHashes, s.tagHashes, 'no hash either');
    const other = await d.get(path, 'W/"zz-other"'); assert.equal(other.status, 200); assert.equal(other.tag, first.tag); assert.equal(d.cache.stats().builds, s.builds, 'a second page: kept too');
  }
});

test('PSE-T6 §8 an old tag gets a 304 exactly when the old answer did not change', async (t) => {
  const d = await desk(t); const paths = ['/api/flow', '/api/flow?window=48h', '/api/flow/usage', '/api/board']; const last = {};
  const core = (path) => { const { at, collector, ...x } = d.want(path); return JSON.stringify(x); };
  const board = (b) => ({ figure: b.activity.figure, live: b.activity.agentsRunning, running: Object.fromEntries(b.tickets.map((x) => [x.key, x.running])) });
  const wantBoard = () => { const s = d.want('/api/flow').summary; return { figure: s.figure, live: s.active, running: Object.fromEntries(d.store.list().map((x) => [x.key, s.figure.byTicket[x.key] ?? 0])) }; };
  const look = async (what) => { let moved = 0; for (const p of paths) { const now = await d.get(p); // no tag: the whole answer
    if (p === '/api/board') assert.deepEqual(board(now.body), wantBoard(), `${what}: the board's number`); else assert.deepEqual(shown({ ...noRound(d, p, now.body), collector: 0 }), shown({ ...d.want(p), collector: 0 }), `${what}: ${p}`);
    const text = p === '/api/board' ? now.text : core(p); const kept = last[p]; const second = kept ? await d.get(p, kept.tag) : null;
    if (kept) { const same = kept.text === text; if (!same) moved++; assert.equal(second.status, same ? 304 : 200, `${what}: ${p} with the tag of before`); } last[p] = { tag: now.tag, text }; } return moved; };
  await look('start'); const patch = (p) => () => d.store.update(d.keys[0], p, 'manager');
  const steps = { nothing: () => {}, 'a machine is quiet for too long, the boxes stay': () => { d.clock.t += 11_000; }, 'another plan': () => { writeFileSync(d.cred, JSON.stringify({ claudeAiOauth: { subscriptionType: 'pro', rateLimitTier: 'zz_1x' } })); }, 'a ticket gets a repo': patch({ repo: 'zz-delta' }), 'a ticket gets a new name': patch({ name: 'Bigger cards' }), 'an agent ends and the round is over': async () => { set('state', 'ended', 'zz-build-1')(d.db); await d.r.round(); },
    'a round with no news': async () => { d.clock.t += 500; await d.r.round(); }, 'a flow switch': () => { d.clock.t += 500; d.chainFlow.set('medium', 'zz-owner'); }, '31 s go by': () => { d.clock.t += 31_000; } };
  for (const [what, step] of Object.entries(steps)) { await step(); const moved = await look(what); if (what === 'nothing') assert.equal(moved, 0); else assert.ok(moved, `"${what}" changes an old answer`); }
});

test('PSE-T6 §8 after a failed list read the round is null and the answer is the old one', async (t) => { // T-0328
  const d = await desk(t); assert.ok(Number.isInteger((await d.get('/api/flow')).body.round)); const own = d.db.prepare; d.db.prepare = () => { throw new Error('made-up disk fault'); }; try { await assert.rejects(d.cache.refresh(), /made-up/); } finally { d.db.prepare = own; }
  const a = await d.get('/api/flow'); assert.equal(a.body.round, null); assert.deepEqual(shown(noRound(d, '/api/flow', a.body)), shown(d.want('/api/flow')));
});

test('PSE-T6 §8 many pages at the same time each get their own window, and the board costs no build of its own', async (t) => {
  const d = await desk(t); const b = d.cache.stats().builds; await d.get('/api/flow'); for (let i = 0; i < 3; i++) await d.get('/api/board'); assert.equal(d.cache.stats().builds, b + 1, 'the board reads the kept answer of the default window');
  const asks = [...WINDOWS, ...WINDOWS, ...WINDOWS].map((w, i) => `/api/flow?window=${w}${i % 2 ? '&q=pelican' : ''}`); const got = await Promise.all(asks.map((p) => d.get(p)));
  asks.forEach((p, i) => { assert.equal(got[i].body.window, /window=(\w+)/.exec(p)[1]); assert.deepEqual(shown(noRound(d, p, got[i].body)), shown(d.want(p)), p); });
  const tags = new Map(asks.map((p, i) => [p, got[i].tag])); for (const [p, tag] of tags) for (const q of ['/api/flow?window=5m', '/api/flow?window=48h']) { const same = JSON.stringify({ ...shown(d.want(p)) }) === JSON.stringify({ ...shown(d.want(q)) }); assert.equal((await d.get(q, tag)).status, same ? 304 : 200, `the tag of ${p} on ${q}`); }
});

test('PSE-T6 §9 a caller that writes into its answer changes nobody else\'s', async () => {
  const r = await rig(); const flow = { ...r.flow, tickets: () => r.tickets };
  const spoil = (x, depth = 0) => { if (!x || typeof x !== 'object' || depth > 6) return; for (const v of Object.values(x)) spoil(v, depth + 1); try { if (Array.isArray(x)) x.push('zz-spoiled'); else { for (const k of Object.keys(x)) if (typeof x[k] !== 'object') x[k] = 'zz-spoiled'; x.zz = 1; } } catch { /* frozen: right */ } };
  for (const [path, q] of [['/api/flow', ''], ['/api/flow', 'window=48h&q=zz'], ['/api/flow/usage', '']]) { spoil(api.flowRoute(flow, path, new URLSearchParams(q))); r.same(q, path); }
  r.same('window=6h'); r.same('', '/api/flow/usage'); // nor through the list all answers are made of
});

test('PSE-T6 §10 equal times, empty times and pages of 400: the order is the old one', async () => {
  const fill = (n) => (db) => { for (let i = 0; i < n; i++) { const s = `zz-s${i % 37}`; putAgent(db, { id: `zz-${(i * 7919) % 100003}-${i}`, session: s, parent: i % 5 ? null : `zz-${((i - 1) * 7919) % 100003}-${i - 1}`, kind: i % 5 ? 'lead' : 'helper', state: i % 11 ? 'ended' : 'active',
    last: i % 13 === 0 ? null : NOW - (i % 9) * 20 * MIN, started: i % 4 ? NOW - (i % 6) * 30 * MIN : null, blocked: i % 17 ? null : `zz stop ${i}`, model: ['claude-opus-zz', 'claude-fable-zz', null, 'claude-haiku-zz'][i % 4], cwd: `/work/zz-${i % 8}`, repo: `zz-${i % 8}`, ticket: i % 6 ? null : 'T-0201' }); } };
  for (const n of [399, 400, 401, 950]) {
    const r = await rig({ fill: fill(n) }); for (const w of WINDOWS) r.same(`window=${w}`); assert.equal(r.usage().agents, n);
    r.db.exec('DELETE FROM flow_agent WHERE rowid IN (1, 2, 398, 399, 400, 401, 402) OR rowid % 7 = 3'); r.db.exec("UPDATE flow_agent SET last = NULL, state = 'active' WHERE rowid % 19 = 5"); await r.round(); for (const w of WINDOWS) r.same(`window=${w}`); r.usage(); // holes at the edge of a page
  }
  const tie = await rig({ fill: (db) => { for (const id of ['zz-m', 'zz-a', 'zz-z', 'zz-b']) putAgent(db, { id, last: NOW - 70 * H, started: null }); } }); for (const w of WINDOWS) assert.ok(tie.same(`window=${w}`).newest); // four sessions with one time: which one is the newest
});

test('PSE-T6 §10 an answer given while the list is read again is the old list or the new one, whole', async () => {
  const r = await rig({ fill: (db) => { for (let i = 0; i < 1300; i++) putAgent(db, { id: `zz-${i}`, last: NOW - i * 1000, state: 'ended', ticket: 'T-0201', model: 'claude-opus-zz' }); } }); let n = 0; const none = () => `q=zznone${n++}`; // a new search word each time, so that it is built each time
  const plain = (x) => { const { matches: _m, ...y } = shown(x); return JSON.stringify(y); }; const a = plain(r.old(none())); const ua = JSON.stringify(r.old('', '/api/flow/usage'));
  r.db.exec("UPDATE flow_agent SET state = 'active', name = 'new-' || id, model = 'claude-fable-zz', by_model = '{\"claude-fable-zz\":{\"input\":3,\"output\":0,\"cacheRead\":0,\"cacheWrite\":0}}'"); r.db.exec("DELETE FROM flow_agent WHERE rowid % 3 = 0");
  const b = plain(r.old(none())); const ub = JSON.stringify(r.old('', '/api/flow/usage')); assert.notEqual(a, b);
  let over = false; const run = r.cache.refresh().then(() => { over = true; }); let during = 0;
  do { const got = plain(r.fresh(none())); const u = JSON.stringify(r.fresh('', '/api/flow/usage')); assert.ok(got === a || got === b, 'a mixed answer'); assert.ok(u === ua || u === ub, 'a mixed sum'); if (!over) during++; await turn(); } while (!over);
  await run; assert.ok(during >= 1, 'asked while it was read'); assert.equal(plain(r.fresh(none())), b); assert.equal(JSON.stringify(r.fresh('', '/api/flow/usage')), ub);
});

test('PSE-T6 §11 asked before the first round is over, the board is not shown empty', async () => {
  const r = await rig({ refresh: false }); assert.equal(r.fresh().summary.counts.all, r.old().summary.counts.all); assert.equal(r.fresh('', '/api/flow/usage').total, r.old('', '/api/flow/usage').total);
  await r.round(); r.same(); r.usage();
});

// §12: src/server.mjs started as its owner starts it, on made-up transcripts, with a round each 0.3 s.
const SERVER = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'server.mjs');
const freePort = () => new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
async function start(t, dir, port) {
  const child = spawn(process.execPath, ['--no-warnings', SERVER], { env: { PATH: process.env.PATH, HOME: dir, DESK_CONFIG: join(dir, 'config.json'), DESK_HOME: join(dir, 'board'), DESK_PORT: String(port) } }); t.after(() => child.kill());
  let out = ''; child.stdout.on('data', (c) => (out += c)); child.stderr.on('data', (c) => (out += c)); const gone = new Promise((r) => child.on('exit', r));
  const get = async (path) => { const a = await fetch(`http://127.0.0.1:${port}${path}`, { headers: { 'x-desk-user': 'manager' } }); return a.json(); };
  return { get, out: () => out, stop: () => { child.kill(); return gone; } };
}
async function until(what, fn, ms = 30_000) { const end = Date.now() + ms; for (;;) { const v = await Promise.resolve().then(fn).catch(() => null); if (v) return v; if (Date.now() > end) assert.fail(`waited ${ms} ms: ${what}`); await nap(25); } }

test('PSE-T6 §12 a fault in the middle of a round: the page and the database say the same, and the next good round too', async (t) => {
  const dir = tmp(); const logs = join(dir, 'logs', 'zz-project'); mkdirSync(logs, { recursive: true }); const N = 450, long = new Date(Date.now() - 3 * H); const port = await freePort();
  const line = (i, input) => `${JSON.stringify({ type: 'user', timestamp: long.toISOString(), cwd: `${dir}/none`, gitBranch: 'main', message: { role: 'user', content: `job ${i}` } })}\n${JSON.stringify({ type: 'assistant', timestamp: long.toISOString(), message: { id: `m${i}`, model: 'claude-opus-zz', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: input, output_tokens: 1 } } })}\n`;
  for (let i = 0; i < N; i++) { const f = join(logs, `zz-session-${i}.jsonl`); writeFileSync(f, line(i, 10)); utimesSync(f, long, long); }
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ ...CONFIG, activityDir: join(dir, 'logs'), flow: { ...PINS.flow, refreshMs: 300 } }));
  let d = await start(t, dir, port); const file = join(dir, 'board', 'desk.sqlite'); await until('the first round', async () => (await d.get('/api/flow/usage')).agents === N);
  const db = new DatabaseSync(file, { timeout: 5000 }); t.after(() => db.close()); const at = (n) => db.prepare('SELECT id FROM flow_agent ORDER BY rowid LIMIT 1 OFFSET ?').get(n).id;
  const inStep = async (what) => { const flow = { db, config: { flow: FLOW_CONFIG().flow } }; const part = (x) => { const { counts, active, tokens, ids, figure } = x.summary; return { counts, active, tokens, ids, byTicket: figure.byTicket, none: figure.none, nodes: x.nodes.map((n) => [n.id, n.state, n.label]), repos: x.repos }; };
    for (const w of ['5m', '48h']) assert.deepEqual(part(await d.get(`/api/flow?window=${w}`)), part(onWire(oldRoute(flow, '/api/flow', new URLSearchParams({ window: w })))), `${what}: ${w}`);
    const { plan: _a, ...got } = await d.get('/api/flow/usage'); const { plan: _b, ...want } = onWire(oldRoute(flow, '/api/flow/usage', new URLSearchParams())); assert.deepEqual(got, want, `${what}: usage`); };
  await inStep('a good round');
  // the 320th row refuses to be written; the 4th agent works on: its row is in a part that was closed before
  db.exec(`CREATE TRIGGER zz_fault BEFORE UPDATE ON flow_agent WHEN NEW.id = '${at(319)}' BEGIN SELECT RAISE(ABORT, 'zz planted fault'); END`); const early = at(3), n = Number(early.split('-').at(-1));
  // only a row that changed is written (PSE-T9), so the 320th gets new words too, with its old time: it stays ended, and each round tries it again
  const bad = join(logs, `${at(319)}.jsonl`); writeFileSync(bad, line(Number(at(319).split('-').at(-1)), 8000)); utimesSync(bad, long, long);
  writeFileSync(join(logs, `${early}.jsonl`), line(n, 7000)); await until('the fault is told', () => d.out().includes('zz planted fault'));
  await until('the early part is in the database', () => db.prepare('SELECT state FROM flow_agent WHERE id = ?').get(early).state === 'active'); await nap(900); // three more rounds, each with the fault
  await inStep('after the fault'); assert.equal((await d.get('/api/flow')).summary.active, 1);
  db.exec('DROP TRIGGER zz_fault'); const late = at(330); writeFileSync(join(logs, `${late}.jsonl`), line(Number(late.split('-').at(-1)), 9000)); await until('a good round', () => db.prepare('SELECT state FROM flow_agent WHERE id = ?').get(late).state === 'active'); await nap(900); await inStep('after the next good round');
  // a restart on the filled database: the first answers are not of an empty board
  await d.stop(); d = await start(t, dir, port); const first = await until('the desk is up again', () => d.get('/api/flow/usage')); assert.equal(first.agents, N, 'the first answer after a restart');
});
