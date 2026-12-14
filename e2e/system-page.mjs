// SYS-T4 e2e [sev:high] Dev Desk T-0134: the htop-style System page at 1920x1080 on a scratch stack (own HOME and desk folder).
// Owner words (2026-12-14, verbatim): "We needed to have a dedicated page for monitoring htop from Mac and on Q server onto this as a dedicated button. Taking inspiration from AC ERP design aspect, that is still missing."
// Run by hand after W1 and W2 are committed: node e2e/system-page.mjs
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder), DESK_E2E_PORT (free port), DESK_E2E_SHOTS (folder for the screenshots).
// Never reads or writes the real ~/.claude, never touches a live port. Kills the server it started in a finally block. Exit 1 on any failed step.
import { createRequire } from 'node:module';
import { rmSync, mkdirSync, writeFileSync, readFileSync, openSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import os from 'node:os';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

for (const k of ['PLAYWRIGHT_DIR', 'DESK_E2E_SCRATCH', 'DESK_E2E_PORT', 'DESK_E2E_SHOTS']) if (!process.env[k]) { console.log(`need env ${k}`); process.exit(2); }
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test');
const WT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { openStore } = await import(join(WT, 'src/store.mjs'));
const SCR = process.env.DESK_E2E_SCRATCH, PORT = Number(process.env.DESK_E2E_PORT), SHOTS = process.env.DESK_E2E_SHOTS;
const HOME = join(SCR, 'home'), DESK = join(SCR, 'desk'), MACFILE = join(DESK, 'inbox', 'mac.json');
const BASE = `http://127.0.0.1:${PORT}`;
const CORES = os.cpus().length;

const busy = await new Promise((res) => { const s = net.connect(PORT, '127.0.0.1'); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); });
if (busy) { console.log(`port ${PORT} is busy`); process.exit(2); }

rmSync(DESK, { recursive: true, force: true }); rmSync(HOME, { recursive: true, force: true });
mkdirSync(join(HOME, '.claude', 'hooks'), { recursive: true }); mkdirSync(join(DESK, 'inbox'), { recursive: true }); mkdirSync(SHOTS, { recursive: true });
writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'medium\n');
const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8'));
Object.assign(cfg, { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], host: '127.0.0.1', allowedHosts: [],
  system: { refreshMs: 5000, topN: 10, procN: 25, staleMs: 90000, name: 'QServer' } });
delete cfg.loginCommand; delete cfg.repos;
writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));
const store = openStore(join(DESK, 'desk.sqlite'), cfg);
store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Plain ticket', ownerWords: 'plain', repo: 'dev-desk' }, 'owner1');
store.close();
// The Mac: 10 cores, swap, uptime, tasks, 30 processes (pid 3028 has the top mem and is not in the first 25 by cpu), the old top 10.
const MAC_TOP_MEM_PID = 3028;
const macProcs = Array.from({ length: 30 }, (_, i) => ({ pid: 3000 + i, user: 'hem', state: 'R', cpu: 60 - i * 1.5, mem: i === 28 ? 33.3 : Number((2 + i * 0.1).toFixed(1)), rss: 356515840, time: 125, cmd: `macproc${i}` }));
const macSystem = { cpu: 21.5, cores: 10, mem: { used: 9e9, total: 17179869184 }, load: [1.2, 1.5, 1.7],
  top: Array.from({ length: 10 }, (_, i) => ({ pid: 200 + i, cpu: 30 - i, mem: 1 + i / 10, cmd: `macproc${i}` })),
  perCore: [5, 20, 40, 59.9, 60, 70, 84.9, 85, 90, 100], swap: { used: 1288490189, total: 8589934592 }, uptime: 11520, tasks: 431, procs: macProcs };
const writeMac = () => writeFileSync(MACFILE, JSON.stringify({ machine: 'mac', at: Date.now(), agents: [], chainFlow: 'medium', system: macSystem }));
writeMac();

const logFd = openSync(join(SCR, 'stack.log'), 'w');
const child = spawn('node', ['--no-warnings', 'src/server.mjs'], { cwd: WT, stdio: ['ignore', logFd, logFd], env: { ...process.env, HOME, DESK_HOME: DESK, DESK_PORT: String(PORT) } });
let passed = 0, total = 0; let browser = null;
async function step(name, fn) { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); } }
const eq = (a, b, w) => { if (a !== b) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/board', { headers: { 'x-desk-user': 'owner1' } })).ok) break; } catch { /* not yet */ } await sleep(500); }
  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await ctx.newPage(); await page.goto(BASE + '/', { waitUntil: 'load' });
  await page.waitForSelector('#me option', { state: 'attached' });
  await page.evaluate(() => { const me = document.getElementById('me'); me.value = 'owner1'; me.dispatchEvent(new Event('change')); });
  await page.waitForTimeout(1200);
  const resp = () => page.waitForResponse((r) => new URL(r.url()).pathname === '/api/system', { timeout: 15000 });
  const q = () => page.locator('[data-machine]').nth(0), m = () => page.locator('[data-machine]').nth(1);

  await step('01 system tab opens, two answers, two panels', async () => {
    const first = resp(); await page.click('[data-testid="system-tab"]'); await first; await resp();
    await page.waitForSelector('[data-machine]'); await page.waitForTimeout(300);
    eq(await page.locator('[data-machine]').count(), 2, 'panels');
  });
  await step('02 core bars: QServer = os.cpus().length, Mac = 10', async () => {
    eq(await q().locator('.syscore').count(), CORES, 'QServer cores'); eq(await m().locator('.syscore').count(), 10, 'Mac cores');
  });
  await step('03 tiles: CPU, RAM, loads, Swap, Tasks, age text on both', async () => {
    for (const [name, p] of [['QServer', q()], ['Mac', m()]]) {
      const t = (await p.textContent()) ?? '';
      if (!/CPU\s*\d+%/.test(t)) throw new Error(`${name} has no CPU percent`);
      if (!/RAM\s*[\d.]+\s*\/\s*[\d.]+\s*GB/.test(t)) throw new Error(`${name} has no RAM pair`);
      if (!/Load\s*[\d.]+\s+[\d.]+\s+[\d.]+/.test(t)) throw new Error(`${name} has no three loads`);
      if (!/Swap/.test(t)) throw new Error(`${name} has no Swap tile`); if (!/Tasks\s*\d+/.test(t)) throw new Error(`${name} has no Tasks tile`);
      if (!/\d+ (s|min) ago/.test(t)) throw new Error(`${name} has no age text`);
    }
  });
  await step('04 process tables visible without a click, 8 heads', async () => {
    eq(await m().locator('table.sysprocs tbody tr').count(), 25, 'Mac rows');
    const n = await q().locator('table.sysprocs tbody tr').count(); if (!(n >= 10 && n <= 25)) throw new Error(`QServer rows ${n}, want 10..25`);
    for (const p of [q(), m()]) { eq(await p.locator('table.sysprocs thead th').count(), 8, 'heads'); eq(await p.locator('table.sysprocs').isVisible(), true, 'table visible'); }
  });
  await step('05 side by side, first panel in the top 15%, no page scroll', async () => {
    const r = await page.evaluate(() => { const a = document.querySelectorAll('[data-machine]'); const b = (i) => a[i].getBoundingClientRect(); const d = document.documentElement;
      return { t0: b(0).top, t1: b(1).top, l0: b(0).left, l1: b(1).left, sw: d.scrollWidth, sh: d.scrollHeight }; });
    console.log(`first panel top ${r.t0.toFixed(1)} px, second ${r.t1.toFixed(1)} px, scroll ${r.sw}x${r.sh}`);
    if (Math.abs(r.t0 - r.t1) > 2) throw new Error(`panel tops differ: ${r.t0} vs ${r.t1}`);
    if (!(r.l0 < r.l1)) throw new Error(`QServer left ${r.l0} not left of Mac ${r.l1}`);
    if (!(r.t0 <= 162)) throw new Error(`first panel top ${r.t0.toFixed(1)} px, want <= 162`);
    if (!(r.sw <= 1920)) throw new Error(`scrollWidth ${r.sw}`); if (!(r.sh <= 1080)) throw new Error(`scrollHeight ${r.sh}`);
  });
  await step('06 IBM Plex Sans in use, core bar fill is coloured', async () => {
    const r = await page.evaluate(() => ({ f: getComputedStyle(document.querySelector('.sysmain')).fontFamily, c: getComputedStyle(document.querySelector('.syscore .sysbar i')).backgroundColor }));
    if (!/^"?IBM Plex Sans/.test(r.f)) throw new Error(`font-family ${r.f}`); if (/rgba\(0, 0, 0, 0\)|transparent/.test(r.c)) throw new Error(`bar colour ${r.c}`);
  });
  await step('07 no path or flag leaks in any cell', async () => {
    const cells = await page.locator('table.sysprocs td').allTextContents();
    for (const c of cells) if (/\/home\/|\/Users\/| --/.test(c)) throw new Error(`cell leaks "${c.slice(0, 60)}"`);
  });
  await step('08 shots; Mem sort on the Mac panel', async () => {
    writeMac(); await page.screenshot({ path: join(SHOTS, 'system-1920.png') });
    await m().locator('button[data-sort="mem"]').click();
    eq(await m().locator('table.sysprocs tbody tr').first().getAttribute('data-pid'), String(MAC_TOP_MEM_PID), 'first Mac row pid');
    eq(await m().locator('th[aria-sort="descending"] button').getAttribute('data-sort'), 'mem', 'aria-sort moved');
    await page.screenshot({ path: join(SHOTS, 'system-1920-mem.png') });
  });
  await step('09 a second refresh keeps the Mem sort', async () => {
    writeMac(); await resp(); await page.waitForTimeout(300);
    eq(await m().locator('table.sysprocs tbody tr').first().getAttribute('data-pid'), String(MAC_TOP_MEM_PID), 'first Mac row pid after refresh');
    eq(await m().locator('th[aria-sort="descending"] button').getAttribute('data-sort'), 'mem', 'aria-sort after refresh');
  });
} finally {
  try { await browser?.close(); } catch { /* closed */ }
  try { child.kill('SIGTERM'); } catch { /* gone */ }
}
console.log(`shots in ${SHOTS}`);
console.log(`steps passed: ${passed} of ${total}`);
process.exit(passed < total || total < 9 ? 1 : 0);
