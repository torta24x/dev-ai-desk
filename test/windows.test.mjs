// Seams: flowRoute('/api/flow' | '/api/flow/agents' | '/api/flow/tasks', ?window=&q=) over the collector tables.
// Owner 2026-12-04: "past activities or past chains shown in slots ... a drop down: last 5 minutes, last 30 minutes,
// last 2 hours, last 6 hours ... see whether it was functional or not, what has been done, rather than looking at each
// task" + "Second: a search functionality in the graph."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PINS } from './fixtures/pins.mjs'; // T-0425: this test holds what OUR desk shows
import { DatabaseSync } from 'node:sqlite';
import { listAgents, FLOW_WINDOWS, DEFAULT_WINDOW, inWindow } from '../src/collector.mjs';
import { flowRoute } from '../src/flowapi.mjs';

const NOW = Date.parse('2026-12-04T12:00:00Z');
const M = 60_000, H = 60 * M;
const ROWS = [
  // started before the 2 h window, ended inside it
  { id: 'A1', session: 's1', kind: 'lead', name: 'login builder', ticket: 'T-0100', model: 'claude-opus-5-5', state: 'ended', prompt: 'Fix the login page', branch: 'feature/t-0100-login', started: NOW - 3 * H, last: NOW - H },
  { id: 'A2', session: 's1', parent: 'A1', kind: 'helper', name: 'reviewer', description: 'review login diff', ticket: 'T-0100', model: 'claude-fable-5', state: 'ended', blocked: 'API error 529', started: NOW - 90 * M, last: NOW - 80 * M },
  { id: 'B1', session: 's2', kind: 'lead', name: 'css session', model: 'claude-sonnet-5-5', state: 'active', prompt: 'Tidy the CSS', machine: 'mac', started: NOW - 10 * M, last: NOW - 8 * M },
  { id: 'C1', session: 's3', kind: 'lead', name: 'old work', model: 'claude-opus-5-5', state: 'ended', prompt: 'Old thing', started: NOW - 30 * H, last: NOW - 26 * H },
  { id: 'D1', session: 's4', kind: 'lead', name: 'docs pass', model: 'claude-haiku-4-5', state: 'ended', prompt: 'Write docs', started: NOW - 50 * M, last: NOW - 40 * M },
];
function db() {
  const d = new DatabaseSync(':memory:'); listAgents(d); // creates the tables
  const ins = d.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, blocked, prompt, branch, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
  for (const r of ROWS) ins.run(r.id, r.session, r.parent ?? null, r.kind, r.name, r.description ?? null, r.ticket ?? null, r.model, r.state, r.blocked ?? null, r.prompt ?? null, r.branch ?? null, r.started, r.last, NOW, r.machine ?? null);
  d.prepare('INSERT INTO flow_task (id, title, agent, model, finished, took_ms, tokens) VALUES (?,?,?,?,?,?,?)').run('t1', 'recent task', 'x', 'claude-opus-5-5', NOW - 20 * M, 1000, '{}');
  d.prepare('INSERT INTO flow_task (id, title, agent, model, finished, took_ms, tokens) VALUES (?,?,?,?,?,?,?)').run('t2', 'older task', 'x', 'claude-opus-5-5', NOW - 5 * H, 1000, '{}');
  return d;
}
const route = (d, path, qs = '') => flowRoute({ db: d, config: PINS, now: () => NOW, tickets: () => [{ key: 'T-0100', name: 'Login', ownerWords: 'make login work' }] }, path, new URLSearchParams(qs));
const agentIds = (g) => g.nodes.filter((n) => n.kind === 'lead' || n.kind === 'helper').map((n) => n.id).sort();

test('the windows live in one list: 5 min, 30 min, 2 h, 6 h, 12 h, 24 h, 48 h, default 2 h; the graph answer carries them', () => {
  assert.deepEqual(FLOW_WINDOWS.map((w) => w.key), ['5m', '30m', '2h', '6h', '12h', '24h', '48h']);
  assert.equal(DEFAULT_WINDOW, '2h');
  const g = route(db(), '/api/flow');
  assert.equal(g.window, '2h');
  assert.deepEqual(g.windows.map((w) => [w.key, w.label]), FLOW_WINDOWS.map((w) => [w.key, w.label]));
  assert.throws(() => route(db(), '/api/flow', 'window=3d'), /window/);
});

test('window boundaries: an agent is in when it is running or its last record is inside; started before but ended inside counts', () => {
  const from = NOW - 2 * H;
  assert.equal(inWindow({ state: 'ended', started: from - H, last: from }, from), true, 'last exactly on the edge is in');
  assert.equal(inWindow({ state: 'ended', started: from - H, last: from - 1 }, from), false);
  assert.equal(inWindow({ state: 'active', started: from - 9 * H, last: from - 5 * H }, from), true, 'a running agent is always in');
  const d = db();
  assert.deepEqual(agentIds(route(d, '/api/flow', 'window=2h')), ['A1', 'A2', 'B1', 'D1']);
  assert.deepEqual(agentIds(route(d, '/api/flow', 'window=30m')), ['B1']);
  assert.deepEqual(agentIds(route(d, '/api/flow', 'window=5m')), ['B1']);
  assert.deepEqual(agentIds(route(d, '/api/flow', 'window=48h')), ['A1', 'A2', 'B1', 'C1', 'D1']);
  assert.deepEqual(route(d, '/api/flow/agents', 'state=all&window=30m').map((a) => a.id), ['B1']);
  assert.deepEqual(route(d, '/api/flow/agents', 'state=all&window=2h').map((a) => a.id).sort(), ['A1', 'A2', 'B1', 'D1']);
  assert.deepEqual(route(d, '/api/flow/tasks', 'window=2h').map((t) => t.id), ['t1']);
  assert.deepEqual(route(d, '/api/flow/tasks', 'window=6h').map((t) => t.id), ['t1', 't2']);
  assert.deepEqual(route(d, '/api/flow', 'window=30m').summary.counts, { active: 1, ended: 0, all: 1 }, 'chip counts follow the window');
});

test('window summary: chains started, done, failed, running; agents by model; tasks done; failures newest first', () => {
  const s = route(db(), '/api/flow', 'window=2h').windowSummary;
  assert.deepEqual(s.chains, { total: 3, started: 2, done: 1, failed: 1, running: 1 }); // T-0100 started before the window
  assert.deepEqual(s.models.map((m) => [m.model, m.count, m.colour]).sort(), [['claude-fable-5', 1, 'orange'], ['claude-haiku-4-5', 1, 'purple'], ['claude-opus-5-5', 1, 'green'], ['claude-sonnet-5-5', 1, 'blue']]);
  assert.equal(s.tasksDone, 1);
  assert.deepEqual(s.failures.map((f) => [f.id, f.name, f.blocked]), [['A2', 'reviewer', 'API error 529']]);
  const wide = route(db(), '/api/flow', 'window=48h').windowSummary;
  assert.deepEqual(wide.chains, { total: 4, started: 4, done: 2, failed: 1, running: 1 });
  assert.equal(wide.tasksDone, 2);
});

test('search ?q= marks matching graph nodes on each field: name, task title, ask line, branch, ticket, model, machine', () => {
  const d = db();
  const hits = (q, w = '48h') => route(d, '/api/flow', `window=${w}&q=${encodeURIComponent(q)}`).matches.filter((id) => ROWS.some((r) => r.id === id)).sort();
  assert.deepEqual(hits('login builder'), ['A1']);
  assert.deepEqual(hits('review login diff'), ['A2']);
  assert.deepEqual(hits('tidy the css'), ['B1']);
  assert.deepEqual(hits('feature/t-0100'), ['A1']);
  assert.deepEqual(hits('t-0100'), ['A1', 'A2']);
  assert.deepEqual(hits('Fable 5'), ['A2'], 'the model as the page shows it');
  assert.deepEqual(hits('sonnet'), ['B1']);
  assert.deepEqual(hits('mac'), ['B1']);
  assert.deepEqual(hits('qserver').length, 4);
  assert.deepEqual(hits('old work', '2h'), [], 'search stays inside the window');
  assert.deepEqual(hits('old work', '48h'), ['C1']);
  const g = route(d, '/api/flow', 'window=48h&q=t-0100');
  assert.ok(g.matches.includes('ticket:T-0100'), 'the ticket node matches its own key');
  assert.deepEqual(route(d, '/api/flow', 'window=48h').matches, [], 'no query, no matches');
  assert.equal(g.nodes.length, route(d, '/api/flow', 'window=48h').nodes.length, 'search marks; it never hides nodes');
});

test('a window with nothing in it still shows the newest chain, its nodes marked newest; the summary stays the window only', () => {
  const d = db(); d.prepare("UPDATE flow_agent SET state = 'ended'").run();
  const g = route(d, '/api/flow', 'window=5m');
  assert.deepEqual(agentIds(g), ['B1'], 'the newest chain (B1, last record 8 min ago) is shown');
  assert.ok(g.nodes.filter((n) => n.kind === 'lead' || n.kind === 'helper').every((n) => n.newest === true));
  assert.deepEqual(g.newest, { outside: true, last: NOW - 8 * M });
  assert.equal(g.windowSummary.chains.total, 0, 'the summary counts the window only');
  assert.deepEqual(route(d, '/api/flow/agents', 'state=all&window=5m').map((a) => [a.id, a.newest]), [['B1', true]], 'the agents list shows it too');
  const busy = route(db(), '/api/flow', 'window=30m');
  assert.equal(busy.newest, null, 'nothing is added when the window has its own chains');
  assert.ok(busy.nodes.every((n) => !n.newest));
});

test('a chain still running with a blocked helper counts as failed, so a failure is never hidden behind running', () => {
  const d = db();
  d.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, model, state, blocked, files, tokens, by_model, context, started, last, seen_at)
    VALUES ('B2','s2','B1','helper','css checker','claude-opus-5-5','ended','tool failed','[]','{}','{}',0,?,?,?)`).run(NOW - 9 * M, NOW - 7 * M, NOW);
  const s = route(d, '/api/flow', 'window=2h').windowSummary;
  assert.deepEqual(s.chains, { total: 3, started: 2, done: 1, failed: 2, running: 0 });
  assert.deepEqual(s.failures.map((f) => f.id), ['B2', 'A2'], 'newest first');
});
