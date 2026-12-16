// Seam: the HTTP API the board page, the CLI and the manager agent all use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { request } from 'node:http';

const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], maxBuilding: 8, similarAt: 0.5, models: {} };
async function desk() {
  const server = createDeskServer(openStore(':memory:', CONFIG));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, user = 'manager') => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-desk-user': user }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  return { call, base, close: () => new Promise((r) => server.close(r)) };
}
const ASK = { version: 'Release 2026-11', category: 'Dev setup', feature: 'QServer move', name: 'Phone session', ownerWords: 'one chat window on the phone' };

test('a ticket filed over the API shows on the board in Inbox', async () => {
  const d = await desk();
  const made = await d.call('POST', '/api/tickets', ASK);
  assert.deepEqual([made.status, made.body.key, made.body.status], [201, 'T-0001', 'inbox']);
  const board = await d.call('GET', '/api/board');
  assert.deepEqual(board.body.tickets.map((t) => [t.key, t.status, t.feature]), [['T-0001', 'inbox', 'QServer move']]);
  assert.equal(board.body.config.maxBuilding, 8);
  await d.close();
});

test('the API refuses strangers, broken rules and unknown tickets with a reason', async () => {
  const d = await desk(); await d.call('POST', '/api/tickets', ASK);
  const stranger = await d.call('POST', '/api/tickets', ASK, 'stranger');
  assert.deepEqual([stranger.status, stranger.body.error], [403, 'unknown_user']);
  const early = await d.call('POST', '/api/tickets/T-0001/move', { to: 'ready' });
  assert.deepEqual([early.status, early.body.error], [409, 'no_repeat_check']);
  assert.equal((await d.call('GET', '/api/tickets/T-0099')).status, 404);
  assert.equal((await d.call('GET', '/api/board')).body.tickets[0].status, 'inbox');
  await d.close();
});

test('a ticket walks the whole board over the API and keeps its proof', async () => {
  const d = await desk(); await d.call('POST', '/api/tickets', ASK);
  await d.call('PATCH', '/api/tickets/T-0001', { prompt: 'Start a named session.', agent: 'builder-1', model: 'opus-5.5 medium', branch: 'feature/t-0001', fields: { repeatCheck: 'clear', checks: 'gate green', review: 'fixed', commits: ['abc123'], snippet: 'x' } });
  for (const to of ['ready', 'building', 'review', 'waiting_owner']) assert.equal((await d.call('POST', '/api/tickets/T-0001/move', { to })).status, 200, to);
  await d.call('POST', '/api/tickets/T-0001/claim', { paths: ['bin/cc-run'] });
  assert.equal((await d.call('PATCH', '/api/tickets/T-0001', { finalBranch: 'dev' })).body.error, 'owner_only');
  await d.call('PATCH', '/api/tickets/T-0001', { finalBranch: 'dev', fields: { pr: 'https://github.com/x/y/pull/14', tokens: { opus: 180000 } } }, 'owner');
  assert.equal((await d.call('POST', '/api/tickets/T-0001/move', { to: 'done' })).body.error, 'owner_only');
  const done = await d.call('POST', '/api/tickets/T-0001/move', { to: 'done' }, 'owner');
  assert.deepEqual([done.status, done.body.status, done.body.fields.tokens.opus], [200, 'done', 180000]);
  const full = (await d.call('GET', '/api/tickets/T-0001')).body;
  assert.equal(full.history.at(-1).who, 'owner'); assert.deepEqual(full.claims, []);
  const like = await d.call('GET', '/api/similar?q=' + encodeURIComponent('one chat window on my phone'));
  assert.deepEqual(like.body.map((c) => c.key), ['T-0001']);
  await d.close();
});

test('the board page is served and files outside it are not', async () => {
  const d = await desk();
  const res = await fetch(d.base + '/'); const html = await res.text();
  assert.equal(res.status, 200); assert.match(res.headers.get('content-type'), /text\/html/);
  assert.match(html, /<title>Dev Desk<\/title>/);
  assert.equal((await fetch(d.base + '/../src/store.mjs')).status, 404);
  await d.close();
});

// Accounts page API. Same stand-in sign-in script as test/accounts.test.mjs.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openAccounts } from '../src/accounts.mjs';

test('accounts are added and switched from the board by an owner only, and no token is ever sent out', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-api-acc-'));
  const accounts = openAccounts({ slotsDir: join(dir, 'slots'), liveFile: join(dir, 'live.json'), profileUrl: 'http://127.0.0.1:9/never-used',
    loginCommand: ['sh', join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'fake-login.sh')] });
  const server = createDeskServer(openStore(':memory:', CONFIG), { accounts });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, user) => { const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-desk-user': user }, body: body && JSON.stringify(body) }); return { status: res.status, body: await res.json() }; };

  const refused = await call('POST', '/api/accounts/login', { name: 'work' }, 'manager');
  assert.deepEqual([refused.status, refused.body.error], [403, 'owner_only']);
  process.env.STUB_WHO = 'work';
  const started = await call('POST', '/api/accounts/login', { name: 'work' }, 'owner');
  assert.equal(started.body.url, 'https://claude.example/oauth?state=abc');
  const added = await call('POST', `/api/accounts/login/${started.body.id}/code`, { code: 'good-code' }, 'owner');
  assert.deepEqual([added.status, added.body.name, added.body.plan], [200, 'work', 'Max 20x']);
  assert.equal((await call('POST', '/api/accounts/work/use', {}, 'manager')).body.error, 'owner_only');
  assert.equal((await call('POST', '/api/accounts/work/use', {}, 'owner')).body.active, true);
  const listed = await call('GET', '/api/accounts', undefined, 'manager');
  assert.deepEqual(listed.body.map((a) => [a.name, a.active]), [['work', true]]);
  assert.doesNotMatch(JSON.stringify([started.body, added.body, listed.body]), /tok-|ref-/);
});

test('the activity view and the board read the session logs; a ticket shows the tokens spent on its branch', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-api-act-')); const p = join(dir, '-home-x-code-AC-ERP'); (await import('node:fs')).mkdirSync(p);
  const line = (id, min) => JSON.stringify({ timestamp: new Date(Date.now() - min * 60_000).toISOString(), cwd: '/home/x/code/AC_ERP', gitBranch: 'feature/t-0001',
    message: { id, model: 'claude-opus-5-5', usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } });
  (await import('node:fs')).writeFileSync(join(p, 'abc.jsonl'), line('m1', 1) + '\n');
  const store = openStore(':memory:', CONFIG);
  store.createTicket({ ...ASK }, 'manager'); store.update('T-0001', { branch: 'feature/t-0001' }, 'manager');
  const server = createDeskServer(store, { activityDir: dir });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`; const h = { headers: { 'x-desk-user': 'manager' } };
  const act = await (await fetch(base + '/api/activity', h)).json();
  assert.deepEqual([act.summary.agentsRunning, act.summary.total, act.sessions[0].repo], [1, 15, 'AC_ERP']);
  const board = await (await fetch(base + '/api/board', h)).json();
  assert.equal(board.tickets[0].tokensSpent, 15);
  assert.equal((await fetch(base + '/api/activity', { headers: { 'x-desk-user': 'stranger' } })).status, 403);
});

// Raw requests: fetch will not let a test pick the Host header a rebinding page would send.
const raw = (port, method, path, headers = {}) => new Promise((resolve, reject) => {
  const req = request({ host: '127.0.0.1', port, method, path, headers }, (res) => { let b = ''; res.on('data', (c) => (b += c)); res.on('end', () => resolve({ status: res.statusCode, body: b ? JSON.parse(b) : null })); });
  req.on('error', reject); req.end();
});

test('a page on another site cannot act through the local listener, even with a trusted name', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-api-host-'));
  const accounts = openAccounts({ slotsDir: join(dir, 'slots'), liveFile: join(dir, 'live.json'), profileUrl: 'http://127.0.0.1:9/never-used', loginCommand: ['true'] });
  const server = createDeskServer(openStore(':memory:', CONFIG), { accounts });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const port = server.address().port;
  const rebound = await raw(port, 'POST', '/api/accounts/x/use', { host: `evil.example:${port}`, 'x-desk-user': 'owner' });
  assert.deepEqual([rebound.status, rebound.body.error], [403, 'bad_host']);
  const foreign = await raw(port, 'GET', '/api/board', { host: `127.0.0.1:${port}`, origin: 'http://evil.example', 'x-desk-user': 'owner' });
  assert.equal(foreign.status, 403);
  const cli = await raw(port, 'GET', '/api/board', { host: `127.0.0.1:${port}`, 'x-desk-user': 'manager' }); // what src/cli.mjs sends
  assert.equal(cli.status, 200);
  const page = await raw(port, 'GET', '/api/board', { host: `localhost:${port}`, origin: `http://localhost:${port}`, 'x-desk-user': 'owner' });
  assert.equal(page.status, 200);
});

test('a broken change over the API is a 409 with a reason', async (t) => {
  const d = await desk(); t.after(d.close); await d.call('POST', '/api/tickets', ASK);
  const r = await d.call('PATCH', '/api/tickets/T-0001', { priority: null });
  assert.deepEqual([r.status, r.body.error], [409, 'bad_value']);
});

test('reading tickets on the local listener needs a name from the user list', async (t) => {
  const d = await desk(); t.after(d.close); await d.call('POST', '/api/tickets', ASK);
  for (const path of ['/api/board', '/api/similar?q=phone', '/api/tickets/T-0001']) {
    const res = await fetch(d.base + path);
    assert.equal(res.status, 403, path);
    assert.equal((await d.call('GET', path, undefined, 'stranger')).status, 403, path);
    assert.equal((await d.call('GET', path)).status, 200, path);
  }
  const people = await (await fetch(d.base + '/api/people')).json();               // the page needs names before it has one
  assert.deepEqual(people, { users: ['owner', 'manager'] });
});

test('hosts named in config are matched however they are written', async (t) => {
  const server = createDeskServer(openStore(':memory:', { ...CONFIG, host: 'fe80::1', allowedHosts: ['QServer'] }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const port = server.address().port;
  for (const host of [`qserver:${port}`, `[fe80::1]:${port}`])
    assert.equal((await raw(port, 'GET', '/api/board', { host, 'x-desk-user': 'manager' })).status, 200, host);
  assert.equal((await raw(port, 'GET', '/api/board', { host: `other:${port}`, 'x-desk-user': 'manager' })).status, 403);
});

test('allowedHosts must be a list of names without ports', () => {
  for (const allowedHosts of ['devbox', [7], ['devbox:4780']])
    assert.throws(() => createDeskServer(openStore(':memory:', { ...CONFIG, allowedHosts })), /allowedHosts/, JSON.stringify(allowedHosts));
  assert.doesNotThrow(() => createDeskServer(openStore(':memory:', { ...CONFIG, allowedHosts: ['devbox', 'fe80::1', '[fe80::2]'] })));
});

test('the board page gets its scripts and styles, and the moves the store allows', async (t) => {
  const d = await desk(); t.after(d.close);
  // Δ 2026-12-06 (T-0099): condget.js is one of the page's files now.
  for (const [file, type] of [['filters.js', /javascript/], ['overlay.js', /javascript/], ['panel.js', /javascript/], ['board.css', /text\/css/], ['condget.js', /javascript/]]) {
    const res = await fetch(`${d.base}/${file}`);
    assert.equal(res.status, 200, file); assert.match(res.headers.get('content-type'), type, file);
  }
  assert.equal((await fetch(`${d.base}/login.html.bak`)).status, 404);
  assert.equal((await fetch(`${d.base}/..%2fsrc%2fstore.mjs`)).status, 404);
  const board = await d.call('GET', '/api/board');
  assert.deepEqual(board.body.moves.review, ['building', 'waiting_owner']);
});

test('a refusal says why in a few words, and the board can ask where a card may go', async (t) => {
  const d = await desk(); t.after(d.close); await d.call('POST', '/api/tickets', ASK);
  const r = await d.call('POST', '/api/tickets/T-0001/move', { to: 'ready' });
  assert.deepEqual([r.status, r.body.error, r.body.reason], [409, 'no_repeat_check', 'Needs repeat check']);
  const where = await d.call('GET', '/api/tickets/T-0001/moves');
  assert.equal(where.status, 200);
  assert.deepEqual([where.body.ready, where.body.building], [{ ok: false, reason: 'Needs repeat check', code: 'no_repeat_check' }, { ok: false, reason: 'Not a next step', code: 'bad_move' }]);
  assert.equal((await d.call('GET', '/api/tickets/T-0001/moves', undefined, 'stranger')).status, 403);
});

test('round 10: two clients writing asks from the same base over the API: the second is refused, the first edit stays', async (t) => {
  const d = await desk(); t.after(d.close); const made = (await d.call('POST', '/api/tickets', ASK)).body;
  const a = (n, o = {}) => ({ n, item: `Ask ${n}`, who: 'agent', state: 'next', note: '', ...o });
  const base = (await d.call('PATCH', '/api/tickets/T-0001', { fields: { asks: [a(1), a(2)] }, asksBase: made.fields.asksRev ?? 0 })).body.fields.asksRev;
  assert.equal((await d.call('PATCH', '/api/tickets/T-0001', { fields: { asks: [a(1, { state: 'done' }), a(2)] }, asksBase: base }, 'owner')).status, 200);
  const late = await d.call('PATCH', '/api/tickets/T-0001', { fields: { asks: [a(1), a(2), a(3)] }, asksBase: base });
  assert.deepEqual([late.status, late.body.error, late.body.reason], [409, 'stale_asks', 'Asks changed, reload']);
  assert.equal((await d.call('GET', '/api/tickets/T-0001')).body.fields.asks[0].state, 'done');
});

test('T-0033: a prompt-only ticket over the API, then autofill: owner values kept, a person may not autofill', async (t) => {
  const server = createDeskServer(openStore(':memory:', { ...CONFIG, agents: ['manager'] }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, user) => { const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-desk-user': user }, body: body && JSON.stringify(body) }); return { status: res.status, body: await res.json() }; };
  const made = await call('POST', '/api/tickets', { ownerWords: 'Simpler ticket form', repo: 'dev-desk' }, 'owner');
  assert.deepEqual([made.status, made.body.name, made.body.version], [201, 'Simpler ticket form', '']);
  const filled = await call('POST', '/api/tickets/T-0001/autofill', { version: 'V', category: 'C', feature: 'F' }, 'manager');
  assert.deepEqual([filled.status, filled.body.feature, filled.body.fields.auto.includes('feature')], [200, 'F', true]);
  const kept = await call('POST', '/api/tickets/T-0001/autofill', { repo: 'qserver' }, 'manager');
  assert.deepEqual([kept.status, kept.body.error, kept.body.reason], [409, 'owner_set', 'Owner set, kept']);
  const person = await call('POST', '/api/tickets/T-0001/autofill', { feature: 'G' }, 'owner');
  assert.deepEqual([person.status, person.body.error], [403, 'agent_only']);
  const edit = await call('PATCH', '/api/tickets/T-0001', { feature: 'Mine' }, 'owner');
  assert.equal(edit.body.fields.auto.includes('feature'), false);
  assert.equal((await call('POST', '/api/tickets/T-0001/autofill', { feature: 'F' }, 'manager')).body.error, 'owner_set');
});
