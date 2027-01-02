// WLK-T13 [sev:high] Dev Desk T-0448: the Modules row and the Connect window, measured in a real browser at 1920, 2560, 1366, 800 and 390 on a scratch desk (own HOME, folders, ports).
// Owner words (2027-01-02, verbatim): "connect and have a sub window and a sub window that keeps the process sequential. Rather than showing it like this. And even if you want to show it like this after it has been connected, I would want it to be side by side, not one on the left corner and the other on the right corner. That doesn't make a lot of sense. It's very difficult to correlate whether a module has been linked or not."
// 01 every width: no sideways scroll; the Add button stands right after the heading and its count of each card (gap 16 px or less)
// 02 1920, 2560, 1366, 800: all mod-state start at the same x (1 px), at most 24 px after the widest mod-open; all first buttons at the same x, at most 24 px after the widest mod-state; no word wraps
// 03 1920 and 2560: the last button of each row ends left of half the window; 1366 and 800: name, state and buttons on one line
// 04 390 (700 or less): line 1 name and state, line 2 buttons from the left, line 3 why and fix
// 05 the window at fields: the width of .condlg at 1920 and 1366; at 390 it is 100vw less 2 x 12 px, max-height within 100dvh, the button row sticks to the bottom, walk-steps shows the count and the open step only, every button of the window and of the rows is 44 px high
// 06 1920: the whole chain of a Repo (fields, pass, test works); dialog:modal matches after the lists were drawn again, the passcode and a marker are nowhere in the page
// 07 shots at 1920 (modules-row.png, connect-window.png); SHOTS_ONLY=1 takes only the shots (for the run on main: no measure, the old ids)
// join: node e2e/connect-walk-page.mjs join <docs/before-after/<branch>>  with WALK_BEFORE, WALK_AFTER (two shot folders), BASE_SHA, HEAD_SHA: one 1920 image for each feature, left "Before <sha>", right "After <sha>"
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SHOTS (default <worktree>/.playwright-mcp). Exit 1 on a failed step, 2 when it cannot start.
// Not run by its writer (no browser for writers): the runner runs it on the merged head, one at a time, with the 1-minute load under 24.
// Mutants for the run agent: "1fr back before the buttons" (02 gap above 24), "margin-left:auto back" (03 the last button is right of half).
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startConnectorDesk, gitFolder, marker, PASS, ROOT } from '../test/fixtures/connectors-desk.mjs';

const E = process.env; const stop = (why) => { console.log(why); process.exit(2); };
if (!E.PLAYWRIGHT_DIR) stop('PLAYWRIGHT_DIR is not set: the folder that holds @playwright/test');
let chromium; try { ({ chromium } = createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test')); } catch (e) { stop(`@playwright/test is not in ${E.PLAYWRIGHT_DIR}: ${e.message}`); }
const SHOTS = E.DESK_E2E_SHOTS ?? join(ROOT, '.playwright-mcp'); mkdirSync(SHOTS, { recursive: true });

if (process.argv[2] === 'join') {
  const { WALK_BEFORE, WALK_AFTER, BASE_SHA, HEAD_SHA } = E; const OUT = process.argv[3]; if (!WALK_BEFORE || !WALK_AFTER || !BASE_SHA || !HEAD_SHA || !OUT) stop('need WALK_BEFORE, WALK_AFTER, BASE_SHA, HEAD_SHA and the folder to write to'); mkdirSync(OUT, { recursive: true });
  const data = (dir, f) => `data:image/png;base64,${readFileSync(join(dir, f)).toString('base64')}`; const b = await chromium.launch();
  try { const page = await b.newPage({ viewport: { width: 1920, height: 600 } });
    for (const [name, file] of [['modules-row-side-by-side', 'modules-row.png'], ['connect-window-in-steps', 'connect-window.png']]) {
      const half = (label, src) => `<figure><figcaption>${label}</figcaption><img src="${src}"></figure>`;
      await page.setContent(`<style>body{margin:0;background:#fff;color:#111;font:600 18px 'IBM Plex Sans',system-ui,sans-serif;display:flex;align-items:flex-start}figure{margin:0;width:960px;box-sizing:border-box}figcaption{padding:12px 16px;border-bottom:1px solid #ccd}img{width:100%;display:block}figure+figure{border-left:2px solid #ccd}</style>${half(`Before ${BASE_SHA}`, data(WALK_BEFORE, file))}${half(`After ${HEAD_SHA}`, data(WALK_AFTER, file))}`);
      await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0)); await page.screenshot({ path: join(OUT, `${name}.png`), fullPage: true }); console.log(`made ${name}.png`);
    } } finally { await b.close(); }
  process.exit(0);
}

const ONLY = E.SHOTS_ONLY === '1'; let passed = 0, total = 0; const must = (ok, why) => { if (!ok) throw new Error(why); };
const desk = await startConnectorDesk({ people: ['owner1', 'viewer1'] }); const secret = marker(); const repo = await gitFolder(join(desk.home, 'my-app'), { branches: ['feature/one'] });
const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } }); ctx.setDefaultTimeout(8000); const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/ERR_NETWORK_CHANGED|status of 403/.test(m.text())) errors.push(`${m.text()} ${m.location().url.replace(/^http:\/\/127\.0\.0\.1:\d+/, '')}`); });
const shot = async (file) => { await page.mouse.move(960, 4); await page.waitForTimeout(250); await page.screenshot({ path: join(SHOTS, file) }); };
const step = async (what, fn) => { total++; try { await fn(); passed++; console.log(`ok   ${what}`); } catch (e) { console.log(`FAIL ${what}: ${String(e.message).split("\n").slice(0, 6).join(" ").slice(0, 700)}`); await page.screenshot({ path: join(SHOTS, `walk-fail-${what.slice(0, 2)}.png`) }).catch(() => {}); } };
const T = (id) => page.getByTestId(id);
const open = async (seg) => { await page.goto(`http://127.0.0.1:${desk.L}/`, { waitUntil: 'load' }); await page.selectOption('#me', 'owner1'); await page.waitForTimeout(600); await page.locator('#setBtn').waitFor({ state: 'visible', timeout: 30000 }); await page.locator('#setBtn').click(); await page.waitForURL(/\/settings\//); await T(`set-${seg}`).click(); await page.waitForTimeout(300); };
const WIDTHS = [[1920, 1080], [2560, 1440], [1366, 768], [800, 600], [390, 844]];
const rowsOf = () => page.evaluate(() => { const r = (n) => { const b = n.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height }; };
  return { iw: innerWidth, sw: document.documentElement.scrollWidth, rows: [...document.querySelectorAll('.modrow')].filter((x) => x.offsetParent).map((row) => { const head = row.querySelector('.modhead'), acts = head.querySelector('.modacts'), bs = [...acts.querySelectorAll('button')], mid = head.querySelector('.modmid'); return { kind: row.dataset.kind, o: r(row.querySelector('[data-testid="mod-open"]')), s: r(row.querySelector('[data-testid="mod-state"]')), a: r(acts), b0: r(bs[0]), bl: r(bs.at(-1)), bh: bs.map((b) => r(b).height), mid: mid && mid.textContent.trim() ? r(mid) : null }; }) }; });
const max = (l) => Math.max(...l), min = (l) => Math.min(...l);

try {
  if (ONLY) {
    await step('07 shots only (main): the row list and the window of today', async () => {
      await open('modules'); await T('mod-list').waitFor(); await shot('modules-row.png'); const b = page.locator('.modrow').first().getByTestId('mod-connect'); if (await b.count()) await b.click(); else { await open('connectors'); await T('con-add-repo').click(); } await page.waitForTimeout(400); await shot('connect-window.png');
    });
  } else {
    for (const [w, h] of WIDTHS) {
      await step(`02 ${w}: the row columns`, async () => {
        await page.setViewportSize({ width: w, height: h }); await open('modules'); await T('mod-list').waitFor(); const m = await rowsOf(); must(m.rows.length >= 6, `rows: ${m.rows.length}`); must(m.sw <= m.iw, `sideways scroll: ${m.sw} > ${m.iw}`);
        for (const x of m.rows) must(x.s.height < 30 && x.o.height < (w <= 700 ? 50 : 34), `${x.kind}: a word wraps (state ${x.s.height}, name ${x.o.height})`);
        if (w > 700) {
          must(max(m.rows.map((x) => x.s.left)) - min(m.rows.map((x) => x.s.left)) <= 1, `mod-state x differs: ${m.rows.map((x) => Math.round(x.s.left)).join(' ')}`); const g1 = min(m.rows.map((x) => x.s.left)) - max(m.rows.map((x) => x.o.right)); must(g1 >= 0 && g1 <= 24, `gap name to state ${g1}`);
          must(max(m.rows.map((x) => x.b0.left)) - min(m.rows.map((x) => x.b0.left)) <= 1, `first buttons differ: ${m.rows.map((x) => Math.round(x.b0.left)).join(' ')}`); const g2 = min(m.rows.map((x) => x.b0.left)) - max(m.rows.map((x) => x.s.right)); must(g2 >= 0 && g2 <= 24, `gap state to buttons ${g2}`);
          if (w >= 1920) for (const x of m.rows) must(x.bl.right <= m.iw / 2, `${x.kind}: the last button ends at ${Math.round(x.bl.right)}, half is ${m.iw / 2}`);
          else for (const x of m.rows) must(Math.abs(x.o.top - x.s.top) <= 6 && Math.abs(x.a.top - x.o.top) <= 14, `${x.kind}: not on one line`);
        } else for (const x of m.rows) { must(x.s.top >= x.o.top - 1 && x.s.bottom <= x.o.bottom + 1, `${x.kind}: name and state are not on line 1`); must(x.a.top >= x.o.bottom - 1 && Math.abs(x.a.left - x.o.left) <= 24, `${x.kind}: buttons are not on line 2 from the left`); if (x.mid) must(x.mid.top >= x.a.bottom - 1, `${x.kind}: why and fix are not on line 3`); must(min(x.bh) >= 44, `${x.kind}: a button is ${min(x.bh)} px high`); }
        if (w === 1920) await shot('modules-row.png');
      });
      await step(`01 ${w}: Add right after the heading of each card; no sideways scroll`, async () => {
        await open('connectors'); await T('con-add-repo').waitFor(); const gaps = await page.evaluate(() => [...document.querySelectorAll('.contop')].map((top) => { const add = top.querySelector('[data-testid^="con-add-"]'), n = top.querySelector('.tabn'); return add && n ? add.getBoundingClientRect().left - n.getBoundingClientRect().right : null; }).filter((x) => x !== null));
        must(gaps.length >= 6, `cards: ${gaps.length}`); for (const g of gaps) must(g >= 0 && g <= 16, `Add is ${g} px after the count`); must((await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)), 'sideways scroll');
      });
      await step(`05 ${w}: the window`, async () => {
        await open('connectors'); await T('con-add-repo').click(); const dlg = T('con-dlg'); await dlg.waitFor(); await T('walk-next').click(); await T('con-f-name').waitFor(); const box = await dlg.boundingBox(); must(box, 'the window is on screen');
        const info = await page.evaluate(() => { const d = document.querySelector('[data-testid="con-dlg"]'), s = getComputedStyle(d), acts = d.querySelector('.conacts'), as = acts ? getComputedStyle(acts) : null, steps = [...d.querySelectorAll('[data-testid="walk-steps"] li')].filter((li) => li.offsetParent), old = document.createElement('dialog'); old.className = 'condlg'; old.setAttribute('open', ''); document.body.append(old); const ow = old.getBoundingClientRect().width; old.remove();
          return { w: d.getBoundingClientRect().width, h: d.getBoundingClientRect().height, iw: innerWidth, ih: innerHeight, maxH: s.maxHeight, ow, sticky: as?.position, bottom: as?.bottom, steps: steps.length, btn: [...d.querySelectorAll('button')].map((b) => b.getBoundingClientRect().height) }; });
        if (w > 700) must(Math.abs(info.w - info.ow) <= 1, `the window is ${info.w} wide, .condlg is ${info.ow}`); else { must(Math.abs(info.w - (info.iw - 24)) <= 1, `the window is ${info.w}, want ${info.iw - 24}`); must(info.h <= info.ih, 'taller than the screen'); must(/dvh|px|%/.test(info.maxH) && info.maxH !== 'none', `max-height ${info.maxH}`); must(info.sticky === 'sticky' && parseFloat(info.bottom) <= 0, `button row: ${info.sticky} ${info.bottom}`); must(info.steps <= 1, `walk-steps shows ${info.steps} steps`); must(min(info.btn) >= 44, `a button of the window is ${min(info.btn)} px high`); }
        if (w === 1920) await shot('connect-window.png');
      });
    }
    await step('06 1920: the whole chain of a Repo; dialog:modal after the lists were drawn; nothing in the page', async () => {
      await page.setViewportSize({ width: 1920, height: 1080 }); await open('connectors'); await T('con-add-repo').click(); await T('walk-next').click(); await T('con-f-name').fill('my-app'); await T('con-f-path').fill(repo); await T('walk-next').click(); await T('con-pass').fill(PASS('owner1')); await T('con-save').click();
      await page.locator('[data-testid="walk-result"]:is([data-result="works"], [data-result="next"], [data-result="fails"])').waitFor({ timeout: 30000 }); must(await T('walk-result').getAttribute('data-result') === 'works', `the test works: ${await T('walk-result').getAttribute('data-result')} ${(await T('con-dlg').innerText()).replace(/\s+/g, ' ').slice(0, 300)}`); must(await T('con-dlg').evaluate((n) => n.matches(':modal')), 'dialog:modal after the lists were drawn again'); const html = await page.content(); must(!html.includes(PASS('owner1')) && !html.includes(secret), 'the passcode is in the page');
      await T('con-cancel').click(); await T('con-dlg').waitFor({ state: 'detached' }); must(!(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).includes(PASS('owner1')), 'a page storage holds the passcode');
    });
    await step('08 the page made no console error', async () => { must(errors.length === 0, `console errors: ${errors.slice(0, 3).join(' | ')}`); });
  }
} finally { await browser.close(); await desk.stop(); }
console.log(`${passed}/${total} steps passed; pictures in ${SHOTS}`); process.exit(passed === total ? 0 : 1);
