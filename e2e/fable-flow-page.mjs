// FLW-T75 e2e [sev:high] Dev Desk T-0172: the Fable button, hours field and countdown on a scratch stack (port 5007, own HOME and desk folder).
// Owner words (2026-12-21, verbatim): "6 hours, everything will be running via Fable only. Every testing, development, prompting, everything will be Fable only. Make this as a setting in dev desk in front of advanced, and deploy it for all changes. Again, after 6 hours, we will go back to advanced mode."
// Run by hand after W1 and W2 are both in: node e2e/fable-flow-page.mjs
// Never reads or writes the real ~/.claude, never touches a live port. Leaves the stack running on 5007 (pid in scratch/desk1216/t0172/stack.pid).
import { createRequire } from 'node:module';
import { rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, openSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
const require = createRequire('/home/person/code/AC_ERP/node_modules/@playwright/test/');
const { chromium } = require('@playwright/test');

const WT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { openStore } = await import(join(WT, 'src/store.mjs'));
const SCR = '/home/person/code/my-ops/scratch/desk1216/t0172';
const HOME = join(SCR, 'home'), DESK = join(SCR, 'desk'), SHOTS = join(SCR, 'shots'), PORT = 5007;
const FLOWFILE = join(HOME, '.claude', 'hooks', 'chain-flow'), UNTILFILE = FLOWFILE + '-until', OUTBOX = join(DESK, 'inbox', 'chain-flow');
const BASE = `http://127.0.0.1:${PORT}`;
const rd = (f) => readFileSync(f, 'utf8').trim();

// stop our own earlier stack on 5007 (only the pid we wrote ourselves)
try { process.kill(Number(readFileSync(join(SCR, 'stack.pid'), 'utf8')), 'SIGTERM'); await sleep(800); } catch { /* none */ }

// ---- fresh folders, seeded before the server starts ----
rmSync(DESK, { recursive: true, force: true }); rmSync(HOME, { recursive: true, force: true });
mkdirSync(dirname(FLOWFILE), { recursive: true }); mkdirSync(DESK, { recursive: true }); mkdirSync(SHOTS, { recursive: true });
writeFileSync(FLOWFILE, 'advanced\n');
const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8'));
Object.assign(cfg, { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], host: '0.0.0.0', allowedHosts: ['192.168.1.50'] });
delete cfg.loginCommand; delete cfg.repos;
writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));
const store = openStore(join(DESK, 'desk.sqlite'), cfg);
store.createTicket({ ownerWords: 'fable ticket', repo: 'dev-desk' }, 'owner');
store.close();
writeFileSync(join(DESK, 'chain-flow-log.jsonl'), JSON.stringify({ at: Date.now() - 3_600_000, flow: 'advanced', by: 'owner' }) + '\n');

// ---- the stack, detached ----
const logFd = openSync(join(SCR, 'stack.log'), 'w');
const child = spawn('node', ['--no-warnings', 'src/server.mjs'], { cwd: WT, detached: true, stdio: ['ignore', logFd, logFd],
  env: { ...process.env, HOME, DESK_HOME: DESK, DESK_PORT: String(PORT) } });
child.unref(); writeFileSync(join(SCR, 'stack.pid'), String(child.pid));
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/board', { headers: { 'x-desk-user': 'owner' } })).ok) break; } catch { /* not yet */ } await sleep(500); }

// ---- the steps ----
const browser = await chromium.launch();
let passed = 0; const TOTAL = 6;
async function step(name, fn) { try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); } }
async function open(user) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const p = await ctx.newPage(); await p.goto(BASE + '/', { waitUntil: 'load' });
  await p.waitForSelector('#me option', { state: 'attached' });
  // /api/people hides the manager (config.agents), so a non-owner is picked by adding the option the way a person's browser never would
  await p.evaluate((u) => { const me = document.getElementById('me'); if (![...me.options].some((o) => o.value === u)) me.add(new Option(u, u)); me.value = u; me.dispatchEvent(new Event('change')); }, user);
  await p.waitForTimeout(1200);
  return p;
}
const eq = (a, b, w) => { if (a !== b) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
const chip = (p) => p.textContent('#flowSw .fswchip').then((t) => t.trim());
const page = await open('owner');

await step('01 three buttons, Fable after Advanced, chip Advanced', async () => {
  await page.waitForSelector('#flowSw:not([hidden])');
  const order = await page.$$eval('#flowSw [data-flow]', (a) => a.map((b) => b.textContent.trim()));
  eq(order.join(','), 'Medium,Advanced,Fable', 'order');
  await page.waitForSelector('#flowSw [data-flow="advanced"][aria-pressed="true"]');
  eq(await chip(page), 'Flow: Advanced', 'chip');
  eq(await page.isVisible('#flowSw .fswhours'), false, 'field closed');
});
let until = 0;
await step('02 Fable, 6 h, Start: chip counts down, word + until files, outbox line', async () => {
  const t0 = Math.floor(Date.now() / 1000);
  await page.click('#flowSw [data-flow="fable"]');
  await page.waitForSelector('#flowSw .fswhours input', { state: 'visible' });
  eq(await page.inputValue('#flowSw .fswhours input'), '6', 'default hours');
  await page.fill('#flowSw .fswhours input', '6');
  await page.click('#flowSw .fswhours button');
  await page.waitForSelector('#flowSw [data-flow="fable"][aria-pressed="true"]');
  const c = await chip(page);
  if (!/^Flow: Fable (5h 59m|6h 0m)$/.test(c)) throw new Error(`chip ${c}`);
  eq(rd(FLOWFILE), 'fable', 'word file');
  until = Number(rd(UNTILFILE));
  if (!Number.isInteger(until) || Math.abs(until - (t0 + 6 * 3600)) > 120) throw new Error(`until ${until} vs ${t0 + 6 * 3600}`);
  eq(rd(OUTBOX), `fable ${until}`, 'outbox');
  const log = rd(join(DESK, 'chain-flow-log.jsonl')).split('\n').map((l) => JSON.parse(l)).at(-1);
  eq(log.flow, 'fable', 'log flow'); eq(log.until, until, 'log until'); eq(log.by, 'owner', 'log by');
  eq(await page.isVisible('#flowSw .fswhours'), false, 'field closes after Start');
  await page.screenshot({ path: join(SHOTS, 'fable-pressed.png') });
});
await step('03 keyboard: Esc closes the field and focus is back on Fable; 25 h is refused', async () => {
  await page.focus('#flowSw [data-flow="fable"]'); await page.keyboard.press('Enter');
  await page.waitForSelector('#flowSw .fswhours input', { state: 'visible' });
  await page.fill('#flowSw .fswhours input', '25'); await page.keyboard.press('Enter');
  eq((await page.textContent('#flowSw [data-flow-mac]')).trim(), '1 to 24 h', 'range word');
  eq(Number(rd(UNTILFILE)), until, 'until unchanged after a refused value');
  await page.keyboard.press('Escape');
  eq(await page.isVisible('#flowSw .fswhours'), false, 'field closed');
  eq(await page.evaluate(() => document.activeElement?.dataset?.flow), 'fable', 'focus on Fable');
});
await step('04 a reload keeps Fable with time left', async () => {
  await page.reload({ waitUntil: 'load' }); await page.waitForSelector('#flowSw [data-flow="fable"][aria-pressed="true"]');
  const c = await chip(page);
  if (!/^Flow: Fable (5h 5\dm|6h 0m)$/.test(c)) throw new Error(`chip ${c}`);
});
await step('05 non-owner: all three buttons disabled', async () => {
  const p = await open('manager');
  await p.waitForSelector('#flowSw:not([hidden])');
  for (const f of ['medium', 'advanced', 'fable']) eq(await p.$eval(`#flowSw [data-flow="${f}"]`, (b) => b.disabled), true, `${f} disabled`);
  await p.close();
});
await step('06 Advanced asks End Fable early?; No keeps fable, Yes ends it: until file gone, outbox advanced', async () => {
  await page.click('#flowSw [data-flow="advanced"]');
  await page.waitForSelector('#flowSw .fswconfirm', { state: 'visible' });
  await page.click('#flowSw .fswconfirm button:text-is("No")');
  eq(rd(FLOWFILE), 'fable', 'No sends nothing');
  await page.click('#flowSw [data-flow="advanced"]');
  await page.click('#flowSw .fswconfirm button:text-is("Yes")');
  await page.waitForSelector('#flowSw [data-flow="advanced"][aria-pressed="true"]');
  eq(await chip(page), 'Flow: Advanced', 'chip');
  eq(rd(FLOWFILE), 'advanced', 'word file'); eq(existsSync(UNTILFILE), false, 'until file gone'); eq(rd(OUTBOX), 'advanced', 'outbox');
});

const top = await page.evaluate(() => document.getElementById('cards').getBoundingClientRect().top / 1080);
console.log(`working area starts at ${(top * 100).toFixed(1)}% of 1080`);
if (!(top < 0.15)) { passed = Math.min(passed, TOTAL - 1); console.log('FAIL working area starts at or below 15%'); }
await browser.close();
console.log(`shot ${join(SHOTS, 'fable-pressed.png')}`);
console.log(`steps passed: ${passed} of ${TOTAL}`);
process.exit(passed < TOTAL ? 1 : 0);
