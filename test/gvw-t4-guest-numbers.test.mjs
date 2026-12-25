// GVW-T4 [sev:high] Dev Desk T-0256: the activity and board numbers of a guest are the sums of the open projects alone.
// Lead (not owner words): "a guest gets nothing of private projects and no folder path, command or machine address, in any
// answer. It must be live before the sign-in of T-0269 is switched on."
// Owner (12-25, T-0247 H4): "there will be two different kind of user. One is a view user who cannot make any change, gather
// with the admin".
// The bodies are the real ones: the local listener of the real server answers an owner, then the filter makes the guest's.
// Three projects with different token sums (open 1837, private 100007, in no list 20000) and one session with no folder (3000).
// GVW-T4 s1 sums of /api/activity. s2 its rows: project for folder name, no id, no folder, no branch sums. s3 rows past the newest 40.
// GVW-T4 s4 reading, failed, no log folder: null, never 0; nothing open; stale and partial kept. s5 the board part: six keys, open tickets.
// GVW-T4 s6 no collector or no numbers: null, never 0. s7 through the door: no token sum on a ticket, running adds up, raw text clean.
// GVW-T4 s8 guard: an owner gets the very same board and activity.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { FLOW_CONFIG, MIN, openDb, putAgent } from './fixtures/pse/flow-rows.mjs';

// a file that is not there yet makes each case red by itself; any other fault of it is thrown
const load = (file) => import(file).catch((e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; return {}; });
const FLOW = await load('../src/guest-flow.mjs'), DOOR = await load('../src/guest-view.mjs');
const fn = (from, name) => { assert.equal(typeof from[name], 'function', `${name} is there`); return from[name]; };
const freeze = (v) => { if (v && typeof v === 'object') { Object.freeze(v); Object.values(v).forEach(freeze); } return v; }; // a body can be a shared cache: a write into it throws
const OPUS = 'zz-opus', SONNET = 'zz-sonnet', HAIKU = 'zz-haiku';
const PRIVATE = ['zz-secret', 'zz-stray', 'zz-lost', 'zz-sess-']; // words no guest text may hold; every session id begins with zz-sess-

const CONFIG = (root) => ({ users: ['zz-owner', 'zz-guest', 'manager'], owners: ['zz-owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {},
  branches: { repos: [{ name: 'zz-open', dir: join(root, 'work/zz-open'), private: false }, { name: 'zz-secret', dir: join(root, 'work/zz-secret'), private: true }] } });
// the see of SEAMS.md, by hand, so these cases do not hang on the door
const seeOf = (tickets) => { const open = (n) => n === 'zz-open'; const keyOpen = (k) => tickets.some((t) => t.key === k && open(t.repo));
  return { guest: true, open, ticketOpen: (t) => open(t?.repo), keyOpen, rowOpen: ({ repo, ticket }) => open(repo) && (!ticket || keyOpen(ticket)), openTickets: () => tickets.filter((t) => open(t.repo)) }; };

function folders(t) {
  const root = mkdtempSync(join(tmpdir(), 'zz-lost-gvw4-')); t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const n of ['zz-open', 'zz-secret', 'zz-stray']) mkdirSync(join(root, 'work', n, '.git'), { recursive: true });
  mkdirSync(join(root, 'wt/zz-lost-tree'), { recursive: true }); mkdirSync(join(root, 'logs'));
  writeFileSync(join(root, 'wt/zz-lost-tree/.git'), `gitdir: ${join(root, 'work/zz-open/.git/worktrees/zz-lost-tree')}\n`); // a worktree of the open project
  return root;
}
let reply = 0;
const line = (cwd, branch, minutesAgo, [model, input, output, cacheWrite, cacheRead]) => JSON.stringify({ timestamp: new Date(Date.now() - minutesAgo * MIN).toISOString(), ...(cwd ? { cwd } : {}), gitBranch: branch,
  message: { id: `m${++reply}`, model, usage: { input_tokens: input, output_tokens: output, cache_creation_input_tokens: cacheWrite, cache_read_input_tokens: cacheRead } } });
function session(root, id, cwd, branch, minutesAgo, uses, subs = []) {
  const dir = join(root, 'logs', 'zz-lost-folder'); mkdirSync(join(dir, id, 'subagents'), { recursive: true });
  writeFileSync(join(dir, `${id}.jsonl`), uses.map((u) => line(cwd, branch, minutesAgo, u)).join('\n'));
  subs.forEach(([ago, use], i) => writeFileSync(join(dir, id, 'subagents', `a${i}.jsonl`), line(cwd, branch, ago, use)));
}
const SHARED = 'feature/zz-shared'; // a branch name that the open and the private project both have
function fiveSessions(root) {
  session(root, 'zz-sess-o1', join(root, 'work/zz-open'), SHARED, 1, [[OPUS, 1000, 200, 30, 7000]], [[1, [SONNET, 40, 5, 0, 300]], [90, [SONNET, 10, 2, 0, 0]]]); // 1287, itself and one helper running
  session(root, 'zz-sess-o2', join(root, 'wt/zz-lost-tree'), 'zz-fix', 120, [[OPUS, 500, 50, 0, 11]]); // 550
  session(root, 'zz-sess-p1', join(root, 'work/zz-secret'), SHARED, 1, [[OPUS, 100000, 0, 0, 900000], [HAIKU, 7, 0, 0, 0]]);
  session(root, 'zz-sess-x1', join(root, 'work/zz-stray'), 'main', 2, [[OPUS, 20000, 0, 0, 50000]]);
  session(root, 'zz-sess-n1', null, 'main', 3, [[OPUS, 3000, 0, 0, 0]]);
}
const TICKETS = [['zz-open', SHARED], ['zz-secret', SHARED], ['zz-stray', 'main'], [null, 'main'], ['zz-open', 'zz-fix']]; // T-0001 to T-0005
const LIVE = { 'T-0001': 2, 'T-0002': 3, 'T-0003': 1, 'T-0004': 1, 'T-0005': 1 }; // and two with no ticket
function flowOf() {
  const db = openDb(); const at = Date.now(); let n = 0; const add = (ticket, repo) => putAgent(db, { id: `zz-sess-a${++n}`, ticket, repo, state: 'active', started: at - 5 * MIN, last: at - 1000 });
  for (const [ticket, many] of Object.entries(LIVE)) for (let i = 0; i < many; i++) add(ticket, 'zz-open');
  add(null, 'zz-open'); add(null, 'zz-secret');
  return { db, config: FLOW_CONFIG(), status: () => ({ runs: 3, skipped: 0, lastError: null, lastMs: 5, lastAt: 1234567, running: false }) };
}
// The owner's answers of the real server, on the local listener.
async function desk(t, { logs = true, flow = true, reader, fill = fiveSessions } = {}) {
  const root = folders(t), config = CONFIG(root), store = openStore(':memory:', config); fill?.(root);
  TICKETS.forEach(([repo, branch], i) => { const { key } = store.createTicket({ version: 'Release 2026-12', category: 'Dev setup', feature: `Made up ${i}`, name: `Made up job ${i}`, ownerWords: `made up words ${i}`, ...(repo ? { repo } : {}) }, 'manager'); store.update(key, { branch }, 'manager'); });
  const f = flow ? flowOf() : null;
  const server = createDeskServer(store, { ...(logs ? { activityDir: join(root, 'logs') } : {}), ...(reader ? { activityReader: reader } : {}), flow: f });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); f?.db.close(); });
  const get = async (path) => { const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { headers: { 'x-desk-user': 'zz-owner' } }); assert.equal(r.status, 200, path); return freeze(await r.json()); };
  const tickets = store.list(); assert.deepEqual(tickets.map((x) => [x.key, x.repo ?? null]).sort(), TICKETS.map(([repo], i) => [`T-000${i + 1}`, repo]));
  return { root, config, store, get, see: seeOf(tickets) };
}
const activityOf = async (d) => { const owner = await d.get('/api/activity'); return { owner, guest: fn(FLOW, 'guestActivity')(owner, d.see) }; };
const boardOf = async (d) => { const owner = (await d.get('/api/board')).activity; return { owner, guest: fn(FLOW, 'guestBoardActivity')(owner, d.see) }; };
const noNumber = (o, words) => { for (const [k, v] of Object.entries(o ?? {})) assert.ok(typeof v !== 'number', `${words}: ${k} is ${v}, a number nobody knows`); };

test('GVW-T4 s1 the sums of /api/activity are those of the open project alone', async (t) => {
  const { owner, guest } = await activityOf(await desk(t));
  assert.deepEqual([owner.summary.sessions, owner.summary.total, owner.summary.agentsRunning], [5, 124844, 5], 'the owner has all five sessions, so a mixed-in number would show');
  assert.deepEqual(guest.summary, { sessions: 2, agentsRunning: 2, total: 1837, byModel: { [OPUS]: 1780, [SONNET]: 57 }, cacheRead: 7311, byRepo: { 'zz-open': 1837 } });
});

test('GVW-T4 s2 the rows of /api/activity: open projects only, by project name, without id, folder and branch sums', async (t) => {
  const d = await desk(t); const { guest } = await activityOf(d);
  assert.deepEqual(guest.sessions.map((s) => [s.repo, s.total, s.running, s.subagents, s.subagentsRunning]), [['zz-open', 1287, true, 2, 1], ['zz-open', 550, false, 0, 0]], 'a worktree is named by its project');
  assert.equal(guest.sessions.length, guest.summary.sessions, 'the count is the rows');
  assert.equal(guest.sessions.reduce((n, s) => n + s.total, 0), guest.summary.total);
  for (const s of guest.sessions) for (const k of ['id', 'cwd']) assert.equal(k in s, false, `a row has no ${k}`);
  assert.equal('byBranch' in guest, false);
  const text = JSON.stringify(guest); for (const w of [...PRIVATE, d.root]) assert.equal(text.includes(w), false, `the answer holds ${w}`);
});

test('GVW-T4 s3 rows past the newest 40 have no project: they are not shown and not counted', async (t) => {
  const d = await desk(t, { fill: (root) => { for (let i = 0; i < 45; i++) session(root, `zz-sess-${i}`, join(root, 'work/zz-open'), 'main', 60 + i, [[OPUS, 10, 0, 0, 1]]); } });
  const { owner, guest } = await activityOf(d);
  assert.equal(owner.summary.sessions, 45);
  assert.equal(guest.sessions.length, 40);
  assert.deepEqual(guest.summary, { sessions: 40, agentsRunning: 0, total: 400, byModel: { [OPUS]: 400 }, cacheRead: 40, byRepo: { 'zz-open': 400 } });
});

test('GVW-T4 s4 still reading, failed or no log folder: no number, never 0; nothing open: no row and no private number', async (t) => {
  const silent = (more) => ({ activity: () => null, status: () => ({ reading: true, failed: false, stale: false, at: null, ...more }) });
  for (const [words, setup, kept] of [['reading', { reader: silent({}) }, { reading: true }], ['failed', { reader: silent({ failed: true }) }, { reading: true, failed: true }], ['no log folder', { logs: false }, {}]]) {
    const { guest } = await activityOf(await desk(t, setup));
    noNumber(guest.summary, words); assert.deepEqual(guest.sessions, [], words);
    assert.deepEqual([guest.reading, guest.failed], [kept.reading, kept.failed], words);
  }
  const onlyPrivate = await activityOf(await desk(t, { fill: (root) => session(root, 'zz-sess-p9', join(root, 'work/zz-secret'), 'main', 1, [[OPUS, 777, 0, 0, 5]]) }));
  assert.equal(onlyPrivate.owner.summary.total, 777);
  assert.deepEqual(onlyPrivate.guest.sessions, []); assert.equal(/777|zz-secret|zz-opus/.test(JSON.stringify(onlyPrivate.guest)), false);
  const kept = { summary: { sessions: 1, agentsRunning: 0, byRepo: { 'zz-secret': 5 }, byModel: { [OPUS]: 5 }, cacheRead: 0, total: 5 }, sessions: [{ id: 'zz-sess-k', repo: 'zz-secret', cwd: '/zz-lost/zz-secret', branch: 'main', startedAt: null, lastAt: null, running: false, subagents: 0, subagentsRunning: 0, tokens: {}, total: 5 }], byBranch: {}, partial: 2 };
  const old = await activityOf(await desk(t, { reader: { activity: () => kept, status: () => ({ stale: true, at: 1766600000000, failed: false }) } }));
  assert.deepEqual([old.guest.stale, old.guest.at, old.guest.partial], [true, 1766600000000, 2], 'the page still says that the numbers are old');
});

test('GVW-T4 s5 the board part: six keys at most, and the agents of open tickets only', async (t) => {
  const { owner, guest } = await boardOf(await desk(t));
  assert.deepEqual([owner.agentsRunning, owner.figure.agents, owner.figure.tickets, owner.figure.none], [10, 10, 5, 2]);
  for (const k of Object.keys(guest)) assert.ok(['reading', 'failed', 'stale', 'at', 'agentsRunning', 'figure'].includes(k), `the board part has no ${k}`);
  assert.equal(guest.agentsRunning, 3);
  assert.deepEqual([guest.figure.agents, guest.figure.tickets, guest.figure.byTicket], [3, 2, { 'T-0001': 2, 'T-0005': 1 }]);
  assert.ok(!guest.figure.none, 'agents with no ticket are not named to a guest');
  assert.match(guest.figure.text, /^3 agents on 2 tickets(, 0 with no ticket)?$/); assert.equal(guest.figure.at, 1234567);
});

test('GVW-T4 s6 the board part with no collector, while reading and after a failure: null, never 0', async (t) => {
  const none = await boardOf(await desk(t, { flow: false }));
  assert.equal(typeof none.owner.agentsRunning, 'number', 'the owner has the number of the logs');
  assert.deepEqual([none.guest.agentsRunning, none.guest.figure], [null, null]);
  const bad = await boardOf(await desk(t, { flow: false, reader: { activity: () => null, status: () => ({ failed: true, stale: false, at: null }) } }));
  assert.deepEqual([bad.guest.agentsRunning, bad.guest.figure, bad.guest.reading, bad.guest.failed], [null, null, true, true]);
  const see = seeOf([]); const one = fn(FLOW, 'guestBoardActivity')(freeze({ agentsRunning: 1, figure: { agents: 1, tickets: 1, none: 0, byTicket: { 'T-0002': 1 }, text: '1 agent on 1 ticket, 0 with no ticket', at: 5 } }), see);
  assert.equal(one.agentsRunning, 0, 'the collector looked: none of the open tickets has an agent'); assert.deepEqual(one.figure.byTicket, {});
});

test('GVW-T4 s7 through the door: tickets of open projects, no token sum, running adds up, clean raw text', async (t) => {
  const d = await desk(t); const guestSee = fn(DOOR, 'guestSee');
  const see = guestSee(d.config, { who: 'zz-guest', publicMode: true, tickets: () => d.store.list() });
  const owner = await d.get('/api/board'); assert.equal(owner.tickets.find((x) => x.key === 'T-0001').tokensSpent, 101294, 'the private project is in the sum of a branch name that two projects have');
  const board = see.answer('GET', '/api/board', 200, owner); assert.equal(board.status, 200);
  assert.deepEqual(board.body.tickets.map((x) => [x.key, x.tokensSpent, x.running]).sort(), [['T-0001', null, 2], ['T-0005', null, 1]]);
  assert.equal(board.body.tickets.reduce((n, x) => n + x.running, 0), board.body.activity.agentsRunning);
  const activity = see.answer('GET', '/api/activity', 200, await d.get('/api/activity'));
  assert.deepEqual([activity.status, activity.body.summary.total], [200, 1837]);
  for (const [name, body] of [['board', board.body], ['activity', activity.body]]) for (const w of [...PRIVATE, d.root, '101294', '124844']) assert.equal(JSON.stringify(body).includes(w), false, `${name} holds ${w}`);
});

test('GVW-T4 s8 guard: the board and the activity of an owner are the same object, byte for byte', async (t) => {
  const d = await desk(t); const see = fn(DOOR, 'guestSee')(d.config, { who: 'zz-owner', publicMode: true, tickets: () => assert.fail('an owner costs no reading of the tickets') });
  for (const path of ['/api/board', '/api/activity']) { const body = await d.get(path), before = JSON.stringify(body); const r = see.answer('GET', path, 200, body); assert.equal(r.body, body, path); assert.equal(JSON.stringify(r.body), before, path); }
});
