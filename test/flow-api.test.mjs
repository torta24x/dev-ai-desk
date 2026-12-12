// Seams: the /api/flow/* routes of createDeskServer (shape, filters, who may see them), the 30 s refresher
// (never two runs at once, a failure logged once and never thrown), and the plan label read from the sign-in file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readdirSync, statSync, utimesSync, writeFileSync } from 'node:fs';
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
