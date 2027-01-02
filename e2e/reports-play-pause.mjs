// REP-T14 e2e [sev:critical] Dev Desk T-0412 B2: Reports and Archive tabs, state lines, Pause, Play, Run now, Archive, Restore, in a real browser on a scratch stack.
// Owner words (voice 2026-12-31, verbatim): "I would want it to run on Q server, and it should not end until being explicitly asked for. Or rather ... the dev desk report section should have a reports and then a pause and play button to it, so that if I pause it, it should stop reproducing them, also need to have archive as an option as a tab, so I can move any report to archive if ... I am not using it for long enough."
// REP-T14 s01 owner: Reports 4, Archive 0, state lines and buttons, working area in the top 15 percent. s02 Pause: Play and Paused, reports-switch.json says paused. s03 reload: still Paused.
// REP-T14 s04 Play: Pause again and a Next time. s05 Run now: runNow on disk, the test writes running, one poll later Running and Run now disabled, a second click sends nothing.
// REP-T14 s06 Archive the link row: Reports 3, Archive 1, Restore only. s07 Restore the paused one after archiving it: back, still Paused.
// REP-T14 s08 a view user: no tabs, no buttons, no archived row, its own POST is refused and the file bytes stay. s09 no console error; no request leaves 127.0.0.1.
// Needs the server side of B1 (GET /api/reports with the owner keys, POST /api/reports/switch). Run by hand by the lead after the merge: node e2e/reports-play-pause.mjs
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder), DESK_E2E_PORT (free port), DESK_E2E_SHOTS (folder for the screenshots).
// Own HOME and desk folder, removed at the end; each picture is also kept in .playwright-mcp of this checkout. Exit 1 on any failed step, 2 when it cannot start.
import { ship } from '../test/helpers/top-bar.mjs'; // T-0449: the tab stands in the Ship strip
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

for (const k of ['PLAYWRIGHT_DIR', 'DESK_E2E_SCRATCH', 'DESK_E2E_PORT', 'DESK_E2E_SHOTS']) if (!process.env[k]) { console.log(`need env ${k}`); process.exit(2); }
const PORT = Number(process.env.DESK_E2E_PORT), SHOTS = process.env.DESK_E2E_SHOTS, BASE = `http://127.0.0.1:${PORT}`;
if (!Number.isInteger(PORT) || PORT < 1024 || PORT === 4780 || PORT === 4800) { console.log('DESK_E2E_PORT must be a free port that is not a live desk port'); process.exit(2); }
if (await new Promise((res) => { const s = net.connect(PORT, '127.0.0.1'); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); })) { console.log(`port ${PORT} is busy`); process.exit(2); }
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test');
const WT = join(dirname(fileURLToPath(import.meta.url)), '..'); const { openStore } = await import(join(WT, 'src/store.mjs'));
const KEEP = join(WT, '.playwright-mcp'); for (const d of [process.env.DESK_E2E_SCRATCH, SHOTS, KEEP]) mkdirSync(d, { recursive: true });
const TOP = realpathSync(mkdtempSync(join(process.env.DESK_E2E_SCRATCH, 'rep-t14-'))); const HOME = join(TOP, 'home'), DESK = join(TOP, 'desk'), INBOX = join(DESK, 'inbox'), FILE = join(INBOX, 'reports.json'), RUNS = join(INBOX, 'reports-runs.json'), SWITCH = join(INBOX, 'reports-switch.json'), LOG = join(TOP, 'stack.log');
let child = null, browser = null, page = null, passed = 0, total = 0, code = 1;
const eq = (a, b, w) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); }; const must = (ok, w) => { if (!ok) throw new Error(w); };
const shot = async (name) => { const f = `t0412-${name}.png`; await page.screenshot({ path: join(SHOTS, f) }); copyFileSync(join(SHOTS, f), join(KEEP, f)); };
async function step(name, fn) { total++; let ok = true; try { await fn(); passed++; } catch (e) { ok = false; console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); await page.screenshot({ path: join(SHOTS, `t0412-failed-${name.slice(0, 2)}.png`) }).catch(() => {}); } if (ok) console.log(`ok   ${name}`); }
const switchFile = () => (existsSync(SWITCH) ? JSON.parse(readFileSync(SWITCH, 'utf8')) : null);

try {
  // ---- made-up data: 3 cron reports and 1 link, two results ----
  for (const d of ['home/.claude/hooks', 'home/.claude/projects', 'desk/inbox']) mkdirSync(join(TOP, d), { recursive: true });
  writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'advanced\n'); writeFileSync(join(INBOX, 'mac.json'), JSON.stringify({ machine: 'mac', at: Date.now(), agents: [], chainFlow: 'advanced' }));
  const report = (id, name, more = {}) => ({ id, name, what: `What ${id} shows, in one line`, url: `https://example.test/${id}`, schedule: 'every day 07:00', lastPublished: '2026-12-22', share: 'owner', job: `job-${id}`, ...more });
  writeFileSync(FILE, JSON.stringify({ updatedAt: '2026-12-22', reports: [report('daily', 'Daily report', { cron: '0 7 * * *', build: 'true' }), report('weekly', 'Weekly report', { schedule: 'Monday 06:30', cron: '30 6 * * 1', build: 'true' }), report('usage', 'Usage report', { schedule: 'every 3 hours', cron: '0 */3 * * *', build: 'true' }), { ...report('linkonly', 'Link report', { schedule: null }), job: undefined }] }));
  const at = Date.now(); writeFileSync(RUNS, JSON.stringify({ daily: { lastRun: at, lastResult: 'ok', version: 'v1' }, weekly: { lastRun: at, lastResult: 'failed', note: 'Disk full' } }));
  const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8'));
  Object.assign(cfg, { users: ['owner1', 'person2', 'viewer3'], owners: ['owner1', 'person2'], agents: [], host: '127.0.0.1', allowedHosts: [], system: { ...cfg.system, name: 'QServer', claudeUsage: false }, prompt: { ...cfg.prompt, enabled: true, publicOn: false }, ci: { ...cfg.ci, enabled: false }, branches: { ...cfg.branches, enabled: false } });
  delete cfg.loginCommand; delete cfg.repos; writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));
  const store = openStore(join(DESK, 'desk.sqlite'), cfg); store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Plain ticket', ownerWords: 'plain', repo: 'alpha' }, 'owner1'); store.close();
  const fd = openSync(LOG, 'w'); child = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: WT, stdio: ['ignore', fd, fd], env: { PATH: process.env.PATH, HOME, LANG: 'C', GIT_CONFIG_NOSYSTEM: '1', DESK_HOME: DESK, DESK_PORT: String(PORT) } });
  const ask = async (path, who = 'owner1') => { const r = await fetch(BASE + path, { headers: { 'x-desk-user': who } }); if (!r.ok) throw new Error(`${path} ${r.status}`); return r.text(); };
  let up = false; for (let i = 0; i < 60 && !up; i++) { try { await ask('/api/board'); up = true; } catch { await sleep(500); } } must(up, 'the server did not answer in 30 s');

  // ---- the browser: example.test answers here, every other host is refused ----
  browser = await chromium.launch(); const errors = [], outside = [];
  const session = async (who) => { const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => { const u = new URL(r.request().url()); if (u.hostname === 'example.test') return r.fulfill({ contentType: 'text/html', body: '<p>report</p>' }); if (!/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) outside.push(u.href); return r.abort(); });
    await ctx.addInitScript((w) => { try { if (location.hostname === '127.0.0.1') localStorage.setItem('desk-user', w); } catch { /* none */ } }, who); const p = await ctx.newPage();
    p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)\.com/.test(m.location()?.url ?? '')) errors.push(`${m.text()} ${m.location()?.url ?? ''}`); }); p.on('pageerror', (e) => errors.push(e.message)); return { ctx, p }; };
  const mine = await session('owner1'); page = mine.p;
  const M = '#reportsMain', tabBtn = page.locator('#repTab'), card = (id) => page.locator(`${M} .repcard[data-report="${id}"]`), act = (id, a) => card(id).locator(`button[data-act="${a}"]`);
  const load = async () => { await page.goto('about:blank'); await page.goto(`${BASE}/`, { waitUntil: 'load' }); await page.waitForFunction(() => document.getElementById('repN').textContent !== '' && document.querySelector('#cards .dcard'), null, { timeout: 15_000 }); await tabBtn.click(); await page.waitForSelector(`${M} .repcard`, { timeout: 8000 }); };
  const tabs = () => page.locator(`${M} button[data-tab]`).allInnerTexts().then((t) => t.map((x) => x.replace(/\s+/g, ' ').trim()));
  const acts = (id) => card(id).locator('button[data-act]').evaluateAll((b) => b.map((x) => x.dataset.act));
  const state = (id) => card(id).locator('.repstate').first().innerText();
  const shown = () => page.locator(`${M} .repcard`).evaluateAll((c) => c.map((x) => x.dataset.report));
  await load();

  await step('01 owner-view', async () => {
    eq(await tabs(), ['Reports 4', 'Archive 0'], 'tabs'); eq(await tabBtn.innerText().then((t) => t.replace(/\s+/g, ' ').trim()), 'Reports 4', 'the top tab');
    eq(await acts('daily'), ['pause', 'run', 'archive'], 'daily buttons'); eq(await acts('linkonly'), ['archive'], 'link buttons'); eq(await card('linkonly').locator('.repstate').count(), 0, 'a link has no state');
    eq(await state('daily'), 'Ok', 'daily'); eq(await state('weekly'), 'Failed: Disk full', 'weekly'); eq((await card('usage').locator('.repstate').getAttribute('data-state')), 'none', 'usage');
    await page.mouse.move(900, 900); const top = await page.locator(`${M} .repsbar`).evaluate((n) => n.getBoundingClientRect().top); console.log(`     bar top ${top}`); must(top <= 162, `the working area starts at ${top} px, below the top 15 percent`); await shot('reports-tab');
  });
  await step('02 pause', async () => {
    await act('daily', 'pause').click(); await page.waitForFunction(() => document.querySelector('#reportsMain .repcard[data-report="daily"] button[data-act="play"]'), null, { timeout: 8000 });
    eq(await state('daily'), 'Paused', 'state'); eq(switchFile()?.daily?.paused ?? switchFile()?.paused?.daily ?? JSON.stringify(switchFile()).includes('"paused":true') , true, 'reports-switch.json says paused'); await page.mouse.move(900, 900); await shot('paused');
  });
  await step('03 reload-paused', async () => { await load(); eq(await state('daily'), 'Paused', 'still paused'); eq(await acts('daily'), ['play', 'run', 'archive'], 'buttons'); });
  await step('04 play', async () => {
    await act('daily', 'play').click(); await page.waitForFunction(() => document.querySelector('#reportsMain .repcard[data-report="daily"] button[data-act="pause"]'), null, { timeout: 8000 });
    must((await card('daily').innerText()).includes('Next '), 'a Next time after Play'); must(!(await card('daily').innerText()).includes('Paused'), 'still Paused');
  });
  await step('05 run-now', async () => {
    await act('usage', 'run').click(); await page.waitForFunction(() => document.querySelector('#reportsMain .repcard[data-report="usage"] button[data-act="run"]')?.disabled === false || true); await sleep(500);
    must(JSON.stringify(switchFile()).includes('runNow'), 'reports-switch.json holds a runNow');
    writeFileSync(RUNS, JSON.stringify({ daily: { lastRun: at, lastResult: 'ok', version: 'v1' }, weekly: { lastRun: at, lastResult: 'failed', note: 'Disk full' }, usage: { running: Date.now() } }));
    await page.waitForFunction(() => document.querySelector('#reportsMain .repcard[data-report="usage"] .repstate')?.textContent === 'Running', null, { timeout: 40_000 });
    eq(await act('usage', 'run').isDisabled(), true, 'Run now while running'); let posts = 0; page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/api/reports/switch')) posts++; }); await act('usage', 'run').click({ force: true }).catch(() => {}); await sleep(500); eq(posts, 0, 'requests from a second click'); await page.mouse.move(900, 900); await shot('running');
  });
  await step('06 archive', async () => {
    await act('linkonly', 'archive').click(); await page.waitForFunction(() => document.querySelectorAll('#reportsMain .repcard[data-report]').length === 3, null, { timeout: 8000 });
    eq(await tabs(), ['Reports 3', 'Archive 1'], 'tabs'); eq(await tabBtn.innerText().then((t) => t.replace(/\s+/g, ' ').trim()), 'Reports 3', 'the top tab');
    await page.locator(`${M} button[data-tab="archive"]`).click(); eq(await shown(), ['linkonly'], 'the archive'); eq(await acts('linkonly'), ['restore'], 'Restore only'); await page.mouse.move(900, 900); await shot('archive-tab');
  });
  await step('07 restore-paused', async () => {
    await page.locator(`${M} button[data-tab="live"]`).click(); await act('weekly', 'pause').click(); await page.waitForFunction(() => document.querySelector('#reportsMain .repcard[data-report="weekly"] button[data-act="play"]'), null, { timeout: 8000 });
    await act('weekly', 'archive').click(); await page.waitForFunction(() => !document.querySelector('#reportsMain .repcard[data-report="weekly"]'), null, { timeout: 8000 });
    await page.locator(`${M} button[data-tab="archive"]`).click(); await act('weekly', 'restore').click(); await page.waitForFunction(() => !document.querySelector('#reportsMain .repcard[data-report="weekly"]'), null, { timeout: 8000 });
    await page.locator(`${M} button[data-tab="live"]`).click(); await card('weekly').waitFor({ timeout: 8000 }); eq(await state('weekly'), 'Paused', 'back and still Paused');
  });
  await step('08 view-user', async () => {
    const other = await session('viewer3'); const v = other.p; await v.goto(`${BASE}/`, { waitUntil: 'load' }); await v.waitForFunction(() => document.getElementById('repN').textContent !== '', null, { timeout: 15_000 }); await ship(v, 'reports'); await v.waitForSelector(`${M} .repcard`, { timeout: 8000 });
    eq(await v.locator(`${M} [data-tab], ${M} [data-act], ${M} .repstate`).count(), 0, 'tabs, buttons or state lines'); eq(await v.locator(`${M} .repcard[data-report="linkonly"]`).count(), 0, 'an archived row'); await v.mouse.move(900, 900); await v.screenshot({ path: join(SHOTS, 't0412-view-user.png') }); copyFileSync(join(SHOTS, 't0412-view-user.png'), join(KEEP, 't0412-view-user.png'));
    const before = readFileSync(SWITCH); const r = await fetch(`${BASE}/api/reports/switch`, { method: 'POST', headers: { 'x-desk-user': 'viewer3', 'content-type': 'application/json' }, body: JSON.stringify({ id: 'daily', action: 'pause' }) }); must(r.status >= 400, `a view user POST got ${r.status}`); must(Buffer.compare(before, readFileSync(SWITCH)) === 0, 'the file changed'); await other.ctx.close();
  });
  await step('09 quiet', async () => { eq(errors.slice(0, 3), [], 'console errors'); eq(outside.slice(0, 3), [], 'requests to other hosts'); });
  await mine.ctx.close(); console.log(`shots in ${SHOTS} and ${KEEP}`); console.log(`steps passed: ${passed} of ${total}`); code = passed === total && total === 9 ? 0 : 1;
} catch (e) { console.log(`stopped: ${String(e.message).split('\n')[0]}`); try { console.log(readFileSync(LOG, 'utf8').split('\n').slice(-15).join('\n')); } catch { /* none */ } } finally {
  try { await browser?.close(); } catch { /* closed */ }
  if (child && child.exitCode === null) { const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await Promise.race([gone, sleep(3000)]); if (child.exitCode === null) child.kill('SIGKILL'); }
  rmSync(TOP, { recursive: true, force: true });
}
process.exit(code);
