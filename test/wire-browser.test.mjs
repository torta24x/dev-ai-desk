// DDI-T9 [sev:high] the wire, in a real browser (T-0099 W2)
// Owner words (2026-12-06): "it is getting slower". Measured cause (plan section 15): no compression and no repeat
// saving on the polls: /api/board (262 KB) every 10 s and about 100 KB of flow data every 30 s, per open tab.
// Seam: the board page served by the worktree's own createDeskServer, read through Chromium's own network log (CDP),
// driven only through the page globals load() and refreshActivity() and the Activity card's window select.
// §1 the first /api/board and /api/flow answers are content-encoding gzip and at most 40% of their decoded bytes
// §2 a repeat poll with nothing changed: /api/board, /api/flow, /api/flow/agents, /api/flow/tasks each answer 304, under 1024 bytes
// §3 the page still renders after the 304s: the same tickets on the board, the same cards in the graph (kept object reused)
// §4 a ticket changed through the API: the next poll of /api/board answers 200 and the new name is on screen
// Mutations: drop the if-none-match line in public/condget.js, §2 goes red; hash the /api/flow body with `at` left in, §2 goes red for /api/flow.
// Skips with a reason when Playwright is not found; fails instead when DD_SHOTS=1 (same rule as DDI-T3).
// Nothing touches the live board: an in-memory store and the collector fixture, on a free port in 4890-4899 (never 4780).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readdirSync, statSync, utimesSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { collect } from '../src/collector.mjs';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'collector');
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const SHOTS = process.env.DD_SHOTS === '1';
const RUN = `ZZ probe ${process.pid}`;
const FLOW_NOW = Date.parse('2026-11-21T10:30:00Z'); // the collector fixture's records are from this day (see flow-api.test.mjs)

// Playwright: DD_PLAYWRIGHT (a path to its index.js), the package by name, or the AC_ERP checkout's pnpm copy.
async function loadPlaywright() {
  const tries = [];
  if (process.env.DD_PLAYWRIGHT) tries.push(pathToFileURL(process.env.DD_PLAYWRIGHT).href);
  tries.push('playwright');
  const pnpm = join(homedir(), 'code', 'AC_ERP', 'node_modules', '.pnpm');
  if (existsSync(pnpm)) for (const d of readdirSync(pnpm).filter((n) => /^playwright@\d/.test(n)).sort().reverse())
    tries.push(pathToFileURL(join(pnpm, d, 'node_modules', 'playwright', 'index.js')).href);
  for (const spec of tries) { try { const m = await import(spec); const pw = m.default ?? m; if (pw.chromium) return pw; } catch { /* next */ } }
  return null;
}
const pw = await loadPlaywright();

async function flowDb() {
  const dir = mkdtempSync(join(tmpdir(), 'desk-wire-'));
  cpSync(FIX, dir, { recursive: true, verbatimSymlinks: true });
  const now = Date.now(); const t = new Date(now - 40 * 60_000);
  const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (n.endsWith('.jsonl')) utimesSync(p, t, t); } };
  walk(join(dir, 'projects'));
  const db = new DatabaseSync(':memory:');
  await collect({ db, claudeProjectsDir: join(dir, 'projects'), procRoot: join(dir, 'proc'), now, config: {}, runGit: async () => null,
    boardTickets: [{ key: 'T-0042', agent: 't-0042-builder', branch: 'feature/t-0042-flow', name: 'Flow collector', ownerWords: 'show me the flow' }] });
  db.prepare("UPDATE flow_agent SET state = 'active'").run(); // running agents: the graph's default view shows their chains (as DDR4-T5 does)
  return db;
}

async function listenFree(server) {
  for (let port = 4890; port <= 4899; port++) {
    const ok = await new Promise((r) => { server.once('error', () => r(false)); server.listen(port, '127.0.0.1', () => r(true)); });
    if (ok) return port;
  }
  throw new Error('no free port in 4890-4899');
}

// Chromium's own record of every /api answer: status, content-encoding, bytes on the wire and bytes after decoding.
function netLog(cdp) {
  const byId = new Map(); const done = [];
  cdp.on('Network.responseReceived', ({ requestId, response }) => {
    const u = new URL(response.url); if (!u.pathname.startsWith('/api/')) return;
    const h = Object.fromEntries(Object.entries(response.headers).map(([k, v]) => [k.toLowerCase(), v]));
    byId.set(requestId, { path: u.pathname, url: u.pathname + u.search, status: response.status, encoding: h['content-encoding'] ?? null, decoded: 0, encoded: null });
  });
  cdp.on('Network.dataReceived', ({ requestId, dataLength }) => { const r = byId.get(requestId); if (r) r.decoded += dataLength; });
  cdp.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => { const r = byId.get(requestId); if (r) { r.encoded = encodedDataLength; byId.delete(requestId); done.push(r); } });
  return done;
}
const quiet = async (page, log, ms = 600) => { let n = -1; while (n !== log.length) { n = log.length; await page.waitForTimeout(ms); } };
const see = (r) => `${r.url} ${r.status} ${r.encoding ?? 'plain'} ${r.encoded} B wire / ${r.decoded} B decoded`;

test('DDI-T9: board and flow polls are gzip on first load, 304 under 1 KB on a repeat, and the page still renders',
  { skip: !pw && !SHOTS ? 'Playwright not found (set DD_PLAYWRIGHT, or DD_SHOTS=1 to make this a failure)' : false, timeout: 120_000 }, async (t) => {
    assert.ok(pw, 'DD_SHOTS=1 but Playwright was not found');
    const store = openStore(':memory:', CONFIG);
    for (let i = 1; i <= 40; i++)
      store.createTicket({ version: 'Release 2026-12', category: 'Dev Desk', feature: `Wire ${i}`, name: `${RUN} ticket ${i}`, ownerWords: `${RUN} owner words for ticket number ${i}` }, 'manager');
    const server = createDeskServer(store, { flow: { db: await flowDb(), config: {}, status: () => ({ runs: 1 }), now: () => FLOW_NOW } });
    const port = await listenFree(server);
    const base = `http://127.0.0.1:${port}`;
    const browser = await pw.chromium.launch();
    t.after(async () => { await browser.close(); server.closeAllConnections(); server.close(); });
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner'); } catch {} });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page); await cdp.send('Network.enable');
    const log = netLog(cdp);

    await page.goto(base + '/', { waitUntil: 'load' });
    await page.waitForSelector('#board .card');
    await page.click('#stripR'); // Delta 2026-12-29 (T-0336): was the narrow card; the side tab opens Activity (the Activity card in front): its graph polls /api/flow/*
    await page.waitForSelector('[data-open]', { state: 'attached', timeout: 15_000 }); await page.click('[data-open]', { position: { x: 24, y: 10 } }); // a click on its words; T-0447: All chains is a grid; open the first chain
    await page.waitForSelector('[data-node]', { state: 'attached', timeout: 15_000 }).catch((e) => { throw new Error(`no graph card: ${log.map(see).join(' | ')}`, { cause: e }); });
    await quiet(page, log);

    const firstOk = (path) => log.find((r) => r.path === path && r.status === 200);
    await t.test('§1 first /api/board answer is gzip, at most 40% of its decoded bytes', () => {
      const r = firstOk('/api/board'); assert.ok(r, 'no 200 /api/board');
      t.diagnostic(`first board: ${see(r)}`);
      assert.equal(r.encoding, 'gzip', see(r));
      assert.ok(r.encoded <= 0.4 * r.decoded, `wire over 40% of decoded: ${see(r)}`);
    });
    await t.test('§1 first /api/flow answer is gzip, at most 40% of its decoded bytes', () => {
      const r = firstOk('/api/flow'); assert.ok(r, 'no 200 /api/flow');
      t.diagnostic(`first flow: ${see(r)}`);
      assert.equal(r.encoding, 'gzip', see(r));
      assert.ok(r.encoded <= 0.4 * r.decoded, `wire over 40% of decoded: ${see(r)}`);
    });

    // §2 repeat with nothing changed: the page's own polls, called by hand.
    const snap = () => page.evaluate(() => ({
      tickets: [...document.querySelectorAll('#board .card')].map((c) => c.textContent),
      nodes: [...document.querySelectorAll('[data-node]')].map((n) => n.getAttribute('data-node')).sort(),
    }));
    // The Activity card's own refresh (what its 30 s timer runs) is reached by re-choosing the window in its select.
    // The first choice turns the opening '/api/flow' into '/api/flow?window=..', so it runs once BEFORE the mark:
    // inside the mark every URL is one the page has already fetched with nothing changed since.
    const rechoose = () => page.evaluate(() => document.querySelector('[data-window]').dispatchEvent(new Event('change')));
    await rechoose(); await quiet(page, log);
    const before = await snap();
    const mark = log.length;
    await page.evaluate(async () => { await load(); await refreshActivity(); });
    await rechoose();
    await quiet(page, log);
    const repeat = log.slice(mark);
    t.diagnostic(`repeat: ${repeat.map(see).join(' | ')}`);
    for (const path of ['/api/board', '/api/flow', '/api/flow/agents', '/api/flow/tasks']) {
      await t.test(`§2 repeat ${path} answers 304 and transfers under 1024 bytes`, () => {
        const rs = repeat.filter((r) => r.path === path);
        assert.ok(rs.length > 0, `no repeat request to ${path}`);
        for (const r of rs) { assert.equal(r.status, 304, see(r)); assert.ok(r.encoded < 1024, see(r)); }
      });
    }
    await t.test('§3 after the repeat the board shows the same tickets and the graph the same cards', async () => {
      const after = await snap();
      assert.equal(before.tickets.length, 40, 'board before');
      assert.ok(before.nodes.length > 0, 'graph before');
      assert.deepEqual(after, before);
    });

    await t.test('§4 a ticket changed through the API: the next board poll is 200 and the new name is on screen', async () => {
      const renamed = `${RUN} renamed`;
      const res = await fetch(`${base}/api/tickets/T-0001`, { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-desk-user': 'manager' }, body: JSON.stringify({ name: renamed }) });
      assert.equal(res.status, 200, 'rename');
      const m = log.length;
      await page.evaluate(async () => { await load(); });
      await quiet(page, log);
      const boards = log.slice(m).filter((r) => r.path === '/api/board');
      assert.ok(boards.length > 0 && boards.every((r) => r.status === 200), boards.map(see).join(' | '));
      assert.ok(await page.evaluate((n) => document.getElementById('board').textContent.includes(n), renamed), 'new name on the board');
    });
  });
