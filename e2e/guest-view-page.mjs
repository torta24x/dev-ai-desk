// GVW pictures [sev:high] Dev Desk T-0256: what a guest and an owner see on the pages, in a real browser at 1920x1080, on the marked scratch desk of the tests.
// Delta 2026-12-29 (T-0333, class b): Threads is off unless the config says tabs: {threads: true}; the three desks of this script now say so. What the steps check is unchanged.
// Lead (not owner words): "a guest gets nothing of private projects and no folder path, command or machine address, in any answer."
// 01 to 04 board, ticket panel, activity (Threads) and flow of a guest on the public address: signed in by typing, no mark in the page, the open project is there.
// 05 the page of a guest: no error, no answer of 500, no private read; a guest with no open session reads one line, not a table of nothing.
// 06 to 09 the owner's four pages read word for word as on the base (times aside). 10 a view user (sign-in on) at the local address: the same four pages, no mark, no New button.
// Pictures: <page>-guest-before-after.png (left "Before <base sha>", right "After <head sha>", both as a guest) and <page>-owner-before-after.png, 1920 wide.
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_OLD (the base version, unpacked: src, public) with DESK_E2E_OLD_SHA, DESK_E2E_HEAD and DESK_E2E_BRANCH
//   (read from git when not set), DESK_E2E_OUT (default docs/before-after/<branch>). Free ports of 127.0.0.1. Exit 1 on a failed step, 2 when it cannot start.
// Nothing is written into the store after the seed of the fixture. Not run by its writer (no browser for writers): the lead runs it.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { OPEN_WORDS, PASS, ROOT, found, guestDesk } from '../test/fixtures/guest-desk.mjs';

const E = process.env; const stop = (why) => { console.log(why); process.exit(2); };
if (!E.PLAYWRIGHT_DIR) stop('PLAYWRIGHT_DIR is not set: the folder that holds @playwright/test');
const { chromium } = createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test');
const git = (...a) => { try { return execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const OLD = E.DESK_E2E_OLD, OLD_SHA = (E.DESK_E2E_OLD_SHA ?? '').slice(0, 7), HEAD = (E.DESK_E2E_HEAD || git('rev-parse', 'HEAD')).slice(0, 7), BRANCH = E.DESK_E2E_BRANCH || git('rev-parse', '--abbrev-ref', 'HEAD');
if (!OLD || !existsSync(join(OLD, 'src/server.mjs')) || !existsSync(join(OLD, 'public/index.html')) || !OLD_SHA || !HEAD) stop('DESK_E2E_OLD must be the base version of the desk, unpacked, with DESK_E2E_OLD_SHA');
if (!E.DESK_E2E_OUT && (!BRANCH || BRANCH === 'HEAD')) stop('DESK_E2E_BRANCH or DESK_E2E_OUT is needed: no branch is checked out');
const OUT = E.DESK_E2E_OUT || join(ROOT, 'docs/before-after', ...BRANCH.split('/')); mkdirSync(OUT, { recursive: true });
const SIZE = { width: 1920, height: 1080 }, PAGES = ['board', 'ticket', 'activity', 'flow'], WANT = 10; let passed = 0, total = 0;
const TABS = { tabs: { threads: true } }; const must = (ok, why) => { if (!ok) throw new Error(why); };
const ends = [], t = { after: (fn) => ends.unshift(fn) }; // the fixture asks for a test only to clean up after itself
const browser = await chromium.launch(); const errors = [], bad = [], outside = [];
const step = async (what, fn) => { total++; try { await fn(); passed++; console.log(`ok   ${what}`); } catch (e) { console.log(`FAIL ${what}: ${String(e.message).split('\n').slice(0, 3).join(' ').slice(0, 700)}`); } };

// A person signs in by typing, then opens each of the four pages by pressing. -> { board: { png, text }, ... }
async function walk(base, who, side) {
  const ctx = await browser.newContext({ viewport: SIZE, reducedMotion: 'reduce' }); ctx.setDefaultTimeout(30000); await ctx.addInitScript(() => { try { localStorage.clear(); } catch { /* none */ } });
  // the two web fonts of the page are stopped and not counted; any other address outside is a fault
  await ctx.route((u) => u.hostname !== '127.0.0.1' && u.protocol.startsWith('http'), (r) => { const u = new URL(r.request().url()); if (!/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) outside.push(`${side} ${u.href}`); return r.abort(); });
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(`${side}: ${e.message}`)); page.on('response', (r) => { if (r.status() >= 500) bad.push(`${side}: ${r.status()} ${new URL(r.url()).pathname}`); });
  const out = {}; const keep = async (name) => { await page.mouse.move(960, 4); await page.waitForTimeout(700); out[name] = { png: await page.screenshot(), text: await page.evaluate(() => document.body.innerText), html: await page.content() }; };
  try {
    await page.goto(`${base}/login`, { waitUntil: 'load' }); await page.fill('#u', who); await page.fill('#p', PASS(who)); await page.click('#b'); await page.waitForURL((u) => u.pathname === '/');
    const card = page.locator('#board .card', { hasText: OPEN_WORDS }).first(); await card.waitFor(); await keep('board');
    out.newButton = await page.evaluate(() => { const n = document.getElementById('newBtn'); return Boolean(n) && n.checkVisibility(); });
    await card.click(); const prompt = page.locator('summary').filter({ hasText: /^\s*prompt\b/i, visible: true }).first(); await prompt.click(); await page.waitForFunction((w) => document.body.innerText.includes(w), `Build ${OPEN_WORDS}`); await keep('ticket'); // the prompt is folded until it is pressed
    await page.goto(`${base}/`, { waitUntil: 'load' }); await card.waitFor(); await page.click('#actBtn'); await page.locator('#dlg[open] .sessions').waitFor(); await page.waitForTimeout(500); await keep('activity');
    await page.goto(`${base}/`, { waitUntil: 'load' }); await card.waitFor(); await Promise.all([page.waitForResponse((r) => new URL(r.url()).pathname === '/api/flow'), page.click('#flowTab')]); await page.waitForTimeout(1500); await keep('flow');
  } catch (e) { const at = join(OUT, 'stopped-here.png'); mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: at }).catch(() => {}); throw new Error(`${side}, after ${Object.keys(out).join(', ') || 'nothing'} (${at}): ${e.message}`);
  } finally { await ctx.close(); }
  return out;
}
const OPENS = { board: OPEN_WORDS, ticket: `Build ${OPEN_WORDS}`, activity: 'zzlamp', flow: 'T-0001' }; // what must still be on each page
const noTimes = (s) => s.replace(/\d{1,2}:\d\d(:\d\d)?( ?[AP]M)?/gi, '<time>').replace(/\b(\d+ ?(ms|s|sec|min|m|h|d)( ago)?|just now)\b/gi, '<ago>').replace(/\s+/g, ' ').trim();
async function pair(file, left, right) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 586 } }); const p = await ctx.newPage(); const half = (label, png) => `<figure><figcaption>${label}</figcaption><img src="data:image/png;base64,${png.toString('base64')}"></figure>`;
  await p.setContent(`<style>body{margin:0;background:#fff;font:600 18px 'IBM Plex Sans',system-ui,sans-serif;color:#111;display:flex}figure{margin:0;width:960px;box-sizing:border-box}figcaption{height:46px;line-height:46px;padding:0 16px;box-sizing:border-box}img{width:100%;display:block}figure+figure{border-left:1px solid #ccd}</style>${half(`Before ${OLD_SHA}`, left)}${half(`After ${HEAD}`, right)}`);
  await p.screenshot({ path: join(OUT, file) }); await ctx.close();
}

try {
  const before = await guestDesk(t, { root: OLD, over: TABS }), after = await guestDesk(t, { over: TABS }), at = (d, door = 'public') => `http://127.0.0.1:${d.port[door]}`;
  const guest = { before: await walk(at(before), 'viewer1', 'guest before').catch((e) => stop(`the base desk could not be walked: ${e.message}`)), after: await walk(at(after), 'viewer1', 'guest after').catch((e) => ({ fault: e.message })) };
  for (const [i, name] of PAGES.entries()) await step(`0${i + 1} ${name} of a guest: no mark, the open project is there`, async () => {
    must(guest.after[name], `not reached: ${guest.after.fault}`); await pair(`${name}-guest-before-after.png`, guest.before[name].png, guest.after[name].png);
    const was = found(guest.before[name].html), now = found(guest.after[name].html); must(now.length === 0, `the page holds ${now.slice(0, 8).join(', ')}`); must(guest.after[name].text.includes(OPENS[name]), `"${OPENS[name]}" is not on the page`); must(was.length > 0, 'the base showed no mark either: this page proves nothing');
  });
  await step('05 the pages of a guest: no error, no 500, nothing outside', async () => { for (const [what, list] of Object.entries({ errors, bad, outside })) { const own = list.filter((x) => !x.startsWith('guest before')); must(own.length === 0, `${what}: ${own.slice(0, 4).join('; ')}`); } must(!/No sessions yet/.test(guest.after.activity?.text ?? 'No sessions yet'), 'a guest reads "No sessions yet"'); });
  const owner = { before: await walk(at(before), 'owner1', 'owner before'), after: await walk(at(after), 'owner1', 'owner after').catch((e) => ({ fault: e.message })) };
  for (const [i, name] of PAGES.entries()) await step(`0${i + 6} ${name} of the owner: as before`, async () => {
    must(owner.after[name], `not reached: ${owner.after.fault}`); await pair(`${name}-owner-before-after.png`, owner.before[name].png, owner.after[name].png);
    const [a, b] = [noTimes(owner.before[name].text), noTimes(owner.after[name].text)]; let k = 0; while (k < a.length && a[k] === b[k]) k++; must(a === b, `differs at "${a.slice(Math.max(0, k - 40), k + 60)}" / "${b.slice(Math.max(0, k - 40), k + 60)}"`); must(found(owner.after[name].html).length > 0, 'the owner lost the private things');
  });
  await step('10 a view user at the local address, sign-in on: no mark on the four pages, no New button', async () => {
    const d = await guestDesk(t, { signIn: true, over: TABS }); const view = await walk(at(d, 'local'), 'viewer1', 'view user'); for (const name of PAGES) { const now = found(view[name].html); must(now.length === 0, `${name} holds ${now.slice(0, 8).join(', ')}`); must(view[name].text.includes(OPENS[name]), `"${OPENS[name]}" is not on ${name}`); }
    must(view.newButton === false, 'the New button is shown to a view user'); must(![...errors, ...bad, ...outside].some((x) => x.startsWith('view user')), [...errors, ...bad, ...outside].join('; '));
  });
} catch (e) { console.log(`FAIL the run stopped: ${e.stack}`); passed = -1; } finally {
  await browser.close().catch(() => {}); for (const fn of ends) try { await fn(); } catch { /* gone */ }
  console.log(`steps passed: ${passed} of ${total} (want ${WANT}); pictures in ${OUT}`); process.exit(passed === total && total === WANT ? 0 : 1);
}
