// GSH-T1 GSH-T2 GSH-T3 GSH-T4 GSH-T5 GSH-T8 [sev:high] Dev Desk T-0137 / T-0138 / T-0139: the new card look and the hover card in a real browser at 1920x1080, 5 shots.
// Owner words (2026-12-15, verbatim): "I believe the dev des icons for nodes can be still more creative. They still seem
// pretty much the same. In fact, I would say that is to be done for sure. I'm thinking we have 2 lines. So rather than
// having 2 different contexts, you can have the same context in 2 lines wrapped up, so that it is much more clearer to
// understand what is exactly happening with that node. Right now, I'm not able to understand what is happening with
// the node without clicking it, which is kind of a work. Second is when we hover on the node, it should highlight more
// details in simple language."
// GSH-T1 graph-before-1920.png (no look): no .ficon, no .fstory, the build card shows today's two rows.
// GSH-T2 graph-after-1920.png (flow.look r14): class look-r14; every step kind has a 16 px icon inside its card; story lines inside the card; build sentence starts "Building"; 10 distinct shapes; graph top share written to graph-top.txt.
// GSH-T3 graph-hover-1920.png: mouse on the build card: .fhover within 600 ms, 3+ rows, a Who row with the model, inside the viewport and near the card; no jitter; a click leaves no hover card (K1); Escape hides it and the side panel stays shut.
// GSH-T4 graph-focus-hover-1920.png: focus on the run card: .fhover at once, aria-describedby, a Result row "Tests: 41 pass, 2 fail"; focus elsewhere hides it.
// GSH-T5 graph-after-dark-1920.png: icon stroke and story fill differ from the card fill; the hover card background is not white.
// GSH-T8 (T-0137 r2 N1): a card panned off the left edge and one panned above the top still get a hover card whose whole box is inside the stage (the graph stage cut by the Activity card).
// GSH-T6 graph-icons-plan-to-context / build-to-rework / review-to-done -1920.png (T-0137 r2 N2): three close-ups (Fit, then zoom-in steps after Fit; seven cards do not fit one frame there) that together show all ten icons, each at least 14 css px wide, every card and icon inside the frame on all four edges.
// GSH-T7 (T-0137 r1 H1): hover open, then a redraw (Show past as active toggled twice): no page error and the hover card still open or cleanly closed.
// GSH-T4 also (M1): the run card sits right of the 1920 view; its hover card lies inside the view.
// Seams: this worktree's createDeskServer on 127.0.0.1 (first free of 4790-4799), a temp store and an in-memory flow db (every label "ZZ probe"), real Chromium.
// Skips with a reason when Playwright is missing; DD_SHOTS=1 makes that a failure. Shots are kept only when DD_SHOT_DIR is set (T-0137 r1: a plain suite run never overwrites the handoff shots); else they go to a temp folder that is removed.
// Re-pin of the way in, 12-29 (T-0336, side tabs): a person opens Activity by the side tab (#stripR), no longer by pressing the narrow card. Only this line changed; every check of the graph, its shots and its hover is as before. Earlier ask it holds: 12-15 the card look and the hover card (owner words above).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openChainFlow } from '../src/chain-flow.mjs';
import * as K from '../src/collector.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.env.DD_SHOTS === '1';
const KEEP_DIR = process.env.DD_SHOT_DIR || null;
const PORTS = [4790, 4791, 4792, 4793, 4794, 4795, 4796, 4797, 4798, 4799];
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const MIN = 60_000;
const OPUS = 'claude-opus-5-5', SONNET = 'claude-sonnet-5-5', HAIKU = 'claude-haiku-4-5', FABLE = 'claude-fable-5-2';
const T1 = 'T-9401';
const BUILD = 'zz41-bW1', RUN = 'zz41-rnW1';
const STEP_KINDS = ['plan', 'reprompt', 'check', 'context', 'build', 'testwrite', 'testrun', 'review', 'final', 'rework'];

let pw = null;
try { pw = createRequire((process.env.DD_PLAYWRIGHT_ROOT ?? process.cwd()) + '/')('@playwright/test'); } catch { pw = null; } // T-0447: DD_PLAYWRIGHT_ROOT as the other browser tests

function seedStore(dir) {
  const file = join(dir, 'desk.db'); const store = openStore(file, CONFIG);
  store.createTicket({ version: 'Release 2026-12', category: 'Dev Desk', feature: 'Graph', name: `ZZ probe ${T1}`, ownerWords: `ZZ probe ${T1}` }, 'manager');
  const raw = new DatabaseSync(file, { timeout: 5000 });
  raw.exec('PRAGMA foreign_keys = OFF; BEGIN; UPDATE tickets SET id = 9401 WHERE id = 1; UPDATE history SET ticket_id = 9401 WHERE ticket_id = 1; UPDATE claims SET ticket_id = 9401 WHERE ticket_id = 1; COMMIT;');
  raw.close();
  assert.deepEqual(store.list().map((x) => x.key), [T1], 'the board holds the seeded ticket');
  return store;
}
// every step once; build W1 running; run W1 with a result; one blocked helper; build W2 pending (no agent)
function seedDb(now) {
  const db = new DatabaseSync(':memory:'); K.listAgents(db);
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine, doing, result, blocked)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?,?,?,?)`);
  const row = (id, desc, model, extra = {}) => [id, 'S9401', 'zz41-lead', 'helper', desc, T1, model, extra.active ? 'active' : 'ended', extra.prompt ?? null, extra.doing ?? null, extra.result ?? null, extra.blocked ?? null];
  const rows = [['zz41-lead', 'S9401', 'S9401', 'lead', `ZZ probe lead ${T1}`, T1, OPUS, 'ended', null, null, null, null],
    row('zz41-rw', `rewrite ${T1}: ZZ probe brief`, OPUS), row('zz41-p1', `plan ${T1} r1: ZZ probe plan`, FABLE), row('zz41-p2', `plan ${T1} r2: ZZ probe plan again`, OPUS),
    row('zz41-c1', `check ${T1} r1: ZZ probe check`, OPUS), row('zz41-cx', `context ${T1} r1: ZZ probe context`, SONNET),
    row(BUILD, `build ${T1}: W1 ZZ probe build`, SONNET, { active: true, doing: 'Edit public/flow.js', prompt: 'ZZ probe: build the hover card in public/flow.js' }),
    row('zz41-tW1', `test ${T1}: W1 ZZ probe tests`, SONNET), row(RUN, `run ${T1} r1: W1 ZZ probe run`, HAIKU, { result: '41 passed, 2 failed' }),
    row('zz41-rv', `review ${T1}: ZZ probe review`, OPUS), row('zz41-f1', `final ${T1} r1: ZZ probe consolidate`, OPUS), row('zz41-rwk', `rework ${T1} r1: W1 ZZ probe rework`, SONNET),
    row('zz41-bk', 'ZZ probe helper blocked', OPUS, { blocked: 'ZZ probe: waiting for a login that never came' })];
  rows.forEach(([id, session, parent, kind, desc, ticket, model, state, prompt, doing, result, blocked], i) => {
    const started = now - 40 * MIN + i * MIN;
    ins.run(id, session, parent, kind, desc, desc, ticket, model, state, prompt, started, state === 'active' ? now : started + 30_000, now, null, doing, result, blocked);
  });
  return db;
}
async function listenFree(server) {
  for (const port of PORTS) {
    const ok = await new Promise((r) => { server.once('error', () => r(false)); server.listen(port, '127.0.0.1', () => r(true)); });
    if (ok) return port;
  }
  throw new Error(`no free port in ${PORTS[0]}-${PORTS.at(-1)}`);
}
async function startServer({ look = null, tmp }) {
  const now = Date.now(); const dir = mkdtempSync(join(tmp, 'srv-'));
  const store = seedStore(dir);
  const example = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8'));
  const config = { flow: { ...example.flow, rewriteSince: '2026-12-13', ...(look ? { look } : {}) } }; // set here, never written to a repo file
  const chainFlow = openChainFlow({ file: join(dir, 'chain-flow'), logFile: join(dir, 'log.jsonl'), pinned: 'medium' });
  const server = createDeskServer(store, { flow: { db: seedDb(now), config, chainFlow, status: () => ({ runs: 1 }), now: () => Date.now() } });
  const port = await listenFree(server);
  return { base: `http://127.0.0.1:${port}`, stop: () => { server.closeAllConnections(); server.close(); store.close(); } };
}

const sel = (id) => `[data-node="${String(id).replace(/"/g, '\\"')}"]`;
async function settle(page, ms = 700) {
  await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
  for (let i = 0; i < 25; i++) {
    const busy = await page.evaluate(() => document.getAnimations().some((a) => a.playState === 'running' && a.effect?.target?.classList?.contains('fnode')));
    if (!busy) break; await page.waitForTimeout(200);
  }
  await page.waitForTimeout(ms);
}
async function openGraph(page, base) {
  await page.goto(base + '/', { waitUntil: 'load' });
  await page.waitForSelector('#cards .dcard[data-card="activity"]', { state: 'attached' });
  if (await page.$('#cards .dcard.narrow[data-card="activity"]')) await page.click('#stripR'); // Delta 2026-12-29 (T-0336): the narrow card is not pressed any more; the side tab on the right opens Activity (as wire-browser does)
  await page.waitForSelector('[data-show="all"]', { state: 'attached', timeout: 15_000 });
  await page.click('[data-show="all"]');
  await page.waitForSelector('[data-open="ask:T-9401"]', { state: 'attached', timeout: 15_000 }); await page.click('[data-open="ask:T-9401"]', { position: { x: 24, y: 10 } }); // T-0447: All chains is a grid; open the chain first, by a click on its words (under them may be the helpers)
  await page.waitForSelector('[data-node]', { state: 'attached', timeout: 15_000 });
  await page.$eval('[data-past-active]', (c) => { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); }).catch(() => {}); // no card folded
  await settle(page);
}
const rect = (page, s) => page.$eval(s, (e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height }; });
const visibleTip = (page) => page.$$eval('.fhover', (l) => l.filter((e) => !e.hidden && getComputedStyle(e).display !== 'none').length);
async function shot(page, dir, name) {
  const p = join(dir, name); await page.screenshot({ path: p, type: 'png' });
  assert.ok(existsSync(p) && statSync(p).size > 20_000, `${name} exists and is over 20 kB`); return p;
}
async function center(page, id) { const r = await rect(page, `${sel(id)} .fbox`); return { x: r.left + r.w / 2, y: r.top + r.h / 2, r }; }

test('GSH-T1 to T5: the card look and the hover card at 1920 in a real browser, 5 shots', { skip: !pw && !SHOTS ? 'Playwright not found (DD_SHOTS=1 makes this a failure)' : false, timeout: 900_000 }, async (t) => {
  assert.ok(pw, 'DD_SHOTS=1 but Playwright was not found');
  const tmp = mkdtempSync(join(tmpdir(), 'desk-gsh-')); const SHOT_DIR = KEEP_DIR ?? join(tmp, 'shots'); mkdirSync(SHOT_DIR, { recursive: true });
  const stops = []; const written = [];
  const browser = await pw.chromium.launch();
  t.after(async () => { await browser.close(); for (const s of stops) s(); rmSync(tmp, { recursive: true, force: true }); console.log(`GSH shots: ${written.join(' ')}`); });
  const A = await startServer({ tmp }); stops.push(A.stop);
  const B = await startServer({ look: 'r14', tmp }); stops.push(B.stop);
  const mk = async (base, { scheme = 'light', dsf = 1 } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: dsf, colorScheme: scheme });
    await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner'); } catch {} });
    const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.on('pageerror', (e) => t.diagnostic(`page error: ${e?.message ?? e}`)); return { ctx, page, base };
  };
  const keep = async (page, name) => { written.push(await shot(page, SHOT_DIR, name)); };

  await t.test('GSH-T1 before: no icon, no story line, the build card shows today\'s two rows', async () => {
    const { ctx, page, base } = await mk(A.base); await openGraph(page, base);
    assert.equal(await page.$$eval('.ficon', (l) => l.length), 0, 'no .ficon'); assert.equal(await page.$$eval('.fstory', (l) => l.length), 0, 'no .fstory');
    assert.equal(await page.$$eval(`${sel(BUILD)} .ft1`, (l) => l.length), 1, 'the build card has its title row'); assert.equal(await page.$eval(`${sel(BUILD)} .ft2`, (e) => e.textContent), 'Edit public/flow.js', 'and its doing row');
    await keep(page, 'graph-before-1920.png'); await ctx.close();
  });

  await t.test('GSH-T2 after: icons 16 px inside each card, story lines inside, "Building" sentence, 10 distinct shapes, graph top written', async () => {
    const { ctx, page, base } = await mk(B.base); await openGraph(page, base);
    assert.ok(await page.$eval('svg.fgraph', (s) => s.classList.contains('look-r14')), 'svg has class look-r14');
    const info = await page.$$eval('.fnode[data-shape]', (gs) => gs.map((g) => {
      const c = g.querySelector('.fbox').getBBox(); const ic = g.querySelector('.ficon');
      const tr = ic ? /translate\(\s*(-?[\d.]+)[ ,]\s*(-?[\d.]+)\s*\)\s*scale\(\s*([\d.]+)/.exec(ic.getAttribute('transform') ?? '') : null;
      return { id: g.dataset.node, shape: g.dataset.shape, w: c.width, h: c.height, pts: g.querySelector('.fbox').getAttribute('points'), icon: tr ? { x: Number(tr[1]), y: Number(tr[2]), bw: Number(tr[3]) * 24 } : null, // the 24 grid times the scale = the 16 px icon box (not the glyph's own bbox)
        story: [...g.querySelectorAll('.fstory')].map((e) => { const q = e.getBBox(); return { s: e.textContent, x: q.x, y: q.y, w: q.width, h: q.height }; }) };
    }));
    const byKind = new Map(); for (const x of info) if (!byKind.has(x.shape)) byKind.set(x.shape, x);
    for (const kind of STEP_KINDS) {
      const x = byKind.get(kind); assert.ok(x, `a ${kind} card is on the graph`);
      assert.ok(x.icon, `${kind}: has an icon`); assert.ok(Math.abs(x.icon.bw - 16) <= 1, `${kind}: icon is 16 px wide (got ${x.icon.bw})`);
      assert.ok(x.icon.x >= 0 && x.icon.y >= 0 && x.icon.x + 16 <= x.w + 1 && x.icon.y + 16 <= x.h + 1, `${kind}: icon inside its card ${JSON.stringify(x.icon)}`);
      assert.ok(x.story.length >= 1, `${kind}: story lines`);
      for (const s of x.story) assert.ok(s.x >= 0 && s.x + s.w <= x.w + 1 && s.y >= 0 && s.y + s.h <= x.h + 1, `${kind}: "${s.s}" inside its card ${x.w} x ${x.h}: ${JSON.stringify(s)}`);
    }
    assert.equal(new Set(STEP_KINDS.map((k) => byKind.get(k).pts)).size, 10, '10 distinct shapes');
    const build = await page.$$eval(`${sel(BUILD)} .fstory`, (l) => l.map((e) => e.textContent).join(' ')); assert.match(build, /^Building/, `the build sentence starts "Building" (${build})`);
    const top = (await rect(page, 'svg.fgraph')).top / 1080; writeFileSync(join(SHOT_DIR, 'graph-top.txt'), `after ${top.toFixed(4)}\n`); assert.ok(top > 0 && top < 1);
    await keep(page, 'graph-after-1920.png'); await ctx.close();
  });

  await t.test('GSH-T3 hover: card within 600 ms, 3+ rows, Who row with the model, inside the viewport and near the card, no jitter, a click leaves none, Escape hides it', async () => {
    const { ctx, page, base } = await mk(B.base); await openGraph(page, base);
    const c = await center(page, BUILD);
    await page.mouse.move(c.x - 40, c.y); await page.mouse.move(c.x, c.y);
    await page.waitForSelector('.fhover:not([hidden])', { timeout: 600 });
    const rows = await page.$$eval('.fhover:not([hidden]) .fhrow', (l) => l.map((r) => ({ k: r.querySelector('.fhk').textContent, v: r.querySelector('.fhv').textContent })));
    assert.ok(rows.length >= 3, `3 or more rows (${JSON.stringify(rows)})`);
    const who = rows.find((r) => r.k === 'Who'); assert.ok(who && /sonnet/i.test(who.v), `a Who row with the model (${JSON.stringify(who)})`);
    const tip = await rect(page, '.fhover:not([hidden])'); const card = (await center(page, BUILD)).r;
    assert.ok(tip.left >= 0 && tip.top >= 0 && tip.right <= 1920 && tip.bottom <= 1080, `hover card inside the viewport ${JSON.stringify(tip)}`);
    const gapX = Math.max(card.left - tip.right, tip.left - card.right, 0), gapY = Math.max(card.top - tip.bottom, tip.top - card.bottom, 0);
    assert.ok(Math.hypot(gapX, gapY) <= 12, `within 12 px of the card edge (gap ${gapX}, ${gapY})`);
    for (const [dx, dy] of [[10, 5], [-15, -4], [20, 8]]) await page.mouse.move(c.x + dx, c.y + dy, { steps: 3 });
    await page.waitForTimeout(300);
    const again = await rect(page, '.fhover:not([hidden])'); assert.ok(Math.abs(again.left - tip.left) < 0.5 && Math.abs(again.top - tip.top) < 0.5, 'three mouse moves inside the card leave the hover card where it was');
    await keep(page, 'graph-hover-1920.png');
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    assert.equal(await visibleTip(page), 0, 'Escape hides the hover card'); assert.equal(await page.$$eval('.apanel', (l) => l.length), 0, 'and the side panel did not open');
    await page.mouse.move(5, 5); await page.waitForTimeout(500);
    await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(400);
    assert.equal(await visibleTip(page), 0, 'a click on the build card leaves no visible hover card 400 ms later (K1)');
    await ctx.close();
  });

  await t.test('GSH-T4 focus: the run card shows its hover card at once, aria-describedby set, Result row "Tests: 41 pass, 2 fail"; focus elsewhere hides it', async () => {
    const { ctx, page, base } = await mk(B.base); await openGraph(page, base);
    await page.focus(sel(RUN)); await page.waitForTimeout(80);
    assert.equal(await visibleTip(page), 1, 'visible at once');
    const id = await page.$eval('.fhover:not([hidden])', (e) => e.id); assert.equal(await page.$eval(sel(RUN), (g) => g.getAttribute('aria-describedby')), id, 'aria-describedby is the hover id');
    const rows = await page.$$eval('.fhover:not([hidden]) .fhrow', (l) => l.map((r) => ({ k: r.querySelector('.fhk').textContent, v: r.querySelector('.fhv').textContent })));
    const res = rows.find((r) => r.k === 'Result'); assert.ok(res && res.v.includes('Tests: 41 pass, 2 fail'), `a Result row "Tests: 41 pass, 2 fail" (${JSON.stringify(rows)})`);
    const ft = await rect(page, '.fhover:not([hidden])'); assert.ok(ft.left >= 0 && ft.top >= 0 && ft.right <= 1920 && ft.bottom <= 1080, `the focus hover card is inside the 1920 x 1080 view ${JSON.stringify(ft)}`);
    await keep(page, 'graph-focus-hover-1920.png');
    await page.focus(sel(BUILD)); await page.$eval(sel(BUILD), (g) => g.blur()); await page.waitForTimeout(400);
    assert.equal(await visibleTip(page), 0, 'focus elsewhere hides it'); await ctx.close();
  });

  await t.test('GSH-T5 dark: icon stroke and story fill differ from the card fill; the hover card is not white', async () => {
    const { ctx, page, base } = await mk(B.base, { scheme: 'dark' }); await openGraph(page, base);
    const c = await page.$eval(sel(BUILD), (g) => { const cs = (e, p) => getComputedStyle(e)[p]; const ic = g.querySelector('.ficon *'); return { fill: cs(g.querySelector('.fbox'), 'fill'), stroke: cs(ic, 'stroke'), text: cs(g.querySelector('.fstory'), 'fill') }; });
    assert.notEqual(c.stroke, c.fill, `icon stroke ${c.stroke} differs from the card fill ${c.fill}`); assert.notEqual(c.text, c.fill, `story fill ${c.text} differs from the card fill ${c.fill}`);
    const m = await center(page, BUILD); await page.mouse.move(m.x - 30, m.y); await page.mouse.move(m.x, m.y); await page.waitForSelector('.fhover:not([hidden])', { timeout: 800 });
    const bg = await page.$eval('.fhover:not([hidden])', (e) => getComputedStyle(e).backgroundColor); assert.doesNotMatch(bg, /^rgb\(255, 255, 255\)$|^rgba\(255, 255, 255, 1\)$/, `hover card background ${bg} is not white`);
    await page.mouse.move(5, 5); await page.waitForTimeout(500);
    await keep(page, 'graph-after-dark-1920.png'); await ctx.close();
  });
  await t.test('GSH-T6 close-ups: three 1920 close-ups hold all ten icons at 14 css px or more, every card inside the frame', async () => {
    const { ctx, page, base } = await mk(B.base); await openGraph(page, base);
    const closeUp = async (ids, name, file, steps = 2) => {
      const check = (list) => page.evaluate((ids2) => { const sv = document.querySelector('svg.fgraph').getBoundingClientRect(); const dc = document.querySelector('.dcard[data-card="activity"]').getBoundingClientRect(); // the visible frame: the graph stage cut by its card and the window
        const st = { left: Math.max(sv.left, dc.left, 0), right: Math.min(sv.right, dc.right, innerWidth), top: Math.max(sv.top, dc.top, 0, (() => { let y = Math.max(sv.top, 0); for (; y < sv.bottom; y += 2) if (document.elementFromPoint(sv.left + 100, y)?.closest?.('svg.fgraph')) break; return y; })()), bottom: Math.min(sv.bottom, dc.bottom, innerHeight) };
        return ids2.map((id) => { const g = document.querySelector(`[data-node="${id}"]`); if (!g) return { id, ok: false, why: 'no card' }; const r = g.getBoundingClientRect(); const ic = g.querySelector('.ficon')?.getBoundingClientRect();
          const inside = (q) => q.left >= st.left - 1 && q.right <= st.right + 1 && q.top >= st.top - 1 && q.bottom <= st.bottom + 1;
          const hit = (x, y) => { const e = document.elementFromPoint(x, y); return Boolean(e?.closest?.('svg.fgraph')); }; // the card is not under the filter bar or another page element: four points inside it hit the graph
          const seen = [[(r.left + r.right) / 2, r.top + r.height * 0.2], [(r.left + r.right) / 2, r.bottom - r.height * 0.2], [r.left + 30, (r.top + r.bottom) / 2], [r.right - 30, (r.top + r.bottom) / 2]].every(([x, y]) => hit(x, y));
          return { id, ok: inside(r) && seen && Boolean(ic) && inside(ic) && ic.width >= 14, seen, icon: ic ? Math.round(ic.width * 10) / 10 : null, left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), frame: [Math.round(st.left), Math.round(st.right), Math.round(st.top), Math.round(st.bottom)] }; }); }, list);
      await page.click('.fzoom .zfit'); await page.waitForTimeout(300); await settle(page, 300);
      for (let z = 0; z < steps; z++) { await page.click('.fzoom button[aria-label="Zoom in"]'); await page.waitForTimeout(250); } // Fit is 0.85 at most; two steps in (x1.56) make the narrowest glyphs (check magnifier, test flask, run play) 14 css px or more
      await page.$eval('svg.fgraph', (e) => e.scrollIntoView({ block: 'start' })); await page.waitForTimeout(150);
      const fr = await rect(page, 'svg.fgraph'); await page.mouse.move(fr.left + fr.w / 2, fr.top + fr.h / 2);
      for (let i = 0; i < 40; i++) {
        const cur = await check(ids); if (cur.every((x) => x.ok)) break;
        const dx = cur.some((x) => x.right > x.frame?.[1]) ? 200 : cur.some((x) => x.left < x.frame?.[0]) ? -200 : 0;
        const dy = cur.some((x) => x.bottom > x.frame?.[3]) ? 200 : cur.some((x) => x.top < x.frame?.[2]) ? -200 : 0;
        if (!dx && !dy) break; await page.mouse.wheel(dx, dy); await page.waitForTimeout(120);
      }
      await page.mouse.move(5, 5); await settle(page, 300);
      const fin = await check(ids); assert.ok(fin.every((x) => x.ok), `${name}: every card and its icon (14 css px or more) is inside the frame on all four edges: ${JSON.stringify(fin.filter((x) => !x.ok))}`);
      await keep(page, file);
    };
    await closeUp(['zz41-p1', 'zz41-c1', 'zz41-cx'], 'plan-to-context', 'graph-icons-plan-to-context-1920.png');
    await closeUp([BUILD, 'zz41-tW1', RUN, 'zz41-rwk'], 'build-to-rework', 'graph-icons-build-to-rework-1920.png');
    await closeUp(['zz41-rv', 'zz41-f1', `done:${T1}`], 'review-to-done', 'graph-icons-review-to-done-1920.png');
    await ctx.close();
  });

  await t.test('GSH-T8 hover card clamps to the stage on the left and top edges after a pan', async () => {
    const { ctx, page, base } = await mk(B.base); await openGraph(page, base);
    const stageRect = () => page.evaluate(() => { const a = document.querySelector('.fstage').getBoundingClientRect(), b = document.querySelector('.dcard[data-card="activity"]').getBoundingClientRect(); return { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) }; });
    const hoverRect = async () => { await page.waitForSelector('.fhover:not([hidden])', { timeout: 1500 }); return page.$eval('.fhover:not([hidden])', (e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; }); };
    const fr = await rect(page, 'svg.fgraph'); await page.mouse.move(fr.left + fr.w / 2, Math.max(fr.top, 300) + 200);
    const focusCard = async () => { await page.evaluate((id) => { document.activeElement?.blur?.(); document.querySelector(`[data-node="${id}"]`).focus(); }, BUILD); };
    const inStage = (h, st, why) => assert.ok(h.left >= st.left && h.top >= st.top && h.right <= st.right && h.bottom <= st.bottom, `${why}: hover ${JSON.stringify(h)} inside stage ${JSON.stringify(st)}`);
    for (let z = 0; z < 5; z++) { await page.click('.fzoom button[aria-label="Zoom in"]'); await page.waitForTimeout(250); } // zoomed in, the graph is taller than the stage and pans both ways
    const st = await stageRect(); await page.mouse.move(st.left + 50, 600); // an empty corner of the stage, away from the zoom buttons and any card
    for (let i = 0; i < 80 && (await rect(page, sel(BUILD))).right > st.left + 100; i++) { await page.mouse.wheel(400, 0); await page.waitForTimeout(80); } // pan right: the card goes off the left edge
    assert.ok((await rect(page, sel(BUILD))).right <= st.left + 100, `the build card is off the left edge: ${JSON.stringify([await rect(page, sel(BUILD)), st])}`); await focusCard();
    inStage(await hoverRect(), st, 'card off the left edge');
    await page.keyboard.press('Escape');
    await page.mouse.move(st.left + 50, 600); // an empty corner of the stage, away from any card or hover card
    for (let i = 0; i < 80 && (await rect(page, sel(BUILD))).right < st.left + 600; i++) { await page.mouse.wheel(-400, 0); await page.waitForTimeout(80); }
    for (let i = 0; i < 80 && (await rect(page, sel(BUILD))).top > st.top - 10; i++) { await page.mouse.wheel(0, 150); await page.waitForTimeout(80); } // pan down: the card goes above the stage top
    assert.ok((await rect(page, sel(BUILD))).top <= st.top - 10, `the build card is above the stage top: ${JSON.stringify([await rect(page, sel(BUILD)), st])}`); await focusCard();
    inStage(await hoverRect(), st, 'card above the top'); await ctx.close();
  });

  await t.test('GSH-T7 redraw with the hover card open: no page error', async () => {
    const { ctx, page, base } = await mk(B.base); const errs = []; page.on('pageerror', (e) => errs.push(String(e?.message ?? e)));
    await openGraph(page, base);
    const c = await center(page, BUILD); await page.mouse.move(c.x - 40, c.y); await page.mouse.move(c.x, c.y); await page.waitForSelector('.fhover:not([hidden])', { timeout: 600 });
    for (let i = 0; i < 2; i++) { await page.$eval('[data-past-active]', (e) => { e.checked = !e.checked; e.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(250); }
    assert.deepEqual(errs, [], 'no page error on a redraw while the hover card is open'); await ctx.close();
  });
});
