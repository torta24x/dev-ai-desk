// SGN-T15 [sev:high] Dev Desk T-0269: the sign-in in a real browser at 1920x1080, on a scratch desk (own HOME, folder and ports) with made-up people.
// Owner words (25 Dec, verbatim): "the public one, and the private one both need to have a login detail when logged in then only then the person is
// allowed to press the prompt. Also there will be two different kind of user. One is a view user who cannot make any change"
// 01 no admin passcode yet: the local address goes to the sign-in page, with the set-up note (set-up-note.png).
// 02 the owner sets a passcode in the shell, no restart: the note is gone (sign-in-local.png); a wrong passcode says so and stays on the page.
// 03 the owner signs in by typing: the board, every tab, Sign out, no "I am" picker; the working area starts in the top 15 percent (admin.png).
// 04 a view user signs in: no New button, no flow switch, no private tab; the page sends no private read and no change (view-user.png).
// 05 a view user's press that is not hidden is refused by the desk: the store is as before.
// 06 Sign out goes back to the sign-in page; the board is closed again. 07 the public address: its own sign-in; the local session is nobody there.
// 08 (with DESK_E2E_OLD) one picture 1920 wide: left "Before <base sha>" (the picker, no sign-in), right "After <head sha>" (sign-in-before-after.png).
// 09 the old and the new way of "who is the caller" as one flowchart picture (who-is-the-caller.png); with DESK_E2E_T10 (the output of SGN-T10) its result (sgn-t10-result.png).
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SHOTS (default <worktree>/.playwright-mcp), DESK_E2E_OLD (the base version, unpacked) with
//   DESK_E2E_OLD_SHA, DESK_E2E_HEAD (read from git when not set), DESK_E2E_T10. Ports are free ones of 127.0.0.1, never 4780 or 4800. Exit 1 on a failed step, 2 when it cannot start.
// Not run by its writer (no browser for writers): the lead runs it.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, startDesk } from '../test/sgn-t9-kept.mjs';
import { PASS } from '../test/fixtures/signin-desk.mjs';

const E = process.env; const stop = (why) => { console.log(why); process.exit(2); };
if (!E.PLAYWRIGHT_DIR) stop('PLAYWRIGHT_DIR is not set: the folder that holds @playwright/test');
const { chromium } = createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test');
const git1 = (...a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const OLD = E.DESK_E2E_OLD ?? null, OLD_SHA = (E.DESK_E2E_OLD_SHA ?? '').slice(0, 7), HEAD = (E.DESK_E2E_HEAD || git1('rev-parse', 'HEAD')).slice(0, 7);
if (OLD && (!existsSync(join(OLD, 'src/server.mjs')) || !OLD_SHA || !HEAD)) stop('DESK_E2E_OLD must be the base version of the desk, unpacked, with DESK_E2E_OLD_SHA');
const SHOTS = E.DESK_E2E_SHOTS ?? join(ROOT, '.playwright-mcp'); mkdirSync(SHOTS, { recursive: true });
const SIZE = { width: 1920, height: 1080 }; const want = 7 + (OLD ? 1 : 0) + 1; let passed = 0, total = 0;
const must = (ok, why) => { if (!ok) throw new Error(why); };
const PRIVATE = /^\/api\/(prompts|docs|chat|accounts|handover|usage|system\/usage|auto-move|people)([/?]|$)/, TABS = ['accBtn', 'docsTab', 'promptTab', 'usageTab'];

const desk = await startDesk({ signIn: { enabled: true }, people: [], config: { title: 'Scratch Desk' } }); const browser = await chromium.launch();
const local = `http://127.0.0.1:${desk.L}`, open = `http://127.0.0.1:${desk.P}`; const errors = [], outside = [];
const ctx = await browser.newContext({ viewport: SIZE }); ctx.setDefaultTimeout(8000);
// the page's two web fonts are stopped and not counted, as in the other e2e files; any other address outside is a fault
await ctx.route((u) => u.hostname !== '127.0.0.1' && u.protocol.startsWith('http'), (r) => { const u = new URL(r.request().url()); if (!/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) outside.push(u.href); return r.abort(); });
const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
const asked = []; page.on('request', (r) => { const u = new URL(r.url()); asked.push({ method: r.method(), path: u.pathname, port: Number(u.port) }); });
const shot = async (file, p = page) => { await p.mouse.move(960, 4); await p.waitForTimeout(250); await p.screenshot({ path: join(SHOTS, file) }); };
const shown = (id, p = page) => p.evaluate((i) => { const n = document.getElementById(i); return Boolean(n) && n.checkVisibility(); }, id);
const signIn = async (base, user, passcode = PASS(user), p = page) => { await p.goto(`${base}/login`, { waitUntil: 'load' }); await p.fill('#u', user); await p.fill('#p', passcode); await p.click('#b'); };
const board = async (p = page) => { await p.waitForURL((u) => u.pathname === '/', { timeout: 8000 }); await p.waitForSelector('#newBtn', { state: 'attached' }); await p.waitForTimeout(800); };
const tickets = async () => (await (await fetch(`${local}/api/board`, { headers: { cookie: (await ctx.cookies(local)).map((c) => `${c.name}=${c.value}`).join('; ') } })).json()).tickets;
const step = async (what, fn) => { total++; try { await fn(); passed++; console.log(`ok   ${what}`); } catch (e) { console.log(`FAIL ${what}: ${String(e.message).split('\n').slice(0, 2).join(' ').slice(0, 600)}`); await page.screenshot({ path: join(SHOTS, `sgn-fail-${what.slice(0, 2)}.png`) }).catch(() => {}); } };

try {
  await step('01 no admin passcode: the sign-in page with the set-up note', async () => {
    await page.goto(`${local}/`, { waitUntil: 'load' }); must(new URL(page.url()).pathname === '/login', `the board is open without a sign-in: ${page.url()}`);
    const note = await page.locator('.note.on[role="status"]').innerText(); must(/No admin passcode is set/.test(note) && /node src\/passcode\.mjs/.test(note) && !/owner1|viewer1/.test(note), `the note: ${note}`);
    must(/Scratch Desk/.test(await page.title()), `title: ${await page.title()}`);
    await shot('set-up-note.png');
  });
  await step('02 a passcode set in the shell, no restart: the note is gone; a wrong passcode stays on the page', async () => {
    await desk.passcode('owner1'); await desk.passcode('viewer1');
    await page.goto(`${local}/login`, { waitUntil: 'load' }); must(await page.locator('.note.on[role="status"]').count() === 0, 'the set-up note is still there');
    must(/one second/.test(await page.locator('footer').innerText()) && /7 days/.test(await page.locator('footer').innerText()), 'the footer of the local door');
    await shot('sign-in-local.png');
    await signIn(local, 'owner1', 'not the made up words'); await page.waitForFunction(() => document.getElementById('e')?.textContent.trim().length > 0);
    must(new URL(page.url()).pathname === '/login', 'a wrong passcode left the sign-in page'); must((await ctx.cookies(local)).every((c) => !c.name.startsWith('desk_local')), 'a wrong passcode set a cookie');
  });
  await step('03 the owner signs in: every tab, Sign out, no picker; the working area starts in the top 15 percent', async () => {
    await signIn(local, 'owner1'); await board();
    const c = (await ctx.cookies(local)).find((x) => /^desk_local_\d+$/.test(x.name)); must(c && c.httpOnly && c.sameSite === 'Strict' && c.path === '/', `the cookie: ${JSON.stringify(c && { ...c, value: '' })}`);
    must(await shown('outBtn'), 'no Sign out'); must(!(await shown('me')), 'the "I am" picker is shown'); must(await shown('newBtn'), 'no New button for the admin');
    for (const id of TABS) must(await page.evaluate((i) => { const n = document.getElementById(i); return Boolean(n) && getComputedStyle(n).display !== 'none'; }, id) || await page.evaluate((i) => document.getElementById(i)?.hidden === true, id), `${id} is hidden by the view rule for an admin`);
    must(await page.evaluate(() => document.documentElement.getAttribute('data-viewer')) === null, 'the admin page carries the view mark');
    const top = await page.evaluate(() => { const n = [...document.querySelectorAll('main, #board, .board')].find((x) => x.checkVisibility()); return n ? n.getBoundingClientRect().top : null; });
    must(top !== null && top <= 1080 * 0.15, `the working area starts at ${top} px of 1080`);
    await shot('admin.png');
  });
  await step('06 Sign out: back to the sign-in page, the board is closed again', async () => {
    await page.click('#outBtn'); await page.waitForURL((u) => u.pathname === '/login');
    await page.goto(`${local}/`, { waitUntil: 'load' }); must(new URL(page.url()).pathname === '/login', 'the board is open after Sign out');
    must((await page.request.get(`${local}/api/board`)).status() === 401, 'the board answers after Sign out');
  });
  await step('04 a view user: no New, no flow switch, no private tab; the page sends no private read and no change', async () => {
    asked.length = 0; await signIn(local, 'viewer1'); await board(); await page.waitForTimeout(2500);
    must(await page.evaluate(() => document.documentElement.getAttribute('data-viewer')) === 'view', 'no view mark on the page');
    for (const id of ['newBtn', 'flowSw', 'accBtn', 'docsTab', 'promptTab', 'hoTab', 'usageTab', 'me']) must(!(await shown(id)), `${id} is shown to a view user`);
    must(await shown('outBtn'), 'no Sign out for the view user');
    const after = asked.filter((r) => r.path !== '/login'); const bad = after.filter((r) => PRIVATE.test(r.path) || (r.method !== 'GET' && r.path !== '/login'));
    must(bad.length === 0, `the page of a view user sent: ${bad.map((r) => `${r.method} ${r.path}`).join(', ')}`); must(after.some((r) => r.path === '/viewer.js'), 'viewer.js was not loaded');
    must(errors.length === 0, `page errors: ${errors.join('; ')}`);
    await shot('view-user.png');
  });
  await step('05 a press of a view user is refused by the desk: nothing changed', async () => {
    const before = JSON.stringify(await tickets());
    const r = await page.evaluate(async () => { const a = await fetch('/api/tickets', { method: 'POST', headers: { 'content-type': 'application/json', 'x-desk-user': 'owner1' }, body: '{"name":"zz"}' }); return [a.status, (await a.json()).error]; });
    must(r[0] === 403 && r[1] === 'view_only', `the desk answered ${r}`); must(JSON.stringify(await tickets()) === before, 'the store changed');
  });
  await step('07 the public address has its own sign-in; the local session is nobody there', async () => {
    await page.goto(`${open}/`, { waitUntil: 'load' }); must(new URL(page.url()).pathname === '/login', 'the local session opened the public address');
    await signIn(open, 'owner1'); await board(); must(await shown('outBtn'), 'no Sign out on the public address');
    const names = (await ctx.cookies()).map((c) => c.name).sort(); must(names.some((n) => /^desk_local_\d+$/.test(n)) && names.includes('desk_session'), `cookies: ${names}`);
    await page.goto(`${local}/`, { waitUntil: 'load' }); await board(); must(await page.evaluate(() => document.documentElement.getAttribute('data-viewer')) === 'view', 'the local page is no longer the view user\'s: the public sign-in took its place');
    must(outside.length === 0, `the page asked outside 127.0.0.1: ${outside.slice(0, 3)}`);
  });
  if (OLD) await step('08 before and after in one picture, 1920 wide', async () => {
    const old = await startDesk({ root: OLD, people: [], config: { title: 'Scratch Desk' } }); // the same title on both halves
    try {
      const c2 = await browser.newContext({ viewport: SIZE }); await c2.addInitScript(() => { try { localStorage.removeItem('desk-user'); } catch { /* none */ } }); const p2 = await c2.newPage();
      await p2.goto(`http://127.0.0.1:${old.L}/`, { waitUntil: 'load' }); await p2.waitForTimeout(1500); const left = (await p2.screenshot()).toString('base64'); await c2.close();
      const c3 = await browser.newContext({ viewport: SIZE }); const p3 = await c3.newPage(); await p3.goto(`${local}/`, { waitUntil: 'load' }); await p3.waitForTimeout(500); const right = (await p3.screenshot()).toString('base64');
      const half = (label, data) => `<figure><figcaption>${label}</figcaption><img src="data:image/png;base64,${data}"></figure>`;
      await p3.setContent(`<style>body{margin:0;background:#fff;font:600 18px 'IBM Plex Sans',system-ui,sans-serif;color:#111;display:flex}figure{margin:0;width:960px}figcaption{padding:12px 16px;border-bottom:1px solid #ccd}img{width:960px;display:block}figure+figure{border-left:1px solid #ccd;box-sizing:border-box}</style>${half(`Before ${OLD_SHA}`, left)}${half(`After ${HEAD}`, right)}`);
      await p3.setViewportSize({ width: 1920, height: 586 }); await p3.screenshot({ path: join(SHOTS, 'sign-in-before-after.png') }); await c3.close();
    } finally { await old.stop(); }
  });
  await step('09 the old and the new way of "who is the caller", and the result of SGN-T10', async () => {
    const box = (t, k = '') => `<div class="b ${k}">${t}</div>`, arrow = '<div class="a">&darr;</div>';
    const flow = (title, items) => `<section><h2>${title}</h2>${items.map((i) => (Array.isArray(i) ? box(...i) : box(i))).join(arrow)}</section>`;
    const p = await ctx.newPage(); await p.setViewportSize({ width: 1920, height: 900 });
    await p.setContent(`<style>body{margin:0;padding:32px;background:#fff;font:14px 'IBM Plex Sans',system-ui,sans-serif;color:#111;display:flex;gap:48px}section{flex:1}h2{font-size:18px;margin:0 0 16px}
      .b{border:1px solid #9ab;border-radius:6px;padding:12px 16px;background:#f6f8fa}.b.no{border-color:#c33;background:#fdeeee}.b.ok{border-color:#2a7;background:#eefaf3}.a{text-align:center;color:#678;padding:4px}</style>
      ${flow(`Before ${OLD_SHA || 'the base'}: who is the caller`, ['A request comes to the desk', 'Local address: the name in the header x-desk-user is believed (or ?user= for a CI download)', ['Any program or page on this machine can write that name', 'no'], 'Public address: a session cookie after the passcode', 'Each route asks: is this name an owner, a person, an agent?'])}
      ${flow(`After ${HEAD}: who is the caller (signIn.enabled true)`, ['A request comes to the desk', 'Health, the sign-in page, sign-in and sign-out answer by themselves', 'A Bearer token from this machine = an agent (never an owner\'s name)', 'Else the session cookie of this address = a person: owner = admin, other = view', ['Nobody: 401 for the API, the sign-in page for a page. The header and ?user= are not read', 'no'], 'The rule of the route for this kind: view changes nothing and reads no private item; a change from another page is refused', ['Then the route\'s own checks, as before', 'ok']])}`);
    await p.screenshot({ path: join(SHOTS, 'who-is-the-caller.png') });
    if (E.DESK_E2E_T10 && existsSync(E.DESK_E2E_T10)) {
      const lines = readFileSync(E.DESK_E2E_T10, 'utf8').split('\n').filter((l) => /^\s*(ok|not ok) |^# (tests|pass|fail)/.test(l)).map((l) => l.replace(/[<&]/g, (c) => (c === '<' ? '&lt;' : '&amp;')));
      await p.setContent(`<style>body{margin:0;padding:32px;background:#fff;font:14px/1.6 'IBM Plex Mono',monospace;color:#111}h2{font:600 18px 'IBM Plex Sans',system-ui,sans-serif}</style><h2>SGN-T10: every change on both addresses, ${HEAD}</h2><pre>${lines.join('\n')}</pre>`);
      await p.screenshot({ path: join(SHOTS, 'sgn-t10-result.png') });
    }
    await p.close();
  });
} finally {
  await browser.close().catch(() => {}); const out = desk.out(); await desk.stop();
  if (/Error:|SyntaxError/.test(out)) { console.log(`the desk logged a fault:\n${out.slice(-600)}`); passed = -1; }
  console.log(`steps passed: ${passed} of ${total} (want ${want}); shots in ${SHOTS}`); process.exit(passed === total && total === want ? 0 : 1);
}
