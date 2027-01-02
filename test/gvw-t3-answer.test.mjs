// GVW-T3 [sev:critical] Dev Desk T-0256: the one door every answer goes through.
// Lead, no owner words: "a guest gets nothing of private projects and no folder path, command or machine address, in any
// answer." "Owners, agents and the desk command get what they get today."
// GVW-T3 s1 owner, agent, admin: the same object on every route, and the ticket list is not read (K8). s2 no row = 404 not_found.
// GVW-T3 s3 a refusal keeps its status and is scrubbed; hidden reads as not there. s4 a route with its own guard is not changed, and names its test.
// GVW-T3 s5 the ticket list is read once per request. s6 (K3) closed: what never runs for a guest. s7 what `see` says is open.
// GVW-T3 s8 board: open tickets, their levels, no token sum (K2). s9 one ticket: no action prompt, no pause file, no old history (K6).
// GVW-T3 s13 (security review) what a guest sends: a key of a ticket that is not open, or a project that is not open, is refused before the verb.
// GVW-T3 s10 a ticket that is not open: made or changed = key and status only. s11 similar: open tickets only. s12 every row has a case here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const door = () => import('../src/guest-view.mjs');
const NONE = { status: 404, body: { error: 'not_found' } };
const CONFIG = { owners: ['own1'], branches: { repos: [{ name: 'zzopen', dir: '/zz/zzopen', private: false }, { name: 'zzclosed', dir: '/zz/zzclosed', private: true }] } };
const T = (key, repo, more = {}) => ({ key, repo, name: `name of ${key}`, status: 'building', version: 'v1', category: 'c1', feature: 'f1', fields: {}, branch: null, ...more });
const TICKETS = [T('T-0001', 'zzopen'), T('T-0002', 'zzclosed'), T('T-0003', 'zzunlisted'), T('T-0004', null), T('T-0005', 'personal-zzopen')];
async function seeOf(ask = {}, list = TICKETS) {
  const { guestSee } = await door(); const read = { n: 0 };
  return { read, see: guestSee(CONFIG, { who: 'person1', publicMode: true, tickets: () => { read.n += 1; return list; }, ...ask }) };
}
const frozen = (v) => { if (v && typeof v === 'object') { Object.values(v).forEach(frozen); Object.freeze(v); } return v; };
const NOT_GUESTS = { 'public owner': { who: 'own1' }, 'local owner': { who: 'own1', publicMode: false }, 'local agent': { who: 'manager', publicMode: false }, 'admin on the public door': { kind: 'admin' }, 'agent on the public door': { kind: 'agent' } };
// The routes of the plan (3.4), written by hand.
const FILTERED = [['GET', '/api/board'], ['GET', '/api/tickets/T-0001'], ['PATCH', '/api/tickets/T-0001'], ['GET', '/api/tickets/T-0001/moves'], ['POST', '/api/tickets/T-0001/move'],
  ['POST', '/api/tickets/T-0001/autofill'], ['POST', '/api/tickets'], ['GET', '/api/similar'], ['GET', '/api/activity'],
  ['GET', '/api/flow'], ['GET', '/api/flow/agents'], ['GET', '/api/flow/tasks'], ['GET', '/api/flow/agents/zz-agent-1'], ['GET', '/api/flow/usage'],
  ['GET', '/api/system'], ['GET', '/api/system/usage'], ['GET', '/api/pipeline'], ['GET', '/api/reports'], ['GET', '/api/chainflow'], ['GET', '/api/usage'], ['GET', '/api/limits'], ['GET', '/api/accounts']];
const OWN = [['GET', '/api/modules'], ['POST', '/api/modules/ci/connect'], ['GET', '/api/m/mytime/x'], ['POST', '/api/m/mytime/x'], /* 2027-01-01 (T-0425) */ ['GET', '/api/tickets/T-1/shot'], ['GET', '/api/branches'], ['GET', '/api/branches/shot'], ['GET', '/api/branches/events'], ['GET', '/api/branches/run'], ['GET', '/api/chat'], ['GET', '/api/chat/sessions'], ['POST', '/api/chat/send'],
  ['GET', '/api/docs'], ['GET', '/api/docs/map'], ['GET', '/api/layout'], ['POST', '/api/layout'], ['GET', '/api/prompts'], ['GET', '/api/prompts/P-0001/messages'], ['POST', '/api/prompts'],
  ['GET', '/api/accounts/live'], ['GET', '/api/accounts/sessions'], ['POST', '/api/chainflow'], ['GET', '/api/auto-move'], ['GET', '/api/people'],
  ['GET', '/api/chat/rows'], ['GET', '/api/chat/history'], ['GET', '/api/chat/audit'], ['POST', '/api/chat/pick'], ['POST', '/api/chat/stop'], ['POST', '/api/chat/switch'], ['POST', '/api/chat/cancel'],
  ['GET', '/api/docs/file'], ['GET', '/api/docs/flows'], ['GET', '/api/prompts/P-0001'], ['POST', '/api/prompts/P-0001/messages'], ['POST', '/api/prompts/P-0001/reply'],
  ['GET', '/api/ci/runs/zz-1'], ['GET', '/api/ci/runs/zz-1/log'], ['GET', '/api/ci/runs/zz-1/log/download'], ['GET', '/api/ci/runs']]; // CI: filtered inside its own route (K5), proven by GVW-T8
const REFUSED = [['POST', '/api/usage/refresh'], ['POST', '/api/system/refresh'], ['POST', '/api/tickets/T-0001/claim'], ['GET', '/api/flow/later']]; // T-0447: the owner's own messages; // the claim: its clash answer reads hidden tickets; the second would tell a machine name by its answer
const UNKNOWN = [['GET', '/api/zz-new'], ['GET', '/api/boardx'], ['GET', '/zz/api/board'], ['GET', '/api/board/zz'], ['GET', '/api/board\n'], ['POST', '/api/board'], ['GET', '/api/systemx'], ['GET', '/api/system/zz'],
  ['GET', '/api/tickets'], ['GET', '/api/tickets/T-0001/zz'], ['GET', '/api/tickets/T-0001/move'], ['DELETE', '/api/tickets/T-0001'], ['GET', '/api/flow/zz'], ['GET', '/api/system/refresh'], ['POST', '/api/zz-new'], ['POST', '/api/accounts/login'], ['POST', '/api/accounts/zz/use'], ['GET', '/'],
  // a new address under a route that has its own guard is not guarded yet
  ['GET', '/api/docs/made-up'], ['GET', '/api/branches/made-up'], ['GET', '/api/chat/made-up'], ['GET', '/api/prompts/made-up'], ['GET', '/api/prompts/P-0001/made-up'], ['GET', '/api/ci/made-up'], ['GET', '/api/ci/runs/zz/made-up'], ['POST', '/api/branches']];

test('GVW-T3 s1 a caller who is no guest gets the same object on every route, and the ticket list is not read', async () => {
  for (const [name, ask] of Object.entries(NOT_GUESTS)) {
    const { see, read } = await seeOf(ask); assert.equal(see.guest, false, name);
    for (const [method, path] of [...FILTERED, ...OWN, ...REFUSED, ...UNKNOWN]) {
      const body = frozen({ cwd: '/home/zz/x', repo: 'zzclosed', text: 'T-0002 at 192.0.2.10' });
      for (const status of [200, 201, 404, 409, 500]) {
        const got = see.answer(method, path, status, body);
        assert.equal(got.status, status, `${name} ${method} ${path}`); assert.equal(got.body, body, `${name} ${method} ${path} ${status}: the same object`);
      }
      assert.equal(see.closed(method, path), false, `${name} ${method} ${path} runs`);
    }
    assert.equal(see.open('zzclosed'), true, name); assert.equal(see.ticketOpen(TICKETS[1]), true, name);
    assert.equal(read.n, 0, `${name}: the ticket list was read`);
  }
});

test('GVW-T3 s2 a guest gets 404 not_found on a route with no row, whatever it answered', async () => {
  const { see } = await seeOf(); assert.equal(see.guest, true);
  for (const [method, path] of UNKNOWN) for (const status of [200, 201, 202, 204])
    assert.deepEqual(see.answer(method, path, status, { tickets: TICKETS, zz: 'private words' }), NONE, `${method} ${JSON.stringify(path)} ${status}`);
  const view = await seeOf({ publicMode: false, kind: 'view' });
  assert.deepEqual(view.see.answer('GET', '/api/zz-new', 200, { zz: 1 }), NONE, 'a view user on the local door');
});

test('GVW-T3 s3 a refusal keeps its status, and its words are scrubbed', async () => {
  const { see } = await seeOf();
  const body = frozen({ error: 'claimed', message: 'already claimed: /home/zz/a.mjs (held by T-0002), zzclosed, T-0001', reason: 'at 192.0.2.10' });
  const want = { error: 'claimed', message: 'already claimed: [path] (held by T-[hidden]), [project], T-0001', reason: 'at [address]' };
  for (const [method, path] of [['POST', '/api/tickets/T-0001/claim'], ['GET', '/api/board'], ['GET', '/api/chat'], ['GET', '/api/docs/map'], ['GET', '/api/zz-new']])
    for (const status of [400, 403, 404, 409, 500]) assert.deepEqual(see.answer(method, path, status, body), { status, body: want }, `${method} ${path} ${status}`);
  assert.deepEqual(see.answer('GET', '/api/tickets/T-0002', 404, { error: 'not_found', message: 'no ticket T-0002' }).body, see.answer('GET', '/api/tickets/T-0999', 404, { error: 'not_found', message: 'no ticket T-0999' }).body, 'hidden and not there read the same');
  // The same when the route did answer: a hidden ticket reads as the store's words for a key that is not there, a hidden agent as an unknown id (K1).
  const { openStore } = await import('../src/store.mjs'); let no = null;
  try { openStore(':memory:', { users: ['own1'], owners: ['own1'] }).get('T-0999'); } catch (e) { no = { error: e.code, message: e.message, reason: e.reason }; }
  assert.equal(no.error, 'not_found');
  assert.deepEqual(see.answer('GET', '/api/tickets/T-0002', 200, TICKETS[1]), see.answer('GET', '/api/tickets/T-0999', 404, no), 'a hidden ticket');
  // reason: an unknown agent id is the same DeskError not_found as a ticket key, so it carries the reason of that code
  assert.deepEqual(see.answer('GET', '/api/flow/agents/zz-agent-1', 200, { agentId: 'zz-agent-1', repo: 'zzclosed', ticket: null, prompt: 'zzwords' }), { status: 404, body: { error: 'not_found', message: 'no such agent', reason: 'No such ticket' } }, 'a hidden agent');
});

test('GVW-T3 s4 a route with its own guard is not changed, and its row names a test that is there', async () => {
  const { GUEST_ROUTES, routeOf } = await door(); const { see } = await seeOf();
  for (const [method, path] of OWN) {
    const body = frozen({ zz: 'zzclosed T-0002', path: '/home/zz' }); const got = see.answer(method, path, 200, body);
    assert.equal(got.status, 200, `${method} ${path}`); assert.equal(got.body, body, `${method} ${path}`);
    assert.equal(routeOf(method, path)?.how, 'own', `${method} ${path}`);
  }
  for (const [method, path] of [...FILTERED, ...REFUSED]) assert.notEqual(routeOf(method, path)?.how, 'own', `${method} ${path} has no guard of its own`);
  for (const row of GUEST_ROUTES.filter((r) => r.how === 'own')) {
    assert.match(row.proof ?? '', /^test\/[\w.-]+\.test\.mjs$/, `${row.path} names its test`);
    assert.ok(existsSync(new URL(`../${row.proof}`, import.meta.url)), `${row.proof} is there`);
  }
});

test('GVW-T3 s5 the ticket list is read once per request, and anew for the next one', async () => {
  const { see, read } = await seeOf();
  see.answer('GET', '/api/similar', 200, [{ key: 'T-0001', name: 'T-0002', score: 1 }]);
  see.answer('GET', '/api/tickets/T-0001', 200, T('T-0001', 'zzopen')); see.scrub('T-0001 T-0002'); see.keyOpen('T-0003'); see.openTickets(); see.runOpen({ repo: 'zzopen', ticketKey: 'T-0001' });
  assert.equal(read.n, 1);
  const next = await seeOf(); assert.equal(next.read.n, 0, 'nothing is read before it is needed'); next.see.keyOpen('T-0001'); assert.equal(next.read.n, 1);
});

test('GVW-T3 s6 a change with no row, or with "refuse", is closed for a guest before it runs', async () => {
  const { see } = await seeOf();
  for (const [method, path, want] of [['POST', '/api/zz-new', true], ['PUT', '/api/board', true], ['DELETE', '/api/tickets/T-0001', true], ['POST', '/api/usage/refresh', true], ['POST', '/api/board', true],
    ['GET', '/api/zz-new', false], ['GET', '/api/board', false], ['POST', '/api/tickets', false], ['POST', '/api/tickets/T-0001/move', false], ['PATCH', '/api/tickets/T-0001', false], ['POST', '/api/tickets/T-0001/claim', true], ['POST', '/api/tickets/T-0001/autofill', false], ['POST', '/api/system/refresh', true], ['POST', '/api/docs/made-up', true], ['POST', '/api/chat/made-up', true], ['POST', '/api/layout', false], ['POST', '/api/chainflow', false]])
    assert.equal(see.closed(method, path), want, `${method} ${path}`);
  assert.deepEqual(see.answer('POST', '/api/usage/refresh', 200, { orgs: [{ name: 'zz' }] }), NONE, 'and it answers nothing if it did run');
});

test('GVW-T3 s7 what is open: project, ticket, key, row, CI run', async () => {
  const { see } = await seeOf();
  const say = (ask, rows) => { for (const [v, want] of rows) assert.equal(see[ask](v), want, `${ask} ${JSON.stringify(v)}`); };
  say('open', [['zzopen', true], ['zzclosed', false], ['zzunlisted', false], [null, false]]);
  say('ticketOpen', [[TICKETS[0], true], [TICKETS[1], false], [TICKETS[2], false], [TICKETS[3], false], [TICKETS[4], true], [null, false], [{}, false]]);
  say('keyOpen', [['T-0001', true], ['T-0002', false], ['T-0003', false], ['T-0004', false], ['T-0999', false], [null, false], ['', false]]);
  say('rowOpen', [[{ repo: 'zzopen' }, true], [{ repo: 'zzopen', ticket: null }, true], [{ repo: 'zzopen', ticket: 'T-0001' }, true], [{ repo: 'zzopen', ticket: 'T-0002' }, false], [{ repo: 'zzopen', ticket: 'T-0999' }, false],
    [{ repo: 'zzclosed', ticket: 'T-0001' }, false], [{ repo: 'zzclosed' }, false], [{ repo: null }, false], [{}, false]]);
  say('runOpen', [[{ repo: 'zzopen' }, true], [{ repo: 'zzopen', ticketKey: null }, true], [{ repo: 'zzopen', ticketKey: 'T-0001', starter: { ticket: 'T-0001' } }, true], [{ repo: 'zzopen', ticketKey: 'T-0002' }, false],
    [{ repo: 'zzopen', ticketKey: 'T-0001', starter: { ticket: 'T-0002' } }, false], [{ repo: 'zzclosed', ticketKey: 'T-0001' }, false], [{ repo: null }, false]]);
  assert.deepEqual(see.openTickets().map((t) => t.key), ['T-0001', 'T-0005']);
});

test('GVW-T3 s8 the board holds open tickets and the levels they use, and no token sum', async () => {
  const list = [T('T-0001', 'zzopen', { name: 'after T-0002 in zzclosed', tokensSpent: 700, running: 1 }), T('T-0002', 'zzclosed', { name: 'zzprivate name', version: 'zzv2', category: 'c1', feature: 'zzf2', tokensSpent: 900, running: 2 }), T('T-0003', 'zzunlisted', { feature: 'zzf3', tokensSpent: 5 }), T('T-0004', null, { feature: 'zzf4', tokensSpent: 5 })];
  const { see, read } = await seeOf({}, list);
  const level = (id, kind, name, parentId) => ({ id, kind, name, parentId });
  const levels = [level(1, 'version', 'v1', null), level(2, 'version', 'zzv2', null), level(3, 'category', 'c1', 1), level(4, 'category', 'c1', 2), level(5, 'feature', 'f1', 3), level(6, 'feature', 'zzf2', 4), level(7, 'feature', 'zzf3', 3), level(8, 'feature', 'zzf4', 3), level(9, 'feature', 'f1', 4)];
  const rest = { bases: ['dev', 'main'], config: { title: 'Made-up Desk', users: ['own1', 'person1'], owners: ['own1'] }, statuses: ['inbox', 'building'], moves: { inbox: ['ready'] }, me: 'person1', viewer: { kind: 'view', guest: true }, prompt: { on: false }, chat: { on: false, send: false } };
  const body = frozen({ tickets: list, levels, ...rest, activity: { sessions: 9, total: 1605, byModel: { m1: 1605 }, cacheRead: 77, byRepo: { zzopen: 700, zzclosed: 900 }, reading: false, failed: null, stale: false, at: '2026-12-25T10:00:00.000Z', agentsRunning: 3, figure: { agents: 3, tickets: 2, text: '3 agents on 2 tickets', byTicket: { 'T-0001': 1, 'T-0002': 2 } } }, zzNew: 'a key nobody has looked at' });
  const got = see.answer('GET', '/api/board', 200, body); assert.equal(got.status, 200);
  assert.deepEqual(got.body.tickets.map((t) => [t.key, t.name, t.tokensSpent, t.running]), [['T-0001', 'after T-[hidden] in [project]', null, 1]]);
  assert.deepEqual(got.body.levels.map((l) => l.id), [1, 3, 5], 'the same name under a hidden version is not one of them');
  for (const [k, v] of Object.entries(rest)) assert.deepEqual(got.body[k], v, k);
  for (const k of ['sessions', 'total', 'byModel', 'cacheRead', 'byRepo']) assert.ok(!(k in got.body.activity), `activity.${k}`);
  assert.equal(got.body.activity.agentsRunning, 1, 'the running agents of the open tickets'); assert.deepEqual(got.body.activity.figure.byTicket, { 'T-0001': 1 });
  const text = JSON.stringify(got.body); for (const mark of ['zzprivate', 'zzclosed', 'zzunlisted', 'zzv2', 'zzf', 'T-0002', '1605', 'zzNew']) assert.ok(!text.includes(mark), `the board holds ${mark}`);
  assert.equal(read.n, 1);
});

test('GVW-T3 s9 an open ticket leaves with no action prompt, no pause file and no history of its private time', async () => {
  const { see } = await seeOf(); const h = (action, detail, who = 'own1') => ({ at: '2026-12-25T10:00:00.000Z', who, action, detail }); // one time for all: the order decides
  const pause = { pauseFile: 'data/pause/T-0001-1.md', lastPauseFile: 'data/pause/T-0001-2.md', pauseLine: 'Read the pause file', pauseFiles: ['data/pause/T-0001-3.md'] };
  const ticket = (history) => T('T-0001', 'zzopen', { prompt: 'Build it in /home/zz/code', ownerWords: 'as T-0002', branch: 'feature/home/page', fields: { ...pause, commits: ['abc1234'], asks: [{ id: 1, text: 'see zzclosed' }] }, history, claims: ['src/a.mjs'] });
  const moved = h('moved', { from: 'ready', to: 'building', action: 'Start', prompt: 'zzpaste: run this', note: 'go' }), shown = h('moved', { from: 'ready', to: 'building', action: 'Start', note: 'go' });
  const now = h('updated', { repo: 'zzopen', name: 'new name' });
  const want = { prompt: 'Build it in [path]', ownerWords: 'as T-[hidden]', branch: 'feature/home/page', fields: { commits: ['abc1234'], asks: [{ id: 1, text: 'see [project]' }] }, claims: ['src/a.mjs'] };
  for (const [what, history, kept] of [
    ['never moved to another project', [h('created', { name: 'zzfirst' }), moved], [h('created', { name: 'zzfirst' }), shown]],
    ['moved from a private project', [h('created', { name: 'zzfirst' }), h('updated', { name: 'zzold' }), now, moved], [now, shown]],
    ['moved two times', [h('updated', { repo: 'zzopen' }), h('claimed', { paths: ['zzold'] }), h('updated', { repo: 'zzclosed' }), h('updated', { name: 'zzold' }), now], [now]],
    ['a repo set by the desk', [h('created', { name: 'zzfirst' }), h('autofilled', { repo: 'zzopen' }), moved], [h('autofilled', { repo: 'zzopen' }), shown]],
    ['a detail with other words for repo', [h('created', { name: 'zzfirst' }), h('updated', { name: 'the repo page' })], [h('created', { name: 'zzfirst' }), h('updated', { name: 'the repo page' })]],
  ]) {
    const got = see.answer('GET', '/api/tickets/T-0001', 200, frozen(ticket(history)));
    assert.equal(got.status, 200, what); assert.deepEqual(got.body.history, kept, what);
    for (const [k, v] of Object.entries(want)) assert.deepEqual(got.body[k], v, `${what}: ${k}`);
  }
  const act = see.answer('POST', '/api/tickets/T-0001/move', 200, frozen({ ...ticket([]), action: { label: 'Pause', shows: 'The agent stops.', prompt: 'zzpaste: run this' } }));
  assert.deepEqual(act.body.action, { label: 'Pause', shows: 'The agent stops.' });
  assert.equal(see.answer('POST', '/api/tickets/T-0001/move', 200, { ...ticket([]), action: null }).body.action, null, 'a move with no rule');
  for (const [method, path] of [['PATCH', '/api/tickets/T-0001'], ['POST', '/api/tickets/T-0001/autofill'], ['GET', '/api/board']]) {
    const t = ticket([moved]); const got = see.answer(method, path, 200, path === '/api/board' ? { tickets: [t], levels: [], activity: {} } : t);
    const text = JSON.stringify(got.body); assert.equal(got.status, 200, path);
    for (const mark of ['zzpaste', 'pauseFile', 'pauseLine', 'data/pause', '/home/zz', 'zzclosed']) assert.ok(!text.includes(mark), `${method} ${path} holds ${mark}`);
  }
  const moves = { inbox: { ok: true }, ready: { ok: false, reason: 'after T-0002', code: 'bad_move' } };
  assert.deepEqual(see.answer('GET', '/api/tickets/T-0001/moves', 200, moves).body, { inbox: { ok: true }, ready: { ok: false, reason: 'after T-[hidden]', code: 'bad_move' } });
});

test('GVW-T3 s10 a ticket that is not open answers its maker with key and status only', async () => {
  const fresh = (repo) => T('T-0100', repo, { status: 'inbox', name: 'zzwords', prompt: 'zzwords' });
  for (const [method, path, status] of [['POST', '/api/tickets', 201], ['PATCH', '/api/tickets/T-0100', 200]]) {
    for (const repo of ['zzclosed', 'zzunlisted', null]) {
      const made = fresh(repo); const { see } = await seeOf({}, [...TICKETS, made]);
      const got = see.answer(method, path, status, made); assert.equal(got.status, status);
      assert.deepEqual(Object.keys(got.body), ['key', 'status'], `${method} ${repo}`); assert.equal(got.body.status, 'inbox'); assert.ok(!JSON.stringify(got.body).includes('zz'));
    }
    const made = fresh('zzopen'); const { see } = await seeOf({}, [...TICKETS, made]); const got = see.answer(method, path, status, made);
    assert.deepEqual([got.status, got.body.key, got.body.name, got.body.prompt], [status, 'T-0100', 'zzwords', 'zzwords'], `${method}: an open one is whole`);
  }
});

test('GVW-T3 s11 similar names open tickets only', async () => {
  const { see } = await seeOf(); const row = (key, score) => ({ key, name: `name of ${key}`, status: 'building', feature: 'f1', score });
  assert.deepEqual(see.answer('GET', '/api/similar', 200, frozen([row('T-0002', 0.9), row('T-0001', 0.8), row('T-0003', 0.7), row('T-0004', 0.6), row('T-0005', 0.5)])), { status: 200, body: [row('T-0001', 0.8), row('T-0005', 0.5)] });
  assert.deepEqual(see.answer('GET', '/api/similar', 200, []).body, []);
});

test('GVW-T3 s12 every row is one the plan names, frozen, and read from end to end', async () => {
  const { GUEST_ROUTES, routeOf } = await door(); assert.ok(Object.isFrozen(GUEST_ROUTES));
  for (const row of GUEST_ROUTES) {
    assert.ok(Object.isFrozen(row), String(row.path)); assert.ok(row.path.source.startsWith('^') && row.path.source.endsWith('$'), `${row.path} is anchored`);
    assert.ok([...FILTERED, ...OWN, ...REFUSED].some(([method, path]) => routeOf(method, path) === row), `${row.method} ${row.path} has no address in this test`);
  }
  for (const [method, path] of [...FILTERED, ...OWN, ...REFUSED]) assert.ok(routeOf(method, path), `${method} ${path} has a row`);
  for (const [method, path] of UNKNOWN) assert.equal(routeOf(method, path), null, `${method} ${JSON.stringify(path)}`);
  assert.equal(routeOf('POST', '/api/usage/refresh').how, 'refuse');
});

test('GVW-T3 s13 a body that names a ticket or a project that is not open is refused in one way, whether it is hidden or not there', async () => {
  const { see } = await seeOf(); const no = (path, body) => see.refusal(path, body);
  const at = '/api/tickets/T-0001'; const gone = no(at, { duplicateOf: 'T-0999' }); assert.equal(gone.code, 'not_found');
  const says = (r) => see.answer('POST', at, 404, { error: r.code, message: r.message, reason: r.reason }); const want = says(gone); assert.deepEqual(want.body, { error: 'not_found', message: 'no ticket T-[hidden]', reason: 'No such ticket' });
  for (const key of ['T-0002', 'T-2', ' T-0002 ', 't0002', 'T-0003', 'T-0004'])
    for (const body of [{ duplicateOf: key }, { to: 'duplicate', duplicateOf: [key] }, { fields: { related: [{ key }] } }, { fields: { blockedBy: `T-0001, ${key}` } }, { name: 'x', parent: key }]) assert.deepEqual(says(no(at, body)), want, JSON.stringify(body));
  for (const body of [{ duplicateOf: 'T-0001' }, { fields: { related: ['T-0001', 'T-5'] } }, { ownerWords: 'as T-0002 says' }, { name: 'T13' }, { repo: 'zzopen' }, {}, null, [], 'T', 5]) assert.equal(no(at, body), null, JSON.stringify(body));
  const project = no('/api/tickets', { repo: 'zzclosed' }); assert.equal(project.code, 'not_found'); assert.equal(project.message, 'no such project');
  for (const repo of ['zzunlisted', 'personal-zzclosed', '/zz/zzclosed', 'zz-nowhere']) assert.deepEqual(no('/api/tickets', { name: 'x', repo }), project, repo);
  for (const repo of ['zzclosed', 'zz-nowhere']) assert.deepEqual(no(at, { repo }), project, `a ticket moved to ${repo}`); // lead ruling 26 Dec: as for a new ticket
  for (const repo of ['zzopen', 'personal-zzopen', undefined, null, '', ' ']) assert.equal(no('/api/tickets', { name: 'x', repo }), null, String(repo));
  for (const [name, ask] of Object.entries(NOT_GUESTS)) { const own = await seeOf(ask); assert.equal(own.see.refusal('/api/tickets', { repo: 'zzclosed', duplicateOf: 'T-0002' }), null, name); assert.equal(own.read.n, 0, name); }
});
