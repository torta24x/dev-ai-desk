// ORD-T7 e2e [sev:high] Dev Desk T-0065: the Activity chain list keeps its order until reload, on a scratch stack (own HOME and desk folder).
// Delta 2026-12-29 (T-0324, class b): the Activity card is not shown beside the Board any more; the step reaches Activity by the side tab #stripR (D11). What it checks is unchanged.
// Owner words (T-0065, verbatim): "Also the dev dash, we need to keep the active task chain on top and dont shuffel untill reload, other wise it wiuld become jittery"
// Run by hand: node e2e/stable-order-page.mjs. Never reads or writes the real ~/.claude or the live desk; its own server is killed at the end.
import { createRequire } from 'node:module';
import { rmSync, mkdirSync, writeFileSync, readFileSync, openSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
const require = createRequire('/home/person/code/personal/career-ops-desk/');
const { chromium } = require('@playwright/test');

const WT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCR = '/home/person/code/my-ops/scratch/t0065';
const HOME = join(SCR, 'home'), DESK = join(SCR, 'desk');
const SHOTS = '/home/person/code/my-ops/dev-desk-work/T-0065/shots', SHOTS5 = '/home/person/code/my-ops/dev-desk-work/T-0105/shots';
const listening = execSync('ss -ltn').toString();
const PORT = [4790, 4791, 4792, 4793, 4794, 4795, 4796, 4797, 4798, 4799].find((p) => !listening.includes(`:${p} `));
if (!PORT) { console.log('FAIL no free port 4790-4799'); process.exit(1); }
const BASE = `http://127.0.0.1:${PORT}`;

rmSync(DESK, { recursive: true, force: true }); rmSync(HOME, { recursive: true, force: true });
mkdirSync(HOME, { recursive: true }); mkdirSync(DESK, { recursive: true }); mkdirSync(SHOTS, { recursive: true }); mkdirSync(SHOTS5, { recursive: true });
const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8'));
Object.assign(cfg, { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], host: '127.0.0.1' });
delete cfg.loginCommand; delete cfg.repos;
writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));
const logFd = openSync(join(SCR, 'stack.log'), 'w');
const child = spawn('node', ['--no-warnings', 'src/server.mjs'], { cwd: WT, detached: true, stdio: ['ignore', logFd, logFd],
  env: { ...process.env, HOME, DESK_HOME: DESK, DESK_PORT: String(PORT) } });
child.unref(); writeFileSync(join(SCR, 'stack.pid'), String(child.pid));

const chain = (g, state) => [{ id: `ask:session:${g}`, kind: 'ask', label: `asked ${g}` },
  { id: `lead-${g}`, agentId: `lead-${g}`, kind: 'lead', label: `${g} lead`, model: 'claude-opus-5-5', colour: 'green', state }, { id: `next:${g}`, kind: 'next', label: 'next' }];
const edges = (g) => [{ from: `ask:session:${g}`, to: `lead-${g}` }, { from: `lead-${g}`, to: `next:${g}` }];
const fx = (list) => ({ nodes: list.flatMap(([g, s]) => chain(g, s)), edges: list.flatMap(([g]) => edges(g)), summary: {}, window: '24h', windows: [{ key: '24h', label: '24 hours' }, { key: '7d', label: '7 days' }] });
const fixture1 = fx([['A', 'ended'], ['B', 'active'], ['C', 'ended'], ['D', 'active']]);
const fixture2 = fx([['E', 'active'], ['D', 'ended'], ['C', 'active'], ['B', 'ended'], ['A', 'active']]);
let current = fixture1;

let passed = 0, failed = 0, browser;
async function step(name, fn) { try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); } }
const eq = (a, b, w) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/board', { headers: { 'x-desk-user': 'owner' } })).ok) break; } catch { /* not yet */ } await sleep(500); }
  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await ctx.newPage();
  await page.clock.install();
  await page.route((u) => u.pathname === '/api/flow', (r) => r.fulfill({ json: current }));
  const bands = () => page.$$eval('[data-node^="ask:"]', (a) => a.map((g) => [g.getBoundingClientRect().top, g.dataset.node.replace('ask:session:', '')]).sort((x, y) => x[0] - y[0]).map((x) => x[1]));
  const toAll = async () => {
    if (await page.$('[data-card="activity"].narrow')) await page.click('#stripR');
    await page.waitForSelector('[data-show="all"]'); await page.click('[data-show="all"]');
  };
  const shot = async (f, dir = SHOTS) => { await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect.getComputedTiming().iterations === Infinity)); await page.screenshot({ path: join(dir, f) }); }; // Δ T-0065 r1: shots after fade-in ends
  await page.goto(BASE + '/', { waitUntil: 'load' });
  await page.waitForSelector('#me option', { state: 'attached' });
  await page.evaluate(() => { const me = document.getElementById('me'); if (![...me.options].some((o) => o.value === 'owner')) me.add(new Option('owner', 'owner')); me.value = 'owner'; me.dispatchEvent(new Event('change')); });

  await step('1 load: running chains on top', async () => {
    await toAll(); await page.waitForFunction(() => document.querySelectorAll('[data-node^="ask:"]').length === 4);
    eq(await bands(), ['B', 'D', 'A', 'C'], 'first order');
    const top = await page.evaluate(() => document.getElementById('cards').getBoundingClientRect().top / 1080);
    console.log(`  working area starts at ${(top * 100).toFixed(1)}% of 1080`);
    await shot('t0065-load-1920.png');
  });
  await step('2 refresh keeps the order, new chain last, states update', async () => {
    current = fixture2; await page.clock.fastForward(31000);
    await page.waitForFunction(() => document.querySelectorAll('[data-node^="ask:"]').length === 5, null, { timeout: 5000 }); // Δ 2026-12-15 (T-0065 r1): no fallback; a refresh that does not land fails the step
    eq(await bands(), ['B', 'D', 'A', 'C', 'E'], 'kept order');
    const cls = (id) => page.$eval(`[data-node="${id}"]`, (g) => g.getAttribute('class'));
    if (!/\bactive\b/.test(await cls('lead-A'))) throw new Error('lead A not active');
    if (!/\bended\b/.test(await cls('lead-B'))) throw new Error('lead B not ended');
    await shot('t0065-after-refresh-1920.png');
  });
  await step('3 reload orders again', async () => {
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#me option', { state: 'attached' });
    await page.evaluate(() => { const me = document.getElementById('me'); if (![...me.options].some((o) => o.value === 'owner')) me.add(new Option('owner', 'owner')); me.value = 'owner'; me.dispatchEvent(new Event('change')); });
    await toAll(); await page.waitForFunction(() => document.querySelectorAll('[data-node^="ask:"]').length === 5);
    eq(await bands(), ['E', 'C', 'A', 'D', 'B'], 'order after reload');
    await shot('t0065-after-reload-1920.png');
  });
  await step('4 T-0105 partial prompt note', async () => {
    await page.route((u) => u.pathname === '/api/flow/agents/lead-A', (r) => r.fulfill({ json: { id: 'lead-A', kind: 'lead', name: 'A lead', model: 'claude-opus-5-5', colour: 'green', state: 'active', prompt: 'p'.repeat(100), promptPartial: true, files: [], tokens: {} } }));
    await page.click('[data-node="lead-A"]'); await page.waitForTimeout(400);
    const t = await page.textContent('.apanel');
    if (!t.includes('Only the first part reached the desk; the full prompt may be longer.')) throw new Error('note missing');
    await shot('t0105-prompt-partial-1920.png', SHOTS5);
  });
} catch (e) { failed++; console.log('FAIL setup: ' + e.message); }
finally {
  try { await browser?.close(); } catch { /* ignore */ }
  try { process.kill(child.pid, 'SIGTERM'); } catch { /* gone */ }
  await sleep(800);
  console.log(execSync('ss -ltn').toString().includes(`:${PORT} `) ? `FAIL port ${PORT} still listening` : `port ${PORT} free`);
}
console.log(`steps passed: ${passed} of 4`);
process.exit(failed || passed < 4 ? 1 : 0);
