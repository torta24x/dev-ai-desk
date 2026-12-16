// Seams: the /api/flow/* routes of createDeskServer (shape, filters, who may see them), the 30 s refresher
// (never two runs at once, a failure logged once and never thrown), and the plan label read from the sign-in file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openPasscodes } from '../src/auth.mjs';
import { collect } from '../src/collector.mjs';
import { flowRefresher, readPlan, flowRoute } from '../src/flowapi.mjs';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'collector');
const S = '11111111-aaaa-4bbb-8ccc-000000000001';
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const TICKETS = [{ key: 'T-0042', agent: 't-0042-builder', branch: 'feature/t-0042-flow', name: 'Flow collector', ownerWords: 'show me the flow' }];

async function flowDb() {
  const dir = mkdtempSync(join(tmpdir(), 'desk-flowapi-'));
  cpSync(FIX, dir, { recursive: true, verbatimSymlinks: true });
  const now = Date.now();
  const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (n.endsWith('.jsonl')) { const t = new Date(now - 40 * 60_000); utimesSync(p, t, t); } } };
  walk(join(dir, 'projects'));
  const db = new DatabaseSync(':memory:');
  await collect({ db, claudeProjectsDir: join(dir, 'projects'), procRoot: join(dir, 'proc'), now, config: {}, runGit: async () => null, boardTickets: TICKETS });
  return { db, dir };
}
const FAKE_TOKEN = ['sk', 'ant', 'oat01', 'Qq7Qq7Qq7Qq7Qq7Qq7Qq7'].join('-');
function credFile(dir) {
  const f = join(dir, 'credentials.json');
  writeFileSync(f, JSON.stringify({ claudeAiOauth: { accessToken: FAKE_TOKEN, refreshToken: FAKE_TOKEN + 'r', expiresAt: 1, scopes: ['x'], subscriptionType: 'max', rateLimitTier: 'default_claude_max_20x' } }));
  return f;
}
async function serve(t, opts) {
  const server = createDeskServer(openStore(':memory:', CONFIG), opts);
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async (path, user = 'owner', headers = {}) => { const res = await fetch(base + path, { headers: { 'x-desk-user': user, ...headers } }); return { status: res.status, text: await res.text() }; };
  return { get, base };
}
async function local(t) {
  const { db, dir } = await flowDb();
  // the fixture's records are from 2026-11-21: the graph's time window reads this clock, not the wall clock (#119 went red as days passed)
  return serve(t, { flow: { db, config: {}, credentialsFile: credFile(dir), status: () => ({ runs: 1 }), now: () => Date.parse('2026-11-21T10:30:00Z') } });
}
const json = (r) => JSON.parse(r.text);

test('GET /api/flow answers the graph: owner ask, ticket, lead, helpers, next, with model colours and a summary', async (t) => {
  const d = await local(t);
  const r = await d.get('/api/flow'); assert.equal(r.status, 200);
  const f = json(r);
  const kinds = new Set(f.nodes.map((n) => n.kind));
  for (const k of ['ask', 'ticket', 'lead', 'helper', 'next']) assert.ok(kinds.has(k), k);
  assert.ok(f.edges.length > 0);
  assert.ok(f.nodes.filter((n) => n.kind === 'lead' || n.kind === 'helper').every((n) => ['orange', 'green', 'blue'].includes(n.colour)));
  assert.equal(typeof f.summary.active, 'number'); assert.equal(typeof f.summary.chains, 'number'); assert.ok(Array.isArray(f.summary.models));
});

test('GET /api/flow/agents filters by state, and the list leaves the long prompt to the agent page', async (t) => {
  const d = await local(t);
  const all = json(await d.get('/api/flow/agents?state=all'));
  assert.equal(all.length, 4);
  assert.ok(all.every((a) => a.prompt === undefined), 'no full prompt in the list');
  assert.equal(json(await d.get('/api/flow/agents?state=active')).length, 0);
  assert.equal(json(await d.get('/api/flow/agents?state=ended')).length, 4);
  assert.equal(json(await d.get('/api/flow/agents')).length, 0, 'Active is the default');
  assert.equal((await d.get('/api/flow/agents?state=dead')).status, 400);
});

test('GET /api/flow/agents/:id gives doing now, the full prompt, memory, context, tokens, model, branch and files', async (t) => {
  const d = await local(t);
  const a = json(await d.get('/api/flow/agents/a1000000000000001'));
  assert.equal(a.prompt, 'You are t-0042-builder. Write src/collector.mjs on branch feature/t-0042-flow.');
  for (const k of ['doing', 'memKb', 'memScope', 'context', 'tokens', 'model', 'branch', 'files']) assert.ok(k in a, k);
  assert.equal((await d.get('/api/flow/agents/nobody')).status, 404);
  for (const bad of ['..%2F..%2Fetc%2Fpasswd', '%2e%2e', 'a'.repeat(200), "x'%20OR%201=1"]) assert.equal((await d.get('/api/flow/agents/' + bad)).status, 404, bad);
});

test('GET /api/flow/tasks filters by ticket and by model, newest first', async (t) => {
  const d = await local(t);
  const all = json(await d.get('/api/flow/tasks')); assert.ok(all.length >= 1);
  assert.ok(all.every((x) => x.prompt === undefined));
  assert.ok(json(await d.get('/api/flow/tasks?ticket=T-0042')).every((x) => x.ticket === 'T-0042'));
  assert.equal(json(await d.get('/api/flow/tasks?ticket=T-0999')).length, 0);
  const m = all[0].model; assert.ok(json(await d.get('/api/flow/tasks?model=' + encodeURIComponent(m))).every((x) => x.model === m));
  const fin = all.map((x) => x.finished); assert.deepEqual(fin, [...fin].sort((a, b) => b - a));
});

test('GET /api/flow/usage: tokens per model and per source, the plan label only, limits null, never a token', async (t) => {
  const d = await local(t);
  const r = await d.get('/api/flow/usage'); const u = json(r);
  assert.deepEqual(u.plan, { type: 'max', tier: 'default_claude_max_20x' });
  assert.equal(u.limits, null);
  assert.ok(Object.keys(u.byModel).length > 0); assert.ok(Object.keys(u.bySource).length > 0);
  assert.equal(typeof u.since, 'number'); assert.equal(typeof u.lastActivity, 'number');
  for (const bad of [FAKE_TOKEN, 'accessToken', 'refreshToken', 'sk-ant', 'scopes']) assert.ok(!r.text.includes(bad), bad);
});

test('every /api/flow route needs a person on the user list; the public listener ignores x-desk-user', async (t) => {
  const d = await local(t);
  for (const p of ['/api/flow', '/api/flow/agents', '/api/flow/tasks', '/api/flow/usage', `/api/flow/agents/${S}`]) assert.equal((await d.get(p, 'stranger')).status, 403, p);
  const { db, dir } = await flowDb();
  const passcodes = openPasscodes(join(dir, 'passcodes.json')); passcodes.set('owner', 'correct horse battery');
  const pub = await serve(t, { flow: { db, config: {}, credentialsFile: credFile(dir) }, publicMode: true, passcodes });
  for (const p of ['/api/flow', '/api/flow/usage', `/api/flow/agents/${S}`]) assert.equal((await pub.get(p, 'owner')).status, 401, p);
});

test('without a collector the flow routes answer empty, not an error', async (t) => {
  const d = await serve(t, {});
  assert.deepEqual(json(await d.get('/api/flow')).nodes, []);
  assert.deepEqual(json(await d.get('/api/flow/agents?state=all')), []);
  assert.equal(json(await d.get('/api/flow/usage')).limits, null);
});

test('the plan label reads only the two plan keys, and a missing or odd file gives null', () => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-plan-'));
  assert.deepEqual(readPlan(credFile(dir)), { type: 'max', tier: 'default_claude_max_20x' });
  assert.equal(readPlan(join(dir, 'none.json')), null);
  const odd = join(dir, 'odd.json'); writeFileSync(odd, JSON.stringify({ claudeAiOauth: { subscriptionType: FAKE_TOKEN + ' <script>', rateLimitTier: { x: 1 } } }));
  assert.deepEqual(readPlan(odd), { type: null, tier: null });
});

test('the refresher never runs two collections at once, and a failure is logged once and not thrown', async () => {
  let running = 0, most = 0, calls = 0; let release; const logs = [];
  const r = flowRefresher({ everyMs: 30000, log: (m) => logs.push(m), setTimer: () => 0, clearTimer: () => {},
    run: async () => { calls++; running++; most = Math.max(most, running); await new Promise((ok) => { release = ok; }); running--; } });
  const a = r.tick(); const b = r.tick(); const c = r.tick();
  assert.equal(calls, 1); release(); await Promise.all([a, b, c]);
  assert.equal(most, 1); assert.equal(r.status().skipped, 2);
  const bad = flowRefresher({ everyMs: 30000, log: (m) => logs.push(m), setTimer: () => 0, clearTimer: () => {}, run: async () => { throw new Error('disk gone'); } });
  await bad.tick(); await bad.tick(); await bad.tick();
  assert.equal(logs.filter((m) => /disk gone/.test(m)).length, 1);
  assert.equal(bad.status().lastError, 'disk gone');
});

test('the refresher starts in the background, on the configured interval, and stops', async () => {
  const timers = []; let ran = 0;
  const r = flowRefresher({ everyMs: 1234, log: () => {}, run: async () => { ran++; }, setTimer: (fn, ms) => { timers.push({ fn, ms }); return 7; }, clearTimer: (id) => timers.push({ cleared: id }) });
  assert.equal(ran, 0, 'starting never waits for a run');
  await new Promise((ok) => setTimeout(ok, 5)); assert.equal(ran, 1, 'first run soon after start');
  assert.equal(timers[0].ms, 1234);
  await timers[0].fn(); assert.equal(ran, 2);
  r.stop(); assert.deepEqual(timers.at(-1), { cleared: 7 });
});

test('the collector keeps only agents in the folders this board may see (config.repos), as the activity view', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-flowrepo-')); cpSync(FIX, dir, { recursive: true, verbatimSymlinks: true });
  const run = (db, repos) => collect({ db, claudeProjectsDir: join(dir, 'projects'), procRoot: join(dir, 'proc'), config: {}, runGit: async () => null, boardTickets: TICKETS, repos });
  const other = new DatabaseSync(':memory:'); assert.equal((await run(other, ['/home/user/code/other'])).agents, 0);
  const mine = new DatabaseSync(':memory:'); assert.equal((await run(mine, ['/home/user/code/desk/'])).agents, 4);
});

test('adversarial: a long run of word characters in a transcript is masked in linear time, and a huge prompt is cut first', async () => {
  const { redact } = await import('../src/collector.mjs');
  const t0 = Date.now(); redact('a'.repeat(40000) + ' ops@example.org'); assert.ok(Date.now() - t0 < 300, `redact took ${Date.now() - t0} ms`);
  assert.equal(redact('mail ops@example.org now'), 'mail [email] now');
  const dir = mkdtempSync(join(tmpdir(), 'desk-huge-')); const p = join(dir, '-x'); const { mkdirSync } = await import('node:fs'); mkdirSync(p);
  const id = '33333333-3333-4333-8333-333333333333';
  writeFileSync(join(p, id + '.jsonl'), JSON.stringify({ type: 'user', cwd: '/x', timestamp: '2026-11-21T10:00:00Z', message: { role: 'user', content: 'B'.repeat(3_000_000) + ' key ' + FAKE_TOKEN } }) + '\n'
    + JSON.stringify({ type: 'assistant', timestamp: '2026-11-21T10:01:00Z', message: { id: 'm', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 1, output_tokens: 1 } } }) + '\n');
  const db = new DatabaseSync(':memory:'); const t1 = Date.now();
  await collect({ db, claudeProjectsDir: dir, runGit: async () => null, procRoot: join(dir, 'none') });
  assert.ok(Date.now() - t1 < 3000, `collect took ${Date.now() - t1} ms`);
  const body = JSON.stringify(flowRoute({ db, config: {} }, `/api/flow/agents/${id}`, new URLSearchParams()));
  assert.ok(body.length < 30000); assert.ok(!body.includes('sk-ant'));
});

// Review round (code-review medium on cc24d7f..HEAD): findings fixed test first.
function liveCopy() {
  const dir = mkdtempSync(join(tmpdir(), 'desk-live-')); cpSync(FIX, dir, { recursive: true, verbatimSymlinks: true });
  return { dir, projects: join(dir, 'projects'), proc: join(dir, 'proc') };
}
const runOn = (db, f, extra = {}) => collect({ db, claudeProjectsDir: f.projects, procRoot: f.proc, runGit: async () => null, boardTickets: TICKETS, ...extra });

test('review: an agent whose transcript is gone or skipped is not left Active forever', async () => {
  const f = liveCopy(); const db = new DatabaseSync(':memory:');
  await runOn(db, f);
  assert.ok(json({ text: JSON.stringify(flowRoute({ db, config: {} }, '/api/flow/agents', new URLSearchParams('state=active'))) }).length > 0, 'fresh files are active');
  const { rmSync } = await import('node:fs'); rmSync(f.projects, { recursive: true });
  const { mkdirSync } = await import('node:fs'); mkdirSync(f.projects);
  await runOn(db, f);
  assert.equal(flowRoute({ db, config: {} }, '/api/flow/agents', new URLSearchParams('state=active')).length, 0);
});

test('review: narrowing config.repos takes rows of other folders out of every flow route', async () => {
  const f = liveCopy(); const db = new DatabaseSync(':memory:');
  await runOn(db, f); await runOn(db, f, { repos: ['/somewhere/else'] });
  const all = flowRoute({ db, config: {} }, '/api/flow/agents', new URLSearchParams('state=all'));
  assert.equal(all.length, 0); assert.equal(flowRoute({ db, config: {} }, '/api/flow/tasks', new URLSearchParams()).length, 0);
  assert.throws(() => flowRoute({ db, config: {} }, `/api/flow/agents/${S}`, new URLSearchParams()), /no such agent/);
});

test('review: the agents list is capped (latest first) and says how many there are', async () => {
  const { db } = await flowDb();
  const two = flowRoute({ db, config: {} }, '/api/flow/agents', new URLSearchParams('state=all&limit=2'));
  assert.equal(two.length, 2);
  const f = flowRoute({ db, config: {}, now: () => Date.parse('2026-11-21T10:30:00Z') }, '/api/flow', new URLSearchParams()); // the fixture's clock: counts follow the window
  assert.deepEqual(f.summary.counts, { active: 0, ended: 4, all: 4 });
});

test('review: need you counts only open tickets; the legend comes from config colours', async () => {
  const { db } = await flowDb();
  const tickets = () => [{ key: 'T-1', status: 'waiting_owner' }, { key: 'T-2', status: 'building', blocker: true }, { key: 'T-3', status: 'done', blocker: true }, { key: 'T-4', status: 'duplicate', blocker: true }];
  const f = flowRoute({ db, config: { flow: { colours: { orange: ['sonnet'], green: ['opus'] } } }, tickets }, '/api/flow', new URLSearchParams());
  assert.equal(f.summary.needYou, 2);
  assert.deepEqual(f.legend, [{ colour: 'orange', models: ['sonnet'] }, { colour: 'green', models: ['opus'] }, { colour: 'blue', models: ['sonnet'] }, { colour: 'purple', models: ['haiku'] }]);
});

test('review: usage per source names the folder by its last two parts, so same-named folders stay apart', async () => {
  const { db } = await flowDb();
  const u = flowRoute({ db, config: {} }, '/api/flow/usage', new URLSearchParams());
  assert.deepEqual(Object.keys(u.bySource), ['code/desk']);
});

test('adversarial: credential fields named inside a word or written as JSON are masked too', async () => {
  const { redact } = await import('../src/collector.mjs');
  const q = 'Q'.repeat(30);
  assert.equal(redact(`accessToken=${q} next`), 'accessToken=[secret] next');
  assert.equal(redact(`{"refreshToken": "${q}", "x": 1}`), '{"refreshToken": "[secret]", "x": 1}');
  assert.equal(redact(`DESK_PASSCODE: ${q}`), 'DESK_PASSCODE: [secret]');
  assert.equal(redact('the token budget is fine'), 'the token budget is fine');
});

// Δ 2026-12-04 (owner "fix header count"): the top bar's "Agents running" read the transcript scan (/api/board activity),
// the Summary read the Flow collector (/api/flow summary.active): two sources, two numbers. One source now.
test('DDR4-T5 the board header count (/api/board activity.agentsRunning) equals the Activity Summary count (/api/flow summary.active) for the same data', async (t) => {
  const { db, dir } = await flowDb();
  db.prepare("UPDATE flow_agent SET state = 'active' WHERE id IN (SELECT id FROM flow_agent ORDER BY id LIMIT 2)").run();
  const d = await serve(t, { flow: { db, config: {}, credentialsFile: credFile(dir), status: () => ({ runs: 1 }), now: () => Date.parse('2026-11-21T10:30:00Z') } });
  const summary = json(await d.get('/api/flow')).summary.active;
  assert.ok(summary >= 1, `the fixture has running agents (${summary})`);
  assert.equal(json(await d.get('/api/board')).activity.agentsRunning, summary);
});

// ---- T-0043 W1: every agent and box names its repo; ids behind every count (BU-T1, BU-T2, BU-T9) ----
const RNOW = Date.parse('2026-12-07T10:00:00Z');
function repoBoard() {
  const root = mkdtempSync(join(tmpdir(), 'desk-t0043-'));
  const mk = (...p) => { const d = join(root, ...p); mkdirSync(d, { recursive: true }); return d; };
  const erp = mk('code', 'erp'); mk('code', 'erp', '.git'); const desk = mk('code', 'dev-desk'); mk('code', 'dev-desk', '.git'); const loose = mk('scratch');
  const db = new DatabaseSync(':memory:'); flowRoute({ db, config: {} }, '/api/flow/agents', new URLSearchParams()); // creates the tables
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, ticket, model, state, blocked, cwd, branch, files, tokens, by_model, context, started, last, seen_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?)`);
  const agent = (id, { ticket = null, cwd, state = 'ended', blocked = null, model = 'claude-opus-5-5', last = RNOW - 60_000, parent = null } = {}) =>
    ins.run(id, parent ? 'S-' + parent : 'S-' + id, parent, parent ? 'helper' : 'lead', id, ticket, model, state, blocked, cwd, 'main', last - 1000, last, RNOW);
  const task = db.prepare("INSERT INTO flow_task (id, ticket, title, agent, model, finished, took_ms, tokens) VALUES (?,?,?,?,'claude-opus-5-5',?,1,'{}')");
  const tickets = [{ key: 'T-0101', repo: 'personal-dev-desk', status: 'building' }, { key: 'T-0102', repo: '~/code/erp/', status: 'waiting_owner' },
    { key: 'T-0103', repo: 'erp', status: 'building', blocker: true }, { key: 'T-0104', repo: 'erp', status: 'done', blocker: true }];
  return { root, db, erp, desk, loose, agent, task, tickets, route: (path, qs = '') => flowRoute({ db, config: {}, now: () => RNOW, tickets: () => tickets }, path, new URLSearchParams(qs)) };
}

test('BU-T1 /api/flow names every repo with tickets or agents (3 folders, tickets in 2 repos), and every agent box carries its repo', () => {
  const b = repoBoard();
  b.agent('D1', { ticket: 'T-0101', cwd: b.desk, state: 'active' }); b.agent('E1', { cwd: b.erp, state: 'active' }); b.agent('L1', { cwd: b.loose });
  b.agent('D2', { cwd: b.erp, parent: 'D1', ticket: 'T-0101' }); // ticket's repo before its folder
  const f = b.route('/api/flow', 'window=2h');
  assert.deepEqual(f.repos, [{ name: 'dev-desk', agents: 2, tickets: 1 }, { name: 'erp', agents: 1, tickets: 3 }, { name: 'scratch', agents: 1, tickets: 0 }]);
  const repoOf = Object.fromEntries(f.nodes.filter((n) => n.agentId).map((n) => [n.agentId, n.repo]));
  assert.deepEqual(repoOf, { D1: 'dev-desk', D2: 'dev-desk', E1: 'erp', L1: 'scratch' });
  assert.ok(f.nodes.every((n) => 'repo' in n), 'ask, ticket and next boxes carry repo too');
  assert.equal(f.nodes.find((n) => n.id === 'ticket:T-0101').repo, 'dev-desk');
  assert.equal(b.route('/api/flow/agents/E1').repo, 'erp');
});

test('BU-T1 ?repo= leaves only that repo\'s agents and done tasks, each row naming its repo', () => {
  const b = repoBoard();
  b.agent('D1', { ticket: 'T-0101', cwd: b.desk }); b.agent('E1', { cwd: b.erp }); b.agent('L1', { cwd: b.loose });
  b.task.run('D1', 'T-0101', 'a', 'D1', RNOW - 5000); b.task.run('E1', null, 'b', 'E1', RNOW - 4000);
  assert.deepEqual(b.route('/api/flow/agents', 'state=all&repo=erp').map((a) => [a.id, a.repo]), [['E1', 'erp']]);
  assert.deepEqual(b.route('/api/flow/tasks', 'repo=dev-desk').map((t) => [t.id, t.repo]), [['D1', 'dev-desk']]);
  assert.equal(b.route('/api/flow/tasks').length, 2);
  assert.equal(b.route('/api/flow/agents', 'state=all&repo=nothing').length, 0);
});

test('BU-T1 a ticket on main does not own every agent on main (only those it names); an old branch-made link is dropped', async () => {
  // the board knows only these two: T-0042 (named in the prompts) is not one of them, so nothing links by key
  const tickets = [{ key: 'T-0001', branch: 'main', agent: 'manager', repo: 'dev-desk' }, { key: 'T-0050', branch: 'feature/t-0050', agent: 'reviewer' }];
  const db = new DatabaseSync(':memory:'); const f = liveCopy();
  await collect({ db, claudeProjectsDir: f.projects, procRoot: f.proc, runGit: async () => 'main', boardTickets: tickets });
  const ticket = Object.fromEntries(db.prepare('SELECT name, ticket FROM flow_agent').all().map((r) => [r.name, r.ticket]));
  assert.deepEqual(ticket, { 'Desk manager': null, 't-0042-builder': null, 'Run the tests': null, reviewer: 'T-0050' }, 'by name still links');
  db.prepare("UPDATE flow_agent SET ticket = 'T-0001' WHERE name = 'Desk manager'").run(); // stored by the old rule
  db.prepare(`INSERT INTO flow_agent (id, session, kind, name, ticket, state, files, tokens, by_model, context, seen_at)
    VALUES ('M1', 'M1', 'lead', 'manager', 'T-0001', 'ended', '[]', '{}', '{}', 0, 1)`).run(); // the ticket's own agent holds it
  await collect({ db, claudeProjectsDir: f.projects, procRoot: f.proc, runGit: async () => 'main', boardTickets: tickets });
  assert.equal(db.prepare("SELECT ticket FROM flow_agent WHERE name = 'Desk manager'").get().ticket, null);
});

test('BU-T2 tasks-cut-to-500-before-repo-filter: a repo is picked before the 300 agent and 500 task caps', () => {
  const b = repoBoard();
  b.agent('OLD', { cwd: b.desk, last: RNOW - 3_600_000 }); b.task.run('OLD', null, 'old', 'OLD', RNOW - 3_600_000);
  b.db.exec('BEGIN');
  for (let i = 0; i < 520; i++) { b.agent(`E${i}`, { cwd: b.erp, last: RNOW - i }); b.task.run(`E${i}`, null, 't', `E${i}`, RNOW - i); }
  b.db.exec('COMMIT');
  assert.equal(b.route('/api/flow/agents', 'state=all').length, 300);
  assert.deepEqual(b.route('/api/flow/agents', 'state=all&repo=dev-desk').map((a) => a.id), ['OLD']);
  assert.equal(b.route('/api/flow/tasks').length, 500);
  assert.deepEqual(b.route('/api/flow/tasks', 'repo=dev-desk').map((t) => t.id), ['OLD']);
  assert.equal(b.route('/api/flow/tasks', 'repo=erp').length, 500);
});

test('BU-T2 ticket repo text "personal-dev-desk", a path and a folder give one chip; a done task follows its agent, not a stale ticket', () => {
  const b = repoBoard();
  b.agent('D1', { ticket: 'T-0101', cwd: b.loose }); b.agent('D2', { cwd: b.desk });
  b.agent('E1', { cwd: b.erp }); b.task.run('E1', 'T-0101', 'linked wrongly when it finished', 'E1', RNOW - 1000);
  const names = b.route('/api/flow', 'window=2h').repos.map((r) => r.name);
  assert.equal(names.filter((n) => n.includes('dev-desk')).length, 1);
  assert.deepEqual(b.route('/api/flow/tasks', 'repo=erp').map((t) => t.id), ['E1'], 'stale-task-ticket-repo');
});

test('BU-T9 every summary count has the ids behind it; need you lists open blocked and waiting tickets', () => {
  const b = repoBoard();
  b.agent('A1', { cwd: b.erp, state: 'active', model: 'claude-opus-5-5' }); b.agent('A2', { cwd: b.erp, state: 'active', model: 'claude-sonnet-4-6', blocked: 'tool failed' });
  b.agent('A3', { cwd: b.desk, ticket: 'T-0101', model: 'claude-opus-5-5' });
  const s = b.route('/api/flow', 'window=2h').summary;
  assert.deepEqual([...s.ids.active].sort(), ['A1', 'A2']); assert.equal(s.active, s.ids.active.length);
  assert.deepEqual(s.ids.blocked, ['A2']); assert.equal(s.blocked, 1);
  assert.equal(s.ids.chains.length, s.chains); assert.ok(s.ids.chains.every((id) => id.startsWith('ask:')));
  assert.deepEqual([...s.ids.needYou].sort(), ['T-0102', 'T-0103']); assert.equal(s.needYou, 2);
  for (const m of s.models) assert.equal(s.ids.models[m.model].length, m.count, m.model);
  assert.deepEqual(s.ids.models['claude-opus-5-5'], ['A1']);
});

test('BU-T1 the ticket box takes its repo from the store (personal- dropped); no PR field rides along, nothing on the page reads one', async (t) => {
  const store = openStore(':memory:', CONFIG);
  const k = store.createTicket({ name: 'x', ownerWords: 'x', repo: 'personal-dev-desk' }, 'manager').key;
  const { db } = await flowDb();
  db.prepare("UPDATE flow_agent SET ticket = ? WHERE kind = 'lead'").run(k);
  const server = createDeskServer(store, { flow: { db, config: {}, now: () => Date.parse('2026-11-21T10:30:00Z') } });
  const raw = store.get(k); assert.equal(raw.repo, 'personal-dev-desk');
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  store.update(k, { fields: { pr: 42 } }, 'owner');
  const f = await (await fetch(`http://127.0.0.1:${server.address().port}/api/flow`, { headers: { 'x-desk-user': 'owner' } })).json();
  const node = f.nodes.find((n) => n.id === `ticket:${k}`);
  assert.equal('pr' in node, false); assert.equal(node.repo, 'dev-desk');
});

test('BU-T2 repo-all-count-skips-no-repo-agents: agents with no repo are one entry (name null), and ?repo= (empty) lists exactly them', () => {
  const b = repoBoard();
  b.agent('E1', { cwd: b.erp }); b.agent('G1', { cwd: join(b.root, 'gone-worktree') }); b.agent('G2', { cwd: null });
  b.task.run('G1', null, 'x', 'G1', RNOW - 1000); b.task.run('E1', null, 'y', 'E1', RNOW - 2000);
  const f = b.route('/api/flow', 'window=2h');
  assert.deepEqual(f.repos.find((r) => r.name === null), { name: null, agents: 2, tickets: 0 });
  assert.equal(f.repos.reduce((n, r) => n + r.agents, 0), f.summary.counts.all, 'the entries add up to every agent in the window');
  assert.deepEqual(b.route('/api/flow/agents', 'state=all&repo=').map((a) => a.id).sort(), ['G1', 'G2']);
  assert.deepEqual(b.route('/api/flow/tasks', 'repo=').map((t) => t.id), ['G1']);
  assert.equal(b.route('/api/flow/agents', 'state=all').length, 3, 'no repo param: no filter');
  const clean = repoBoard(); clean.agent('E1', { cwd: clean.erp });
  assert.ok(!clean.route('/api/flow', 'window=2h').repos.some((r) => r.name === null), 'no entry when every agent has a repo');
});

test('BU-T12 the gzip and 304 poll still answer, with repos and summary.ids in the body', async (t) => {
  const { gunzipSync } = await import('node:zlib');
  const b = repoBoard(); b.agent('E1', { cwd: b.erp, state: 'active' });
  const d = await serve(t, { flow: { db: b.db, config: {}, status: () => ({ runs: 1 }), now: () => RNOW } });
  const { get: httpGet } = await import('node:http'); // fetch would unzip on its own: read the bytes as sent
  const res = await new Promise((ok, no) => httpGet(d.base + '/api/flow?window=2h', { headers: { 'x-desk-user': 'owner', 'accept-encoding': 'gzip' } }, (r) => {
    const parts = []; r.on('data', (c) => parts.push(c)); r.on('end', () => ok({ status: r.statusCode, headers: r.headers, raw: Buffer.concat(parts) }));
  }).on('error', no));
  assert.equal(res.status, 200); assert.equal(res.headers['content-encoding'], 'gzip');
  const body = JSON.parse(gunzipSync(res.raw).toString('utf8'));
  assert.deepEqual(body.repos, [{ name: 'erp', agents: 1, tickets: 0 }]); assert.deepEqual(body.summary.ids.active, ['E1']);
  const etag = res.headers.etag; assert.ok(etag);
  assert.equal((await fetch(d.base + '/api/flow?window=2h', { headers: { 'x-desk-user': 'owner', 'if-none-match': etag } })).status, 304);
});

test('EXP-T0043 every module a page script imports (./x.js) is served as JavaScript on the local listener and through the passcode door', async (t) => {
  const PUB = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
  const wanted = new Set();
  for (const f of readdirSync(PUB).filter((n) => n.endsWith('.js'))) {
    const src = (await import('node:fs')).readFileSync(join(PUB, f), 'utf8');
    for (const m of src.matchAll(/(?:import|export)\b[^'"]*?from\s+['"]\.\/([\w.-]+\.js)['"]/g)) wanted.add(m[1]);
  }
  assert.ok(wanted.has('flowpick.js'), 'flow.js re-exports the pick helpers');
  const local = await serve(t, {});
  const passcodes = openPasscodes(join(mkdtempSync(join(tmpdir(), 'desk-pass-')), 'passcodes.json')); passcodes.set('owner', 'correct horse battery');
  const pub = await serve(t, { publicMode: true, passcodes });
  const signIn = await fetch(pub.base + '/login', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ user: 'owner', passcode: 'correct horse battery' }) });
  const cookie = (signIn.headers.get('set-cookie') ?? '').split(';')[0]; assert.ok(cookie, 'signed in');
  for (const f of wanted) {
    for (const [name, base, headers] of [['local', local.base, { 'x-desk-user': 'owner' }], ['public', pub.base, { cookie }]]) {
      const r = await fetch(`${base}/${f}`, { headers });
      assert.equal(r.status, 200, `${name} /${f}`); assert.match(r.headers.get('content-type'), /^text\/javascript/, `${name} /${f}`);
    }
  }
});

// review r2 item 2: a picked repo's done tasks are found without reading every task and agent row on each refresh
function counting(db) {
  const read = { flow_task: 0, flow_agent: 0 };
  const wrap = (sql, st) => new Proxy(st, { get: (o, k) => (k === 'all' ? (...a) => { const rows = o.all(...a); const m = /^\s*SELECT[\s\S]*?\bFROM\s+(flow_task|flow_agent)\b/i.exec(sql); if (m) read[m[1]] += rows.length; return rows; } : typeof o[k] === 'function' ? o[k].bind(o) : o[k]) });
  return { read, db: new Proxy(db, { get: (o, k) => (k === 'prepare' ? (sql) => wrap(sql, o.prepare(sql)) : typeof o[k] === 'function' ? o[k].bind(o) : o[k]) }) };
}
test('BU-T2 /api/flow/tasks?repo= reads only the rows it can answer with, and the plain list reads the agents of its 500 tasks only', () => {
  const b = repoBoard();
  b.agent('OLD', { cwd: b.desk, last: RNOW - 3_600_000 }); b.task.run('OLD', null, 'old', 'OLD', RNOW - 3_600_000);
  b.db.exec('BEGIN');
  for (let i = 0; i < 1200; i++) { b.agent(`E${i}`, { cwd: b.erp, last: RNOW - i }); b.task.run(`E${i}`, null, 't', `E${i}`, RNOW - i); }
  b.db.exec('COMMIT');
  // the collector has stored every agent's repo by now
  b.db.prepare("UPDATE flow_agent SET repo = 'erp' WHERE id LIKE 'E%'").run(); b.db.prepare("UPDATE flow_agent SET repo = 'dev-desk' WHERE id = 'OLD'").run();
  const tickets = b.tickets;
  const ask = (c, qs) => flowRoute({ db: c.db, config: {}, now: () => RNOW, tickets: () => tickets }, '/api/flow/tasks', new URLSearchParams(qs));
  let c = counting(b.db);
  assert.deepEqual(ask(c, 'repo=dev-desk').map((t) => [t.id, t.repo]), [['OLD', 'dev-desk']]);
  assert.ok(c.read.flow_task <= 1, `tasks read ${c.read.flow_task}`); assert.ok(c.read.flow_agent <= 1, `agents read ${c.read.flow_agent}`);
  c = counting(b.db);
  const erp = ask(c, 'repo=erp'); assert.equal(erp.length, 500); assert.ok(erp.every((t) => t.repo === 'erp'));
  assert.ok(c.read.flow_task <= 500, `tasks read ${c.read.flow_task}`);
  c = counting(b.db);
  assert.equal(ask(c, '').length, 500);
  assert.ok(c.read.flow_task <= 500 && c.read.flow_agent <= 500, JSON.stringify(c.read));
  c = counting(b.db);
  assert.deepEqual(ask(c, 'repo=').map((t) => t.id), [], 'no repo: none here');
});

test('BU-T1 kept-ticket-dropped-on-reassign: a shared-branch ticket handed to another agent keeps the old agent\'s link until the new agent holds it', async () => {
  const f = liveCopy(); const db = new DatabaseSync(':memory:');
  const run = (agent) => collect({ db, claudeProjectsDir: f.projects, procRoot: f.proc, runGit: async () => 'main', boardTickets: [{ key: 'T-0001', branch: 'main', agent }] });
  const ticketOf = () => Object.fromEntries(db.prepare('SELECT name, ticket FROM flow_agent').all().map((r) => [r.name, r.ticket]));
  await run('Desk manager');
  assert.equal(ticketOf()['Desk manager'], 'T-0001', 'linked by its name'); assert.equal(ticketOf().reviewer, 'T-0001', 'its helper inherits');
  await run('builder'); // reassigned; builder has not run yet
  assert.equal(ticketOf()['Desk manager'], 'T-0001', 'kept'); assert.equal(ticketOf().reviewer, 'T-0001', 'the chain does not regroup as session:');
  db.prepare(`INSERT INTO flow_agent (id, session, kind, name, ticket, state, files, tokens, by_model, context, seen_at)
    VALUES ('B1', 'B1', 'lead', 'builder', 'T-0001', 'active', '[]', '{}', '{}', 0, 1)`).run();
  await run('builder');
  assert.equal(ticketOf()['Desk manager'], null, 'dropped once the new agent holds it');
});

test('BU-T12 two /api/flow polls with no collect between answer the same body but at, and the second with if-none-match is a 304 (server clock)', async (t) => {
  const b = repoBoard(); b.agent('E1', { cwd: b.erp, state: 'active' });
  let runs = 1; const d = await serve(t, { flow: { db: b.db, config: {}, status: () => ({ runs }) } });
  const one = await fetch(d.base + '/api/flow', { headers: { 'x-desk-user': 'owner' } }); const first = await one.json();
  await new Promise((r) => setTimeout(r, 20));
  const two = await fetch(d.base + '/api/flow', { headers: { 'x-desk-user': 'owner' } }); const second = await two.json();
  const { at: _a, ...x } = first; const { at: _b, ...y } = second; assert.deepEqual(x, y);
  assert.equal(one.headers.get('etag'), two.headers.get('etag'));
  assert.equal((await fetch(d.base + '/api/flow', { headers: { 'x-desk-user': 'owner', 'if-none-match': one.headers.get('etag') } })).status, 304);
  runs++; // a collect ran: a new answer
  assert.equal((await fetch(d.base + '/api/flow', { headers: { 'x-desk-user': 'owner', 'if-none-match': one.headers.get('etag') } })).status, 304, 'collector status is not hashed either; the data decides');
});
