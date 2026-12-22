// REP-T5 e2e [sev:high] Dev Desk T-0205: the Reports tab in a real browser at 1920x1080 and 1366x768, on a scratch stack.
// Owner words (2026-12-22, verbatim): "add thsi URL to dev desk , with other report based cron jobn URL in repot section on dev desk"
// REP-T5 s01 the count is in the tab before any click; reports.json is not a machine.
// REP-T5 s02 the tab: 5 head cells, 4 rows, the list starts in the top 15 percent, no page scroll.
// REP-T5 s03 links open in a new tab; the bad address is plain text; markup stays text; no job or note reaches the page.
// REP-T5 s04 a changed file shows on the next open, no restart. s05 the file is gone: "No reports yet".
// REP-T5 s06 the arrow keys reach the tab; the other tabs still open; the tab is kept over a reload.
// REP-T5 s07 #reports opens the tab over a stored one, at load and later; #branches still works.
// REP-T5 s08 night and day. s09 1366x768: the header stays one row and nothing in it is cut or covered.
// REP-T5 s10 at 1366 the flow switch is still wide enough to press. s11 #machines opens Machines over a stored Reports tab.
// REP-T5 s12 no console error; no request leaves 127.0.0.1.
// Run by hand by the lead or the run agent: node e2e/reports-page.mjs
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder), DESK_E2E_PORT (free port), DESK_E2E_SHOTS (folder for the screenshots).
// Own HOME and desk folder, removed at the end; each 1920 picture is also kept in .playwright-mcp of this checkout. Exit 1 on any failed step, 2 when it cannot start.
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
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
const TOP = realpathSync(mkdtempSync(join(process.env.DESK_E2E_SCRATCH, 'rep-t5-'))); const HOME = join(TOP, 'home'), DESK = join(TOP, 'desk'), INBOX = join(DESK, 'inbox'), FILE = join(INBOX, 'reports.json'), LOG = join(TOP, 'stack.log');
let child = null, browser = null, page = null, passed = 0, total = 0, code = 1;
const eq = (a, b, w) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); }; const must = (ok, w) => { if (!ok) throw new Error(w); };
const shot = async (name) => { const f = `t0205-${name}-1920.png`; await page.screenshot({ path: join(SHOTS, f), fullPage: true }); copyFileSync(join(SHOTS, f), join(KEEP, f)); };
async function step(name, fn) { total++; let ok = true; try { await fn(); passed++; } catch (e) { ok = false; console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); await page.screenshot({ path: join(SHOTS, `failed-${name.slice(0, 2)}.png`) }).catch(() => {}); } if (ok) console.log(`ok   ${name}`); }

try {
  // ---- made-up data: a Mac with no agents, the reports file, one small project so the Branches tab is in the row ----
  for (const d of ['home/.claude/hooks', 'home/.claude/projects', 'desk/inbox', 'alpha', 'replay']) mkdirSync(join(TOP, d), { recursive: true });
  const env = { PATH: process.env.PATH, HOME, LANG: 'C', GIT_CONFIG_NOSYSTEM: '1' };
  for (const args of [['init', '-q'], ['symbolic-ref', 'HEAD', 'refs/heads/main'], ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', 'commit', '-q', '--allow-empty', '-m', 'start'], ['branch', 'feature/one']]) execFileSync('git', args, { cwd: join(TOP, 'alpha'), env });
  writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'advanced\n'); writeFileSync(join(INBOX, 'mac.json'), JSON.stringify({ machine: 'mac', at: Date.now(), agents: [], chainFlow: 'advanced' }));
  const SECRET = 'E2E-SECRET-JOB'; const report = (id, name, more = {}) => ({ id, name, what: `What ${id} shows, in one line`, url: `https://example.test/${id}`, schedule: 'every day 07:00', lastPublished: '2026-12-22', share: 'owner', job: SECRET, note: SECRET, ...more });
  const LONG = 'Counts of the day for each project, with the open items, the closed items, the items that wait for an answer and the change since the last week, all on one page';
  const put = (reports) => writeFileSync(FILE, JSON.stringify({ updatedAt: '2026-12-22', reports }));
  put([report('daily', 'Daily report', { what: LONG }), report('weekly', 'Weekly <b>bold</b> report', { schedule: 'Monday 06:30', share: 'public' }), report('usage', 'Usage report', { schedule: 'every 3 hours', lastPublished: null, share: null }), report('bad', 'Report with a bad link', { url: 'javascript:alert(1)' }), { ...report('noname', 'x'), name: undefined }]);
  const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8'));
  Object.assign(cfg, { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], host: '127.0.0.1', allowedHosts: [], system: { ...cfg.system, name: 'QServer', claudeUsage: false }, prompt: { ...cfg.prompt, enabled: true, publicOn: false },
    ci: { ...cfg.ci, enabled: true, runsDir: join(TOP, 'runs'), replayRoots: [], replayHome: join(TOP, 'replay'), nightlyDir: join(TOP, 'nightly') }, branches: { ...cfg.branches, enabled: true, gh: join(TOP, 'no-gh'), replayHome: join(TOP, 'replay'), repos: [{ name: 'alpha', dir: join(TOP, 'alpha'), main: 'main' }] } });
  delete cfg.loginCommand; delete cfg.repos; writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));
  const store = openStore(join(DESK, 'desk.sqlite'), cfg); store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Plain ticket', ownerWords: 'plain', repo: 'alpha' }, 'owner1'); store.close();
  const fd = openSync(LOG, 'w'); child = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: WT, stdio: ['ignore', fd, fd], env: { ...env, DESK_HOME: DESK, DESK_PORT: String(PORT) } });
  const ask = async (path) => { const r = await fetch(BASE + path, { headers: { 'x-desk-user': 'owner1' } }); if (!r.ok) throw new Error(`${path} ${r.status}`); return r.text(); };
  let up = false; for (let i = 0; i < 60 && !up; i++) { try { await ask('/api/board'); up = true; } catch { await sleep(500); } } must(up, 'the server did not answer in 30 s');

  // ---- the browser ----
  browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } }); const errors = [], outside = [];
  await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => { if (!/fonts\.(googleapis|gstatic)\.com$/.test(new URL(r.request().url()).hostname)) outside.push(r.request().url()); return r.abort(); });
  await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner1'); } catch { /* none */ } }); page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)\.com/.test(m.location()?.url ?? '')) errors.push(`${m.text()} ${m.location()?.url ?? ''}`); }); page.on('pageerror', (e) => errors.push(e.message));
  const M = '#reportsMain', tab = page.locator('#repTab'), rows = page.locator(`${M} tr[data-report]`), open = async (sel) => page.locator(sel).click();
  const label = async (want) => page.waitForFunction((w) => document.getElementById('repTab').textContent.replace(/\s+/g, ' ').trim() === w, want, { timeout: 10_000 }).catch(async () => { throw new Error(`the tab reads "${await tab.textContent()}", want "${want}"`); });
  const shown = async (id) => { await page.waitForFunction((i) => !document.getElementById(i).hidden, id, { timeout: 10_000 }).catch(async () => { throw new Error(`#${id} did not open at ${page.url()}, stored tab ${await page.evaluate(() => localStorage.getItem('desk-tab'))}`); }); eq(await page.evaluate(() => ['cards', 'usageMain', 'systemMain', 'branchesMain', 'deployMain', 'promptMain', 'reportsMain'].filter((x) => !document.getElementById(x).hidden)), [id], 'the one page shown'); };
  const load = async (hash = '') => { await page.goto('about:blank'); await page.goto(`${BASE}/${hash}`, { waitUntil: 'load' }); await page.waitForFunction(() => document.getElementById('repN').textContent !== '' && document.querySelector('#cards .dcard'), null, { timeout: 15_000 }); };
  await load();

  await step('01 count-before-click', async () => {
    await label('Reports 4'); eq(await page.locator(M).isVisible(), false, 'the page is shut'); eq(JSON.parse(await ask('/api/flow')).machines.map((m) => m.name), ['mac'], 'machines in Activity');
    must(!JSON.parse(await ask('/api/system?peek=1')).machines.some((m) => m.name === 'reports'), 'reports is a machine'); await shot('count-before-click');
  });
  await step('02 list', async () => {
    await tab.click(); await rows.first().waitFor(); eq(await page.locator(`${M} th`).allTextContents(), ['Name', 'What', 'Schedule', 'Last published', 'Shared'], 'head'); eq(await rows.count(), 4, 'rows'); await shown('reportsMain');
    const r = await page.evaluate(() => { const top = (s) => document.querySelector(s).getBoundingClientRect(); const d = document.documentElement; return { main: top('#reportsMain').top, table: top('#reportsMain table').top, h: d.scrollHeight, w: d.scrollWidth, rows: [...document.querySelectorAll('#reportsMain tr[data-report]')].map((x) => x.getBoundingClientRect().height), cut: [...document.querySelectorAll('#reportsMain td')].filter((x) => x.scrollWidth > x.clientWidth + 1).length }; });
    console.log(`     page top ${r.main}, table top ${r.table}, row heights ${r.rows.map((x) => x.toFixed(0))}, cut cells ${r.cut}`); must(r.main <= 162 && r.table <= 162, 'the list starts below the top 15 percent'); must(r.h <= 1080 && r.w <= 1920, `the page scrolls: ${r.w}x${r.h}`); must(Math.max(...r.rows) - Math.min(...r.rows) < 2 && r.rows[0] < 60, 'each report on one line');
    must(/#reports$/.test(page.url()), `the address ${page.url()}`); await shot('list-night');
  });
  await step('03 links', async () => {
    const links = await page.locator(`${M} a`).evaluateAll((a) => a.map((x) => [x.textContent, x.href, x.target, x.rel])); const L = (n, id) => [n, `https://example.test/${id}`, '_blank', 'noopener noreferrer']; eq(links, [L('Daily report', 'daily'), L('Weekly <b>bold</b> report', 'weekly'), L('Usage report', 'usage')], 'links');
    eq(await page.locator(`${M} tr[data-report="bad"] a, ${M} b`).count(), 0, 'links in the bad row and bold nodes'); must(!(await page.content()).includes(SECRET), 'a job or note is in the page'); must(!(await ask('/api/reports')).includes(SECRET), 'a job or note is in the answer');
    const [pop] = await Promise.all([ctx.waitForEvent('page', { timeout: 10_000 }), page.locator(`${M} a`).first().click()]); eq(await pop.evaluate(() => window.opener === null).catch(() => true), true, 'no way back to the desk'); await pop.close(); await shown('reportsMain');
    must(outside.length === 1 && outside[0] === 'https://example.test/daily', `the click asked for ${outside}`); outside.length = 0; await page.locator(`${M} a`).first().hover(); await shot('links');
  });
  await step('04 changed-file', async () => { put([report('one', 'First new report'), report('two', 'Second new report')]); await open('#deskTab'); await shown('cards'); must(!/#reports/.test(page.url()), 'the address still says reports'); await tab.click(); await page.waitForFunction(() => document.querySelectorAll('#reportsMain tr[data-report]').length === 2, null, { timeout: 10_000 }); await label('Reports 2'); await shot('changed-file'); });
  await step('05 no-reports', async () => { rmSync(FILE); await open('#deskTab'); await tab.click(); await page.waitForFunction(() => document.getElementById('reportsMain').textContent === 'No reports yet', null, { timeout: 10_000 }); await label('Reports 0'); await shot('no-reports'); });
  put([report('daily', 'Daily report', { what: LONG }), report('weekly', 'Weekly report', { schedule: 'Monday 06:30', share: 'public' }), report('usage', 'Usage report', { schedule: 'every 3 hours' })]);
  await step('06 tabs', async () => {
    await page.locator('#promptTab').focus(); await page.keyboard.press('ArrowRight'); eq(await page.evaluate(() => document.activeElement.id), 'repTab', 'after Prompts'); await page.keyboard.press('ArrowRight'); eq(await page.evaluate(() => document.activeElement.id), 'actBtn', 'after Reports'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Enter'); await shown('reportsMain');
    for (const [b, m] of [['deskTab', 'cards'], ['repTab', 'reportsMain'], ['flowTab', 'cards'], ['repTab', 'reportsMain'], ['sysTab', 'systemMain'], ['repTab', 'reportsMain'], ['brTab', 'branchesMain'], ['repTab', 'reportsMain'], ['depTab', 'deployMain'], ['repTab', 'reportsMain'], ['promptTab', 'promptMain'], ['usageTab', 'usageMain'], ['repTab', 'reportsMain']]) { await open(`#${b}`); await shown(m); eq(await page.locator(`#${b}`).getAttribute('aria-selected'), 'true', b); }
    await open('#ciTab'); await page.waitForFunction(() => !document.getElementById('ciMain').hidden && document.getElementById('reportsMain').hidden); eq(await tab.getAttribute('aria-selected'), 'false', 'Reports while CI is open'); await tab.click(); await shown('reportsMain'); eq(await page.locator('#ciMain').isVisible(), false, 'CI closed');
    await load(); await shown('reportsMain'); eq(await rows.count(), 3, 'rows after a reload'); await shot('kept-after-reload');
  });
  await step('07 address', async () => {
    const store = (v) => page.evaluate((x) => localStorage.setItem('desk-tab', x), v);
    for (const v of ['deploy', 'prompt', 'system', 'desk']) { await store(v); await load('#reports'); await shown('reportsMain'); must(/#reports$/.test(page.url()), `${v}: the address ${page.url()}`); }
    await store('reports'); await load('#branches'); await shown('branchesMain'); must(/#branches$/.test(page.url()), 'the address of Branches');
    await page.evaluate(() => { location.hash = '#reports'; }); await shown('reportsMain'); await page.evaluate(() => { location.hash = '#branches'; }); await shown('branchesMain'); await page.evaluate(() => { location.hash = '#reports'; }); await shown('reportsMain'); await shot('address');
  });
  await step('08 day', async () => { eq(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', 'night first'); await open('#themeDay'); await page.waitForFunction(() => document.documentElement.dataset.theme === 'light'); await page.mouse.move(900, 900); await page.waitForTimeout(300); await shot('list-day'); });
  await step('09 header-1366', async () => {
    await page.setViewportSize({ width: 1366, height: 768 }); await page.waitForTimeout(400); await page.screenshot({ path: join(SHOTS, 't0205-header-1366.png') });
    const r = await page.evaluate(() => { const h = document.querySelector('body > header'); const seen = [...h.querySelectorAll('nav.tabs > button, #filtBtn, #flowSw, #themeSw, .hright > *')].filter((b) => b.offsetWidth).map((b) => { const q = b.getBoundingClientRect(); return { id: b.id || b.tagName, l: q.left, r: q.right }; }).sort((a, b) => a.l - b.l); const sw = document.getElementById('flowSw');
      return { h: h.getBoundingClientRect().height, w: document.documentElement.scrollWidth, sw: [sw.clientWidth, sw.scrollWidth], ids: seen.map((x) => x.id), out: seen.filter((x) => x.r > 1366.5 || x.l < 0).map((x) => x.id), over: seen.filter((x, i) => i && x.l < seen[i - 1].r - 0.5).map((x) => x.id), cut: [...h.querySelectorAll('button')].filter((b) => b.offsetWidth && !sw.contains(b) && b.scrollWidth > b.clientWidth + 1).map((b) => b.id) }; });
    console.log(`     header ${r.h} px, flow switch ${r.sw[0]} of ${r.sw[1]} px, in the row: ${r.ids.join(' ')}`); must(r.h <= 48, `the header is ${r.h} px`); eq([r.w <= 1366, r.out, r.over, r.cut], [true, [], [], []], 'page width, outside, covered, cut'); must(r.ids.includes('repTab') && r.ids.includes('ciTab') && r.ids.includes('brTab') && r.ids.includes('promptTab'), 'all tabs are in the row');
  });
  await step('10 flow-switch-1366', async () => { const w = await page.evaluate(() => { const sw = document.getElementById('flowSw'), rep = document.getElementById('repTab'); const now = sw.clientWidth; rep.hidden = true; const without = sw.clientWidth; rep.hidden = false; return { now, without }; }); must(w.now >= 44, `the flow switch keeps ${w.now} px beside the Reports tab, ${w.without} px without it, want 44 to press it`); });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await step('11 machines-address', async () => { await page.evaluate(() => localStorage.setItem('desk-tab', 'reports')); await load('#machines'); await shown('systemMain'); });
  await step('12 quiet', async () => { eq(errors.slice(0, 3), [], 'console errors'); eq(outside.slice(0, 3), [], 'requests to other hosts'); });
  await ctx.close(); console.log(`shots in ${SHOTS} and ${KEEP}`); console.log(`steps passed: ${passed} of ${total}`); code = passed === total && total === 12 ? 0 : 1;
} catch (e) { console.log(`stopped: ${String(e.message).split('\n')[0]}`); try { console.log(readFileSync(LOG, 'utf8').split('\n').slice(-15).join('\n')); } catch { /* none */ } } finally {
  try { await browser?.close(); } catch { /* closed */ }
  if (child && child.exitCode === null) { const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await Promise.race([gone, sleep(3000)]); if (child.exitCode === null) child.kill('SIGKILL'); }
  rmSync(TOP, { recursive: true, force: true });
}
process.exit(code);
