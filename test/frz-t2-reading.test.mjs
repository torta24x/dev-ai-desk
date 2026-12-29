// FRZ-T2 [sev:high] Dev Desk T-0215: before the first scan ends the desk says "reading", never 0 and never a wait.
// Owner words: none (a session finding).
// §1 /api/board and /api/activity answer while the scan is held open; afterwards the full numbers; ETag follows.
// §2 the usage view: top.reading and empty groups, then the rows.
// §3 the board page: the word in the count line, the tab and the Sessions view; no 0, no bars; the poll replaces it.
// §4 the Top token use card: "reading" INSTEAD of "No token use"; "not read" when it failed.
// §5 with the flow collector on, "Agents running" is its figure while the logs are still being read.
// §6 three failed starts: the page says "not read", not "reading" for ever.
// Re-pin 12-29 (T-0324, plan-r2.md "Off the tile: ... tokens"): the board tile no longer shows tokens; they stand in the ticket drawer under Work as "Tokens spent", so s3 reads 380 there. The point stays: reading, then the real number.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, readdirSync, utimesSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { makeDocument } from './fake-dom.mjs';
import { tmpRoot, cleanUp, smallTree, SMALL, GATE, gate, ungate, readerModule, deskWith, boardPage, words, nap, drawerTokens } from './helpers/frz-fixture.mjs';

after(cleanUp);
const OLD = Date.parse('2026-11-21T10:30:00Z') / 1000;
const TICKETS = [{ name: 'zz with tokens', branch: 'feature/zz-1' }, { name: 'zz without a branch' }];

// A desk whose first scan waits for release().
async function held(t, options = {}) {
  const root = tmpRoot(); smallTree(root, Date.now()); gate(root, 'hold'); const mod = await readerModule(); assert.ok(mod, 'src/activity-reader.mjs is there');
  const reader = mod.createActivityReader({ dir: join(root, 'logs'), workerFile: GATE });
  const desk = await deskWith({ activityReader: reader, activityDir: join(root, 'logs'), ...options }, { tickets: TICKETS });
  t.after(async () => { await reader.stop(); await desk.close(); });
  return { root, reader, desk, release: async () => { ungate(root, 'hold'); await reader.ready(); } };
}

test('FRZ-T2 §1 both routes answer while the scan runs: reading, null, never 0; then the numbers', async (t) => {
  const { reader, desk, release } = await held(t);
  const board = await desk.get('/api/board'); const act = await desk.get('/api/activity');
  assert.deepEqual([reader.status().scans, reader.status().running, reader.status().reading], [0, true, true], 'both answers left before the scan ended');
  assert.equal(board.status, 200); assert.equal(board.body.activity.reading, true); assert.equal(board.body.activity.agentsRunning, null);
  assert.deepEqual(board.body.tickets.map((x) => x.tokensSpent), [null, null]);
  assert.deepEqual([act.status, act.body], [200, { reading: true, summary: null, sessions: [], byBranch: {} }]);
  assert.equal((await fetch(desk.base + '/api/board', { headers: { 'x-desk-user': 'manager', 'if-none-match': board.etag } })).status, 304, 'nothing changed: 304');
  await release();
  const full = await desk.get('/api/board', { 'if-none-match': board.etag });
  assert.equal(full.status, 200, 'the numbers are a new body, never a 304 of "reading"'); assert.notEqual(full.etag, board.etag);
  assert.ok(!full.body.activity.reading); assert.ok(!full.body.activity.stale); assert.equal(full.body.activity.agentsRunning, 2); assert.equal(full.body.activity.total, SMALL.total);
  assert.deepEqual(Object.fromEntries(full.body.tickets.map((x) => [x.name, x.tokensSpent])), { 'zz with tokens': SMALL.s1, 'zz without a branch': 0 });
  const later = (await desk.get('/api/activity')).body;
  assert.deepEqual([later.reading ?? false, later.summary.sessions, later.summary.total, later.byBranch['feature/zz-1'].total], [false, 2, SMALL.total, SMALL.s1]);
});

test('FRZ-T2 §2 the usage view: reading with empty groups, then the rows, with no scan of its own', async (t) => {
  const { reader, release } = await held(t); const { createClaudeUsage } = await import('../src/claude-usage.mjs');
  const u = createClaudeUsage({ topSource: reader.top, topStatus: reader.status, activityDir: '/zz-not-there', scanTokens: () => { throw new Error('scanned on the main thread'); }, fetch: async () => { throw new Error('no network'); } });
  const none = { session: [], ticket: [], repo: [], model: [] };
  assert.equal(u.view().top.reading, true, 'before the first watch');
  const v = (await u.watch()).top; assert.equal(v.reading, true); assert.deepEqual([v.h5, v.d7], [none, none]);
  await release(); const w = (await u.watch()).top;
  assert.equal(w.reading, false); assert.ok(!w.stale);
  assert.deepEqual(w.h5.session.map((r) => [r.id, r.tokens]), [['s1', SMALL.h5]]);
  assert.deepEqual(w.d7.repo.map((r) => [r.id, r.tokens]), [['alpha', SMALL.s1], ['beta', SMALL.s2]]);
});

test('FRZ-T2 §3 the board page says reading, and the next poll replaces the word', async (t) => {
  const { desk, release } = await held(t); const p = await boardPage(desk);
  assert.match(p.text('count'), /Agents running: reading/); assert.match(p.text('count') + p.text('figure'), /tokens: reading/i);
  assert.equal(p.text('flowN'), 'reading'); assert.doesNotMatch(p.text('board'), /\d tokens/, 'no token chip');
  const view = p.page.sessionsView((await desk.get('/api/activity')).body).map(words).join(' ');
  assert.match(view, /^Reading the session logs$/); assert.doesNotMatch(view, /\d/);
  await release(); await p.load();
  assert.match(p.text('count'), /Agents running: 2 /); assert.doesNotMatch(p.text('count') + p.text('figure'), /reading|from/i); assert.equal(p.text('flowN'), '2');
  const d = await drawerTokens(p, desk); assert.ok(d.key, 'a ticket with tokens'); assert.match(d.text, /Tokens spent\s*380\b/, 'the real number, read in the drawer');
  assert.match(p.page.sessionsView((await desk.get('/api/activity')).body).map(words).join(' '), /Agents running: 2 \| Sessions: 2 \| Tokens: 400 fresh/);
});

async function card(t, top) {
  const { mountSysUsage } = await import('../public/sysusage.js'); const document = makeDocument();
  const usageRoot = document.createElement('div'), tokensRoot = document.createElement('div'); document.body.append(usageRoot); document.body.append(tokensRoot);
  const m = mountSysUsage({ document, usageRoot, tokensRoot, api: async () => ({ now: Date.now(), limitPct: 91, accounts: [], top, macShare: null }), openAgent: () => {}, openTicket: () => {}, visible: () => true, schedule: () => () => {} });
  await m.show(); await nap(20); m.hide?.(); return tokensRoot.textContent;
}
test('FRZ-T2 §4 the Top token use card: reading instead of "No token use"', async (t) => {
  const g = () => ({ session: [], ticket: [], repo: [], model: [] });
  const reading = await card(t, { reading: true, h5: g(), d7: g() }); assert.match(reading, /reading/i); assert.doesNotMatch(reading, /No token use/);
  const failed = await card(t, { reading: true, failed: true, h5: g(), d7: g() }); assert.match(failed, /not read/i); assert.doesNotMatch(failed, /No token use|reading/);
  const empty = await card(t, { reading: false, h5: g(), d7: g() }); assert.match(empty, /No token use/); assert.doesNotMatch(empty, /reading/i);
});

test('FRZ-T2 §5 with the flow collector on, Agents running is its own figure while the logs are read', async (t) => {
  const { collect } = await import('../src/collector.mjs'); const db = new DatabaseSync(':memory:'); const fix = join(tmpRoot(), 'projects');
  cpSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'collector', 'projects'), fix, { recursive: true });
  for (const f of readdirSync(fix, { recursive: true })) utimesSync(join(fix, f), OLD, OLD); // a fresh checkout gives new file times: then every agent looks alive
  await collect({ db, claudeProjectsDir: fix, procRoot: '/zz-no-proc', runGit: async () => null, now: Date.now() });
  db.prepare("UPDATE flow_agent SET state = 'active' WHERE id = (SELECT min(id) FROM flow_agent)").run(); // one live agent, whatever day it is
  const { desk } = await held(t, { flow: { db, config: {} } }); const a = (await desk.get('/api/board')).body.activity; const own = (await desk.get('/api/flow')).body.summary.active;
  assert.equal(own, 1); assert.deepEqual([a.reading, a.agentsRunning], [true, own]);
});

test('FRZ-T2 §6 when the reading failed the page says so', async (t) => {
  const root = tmpRoot(); smallTree(root, Date.now()); gate(root, 'mode', 'exit'); const mod = await readerModule(); assert.ok(mod);
  const reader = mod.createActivityReader({ dir: join(root, 'logs'), workerFile: GATE, backoffMs: 5, log: () => {} }); const desk = await deskWith({ activityReader: reader });
  t.after(async () => { await reader.stop(); await desk.close(); });
  while (reader.status().failures < 3) await nap(10);
  const b = (await desk.get('/api/board')).body.activity; assert.deepEqual([b.reading, b.failed, b.agentsRunning], [true, true, null]);
  const p = await boardPage(desk); assert.match(p.text('count'), /Agents running: not read/); assert.doesNotMatch(p.text('count'), /reading/);
  assert.match(p.page.sessionsView((await desk.get('/api/activity')).body).map(words).join(' '), /not read/);
});
