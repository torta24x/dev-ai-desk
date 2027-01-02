// REP-T5 e2e [sev:high] Dev Desk T-0205: the Reports tab in a real browser at 1920x1080 and 1366x768, on a scratch stack.
// Delta 2026-12-29 (T-0324, class b): addresses are paths, so steps 02, 04 and 07 read /reports and /branches at the end of the address, not #reports and #branches. What they check is unchanged; old # links are still opened on purpose.
// Delta 2026-12-29 (T-0333, class b): Threads and Prompts are off unless the config says tabs: {prompts, threads}; the fixture config now says so. What the steps check is unchanged.
// Owner words (2026-12-22, verbatim): "add thsi URL to dev desk , with other report based cron jobn URL in repot section on dev desk"
// Δ 2026-12-29 (T-0332): these steps read the list view, so the browser keeps the list for owner1; the cards are REP-T8 (e2e/reports-cards-page.mjs).
// REP-T5 s01 the count is in the tab before any click; reports.json is not a machine.
// REP-T5 s02 the tab: 5 head cells, 4 rows, the list starts in the top 15 percent, no page scroll.
// REP-T5 s03 links open in a new tab; the bad address is plain text; markup stays text; no job or note reaches the page.
// REP-T5 s04 a changed file shows on the next open, no restart. s05 the file is gone: "No reports yet".
// REP-T5 s06 the arrow keys reach the tab; the other tabs still open; the tab is kept over a reload.
// REP-T5 s07 #reports opens the tab over a stored one, at load and later; #branches still works.
// REP-T5 s08 night and day. s09 1366x768: the header stays one row of 44 px, nothing in it is cut or covered, the page does not scroll sideways.
// REP-T5 s10 1366 and 1600: the switch gives way first, down to its whole chip, then the tab strip scrolls with the open tab in sight; 1920: nothing gives way. s11 #machines opens Machines over a stored Reports tab.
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
import { theme as topTheme } from '../test/helpers/top-bar.mjs'; // T-0449: one theme button, pressed by its test id
import { ship as topShip } from '../test/helpers/top-bar.mjs';
// T-0449 C3: Reports and Docs are sub-tabs of Ship. A press on the tab opens the Ship strip first (topShip); every other call goes to the real tab.
const viaShip = (real, sub) => new Proxy(real, { get: (t, k) => (k === 'click' ? () => topShip(page, sub) : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) });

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
  Object.assign(cfg, { tabs: { prompts: true, threads: true }, users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], host: '127.0.0.1', allowedHosts: [], system: { ...cfg.system, name: 'QServer', claudeUsage: false }, prompt: { ...cfg.prompt, enabled: true, publicOn: false },
    ci: { ...cfg.ci, enabled: true, runsDir: join(TOP, 'runs'), replayRoots: [], replayHome: join(TOP, 'replay'), nightlyDir: join(TOP, 'nightly') }, branches: { ...cfg.branches, enabled: true, gh: join(TOP, 'no-gh'), replayHome: join(TOP, 'replay'), repos: [{ name: 'alpha', dir: join(TOP, 'alpha'), main: 'main' }] } });
  delete cfg.loginCommand; delete cfg.repos; writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));
  const store = openStore(join(DESK, 'desk.sqlite'), cfg); store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Plain ticket', ownerWords: 'plain', repo: 'alpha' }, 'owner1'); store.close();
  const fd = openSync(LOG, 'w'); child = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: WT, stdio: ['ignore', fd, fd], env: { ...env, DESK_HOME: DESK, DESK_PORT: String(PORT) } });
  const ask = async (path) => { const r = await fetch(BASE + path, { headers: { 'x-desk-user': 'owner1' } }); if (!r.ok) throw new Error(`${path} ${r.status}`); return r.text(); };
  let up = false; for (let i = 0; i < 60 && !up; i++) { try { await ask('/api/board'); up = true; } catch { await sleep(500); } } must(up, 'the server did not answer in 30 s');

  // ---- the browser ----
  browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } }); const errors = [], outside = [];
  await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => { if (!/fonts\.(googleapis|gstatic)\.com$/.test(new URL(r.request().url()).hostname)) outside.push(r.request().url()); return r.abort(); });
  await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner1'); localStorage.setItem('desk-reports-view:owner1', 'list'); } catch { /* none */ } }); page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)\.com/.test(m.location()?.url ?? '')) errors.push(`${m.text()} ${m.location()?.url ?? ''}`); }); page.on('pageerror', (e) => errors.push(e.message));
  const M = '#reportsMain', tab = viaShip(page.locator('#repTab'), 'reports'), rows = page.locator(`${M} tr[data-report]`), open = async (sel) => { const sub = { '#repTab': 'reports', '#depTab': 'deploy', '#docsTab': 'docs' }[sel]; if (sub) return topShip(page, sub); return page.locator(sel).click(); }; // T-0449 C3: the three are sub-tabs of Ship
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
    must(/\/reports$/.test(page.url()), `the address ${page.url()}`); await shot('list-night');
  });
  await step('03 links', async () => {
    const links = await page.locator(`${M} a`).evaluateAll((a) => a.map((x) => [x.textContent, x.href, x.target, x.rel])); const L = (n, id) => [n, `https://example.test/${id}`, '_blank', 'noopener noreferrer']; eq(links, [L('Daily report', 'daily'), L('Weekly <b>bold</b> report', 'weekly'), L('Usage report', 'usage')], 'links');
    eq(await page.locator(`${M} tr[data-report="bad"] a, ${M} b`).count(), 0, 'links in the bad row and bold nodes'); must(!(await page.content()).includes(SECRET), 'a job or note is in the page'); must(!(await ask('/api/reports')).includes(SECRET), 'a job or note is in the answer');
    const [pop] = await Promise.all([ctx.waitForEvent('page', { timeout: 10_000 }), page.locator(`${M} a`).first().click()]); eq(await pop.evaluate(() => window.opener === null).catch(() => true), true, 'no way back to the desk'); await pop.close(); await shown('reportsMain');
    must(outside.length === 1 && outside[0] === 'https://example.test/daily', `the click asked for ${outside}`); outside.length = 0; await page.locator(`${M} a`).first().hover(); await shot('links');
  });
  await step('04 changed-file', async () => { put([report('one', 'First new report'), report('two', 'Second new report')]); await open('#deskTab'); await shown('cards'); must(!/\/reports/.test(page.url()), 'the address still says reports'); await tab.click(); await page.waitForFunction(() => document.querySelectorAll('#reportsMain tr[data-report]').length === 2, null, { timeout: 10_000 }); await label('Reports 2'); await shot('changed-file'); });
  await step('05 no-reports', async () => { rmSync(FILE); await open('#deskTab'); await tab.click(); await page.waitForFunction(() => document.getElementById('reportsMain').textContent === 'No reports yet', null, { timeout: 10_000 }); await label('Reports 0'); await shot('no-reports'); });
  put([report('daily', 'Daily report', { what: LONG }), report('weekly', 'Weekly report', { schedule: 'Monday 06:30', share: 'public' }), report('usage', 'Usage report', { schedule: 'every 3 hours' })]);
  await step('06 tabs', async () => {
    await page.locator('#promptTab').focus(); await page.keyboard.press('ArrowRight'); eq(await page.evaluate(() => document.activeElement.id), 'actBtn', 'after Prompts (T-0449: Reports left the header ring; it is in the Ship strip)'); await tab.click(); await shown('reportsMain');
    await page.locator('#repTab').focus(); await page.keyboard.press('ArrowRight'); eq(await page.evaluate(() => document.querySelector('#shipStrip').contains(document.activeElement)), true, 'the strip key stays in the Ship strip'); await page.locator('#repTab').focus(); await page.keyboard.press('Enter'); await shown('reportsMain');
    for (const [b, m] of [['deskTab', 'cards'], ['repTab', 'reportsMain'], ['flowTab', 'cards'], ['repTab', 'reportsMain'], ['sysTab', 'systemMain'], ['repTab', 'reportsMain'], ['brTab', 'branchesMain'], ['repTab', 'reportsMain'], ['depTab', 'deployMain'], ['repTab', 'reportsMain'], ['promptTab', 'promptMain'], ['usageTab', 'usageMain'], ['repTab', 'reportsMain']]) { await open(`#${b}`); await shown(m); eq(await page.locator(`#${b}`).getAttribute('aria-selected'), 'true', b); }
    await open('#ciTab'); await page.waitForFunction(() => !document.getElementById('ciMain').hidden && document.getElementById('reportsMain').hidden); eq(await tab.getAttribute('aria-selected'), 'false', 'Reports while CI is open'); await tab.click(); await shown('reportsMain'); eq(await page.locator('#ciMain').isVisible(), false, 'CI closed');
    await load(); await shown('reportsMain'); eq(await rows.count(), 3, 'rows after a reload'); await shot('kept-after-reload');
  });
  await step('07 address', async () => {
    const store = (v) => page.evaluate((x) => localStorage.setItem('desk-tab', x), v);
    for (const v of ['deploy', 'prompt', 'system', 'desk']) { await store(v); await load('#reports'); await shown('reportsMain'); must(/\/reports$/.test(page.url()), `${v}: the address ${page.url()}`); }
    await store('reports'); await load('#branches'); await shown('branchesMain'); must(/\/branches$/.test(page.url()), 'the address of Branches');
    await page.evaluate(() => { location.hash = '#reports'; }); await shown('reportsMain'); await page.evaluate(() => { location.hash = '#branches'; }); await shown('branchesMain'); await page.evaluate(() => { location.hash = '#reports'; }); await shown('reportsMain'); await shot('address');
  });
  await step('08 day', async () => { eq(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', 'night first'); await topTheme(page, 'light'); await page.mouse.move(900, 900); await page.waitForTimeout(300); await shot('list-day'); });
  // The header as a person sees it: every tab cut to the box of its strip, every part of the switch to the box of the switch.
  const header = () => page.evaluate(() => {
    const box = (n) => { const q = n.getBoundingClientRect(); return { id: n.id || n.textContent.trim(), l: q.left, r: q.right, t: q.top, b: q.bottom }; }; const inner = (n) => { const q = box(n); return { ...q, l: q.l + n.clientLeft, r: q.l + n.clientLeft + n.clientWidth }; };
    const h = document.querySelector('body > header'), strip = document.querySelector('nav.tabs[aria-label="Views"]'), sw = document.getElementById('flowSw'), chip = sw.querySelector('[data-flow-chip]'), S = inner(strip), W = inner(sw); const inside = (x, y) => x.l >= y.l - 0.5 && x.r <= y.r + 0.5;
    const tabs = [...strip.querySelectorAll('button')].filter((x) => x.offsetWidth).map(box); const parts = [...tabs.map((x) => ({ ...x, l: Math.max(x.l, S.l), r: Math.min(x.r, S.r) })), ...[...h.querySelectorAll('nav.tabs[aria-label="Tools"] button, #filtBtn, #flowSw, #themeSw, .hright > :not(.quiet)')].filter((x) => x.offsetWidth).map(box)].filter((x) => x.r - x.l > 0.5).sort((x, y) => x.l - y.l);
    const open = strip.querySelector('[aria-selected="true"]'), C = box(chip), wide = document.documentElement;
    return { h: box(h).b - box(h).t, page: wide.scrollWidth - wide.clientWidth, tabs: tabs.map((x) => x.id), out: parts.filter((x) => x.l < -0.5 || x.r > innerWidth + 0.5 || x.t < box(h).t - 0.5 || x.b > box(h).b + 0.5).map((x) => x.id), over: parts.filter((x, i) => i && x.l < parts[i - 1].r - 0.5).map((x) => x.id), cut: [...h.querySelectorAll('button')].filter((x) => x.offsetWidth && !sw.contains(x) && x.scrollWidth > x.clientWidth + 1).map((x) => x.id),
      chip: chip.textContent, chipIn: inside(C, W) && chip.scrollWidth <= chip.clientWidth + 1, chipW: C.r - C.l, open: open?.id ?? null, openIn: Boolean(open) && inside(box(open), S), strip: [strip.clientWidth, strip.scrollWidth], sw: [sw.clientWidth, sw.scrollWidth], swOver: getComputedStyle(sw).overflowX, stripOver: getComputedStyle(strip).overflowX, note: [...sw.children].filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent) };
  });
  const size = async (width) => { await page.setViewportSize({ width, height: width === 1366 ? 768 : 1080 }); await page.waitForTimeout(400); };
  const plain = (r, w) => { must(Math.abs(r.h - 44) < 0.6, `${w}: the header is ${r.h} px, want one row of 44`); eq([r.page, r.out, r.over, r.cut], [0, [], [], []], `${w}: page scroll, outside, covered, cut`); eq(r.tabs, ['deskTab', 'flowTab', 'sysTab', 'brTab', 'ciTab', 'shipTab', 'promptTab', 'actBtn'], `${w}: tabs in the strip`); };
  const say = (r, w) => console.log(`     ${w}: header ${r.h} px, tab strip ${r.strip.join(' of ')} px, switch ${r.sw.join(' of ')} px, chip "${r.chip}" ${r.chipW.toFixed(0)} px`);
  await step('09 header-1366', async () => { await size(1366); await page.screenshot({ path: join(SHOTS, 't0205-header-1366.png') }); const r = await header(); say(r, 1366); plain(r, 1366); });
  await step('10 switch-and-open-tab', async () => {
    // pressed from the page itself: a click of the test tool would scroll the tab into sight on its own
    const press = async (id, main) => { await page.evaluate((x) => document.getElementById(x).click(), id); await shown(main); await page.waitForTimeout(150); };
    const look = async (w) => { const r = await header(); plain(r, w); must(r.chip.startsWith('Flow: ') && r.chipIn, `${w}: the chip "${r.chip}" (${r.chipW.toFixed(0)} px) is not whole in the switch (${r.sw[0]} px)`); must(r.openIn, `${w}: the open tab ${r.open} is not whole in the strip`);
        if (r.sw[1] > r.sw[0] + 1) must(/auto|scroll/.test(r.swOver), `${w}: the switch does not scroll inside itself`); if (r.strip[1] > r.strip[0] + 1) { must(/auto|scroll/.test(r.stripOver), `${w}: the strip does not scroll`); must(r.sw[0] <= r.chipW + 16, `${w}: the tabs scroll while the switch is ${r.sw[0]} px, its chip ${r.chipW.toFixed(0)} px`); } return r; };
    for (const width of [1366, 1600]) {
      await size(1920); await press('repTab', 'reportsMain'); await size(width);
      const r = await look(`${width} after a narrower window`); say(r, width); eq(r.open, 'repTab', 'open tab');
      for (const [id, main] of [['deskTab', 'cards'], ['promptTab', 'promptMain'], ['sysTab', 'systemMain'], ['repTab', 'reportsMain'], ['flowTab', 'cards'], ['depTab', 'deployMain'], ['brTab', 'branchesMain'], ['repTab', 'reportsMain']]) { await press(id, main); eq((await look(`${width} on ${id}`)).open, id, 'open tab'); }
      await load(); await shown('reportsMain'); await page.waitForTimeout(300); eq((await look(`${width} after a reload`)).open, 'repTab', 'open tab'); await page.screenshot({ path: join(SHOTS, `t0205-header-${width}-reports.png`) });
    }
    // the tab about to open is out of sight first: Board with the strip at its end, Reports with the strip at its start. Since T-0218 the header is
    // narrower and Reports fits on every one-row window, so the strip is held at 420 px for this check
    const hold = (px) => page.evaluate((w) => { document.querySelector('nav.tabs[aria-label="Views"]').style.maxWidth = w; }, px);
    const strip = (end) => page.evaluate((e) => { const n = document.querySelector('nav.tabs[aria-label="Views"]'); n.scrollLeft = e ? n.scrollWidth : 0; }, end); const hidden = (r) => must(!r.tabIn, `${r.want} was in sight before it was opened`);
    for (const [id, main, end] of [['deskTab', 'cards', true], ['repTab', 'reportsMain', false]]) { await size(1290); await hold('420px'); await strip(end); await page.waitForTimeout(150); const was = await page.evaluate((x) => { const n = document.querySelector('nav.tabs[aria-label="Views"]').getBoundingClientRect(), q = document.getElementById(x).getBoundingClientRect(); return { want: x, tabIn: q.left >= n.left - 0.5 && q.right <= n.right + 0.5 }; }, id); hidden(was); await press(id, main); const held = await header(); must(held.open === id && held.openIn, `the open tab ${held.open} is not whole in the held strip`); await hold(''); eq((await look(`1290 on ${id}`)).open, id, 'open tab'); }
    await size(1366); for (const [flow, words] of [['medium', 'Flow: Medium'], ['advanced3', 'Flow: Advanced L3'], ['advanced', 'Flow: Advanced L1']]) { // a level scrolled into sight is pressed; then the chip is back, whole
      await page.locator(`#flowSw [data-flow="${flow}"]`).click(); await page.waitForFunction((w) => document.querySelector('#flowSw [data-flow-chip]').textContent === w, words, { timeout: 10_000 }); await page.evaluate(() => document.activeElement?.blur()); await page.mouse.move(700, 700); await page.waitForTimeout(200); await look(`1366 on ${words}`); }
    await size(1920); const r = await header(); say(r, 1920); plain(r, 1920); must(r.chipIn && r.openIn, '1920: the chip and the open tab are whole'); must(r.strip[1] <= r.strip[0], `1920: the tab strip scrolls, ${r.strip.join(' of ')}`); must(r.sw[1] <= r.sw[0], `1920: the switch scrolls, ${r.sw.join(' of ')}`); eq(r.note, [], '1920: cut inside the switch'); await shot('header');
  });
  await step('11 machines-address', async () => { await page.evaluate(() => localStorage.setItem('desk-tab', 'reports')); await load('#machines'); await shown('systemMain'); });
  await step('12 quiet', async () => { eq(errors.slice(0, 3), [], 'console errors'); eq(outside.slice(0, 3), [], 'requests to other hosts'); });
  await ctx.close(); console.log(`shots in ${SHOTS} and ${KEEP}`); console.log(`steps passed: ${passed} of ${total}`); code = passed === total && total === 12 ? 0 : 1;
} catch (e) { console.log(`stopped: ${String(e.message).split('\n')[0]}`); try { console.log(readFileSync(LOG, 'utf8').split('\n').slice(-15).join('\n')); } catch { /* none */ } } finally {
  try { await browser?.close(); } catch { /* closed */ }
  if (child && child.exitCode === null) { const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await Promise.race([gone, sleep(3000)]); if (child.exitCode === null) child.kill('SIGKILL'); }
  rmSync(TOP, { recursive: true, force: true });
}
process.exit(code);
