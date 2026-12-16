// DCI-T74 [sev:medium] the CI tab at 1920x1080: runs list shot, and a failed run whose log hides a planted password
// Owner words (T-0114, manager follow-up filed from the T-0112 review rounds; not an owner ask): the CI tab must read
// well at 1920 and never show a secret. Lead ruling 12-14: "redaction errs on hiding more".
// Round rule (r14): "UI change: a Playwright test at 1920x1080 saves its own screenshot" to the work folder's shots/.
// Seam: the board page served by createDeskServer (in-memory store) with `ci` = openCi over a mkdtemp COPY of
// test/fixtures/ci, clock held back to 2026-12-09. One failed `gate` run is added; its log holds
// `CURL -u admin:plantedshotpw https://api.example.com/x` (upper case, the 6d leak: shown before W1 S6d).
// Steps: (1) CI tab lists >= 5 rows and the summary strip; (2) the added run opens, its log shows `CURL -u [hidden]`
// and the page text holds no plantedshotpw; (3) no page error; (4) top of runs table and log box printed, not asserted.
// Shots (only with DD_SHOTS=1, into DD_SHOT_DIR): ci-list-1920.png, ci-log-hidden-1920.png.
// Mutation: W1 S6d with the `i` flag dropped from the curl rule -> the password shows, step 2 red.
// Playwright: DD_PLAYWRIGHT_ROOT (default ~/code/personal/career-ops-desk); not found = skip, with DD_SHOTS=1 = fail.
// Ports: first free of 4790-4799 on 127.0.0.1.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';

const FIX = fileURLToPath(new URL('./fixtures/ci/', import.meta.url));
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const SHOTS = process.env.DD_SHOTS === '1';
const SHOT_DIR = process.env.DD_SHOT_DIR || join(homedir(), 'code', 'my-ops', 'dev-desk-work', 'T-0114', 'shots');
const RA = 'roots/a/testing/reports/ci'; const RB = 'roots/b/testing/reports/ci';
const RUN = 'gate-20261208-130000-50030';
const PLANTED = 'plantedshotpw';
const LATEST = Date.parse('2026-12-09T00:00:00Z');
const SHIFT = Math.max(0, Date.now() - LATEST);
const serverNow = () => Date.now() - SHIFT;

function loadPlaywright() {
  const root = process.env.DD_PLAYWRIGHT_ROOT || join(homedir(), 'code', 'personal', 'career-ops-desk');
  try { const m = createRequire(join(root, 'package.json'))('@playwright/test'); return m.chromium ? m : null; } catch { return null; }
}
const pw = loadPlaywright();
const SKIP = !pw && !SHOTS ? 'Playwright not found (set DD_PLAYWRIGHT_ROOT, or DD_SHOTS=1 to make this a failure)' : false;

function ciHome() {
  const dir = mkdtempSync(join(tmpdir(), 'dci-shots-'));
  cpSync(FIX, dir, { recursive: true });
  const last = join(dir, 'replay-home/last.json');
  writeFileSync(last, readFileSync(last, 'utf8').replaceAll('__FIXTURE_ROOT__', dir));
  const old = new Date(serverNow() - 3 * 3600_000);
  for (const n of readdirSync(join(dir, 'nightly'))) utimesSync(join(dir, 'nightly', n), old, old);
  const at = new Date(serverNow() - 3600_000).toISOString();
  const end = new Date(serverNow() - 3500_000).toISOString();
  const base = JSON.parse(readFileSync(join(dir, 'runs/gate-20261208-120000-50020/run.json'), 'utf8'));
  const run = { ...base, id: RUN, name: 'deploy gate', command: 'npm run deploy', pid: 50030, pidStart: 700000030,
    state: 'failed', startedAt: at, endedAt: end, exit: 1,
    jobs: [{ ...base.jobs[0], name: 'deploy gate', state: 'failed', startedAt: at, endedAt: end, seconds: 100, steps: [] }] };
  mkdirSync(join(dir, 'runs', RUN), { recursive: true });
  writeFileSync(join(dir, 'runs', RUN, 'run.json'), JSON.stringify(run, null, 2));
  writeFileSync(join(dir, 'runs', RUN, 'log.txt'), `npm run deploy\nCURL -u admin:${PLANTED} https://api.example.com/x\nError: deploy failed\n`);
  return dir;
}

async function listenFree(server) {
  for (let port = 4790; port <= 4799; port++) {
    const ok = await new Promise((r) => {
      const no = () => r(false);
      server.once('error', no);
      server.listen(port, '127.0.0.1', () => { server.off('error', no); r(true); });
    });
    if (ok) return port;
  }
  throw new Error('no free port in 4790-4799');
}

let stack = null;
after(async () => {
  if (!stack) return;
  const s = stack;
  try { await s.browser?.close(); } finally {
    try { if (s.server) { s.server.closeAllConnections(); s.server.close(); } } finally { if (s.dir) rmSync(s.dir, { recursive: true, force: true }); }
  }
});

test('DCI-T74: CI tab at 1920 lists the runs; a failed run opens with its log, the planted password hidden', { skip: SKIP, timeout: 120_000 }, async (t) => {
  assert.ok(pw, 'DD_SHOTS=1 but Playwright was not found');
  const s = stack = { dir: ciHome(), server: null, browser: null };
  const { openCi } = await import('../src/ci.mjs');
  const ci = openCi({ enabled: true, publicLogs: true, runsDir: join(s.dir, 'runs'), replayRoots: [join(s.dir, RA), join(s.dir, RB)],
    replayHome: join(s.dir, 'replay-home'), nightlyDir: join(s.dir, 'nightly') }, { home: s.dir, now: serverNow, procRoot: '/proc', tickets: () => [] });
  s.server = createDeskServer(openStore(':memory:', CONFIG), { ci });
  const base = `http://127.0.0.1:${await listenFree(s.server)}`;
  s.browser = await pw.chromium.launch();
  if (SHOTS) mkdirSync(SHOT_DIR, { recursive: true });
  const ctx = await s.browser.newContext({ viewport: { width: 1920, height: 1080 } });
  t.after(() => ctx.close());
  await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner'); } catch {} });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  const shot = (name) => (SHOTS ? page.screenshot({ path: join(SHOT_DIR, name) }) : null);

  await page.goto(base + '/', { waitUntil: 'load' });
  const tab = page.locator('#ciTab') /* Δ 2026-12-16 (ship): one tab bar */;
  await tab.waitFor({ state: 'visible', timeout: 15_000 });
  await tab.click();
  await page.waitForSelector(`#ciMain tr.cirow[data-run="${RUN}"]`, { timeout: 15_000 });
  assert.ok((await page.$$('#ciMain tr.cirow')).length >= 5, 'at least 5 run rows');
  assert.ok(await page.$('#ciMain .cisummary'), 'the summary strip');
  await shot('ci-list-1920.png');
  const topRuns = await page.$eval('#ciMain tr.cirow', (e) => e.getBoundingClientRect().top);

  await page.click(`#ciMain tr.cirow[data-run="${RUN}"]`);
  await page.waitForFunction(() => /Error: deploy failed/.test(document.querySelector('#ciMain .cilogbox')?.textContent || ''), null, { timeout: 15_000 });
  const logText = await page.textContent('#ciMain .cilogbox');
  assert.match(logText, /CURL -u \[hidden\]/, `log pane: ${logText}`);
  assert.ok(!(await page.textContent('body')).includes(PLANTED), 'page text holds no planted password');
  await shot('ci-log-hidden-1920.png');
  const topLog = await page.$eval('#ciMain .cilogbox', (e) => e.getBoundingClientRect().top);
  const line = `T74 top runs=${(topRuns / 10.8).toFixed(1)}% log=${(topLog / 10.8).toFixed(1)}%`;
  t.diagnostic(line);
  console.log(line);
  assert.deepEqual(errors, [], 'no page errors');
});
