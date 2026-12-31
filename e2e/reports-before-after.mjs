// Dev Desk T-0332: one 1920 picture, left the Reports tab before (a stored screenshot), right the same reports as cards on this checkout.
// Run by hand by the run agent: node e2e/reports-before-after.mjs
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH, DESK_E2E_PORT (free port), HEAD_SHA, BEFORE_PNG (1920x1080), OUT_PNG.
// The reports are read once from the desk on this machine (GET, never a write). Exit 1 on a failure, 2 when it cannot start.
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path'; import { fileURLToPath } from 'node:url'; import { setTimeout as sleep } from 'node:timers/promises';
for (const k of ['PLAYWRIGHT_DIR', 'DESK_E2E_SCRATCH', 'DESK_E2E_PORT', 'HEAD_SHA', 'BEFORE_PNG', 'OUT_PNG']) if (!process.env[k]) { console.log(`need env ${k}`); process.exit(2); }
const E = process.env, PORT = Number(E.DESK_E2E_PORT), BASE = `http://127.0.0.1:${PORT}`, WT = join(dirname(fileURLToPath(import.meta.url)), '..');
if (!PORT || PORT === 4780 || PORT === 4800) process.exit(2);
const { chromium } = createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test'); const { openStore } = await import(join(WT, 'src/store.mjs'));
mkdirSync(E.DESK_E2E_SCRATCH, { recursive: true }); const TOP = mkdtempSync(join(E.DESK_E2E_SCRATCH, 'rep-ba-')), HOME = join(TOP, 'home'), DESK = join(TOP, 'desk');
for (const d of ['home/.claude/hooks', 'home/.claude/projects', 'desk/inbox']) mkdirSync(join(TOP, d), { recursive: true });
const live = await (await fetch('http://127.0.0.1:4780/api/reports', { headers: { 'x-desk-user': 'manager' } })).json(); // a read, never a write
writeFileSync(join(DESK, 'inbox', 'reports.json'), JSON.stringify({ updatedAt: '2026-12-29', reports: live.reports }));
writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'advanced2\n');
const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8'));
Object.assign(cfg, { users: ['owner1'], owners: ['owner1'], agents: [], host: '127.0.0.1', allowedHosts: [], system: { ...cfg.system, claudeUsage: false }, ci: { ...cfg.ci, enabled: false }, branches: { ...cfg.branches, enabled: false } });
delete cfg.loginCommand; delete cfg.repos; writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg)); openStore(join(DESK, 'desk.sqlite'), cfg).close();
const fd = openSync(join(TOP, 'stack.log'), 'w'); const child = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: WT, stdio: ['ignore', fd, fd], env: { PATH: E.PATH, HOME, LANG: 'C', DESK_HOME: DESK, DESK_PORT: String(PORT) } });
let code = 1, browser = null;
try {
  browser = await chromium.launch();
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/board', { headers: { 'x-desk-user': 'owner1' } })).ok) break; } catch { /* not up */ } await sleep(500); }
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } }); await ctx.addInitScript(() => localStorage.setItem('desk-user', 'owner1'));
  const page = await ctx.newPage(); await page.goto(BASE + '/#reports'); await page.locator('#reportsMain .repcard').first().waitFor(); await page.mouse.move(900, 900); await page.waitForTimeout(300);
  const after = (await page.screenshot()).toString('base64'), before = readFileSync(E.BEFORE_PNG).toString('base64');
  const half = (label, png) => `<figure><figcaption>${label}</figcaption><img src="data:image/png;base64,${png}"></figure>`;
  const join2 = await ctx.newPage(); await join2.setViewportSize({ width: 1920, height: 580 });
  await join2.setContent(`<style>body{margin:0;display:flex;background:#fff;font:600 16px sans-serif}figure{margin:0;width:960px}figcaption{padding:8px 12px}img{width:960px;display:block}</style>${half('Before bc500e6', before)}${half(`After ${E.HEAD_SHA}`, after)}`);
  mkdirSync(dirname(E.OUT_PNG), { recursive: true }); await join2.screenshot({ path: E.OUT_PNG }); code = 0;
} catch (e) { console.log(`stopped: ${String(e.message).split('\n')[0]}`); } finally { await browser?.close(); child.kill('SIGTERM'); await sleep(500); rmSync(TOP, { recursive: true, force: true }); }
process.exit(code);
