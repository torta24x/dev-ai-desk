// FLW-T22 e2e [sev:high] Dev Desk T-0119: the chain flow switch and graph on a scratch stack (port 5003, own HOME and desk folder).
// red on 14a415b: step 03 (mismatch nodes) counts 1 mismatch node where the step wants 2; it is the same on the merged page.
// Delta 2026-12-29 (T-0324, class b): the Activity card is not shown beside the Board any more; the step reaches Activity by the side tab #stripR (D11). What it checks is unchanged.
// Owner words (2026-12-12, verbatim): "two versions, the existing version, new version ... the advanced and medium flow graph. And we'll follow the medium right now. If required, we'll switch back to advanced."
// Run by hand after B1, B2, B3 are committed: node e2e/chainflow-page.mjs
// Never reads or writes the real ~/.claude, never touches a live port. Leaves the stack running on 5003 (pid in scratch/t0119/stack.pid).
import { createRequire } from 'node:module';
import { rmSync, mkdirSync, writeFileSync, readFileSync, copyFileSync, existsSync, openSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
const require = createRequire('/home/person/code/AC_ERP/node_modules/@playwright/test/');
const { chromium } = require('@playwright/test');

const WT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { openStore } = await import(join(WT, 'src/store.mjs'));
const { listAgents } = await import(join(WT, 'src/collector.mjs'));
const SCR = '/home/person/code/my-ops/scratch/t0119';
const HOME = join(SCR, 'home'), DESK = join(SCR, 'desk'), SHOTS = join(SCR, 'shots'), PORT = 5003;
const FLOWFILE = join(HOME, '.claude', 'hooks', 'chain-flow'), OUTBOX = join(DESK, 'inbox', 'chain-flow');
const BASE = `http://127.0.0.1:${PORT}`;
const MIN = 60_000;
const rd = (f) => readFileSync(f, 'utf8').trim();

// stop our own earlier stack on 5003 (only the pid we wrote ourselves)
try { process.kill(Number(readFileSync(join(SCR, 'stack.pid'), 'utf8')), 'SIGTERM'); await sleep(800); } catch { /* none */ }

// ---- fresh folders, seeded before the server starts ----
rmSync(DESK, { recursive: true, force: true }); rmSync(HOME, { recursive: true, force: true });
mkdirSync(dirname(FLOWFILE), { recursive: true }); mkdirSync(DESK, { recursive: true }); mkdirSync(SHOTS, { recursive: true });
writeFileSync(FLOWFILE, 'medium\n');
const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8'));
Object.assign(cfg, { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], host: '0.0.0.0', allowedHosts: ['192.168.1.50'] });
delete cfg.loginCommand; delete cfg.repos;
writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));
const store = openStore(join(DESK, 'desk.sqlite'), cfg);
store.createTicket({ ownerWords: 'advanced ticket', repo: 'dev-desk' }, 'owner');
store.createTicket({ ownerWords: 'medium ticket', repo: 'dev-desk' }, 'owner');
store.close();
const N = Date.now();
const db = new DatabaseSync(join(DESK, 'desk.sqlite')); listAgents(db);
const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
  VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
const M = { fable: 'claude-fable-5-2', opus: 'claude-opus-5-5', sonnet: 'claude-sonnet-5-5', haiku: 'claude-haiku-4-5' };
let n = 0;
const agent = (name, ticket, model, minAgo) => { const s = N - minAgo * MIN; ins.run(`e2e${++n}`, 'S0', 'S0', 'helper', name, name, ticket, M[model], 'ended', null, s, s + 60_000, N, null); };
agent('plan T-0001 r1: a', 'T-0001', 'fable', 95); agent('check T-0001 r1: a', 'T-0001', 'fable', 93); agent('build T-0001: W1 a', 'T-0001', 'sonnet', 90);
agent('plan T-0002 r1: b', 'T-0002', 'fable', 50); agent('check T-0002 r1: b', 'T-0002', 'opus', 48); agent('build T-0002: W1 b', 'T-0002', 'sonnet', 45);
agent('test T-0002: W1 b', 'T-0002', 'sonnet', 45); agent('run T-0002 r1: W1 b', 'T-0002', 'haiku', 40); agent('build T-0002: W2 b', 'T-0002', 'opus', 44);
db.close();
writeFileSync(join(DESK, 'chain-flow-log.jsonl'), JSON.stringify({ at: N - 60 * MIN, flow: 'medium', by: 'owner' }) + '\n');

// ---- the stack, detached ----
const logFd = openSync(join(SCR, 'stack.log'), 'w');
const child = spawn('node', ['--no-warnings', 'src/server.mjs'], { cwd: WT, detached: true, stdio: ['ignore', logFd, logFd],
  env: { ...process.env, HOME, DESK_HOME: DESK, DESK_PORT: String(PORT) } });
child.unref(); writeFileSync(join(SCR, 'stack.pid'), String(child.pid));
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/board', { headers: { 'x-desk-user': 'owner' } })).ok) break; } catch { /* not yet */ } await sleep(500); }

// ---- the steps ----
const browser = await chromium.launch();
let passed = 0;
async function step(name, fn) { try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); } }
async function open(user) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }});
  const p = await ctx.newPage(); await p.goto(BASE + '/', { waitUntil: 'load' });
  await p.waitForSelector('#me option', { state: 'attached' });
  // /api/people hides the manager (config.agents), so a non-owner is picked by adding the option the way a person's browser never would
  await p.evaluate((u) => { const me = document.getElementById('me'); if (![...me.options].some((o) => o.value === u)) me.add(new Option(u, u)); me.value = u; me.dispatchEvent(new Event('change')); }, user);
  await p.waitForTimeout(1200);
  return p;
}
const eq = (a, b, w) => { if (a !== b) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
const shot = (p, f) => p.screenshot({ path: join(SHOTS, f) });
const page = await open('owner');

await step('01 header flow medium', async () => {
  await page.waitForSelector('#flowSw:not([hidden])');
  if (!(await page.textContent('#flowSw')).includes('Flow')) throw new Error('no Flow label');
  await page.waitForSelector('#flowSw [data-flow="medium"][aria-pressed="true"]');
  await shot(page, '01-header-flow-medium.png');
});
await step('02 graph ticket flows', async () => {
  if (await page.$('[data-card="activity"].narrow')) await page.click('#stripR');
  await page.waitForSelector('[data-show="all"]'); await page.click('[data-show="all"]'); // seeded agents are all ended: Active now shows none
  await page.waitForSelector('.fnode', { timeout: 20000 }); await page.waitForTimeout(2500);
  const t = (await page.$$eval('.fgraph text', (a) => a.map((x) => x.textContent))).join('|').toUpperCase();
  for (const w of ['TICKET · MEDIUM', 'TICKET · ADVANCED']) if (!t.includes(w)) throw new Error(`missing ${w}`);
  await shot(page, '02-graph-ticket-flows.png');
});
await step('03 mismatch nodes', async () => {
  const nodes = await page.$$eval('.fnode.mismatch', (a) => a.map((x) => x.textContent.toUpperCase()));
  eq(nodes.length, 2, 'mismatch count');
  if (!nodes.some((t) => t.includes('WANTS OPUS')) || !nodes.some((t) => t.includes('WANTS SONNET'))) throw new Error('words ' + nodes.join('|'));
  const ok = await page.$$eval('.fnode', (a) => a.filter((x) => /build/i.test(x.textContent) && /T-0002/.test(x.textContent) && /W1/.test(x.textContent) && /sonnet/i.test(x.textContent)).map((x) => x.classList.contains('mismatch')));
  if (ok.some(Boolean)) throw new Error('T-0002 build W1 is flagged');
  await page.locator('.fnode.mismatch').first().scrollIntoViewIfNeeded(); await shot(page, '03-mismatch-node.png');
});
await step('04 legend four models', async () => {
  const l = await page.textContent('.flegend');
  for (const w of ['Fable', 'Opus', 'Sonnet', 'Haiku', 'Wrong model for flow']) if (!l.includes(w)) throw new Error(`legend lacks ${w}`);
  if (!l.trim().endsWith('Blocked')) throw new Error('legend does not end with Blocked: ' + l.trim().slice(-30));
  await page.locator('.flegend').scrollIntoViewIfNeeded(); await shot(page, '04-legend-four-models.png');
});
await step('05 switch advanced', async () => {
  await page.click('#flowSw [data-flow="advanced"]');
  await page.waitForSelector('#flowSw [data-flow="advanced"][aria-pressed="true"]');
  eq(rd(FLOWFILE), 'advanced', 'QServer file'); eq(rd(OUTBOX), 'advanced', 'outbox');
  eq((await page.textContent('#flowSw [data-flow-mac]')).trim(), 'Mac not reporting', 'mac word');
  await shot(page, '05-switch-advanced.png');
  await page.click('#flowSw [data-flow="medium"]');
  await page.waitForSelector('#flowSw [data-flow="medium"][aria-pressed="true"]');
  eq(rd(FLOWFILE), 'medium', 'back to medium');
});
await step('06 non-owner', async () => {
  const p = await open('manager');
  await p.waitForSelector('#flowSw:not([hidden])');
  for (const f of ['medium', 'advanced']) eq(await p.$eval(`#flowSw [data-flow="${f}"]`, (b) => b.disabled), true, `${f} disabled`);
  await shot(p, '06-non-owner.png');
});

const top = await page.evaluate(() => document.getElementById('cards').getBoundingClientRect().top / 1080);
console.log(`working area starts at ${(top * 100).toFixed(1)}% of 1080`);
if (!(top < 0.15)) { passed = Math.min(passed, 5); console.log('FAIL working area starts at or below 15%'); }
await browser.close();
console.log('TRY URL http://192.168.1.50:5003/');
console.log(`steps passed: ${passed} of 6`);
process.exit(passed < 6 ? 1 : 0);
