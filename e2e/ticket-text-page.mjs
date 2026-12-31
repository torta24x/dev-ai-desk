// FLW-T57 e2e [sev:high] Dev Desk T-0122: ticket text (folded panel, one-line summary on cards) and the Activity graph top, on a scratch stack (own HOME and desk folder).
// Re-pinned 2026-12-30 (T-0396): the Board has the roomy Comfortable card by default now; this script looks at today's three-line tile, so an init script sets the density Compact for each person (key desk-board:<name>).
// red on bc500e6: step 04 (graph top: legend shows 0 items while More is visible) and step 06 (at 1280 the WINDOW box ends past the bar); the same on the merged page.
// Delta 2026-12-29 (T-0324, class b): the Activity card is not shown beside the Board any more; the step reaches Activity by the side tab #stripR or #stripL (D11). What it checks is unchanged.
// Owner words (2026-12-13, verbatim): "Also reduce the text overall in the tickets"
// Design words (owner 12-12): "put chunks in front of the user, not everything ... the 70% is where the person should be working ... the tab has to be on top"
// Re-pinned 2026-12-29 (T-0324), steps 01 to 03: the ask of 13 Dec in its new shape. A card is three lines and has no summary; the summary of the ticket and the owner words are open
//   in the part What of the panel, and the folds are Prompt, Acceptance and History. Needs the card hunks in public/index.html (test/helpers/crd-hunks.mjs).
// Run by hand after W2 and W3 are committed: node e2e/ticket-text-page.mjs
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder), DESK_E2E_PORT (free port); optional DESK_E2E_HOST (default 127.0.0.1), DESK_E2E_ALLOWED_HOSTS (comma list).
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
cfg.public = { ...cfg.public, host: '127.0.0.1', port: PORT + 1 }; // Delta 2026-12-29 (T-0324): the example names the port of a live desk
writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));
const store = openStore(join(DESK, 'desk.sqlite'), cfg);
const LONG = 'Rework the slab quantity takeoff so that every slab piece read from the drawing carries its thickness and its level and shows in the estimate sheet without the manual column fix the site team does today';
const a = store.createTicket({ ownerWords: 'ticket with a rewrite', repo: 'dev-desk' }, 'owner1');
const b = store.createTicket({ name: 'Long ticket', ownerWords: LONG, prompt: 'Build the takeoff test first, then wire it into the sheet.', acceptance: 'Sheet shows thickness and level for every slab piece.', repo: 'dev-desk' }, 'owner1');
store.update(b.key, { version: 'R1', category: 'Estimation', feature: 'Slabs', agent: 'agent1', model: 'opus', branch: 'feature/t-0002', fields: { repeatCheck: 'clear' } }, 'owner1');
store.move(b.key, 'ready', 'owner1'); store.move(b.key, 'building', 'owner1');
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
const child = spawn('node', ['--no-warnings', 'src/server.mjs'], { cwd: WT, detached: true, // Delta 2026-12-29 (T-0324): no DESK_ word of the shell goes along, it may name the config of a live desk
  stdio: ['ignore', logFd, logFd],
  env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DESK_'))), HOME, DESK_HOME: DESK, DESK_CONFIG: join(DESK, 'config.json'), DESK_PORT: String(PORT) } });
child.unref(); writeFileSync(join(SCR, 'stack.pid'), String(child.pid));
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/board', { headers: { 'x-desk-user': 'owner1' } })).ok) break; } catch { /* not yet */ } await sleep(500); }

// ---- the steps ----
const browser = await chromium.launch();
let passed = 0, total = 0;
async function step(name, fn) { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); } }
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
await ctx.addInitScript(() => { try { for (const n of ['owner1', 'guest1', 'agent1', 'viewer1', 'manager']) localStorage.setItem('desk-board:' + n, JSON.stringify({ density: 'compact', fields: [] })); } catch { /* blocked storage: defaults */ } }); // T-0396 re-pin
const page = await ctx.newPage(); await page.goto(BASE + '/', { waitUntil: 'load' });
await page.waitForSelector('#me option', { state: 'attached' });
await page.evaluate(() => { const me = document.getElementById('me'); me.value = 'owner1'; me.dispatchEvent(new Event('change')); });
await page.waitForTimeout(1200);
const shot = (f) => page.screenshot({ path: join(SHOTS, f) });
const focus = async (id) => { if (await page.$(`[data-card="${id}"].narrow`)) await page.click(id === 'activity' ? '#stripR' : '#stripL'); await page.waitForTimeout(600); };
const longCard = () => page.locator('.card').filter({ hasText: 'Long ticket' }).first();

const line1 = () => page.evaluate(() => { const r = (s) => document.querySelector(s)?.getBoundingClientRect(); const tb = r('.ftoolbar'), tm = r('.fts-time'), fs = document.querySelector('.fsearch');
  const q = [...document.querySelectorAll('.ftline:not(.ftline2) > .ftsec, .ftline:not(.ftline2) > .ftsec > *')].map((x) => [x, x.getBoundingClientRect()]).filter(([, b]) => b.width);
  const bad = []; q.forEach(([x, a], i) => q.slice(i + 1).forEach(([y, b]) => { if (!x.contains(y) && !y.contains(x) && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) bad.push(`${x.className || x.tagName}/${y.className || y.tagName}`); }));
  return { overlap: bad, find: fs.getBoundingClientRect().width, findCut: fs.scrollWidth > fs.clientWidth + 0.5, timeRight: tm.right, barRight: tb.right, top: r('.fgraph').top, crumbs: [...document.querySelectorAll('.crumb')].map((c) => c.textContent) }; });
const line1Gate = (m, label) => { if (m.overlap.length) throw new Error(`${label}: line 1 items overlap: ${m.overlap.join(', ')}`);
  if (!(m.find >= 110)) throw new Error(`${label}: Find ${m.find.toFixed(0)} px, want >= 110`); if (m.timeRight > m.barRight + 0.5) throw new Error(`${label}: WINDOW right ${m.timeRight.toFixed(0)} past bar ${m.barRight.toFixed(0)}`); };
await focus('board');
const boardTop = await page.evaluate(() => document.getElementById('board').getBoundingClientRect().top / 1080);
console.log(`info: #board starts at ${(boardTop * 100).toFixed(1)}% of 1080`);
await step('01 board cards', async () => {
  const bad = await page.locator('.card').evaluateAll((cs) => cs.flatMap((c) => [...c.children].map((k) => k.className.split(/\s+/)[0]).filter((k) => !['cline'].includes(k))));
  if (bad.length) throw new Error(`card children other than its three lines: ${[...new Set(bad)]}`);
  const n = await page.locator('.card').evaluateAll((cs) => cs.filter((c) => c.children.length !== 3).length); if (n) throw new Error(`${n} cards have not three lines`);
  const h = (await longCard().boundingBox()).height; if (!(h <= 84)) throw new Error(`the long card is ${h.toFixed(1)} px high, want at most 84`);
  if ((await longCard().textContent()).includes('Rework the slab')) throw new Error('the owner words are on the card');
  await shot('01-board-cards.png');
});
await step('02 panel folded', async () => {
  await longCard().click(); await page.waitForSelector('.panel.open .pbody', { timeout: 10000 });
  const first = await page.locator('.panel.open .pbody').evaluate((b) => { const q = b.querySelector('[data-cat="what"] .quote'); return { words: q?.textContent ?? '', shown: !!q?.getBoundingClientRect().height, fold: !!q?.closest('details') }; });
  if (!first.words.startsWith('Rework the slab') || !first.shown || first.fold) throw new Error(`the owner words are open in What: ${JSON.stringify(first)}`);
  const folds = await page.locator('.panel.open details[data-fold]').evaluateAll((a) => a.map((d) => ({ f: d.dataset.fold, open: d.open })));
  if (folds.map((x) => x.f).filter((f) => f !== 'other').join() !== 'prompt,acceptance,history' || folds.some((x) => x.open)) throw new Error(`folds ${JSON.stringify(folds)}`);
  if (await page.locator('.panel.open details[data-fold="prompt"] > :not(summary)').first().isVisible()) throw new Error('Prompt body is visible while folded');
  await page.waitForFunction(() => Math.abs(document.querySelector('.panel.open').getBoundingClientRect().left) < 0.5, null, { timeout: 5000 });
  await shot('02-panel-folded.png');
});
await step('03 panel prompt open', async () => {
  await page.locator('.panel.open details[data-fold="prompt"] > summary').click(); await page.waitForTimeout(200);
  if (!(await page.locator('.panel.open details[data-fold="prompt"] > :not(summary)').first().isVisible())) throw new Error('Prompt text not visible after opening');
  const open = await page.locator('.panel.open details[data-fold]').evaluateAll((a) => a.filter((d) => d.open).map((d) => d.dataset.fold));
  if (open.join() !== 'prompt') throw new Error(`open folds: ${open}`);
  await shot('03-panel-prompt-open.png');
});
await step('04 graph top', async () => {
  await page.locator('.panel.open .x').click(); await page.waitForTimeout(400);
  await focus('activity'); await page.waitForSelector('[data-show="all"]'); await page.click('[data-show="all"]');
  await page.waitForSelector('.fnode', { timeout: 20000 }); await page.waitForTimeout(2500);
  const m = await page.evaluate(() => { const r = (s) => document.querySelector(s)?.getBoundingClientRect();
    const sh = r('.fshapekey > summary'); const l2 = [...document.querySelectorAll('.ftline2 *')].filter((x) => !x.children.length && x.textContent.trim()).map((x) => x.getBoundingClientRect());
    return { top: r('.fgraph').top, bar: r('.ftoolbar').height, past: r('[data-past-active]').height, find: r('.fsearch').width,
      legend: [...document.querySelectorAll('.flegend > span')].filter((x) => x.getBoundingClientRect().width).length, more: !!r('[data-legend-more]')?.width,
      clipped: [...document.querySelectorAll('.ftsec .fwin > *')].filter((c) => c.scrollWidth > c.clientWidth + 0.5 || !/\d\s*$/.test(c.textContent.trim()) && /\d/.test(c.textContent)).map((c) => c.textContent.trim()),
      secOverlap: (() => { const q = [...document.querySelectorAll('.ftline:not(.ftline2) > .ftsec, .ftline:not(.ftline2) > .ftsec > *')].map((x) => [x, x.getBoundingClientRect()]).filter(([, b]) => b.width);
        const bad = []; q.forEach(([x, a], i) => q.slice(i + 1).forEach(([y, b]) => { if (!x.contains(y) && !y.contains(x) && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) bad.push(`${x.className || x.tagName}/${y.className || y.tagName}`); })); return bad; })(),
      overlap: !!sh && l2.some((b) => b.width && b.left < sh.right && b.right > sh.left && b.top < sh.bottom && b.bottom > sh.top) }; });
  console.log(`.fgraph top ${m.top.toFixed(0)} px = ${(m.top / 10.8).toFixed(1)}% of 1080; toolbar ${m.bar.toFixed(0)} px; Show past ${m.past.toFixed(0)} px; Find ${m.find.toFixed(0)} px; legend items ${m.legend}`);
  console.log(`shapes overlap line 2: ${m.overlap ? 'yes' : 'no'}`);
  console.log('info: line1 widths ' + JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.ftline:not(.ftline2) > .ftsec')].map((x) => [x.dataset.section, Math.round(x.getBoundingClientRect().width)]).concat([['bar', Math.round(document.querySelector('.ftoolbar').clientWidth)]]))));
  await shot('04-graph-top.png');
  if (m.clipped.length) throw new Error(`summary chips clip their text: ${m.clipped.join(' | ')}`);
  if (m.secOverlap.length) throw new Error(`line 1 items overlap: ${m.secOverlap.join(', ')}`);
  if (m.overlap) throw new Error('shapes key overlaps line 2');
  if (!(m.top <= 162)) throw new Error(`.fgraph top ${m.top.toFixed(0)} px, gate 162`);
  if (!(m.bar <= 100)) throw new Error(`toolbar ${m.bar.toFixed(0)} px, gate 100`);
  if (!(m.past < 26)) throw new Error(`Show past as active is ${m.past.toFixed(0)} px high, not one line`);
  if (!(m.find >= 110)) throw new Error(`Find box ${m.find.toFixed(0)} px, want >= 110`);
  if ((await line1()).findCut) throw new Error('Find placeholder is cut');
  if (m.legend !== 4 || !m.more) throw new Error(`legend items ${m.legend}, More visible ${m.more}`);
});
await step('05 legend more', async () => {
  const top0 = await page.evaluate(() => document.querySelector('.fgraph').getBoundingClientRect().top);
  await page.click('[data-legend-more]'); await page.waitForTimeout(200);
  const hidden = await page.evaluate(() => [...document.querySelectorAll('.flegend > span')].filter((x) => !x.getBoundingClientRect().width).length);
  if (hidden) throw new Error(`${hidden} legend items still hidden after More`);
  const top1 = await page.evaluate(() => document.querySelector('.fgraph').getBoundingClientRect().top);
  if (Math.abs(top1 - top0) > 0.5) throw new Error(`.fgraph moved from ${top0.toFixed(0)} to ${top1.toFixed(0)} px`);
  await shot('05-legend-more.png');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  if (await page.locator('.flegend.open').count()) throw new Error('Esc left the legend open');
});
await step('05b drilled in crumbs', async () => {
  for (const sel of ['.fnode.k-ticket', '.fnode.k-helper']) { const n = page.locator(sel); if (await n.count()) { await n.first().dblclick({ force: true }); await page.waitForTimeout(500); } }
  const m = await line1(); console.log(`info: drilled crumbs ${JSON.stringify(m.crumbs)}, graph top ${m.top.toFixed(0)} px`);
  await shot('05b-drilled-in.png');
  if (m.crumbs.length < 2) throw new Error(`no drill happened, crumbs ${JSON.stringify(m.crumbs)}`);
  const cr = await page.evaluate(() => [...document.querySelectorAll('.fcrumbs .crumb')].map((c) => ({ t: c.textContent.trim(), title: c.getAttribute('title'), cut: c.scrollWidth > c.clientWidth + 0.5 })));
  if (cr[0].cut || cr[0].t !== 'All chains') throw new Error(`first crumb not readable: ${JSON.stringify(cr[0])}`);
  const notitled = cr.filter((c) => c.title !== c.t); if (notitled.length) throw new Error(`crumbs without title = full label: ${JSON.stringify(notitled)}`);
  line1Gate(m, 'drilled 1920'); if (!(m.top <= 162)) throw new Error(`drilled .fgraph top ${m.top.toFixed(0)} px, gate 162`);
});
await step('06 graph top 1280', async () => {
  await page.setViewportSize({ width: 1280, height: 1080 }); await page.waitForTimeout(500);
  const m = await line1(); const hd = await page.evaluate(() => document.querySelector('header').getBoundingClientRect().height);
  console.log(`info: at 1280 .fgraph top ${m.top.toFixed(0)} px, header ${hd.toFixed(0)} px high, Find ${m.find.toFixed(0)} px`);
  await shot('06-graph-top-1280.png'); await page.setViewportSize({ width: 1920, height: 1080 });
  line1Gate(m, '1280');
});
await browser.close();
console.log(`TRY URL http://${HOST === '0.0.0.0' ? '<lan address>' : HOST}:${PORT}/  shots in ${SHOTS}`);
console.log(`steps passed: ${passed} of ${total}`);
process.exit(passed < total ? 1 : 0);
