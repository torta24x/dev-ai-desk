// REP-T8 e2e [sev:high] Dev Desk T-0332: the Reports tab as cards, and the switch to the list, in a real browser on a scratch stack.
// Owner words (2026-12-29, verbatim): "Reports need to be there. Let's have reports at card view rather than list view, because the list is going to be smaller for now. Give an option to convert it into card view to list view."
// REP-T8 s01 nothing kept: 4 cards on one row, same height, in the top 15 percent, no page scroll.
// REP-T8 s02 a click anywhere on a card opens its report in a new tab with no way back; a bad address opens nothing; markup stays text.
// REP-T8 s03 List: the table of 5 heads, no request. s04 the choice is kept over a reload, for each person.
// REP-T8 s05 the keys reach the switch and each link; the focus stays on the pressed button. s06 the message stands alone, then the kept view is back.
// REP-T8 s07 day. s08 1366x768 and 390x844: no sideways scroll. s09 no console error; no request leaves 127.0.0.1 but the reports that were opened.
// Needs the call of index.html with storage, who and person (REP-T7 s9); without it step 04 is red.
// Run by hand by the lead or the run agent: node e2e/reports-cards-page.mjs
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder), DESK_E2E_PORT (free port), DESK_E2E_SHOTS (folder for the screenshots).
// Own HOME and desk folder, removed at the end; each picture is also kept in .playwright-mcp of this checkout. Exit 1 on any failed step, 2 when it cannot start.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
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
const TOP = realpathSync(mkdtempSync(join(process.env.DESK_E2E_SCRATCH, 'rep-t8-'))); const HOME = join(TOP, 'home'), DESK = join(TOP, 'desk'), INBOX = join(DESK, 'inbox'), FILE = join(INBOX, 'reports.json'), LOG = join(TOP, 'stack.log');
let child = null, browser = null, page = null, passed = 0, total = 0, code = 1;
const eq = (a, b, w) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); }; const must = (ok, w) => { if (!ok) throw new Error(w); };
const shot = async (name) => { const f = `t0332-${name}.png`; await page.screenshot({ path: join(SHOTS, f) }); copyFileSync(join(SHOTS, f), join(KEEP, f)); };
async function step(name, fn) { total++; let ok = true; try { await fn(); passed++; } catch (e) { ok = false; console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); await page.screenshot({ path: join(SHOTS, `t0332-failed-${name.slice(0, 2)}.png`) }).catch(() => {}); } if (ok) console.log(`ok   ${name}`); }

try {
  // ---- made-up data: the reports file and an empty desk ----
  for (const d of ['home/.claude/hooks', 'home/.claude/projects', 'desk/inbox']) mkdirSync(join(TOP, d), { recursive: true });
  writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'advanced\n'); writeFileSync(join(INBOX, 'mac.json'), JSON.stringify({ machine: 'mac', at: Date.now(), agents: [], chainFlow: 'advanced' }));
  const SECRET = 'E2E-SECRET-JOB'; const report = (id, name, more = {}) => ({ id, name, what: `What ${id} shows, in one line`, url: `https://example.test/${id}`, schedule: 'every day 07:00', lastPublished: '2026-12-22', share: 'owner', job: SECRET, note: SECRET, ...more });
  const LONG = 'Counts of the day for each project, with the open items, the closed items, the items that wait for an answer and the change since the last week, all on one page';
  const put = () => writeFileSync(FILE, JSON.stringify({ updatedAt: '2026-12-22', reports: [report('daily', 'Daily report', { what: LONG }), report('weekly', 'Weekly <b>bold</b> report', { schedule: 'Monday 06:30', share: 'public' }), report('usage', 'Usage report', { schedule: 'every 3 hours', lastPublished: null, share: null }), report('bad', 'Report with a bad link', { url: 'javascript:alert(1)' }), { ...report('noname', 'x'), name: undefined }] }));
  put();
  const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8'));
  Object.assign(cfg, { users: ['owner1', 'person2'], owners: ['owner1', 'person2'], agents: [], host: '127.0.0.1', allowedHosts: [], system: { ...cfg.system, name: 'QServer', claudeUsage: false }, prompt: { ...cfg.prompt, enabled: true, publicOn: false }, ci: { ...cfg.ci, enabled: false }, branches: { ...cfg.branches, enabled: false } });
  delete cfg.loginCommand; delete cfg.repos; writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));
  const store = openStore(join(DESK, 'desk.sqlite'), cfg); store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Plain ticket', ownerWords: 'plain', repo: 'alpha' }, 'owner1'); store.close();
  const fd = openSync(LOG, 'w'); child = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: WT, stdio: ['ignore', fd, fd], env: { PATH: process.env.PATH, HOME, LANG: 'C', GIT_CONFIG_NOSYSTEM: '1', DESK_HOME: DESK, DESK_PORT: String(PORT) } });
  const ask = async (path) => { const r = await fetch(BASE + path, { headers: { 'x-desk-user': 'owner1' } }); if (!r.ok) throw new Error(`${path} ${r.status}`); return r.text(); };
  let up = false; for (let i = 0; i < 60 && !up; i++) { try { await ask('/api/board'); up = true; } catch { await sleep(500); } } must(up, 'the server did not answer in 30 s');

  // ---- the browser: example.test answers here, with an empty page; every other host is refused ----
  browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } }); const errors = [], outside = [], opened = []; let reads = 0;
  await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => { const u = new URL(r.request().url()); if (u.hostname === 'example.test') { if (u.pathname !== '/favicon.ico') opened.push(u.href); return r.fulfill({ contentType: 'text/html', body: '<p>report</p>' }); } if (!/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) outside.push(u.href); return r.abort(); });
  await ctx.addInitScript(() => { try { if (location.hostname === '127.0.0.1' && !localStorage.getItem('t8-nobody')) localStorage.setItem('desk-user', 'owner1'); } catch { /* none */ } }); page = await ctx.newPage();
  page.on('request', (r) => { if (new URL(r.url()).pathname === '/api/reports') reads++; });
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)\.com/.test(m.location()?.url ?? '')) errors.push(`${m.text()} ${m.location()?.url ?? ''}`); }); page.on('pageerror', (e) => errors.push(e.message));
  const M = '#reportsMain', tab = viaShip(page.locator('#repTab'), 'reports'), cards = page.locator(`${M} .repcard`), rows = page.locator(`${M} tr[data-report]`), button = (v) => page.locator(`${M} button[data-view="${v}"]`);
  const load = async () => { await page.goto('about:blank'); await page.goto(`${BASE}/`, { waitUntil: 'load' }); await page.waitForFunction(() => document.getElementById('repN').textContent !== '' && document.querySelector('#cards .dcard'), null, { timeout: 15_000 }); };
  const viewIs = async (v, n = 4) => { await page.waitForFunction(([want, k]) => { const q = (s) => document.querySelectorAll(`#reportsMain ${s}`).length; return want === 'cards' ? q('.repcard') === k && q('table') === 0 : q('tr[data-report]') === k && q('.repcard') === 0; }, [v, n], { timeout: 8000 }).catch(async () => { throw new Error(`want the ${v} view of ${n}: ${await cards.count()} cards, ${await rows.count()} rows`); });
    eq(await page.locator(`${M} button[data-view]`).evaluateAll((b) => b.map((x) => [x.textContent, x.getAttribute('aria-pressed')])), [['Cards', String(v === 'cards')], ['List', String(v === 'list')]], 'the switch'); };
  const pageFits = async (w, tall = false) => { const d = await page.evaluate(() => { const e = document.documentElement, m = document.getElementById('reportsMain'); return { w: [e.scrollWidth, e.clientWidth], h: [e.scrollHeight, e.clientHeight], m: [m.scrollWidth, m.clientWidth] }; }); eq(d.w[0], d.w[1], `${w}: the page scrolls sideways`); if (tall) must(d.h[0] <= d.h[1], `${w}: the page scrolls, ${d.h}`); return d; };
  const boxes = () => cards.evaluateAll((c) => c.map((x) => { const r = x.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; }));
  // Runs `act` and gives the address of the one page that it opened. A middle click opens it in the background, where headless Chromium
  // gives no document to ask: there `back` is false and only the page and its address are checked.
  const opens = async (act, back = true) => { const n = ctx.pages().length; opened.length = 0; const [pop] = await Promise.all([ctx.waitForEvent('page', { timeout: 8000 }), act()]); if (back) { await pop.waitForLoadState('load', { timeout: 8000 }); eq(await pop.evaluate(() => window.opener === null), true, 'no way back to the desk'); } else { for (let i = 0; i < 40 && !opened.length; i++) await sleep(100); eq(await pop.opener(), null, 'no way back to the desk'); } eq(ctx.pages().length, n + 1, 'pages opened'); await pop.close(); eq(opened.length, 1, `asked for ${opened}`); await page.bringToFront(); return opened[0]; };
  await load();

  await step('01 cards-first', async () => {
    await tab.click(); await viewIs('cards'); await page.mouse.move(900, 900); await pageFits('1920', true); const b = await boxes(); const top = await page.locator(`${M} .repcards`).evaluate((n) => n.getBoundingClientRect().top);
    console.log(`     cards top ${top}, sizes ${b.map((x) => `${x.w.toFixed(0)}x${x.h.toFixed(0)}`)}`); must(top <= 162, `the cards start at ${top} px, below the top 15 percent`);
    eq(new Set(b.map((x) => x.t)).size, 1, 'rows of cards'); must(Math.max(...b.map((x) => x.h)) - Math.min(...b.map((x) => x.h)) < 1, 'the cards differ in height'); must(b.every((x) => x.w >= 288 && x.w <= 480), 'the width of a card');
    const said = await cards.allInnerTexts(); must(!said.some((t) => /null|undefined/.test(t) || /^-$/m.test(t)), `a missing field shows: ${said}`); eq(await tab.innerText().then((t) => t.replace(/\s+/g, ' ').trim()), 'Reports 4', 'the tab');
    const what = await page.locator(`${M} .repwhat`).first().evaluate((n) => ({ h: n.clientHeight, all: n.scrollHeight, line: parseFloat(getComputedStyle(n).lineHeight), title: n.closest('.repcard').title })); must(Math.round(what.h / what.line) <= 2, `the text takes ${what.h / what.line} lines`); eq(what.title, LONG, 'the full text on hover'); await shot('cards-night-1920');
  });
  await step('02 card-opens', async () => {
    const spots = await cards.first().evaluate((c) => { const q = (s) => c.querySelector(s).getBoundingClientRect(), b = c.getBoundingClientRect(), w = q('.repwhat'), f = q('.repfoot'); return [['corner', b.right - 8, b.top + 8], ['what', w.left + 40, w.top + w.height / 2], ['foot', f.left + f.width / 2, f.top + f.height / 2]].map(([n, x, y]) => ({ n, x, y, on: document.elementFromPoint(x, y)?.closest('a')?.href ?? null })); });
    eq(spots.map((s) => [s.n, s.on]), ['corner', 'what', 'foot'].map((n) => [n, 'https://example.test/daily']), 'the link under each spot'); eq(await cards.first().locator('a').count(), 1, 'links in a card');
    for (const s of spots) eq(await opens(() => page.mouse.click(s.x, s.y)), 'https://example.test/daily', s.n);
    eq(await opens(() => page.mouse.click(spots[0].x, spots[0].y, { button: 'middle' }), false), 'https://example.test/daily', 'middle click');
    const n = ctx.pages().length, bad = page.locator(`${M} [data-report="bad"]`), bb = await bad.boundingBox(); opened.length = 0; await page.mouse.click(bb.x + 24, bb.y + 24); await page.mouse.click(bb.x + bb.width - 8, bb.y + 8); await sleep(500); eq([ctx.pages().length, opened, await bad.locator('a').count()], [n, [], 0], 'the card with a bad address');
    eq(await page.locator(`${M} b`).count(), 0, 'bold nodes'); eq(await page.locator(`${M} [data-report="weekly"] .repname`).innerText(), 'Weekly <b>bold</b> report', 'markup as text'); must(!(await page.content()).includes(SECRET), 'a job or note is in the page'); await viewIs('cards');
  });
  await step('03 list', async () => {
    const before = reads; await button('list').click(); await viewIs('list'); eq(await page.locator(`${M} th`).allTextContents(), ['Name', 'What', 'Schedule', 'Last published', 'Shared'], 'head'); await sleep(300); eq(reads - before, 0, 'requests for a press'); await page.mouse.move(900, 900);
    const top = await page.locator(`${M} table`).evaluate((n) => n.getBoundingClientRect().top); console.log(`     table top ${top}`); must(top <= 162, `the table starts at ${top} px`); await pageFits('1920 list', true); eq(await tab.innerText().then((t) => t.replace(/\s+/g, ' ').trim()), 'Reports 4', 'the tab'); await shot('list-night-1920');
  });
  await step('04 kept', async () => {
    await load(); if (await page.locator(M).isHidden()) await tab.click(); await viewIs('list');
    // the picker offers every person only in a browser that remembers no name: the desk answers 403 once, then names the first person late
    const n = errors.length; await page.evaluate(() => { localStorage.setItem('t8-nobody', '1'); localStorage.removeItem('desk-user'); }); await page.goto('about:blank'); await page.goto(`${BASE}/`, { waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('#me option').length === 2 && document.querySelector('#cards .dcard'), null, { timeout: 15_000 });
    eq(await page.inputValue('#me'), 'owner1', 'the first person'); if (await page.locator(M).isHidden()) await tab.click(); else { await page.locator('#deskTab').click(); await tab.click(); } await viewIs('list'); await sleep(300); errors.splice(n, Infinity, ...errors.slice(n).filter((e) => !/status of 403/.test(e)));
    const before = reads; await page.selectOption('#me', 'person2'); await viewIs('cards'); await page.selectOption('#me', 'owner1'); await viewIs('list'); eq(reads - before, 0, 'requests for another person');
  });
  await step('05 keys', async () => {
    const on = () => page.evaluate(() => { const a = document.activeElement; return a.dataset.view ?? a.getAttribute('href') ?? a.id; }); const key = (k) => page.keyboard.press(k);
    await button('cards').focus(); await key('Enter'); await viewIs('cards'); eq(await on(), 'cards', 'the focus after Enter on Cards'); await key('Tab'); eq(await on(), 'list', 'after Cards'); await key('Enter'); await viewIs('list'); eq(await on(), 'list', 'the focus after Enter on List');
    await key('Shift+Tab'); eq(await on(), 'cards', 'before List'); await key('Space'); await viewIs('cards'); eq(await on(), 'cards', 'the focus after Space on Cards');
    for (const want of ['list', 'https://example.test/daily', 'https://example.test/weekly']) { await key('Tab'); eq(await on(), want, 'the next stop'); } eq(await opens(() => key('Enter')), 'https://example.test/weekly', 'Enter on a card');
    await button('cards').focus(); await key('Shift+Tab'); eq(await page.evaluate(() => document.getElementById('reportsMain').contains(document.activeElement)), false, 'Shift+Tab from Cards leaves the page');
  });
  await step('06 messages', async () => {
    await button('list').click(); await viewIs('list'); rmSync(FILE); await page.locator('#deskTab').click(); await tab.click(); await page.waitForFunction(() => document.getElementById('reportsMain').textContent === 'No reports yet', null, { timeout: 8000 }); eq(await page.locator(`${M} button`).count(), 0, 'a switch beside the message');
    put(); await page.locator('#deskTab').click(); await tab.click(); await viewIs('list');
  });
  await step('07 day', async () => {
    const look = () => cards.first().evaluate((c) => { const s = getComputedStyle(c), n = getComputedStyle(c.querySelector('.repwhat')); return [s.backgroundColor, s.borderTopColor, n.color]; }); const rest = async () => { await page.mouse.move(900, 900); await page.waitForTimeout(300); };
    await button('cards').click(); await viewIs('cards'); await rest(); eq(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', 'night first'); const night = await look(); await topTheme(page, 'light'); await rest(); const day = await look();
    night.forEach((c, i) => must(c !== day[i], `${['background', 'border', 'text'][i]} is ${c} by night and by day`)); await button('list').click(); await viewIs('list'); await button('cards').click(); await viewIs('cards'); await rest(); await shot('cards-day-1920');
  });
  await step('08 sizes', async () => {
    for (const [width, height, cols] of [[1366, 768, 4], [390, 844, 1]]) { await page.setViewportSize({ width, height }); await page.waitForTimeout(300);
      for (const v of ['list', 'cards']) { await button(v).click(); await viewIs(v); const d = await pageFits(`${width} ${v}`); if (v === 'cards') eq(d.m[0], d.m[1], `${width}: the cards scroll sideways`); }
      const b = await boxes(); eq(new Set(b.map((x) => Math.round(x.l))).size, cols, `${width}: columns`); console.log(`     ${width}: ${cols} columns of ${b[0].w.toFixed(0)} px`); await shot(`cards-${width}`); }
    await page.setViewportSize({ width: 1920, height: 1080 });
  });
  await step('09 quiet', async () => { eq(errors.slice(0, 3), [], 'console errors'); eq(outside.slice(0, 3), [], 'requests to other hosts'); });
  await ctx.close(); console.log(`shots in ${SHOTS} and ${KEEP}`); console.log(`steps passed: ${passed} of ${total}`); code = passed === total && total === 9 ? 0 : 1;
} catch (e) { console.log(`stopped: ${String(e.message).split('\n')[0]}`); try { console.log(readFileSync(LOG, 'utf8').split('\n').slice(-15).join('\n')); } catch { /* none */ } } finally {
  try { await browser?.close(); } catch { /* closed */ }
  if (child && child.exitCode === null) { const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await Promise.race([gone, sleep(3000)]); if (child.exitCode === null) child.kill('SIGKILL'); }
  rmSync(TOP, { recursive: true, force: true });
}
process.exit(code);
