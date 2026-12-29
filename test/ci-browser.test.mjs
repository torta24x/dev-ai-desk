// DCI-T19 / DCI-T20 the CI tab in a real browser (T-0112 W4, plan sections 5 and 8)
// Owner words (T-0112): "dev desk another tab like a horizontal tab with the CI pipeline ... what is running, what is the
// name, how long it has been running ... what are the stages ... and what are the error logs. Or logs in general".
// Seam: the board page served by the worktree's own createDeskServer (in-memory store) with `ci` = openCi over a mkdtemp
// copy of test/fixtures/ci, driven only through what a person does in Chromium (click, address hash, download).
// The running replay is made alive with a child `sleep` this test owns: its pid goes in replay-home/last.json and lock,
// and openCi reads the real /proc. The server clock is the real one, held back to 2026-12-09 at the latest so the
// fixture runs (2026-12-0x) stay inside the 14-day list window whatever day the suite runs.
// DCI-T19: tab switch, runs list, failed run page with its failed step open and error lines marked, the job download
//          is the whole file, a running run whose log the test appends to shows the new line within 5 s (live tail).
// DCI-T20: a log line `<script>window.__x=1</script>` and a branch `"><img src=x onerror=window.__y=1>` stay text.
// Screenshots (only with DD_SHOTS=1, to DD_SHOT_DIR, default ~/code/my-ops/scratch/t0112/shots): ci-01-tabs, ci-02-runs-list,
// ci-03-run-failed, ci-04-stage-strip, ci-05-live-tail at 1920x1080, ci-06-phone-390 at 390x844.
// Red before: run at bc73c97 (page built, W1 server still the stub: /api/ci/runs never answers 200, the CI tab stays hidden).
// Mutations (tried once in a throwaway worktree, never committed):
//   T19: public/ci.js poll() drops the append of new text -> the live-tail step goes red (probe line never on screen).
//   T20: public/ci.js h() sets `text` with innerHTML instead of textContent -> window.__y is set, red.
// Skips with a reason when Playwright is not found; fails instead when DD_SHOTS=1 (same rule as DDI-T9).
// Ports: any free one over 48100 on 127.0.0.1 only; never a 47xx or 48xx port. Delta 2026-12-29 (T-0326, lead): was the first free of 4972-4975, which other stacks of this machine hold.
// Changed 12-29 (T-0329, owner: "This CI view need to be exactly like GitHub view"): the row says its source, where it had the squares of its stages; the crumb says the workflow; the stage strip stands on Summary, so the steps open Summary for it.
//   Holds T-0112 "what are the stages ... and what are the error logs. Or logs in general": strip with its stages, failed step open, marked lines, whole download, live tail within 5 s, all as before. ci-06-phone-390 shows the new phone layout.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';

const FIX = fileURLToPath(new URL('./fixtures/ci/', import.meta.url));
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const SHOTS = process.env.DD_SHOTS === '1';
const SHOT_DIR = process.env.DD_SHOT_DIR || join(homedir(), 'code', 'my-ops', 'scratch', 't0112', 'shots');
const RA = 'roots/a/testing/reports/ci'; const RB = 'roots/b/testing/reports/ci';
const RED = 'replay-20261207-232458';      // failed: test shard 4/4 red with vitest error lines
const LIVE = 'replay-20261208-091500';     // running: test shard 1/4 log ends inside its running step
const XSS = 'gate-20261208-120500-50021';  // name, branch and log written as markup
const LATEST = Date.parse('2026-12-09T00:00:00Z');
const SHIFT = Math.max(0, Date.now() - LATEST);
const serverNow = () => Date.now() - SHIFT;

// Playwright: DD_PLAYWRIGHT (a path to its index.js), the package by name, or the AC_ERP checkout's pnpm copy (as DDI-T9).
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
const SKIP = !pw && !SHOTS ? 'Playwright not found (set DD_PLAYWRIGHT, or DD_SHOTS=1 to make this a failure)' : false;

// The CI home: a temp copy of the fixture tree, the running replay pointed at a live child pid, nightly logs 3 h old.
function ciHome(pid) {
  const dir = mkdtempSync(join(tmpdir(), 'dci-browser-'));
  cpSync(FIX, dir, { recursive: true });
  const last = join(dir, 'replay-home/last.json');
  const j = JSON.parse(readFileSync(last, 'utf8').replaceAll('__FIXTURE_ROOT__', dir));
  writeFileSync(last, JSON.stringify({ ...j, pid }));
  writeFileSync(join(dir, 'replay-home/lock'), `${pid}\n`);
  const old = new Date(serverNow() - 3 * 3600_000);
  for (const n of readdirSync(join(dir, 'nightly'))) utimesSync(join(dir, 'nightly', n), old, old);
  return dir;
}

async function listenFree(server) {
  for (let i = 0; i < 40; i++) {
    const port = 48101 + Math.floor(Math.random() * 16000);
    const ok = await new Promise((r) => {
      const no = () => r(false);
      server.once('error', no);
      server.listen(port, '127.0.0.1', () => { server.off('error', no); r(true); });
    });
    if (ok) return port;
  }
  throw new Error('no free port over 48100');
}

// One stack for both tests: server, child, browser; all closed in after() even when a test fails.
// The setup runs once; a setup failure fails each test with the same cause.
let stack = null; let ready = null;
const getStack = () => (ready ??= setUp());
async function setUp() {
  const child = spawn('sleep', ['900'], { stdio: 'ignore' });
  const s = { child, dir: null, server: null, browser: null };
  stack = s;
  s.dir = ciHome(child.pid);
  const { openCi } = await import('../src/ci.mjs');
  const ci = openCi({ enabled: true, publicLogs: true, runsDir: join(s.dir, 'runs'), replayRoots: [join(s.dir, RA), join(s.dir, RB)],
    replayHome: join(s.dir, 'replay-home'), nightlyDir: join(s.dir, 'nightly') }, { home: s.dir, now: serverNow, procRoot: '/proc', tickets: () => [] });
  s.server = createDeskServer(openStore(':memory:', CONFIG), { ci });
  s.port = await listenFree(s.server);
  s.base = `http://127.0.0.1:${s.port}`;
  s.browser = await pw.chromium.launch();
  if (SHOTS) mkdirSync(SHOT_DIR, { recursive: true });
  return s;
}
after(async () => {
  if (!stack) return;
  const s = stack;
  try { await s.browser?.close(); } finally {
    try { if (s.server) { s.server.closeAllConnections(); s.server.close(); } } finally {
      try { s.child.kill('SIGTERM'); } finally { if (s.dir) rmSync(s.dir, { recursive: true, force: true }); }
    }
  }
});

async function newPage(s, viewport = { width: 1920, height: 1080 }) {
  const ctx = await s.browser.newContext({ viewport, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner'); } catch {} });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  return { ctx, page, errors };
}
// Shots only on DD_SHOTS=1, so a plain `npm test` never rewrites the hand-off shots.
const shot = (page, name) => (SHOTS ? page.screenshot({ path: join(SHOT_DIR, name) }) : null);
const go = (page, hash) => page.evaluate((h) => { location.hash = h; }, hash);

// Lines the secret filter may touch: any secret word at all, any credential-like shape, any control byte. Kept wider
// than the filter on purpose (it may grow, as W1's adversarial round widened rules 1 and 2): every other line must
// come down byte for byte, and the line count must match, so the download is the whole file.
const DIRTY = /password|passwd|secret|token|api[_-]?key|authorization|cookie|bearer|:\/\/[^\s]*@|eyJ|gh[pousr]_|sk-|AKIA|PRIVATE KEY|[\x00-\x08\x0b-\x1f\x7f]/i;

test('DCI-T19: CI tab, runs list, failed run with marked error lines, whole-file download, live tail within 5 s, phone width',
  { skip: SKIP, timeout: 240_000 }, async (t) => {
    assert.ok(pw, 'DD_SHOTS=1 but Playwright was not found');
    const s = await getStack();
    const { ctx, page, errors } = await newPage(s);
    t.after(() => ctx.close());

    await page.goto(s.base + '/', { waitUntil: 'load' });
    await page.waitForSelector('#board .card, #board', { state: 'attached' });
    const ciTab = page.locator('#ciTab') /* Δ 2026-12-16 (ship): one tab bar */;
    await t.test('the CI tab shows beside Board and Activity once /api/ci/runs answers 200', async () => {
      await ciTab.waitFor({ state: 'visible', timeout: 15_000 });
      // Δ 2026-12-16 (ship, one tab bar): CI sits in the views row right after System
      assert.deepEqual(await page.$$eval('nav.tabs[aria-label="Views"] button', (b) => b.filter((x) => !x.hidden).map((x) => x.id).slice(0, 4)), ['deskTab', 'flowTab', 'sysTab', 'ciTab']);
      await shot(page, 'ci-01-tabs.png');
    });

    await t.test('clicking CI hides the cards, shows the runs list and names it in the address', async () => {
      await ciTab.click();
      await page.waitForSelector(`#ciMain tr.cirow[data-run="${RED}"]`, { timeout: 15_000 });
      assert.equal(await ciTab.getAttribute('aria-selected'), 'true');
      assert.equal(await page.$eval('#cards', (e) => e.hidden), true, '#cards hidden');
      assert.equal(await page.$eval('#ciMain', (e) => e.hidden), false, '#ciMain shown');
      assert.equal(await page.evaluate(() => location.pathname + location.hash), '/ci'); // Delta 2026-12-29 (T-0326, owner 12-29 "almost every tab every card need to have its own URL"): was #ci; the tab and its run (T-0112) keep an address
      const rows = await page.$$eval('#ciMain tr.cirow', (r) => r.map((x) => ({ id: x.dataset.run, state: x.dataset.state })));
      assert.equal(rows.find((r) => r.id === LIVE)?.state, 'running', 'the replay with a live pid runs');
      assert.equal(rows.find((r) => r.id === RED)?.state, 'failed');
      assert.ok(rows.findIndex((r) => r.id === LIVE) < rows.findIndex((r) => r.id === RED), 'running row before finished rows');
      assert.match(await page.textContent('#ciMain .cisummary'), /Running [1-9]/);
      assert.match(await page.textContent(`#ciMain tr.cirow[data-run="${RED}"]`), /Failed[\s\S]*ci:replay[\s\S]*Local/, 'state, name and source on the row');
      await shot(page, 'ci-02-runs-list.png');
    });

    await t.test('the failed run opens with its failed step open and its error lines marked', async () => {
      await page.click(`#ciMain tr.cirow[data-run="${RED}"]`);
      await page.waitForSelector('#ciMain .cistep.failed .cilogbox .cil.lerr', { timeout: 15_000 });
      assert.match(await page.evaluate(() => location.pathname + location.hash), new RegExp(`^/ci/${RED}(/[A-Za-z0-9._-]+)?$`));
      assert.match(await page.textContent('#ciMain .cicrumb'), /CI \/ ci$/);
      assert.equal(await page.$eval('#ciMain .cijobbtn[aria-current="true"]', (b) => b.dataset.state), 'failed', 'the failed job is selected');
      assert.equal(await page.$eval('#ciMain .cistep.failed .cisteph', (b) => b.getAttribute('aria-expanded')), 'true');
      const marks = await page.$$eval('#ciMain .cistep.failed .cil.lerr', (l) => l.map((x) => x.textContent));
      assert.ok(marks.length > 0 && marks.some((x) => /FAIL|AssertionError|Error:/.test(x)), `marked: ${marks.slice(0, 3).join(' | ')}`);
      assert.match(await page.textContent('#ciMain .cistep.failed .cierrn'), new RegExp(`^${marks.length} error lines?$`));
      await shot(page, 'ci-03-run-failed.png');
      await go(page, `#ci/${RED}/.summary`); await page.waitForSelector('#ciMain .cistrip .cistage.failed', { timeout: 15_000 }); // a failed stage in the strip
      await go(page, `#ci/${RED}`); await page.waitForSelector('#ciMain .cistep.failed .cilogbox .cil.lerr', { timeout: 15_000 });
    });

    await t.test("the job download is the whole log: every line, clean lines byte for byte", async () => {
      const file = readFileSync(join(s.dir, RA, RED, 'test-shard-4-4.log'), 'utf8').split('\n');
      const link = page.locator('#ciMain .cijobhead a.cidl');
      assert.match(await link.getAttribute('href'), new RegExp(`^/api/ci/runs/${RED}/log/download\\?job=test-shard-4-4&user=owner$`));
      const [dl] = await Promise.all([page.waitForEvent('download'), link.click()]);
      const got = readFileSync(await dl.path(), 'utf8').split('\n');
      assert.equal(got.length, file.length, 'same number of lines');
      let clean = 0;
      file.forEach((line, i) => { if (!DIRTY.test(line)) { clean += 1; assert.equal(got[i], line, `line ${i + 1}`); } });
      assert.ok(clean > file.length / 2, `most lines are clean (${clean} of ${file.length})`);
    });

    await t.test('a running run: stage strip, and a line appended to its log is on screen within 5 s', async () => {
      await go(page, `#ci/${LIVE}/.summary`);
      await page.waitForSelector('#ciMain .cistrip .cistage.running', { timeout: 15_000 });
      // Stages still to come are drawn from the newest finished run of the same root (root a's red run): dashed, expected.
      const stages = await page.$$eval('#ciMain .cistrip .cistage', (l) => l.map((x) => `${x.dataset.stage}:${x.dataset.state}${x.classList.contains('expected') ? ':expected' : ''}`));
      assert.deepEqual(stages.slice(0, 2), ['checks:passed', 'test:running']);
      assert.ok(stages.length > 2 && stages.slice(2).every((x) => x.endsWith(':expected')), stages.join(' '));
      await page.locator('#ciMain .cistrip').scrollIntoViewIfNeeded();
      await shot(page, 'ci-04-stage-strip.png');
      await go(page, `#ci/${LIVE}`); await page.waitForSelector('#ciMain .cistep.running .cilogbox .cil', { timeout: 15_000 });
      const probe = `DCI-T19 tail probe ${process.pid} ${Date.now()}`;
      const at = Date.now();
      appendFileSync(join(s.dir, RA, LIVE, 'test-shard-1-4.log'), `${probe}\n`);
      await page.waitForFunction((p) => [...document.querySelectorAll('#ciMain .cistep.running .cilogbox .cil')].some((n) => n.textContent === p), probe, { timeout: 5000 });
      t.diagnostic(`tail showed the line after ${Date.now() - at} ms`);
      await page.locator('#ciMain .cistep.running .cilogbox .cil').last().scrollIntoViewIfNeeded();
      await shot(page, 'ci-05-live-tail.png');
    });

    // Review F4: a running run's answer changes as its log grows, and each 5 s run poll redraws the page; the open
    // log box must keep the reader's place (scrolled up to an error, or sideways along a long line).
    await t.test('a reader scrolled inside a running log keeps the place through the run polls (12 s)', async () => {
      const file = join(s.dir, RA, LIVE, 'test-shard-1-4.log');
      const last = `DCI-T19 scroll probe end ${process.pid}`;
      appendFileSync(file, Array.from({ length: 300 }, (_, i) => `scroll probe ${i} ${'x'.repeat(400)}\n`).join('') + `${last}\n`);
      const box = '#ciMain .cistep.running .cilogbox';
      await page.waitForFunction(([sel, p]) => [...document.querySelectorAll(`${sel} .cil`)].some((n) => n.textContent === p), [box, last], { timeout: 10_000 });
      const place = await page.$eval(box, async (b) => {
        b.scrollTop = Math.floor((b.scrollHeight - b.clientHeight) / 2); b.scrollLeft = 200;
        await new Promise((r) => setTimeout(r, 300));
        return { top: b.scrollTop, left: b.scrollLeft, room: b.scrollHeight - b.clientHeight };
      });
      assert.ok(place.room > 1000 && place.top > 500 && place.left > 0, `the box scrolls: ${JSON.stringify(place)}`);
      await page.evaluate(() => { window.__head = document.querySelector('#ciMain .cirunhead'); });
      appendFileSync(file, 'scroll probe more output while the reader is up\n'); // the run moves on: its answer changes
      // 12 s: the server rescans at most every 5 s and the page asks for the run every 5 s, so one changed answer lands.
      await page.waitForTimeout(12_000);
      t.diagnostic(`run page redrawn in the wait: ${await page.evaluate(() => window.__head !== document.querySelector('#ciMain .cirunhead'))}`);
      const now = await page.$eval(box, (b) => ({ top: b.scrollTop, left: b.scrollLeft, attached: b.isConnected }));
      assert.deepEqual(now, { top: place.top, left: place.left, attached: true }, `before ${JSON.stringify(place)}`);
    });

    await t.test('390 px wide: the runs list still lists the runs', async () => {
      const phone = await newPage(s, { width: 390, height: 844 });
      t.after(() => phone.ctx.close());
      await phone.page.goto(s.base + '/#ci', { waitUntil: 'load' });
      await phone.page.waitForSelector(`#ciMain tr.cirow[data-run="${RED}"]`, { timeout: 15_000 });
      const wide = await phone.page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(wide <= 390, `no sideways page scroll at 390 px (scrollWidth ${wide})`);
      await shot(phone.page, 'ci-06-phone-390.png');
      assert.deepEqual(phone.errors, []);
    });
    assert.deepEqual(errors, [], 'no page errors');
  });

test('DCI-T20: markup in a run name, branch and log line stays text and never runs', { skip: SKIP, timeout: 120_000 }, async (t) => {
  assert.ok(pw, 'DD_SHOTS=1 but Playwright was not found');
  const s = await getStack();
  const { ctx, page, errors } = await newPage(s);
  t.after(() => ctx.close());
  await page.goto(s.base + '/#ci', { waitUntil: 'load' });
  await page.waitForSelector(`#ciMain tr.cirow[data-run="${XSS}"]`, { timeout: 15_000 });
  assert.equal(await page.textContent(`#ciMain tr.cirow[data-run="${XSS}"] .ciname`), '<img src=x onerror=1>');
  assert.equal(await page.textContent(`#ciMain tr.cirow[data-run="${XSS}"] .cibranch`), '"><img src=x onerror=window.__y=1>');
  await page.click(`#ciMain tr.cirow[data-run="${XSS}"]`);
  await page.waitForFunction(() => [...document.querySelectorAll('#ciMain .cilogbox .cil')].some((n) => n.textContent === '<script>window.__x=1</script>'), null, { timeout: 15_000 });
  assert.equal(await page.textContent('#ciMain .cirunhead .cibranch'), '"><img src=x onerror=window.__y=1>');
  await page.waitForTimeout(500); // give any planted handler time to fire
  assert.deepEqual(await page.evaluate(() => [typeof window.__x, typeof window.__y]), ['undefined', 'undefined']);
  assert.equal(await page.$$eval('#ciMain img, #ciMain script', (n) => n.length), 0, 'no element made from data');
  assert.deepEqual(errors, []);
});
