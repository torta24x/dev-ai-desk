// TOP-E2 e2e [sev:high] Dev Desk T-0449 slice 2: the "I am" picker in a real browser, presses only (no call to the desk that the page does not make itself).
// Owner words (2027-01-02, verbatim): "I am (name). So as of now, we can remove that. We don't have to have that feature."
// Acceptance 1: "One-person desk ... no 'I am' in the bar at any moment (no flash); every ask after the swap carries the owner." 2: "Two owners: the picker stands at the right of the bar ... a pick is kept."
// Acceptance 6: "Bar at 1920, 1366 ... on a one-person desk: still one line (1920, 1366)."
// 01 one-person desk, kept name = an agent name: no "I am" at any frame from first paint, #me = owner, bar one line at 1920 and 1366, every board ask after the first carries the owner.
// 02 two-owner desk: the picker is at the right of the bar; a pick of the second owner is kept over a reload.
// Own file beside e2e/top-bar.mjs (slice 1) so that both can change in the same round. Run: PLAYWRIGHT_DIR=<folder that holds @playwright/test> node e2e/top-bar-who.mjs
// Env: DESK_E2E_SHOTS (default <worktree>/.playwright-mcp). Shots (1920): top-bar-who-01-one-person.png, top-bar-who-02-two-owners.png. Exit 0 only when every step passed; 2 = could not start.
// Own HOME, data and ports (a free port asked at the moment of use); never the live desk. Invented names only.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, startDesk } from '../test/sgn-t9-kept.mjs';

const E = process.env; const stop = (why) => { console.log(why); process.exit(2); };
if (!E.PLAYWRIGHT_DIR) stop('PLAYWRIGHT_DIR is not set');
const { chromium } = createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test'); const SHOTS = E.DESK_E2E_SHOTS ?? join(ROOT, '.playwright-mcp'); mkdirSync(SHOTS, { recursive: true });
const must = (ok, why) => { if (!ok) throw new Error(why); };
let passed = 0, total = 0, page = null, browser = null; const desks = [];
async function step(name, fn) { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n').slice(0, 8).join(' ').slice(0, 700)}`); await page?.screenshot({ path: join(SHOTS, `top-bar-who-failed-${name.slice(0, 2)}.png`) }).catch(() => {}); } }
const one = { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], emails: {} };
const two = { users: ['owner1', 'owner2', 'agent1'], owners: ['owner1', 'owner2'], agents: ['agent1'], emails: {} };
async function start(config) { const d = await startDesk({ config: { title: 'Made up desk', ...config } }); desks.push(d); return { ...d, url: `http://127.0.0.1:${d.L}` }; }
// kept: the name in localStorage on the first visit only (a reload keeps what the page wrote); watch: record every frame in which the label around #me is on the screen
async function open(desk, [width, height], { kept = null, watch = false } = {}) {
  const c = await browser.newContext({ viewport: { width, height } }); c.setDefaultTimeout(9000); const asked = []; c.on('request', (r) => { if (/\/api\/board/.test(r.url())) asked.push(r.headers()['x-desk-user'] ?? null); });
  await c.addInitScript(([u, w]) => { try { if (!sessionStorage.getItem('whoE2e')) { sessionStorage.setItem('whoE2e', '1'); localStorage.setItem('desk-theme', 'dark'); if (u) localStorage.setItem('desk-user', u); } } catch { /* blank page */ }
    if (w) { window.__iamSeen = false; const look = () => { const s = document.getElementById('me'); const l = s?.parentNode; if (l) { const r = l.getBoundingClientRect(); const st = getComputedStyle(l); if (r.width > 0 && r.height > 0 && st.display !== 'none' && st.visibility !== 'hidden') window.__iamSeen = true; } requestAnimationFrame(look); }; requestAnimationFrame(look); } }, [kept, watch]);
  const p = await c.newPage(); await p.goto(`${desk.url}/board`); await p.waitForSelector('header'); await p.waitForFunction(() => document.querySelectorAll('#board .card').length > 0 || document.getElementById('count')?.textContent?.length > 0, null, { timeout: 15000 }).catch(() => {}); return { p, asked, c };
}
const bar = (p) => p.evaluate(() => { const h = document.querySelector('body > header'); const ctl = [...h.querySelectorAll('button, select, h1')].filter((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(n).display !== 'none'; }).map((n) => { const r = n.getBoundingClientRect(); return (r.top + r.bottom) / 2; }); return { height: Math.round(h.getBoundingClientRect().height), spread: Math.round(Math.max(...ctl) - Math.min(...ctl)), sw: document.documentElement.scrollWidth, W: innerWidth }; });
const label = (p) => p.evaluate(() => { const s = document.getElementById('me'); const l = s.parentNode; const r = l.getBoundingClientRect(); return { shown: r.width > 0 && r.height > 0 && getComputedStyle(l).display !== 'none', mid: (r.left + r.right) / 2, W: innerWidth, value: s.value, options: [...s.options].map((o) => o.value), text: l.textContent }; });

try { browser = await chromium.launch(); } catch (e) { stop(`cannot start the browser: ${e.message}`); }
let d1 = null, d2 = null; try { d1 = await start(one); d2 = await start(two); } catch (e) { stop(`cannot start a desk: ${e.message}`); }
await step('01 one-person desk, kept name an agent: no "I am" at any frame, #me = owner, one line at 1920 and 1366, each later board ask is the owner', async () => {
  const people = await (await fetch(`${d1.url}/api/people`, { headers: { 'x-desk-user': 'owner1' } })).json(); must(people.users.length === 1 && people.users[0] === 'owner1', `precondition: one possible person, not ${JSON.stringify(people)}`);
  for (const size of [[1920, 1080], [1366, 768]]) {
    const { p, asked, c } = await open(d1, size, { kept: 'agent1', watch: true }); page = p; await p.waitForFunction(() => document.getElementById('me').value === 'owner1', null, { timeout: 10000 });
    const l = await label(p); must(!l.shown, `${size[0]}: the label is on the screen: ${l.text}`); must(l.value === 'owner1' && l.options.length === 1, `${size[0]}: #me is ${JSON.stringify(l.options)} at ${l.value}`); must(!(await p.evaluate(() => window.__iamSeen)), `${size[0]}: "I am" was seen in a frame`);
    await new Promise((r) => setTimeout(r, 1500)); const b = await bar(p); must(b.height <= 48 && b.spread <= 6, `${size[0]}: the bar is not one line: ${JSON.stringify(b)}`); must(b.sw <= b.W, `${size[0]}: sideways scroll`);
    const later = asked.slice(asked.indexOf('owner1')); must(later.length > 0 && later.every((u) => u === 'owner1'), `${size[0]}: asks after the swap: ${asked.join(',')}`);
    if (size[0] === 1920) await p.screenshot({ path: join(SHOTS, 'top-bar-who-01-one-person.png') }); await c.close();
  }
});
await step('02 two-owner desk: the picker stands at the right of the bar; a pick is kept over a reload', async () => {
  const { p, c } = await open(d2, [1920, 1080]); page = p; await p.waitForFunction(() => document.getElementById('me').options.length > 1, null, { timeout: 10000 });
  const l = await label(p); must(l.shown, 'the picker is shown'); must(l.text.startsWith('I am'), `its words: ${l.text}`); must(l.mid > l.W * 0.5, `not at the right (${Math.round(l.mid)} of ${l.W})`);
  await p.screenshot({ path: join(SHOTS, 'top-bar-who-02-two-owners.png') }); await p.selectOption('#me', 'owner2'); await new Promise((r) => setTimeout(r, 500)); await p.reload(); await p.waitForSelector('header');
  await p.waitForFunction(() => document.getElementById('me').value === 'owner2', null, { timeout: 10000 }); const k = await label(p); must(k.shown && k.value === 'owner2', `after the reload: ${JSON.stringify(k)}`); await c.close();
});
console.log(`steps passed: ${passed} of ${total}`); await browser?.close(); for (const d of desks) await d.stop().catch(() => {});
process.exit(passed === total ? 0 : 1);
