// FLW-T46 e2e [sev:high] Dev Desk T-0121: the rewrite disk, the step shapes and the shapes legend on a scratch stack (own HOME and desk folder).
// red on 14a415b: steps 01 to 05 draw 2 rewrite disks where only ticket A's one is wanted, so the shape counts, the legend and the model colours miss (strict-mode clash on .fnode[data-shape=rewrite]); the same on the merged page.
// Delta 2026-12-29 (T-0324, class b): the Activity card is not shown beside the Board any more; the step reaches Activity by the side tab #stripR (D11). What it checks is unchanged.
// Owner words (2026-12-13, verbatim): "build the prompt rewrite step first with opus medium ... one of the nodes before the planning ... visible in the graph ... a smaller circular disk with rewrite kind of a remark ... different shapes for different kind of operations. So reviewing ... building ... testing ... test cases ... planning ... input ... reprompting will be separate ... a set of catalog for these, and then represent that in dev desk accordingly."
// Run by hand after W2 and W3 are committed: node e2e/rewrite-shapes-page.mjs
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder), DESK_E2E_PORT (free port); optional DESK_E2E_HOST (default 127.0.0.1), DESK_E2E_ALLOWED_HOSTS (comma list).
// Re-pin 12-29 (T-0389): step 03 reads the Shapes key as .fshapekey:not(.fnamekey): the page now has a second closed key (Names) with the same class, and a strict locator would stop. Earlier ask (12-13, the shapes legend) holds, same check.
// Never reads or writes the real ~/.claude, never touches a live port. Leaves the stack running (pid in <scratch>/stack.pid); stops only its own earlier pid.
import { createRequire } from 'node:module';
import { rmSync, mkdirSync, writeFileSync, readFileSync, openSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';

for (const k of ['PLAYWRIGHT_DIR', 'DESK_E2E_SCRATCH', 'DESK_E2E_PORT']) if (!process.env[k]) { console.log(`need env ${k}`); process.exit(2); }
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test');
const WT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { openStore } = await import(join(WT, 'src/store.mjs'));
const { listAgents } = await import(join(WT, 'src/collector.mjs'));
const SCR = process.env.DESK_E2E_SCRATCH, PORT = Number(process.env.DESK_E2E_PORT);
const HOST = process.env.DESK_E2E_HOST || '127.0.0.1';
const ALLOWED = (process.env.DESK_E2E_ALLOWED_HOSTS || '').split(',').map((s) => s.trim()).filter(Boolean);
const HOME = join(SCR, 'home'), DESK = join(SCR, 'desk'), SHOTS = join(SCR, 'shots');
const BASE = `http://127.0.0.1:${PORT}`;
const MIN = 60_000;

try { process.kill(Number(readFileSync(join(SCR, 'stack.pid'), 'utf8')), 'SIGTERM'); await sleep(800); } catch { /* none */ }
const busy = await new Promise((res) => { const s = net.connect(PORT, '127.0.0.1'); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); });
if (busy) { console.log(`port ${PORT} is busy`); process.exit(2); }

// ---- fresh folders, seeded before the server starts ----
rmSync(DESK, { recursive: true, force: true }); rmSync(HOME, { recursive: true, force: true });
mkdirSync(join(HOME, '.claude', 'hooks'), { recursive: true }); mkdirSync(DESK, { recursive: true }); mkdirSync(SHOTS, { recursive: true });
writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'medium\n');
const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8'));
Object.assign(cfg, { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], host: HOST, allowedHosts: ALLOWED });
delete cfg.loginCommand; delete cfg.repos;
writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));
const store = openStore(join(DESK, 'desk.sqlite'), cfg);
store.createTicket({ ownerWords: 'ticket with a rewrite', repo: 'dev-desk' }, 'owner1');
store.createTicket({ ownerWords: 'ticket without a rewrite', repo: 'dev-desk' }, 'owner1');
store.close();
const N = Date.now();
const db = new DatabaseSync(join(DESK, 'desk.sqlite')); listAgents(db);
const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
  VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
const M = { fable: 'claude-fable-5-2', opus: 'claude-opus-5-5', sonnet: 'claude-sonnet-5-5', haiku: 'claude-haiku-4-5' };
let n = 0;
const agent = (name, ticket, model, minAgo) => { const s = N - minAgo * MIN; ins.run(`e2e${++n}`, 'S0', 'S0', 'helper', name, name, ticket, M[model], 'ended', null, s, s + 30_000, N, null); };
agent('rewrite T-0001: alpha brief', 'T-0001', 'opus', 58); agent('plan T-0001 r1: alpha plan', 'T-0001', 'fable', 56); agent('check T-0001 r1: alpha check', 'T-0001', 'opus', 54);
agent('plan T-0001 r2: alpha replan', 'T-0001', 'opus', 52); agent('check T-0001 r2: alpha recheck', 'T-0001', 'opus', 50); agent('context T-0001 r2: alpha context', 'T-0001', 'sonnet', 48);
agent('build T-0001: W1 alpha build', 'T-0001', 'sonnet', 45); agent('test T-0001: W1 alpha tests', 'T-0001', 'sonnet', 45); agent('run T-0001 r1: W1 alpha run', 'T-0001', 'haiku', 40);
agent('review T-0001: alpha code', 'T-0001', 'opus', 35); agent('final T-0001 r1: alpha final', 'T-0001', 'opus', 30); agent('rework T-0001 r1: alpha fix', 'T-0001', 'sonnet', 25);
agent('plan T-0002 r1: beta plan', 'T-0002', 'fable', 20); agent('check T-0002 r1: beta check', 'T-0002', 'fable', 18);
db.close();

// ---- the stack, detached ----
const logFd = openSync(join(SCR, 'stack.log'), 'w');
const child = spawn('node', ['--no-warnings', 'src/server.mjs'], { cwd: WT, detached: true, stdio: ['ignore', logFd, logFd],
  env: { ...process.env, HOME, DESK_HOME: DESK, DESK_PORT: String(PORT) } });
child.unref(); writeFileSync(join(SCR, 'stack.pid'), String(child.pid));
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/board', { headers: { 'x-desk-user': 'owner1' } })).ok) break; } catch { /* not yet */ } await sleep(500); }

// ---- the steps ----
const browser = await chromium.launch();
let passed = 0, total = 0;
async function step(name, fn) { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); } }
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
const page = await ctx.newPage(); await page.goto(BASE + '/', { waitUntil: 'load' });
await page.waitForSelector('#me option', { state: 'attached' });
await page.evaluate(() => { const me = document.getElementById('me'); me.value = 'owner1'; me.dispatchEvent(new Event('change')); });
await page.waitForTimeout(1200);
if (await page.$('[data-card="activity"].narrow')) await page.click('#stripR');
await page.waitForSelector('[data-show="all"]'); await page.click('[data-show="all"]');
await page.waitForSelector('.fnode', { timeout: 20000 }); await page.waitForTimeout(2500);
const shot = (f) => page.screenshot({ path: join(SHOTS, f) });
const byText = (shape, word) => page.locator(`.fnode[data-shape="${shape}"]`).filter({ hasText: word }).first();
const box = async (loc) => { const b = await loc.locator('.fbox').boundingBox(); if (!b) throw new Error('no box'); return b; };

await step('01 input rewrite plan', async () => {
  const rw = page.locator('.fnode[data-shape="rewrite"]'); if ((await rw.count()) !== 1) throw new Error(`rewrite disks: ${await rw.count()}`);
  const plan = byText('plan', 'alpha plan'); const rb = await box(rw), pb = await box(plan);
  if (!(rb.x + rb.width <= pb.x)) throw new Error('disk is not left of plan r1');
  if (!(rb.width < pb.width && rb.height < pb.height)) throw new Error('disk is not smaller than the plan card');
  const wb = await rw.locator('.fdisk').boundingBox(); if (!(wb.width <= rb.width * 0.8)) throw new Error(`REWRITE word ${wb.width.toFixed(1)} px touches the ${rb.width} px disk edge`);
  const id = await rw.getAttribute('data-node'); if ((await page.locator(`[data-edge^="${id}>"]`).count()) < 1) throw new Error('no edge out of the disk');
  if ((await page.locator('.fnode[data-shape="input"]').count()) < 1) throw new Error('no input shape');
  const heads = await page.locator('.fcolhead').evaluateAll((a) => a.map((x) => { const b = x.getBBox(); return { t: x.textContent, l: b.x, r: b.x + b.width }; }).sort((p, q) => p.l - q.l));
  heads.forEach((h, i) => { const nx = heads[i + 1]; if (!nx || h.r <= nx.l) return; if (h.t === 'REWRITE') throw new Error(`REWRITE head ends ${h.r.toFixed(1)} past "${nx.t}" at ${nx.l.toFixed(1)}`); console.log(`info: head overlap ${h.t} / ${nx.t}`); });
  const fw = (await page.locator('.fsearch').first().boundingBox())?.width ?? 0; if (!(fw >= 110)) throw new Error(`Find box ${fw.toFixed(0)} px wide, want >= 110`);
  await shot('01-input-rewrite-plan.png');
});
await step('02 all shapes', async () => {
  const shapes = new Set(await page.locator('.fnode[data-shape]').evaluateAll((a) => a.map((x) => x.dataset.shape)));
  if (shapes.size !== 12) throw new Error(`distinct data-shape ${shapes.size}: ${[...shapes]}`);
  await shot('02-all-shapes.png');
});
await step('03 legend shapes', async () => {
  const key = page.locator('.fshapekey:not(.fnamekey)'); const t = await key.textContent();
  for (const w of ['Input', 'Rewrite', 'Plan', 'Re-prompt', 'Check', 'Context', 'Build', 'Test cases', 'Test run', 'Review', 'Final', 'Rework']) if (!t.includes(w)) throw new Error(`legend lacks ${w}`);
  if ((await page.locator('.fshapekey svg').count()) !== 0) throw new Error('svg inside .fshapekey');
  const clips = await page.locator('.fshapekey .fshapeicon').evaluateAll((a) => a.map((x) => getComputedStyle(x).clipPath)); if (clips.length !== 12 || clips.some((c) => !c || c === 'none')) throw new Error(`fshapeicon clip-path: ${clips.length} icons, ${clips.filter((c) => c === 'none' || !c).length} unclipped`);
  if (await key.evaluate((e) => e.open)) throw new Error('shapes key is open by default');
  await key.locator('summary').click(); if (!(await key.evaluate((e) => e.open))) throw new Error('summary click did not open the key');
  await key.scrollIntoViewIfNeeded(); await shot('03-legend-shapes.png');
  // r2 F1: Esc and an outside click close the open key (DeskOverlay)
  await page.keyboard.press('Escape'); await sleep(150); if (await key.evaluate((e) => e.open)) throw new Error('Esc left the shapes key open');
  await key.locator('summary').click(); if (!(await key.evaluate((e) => e.open))) throw new Error('key did not reopen');
  await page.mouse.click(1000, 900); await sleep(150); if (await key.evaluate((e) => e.open)) throw new Error('outside click left the shapes key open');
  // r2 F2: the closed summary overlaps no legend item at 1920 and 1280
  for (const w of [1920, 1280]) {
    await page.setViewportSize({ width: w, height: 1080 }); await sleep(200);
    const hit = await page.evaluate(() => { const r = document.querySelector('.fshapekey > summary').getBoundingClientRect();
      return [...document.querySelectorAll('.flegend > span')].filter((x) => { const b = x.getBoundingClientRect(); return b.width && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top; }).map((x) => x.textContent); });
    if (hit.length) throw new Error(`Shapes summary overlaps legend at ${w}: ${hit}`);
  }
  await page.setViewportSize({ width: 1920, height: 1080 }); await sleep(200);
  // r2 F3: a visible disclosure marker
  const mark = await page.evaluate(() => getComputedStyle(document.querySelector('.fshapekey > summary'), '::before').content); if (!/\u25B8|▸/.test(mark)) throw new Error(`no disclosure marker: ${mark}`);
  await key.locator('summary').click(); await key.scrollIntoViewIfNeeded(); await shot('03-legend-shapes.png'); await key.locator('summary').click();
});
await step('04 model colours', async () => {
  const has = async (loc, c) => (await loc.getAttribute('class')).split(/\s+/).includes(c);
  if (!(await has(page.locator('.fnode[data-shape="rewrite"]'), 'm-opus'))) throw new Error('disk is not m-opus');
  if (!(await has(byText('plan', 'alpha plan'), 'm-fable'))) throw new Error('plan r1 is not m-fable');
  if (!(await has(byText('testrun', 'alpha run'), 'm-haiku'))) throw new Error('run is not m-haiku');
  await shot('04-model-colours.png');
});
await step('05 old ticket no rewrite', async () => {
  const beta = await page.locator('.fnode[data-shape="plan"]').filter({ hasText: 'beta plan' }).count(); if (beta !== 1) throw new Error('ticket B plan missing');
  const by = await page.locator('.fnode[data-shape="rewrite"]').evaluateAll((a) => a.length); if (by !== 1) throw new Error(`rewrite disks overall ${by}, want only ticket A's`);
  const box1 = await box(page.locator('.fnode[data-shape="rewrite"]')), betaPlan = await byText('plan', 'beta plan').locator('.fbox').boundingBox();
  if (!(betaPlan.y > box1.y + box1.height)) throw new Error('ticket B band is not below ticket A band');
  await shot('05-old-ticket-no-rewrite.png');
});
await step('06 dark', async () => { console.log('dark: no switch, skipped'); });

const top = await page.evaluate(() => ({ graph: document.querySelector('.fgraph').getBoundingClientRect().top / 1080, cards: document.getElementById('cards').getBoundingClientRect().top / 1080 }));
const GRAPH_TOP_MAX = 0.15; // Δ 2026-12-13 (T-0122): hard gate, was the 23.1% base
console.log(`graph canvas starts at ${(top.graph * 100).toFixed(1)}% of 1080 (hard gate: at or under 15.0%); #cards at ${(top.cards * 100).toFixed(1)}%`);
total++; if (top.graph <= GRAPH_TOP_MAX + 0.0005) passed++; else console.log('FAIL graph canvas starts below 15% of 1080');
await browser.close();
console.log(`TRY URL http://${HOST === '0.0.0.0' ? '<lan address>' : HOST}:${PORT}/  shots in ${SHOTS}`);
console.log(`steps passed: ${passed} of ${total}`);
process.exit(passed < total ? 1 : 0);
