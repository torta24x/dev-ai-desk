// TBR-T3 e2e [sev:high] Dev Desk T-0127 T-0135: summary chips and one-sided header at 1280 and 1920
// Owner words (T-0127, verbatim): "at 1280 the summary chips scroll inside their own scrollbar and the last visible one is cut; need you (the chip asking the owner to act) is the hidden one. Fix: move need you first and let the row wrap at narrow widths." Lead ruling F1=A: wrap only, need you stays LAST.
// Owner words (T-0135, 2026-12-14, verbatim): "It need to be on one side only, so it doesn't bother. We can have the I am the user Heyman to the right side. Everything else can be on the left side, and ticket can be on the right side again."
// Run: PLAYWRIGHT_DIR=... DESK_E2E_SCRATCH=... DESK_E2E_PORT=4790-4799 [DESK_E2E_SHOTS=...] node e2e/summary-chips-page.mjs
// Own HOME and desk folder in scratch; never reads the live DESK_HOME or ~/.claude; kills its own server at the end.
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
const HOME = join(SCR, 'home'), DESK = join(SCR, 'desk'), SHOTS = process.env.DESK_E2E_SHOTS || join(SCR, 'shots');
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
const child = spawn('node', ['--no-warnings', 'src/server.mjs'], { cwd: WT, detached: true, stdio: ['ignore', logFd, logFd],
  env: { ...process.env, HOME, DESK_HOME: DESK, DESK_PORT: String(PORT) } });
child.unref(); writeFileSync(join(SCR, 'stack.pid'), String(child.pid));
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/board', { headers: { 'x-desk-user': 'owner1' } })).ok) break; } catch { /* not yet */ } await sleep(500); }

// ---- the steps ----
const browser = await chromium.launch();
let passed = 0, total = 0;
async function step(name, fn) { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); } }
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
const page = await ctx.newPage(); await page.goto(BASE + '/', { waitUntil: 'load' });
await page.waitForSelector('#me option', { state: 'attached' });
await page.evaluate(() => { const me = document.getElementById('me'); me.value = 'owner1'; me.dispatchEvent(new Event('change')); });
await page.waitForSelector('#flowSw:not([hidden])', { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(1200);
const shot = (f) => page.screenshot({ path: join(SHOTS, f) });
const LEFT = ['title', 'deskTab', 'flowTab', 'sysTab', 'actBtn', 'accBtn', 'filtBtn', 'usageTab', 'flowSw'];
const box = (sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; }, sel);
const widths = [[1920, ''], [1280, '']];

async function headerSteps(W) {
  await page.click("#deskTab"); await page.waitForTimeout(300); // Δ 2026-12-15 (T-0127 r1 nit): header shot shows the Board tab
  await page.setViewportSize({ width: W, height: 1080 }); await page.waitForTimeout(500);
  await step(`H1 header one side at ${W}`, async () => {
    const m = await page.evaluate((left) => {
      const r = (e) => e.getBoundingClientRect(); const lab = document.getElementById('me').closest('label'); const L = r(lab);
      const vis = (id) => { const e = document.getElementById(id); return e && !e.hidden && r(e).width ? r(e) : null; };
      const hr = document.querySelector('.hright'); const hb = hr ? r(hr) : null; const nb = r(document.getElementById('newBtn')); const hd = r(document.querySelector('header'));
      const lefts = left.map((id) => [id, vis(id)]).filter(([, b]) => b);
      const rightKids = hr ? [...hr.children].filter((c) => !c.hidden && r(c).width).map((c) => c.id || c.tagName) : [];
      return { lab: { l: L.left, t: L.top, b: L.bottom }, lefts: lefts.map(([id, b]) => ({ id, r: b.right, t: b.top, b: b.bottom })), hb: hb && { b: hb.bottom }, rightKids, gap: hd.right - nb.right, hdH: hd.height, tops: [...new Set(lefts.map(([, b]) => Math.round(b.top / 12)))].length };
    }, LEFT);
    console.log(`info: ${W} header ${m.hdH.toFixed(0)} px high, ${m.tops} row(s) of left controls`);
    if (!m.hb) throw new Error('no .hright group');
    if (W >= 1920) {
      const bad = m.lefts.filter((x) => !(x.r < m.lab.l)).map((x) => x.id); if (bad.length) throw new Error(`left controls not left of I am: ${bad}`);
      const ts = m.lefts.map((x) => x.t).concat(m.lab.t); if (Math.max(...ts) - Math.min(...ts) > 12) throw new Error('header controls not on one row');
      if (!(m.hdH <= 48)) throw new Error(`header ${m.hdH.toFixed(0)} px high, gate 48`);
    } else {
      const bad = m.lefts.filter((x) => x.t < m.lab.b && x.b > m.lab.t && !(x.r < m.lab.l)).map((x) => x.id); if (bad.length) throw new Error(`controls on the label row not left of I am: ${bad}`);
      if (m.lefts.some((x) => m.hb.b < x.b - 0.5)) throw new Error('right group is not on the last header row');
    }
    if (m.rightKids.join() !== 'LABEL,newBtn') throw new Error(`visible in the right group: ${m.rightKids}`);
    if (!(m.gap >= 0 && m.gap <= 24)) throw new Error(`New ticket ${m.gap.toFixed(0)} px from the header right edge, want 0..24`);
  });
  await step(`H2 header no overlap, no clip at ${W}`, async () => {
    const m = await page.evaluate(() => {
      const els = [...document.querySelectorAll('header button, header select, header label, header h1, header a')].filter((e) => !e.hidden && e.id !== 'count' && !e.closest('[hidden]') && e.getBoundingClientRect().width);
      const bad = []; els.forEach((a, i) => els.slice(i + 1).forEach((b) => { if (a.contains(b) || b.contains(a)) return; const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
        if (x.left < y.right - 0.5 && y.left < x.right - 0.5 && x.top < y.bottom - 0.5 && y.top < x.bottom - 0.5) bad.push(`${a.id || a.tagName}/${b.id || b.tagName}`); }));
      const clip = els.filter((e) => e.scrollWidth > e.clientWidth + 0.5).map((e) => e.id || e.tagName);
      const se = document.scrollingElement; return { bad, clip, sideways: se.scrollWidth > innerWidth };
    });
    if (m.bad.length) throw new Error(`overlap: ${m.bad}`); if (m.clip.length) throw new Error(`clipped: ${m.clip}`); if (m.sideways) throw new Error('page scrolls sideways');
  });
  await shot(`0${W === 1920 ? 3 : 4}-header-${W}.png`);
}
async function chipSteps(W) {
  await page.setViewportSize({ width: W, height: 1080 }); await page.waitForTimeout(500);
  await step(`C1 Activity opens with chips at ${W}`, async () => {
    if (await page.$('[data-card="activity"].narrow')) await page.click('[data-card="activity"]'); else await page.click('#flowTab');
    await page.waitForSelector('[data-show="all"]', { timeout: 15000 }); await page.click('[data-show="all"]');
    await page.waitForSelector('.fnode', { timeout: 20000 }); await page.waitForTimeout(2500);
    const n = await page.locator('.ftsec .fwin .fpt').count(); if (n < 12) throw new Error(`${n} chips, want >= 12`);
  });
  const m = () => page.evaluate(() => {
    const tb = document.querySelector('.ftoolbar').getBoundingClientRect(); const w = document.querySelector('.ftsec .fwin');
    const kids = [...w.children].map((c) => { const r = c.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, sw: c.scrollWidth, cw: c.clientWidth }; });
    const pts = [...document.querySelectorAll('.ftsec .fwin .fpt')]; const last = pts.at(-1); const lr = last?.getBoundingClientRect();
    return { tb: { l: tb.left, r: tb.right }, kids, wsw: w.scrollWidth, wcw: w.clientWidth, ox: getComputedStyle(w).overflowX, lastK: last?.querySelector('.k')?.textContent.trim(), lastIsLast: last === pts.at(-1) && w.lastElementChild === last,
      lastIn: lr && lr.left >= 0 && lr.right <= innerWidth && lr.left >= tb.left - 0.5 && lr.right <= tb.right + 0.5, rows: new Set(kids.map((k) => Math.round(k.t))).size, top: document.querySelector('.fgraph').getBoundingClientRect().top,
      sideways: document.scrollingElement.scrollWidth > innerWidth };
  });
  await step(`C2 chips stay inside the toolbar, no inner scroll at ${W}`, async () => {
    const x = await m(); const out = x.kids.filter((k) => k.l < x.tb.l - 0.5 || k.r > x.tb.r + 0.5 || k.sw > k.cw + 0.5);
    if (out.length) throw new Error(`${out.length} chip(s) outside the toolbar or cut`); if (x.wsw > x.wcw + 0.5) throw new Error(`.fwin scrollWidth ${x.wsw} > clientWidth ${x.wcw}`);
    if (x.ox !== 'visible') throw new Error(`.fwin overflow-x is ${x.ox}, want visible`);
  });
  await step(`C3 need you is last and visible at ${W}`, async () => {
    const x = await m(); if (x.lastK !== 'need you') throw new Error(`last chip is ${x.lastK}`); if (!x.lastIsLast) throw new Error('need you is not the last child'); if (!x.lastIn) throw new Error('need you outside the viewport or toolbar');
  });
  await step(`C4 no sideways page scroll at ${W}`, async () => { if ((await m()).sideways) throw new Error('page scrolls sideways'); });
  await step(`C5 chip rows at ${W}`, async () => {
    const x = await m(); console.log(`info: ${W} chip rows ${x.rows}, .fgraph top ${x.top.toFixed(0)} px`);
    if (W >= 1920) { if (x.rows !== 1) throw new Error(`${x.rows} chip rows, want 1`); if (!(x.top <= 162)) throw new Error(`.fgraph top ${x.top.toFixed(0)} px, gate 162`); }
  });
  await shot(`0${W === 1920 ? 1 : 2}-chips-${W}.png`);
}
for (const [W] of widths) { await headerSteps(W); await chipSteps(W); }
await page.setViewportSize({ width: 1920, height: 1080 }); await page.waitForTimeout(400);
await step('S1 System tab opens and closes', async () => {
  await page.click('[data-testid="system-tab"]'); await page.waitForTimeout(400);
  if (await page.locator('#systemMain').isHidden()) throw new Error('#systemMain hidden after the click');
  if (!(await page.locator('#cards').isHidden())) throw new Error('#cards still visible');
  if ((await page.getAttribute('#sysTab', 'aria-selected')) !== 'true') throw new Error('#sysTab not selected');
  await page.click('#deskTab'); await page.waitForTimeout(400);
  if (!(await page.locator('#systemMain').isHidden())) throw new Error('#systemMain still visible on Board');
});
await browser.close();
try { process.kill(-child.pid, 'SIGTERM'); } catch { try { process.kill(child.pid, 'SIGTERM'); } catch { /* gone */ } }
try { rmSync(join(SCR, 'stack.pid')); } catch { /* none */ }
console.log(`steps passed: ${passed} of ${total}`);
process.exit(passed < total ? 1 : 0);
