// SGN-T11 [sev:critical] Dev Desk T-0269, phase 2: what a view user reads, on real listeners with the sign-in ON.
// Owner words (25 Dec, verbatim): "One is a view user who cannot make any change"
// §1 the board answer says who looks: viewer { name, kind, guest }, me; a view user gets no private base name and no handover word
// §2 every private read is refused to a view user (403 view_only, or 404 where the door has no such route); the open reads pass
// §3 branches and CI: a view user on the LOCAL door reads what a guest of the public door reads (no private project, no screenshot, no log, no machine detail)
// §6 the chat (chat-api.mjs, the kind function): that owner uses it, a view user is refused, on real listeners
// §4 an agent with its token: the board reads, not the pages, not the window sizes · §5 an owner whose name is in agents too is an admin with the passcode, and his token is void
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROUTES } from './sgn-t2-routes.mjs';
import { GATE_CODES, PASS, doorsDesk, signInConfig } from './fixtures/signin-doors.mjs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { chatDesk, PASS as CHAT_PASS, ROW } from './fixtures/chat/chat-desk.mjs';
import { sessionOf, wire } from './fixtures/signin-doors.mjs';

const DOORS = ['local', 'public'];
const OPEN = 'aaaaaaaaaaaaaaaa', SECRET = 'bbbbbbbbbbbbbbbb';
const row = (id, branch, more = {}) => ({ id, branch, subject: `work on ${branch} by maker@example.test`, shots: [{ name: 'one.png' }], features: ['f'], trail: { steps: [{ agent: 'build' }], more: { steps: 1 } }, ...more });
const VIEW = () => ({ enabled: true, shots: true, repos: [{ name: 'open1', private: false, rows: [row(OPEN, 'feature/open-lamps')] }, { name: 'secret1', private: true, rows: [row(SECRET, 'feature/omega-secret')] }] });
const branches = { enabled: true, view: () => VIEW(), watch: async () => VIEW(), eventSource: (id) => (id === SECRET ? { name: 'secret1' } : id === OPEN ? { name: 'open1' } : null), shotSource: () => null };
const run = () => ({ id: 'run1', source: 'local', kind: 'replay', name: 'made up run', repo: 'secret1', branch: 'feature/omega-secret', sha: 'abc1234', starter: { session: 'session-of-the-owner', ticket: 'T-0001' }, state: 'passed',
  startedAt: new Date().toISOString(), endedAt: new Date().toISOString(), seconds: 1, jobs: [], command: 'make the-secret-thing', cwd: '/made/up/secret', host: 'made-up-host', pid: 77 });
const openRun = () => ({ ...run(), id: 'run2', repo: 'open1', branch: 'feature/open-lamps', starter: { session: 'session-of-the-owner', ticket: null } });
const ci = { config: { publicLogs: false, days: 14, limit: 200, listMs: 1000, runMs: 1000, tailMs: 1000 }, now: () => Date.now(), list: async () => ({ runs: [run(), openRun()], skipped: 0 }), get: async (id) => ({ run1: run(), run2: openRun() })[id] ?? null, load: () => ({ load: [0, 0, 0], threads: 1, loadLimit: 1 }), openLog: async () => null };
const CONFIG = () => signInConfig({ branches: { enabled: true, repos: [{ name: 'open1', private: false, dev: 'origin/alpha-open', main: 'origin/main', remote: 'origin' }, { name: 'secret1', private: true, dev: 'origin/omega-secret-base', main: 'origin/main', remote: 'origin' }] } });
const said = (r) => `${r.status} ${r.json?.error ?? r.text.slice(0, 60)}`;

test('SGN-T11 what each kind reads on each door', { timeout: 120000 }, async (t) => {
  const desk = await doorsDesk(t, { config: CONFIG(), more: { branches, ci } }); const token = desk.token('agent1');
  const admin = {}, view = {}; for (const d of DOORS) { admin[d] = await desk.cookieOf(d, 'owner1'); view[d] = await desk.cookieOf(d, 'viewer1'); }
  const get = (door, path, o) => desk.call(door, 'GET', path, o);

  await t.test('§1 the board answer names the viewer; a view user gets no private base name and no handover word', async () => {
    for (const d of DOORS) {
      const v = (await get(d, '/api/board', { cookie: view[d], headers: { 'x-desk-user': 'owner1' } })).json, a = (await get(d, '/api/board', { cookie: admin[d] })).json;
      assert.deepEqual(v.viewer, { name: 'viewer1', kind: 'view', guest: true }, d); assert.equal(v.me, 'viewer1', d);
      assert.deepEqual(a.viewer, { name: 'owner1', kind: 'admin', guest: false }, d); assert.equal(a.me, 'owner1', d);
      assert.ok(v.bases.includes('alpha-open') && !JSON.stringify(v.bases).includes('omega-secret'), `${d} view bases: ${JSON.stringify(v.bases)}`);
      assert.ok(a.bases.includes('omega-secret-base'), `${d} admin bases: ${JSON.stringify(a.bases)}`);
      assert.equal(v.handover, undefined, d);
    }
    assert.deepEqual((await get('local', '/api/board', { cookie: admin.local })).json.handover, { on: true }, 'the admin keeps the Handover tab on the local door');
    const g = (await get('local', '/api/board', { token })).json; assert.deepEqual([g.viewer.kind, g.viewer.name, g.viewer.guest], ['agent', 'agent1', false]);
  });

  await t.test('§2 each private read is refused to a view user; each open read passes', async () => {
    const wrong = []; const reads = ROUTES.filter((r) => r.method === 'GET' && !r.own);
    assert.ok(reads.filter((r) => !r.kinds.includes('view')).length >= 15);
    for (const d of DOORS) for (const r of reads) for (const headers of [{}, { 'x-desk-user': 'owner1' }]) {
      const g = await get(d, `${r.path}${Object.keys(headers).length ? '?user=owner1' : ''}`, { cookie: view[d], headers });
      if (r.kinds.includes('view')) { if (r.doors === 'both' && (g.status === 401 || GATE_CODES.includes(g.json?.error))) wrong.push(`${d} view GET ${r.path}: stopped: ${said(g)}`); continue; }
      const on = r.doors === 'both' || r.doors === d, want = on ? [[403, 'view_only']] : r.doors === 'any' ? [[403, 'view_only'], [404, 'not_found']] : [[404, 'not_found']];
      if (!want.some(([s, e]) => g.status === s && g.json?.error === e)) wrong.push(`${d} view GET ${r.path}: ${said(g)}`);
      if (Object.keys(g.json ?? {}).some((k) => !['error', 'message', 'reason'].includes(k))) wrong.push(`${d} view GET ${r.path}: the refusal carries ${Object.keys(g.json)}`);
    }
    assert.equal(wrong.length, 0, wrong.join('\n'));
    // The page and its files: a view user gets them, with the file that hides what is not theirs.
    for (const d of DOORS) for (const p of ['/', '/index.html', '/viewer.js', '/board.css']) assert.equal((await get(d, p, { cookie: view[d] })).status, 200, `${d} ${p}`);
  });

  await t.test('§3 branches and CI: a view user on the local door reads as a guest of the public door', async () => {
    const paths = ['/api/branches', '/api/branches?peek=1', `/api/branches?repo=secret1`, `/api/branches/shot?id=${SECRET}&n=0`, `/api/branches/events?id=${SECRET}`, `/api/branches/run?id=${SECRET}&key=ci-1`, '/api/ci/runs/run1', '/api/ci/runs/run2', '/api/ci/runs/run1/log?job=a', '/api/ci/runs/run1/log/download'];
    const still = (r) => JSON.stringify([r.status, r.json && { ...r.json, at: 0, startedAt: 0, endedAt: 0 }]);
    for (const p of paths) {
      const l = await get('local', p, { cookie: view.local }), pub = await get('public', p, { cookie: view.public });
      assert.equal(still(l), still(pub), `${p}: local ${said(l)}, public ${said(pub)}`);
      // Changed 26 Dec (T-0256, lead ruling, shown to the owner with S1): a CI run of a private project is hidden from him now, so its project and branch are looked for on the CI paths too.
      for (const secret of ['secret1', 'omega-secret', 'the-secret-thing', '/made/up/secret', 'made-up-host', 'session-of-the-owner', 'maker@example.test', '"steps":[{']) assert.ok(!l.text.includes(secret), `local view ${p} holds ${secret}: ${l.text.slice(0, 300)}`);
    }
    const b = await get('local', '/api/branches', { cookie: view.local }); assert.deepEqual([b.status, b.json.repos.map((r) => r.name), b.json.shots, b.json.repos[0].rows[0].shots], [200, ['open1'], false, null]);
    assert.deepEqual([(await get('local', `/api/branches/shot?id=${OPEN}&n=0`, { cookie: view.local })).json.error, (await get('local', `/api/branches/events?id=${SECRET}`, { cookie: view.local })).status], ['owner_only', 404]);
    // Changed 26 Dec (T-0256, lead ruling, shown to the owner with S1): run1 is of a private project: the 404 of a run that is not there; run2 is of an open one and opens.
    for (const d of DOORS) { const [hidden, nowhere] = [await get(d, '/api/ci/runs/run1', { cookie: view[d] }), await get(d, '/api/ci/runs/run9', { cookie: view[d] })]; assert.deepEqual([hidden.status, hidden.text], [404, nowhere.text], d); assert.equal(nowhere.status, 404, d); assert.deepEqual((await get(d, '/api/ci/runs', { cookie: view[d] })).json.runs.map((x) => x.id), ['run2'], d); }
    const r = await get('local', '/api/ci/runs/run2', { cookie: view.local }); assert.deepEqual([r.status, r.json.logs, r.json.command, r.json.cwd, r.json.starter.session], [200, false, undefined, undefined, undefined]);
    assert.deepEqual([(await get('local', '/api/ci/runs/run1/log?job=a', { cookie: view.local })).json.error], ['local_only']);
    assert.equal((await get('local', '/api/ci/runs?user=owner1', { cookie: view.local })).status, 200, 'the old ?user= is not read: no refusal, no other name');
    // The admin on the local door reads all of it, as before.
    const a = await get('local', '/api/branches', { cookie: admin.local }); assert.deepEqual(a.json.repos.map((x) => x.name), ['open1', 'secret1']); assert.ok(a.json.repos[1].rows[0].shots);
    const ar = await get('local', '/api/ci/runs/run1', { cookie: admin.local }); assert.deepEqual([ar.json.command, ar.json.logs], ['make the-secret-thing', true]);
  });

  await t.test('§4 an agent with its token: the board reads and its own private reads; no page, no window sizes, no branches', async () => {
    const wrong = [];
    for (const r of ROUTES.filter((x) => x.method === 'GET' && !x.own && (x.doors === 'both' || x.doors === 'local'))) {
      const g = await get('local', r.path, { token, headers: { 'x-desk-user': 'owner1' } });
      if (r.kinds.includes('agent') ? g.status === 401 || GATE_CODES.includes(g.json?.error) : g.status !== 403 || g.json?.error !== 'agent_scope') wrong.push(`agent GET ${r.path}: ${said(g)}`);
    }
    assert.equal(wrong.length, 0, wrong.join('\n'));
  });
});

test('SGN-T11 §5 an owner whose name is also in agents: an admin with the passcode on both doors, and his token is void', { timeout: 60000 }, async (t) => {
  const desk = await doorsDesk(t, { config: signInConfig({ owners: ['owner1', 'owner2', 'agent2'] }), people: ['owner1', 'viewer1', 'agent2'] });
  for (const d of DOORS) {
    const c = await desk.cookieOf(d, 'agent2');
    assert.deepEqual((await desk.call(d, 'GET', '/api/board', { cookie: c })).json.viewer, { name: 'agent2', kind: 'admin', guest: false }, d);
    const l = await desk.call(d, 'GET', '/api/layout', { cookie: c }); assert.equal(l.status, 200, `${d} window sizes: ${said(l)}`);
    const p = await desk.call(d, 'GET', '/api/prompts', { cookie: c }); assert.notEqual(p.json?.error, 'owner_only', `${d} prompts: ${said(p)}`);
    const s = await desk.call(d, 'POST', '/api/layout', { cookie: c, body: {} }); assert.notEqual(s.json?.error, 'person_only', `${d} save sizes: ${said(s)}`);
  }
  // prompts.mjs, the kind function: his read of a thread is an admin's read and marks nothing as delivered; the agent's read does.
  const sent = await desk.call('local', 'POST', '/api/prompts', { cookie: await desk.cookieOf('local', 'owner1'), body: { target: 'manager', text: 'a made up prompt', passcode: PASS('owner1') } });
  assert.equal(sent.status, 201, said(sent)); const thread = sent.json.thread ?? sent.json.id; assert.match(String(thread), /^P-\d{4,}$/, JSON.stringify(sent.json));
  const states = () => { const db = new DatabaseSync(desk.files.db, { readOnly: true }); try { return db.prepare('SELECT state FROM prompt_messages WHERE thread = ?').all(thread).map((r) => r.state); } finally { db.close(); } };
  assert.deepEqual(states(), ['queued']);
  const read = await desk.call('local', 'GET', `/api/prompts/${thread}`, { cookie: await desk.cookieOf('local', 'agent2') }); assert.equal(read.status, 200, said(read));
  assert.deepEqual(states(), ['queued'], 'the page read of an owner who is in agents too marked the message delivered');
  assert.deepEqual([(await desk.call('local', 'POST', `/api/prompts/${thread}/reply`, { cookie: await desk.cookieOf('local', 'agent2'), body: { text: 'zz' } })).json?.error], ['agent_only'], 'he is no agent: no reply');
  assert.deepEqual([(await desk.call('local', 'GET', `/api/prompts/${thread}`, { cookie: await desk.cookieOf('local', 'viewer1') })).json?.error, states()[0]], ['view_only', 'queued']);
  assert.equal((await desk.call('local', 'GET', `/api/prompts/${thread}`, { token: desk.token('agent1') })).status, 200); assert.deepEqual(states(), ['delivered'], 'the read of the agent with its token delivers');
  const token = desk.token('agent2'); const g = await desk.call('local', 'GET', '/api/board', { token });
  assert.deepEqual([g.status, g.json.error], [401, 'bad_token'], 'a token under an owner\'s name is void');
  // An agent that is no owner cannot sign in with a passcode, whatever the passcode file holds.
  desk.passcodes.set('agent1', PASS('agent1'));
  for (const d of DOORS) assert.deepEqual([(await desk.login(d, 'agent1')).status], [401], d);
});

test('SGN-T11 §6 the chat with the sign-in on: an owner who is in agents too uses it; a view user and nobody do not', { timeout: 60000 }, async (t) => {
  const { kindOf, signInParts } = await import('../src/signin.mjs'); const { createDeskServer } = await import('../src/server.mjs'); const { openStore } = await import('../src/store.mjs'); const { openPasscodes } = await import('../src/auth.mjs');
  const lists = { users: ['owner1', 'guest1', 'agent1'], owners: ['owner1', 'agent1'], agents: ['agent1'] };
  // The chat of the scratch desk, opened as start() opens it with the sign-in on: with the kind function.
  const x = await chatDesk(t, { config: { owners: lists.owners }, chatMore: { kindOf: kindOf(lists, true) } });
  const config = { ...x.cfg, signIn: { enabled: true } }; const passcodes = openPasscodes(join(x.dir, 'passcodes.json')); passcodes.set('agent1', CHAT_PASS('agent1'));
  const parts = signInParts(config, { dataDir: join(x.dir, 'data'), passcodes, env: {}, log: () => {} }); const store = openStore(x.file, config); t.after(() => store.close());
  const port = {}; for (const [d, publicMode] of [['local', false], ['public', true]]) { const s = createDeskServer(store, { publicMode, passcodes, chat: x.chat, signIn: parts.signIn(publicMode) }); await new Promise((r) => s.listen(0, '127.0.0.1', r)); port[d] = s.address().port; t.after(() => { s.closeAllConnections(); s.close(); }); }
  const own = (p) => ({ host: `127.0.0.1:${p}`, origin: `http://127.0.0.1:${p}`, 'content-type': 'application/json' });
  const cookieOf = async (d, who) => { const r = await wire(port[d], 'POST', '/login', own(port[d]), { user: who, passcode: CHAT_PASS(who) }); assert.equal(r.status, 200, `${d} ${who}: ${r.text}`); return sessionOf(r); };
  const path = `/api/chat/sessions?row=${ROW.open}`;
  const both = await wire(port.local, 'GET', path, { host: `127.0.0.1:${port.local}`, cookie: await cookieOf('local', 'agent1') });
  assert.equal(both.status, 200, `the owner who is in agents too: ${both.text.slice(0, 200)}`); assert.ok(both.json.sessions.length >= 1);
  const pick = await wire(port.local, 'POST', '/api/chat/pick', { ...own(port.local), cookie: await cookieOf('local', 'agent1') }, { row: ROW.open, session: x.ref });
  assert.notEqual(pick.json?.error, 'person_only', pick.text.slice(0, 200));
  for (const d of ['local', 'public']) {
    const v = await wire(port[d], 'GET', path, { host: `127.0.0.1:${port[d]}`, cookie: await cookieOf(d, 'guest1') }); assert.deepEqual([v.status, v.json?.error], [403, 'view_only'], `${d} view`);
    const s = await wire(port[d], 'POST', '/api/chat/send', { ...own(port[d]), cookie: await cookieOf(d, 'guest1') }, x.body({ passcode: CHAT_PASS('guest1') })); assert.deepEqual([s.status, s.json?.error], [403, 'view_only'], `${d} view send`);
    const n = await wire(port[d], 'GET', path, { host: `127.0.0.1:${port[d]}`, 'x-desk-user': 'owner1' }); assert.deepEqual([n.status, n.json?.error], [401, 'not_signed_in'], `${d} nobody`);
  }
  assert.equal(x.sim.w.sent?.length ?? 0, 0, 'nothing was typed into the pane');
});
