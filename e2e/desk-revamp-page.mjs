// FLW-T56 e2e [sev:high] Dev Desk T-0122: the revamped page on a scratch stack (own HOME and desk folder): tabs on top, System tab, Flow chip.
// Delta 2026-12-29 (T-0333, class b): Threads and Prompts are off unless the config says tabs: {prompts, threads}; the fixture config now says so. What the steps check is unchanged.
// Owner words (2026-12-13, verbatim): "revamp the dev dash. It need to also carry ... the system information like queue server, htop information every 30 seconds, Mac htop information every 30 seconds ... advanced mode and normal mode of how the configuration is for the graph ... explicitly specify on which mode we are right now in. We can switch back and forth."
// Steps 02-03 re-pinned for T-0134 by the lead's ruling (B1) on the owner's 12-14 words: the QServer process table is visible, not one click away.
// Run by hand after W1, W2 and W3 s1 are committed: node e2e/desk-revamp-page.mjs
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder), DESK_E2E_PORT (free port); optional DESK_E2E_HOST (default 127.0.0.1), DESK_E2E_ALLOWED_HOSTS (comma list).
// Never reads or writes the real ~/.claude, never touches a live port. Leaves the stack running (pid in <scratch>/stack.pid); stops only its own earlier pid.
// Steps 05-07 carry the header assertions of the FLW-T22 e2e (chainflow-page.mjs), which is not run in this ticket.
import { createRequire } from 'node:module';
import { rmSync, mkdirSync, writeFileSync, readFileSync, utimesSync, openSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

for (const k of ['PLAYWRIGHT_DIR', 'DESK_E2E_SCRATCH', 'DESK_E2E_PORT']) if (!process.env[k]) { console.log(`need env ${k}`); process.exit(2); }
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test');
const WT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { openStore } = await import(join(WT, 'src/store.mjs'));
const SCR = process.env.DESK_E2E_SCRATCH, PORT = Number(process.env.DESK_E2E_PORT);
const HOST = process.env.DESK_E2E_HOST || '127.0.0.1';
const ALLOWED = (process.env.DESK_E2E_ALLOWED_HOSTS || '').split(',').map((s) => s.trim()).filter(Boolean);
const HOME = join(SCR, 'home'), DESK = join(SCR, 'desk'), SHOTS = join(SCR, 'shots');
const FLOWFILE = join(HOME, '.claude', 'hooks', 'chain-flow'), MACFILE = join(DESK, 'inbox', 'mac.json');
const BASE = `http://127.0.0.1:${PORT}`;
const rd = (f) => readFileSync(f, 'utf8').trim();

try { process.kill(Number(readFileSync(join(SCR, 'stack.pid'), 'utf8')), 'SIGTERM'); await sleep(800); } catch { /* none */ }
const busy = await new Promise((res) => { const s = net.connect(PORT, '127.0.0.1'); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); });
if (busy) { console.log(`port ${PORT} is busy`); process.exit(2); }

// ---- fresh folders, seeded before the server starts ----
rmSync(DESK, { recursive: true, force: true }); rmSync(HOME, { recursive: true, force: true });
mkdirSync(join(HOME, '.claude', 'hooks'), { recursive: true }); mkdirSync(join(DESK, 'inbox'), { recursive: true }); mkdirSync(SHOTS, { recursive: true });
writeFileSync(FLOWFILE, 'medium\n');
const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8'));
// Δ 2027-01-02 (T-0449 slice 2): person2 is a second person, so the "I am" picker stays on this desk and open('agent1') still acts as that name
Object.assign(cfg, { tabs: { prompts: true, threads: true }, users: ['owner1', 'agent1', 'person2'], owners: ['owner1'], agents: ['agent1'], host: HOST, allowedHosts: ALLOWED,
  system: { refreshMs: 2000, topN: 10, staleMs: 90000, name: 'QServer' } });
delete cfg.loginCommand; delete cfg.repos;
writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));
const store = openStore(join(DESK, 'desk.sqlite'), cfg);
store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Long words ticket', ownerWords: 'a long first line that keeps going '.repeat(6).trim(), repo: 'dev-desk' }, 'owner1');
const blocked = store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Blocked ticket', ownerWords: 'waits for a file', repo: 'dev-desk' }, 'owner1');
store.update(blocked.key, { fields: { blocker: { what: 'needs a sample file' } } }, 'owner1');
store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Plain ticket', ownerWords: 'plain', repo: 'dev-desk' }, 'owner1');
store.close();
const macSystem = { cpu: 21.5, cores: 10, mem: { used: 9e9, total: 17179869184 }, load: [1.2, 1.5, 1.7],
  top: Array.from({ length: 10 }, (_, i) => ({ pid: 200 + i, cpu: 30 - i, mem: 1 + i / 10, cmd: `macproc${i}` })) };
const writeMac = () => writeFileSync(MACFILE, JSON.stringify({ machine: 'mac', at: Date.now(), agents: [], chainFlow: 'medium', system: macSystem }));
writeMac();

// ---- the stack, detached ----
const logFd = openSync(join(SCR, 'stack.log'), 'w');
const child = spawn('node', ['--no-warnings', 'src/server.mjs'], { cwd: WT, detached: true, stdio: ['ignore', logFd, logFd],
  env: { ...process.env, HOME, DESK_HOME: DESK, DESK_PORT: String(PORT) } });
child.unref(); writeFileSync(join(SCR, 'stack.pid'), String(child.pid));
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/board', { headers: { 'x-desk-user': 'owner1' } })).ok) break; } catch { /* not yet */ } await sleep(500); }

// ---- the steps ----
const browser = await chromium.launch();
let passed = 0, total = 0; let headerBottom = null, systemTop = null;
async function step(name, fn) { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); } }
async function open(user) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const p = await ctx.newPage(); await p.goto(BASE + '/', { waitUntil: 'load' });
  await p.waitForSelector('#me option', { state: 'attached' });
  await p.evaluate((u) => { const me = document.getElementById('me'); if (![...me.options].some((o) => o.value === u)) me.add(new Option(u, u)); me.value = u; me.dispatchEvent(new Event('change')); }, user);
  await p.waitForTimeout(1200);
  return p;
}
const shot = (p, f) => p.screenshot({ path: join(SHOTS, f) });
const eq = (a, b, w) => { if (a !== b) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
const page = await open('owner1');

await step('01 board tab', async () => {
  const hb = await page.evaluate(() => document.querySelector('header').getBoundingClientRect().bottom); headerBottom = hb; console.log(`header bottom ${hb.toFixed(1)} px`);
  if (!(hb <= 48)) throw new Error(`header bottom ${hb.toFixed(1)} px, want <= 48`);
  const tops = await page.evaluate(() => ['deskTab', 'flowTab', 'sysTab', 'actBtn', 'accBtn', 'usageTab'].map((id) => [id, document.getElementById(id).getBoundingClientRect().top]));
  for (const [id, t] of tops) if (!(t < 54)) throw new Error(`${id} top ${t.toFixed(1)} px, want < 54`);
  const label = (await page.textContent('#deskTab')).trim(); if (!/^Board\s*3$/.test(label)) throw new Error(`Board tab text "${label}"`);
  eq(await page.getAttribute('#deskTab', 'aria-selected'), 'true', 'Board selected');
  const w = await page.evaluate(() => document.getElementById('count').getBoundingClientRect().width); if (!(w <= 1)) throw new Error(`#count is ${w} px wide, want <= 1`);
  await shot(page, '01-board-tab.png');
});
await step('02 system tab', async () => {
  const resp = () => page.waitForResponse((r) => new URL(r.url()).pathname === '/api/system', { timeout: 5000 });
  const first = resp(); await page.click('[data-testid="system-tab"]'); await first; await resp();
  await page.waitForSelector('[data-machine]'); await page.waitForTimeout(400);
  eq(await page.locator('[data-machine]').count(), 2, 'machine sections');
  for (const name of ['QServer', 'Mac']) {
    const t = (await page.locator('[data-machine]').filter({ hasText: name }).first().textContent()) ?? '';
    if (!/CPU\s*\d+%/.test(t)) throw new Error(`${name} has no CPU percent`); if (!/RAM\s*[\d.]+\s*\/\s*[\d.]+\s*GB/.test(t)) throw new Error(`${name} has no RAM pair`);
    if (!/Load\s*[\d.]+\s+[\d.]+\s+[\d.]+/.test(t)) throw new Error(`${name} has no three loads: ${t.slice(0, 120)}`);
  }
  const qp = page.locator('[data-machine]').filter({ hasText: 'QServer' }).first(), mp = page.locator('[data-machine]').filter({ hasText: 'Mac' }).first(); // Δ 2026-12-14 (T-0134): re-pinned by owner ask "a dedicated page for monitoring htop" (replaces "one click away")
  eq(await qp.locator('table.sysprocs').isVisible(), true, 'QServer table visible'); eq(await qp.locator('details.sysproc').count(), 0, 'QServer has no details list'); // Δ 2026-12-14 (T-0134): re-pinned by owner ask "a dedicated page for monitoring htop" (replaces "one click away")
  eq(await mp.locator('details.sysproc[open]').count(), 0, 'Mac (old-shape fixture) list stays closed'); // Δ 2026-12-14 (T-0134): re-pinned by owner ask "a dedicated page for monitoring htop" (replaces "one click away")
  systemTop = await page.evaluate(() => document.querySelector('[data-machine]').getBoundingClientRect().top); console.log(`first System panel top ${systemTop.toFixed(1)} px`);
  if (!(systemTop <= 162)) throw new Error(`first System panel top ${systemTop.toFixed(1)} px, want <= 162`);
  await shot(page, '02-system-tab.png');
});
await step('02b header agrees with the Mac panel', async () => {
  // Δ 2026-12-13 (T-0122 F3): the Mac sends its flow word, so the header and the live Mac panel agree: reporting.
  const mac = ((await page.locator('[data-machine]').filter({ hasText: 'Mac' }).first().textContent()) ?? '');
  eq(/not reporting/.test(mac), false, 'Mac panel is live');
  eq((await page.textContent('#flowSw [data-flow-mac]')).trim(), 'Mac synced', 'header agrees: Mac synced');
});
await step('03 system processes', async () => {
  const q = page.locator('[data-machine]').filter({ hasText: 'QServer' }).first();
  const rows = await q.locator('table.sysprocs tbody tr').count(); if (!(rows >= 10 && rows <= 25)) throw new Error(`QServer table rows ${rows}, want 10..25`); // Δ 2026-12-14 (T-0134): re-pinned by owner ask "a dedicated page for monitoring htop" (replaces "one click away")
  const cells = await q.locator('table.sysprocs tbody td').allTextContents(); // Δ 2026-12-14 (T-0134): re-pinned by owner ask "a dedicated page for monitoring htop" (replaces "one click away")
  for (const c of cells) if (/\/home\/|\/Users\/| --/.test(c)) throw new Error(`process cell leaks "${c.slice(0, 60)}"`);
  await q.locator('table.sysprocs').scrollIntoViewIfNeeded(); await shot(page, '03-system-processes.png'); // Δ 2026-12-14 (T-0134): re-pinned by owner ask "a dedicated page for monitoring htop" (replaces "one click away")
});
await step('03b header waiting: fresh Mac, other word', async () => {
  // Δ 2026-12-13 (T-0122 R3): "Mac waiting" means only a fresh Mac whose word differs from the desk word.
  writeMac();
  await page.click('#flowSw [data-flow="advanced"]'); await page.waitForSelector('#flowSw [data-flow="advanced"][aria-pressed="true"]');
  eq((await page.textContent('#flowSw [data-flow-mac]')).trim(), 'Mac waiting', 'fresh Mac says medium, desk advanced');
  await page.click('#flowSw [data-flow="medium"]'); await page.waitForSelector('#flowSw [data-flow="medium"][aria-pressed="true"]');
  eq((await page.textContent('#flowSw [data-flow-mac]')).trim(), 'Mac synced', 'back to equal words');
});
await step('04 mac stale', async () => {
  const old = new Date(Date.now() - 10 * 60_000); utimesSync(MACFILE, old, old);
  await page.waitForFunction(() => document.body.textContent.includes('Mac offline, last seen'), null, { timeout: 8000 }); // Δ 2026-12-21 (T-0158): re-pinned by owner 12-21 "refresh rate should be 10s only when someone is watching the page" and "dev desk upgrade for mac , qserver status like htop , btop , pending"
  await shot(page, '04-system-mac-stale.png');
});
await step('05 flow chip medium', async () => {
  await page.click('#deskTab'); await page.waitForSelector('#flowSw:not([hidden])');
  if (!(await page.textContent('#flowSw')).includes('Flow')) throw new Error('no Flow label');
  eq((await page.textContent('#flowSw [data-flow-chip], #flowSw .fswchip')).trim(), 'Flow: Medium', 'chip text');
  const c = await page.evaluate(() => { const e = document.querySelector('#flowSw .fswchip'); return { top: e.getBoundingClientRect().top, bg: getComputedStyle(e).backgroundColor }; });
  if (!(c.top < 54)) throw new Error(`chip top ${c.top.toFixed(1)} px`); if (/rgba\(0, 0, 0, 0\)|transparent/.test(c.bg)) throw new Error(`chip background ${c.bg}`);
  await page.waitForSelector('#flowSw [data-flow="medium"][aria-pressed="true"]');
  await shot(page, '05-flow-chip-medium.png');
});
await step('06 flow chip advanced', async () => {
  await page.click('#flowSw [data-flow="advanced"]');
  await page.waitForSelector('#flowSw [data-flow="advanced"][aria-pressed="true"]');
  eq((await page.textContent('#flowSw .fswchip')).trim(), 'Flow: Advanced L1', 'chip text'); // Δ 2026-12-22 (T-0206): the chip names the level
  eq(rd(FLOWFILE), 'advanced', 'QServer file');
  eq((await page.textContent('#flowSw [data-flow-mac]')).trim(), 'Mac not reporting', 'mac word (file stale since step 04: the header agrees with the System tab)');
  await shot(page, '06-flow-chip-advanced.png');
  await page.click('#flowSw [data-flow="medium"]'); await page.waitForSelector('#flowSw [data-flow="medium"][aria-pressed="true"]');
  eq(rd(FLOWFILE), 'medium', 'back to medium');
});
await step('07 flow chip non-owner', async () => {
  const p = await open('agent1'); await p.waitForSelector('#flowSw:not([hidden])');
  if (!(await p.textContent('#flowSw')).includes('Flow: Medium')) throw new Error('chip not visible for the non-owner');
  for (const f of ['medium', 'advanced']) eq(await p.$eval(`#flowSw [data-flow="${f}"]`, (b) => b.disabled), true, `${f} disabled`);
  await shot(p, '07-flow-chip-non-owner.png');
});

await browser.close();
console.log(`header bottom ${headerBottom?.toFixed?.(1)} px, first System panel top ${systemTop?.toFixed?.(1)} px`);
console.log(`TRY URL http://${HOST === '0.0.0.0' ? '<lan address>' : HOST}:${PORT}/  port ${PORT}  shots in ${SHOTS}`);
console.log(`steps passed: ${passed} of ${total}`);
process.exit(passed < total ? 1 : 0);
