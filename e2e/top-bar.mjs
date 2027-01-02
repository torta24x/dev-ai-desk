// TOP-E1 e2e [sev:high] Dev Desk T-0449 slice 1: the top bar in a real browser, presses only (no edit of the page, no call to the desk that the page does not make itself).
// Owner words (2027-01-02, verbatim): "we can take the top bar and probably squeeze it a little bit, so I think deployment, uh, report, and doc can be merged into one with subtabs. Accounts can be moved to right side, the thing of modes should be on the same button."
// Contract C2: "bar = body > header, one line, 48 px or less from 641 px up; 2 rows, 96 px or less at 640 and under." "Never: a control cut by the window, document.documentElement.scrollWidth > innerWidth, red words hidden."
// Acceptance 1: "1920 and 1366, all modules on, with and without Sign out: bar 48 px or less, one line, every control inside the window." 2: "390: bar 96 px or less, two rows, targets 44 px, the page does not scroll sideways."
// Acceptance 3 (Ship at each width), 9: "A failed read shows its red words in the bar at 1920, 1366 and 390."
// 01 1920 with Sign out. 02 1920 without. 03 1366 with. 04 1366 without. 05 390 with. 06 390 without. 07 Ship strip under the bar at the three widths. 08 a failed read at the three widths.
// 09 theme: one press day to night, the next back, a reload keeps it. 10 Flow menu by click, Esc closes. 11 no console error, no request to another host.
// "All modules on" = every tab of the bar shown for the width test; a tab that the scratch desk leaves hidden is shown by a style rule only for the measure (it is a width test, not a press), and the step says which.
// Run: PLAYWRIGHT_DIR=<folder that holds @playwright/test> node e2e/top-bar.mjs     Env: DESK_E2E_SHOTS (default <worktree>/.playwright-mcp), DESK_E2E_SCRATCH.
// Shots (1920): top-bar-01-1920-with-out.png, top-bar-02-1920-no-out.png, top-bar-07-ship-strip-1920.png, top-bar-08-failed-read-1920.png, top-bar-09-night.png, top-bar-10-flow-menu.png. Exit 0 only when every step passed; 2 = could not start.
// Own HOME, data and ports (a free port asked at the moment of use); never the live desk. Invented names only.
import { createRequire } from 'node:module';
import { mkdirSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, startDesk } from '../test/sgn-t9-kept.mjs';
import { theme, themeOf } from '../test/helpers/top-bar.mjs';

const E = process.env; const stop = (why) => { console.log(why); process.exit(2); };
if (!E.PLAYWRIGHT_DIR) stop('PLAYWRIGHT_DIR is not set');
const { chromium } = createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test'); const SHOTS = E.DESK_E2E_SHOTS ?? join(ROOT, '.playwright-mcp'); mkdirSync(SHOTS, { recursive: true });
const EX = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8'));
const must = (ok, why) => { if (!ok) throw new Error(why); };
let passed = 0, total = 0, page = null, browser = null; const desks = [], errors = [], outside = [];
async function step(name, fn) { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n').slice(0, 10).join(' ').slice(0, 900)}`); await page?.screenshot({ path: join(SHOTS, `top-bar-failed-${name.slice(0, 2)}.png`) }).catch(() => {}); } }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SIZES = { 1920: [1920, 1080], 1366: [1366, 768], 390: [390, 844] };
async function start() {
  const dir = join(E.DESK_E2E_SCRATCH ?? '/tmp', `top-bar-e2e-${process.pid}`); rmSync(dir, { recursive: true, force: true }); for (const d of ['projects/-work-alpha', 'inbox']) mkdirSync(join(dir, d), { recursive: true });
  const config = { title: 'Made up desk', flow: { ...EX.flow, projectsDir: join(dir, 'projects'), inboxDir: join(dir, 'inbox') }, myTime: { enabled: true, tickMs: 2000, warnFile: join(dir, 'warn.txt'), relayLog: null, expect: [] }, ci: { ...EX.ci, enabled: true }, branches: { ...EX.branches, enabled: true } };
  const d = await startDesk({ people: ['owner1', 'owner2'], config }); desks.push({ ...d, scratch: dir }); return { ...d, scratch: dir, url: `http://127.0.0.1:${d.L}` };
}
const context = async ([width, height], { theme: th = 'dark', failRead = false } = {}) => {
  const c = await browser.newContext({ viewport: { width, height } }); c.setDefaultTimeout(9000);
  await c.route((u) => u.hostname !== '127.0.0.1' && u.protocol.startsWith('http'), (r) => { const u = new URL(r.request().url()); if (!/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) outside.push(u.href); return r.abort(); });
  if (failRead) await c.route('**/api/board**', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'down', message: 'The desk did not answer' }) }));
  await c.addInitScript(([u, t]) => { try { if (sessionStorage.getItem('topE2e')) return; sessionStorage.setItem('topE2e', '1'); localStorage.setItem('desk-user', u); localStorage.setItem('desk-theme', t); } catch { /* blank page */ } }, ['owner1', th]); return c;
};
const open = async (desk, size, opts = {}, path = '/board') => { const c = await context(size, opts); const p = c.pages()[0] ?? (await c.newPage()); p.on('console', (m) => { const u = m.location()?.url ?? ''; if (m.type() === 'error' && !opts.failRead && !/fonts\.(googleapis|gstatic)\.com|favicon/.test(u)) errors.push(`${m.text()} ${u}`); }); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${desk.url}${path}`); await p.waitForSelector('header'); await wait(400); return p; };
// width test only: every tab and button of the bar shown (all modules on), Sign out shown or not
const worst = (p, withOut) => p.evaluate((out) => { const shown = []; for (const b of document.querySelectorAll('body > header [hidden]')) { if (b.matches('select,label,#flowSw,#count,#upd') || b.id === 'actBtn' || b.id === 'promptTab') continue; b.hidden = false; shown.push(b.id); } const o = document.getElementById('outBtn'); if (o) o.hidden = !out; return shown; }, withOut);
const measure = (p) => p.evaluate(() => {
  const h = document.querySelector('body > header'), hr = h.getBoundingClientRect(), W = window.innerWidth; const seen = (n) => { const r = n.getBoundingClientRect(); const s = getComputedStyle(n); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const ctl = [...h.querySelectorAll('button, select, h1, #count, #upd')].filter(seen).map((n) => ({ id: n.id || n.tagName, held: Boolean(n.closest('nav.tabs[aria-label="Views"]')), ...(({ left, right, top, bottom, width, height }) => ({ left, right, top, bottom, width, height }))(n.getBoundingClientRect()) }));
  const views = h.querySelector('nav[aria-label="Views"]'); const vr = views.getBoundingClientRect(); const hright = h.querySelector('.hright'); const rr = hright.getBoundingClientRect();
  return { viewsLeft: vr.left, viewsRight: vr.right, height: Math.round(hr.height), W, sw: document.documentElement.scrollWidth, ctl, viewsTop: vr.top, hrightTop: rr.top, hrightHeight: rr.height };
});
// C2 "then the Views strip scrolls sideways inside itself": a tab that the strip holds, scrolled out of the strip, is not cut by the window; the strip itself must be inside it (nav box below).
const cut = (m) => m.ctl.filter((c) => !c.held && (c.left < -0.5 || c.right > m.W + 0.5)).map((c) => c.id).concat(m.viewsLeft < -0.5 || m.viewsRight > m.W + 0.5 ? ['Views strip'] : []);
async function sizeStep(desk, w, withOut) {
  const p = page = await open(desk, SIZES[w]); const shown = await worst(p, withOut); await wait(250); const m = await measure(p); const tag = `${w} ${withOut ? 'with' : 'no'} Sign out (shown by rule for the measure: ${shown.join(' ') || 'none'})`;
  must(cut(m).length === 0, `${tag}: a control is cut by the window: ${cut(m).join(', ')}`); must(m.sw <= m.W, `${tag}: the page scrolls sideways (${m.sw} > ${m.W})`);
  if (w >= 641) { const mid = m.ctl.map((c) => (c.top + c.bottom) / 2); must(Math.max(...mid) - Math.min(...mid) <= 6, `${tag}: not one line (centres differ by ${Math.round(Math.max(...mid) - Math.min(...mid))} px)`); must(m.height <= 48, `${tag}: bar height ${m.height} > 48`); }
  else { must(m.height <= 96, `${tag}: bar height ${m.height} > 96`); must(m.hrightTop >= m.viewsTop + 20, `${tag}: .hright is not a second row (${m.hrightTop} vs ${m.viewsTop})`); const small = m.ctl.filter((c) => c.id !== 'H1' && c.id !== 'count' && c.id !== 'upd' && (c.width < 43.5 || c.height < 43.5)).map((c) => `${c.id} ${Math.round(c.width)}x${Math.round(c.height)}`); must(small.length === 0, `${tag}: targets under 44: ${small.join(', ')}`); }
  if (w === 1920) await p.screenshot({ path: join(SHOTS, `top-bar-0${withOut ? 1 : 2}-1920-${withOut ? 'with-out' : 'no-out'}.png`) });
  await p.context().close();
}
try { browser = await chromium.launch(); } catch (e) { stop(`cannot start the browser: ${e.message}`); }
let desk = null; try { desk = await start(); } catch (e) { stop(`cannot start a desk: ${e.message}`); }
let n = 0; for (const w of [1920, 1366, 390]) for (const withOut of [true, false]) await step(`0${++n} ${w} ${withOut ? 'with' : 'without'} Sign out: one line / two rows, inside the window, no sideways scroll`, () => sizeStep(desk, w, withOut));
await step('07 the Ship strip stands under the bar, a line of its own, on the three Ship pages only', async () => {
  for (const w of [1920, 1366, 390]) {
    const p = page = await open(desk, SIZES[w]); must(await p.locator('#shipStrip').isHidden(), `${w}: no strip at the Board`);
    if (await p.locator('#shipTab').isHidden()) throw new Error(`${w}: Ship is not there`); await p.locator('[data-testid="ship-tab"]').click(); await p.locator('#shipStrip').waitFor({ state: 'visible' });
    const r = await p.evaluate(() => ({ h: document.querySelector('body > header').getBoundingClientRect().bottom, s: document.getElementById('shipStrip').getBoundingClientRect(), W: innerWidth, sw: document.documentElement.scrollWidth, sel: document.getElementById('shipTab').getAttribute('aria-selected') }));
    must(r.s.top >= r.h - 1, `${w}: the strip (${r.s.top}) is not under the bar (${r.h})`); must(r.sw <= r.W, `${w}: sideways scroll`); must(r.sel === 'true', `${w}: Ship is not marked`); if (w === 390) must(r.s.height >= 43.5 && r.s.height <= 48, `390: the strip is a line of 44 px (${r.s.height})`);
    if (w === 1920) await p.screenshot({ path: join(SHOTS, 'top-bar-07-ship-strip-1920.png') }); await p.locator('#deskTab').click(); await p.locator('#shipStrip').waitFor({ state: 'hidden' }); await p.context().close();
  }
});
await step('08 a failed read shows its red words in the bar at 1920, 1366 and 390', async () => {
  for (const w of [1920, 1366, 390]) {
    const p = page = await open(desk, SIZES[w], { failRead: true }); await p.waitForFunction(() => { const c = document.getElementById('count'), u = document.getElementById('upd'); return (c?.textContent ?? '').trim().length > 0 || /late|fail|error/.test(u?.className ?? ''); });
    const r = await p.evaluate(() => { const c = document.getElementById('count'), u = document.getElementById('upd'); const vis = (n) => { const b = n.getBoundingClientRect(); const s = getComputedStyle(n); return b.width > 0 && b.height > 0 && s.display !== 'none' && s.visibility !== 'hidden' && b.left >= 0 && b.right <= innerWidth; }; return { count: c.textContent.trim(), countVis: vis(c), upd: u.textContent.trim(), updVis: vis(u), updClass: u.className, W: innerWidth, sw: document.documentElement.scrollWidth }; });
    must((r.count && r.countVis) || (r.upd && r.updVis), `${w}: no red words in the bar: ${JSON.stringify(r)}`); must(r.sw <= r.W, `${w}: sideways scroll`);
    if (w === 1920) await p.screenshot({ path: join(SHOTS, 'top-bar-08-failed-read-1920.png') }); await p.context().close();
  }
});
await step('09 theme: one press day to night, the next back; a reload keeps it', async () => {
  const p = page = await open(desk, SIZES[1920], { theme: 'light' }); must((await themeOf(p)) === 'light', 'starts light'); await p.locator('[data-testid="top-theme"]').click(); must((await themeOf(p)) === 'dark', 'one press: dark');
  must((await p.locator('[data-testid="top-theme"]').getAttribute('aria-label')) === 'Day', 'the button says Day'); await p.screenshot({ path: join(SHOTS, 'top-bar-09-night.png') }); await p.reload(); await p.waitForSelector('header'); must((await themeOf(p)) === 'dark', 'the reload keeps dark');
  await theme(p, 'light'); must((await themeOf(p)) === 'light', 'the next press: light'); await p.context().close();
});
await step('10 the Flow menu opens by click and closes with Esc; the bar keeps its height', async () => {
  const p = page = await open(desk, SIZES[1920]); const btn = p.locator('[data-testid="top-flow"]'); await btn.waitFor(); const before = (await measure(p)).height; await btn.click(); await p.locator('#flowMenu').waitFor();
  must((await p.locator('#flowMenu [data-flow]').count()) === 4, 'four rows'); must((await measure(p)).height === before, 'the bar did not grow'); await p.screenshot({ path: join(SHOTS, 'top-bar-10-flow-menu.png') }); await p.keyboard.press('Escape'); await p.locator('#flowMenu').waitFor({ state: 'detached' });
  must((await btn.getAttribute('aria-expanded')) === 'false', 'closed'); await p.context().close();
});
await step('11 no console error, no request to another host', async () => { must(errors.length === 0, `console: ${errors.slice(0, 3).join(' | ')}`); must(outside.length === 0, `outside: ${outside.slice(0, 3).join(' ')}`); });
console.log(`steps passed: ${passed} of ${total}`); await browser?.close(); for (const d of desks) { await d.stop().catch(() => {}); rmSync(d.scratch, { recursive: true, force: true }); }
process.exit(passed === total ? 0 : 1);
