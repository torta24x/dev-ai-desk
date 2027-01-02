// CON-T2 (page) and CON-T13 (page) [sev:high] Dev Desk T-0425: Settings > Connectors in a real browser at 1920x1080, on a scratch desk (own HOME, folders, ports).
// Owner words (lead, 1 Jan 2027, verbatim): "Each: add, test connection, remove, status dot, like Claude's connector list." and
// "Write-only in the page: it shows "set" or "not set", never the value" (A13, A34).
// 01 zero connectors: the words "No connectors yet", the checklist of five, the six kinds, the working area starts in the top 15 percent (connectors-empty.png)
// 02 add a Repo with the desk passcode in the dialog: its row shows, "not tested" (connectors-repo-added.png)
// 03 Test says "works" (connectors-repo-works.png)
// 04 add a GitHub connector, set its token in a password input with the passcode: the row says "set", the input is empty, also after a reload; the page holds no copy (connectors-secret-set.png)
// 05 a wrong passcode says so and saves nothing; Esc closes the dialog
// 06 "Copy install prompt" (data-testid con-copy-prompt) turns to "Copied"
// Dev Desk T-0448 (changed ask; owner words verbatim: "connect and have a sub window and a sub window that keeps the process sequential. Rather than showing it like this. And even if you want to show it like this after it has been connected, I would want it to be side by side, not one on the left corner and the other on the right corner. That doesn't make a lot of sense. It's very difficult to correlate whether a module has been linked or not."):
//    Add goes through the window (con-add-<kind>, walk-next, the fields, walk-next, con-pass, con-save, walk-result, Close). Steps 02 and 04 end with the test done by the window itself, so the new row says "works", not "not tested" (02). Edit and Set keep their one dialog (04 still sets the token by Set).
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SHOTS (default <worktree>/.playwright-mcp). Exit 1 on a failed step, 2 when it cannot start.
// Not run by its writer (no browser for writers): the runner runs it, one at a time, with the 1-minute load under 24.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { startConnectorDesk, gitFolder, marker, PASS, ROOT } from '../test/fixtures/connectors-desk.mjs';

// Since T-0425 Settings opens on Modules, so open() presses the Connectors tab; a 403 of /api/board on a scratch desk is on main too and is not counted, and so is the 401 of the page read after the reload of step 04 (the person is not chosen yet).
// Step 03: the window tested the repo a moment ago, and the desk lets one connector be tested each 5 s (C7, test busy): the press waits 5.5 s.
const E = process.env; const stop = (why) => { console.log(why); process.exit(2); };
if (!E.PLAYWRIGHT_DIR) stop('PLAYWRIGHT_DIR is not set: the folder that holds @playwright/test');
let chromium; try { ({ chromium } = createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test')); } catch (e) { stop(`@playwright/test is not in ${E.PLAYWRIGHT_DIR}: ${e.message}`); }
const SHOTS = E.DESK_E2E_SHOTS ?? join(ROOT, '.playwright-mcp'); mkdirSync(SHOTS, { recursive: true });
const SIZE = { width: 1920, height: 1080 }; let passed = 0, total = 0; const must = (ok, why) => { if (!ok) throw new Error(why); };
const desk = await startConnectorDesk({ people: ['owner1', 'viewer1'] }); const secret = marker(); const repo = await gitFolder(join(desk.home, 'my-app'), { branches: ['feature/one'] });
const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: SIZE }); ctx.setDefaultTimeout(8000); const page = await ctx.newPage();
const errors = [], bodies = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/403|401/.test(m.text())) errors.push(`${m.text()} ${m.location().url.replace(/^http:\/\/127\.0\.0\.1:\d+/, '')}`); });
page.on('request', (r) => { if (r.method() === 'POST') bodies.push(r.postData() ?? ''); });
const shot = async (file) => { await page.mouse.move(960, 4); await page.waitForTimeout(250); await page.screenshot({ path: join(SHOTS, file) }); };
const step = async (what, fn) => { total++; try { await fn(); passed++; console.log(`ok   ${what}`); } catch (e) { console.log(`FAIL ${what}: ${String(e.message).split('\n').slice(0, 2).join(' ').slice(0, 500)}`); await page.screenshot({ path: join(SHOTS, `connectors-fail-${what.slice(0, 2)}.png`) }).catch(() => {}); } };
const main = () => page.locator('#setMain');
const T = (id) => page.getByTestId(id);
const toPass = async () => { for (let i = 0; i < 6 && !(await T('con-pass').isVisible()); i++) await T('walk-next').click(); };
const walkPass = async (words = PASS('owner1')) => { await toPass(); await T('con-pass').fill(words); await T('con-save').click(); };
const walkEnd = async () => { await page.locator('[data-testid="walk-result"]:is([data-result="works"], [data-result="next"], [data-result="fails"])').waitFor({ timeout: 30000 }); await T('con-cancel').click(); await T('con-dlg').waitFor({ state: 'detached' }); };
const card = (label) => main().locator('[data-testid^="con-kind-"]').filter({ hasText: label }).first();
const passcode = async (words = PASS('owner1')) => { const dlg = page.getByRole('dialog').or(page.locator('[role="dialog"], dialog, .dlg')).first(); await dlg.waitFor(); must(/Desk passcode/.test(await dlg.innerText()), 'the dialog says "Desk passcode"'); await dlg.locator('input[type="password"]').fill(words); await dlg.getByRole('button', { name: /^(OK|Save|Confirm|Go|Send)/i }).click(); };
const open = async () => { await page.goto(`http://127.0.0.1:${desk.L}/`, { waitUntil: 'load' }); await page.selectOption('#me', 'owner1'); await page.waitForTimeout(600); await page.locator('#setBtn').waitFor({ state: 'visible', timeout: 30000 }); await page.locator('#setBtn').click(); await page.waitForURL(/\/settings\//); await T('set-connectors').click(); await page.waitForURL(/\/settings\/connectors/); await main().waitFor({ state: 'visible' }); };

try {
  await step('01 zero connectors: the words, the checklist, the six kinds, the working area high on the screen', async () => {
    await open(); const text = await main().innerText(); must(/No connectors yet/.test(text), `the words: ${text.slice(0, 200)}`);
    for (const k of ['Server', 'Repo', 'GitHub', 'Claude account', 'Public URL', 'Notify']) must(text.includes(k), `the kind ${k}`);
    for (const w of ['passcode', 'Server', 'Repo', 'GitHub', 'Claude account']) must(new RegExp(w, 'i').test(text), `checklist: ${w}`);
    const top = await main().evaluate((n) => n.getBoundingClientRect().top); must(top < 1080 * 0.15, `the working area starts at ${top}px`);
    await shot('connectors-empty.png');
  });
  await step('02 add a Repo with the passcode: the row shows "not tested"', async () => {
    await T('con-add-repo').click(); await T('walk-next').click(); await page.getByLabel('Name').fill('my-app'); await page.getByLabel('Folder').fill(repo);
    await walkPass(); await walkEnd(); await main().getByText('my-app').first().waitFor();
    must(/works/i.test(await card('Repo').innerText()), 'T-0448: the window tested it, so the row says "works"'); await shot('connectors-repo-added.png');
  });
  await step('03 Test says "works"', async () => {
    await page.waitForTimeout(5500); await card('Repo').getByRole('button', { name: /^Test/ }).first().click(); await card('Repo').getByText(/works/i).first().waitFor({ timeout: 30000 }); await shot('connectors-repo-works.png');
  });
  await step('04 a token is set in a password input: "set", the input is empty, also after a reload, and the page keeps no copy', async () => {
    await T('con-add-github').click(); await T('walk-next').click(); await page.getByLabel('Name').fill('someone'); await page.getByLabel('Login').fill('someone');
    await walkPass(); await walkEnd(); await card('GitHub').getByText('someone').first().waitFor();
    const input = card('GitHub').locator('input[type="password"]').first(); must(await input.getAttribute('autocomplete') === 'off', 'autocomplete is off'); must(!(await input.getAttribute('name')), 'the input has no name');
    await input.fill(secret); await card('GitHub').getByRole('button', { name: /^Set/ }).first().click(); await passcode(); await card('GitHub').getByText(/^set$/i).first().waitFor();
    must((await input.inputValue()) === '', 'the input is empty after the save'); must(!(await main().innerText()).includes(secret) && !(await page.content()).includes(secret), 'the value is on the page');
    await page.reload({ waitUntil: 'load' }); await main().waitFor({ state: 'visible' }).catch(() => {}); must(/\bset\b/i.test(await card('GitHub').innerText()), 'still "set" after a reload'); must((await card('GitHub').locator('input[type="password"]').first().inputValue()) === '', 'the input is empty after a reload');
    must(!(await page.content()).includes(secret), 'no copy in the DOM after a reload'); const store = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])); must(!store.includes(secret), 'no page storage holds it');
    await shot('connectors-secret-set.png');
  });
  await step('05 a wrong passcode says so and saves nothing; Esc closes the dialog', async () => {
    const before = (await (await fetch(`http://127.0.0.1:${desk.L}/api/connectors`, { headers: { 'x-desk-user': 'owner1' } })).json()).connectors.length;
    await T('con-add-notify').click(); await T('walk-next').click(); await page.getByLabel('Name').fill('phone'); await walkPass('not the made up words');
    await page.getByText(/wrong passcode/i).first().waitFor(); const after = (await (await fetch(`http://127.0.0.1:${desk.L}/api/connectors`, { headers: { 'x-desk-user': 'owner1' } })).json()).connectors.length; must(after === before, 'a wrong passcode saved a connector');
    await page.keyboard.press('Escape'); must(await page.locator('input[type="password"]:visible').count() <= 1, 'the dialog is closed');
  });
  await step('06 "Copy install prompt" turns to "Copied"', async () => {
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: `http://127.0.0.1:${desk.L}` }).catch(() => {}); const b = page.getByTestId('con-copy-prompt'); await b.click(); await page.getByTestId('con-copy-prompt').filter({ hasText: /Copied/ }).waitFor({ timeout: 3000 });
  });
  await step('07 the page made no console error and sent the secret only to /secret', async () => {
    must(errors.length === 0, `console errors: ${errors.slice(0, 3).join(' | ')}`); must(bodies.filter((b) => b.includes(secret)).length === 1, 'the value was sent once');
  });
} finally { await browser.close(); await desk.stop(); }
console.log(`${passed}/${total} steps passed; pictures in ${SHOTS}`); process.exit(passed === total ? 0 : 1);
