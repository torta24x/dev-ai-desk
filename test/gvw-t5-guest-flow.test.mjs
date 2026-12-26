// GVW-T5 [sev:high] Dev Desk T-0256: the Flow answers of a guest hold the open projects alone, and each count is its ids.
// Lead (not owner words): "a guest gets nothing of private projects and no folder path, command or machine address, in any
// answer. It must be live before the sign-in of T-0269 is switched on."
// Owner (12-25, T-0247 H4): "there will be two different kind of user. One is a view user who cannot make any change, gather
// with the admin".
// The bodies are made by the real flowRoute from the rows below. Every id a guest may not get begins with zz-hid-.
// GVW-T5 s1 the boxes kept. s2 no arrow to or from a dropped box, all others there; a dropped blocked helper marks no box.
// GVW-T5 s3 counts and the ids behind them. s4 repos, window summary, details, search. s5 machines, collector, folders: gone.
// GVW-T5 s6 a quiet window: no time of a hidden agent. s7 the agents list. s8 done tasks. s9 one agent. s10 usage. s11 no collector.
// GVW-T5 s13 the own home of an agent counts, not its ticket alone. s14 search and machine tell nothing hidden. s15 a hidden lead outside
// the window is not named. s16 the cut at 300 and 500 comes after the pick. s17 all projects open: the owner's numbers.
// GVW-T5 s18 guard: an owner gets the bytes of before, also after a guest asked with the same cache.
// GVW-T5 s12 through the door: raw text of all five answers, the 404 of a hidden agent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { flowRoute, openFlowCache } from '../src/flowapi.mjs';
import { flowRoute as oldRoute } from './fixtures/pse/flowapi-cbcd13b.mjs';
import { FLOW_CONFIG, H, MIN, openDb, putAgent, putTask } from './fixtures/pse/flow-rows.mjs';

const load = (file) => import(file).catch((e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; });
const FLOW = await load('../src/guest-flow.mjs'), DOOR = await load('../src/guest-view.mjs');
const fn = (from, name) => { assert.equal(typeof from[name], 'function', `${name} is there`); return from[name]; };
const freeze = (v) => { if (v && typeof v === 'object') { Object.freeze(v); Object.values(v).forEach(freeze); } return v; }; // a kept answer is shared: a write into it throws
const NOW = Date.parse('2026-12-25T09:00:00Z');
const OPUS = 'claude-opus-zz', SONNET = 'claude-sonnet-zz', HAIKU = 'claude-haiku-zz', FABLE = 'claude-fable-zz';
const HUGE = { input: 9000000, output: 0, cacheRead: 0, cacheWrite: 0 };
const PRIVATE = ['zz-hid-', 'zz-secret', 'zz-stray', 'zz-box', '/work/', '9000000']; // no guest text may hold one

const ticket = (key, repo, status, more = {}) => ({ key, repo, status, name: `Made up ${key}`, ownerWords: `made up words of ${key}`, agent: null, branch: null, blocker: false, promptLoop: null, createdAt: null, chainSkips: null, chainFlow: null, fields: {}, ...more });
const TICKETS = freeze([ticket('T-0301', 'zz-open', 'building'), ticket('T-0302', 'zz-secret', 'waiting_owner'), ticket('T-0303', 'zz-stray', 'waiting_owner'), ticket('T-0304', null, 'waiting_owner'),
  ticket('T-0305', 'zz-open', 'waiting_owner'), ticket('T-0306', 'zz-open', 'building', { blocker: true, fields: { blocker: 'made up' } }), ticket('T-0307', 'zz-open', 'done', { blocker: true, fields: { blocker: 'made up' } })]);
const CONFIG = { users: ['zz-owner', 'zz-guest'], owners: ['zz-owner'], branches: { repos: [{ name: 'zz-open', dir: '/work/zz-open', private: false }, { name: 'zz-secret', dir: '/work/zz-secret', private: true }] } };
// the see of SEAMS.md, by hand, so these cases do not hang on the door
const open = (n) => n === 'zz-open'; const keyOpen = (k) => ['T-0301', 'T-0305', 'T-0306', 'T-0307'].includes(k);
const SEE = { guest: true, open, ticketOpen: (t) => open(t?.repo), keyOpen, rowOpen: ({ repo, ticket: k }) => open(repo) && (!k || keyOpen(k)), openTickets: () => TICKETS.filter((t) => open(t.repo)), scrub: (v) => v };

function rows(db) {
  const live = (id, o) => putAgent(db, { id, state: 'active', repo: 'zz-open', started: NOW - 50 * MIN, last: NOW - 5000, ...o });
  // a guest gets these five
  live('zz-lead', { ticket: 'T-0301', description: 'needle one', model: OPUS, last: NOW - 4000 });
  live('zz-build', { session: 'zz-lead', parent: 'zz-lead', kind: 'helper', ticket: 'T-0301', name: 'build T-0301: W1 cards', model: SONNET, machine: 'zz-box', cwd: 'zz-box/zz-secret', files: ['/work/zz-open/a.txt'], prompt: `Build it\n${'long '.repeat(200)}end`, result: `${'r'.repeat(400)} # done` });
  putAgent(db, { id: 'zz-plan', session: 'zz-lead', parent: 'zz-lead', kind: 'helper', ticket: 'T-0301', name: 'plan T-0301 r1: cards', model: FABLE, repo: 'zz-open', blocked: 'made up\nlimit', started: NOW - 60 * MIN, last: NOW - 40 * MIN, result: '4 passed, 1 failed' });
  live('zz-free', { model: OPUS, prompt: 'Tidy the notes', last: NOW - 6000 });
  live('zz-wide', { session: 'zz-hid-lone', parent: 'zz-hid-lone', kind: 'helper', model: HAIKU, last: NOW - 7000 }); // its lead works in a private project
  // and none of these
  live('zz-hid-p1', { ticket: 'T-0302', repo: 'zz-secret', cwd: '/work/zz-secret', description: 'needle two', model: OPUS, tokens: HUGE });
  live('zz-hid-p2', { session: 'zz-hid-p1', parent: 'zz-hid-p1', kind: 'helper', ticket: 'T-0302', description: 'needle three', model: SONNET, blocked: 'made up' }); // stored in the open folder, on a private ticket
  live('zz-hid-x1', { ticket: 'T-0303', repo: 'zz-stray', cwd: '/work/zz-stray', model: OPUS });
  putAgent(db, { id: 'zz-hid-n1', ticket: 'T-0304', repo: 'zz-open', model: OPUS, blocked: 'made up', started: NOW - 30 * MIN, last: NOW - 20 * MIN }); // its ticket names no project
  live('zz-hid-gone', { ticket: 'T-0399', model: OPUS }); // a ticket that is not there
  live('zz-hid-lone', { repo: 'zz-secret', cwd: '/work/zz-secret', model: OPUS, last: NOW - 1000, mem_kb: 777123, peak_mem_kb: 888123 }); // no ticket, private folder
  live('zz-hid-kid', { session: 'zz-free', parent: 'zz-free', kind: 'helper', repo: 'zz-secret', cwd: '/work/zz-secret', model: SONNET, blocked: 'made up' });
  live('zz-hid-none', { repo: null, cwd: null, model: OPUS });
  putTask(db, { id: 'zz-plan', finished: NOW - 40 * MIN, ticket: 'T-0301' }); putTask(db, { id: 'zz-free', finished: NOW - 50 * MIN }); putTask(db, { id: 'zz-left', finished: NOW - 55 * MIN, ticket: 'T-0305' });
  for (const [id, key] of [['zz-hid-p1', 'T-0302'], ['zz-hid-x1', 'T-0303'], ['zz-hid-n1', 'T-0304'], ['zz-hid-lone', null], ['zz-hid-late', 'T-0302'], ['zz-hid-lost', null]]) putTask(db, { id, finished: NOW - 10 * MIN, ticket: key });
}
const KEPT = ['zz-build', 'zz-free', 'zz-lead', 'zz-plan', 'zz-wide'];
function rig(t, { fill = rows, tickets = TICKETS } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'desk-gvw5-')); const db = openDb(); fill(db, dir); t.after(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });
  writeFileSync(join(dir, 'zz-box.json'), '{"agents":[]}');
  const config = FLOW_CONFIG(); config.flow.look = 'r14';
  const flow = { db, config, inboxDir: dir, now: () => NOW, tickets: () => tickets, status: () => ({ runs: 7, skipped: 2, lastError: 'cannot open /work/zz-secret/x', lastMs: 31, lastAt: NOW - 9000, running: false }) };
  const get = (path, query = '') => freeze(JSON.parse(JSON.stringify(flowRoute(flow, path, new URLSearchParams(query)))));
  get.flow = flow; get.guest = (path, query = '', see = SEE) => asGuest(flow, path, query, see); // the very object of the route, not a copy
  return get;
}
const FILTER = { '/api/flow': 'guestFlow', '/api/flow/agents': 'guestFlowAgents', '/api/flow/tasks': 'guestFlowTasks', '/api/flow/usage': 'guestFlowUsage' };
function asGuest(flow, path, query, see) {
  let body; try { body = freeze(flowRoute(flow, path, new URLSearchParams(query), { see })); } catch (e) { if (e.code !== 'not_found') throw e; return null; } // an unknown id
  return fn(FLOW, FILTER[path] ?? 'guestFlowAgent')(body, see);
}
const flowOf = (t, query = '', more) => { const get = rig(t, more); return { owner: get('/api/flow', query), guest: get.guest('/api/flow', query) }; };
const agentIds = (body) => body.nodes.filter((n) => n.agentId).map((n) => n.agentId).sort();
const clean = (body, name) => { const text = JSON.stringify(body); for (const w of PRIVATE) assert.equal(text.includes(w), false, `${name} holds ${w}`); };

test('GVW-T5 s1 the boxes of open projects stay, all others go', (t) => {
  const { owner, guest } = flowOf(t);
  assert.equal(agentIds(owner).length, 13, 'the owner has all thirteen agents');
  assert.deepEqual(agentIds(guest), KEPT);
  for (const n of guest.nodes) { assert.equal(n.repo, 'zz-open', n.id); assert.ok(n.ticket === null || n.ticket === 'T-0301', `${n.id} is of ${n.ticket}`); }
  const ids = guest.nodes.map((n) => n.id); for (const id of ['ask:T-0301', 'ticket:T-0301', 'next:T-0301', 'ask:session:zz-free', 'next:session:zz-free']) assert.ok(ids.includes(id), `${id} is there`);
  assert.ok(owner.nodes.some((n) => n.kind === 'stage' && n.ticket === 'T-0301')); assert.equal(guest.nodes.filter((n) => n.kind === 'stage').length, owner.nodes.filter((n) => n.kind === 'stage' && n.ticket === 'T-0301').length, 'the empty steps of an open chain stay');
});

test('GVW-T5 s2 no arrow to or from a dropped box; the arrows between kept boxes stay', (t) => {
  const { owner, guest } = flowOf(t); const has = (b, from, to) => b.edges.some((e) => e.from === from && e.to === to);
  assert.ok(has(owner, 'zz-hid-lone', 'zz-wide') && has(owner, 'zz-free', 'zz-hid-kid'), 'the owner has an arrow over the border, each way');
  const ids = new Set(guest.nodes.map((n) => n.id)); for (const e of guest.edges) assert.ok(ids.has(e.from) && ids.has(e.to), `${e.from} to ${e.to} has a dropped end`);
  assert.ok(has(guest, 'ask:T-0301', 'ticket:T-0301') && has(guest, 'ask:session:zz-free', 'zz-free'));
  const within = owner.edges.filter((e) => [e.from, e.to].every((x) => KEPT.includes(x) || /T-0301|session:zz-free/.test(x)));
  assert.ok(within.length > 5); assert.equal(guest.edges.length, within.length);
  const next = (b) => b.nodes.find((n) => n.id === 'next:session:zz-free'); assert.equal(next(owner).blocked, true);
  assert.deepEqual([next(guest).blocked, next(guest).label], [false, 'running'], 'the blocker of a hidden helper does not show on its lead');
});

test('GVW-T5 s3 each count of the summary is the list of ids behind it', (t) => {
  const { owner, guest } = flowOf(t); const s = guest.summary, sorted = (x) => [...x].sort();
  assert.deepEqual([owner.summary.active, owner.summary.blocked, owner.summary.needYou], [11, 4, 5]);
  assert.deepEqual([s.active, s.blocked, s.chains, s.needYou], [4, 1, 2, 2]);
  assert.deepEqual([sorted(s.ids.active), s.ids.blocked, sorted(s.ids.chains), sorted(s.ids.needYou)], [['zz-build', 'zz-free', 'zz-lead', 'zz-wide'], ['zz-plan'], ['ask:T-0301', 'ask:session:zz-free'], ['T-0305', 'T-0306']]);
  assert.deepEqual(Object.fromEntries(s.models.map((m) => [m.model, m.count])), { [OPUS]: 2, [SONNET]: 1, [HAIKU]: 1 });
  assert.deepEqual(Object.fromEntries(Object.entries(s.ids.models).map(([m, ids]) => [m, sorted(ids)])), { [OPUS]: ['zz-free', 'zz-lead'], [SONNET]: ['zz-build'], [HAIKU]: ['zz-wide'] });
  assert.deepEqual(s.counts, { active: 4, ended: 1, all: 5 });
  assert.equal(s.tokens, null, 'the token sum of hidden work is not known to a guest');
  assert.deepEqual([s.figure.agents, s.figure.tickets, s.figure.byTicket, s.figure.at], [2, 1, { 'T-0301': 2 }, NOW - 9000]);
  assert.match(s.figure.text, /^2 agents on 1 ticket(, 0 with no ticket)?$/); assert.ok(!s.figure.none);
});

test('GVW-T5 s4 projects, window summary, details and search are of the kept agents', (t) => {
  const { owner, guest } = flowOf(t, 'q=needle'); const w = guest.windowSummary;
  assert.equal(owner.repos.find((r) => r.name === 'zz-open').agents, 7, 'the owner counts two agents of the open folder whose tickets a guest does not see');
  assert.deepEqual(guest.repos, [{ name: 'zz-open', agents: 5, tickets: 4 }]);
  assert.deepEqual(w.chains, { total: 2, started: null, done: null, failed: null, running: null }); assert.equal(w.tasksDone, null);
  assert.deepEqual(Object.fromEntries(w.models.map((m) => [m.model, m.count])), { [OPUS]: 2, [SONNET]: 1, [HAIKU]: 1, [FABLE]: 1 });
  assert.deepEqual(w.failures.map((f) => [f.id, 'machine' in f]), [['zz-plan', false]]);
  assert.deepEqual(Object.keys(guest.detail).sort(), KEPT); assert.deepEqual(guest.detail['zz-plan'].runCounts, { pass: 4, fail: 1 });
  assert.equal(owner.matches.length, 3); assert.deepEqual(guest.matches, ['zz-lead']);
  const crowd = flowOf(t, '', { fill: (db) => { rows(db); for (let i = 0; i < 6; i++) putAgent(db, { id: `zz-hid-f${i}`, ticket: 'T-0302', repo: 'zz-secret', blocked: 'made up', started: NOW - 9 * MIN, last: NOW - i * MIN }); } });
  assert.equal(crowd.owner.windowSummary.failures.some((f) => f.id === 'zz-plan'), false, 'the owner reads the newest five'); assert.deepEqual(crowd.guest.windowSummary.failures.map((f) => f.id), ['zz-plan'], 'newer hidden failures do not push the open one out');
  assert.deepEqual([guest.look, guest.window, guest.windows, guest.legend], ['r14', '2h', owner.windows, owner.legend], 'what names no work stays');
});

test('GVW-T5 s5 no machine, no collector fault, no folder in the answer', (t) => {
  const { owner, guest } = flowOf(t); assert.equal(owner.machines.length, 1);
  assert.deepEqual(guest.machines, []); assert.deepEqual(guest.collector, { runs: 7, lastAt: NOW - 9000, running: false });
  assert.equal(guest.newest, null); clean(guest, '/api/flow');
});

test('GVW-T5 s6 a quiet window tells no time of a hidden agent', (t) => {
  const quiet = (id, repo, hours, more) => (db) => putAgent(db, { id, session: 'zz-s', repo, cwd: null, started: NOW - (hours + 1) * H, last: NOW - hours * H, ...more });
  const both = (...f) => ({ fill: (db) => f.forEach((x) => x(db)) });
  const hidden = flowOf(t, '', both(quiet('zz-hid-a', 'zz-secret', 5)));
  assert.equal(hidden.owner.newest.last, NOW - 5 * H); assert.deepEqual([hidden.guest.newest, hidden.guest.nodes, hidden.guest.summary.chains], [null, [], 0]);
  const mixed = flowOf(t, '', both(quiet('zz-hid-a', 'zz-secret', 5), quiet('zz-kept', 'zz-open', 6, { parent: 'zz-hid-a', kind: 'helper' })));
  assert.deepEqual(agentIds(mixed.guest), ['zz-kept']); assert.equal(JSON.stringify(mixed.guest).includes(String(NOW - 5 * H)), false, 'the last minute of the hidden agent is not told');
  const ours = flowOf(t, '', both(quiet('zz-kept', 'zz-open', 6)));
  assert.deepEqual(ours.guest.newest, { outside: true, last: NOW - 6 * H }); assert.deepEqual(agentIds(ours.guest), ['zz-kept']);
});

const HIDDEN_KEYS = ['cwd', 'files', 'machine', 'session'];
test('GVW-T5 s7 the agents list: rows of open projects and tickets, in the same order, without place and session', (t) => {
  const get = rig(t); const owner = get('/api/flow/agents', 'state=all'); assert.equal(owner.length, 13);
  const guest = get.guest('/api/flow/agents', 'state=all');
  assert.deepEqual(guest.map((a) => a.id), ['zz-lead', 'zz-build', 'zz-free', 'zz-wide', 'zz-plan']);
  for (const a of guest) for (const k of HIDDEN_KEYS) assert.equal(k in a, false, `${a.id} has ${k}`);
  assert.deepEqual([guest[1].repo, guest[1].ticket, guest[1].model, guest[1].state, guest[1].name], ['zz-open', 'T-0301', SONNET, 'active', 'build T-0301: W1 cards']);
  clean(guest, '/api/flow/agents'); // the id of a hidden lead is not told by its helper either
});

test('GVW-T5 s8 done tasks: those of open projects', (t) => {
  const get = rig(t); const owner = get('/api/flow/tasks'); assert.equal(owner.length, 9);
  const guest = get.guest('/api/flow/tasks'); // zz-left has no agent row, so its home is not known
  assert.deepEqual(guest.map((x) => [x.id, x.ticket, x.repo]), [['zz-plan', 'T-0301', 'zz-open'], ['zz-free', null, 'zz-open']]);
  for (const x of guest) for (const k of HIDDEN_KEYS) assert.equal(k in x, false, `${x.id} has ${k}`);
  clean(guest, '/api/flow/tasks');
});

test('GVW-T5 s9 one agent: with prompt and result when open, nothing when hidden', (t) => {
  const get = rig(t); const one = (id) => get.guest(`/api/flow/agents/${id}`);
  const a = one('zz-build'); assert.deepEqual([a.id, a.repo, a.prompt.length, a.result.length], ['zz-build', 'zz-open', 1012, 407]);
  for (const k of HIDDEN_KEYS) assert.equal(k in a, false, `it has ${k}`); clean(a, 'one agent'); 
  const wide = one('zz-wide'); assert.equal(get('/api/flow/agents/zz-wide').memKb, 777123, 'a helper is answered with the memory of its lead'); clean(wide, 'a helper of a hidden lead');
  assert.equal(/777123|888123/.test(JSON.stringify(wide)), false, 'the memory of a hidden session is not told by its helper');
  for (const id of ['zz-hid-p1', 'zz-hid-p2', 'zz-hid-x1', 'zz-hid-n1', 'zz-hid-gone', 'zz-hid-lone', 'zz-hid-kid', 'zz-hid-none']) assert.equal(one(id), null, id);
});

const EMPTY_USAGE = { plan: null, limits: null, limitsNote: 'not readable on this machine', byModel: {}, bySource: {}, total: 0, cacheRead: 0, agents: 0, sessions: 0, since: null, lastActivity: null };
test('GVW-T5 s10 usage: the empty shape, no plan', (t) => {
  const get = rig(t); const owner = get('/api/flow/usage'); assert.ok(owner.total > 9000000 && Object.keys(owner.bySource).length > 1);
  assert.deepEqual(get.guest('/api/flow/usage'), EMPTY_USAGE);
  assert.deepEqual(fn(FLOW, 'guestFlowUsage')({ ...owner, plan: { type: 'max', tier: 'zz_20x' } }, SEE), EMPTY_USAGE);
});

test('GVW-T5 s11 no collector: an empty graph, and no figure', () => {
  const guest = asGuest(null, '/api/flow', '', SEE); assert.deepEqual([guest.nodes, guest.edges, guest.summary.figure, guest.summary.tokens], [[], [], null, null]);
  assert.deepEqual(asGuest(null, '/api/flow/agents', '', SEE), []); assert.deepEqual(asGuest(null, '/api/flow/tasks', '', SEE), []);
});

// The real door: what flowRoute gives a guest, then see.answer. tickets: the board.
const doorOf = (tickets = TICKETS, who = 'zz-guest') => fn(DOOR, 'guestSee')(CONFIG, { who, publicMode: true, tickets: () => tickets });
function through(flow, path, query = '', tickets = TICKETS) {
  const see = doorOf(tickets); let status = 200, body;
  try { body = freeze(flowRoute(flow, path, new URLSearchParams(query), { see })); } catch (e) { if (e.code !== 'not_found') throw e; status = 404; body = { error: e.code, message: e.message, reason: e.reason }; } // as server.mjs sends a refusal
  return see.answer('GET', path, status, body);
}
test('GVW-T5 s12 through the door: the raw text of each answer is clean, a hidden agent is an unknown one', (t) => {
  const { flow } = rig(t); const ask = (path, query) => { const r = through(flow, path, query); assert.equal(r.status, 200, path); clean(r.body, path); return r.body; };
  assert.deepEqual(agentIds(ask('/api/flow')), KEPT); assert.equal(ask('/api/flow/agents', 'state=all').length, 5); assert.equal(ask('/api/flow/tasks').length, 2);
  assert.equal(ask('/api/flow/agents/zz-build').id, 'zz-build'); assert.deepEqual(ask('/api/flow/usage'), EMPTY_USAGE);
  for (const id of ['zz-hid-p1', 'zz-hid-lone', 'zz-nobody']) assert.deepEqual(through(flow, `/api/flow/agents/${id}`), { status: 404, body: { error: 'not_found', message: 'no such agent', reason: 'No such ticket' } }, id);
});

const at = (min) => NOW - min * MIN;
const agent = (db, id, o) => putAgent(db, { id, state: 'active', repo: 'zz-open', started: at(50), last: at(1), ...o });
// On the open ticket T-0301: agents of its own project, of a private one, and of no known home.
function homes(db, dir) {
  mkdirSync(join(dir, 'zz-open', '.git'), { recursive: true });
  agent(db, 'zz-lead', { ticket: 'T-0301' }); agent(db, 'zz-folder', { ticket: 'T-0301', repo: null, cwd: join(dir, 'zz-open') }); // its project is read from its folder
  const guest = (id, o) => agent(db, id, { session: 'zz-lead', parent: 'zz-lead', kind: 'helper', ticket: 'T-0301', blocked: 'made up', last: at(2), ...o });
  guest('zz-hid-w', { repo: 'zz-secret', cwd: '/work/zz-secret' }); guest('zz-hid-u', { repo: null, cwd: null }); guest('zz-hid-g', { repo: null, cwd: '/zz-not-there/zz-open' });
  for (const [i, id] of ['zz-lead', 'zz-hid-w', 'zz-hid-u', 'zz-hid-g'].entries()) putTask(db, { id, finished: at(3 + i), ticket: 'T-0301' });
}
test('GVW-T5 s13a an agent of a private project on an open ticket: not in the graph and not in its numbers', (t) => {
  const { owner, guest } = flowOf(t, '', { fill: homes }); assert.equal(agentIds(owner).length, 5);
  assert.deepEqual(agentIds(guest), ['zz-folder', 'zz-lead']); assert.deepEqual([guest.summary.active, guest.summary.blocked, guest.summary.counts.all], [2, 0, 2]);
  assert.deepEqual(guest.summary.figure.byTicket, { 'T-0301': 2 }); assert.deepEqual(guest.windowSummary.failures, []); clean(guest, 'flow');
});
test('GVW-T5 s13b nor in the agents list', (t) => assert.deepEqual(rig(t, { fill: homes }).guest('/api/flow/agents', 'state=all').map((a) => a.id).sort(), ['zz-folder', 'zz-lead']));
test('GVW-T5 s13c nor in the done tasks', (t) => assert.deepEqual(rig(t, { fill: homes }).guest('/api/flow/tasks').map((a) => a.id), ['zz-lead']));
test('GVW-T5 s13d and its own address answers as an unknown id', (t) => {
  const { flow } = rig(t, { fill: homes }); assert.equal(through(flow, '/api/flow/agents/zz-folder').status, 200);
  const unknown = through(flow, '/api/flow/agents/zz-nobody'); for (const id of ['zz-hid-w', 'zz-hid-u', 'zz-hid-g']) assert.deepEqual(through(flow, `/api/flow/agents/${id}`), unknown, id);
});

// Open agents whose own words name hidden things: the scrub takes them out of the answer, and the search must not give them back.
const talk = (db) => {
  agent(db, 'zz-lead', { ticket: 'T-0301', machine: 'zz-box', description: 'pelican work after T-0302 for zz-secret', prompt: 'Read /srv/zz-vault/plan.txt at 10.9.8.7 first' });
  agent(db, 'zz-free', { branch: 'feature/zz-secret-pelican', prompt: 'Ask on 10.9.8.7' }); agent(db, 'zz-hid-p1', { ticket: 'T-0302', repo: 'zz-secret', description: 'heron work' });
};
test('GVW-T5 s14a a search for a hidden folder, address, ticket, project, machine or agent answers as a word that is nowhere', (t) => {
  t.mock.method(Date, 'now', () => NOW); const get = rig(t, { fill: talk }); const nowhere = JSON.stringify(through(get.flow, '/api/flow', 'q=zznowhere'));
  assert.deepEqual(JSON.parse(nowhere).body.matches, []);
  for (const q of ['zz-vault', '/srv/', '10.9.8.7', '10.9', 'T-0302', 'zz-secret', 'zz-sec', 'zz-box', 'heron', 'zz-hid']) {
    assert.ok(get('/api/flow', new URLSearchParams({ q })).matches.length > 0, `the owner finds ${q}`);
    assert.equal(JSON.stringify(through(get.flow, '/api/flow', new URLSearchParams({ q }))), nowhere, `a guest who asks ${q} learns that it is there`);
  }
});
test('GVW-T5 s14b ?machine= changes nothing for a guest', (t) => {
  const get = rig(t); const plain = get.guest('/api/flow/agents', 'state=all'); assert.equal(plain.length, 5);
  assert.deepEqual(get('/api/flow/agents', 'state=all&machine=zz-box').map((a) => a.id), ['zz-build'], 'the owner picks by machine');
  for (const m of ['zz-box', 'qserver', 'zz-nowhere']) assert.deepEqual(get.guest('/api/flow/agents', `state=all&machine=${m}`), plain, m);
});
test('GVW-T5 s14c a hidden project, ticket or none at all as the pick: an empty list', (t) => {
  const get = rig(t); for (const path of ['/api/flow/agents', '/api/flow/tasks']) for (const q of ['repo=zz-secret', 'repo=zz-stray', 'repo=', 'ticket=T-0302', 'ticket=T-0304']) assert.deepEqual(get.guest(path, q), [], `${path}?${q}`);
  assert.deepEqual(get.guest('/api/flow/agents', 'state=all&repo=zz-open').map((a) => a.id), ['zz-lead', 'zz-build', 'zz-free', 'zz-wide', 'zz-plan']);
});

test('GVW-T5 s15 a hidden lead that ended before the window is named nowhere, and the arrows still join', (t) => {
  const { owner, guest } = flowOf(t, '', { fill: (db) => { agent(db, 'zz-hid-old', { state: 'ended', repo: 'zz-secret', cwd: '/work/zz-secret', started: NOW - 9 * H, last: NOW - 5 * H });
    agent(db, 'zz-live', { session: 'zz-hid-old', parent: 'zz-hid-old', kind: 'helper' }); } });
  assert.deepEqual(agentIds(owner), ['zz-live']); assert.ok(JSON.stringify(owner).includes('zz-hid-old'));
  assert.deepEqual(agentIds(guest), ['zz-live']); clean(guest, 'the raw answer');
  assert.equal(guest.nodes.length, owner.nodes.length); assert.equal(guest.edges.length, owner.edges.length); const ids = guest.nodes.map((n) => n.id);
  assert.equal(new Set(ids).size, ids.length); for (const e of guest.edges) assert.ok(ids.includes(e.from) && ids.includes(e.to), `${e.from} to ${e.to}`);
  assert.deepEqual(guest.summary.ids.chains, guest.nodes.filter((n) => n.kind === 'ask').map((n) => n.id)); assert.equal(guest.summary.chains, 1);
});

test('GVW-T5 s16a 300 newer private agents do not push the open one out of the list', (t) => {
  const get = rig(t, { fill: (db) => { for (let i = 0; i < 300; i++) agent(db, `zz-hid-${i}`, { repo: 'zz-secret', last: NOW - i }); agent(db, 'zz-last', { last: at(9) }); } });
  assert.equal(get('/api/flow/agents').some((a) => a.id === 'zz-last'), false, 'the owner reads the newest 300');
  for (const q of ['', 'state=all', 'limit=1']) assert.deepEqual(get.guest('/api/flow/agents', q).map((a) => a.id), ['zz-last'], q);
});
test('GVW-T5 s16b 500 newer private tasks do not push the open one out of the list', (t) => {
  const get = rig(t, { fill: (db) => { agent(db, 'zz-hid-1', { repo: 'zz-secret' }); agent(db, 'zz-last', {});
    for (let i = 0; i < 500; i++) { agent(db, `zz-hid-t${i}`, { repo: 'zz-secret', state: 'ended' }); putTask(db, { id: `zz-hid-t${i}`, finished: at(1) - i, ticket: 'T-0302' }); } putTask(db, { id: 'zz-last', finished: at(30) }); } });
  assert.equal(get('/api/flow/tasks').some((x) => x.id === 'zz-last'), false, 'the owner reads the newest 500');
  for (const q of ['', 'window=2h', 'repo=zz-open']) assert.deepEqual(get.guest('/api/flow/tasks', q).map((x) => x.id), ['zz-last'], q);
});

test('GVW-T5 s17 all projects open: an agent that only its chain pulls in is not counted, the numbers are the owner\'s', (t) => {
  const tickets = TICKETS.filter((x) => x.repo === 'zz-open'); const { owner, guest } = flowOf(t, '', { tickets, fill: (db) => { agent(db, 'zz-lead', { ticket: 'T-0301' });
    agent(db, 'zz-old', { session: 'zz-lead', parent: 'zz-lead', kind: 'helper', ticket: 'T-0301', name: 'plan T-0301 r1: old', state: 'ended', blocked: 'made up', model: FABLE, started: NOW - 7 * H, last: NOW - 6 * H });
    agent(db, 'zz-new', { session: 'zz-lead', parent: 'zz-lead', kind: 'helper', ticket: 'T-0301', name: 'build T-0301: W1', model: SONNET, blocked: 'made up' }); } });
  assert.ok(agentIds(owner).includes('zz-old')); assert.deepEqual(agentIds(guest), agentIds(owner), 'its box is there for both');
  assert.deepEqual([owner.summary.counts, owner.repos[0].agents, owner.windowSummary.failures.map((f) => f.id)], [{ active: 2, ended: 0, all: 2 }, 2, ['zz-new']]);
  for (const k of ['active', 'blocked', 'chains', 'needYou', 'ids', 'counts', 'models']) assert.deepEqual(guest.summary[k], owner.summary[k], k);
  assert.deepEqual(guest.summary.figure.byTicket, owner.summary.figure.byTicket); assert.deepEqual(guest.repos, owner.repos);
  assert.deepEqual(guest.windowSummary.models, owner.windowSummary.models); assert.deepEqual(guest.windowSummary.failures.map((f) => f.id), ['zz-new']); assert.equal(guest.windowSummary.chains.total, owner.windowSummary.chains.total);
});

test('GVW-T5 s18 guard: an owner gets the bytes of before, with and without a cache, also after a guest', async (t) => {
  t.mock.method(Date, 'now', () => NOW); const { flow } = rig(t), owner = doorOf(TICKETS, 'zz-owner'), text = JSON.stringify; assert.equal(owner.guest, false);
  const cache = openFlowCache({ db: flow.db, config: flow.config, now: () => NOW }); await cache.refresh(); const kept = { ...flow, cache }, turn = () => new Promise((r) => setImmediate(r));
  const asks = [['/api/flow', ''], ['/api/flow', 'q=needle'], ['/api/flow', 'q=zz-secret&window=24h&machine=zz-box'], ['/api/flow/agents', 'state=all'], ['/api/flow/agents', 'state=all&machine=zz-box'], ['/api/flow/agents', 'limit=3'],
    ['/api/flow/agents', 'state=all&repo='], ['/api/flow/tasks', ''], ['/api/flow/tasks', 'repo=zz-secret'], ['/api/flow/agents/zz-hid-p1', ''], ['/api/flow/usage', '']];
  for (const [path, q] of asks) {
    const p = () => new URLSearchParams(q); const before = text(oldRoute(flow, path, p())), name = `${path}?${q}`; assert.ok(before.length > 2, name);
    assert.equal(text(flowRoute(flow, path, p())), before, name); assert.equal(text(flowRoute(flow, path, p(), { see: owner })), before, `${name} with the see of an owner`);
    const guest = doorOf(); await flowRoute(kept, path, p(), { see: guest, turn }).catch?.(() => {}); // the guest asks first
    const body = await flowRoute(kept, path, p(), { see: owner, turn }); assert.equal(text(body), before, `${name} from the cache after a guest`);
    assert.equal(owner.answer('GET', path, 200, body).body, body, `${name}: the same object`);
  }
});
