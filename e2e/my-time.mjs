// MYT-T16 [sev:high] Dev Desk T-0429: the My time tab in a real browser at 1920x1080 and 1366x768, on a scratch desk with made-up groups. Nothing here touches the live desk.
// Owner words (2027-01-01, verbatim): "in the dev desk I should be able to configure where I need to put how much amount of effort, on a daily basis, so 24 hours"
// 01 the tab shows for the keeper. 02 three groups made on the screen (+ Group, name, limit, member): "8:00 of 24:00 planned". 03 time from a made-up transcript and the Start button; a row opens and its parts add up.
// 04 a limit edit; a small limit that is passed. 05 a refusal: the limits add up over 24 h, the old value comes back. 06 the bar shows on the Board tab, and closes. 07 "I am" another person: no tab, no bar, no request to /api/my-time*.
// 08 dark and light. 09 header pin at 1366x768 and 1920x1080, tab shown and hidden: one height, one row, "I am" and New ticket inside the window. 10 work area: the first table row starts under 15 % of 1080.
// 11 no console error, no request to another host. 12 a second desk with myTime off: no /api/my-time* request, no console error, a header of the same height.
// 13 a past day is only read. 14 a plain browser of Playwright (navigator.webdriver) sends no beat; the one of this script says that it is a person, and sends one.
// 15 (round 2, T-0429) a made-up focus file of a machine and a page slot: the marks focus and page, "Focus", "Our page", the note of a machine with no window data.
// Run: PLAYWRIGHT_DIR=<folder that holds @playwright/test> node e2e/my-time.mjs     Env: DESK_E2E_SHOTS (default <worktree>/.playwright-mcp), DESK_E2E_SCRATCH.
// Shots (1920): my-time-dark.png, my-time-light.png, my-time-row-open.png, my-time-bar-on-board.png, my-time-1366.png, my-time-focus.png. Prints "steps passed: n of N". Exit 0 only when all passed; 2 = could not start.
// Own HOME, data and ports; each desk is stopped by this process. Invented names only. A scratch transcript is the only message text, and it says nothing real.
import { createRequire } from 'node:module';
import { mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, startDesk } from '../test/sgn-t9-kept.mjs';
import { line } from '../test/fixtures/my-time/lines.mjs';
import { theme as topTheme } from '../test/helpers/top-bar.mjs'; // T-0449: one theme button, pressed by its test id

const E = process.env; const stop = (why) => { console.log(why); process.exit(2); };
if (!E.PLAYWRIGHT_DIR) stop('PLAYWRIGHT_DIR is not set');
const { chromium } = createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test'); const SHOTS = E.DESK_E2E_SHOTS ?? join(ROOT, '.playwright-mcp'); mkdirSync(SHOTS, { recursive: true });
const EX = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8'));
const must = (ok, why) => { if (!ok) throw new Error(why); }; const eq = (a, b, why) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${why}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
let passed = 0, total = 0, page = null, browser = null; const desks = [], errors = [], outside = [], asked = [];
const N = 15;
async function step(name, fn) { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n').slice(0, 10).join(' ').slice(0, 800)}`); await page?.screenshot({ path: join(SHOTS, `my-time-failed-${name.slice(0, 2)}.png`) }).catch(() => {}); } }
const T = (id, from = page) => from.locator(`[data-testid="${id}"]`);
const ROW = (name) => page.locator('[data-testid="mt-row"]').filter({ hasText: name });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const heightOf = (p) => p.evaluate(() => Math.round(document.querySelector('header').getBoundingClientRect().height));
const context = async (size = { width: 1920, height: 1080 }, user = 'owner1', theme = 'dark', person = true) => {
  const c = await browser.newContext({ viewport: size }); c.setDefaultTimeout(9000);
  await c.route((u) => u.hostname !== '127.0.0.1' && u.protocol.startsWith('http'), (r) => { const u = new URL(r.request().url()); if (!/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) outside.push(u.href); return r.abort(); });
  if (person) await c.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { configurable: true, get: () => false }));
  await c.addInitScript(([u, th]) => { try { if (sessionStorage.getItem('mtE2e')) return; sessionStorage.setItem('mtE2e', '1'); localStorage.setItem('desk-user', u); localStorage.setItem('desk-theme', th); } catch { /* blank page */ } }, [user, theme]); return c;
};
const watch = (p) => { p.on('console', (m) => { const u = m.location()?.url ?? ''; if (m.type() === 'error' && !/\/api\/my-time\/groups/.test(u) && !/fonts\.(googleapis|gstatic)\.com|favicon/.test(u)) errors.push(`${m.text()} ${u}`); }); p.on('pageerror', (e) => errors.push(e.message)); p.on('request', (r) => asked.push(new URL(r.url()).pathname)); return p; };
const shot = async (name, p = page) => { await p.mouse.move(960, 3); await wait(250); await p.screenshot({ path: join(SHOTS, name), fullPage: false }); };
const deskConfig = (dir, on) => ({ title: 'Made up desk', flow: { ...EX.flow, projectsDir: join(dir, 'projects'), inboxDir: join(dir, 'inbox') }, ...(on ? { myTime: { enabled: true, tickMs: 2000, warnFile: join(dir, 'warn.txt'), relayLog: null, expect: [] } } : {}) });
async function start(on) { const dir = join(E.DESK_E2E_SCRATCH ?? '/tmp', `my-time-e2e-${process.pid}-${on ? 'on' : 'off'}`); rmSync(dir, { recursive: true, force: true }); for (const d of ['projects/-work-alpha', 'inbox']) mkdirSync(join(dir, d), { recursive: true });
  const d = await startDesk({ people: ['owner1', 'owner2'], config: deskConfig(dir, on) }); desks.push({ ...d, scratch: dir }); return { ...d, scratch: dir, url: `http://127.0.0.1:${d.L}` }; }
const open = async (desk, { size, user, theme } = {}) => { const c = await context(size, user, theme); const p = watch(await c.newPage()); await p.goto(`${desk.url}/board`); await p.waitForSelector('header'); return p; };

try { browser = await chromium.launch(); } catch (e) { stop(`cannot start the browser: ${e.message}`); }
let on = null, off = null; try { on = await start(true); off = await start(false); } catch (e) { stop(`cannot start a desk: ${e.message}`); }
const tabShown = async (p) => (await p.locator('#mtTab').count()) > 0 && (await p.locator('#mtTab').isVisible());
const editLimit = async (name, text) => { const i = T('mt-limit', ROW(name)); await i.fill(text); await i.press('Enter'); };

try {
  page = await open(on);
  await step('01 the tab shows for the keeper', async () => { await page.waitForSelector('#mtTab:not([hidden])'); must(await tabShown(page), 'the tab is not shown'); must((await page.locator('#mtTab').innerText()).startsWith('My time'), 'the label'); await page.click('#mtTab'); await page.waitForURL(/\/my-time$/); await T('mt-planned').waitFor(); });
  await step('02 three groups made on the screen', async () => {
    for (const [name, limit, repo] of [['Group A', '4', 'alpha'], ['Group B', '2', 'beta'], ['Group C', '2', 'tools']]) {
      await T('mt-new-group').click(); const fresh = page.locator('[data-testid="mt-row"][data-group="new"]'); await fresh.waitFor(); await T('mt-rename', fresh).fill(name); await T('mt-rename', fresh).press('Enter'); const row = ROW(name); await row.waitFor();
      await editLimit(name, limit); if ((await T('mt-open', row).getAttribute('aria-expanded')) !== 'true') await T('mt-open', row).click(); await T('mt-member-name', row).waitFor(); await T('mt-member-kind', row).selectOption('repo'); await T('mt-member-name', row).fill(repo); await T('mt-member-name', row).press('Enter');
      await T('mt-member', row).filter({ hasText: repo }).waitFor(); if ((await T('mt-open', row).getAttribute('aria-expanded')) === 'true') await T('mt-open', row).click();
    }
    eq((await T('mt-planned').innerText()).trim(), '8:00 of 24:00 planned', 'planned');
  });
  await step('03 time from a transcript and the Start button; a row opens and the parts add up', async () => {
    await wait(5000); const t = Date.now(); mkdirSync(join(on.dir, '.claude', 'sessions'), { recursive: true }); writeFileSync(join(on.dir, '.claude', 'sessions', 's1.json'), JSON.stringify({ sessionId: 's1', cwd: '/work/alpha' })); /* a session with no tmux name: the desk knows it is the person */ writeFileSync(join(on.scratch, 'projects/-work-alpha/s1.jsonl'), [0, 1, 2].map((i) => `${line({ at: t - 3000 + i * 500, text: 'made up words', sessionId: 's1', cwd: '/work/alpha' })}\n`).join(''));
    await page.waitForFunction(() => { const r = [...document.querySelectorAll('[data-testid="mt-row"]')].find((x) => x.textContent.includes('Group A')); const u = r?.querySelector('[data-testid="mt-used"]')?.textContent ?? ''; return u.trim() !== '' && u.trim() !== '0:00'; }, null, { timeout: 30000 });
    await T('mt-start', ROW('Group C')).click(); await page.waitForFunction(() => /^Stop/.test([...document.querySelectorAll('[data-testid="mt-row"]')].find((x) => x.textContent.includes('Group C')).querySelector('[data-testid="mt-start"]').textContent.trim()));
    await T('mt-open', ROW('Group A')).click(); const parts = await T('mt-part', ROW('Group A')).allInnerTexts(); must(parts.length >= 1, 'no part'); const mins = (s) => { const m = /(\d+):(\d\d)/.exec(s); return Number(m[1]) * 60 + Number(m[2]); };
    eq(parts.map(mins).reduce((a, b) => a + b, 0), mins(await T('mt-used', ROW('Group A')).innerText()), 'the parts add up to the row'); await shot('my-time-row-open.png');
  });
  await step('04 a limit edit; a small limit that is passed', async () => { await editLimit('Group A', '1m'); await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="mt-row"]')].find((x) => x.textContent.includes('Group A')).querySelector('[data-testid="mt-limit"]').value === '0:01'); await page.waitForFunction(() => /Over/.test([...document.querySelectorAll('[data-testid="mt-row"]')].find((x) => x.textContent.includes('Group A')).querySelector('[data-testid="mt-state"]').textContent), null, { timeout: 30000 }); });
  await step('05 a refusal: the limits add up to over 24 h, the old value comes back', async () => { await editLimit('Group B', '23'); await T('mt-alert', ROW('Group B')).waitFor(); must(/24 h/.test(await T('mt-alert', ROW('Group B')).innerText()), 'the sentence'); eq(await T('mt-limit', ROW('Group B')).inputValue(), '2:00', 'the old value'); });
  await step('06 the bar shows on the Board tab and closes', async () => { await page.click('#deskTab'); await page.waitForURL(/\/board/); await page.waitForSelector('#mtBar:not([hidden])', { timeout: 30000 }); must((await T('mt-bar-item').first().innerText()).includes('Group A'), 'the bar names the group'); await shot('my-time-bar-on-board.png'); await T('mt-bar-close').first().click(); await page.waitForSelector('#mtBar', { state: 'hidden' }); });
  await step('07 "I am" another person: no tab, no bar, no request to /api/my-time*', async () => {
    const opts = await page.locator('#me option').evaluateAll((o) => o.map((x) => x.value)); const other = opts.find((x) => x !== 'owner1');
    if (other) { const from = asked.length; await page.selectOption('#me', other); await wait(1500); must(!(await tabShown(page)), 'the tab is still there'); must(!(await page.locator('#mtBar').isVisible()), 'the bar is still there'); eq(asked.slice(from).filter((p) => p.startsWith('/api/my-time')), [], 'requests after the change'); await page.selectOption('#me', 'owner1'); await page.waitForSelector('#mtTab:not([hidden])'); return; }
    // this desk lists one person in the I am box here: the same change through the kept name and a new load
    const c = await context(undefined, 'owner2'); const p = watch(await c.newPage()); const from = asked.length; await p.goto(`${on.url}/board`); await p.waitForSelector('header'); await wait(2000); eq(await p.locator('#me').inputValue(), 'owner2', 'the I am box says owner2'); must(!(await tabShown(p)), 'the tab shows for owner2'); must(!(await p.locator('#mtBar').isVisible()), 'the bar shows for owner2'); eq(asked.slice(from).filter((x) => x.startsWith('/api/my-time')), [], 'requests of owner2'); await c.close();
  });
  await step('08 dark and light', async () => { await page.click('#mtTab'); await page.waitForURL(/\/my-time$/); await T('mt-planned').waitFor(); await topTheme(page, 'dark'); await shot('my-time-dark.png'); await topTheme(page, 'light'); await page.waitForFunction(() => document.documentElement.dataset.theme === 'light'); await shot('my-time-light.png'); await topTheme(page, 'dark'); });
  await step('09 header pin at 1366x768 and 1920x1080, tab shown and hidden', async () => {
    const seen = {}; for (const [w, h] of [[1920, 1080], [1366, 768]]) for (const user of ['owner1', 'owner2']) { const c = await context({ width: w, height: h }, user); const p = watch(await c.newPage()); await p.goto(`${on.url}/board`); await p.waitForSelector('header'); await wait(1200);
      const box = await p.evaluate(() => { const r = (s) => { const b = document.querySelector(s)?.getBoundingClientRect(); return b && { l: b.left, t: b.top, r: b.right, b: b.bottom }; }; return { header: r('header'), me: r('#me'), nt: r('#newBtn'), w: innerWidth, h: innerHeight }; });
      for (const k of ['me', 'nt']) must(box[k] && box[k].l >= 0 && box[k].r <= box.w && box[k].t >= 0 && box[k].b <= box.h, `${user} ${w}: ${k} is not inside the window ${JSON.stringify(box[k])}`); must(box.header.b - box.header.t < 2 * (box.nt.b - box.nt.t), `${user} ${w}: the header holds more than one row`); seen[`${w}-${user}`] = Math.round(box.header.b - box.header.t); eq(await tabShown(p), user === 'owner1', `${user}: the tab is ${user === 'owner1' ? 'shown' : 'hidden'}`);
      if (w === 1366 && user === 'owner1') { await p.click('#mtTab'); await p.waitForSelector('[data-testid="mt-planned"]'); await p.setViewportSize({ width: 1920, height: 1080 }); await shot('my-time-1366.png', p); await p.setViewportSize({ width: 1366, height: 768 }); } await c.close(); }
    eq(seen['1920-owner1'], seen['1920-owner2'], 'header height at 1920, tab shown and hidden'); eq(seen['1366-owner1'], seen['1366-owner2'], 'header height at 1366, tab shown and hidden');
  });
  await step('10 the work area: the first table row starts under 15 % of 1080', async () => { await page.setViewportSize({ width: 1920, height: 1080 }); await page.click('#mtTab'); await T('mt-row').first().waitFor(); const top = await T('mt-row').first().evaluate((n) => n.getBoundingClientRect().top); must(top < 162, `the first row starts at ${Math.round(top)} px, limit 162`); });
  await step('11 no console error, no other host', async () => { eq(errors.slice(0, 4), [], 'console'); eq(outside.slice(0, 3), [], 'other hosts'); });
  await step('12 a desk with myTime off: no request, no error, a header of the same height', async () => {
    const before = errors.length; const c = await context(); const p = watch(await c.newPage()); const from = asked.length; await p.goto(`${off.url}/board`); await p.waitForSelector('header'); await wait(2500); await p.goto(`${off.url}/my-time`); await wait(1200);
    eq(asked.slice(from).filter((x) => x.startsWith('/api/my-time')), [], 'requests to /api/my-time'); must(!(await p.locator('#mtTab').isVisible()), 'the tab shows when off'); eq(errors.slice(before), [], 'console errors when off'); eq(new URL(p.url()).pathname, '/board', 'the address falls to the Board');
    const offHeight = await heightOf(p); const onHeight = await heightOf(page); eq(onHeight, offHeight, 'header height, on against off'); must(!existsSync(join(off.scratch, 'my-time.sqlite')), 'no file when off');
  });
  await step('13 a past day is only read, and today has its controls again', async () => {
    await page.click('#mtTab'); await T('mt-row').first().waitFor(); if (await T('mt-week').isHidden()) await T('mt-week-btn').click(); await T('mt-week-day').nth(4).click(); await T('mt-today').waitFor();
    for (const id of ['mt-limit', 'mt-start', 'mt-add', 'mt-put', 'mt-rename', 'mt-delete-group', 'mt-member-name', 'mt-member-x', 'mt-new-group', 'mt-settings-btn', 'mt-settings']) eq(await page.locator(`[data-testid="${id}"]:visible`).count(), 0, `${id} on a past day`); await shot('my-time-past-day.png');
    await T('mt-today').click(); await T('mt-new-group').waitFor(); await page.locator('[data-testid="mt-limit"]:visible').first().waitFor(); eq(await page.locator('[data-testid="mt-limit-text"]:visible').count(), 0, 'the text of a limit on today');
  });
  await step('14 a plain driven browser sends no beat; one that says it is a person does', async () => {
    const beats = async (person) => { const c = await context(undefined, 'owner1', 'dark', person), p = await c.newPage(); let n = 0; p.on('request', (r) => { if (new URL(r.url()).pathname === '/api/my-time/beat') n++; }); await p.goto(`${on.url}/board`); await p.waitForSelector('#mtTab:not([hidden])'); eq(await p.evaluate(() => navigator.webdriver), !person, 'navigator.webdriver'); await p.bringToFront(); for (let i = 0; i < 80 && !(person && n); i++) { await p.mouse.move(300 + i, 400); await wait(500); } await c.close(); return n; };
    must(await beats(true) >= 1, 'a person sends a beat'); eq(await beats(false), 0, 'beats of a plain driven browser');
  });
  await step('15 a focus file and a page slot: the marks, "Focus", "Our page" and the note of a machine with no data', async () => {
    const now = Date.now(), inbox = join(on.scratch, 'inbox'), secs = Math.floor(now / 1000), note = { windows: 40, titled: 40, lastWindow: secs - 5, lastAway: secs - 5 };
    writeFileSync(join(inbox, 'mac.focus'), JSON.stringify({ machine: 'mac', source: 'mac-focus', at: now, hours: 48, note, spans: [{ group: 'Group B', start: secs - 20 * 60, seconds: 10 * 60 }, { group: 'Side work', start: secs - 8 * 60, seconds: 3 * 60 }] }));
    writeFileSync(join(inbox, 'mac2.focus'), JSON.stringify({ machine: 'mac2', source: 'mac-focus', at: now, hours: 48, note: { windows: 0, titled: 0, lastWindow: null, lastAway: null }, spans: [] }));
    const made = await fetch(`${on.url}/api/tickets`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-desk-user': 'owner1' }, body: JSON.stringify({ version: 'R1', category: 'Desk', feature: 'Board', name: 'A made-up ticket', ownerWords: 'made up' }) });
    eq((await made.json()).key, 'T-0001', `the ticket of the slots (${made.status})`);
    const slot = Math.floor((now - 4 * 60000) / 300000), sentSlot = await fetch(`${on.url}/api/my-time/slots`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-desk-user': 'owner1' }, body: JSON.stringify({ ticket: 'T-0001', slots: [[slot, 6]] }) });
    eq(sentSlot.status, 200, 'the slot call'); eq((await sentSlot.json()).added, 1, 'the slot is kept');
    await page.click('#mtTab'); await T('mt-focus').first().waitFor({ timeout: 30000 }); must(/mac2 focus: no data since \d\d:\d\d/.test(await T('mt-focus').first().innerText()), 'the note of mac2');
    const rowB = ROW('Group B'); await rowB.waitFor(); if ((await T('mt-open', rowB).getAttribute('aria-expanded')) !== 'true') await T('mt-open', rowB).click();
    const mac = T('mt-part', rowB).filter({ hasText: 'Focus' }); await mac.first().waitFor({ timeout: 30000 }); must((await mac.first().innerText()).includes('1 stretch'), 'one stretch'); eq(await T('mt-src', mac.first()).getAttribute('data-src'), 'focus', 'the mark of a focus part');
    const other = ROW('Other'); await other.waitFor(); if ((await T('mt-open', other).getAttribute('aria-expanded')) !== 'true') await T('mt-open', other).click();
    const ourpage = T('mt-part', other).filter({ hasText: 'Our page' }); await ourpage.first().waitFor({ timeout: 30000 }); must((await ourpage.first().innerText()).includes('T-0001') && (await ourpage.first().innerText()).includes('1 slot'), 'the slot line'); eq(await T('mt-src', ourpage.first()).getAttribute('data-src'), 'page', 'the mark of a slot');
    await T('mt-focus-name').first().waitFor(); must((await T('mt-focus-name').first().innerText()).includes('no group named Side work'), 'the name that fits no group');
    await page.setViewportSize({ width: 1920, height: 1080 }); await shot('my-time-focus.png');
  });
} finally { await browser?.close().catch(() => {}); for (const d of desks) await d.stop().catch(() => {}); }
console.log(`steps passed: ${passed} of ${N}`); process.exit(passed === N && total === N ? 0 : 1);
