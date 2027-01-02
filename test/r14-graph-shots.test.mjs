// R14-T1 R14-T2 R14-T3 R14-T4 R14-T5 R14-T6 R14-T7 [sev:high] Dev Desk T-0094 / T-0097 / T-0132 / T-0133 / T-0092 / T-0099: the graph in a real browser at 1920x1080, 6 shots.
// Owner words (T-0094, 2026-12-05, verbatim): "Even if it is just passing the prompt and it accepting as it is, we should still need to show to
// Fable branches, show exactly each and every node of the process in the dev desk. Nothing should be skipped. Even there is nothing to show,
// accept it as it is. It should be shown exactly with all the"
// Owner words (T-0132 + T-0133, 2026-12-14, verbatim): "collapsible nodes which are already done or are yet to be done but not active. Second is
// different node need to have different shapes. So the starting node is fine, but the review node, the code node, the planning node need to be
// different shape altogether."
// Owner words (T-0099, 2026-12-06, verbatim): "in the dev desk, the inactive one should be translucent, and white, right? Not bold white."
// Owner words (T-0092, 2026-12-05, verbatim): "bigger cards"
// R14-T1 graph-chain-all-nodes-1920.png: one card per step rewrite .. Done; per-module test and run cards; final lists 3 reviews; no "HELPER AGENTS" head over build cards.
// R14-T2 graph-groups-folded-1920.png: build "2 done" above and below the running build; helpers "3 done" above, "2 done" below; a planned group; no folded member in the DOM.
// R14-T3 graph-groups-open-1920.png: click opens the build group (tab "2 done", members drawn); camera unchanged; Enter on the tab folds; a double click toggles once.
// R14-T4 graph-shapes-legend-1920.png (+ graph-shapes-before-1920.png with DD_BEFORE_PUBLIC): Shapes key open, a card of each of 10 kinds, each 256 x 76, text inside textBox.
// R14-T5 graph-inactive-light-1920.png: ended .fbox fill-opacity = --idle-fill; g opacity 1 (reduce and no-preference); running 1; Show past as active -> 1.
// R14-T6 graph-inactive-dark-1920.png: the same in dark; done and planned group faces differ (computed fill).
// R14-T7 (no shot): graph top / 1080 into shots/graph-top.txt; with DD_BEFORE_PUBLIC r14 must not sit lower than live.
// Seams: this worktree's createDeskServer on 127.0.0.1 (first free of 4790-4799), a temp store and an in-memory flow db (every label "ZZ probe"), real Chromium.
// The 15% rule is not measured here (the toolbar is team 6). Red until W1 (groups, heads, text box), W2 (shapes, idle CSS) and W3 (rewrite since) land;
// R14-T4 also waits for the gated FLW-T41 re-pin (W2 item 1b). Skips with a reason when Playwright is missing; DD_SHOTS=1 makes that a failure.
// Re-pin of the way in, 12-29 (T-0336, side tabs): a person opens Activity by the side tab (#stripR), no longer by pressing the narrow card. Only this line changed; every check of the graph, its shots and its hover is as before. Earlier ask it holds: 12-15 the card look and the hover card (owner words above).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';
import { openChainFlow } from '../src/chain-flow.mjs';
import * as K from '../src/collector.mjs';
import * as S from '../public/flowshapes.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.env.DD_SHOTS === '1';
const SHOT_DIR = process.env.DD_SHOT_DIR || join(homedir(), 'code/my-ops/dev-desk-work/T-0094/shots');
const BEFORE = process.env.DD_BEFORE_PUBLIC || null;
const PORTS = [4790, 4791, 4792, 4793, 4794, 4795, 4796, 4797, 4798, 4799];
const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const MIN = 60_000;
const FABLE = 'claude-fable-5-2', OPUS = 'claude-opus-5-5', SONNET = 'claude-sonnet-5-5', HAIKU = 'claude-haiku-4-5';
const T1 = 'T-9201', T2 = 'T-9202';
// medium flow: plan r1 Fable, later plans and checks Opus, context and tests Sonnet, runs Haiku, builds Sonnet
const MODEL = { rewrite: OPUS, plan1: FABLE, plan2: OPUS, check: OPUS, context: SONNET, build: SONNET, test: SONNET, run: HAIKU, review: OPUS, final: OPUS, rework: SONNET };

let pw = null;
try { pw = createRequire((process.env.DD_PLAYWRIGHT_ROOT ?? process.cwd()) + '/')('@playwright/test'); } catch { pw = null; } // T-0447: DD_PLAYWRIGHT_ROOT as the other browser tests

// ---- seed ----
function seedStore(dir, keys) {
  const file = join(dir, 'desk.db'); const store = openStore(file, CONFIG);
  keys.forEach((k, i) => {
    store.createTicket({ version: 'Release 2026-12', category: 'Dev Desk', feature: 'Graph', name: `ZZ probe ${k}`, ownerWords: `ZZ probe ${k}` }, 'manager');
    if (i === 0) { // the store numbers tickets itself: the first row is renumbered, the next takes 9202
      const raw = new DatabaseSync(file, { timeout: 5000 });
      raw.exec('PRAGMA foreign_keys = OFF; BEGIN; UPDATE tickets SET id = 9201 WHERE id = 1; UPDATE history SET ticket_id = 9201 WHERE ticket_id = 1; UPDATE claims SET ticket_id = 9201 WHERE ticket_id = 1; COMMIT;');
      raw.close();
    }
  });
  assert.deepEqual(store.list().map((x) => x.key).sort(), keys, 'the board holds the seeded tickets');
  return store;
}
function flowDb(now, rows) {
  const db = new DatabaseSync(':memory:'); K.listAgents(db);
  const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
    VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
  rows.forEach(([id, session, parent, kind, desc, ticket, model, active], i) => {
    const started = now - 40 * MIN + i * MIN;
    ins.run(id, session, parent, kind, desc, desc, ticket, model, active ? 'active' : 'ended', null, started, active ? now : now - MIN + i * 100, now, null);
  });
  return db;
}
// A: T-9201 medium flow, builds W1 W2 | W3 RUNNING | W4 W5, tests W1 W2 (W3 to W5 pending), run W1; T-9202 lead, helpers ended x3, RUNNING, ended x2
function seedA(now) {
  const row = (id, desc, model, active = false) => [id, 'S9201', 'zz21-lead', 'helper', desc, T1, model, active];
  const rows = [['zz21-lead', 'S9201', 'S9201', 'lead', `ZZ probe lead ${T1}`, T1, OPUS, true],
    row('zz21-rw', `rewrite ${T1}: ZZ probe brief`, MODEL.rewrite), row('zz21-p1', `plan ${T1} r1: ZZ probe plan`, MODEL.plan1), row('zz21-p2', `plan ${T1} r2: ZZ probe plan again`, MODEL.plan2),
    row('zz21-c1', `check ${T1} r1: ZZ probe check`, MODEL.check), row('zz21-c2', `check ${T1} r2: ZZ probe check again`, MODEL.check),
    ...[1, 2, 3, 4, 5].map((k) => row(`zz21-bW${k}`, `build ${T1}: W${k} ZZ probe build ${k}`, MODEL.build, k === 3)),
    row('zz21-tW1', `test ${T1}: W1 ZZ probe tests`, MODEL.test), row('zz21-tW2', `test ${T1}: W2 ZZ probe tests`, MODEL.test), row('zz21-rnW1', `run ${T1}: W1 ZZ probe run`, MODEL.run),
    ['zz22-lead', 'S9202', 'S9202', 'lead', `ZZ probe lead ${T2}`, T2, OPUS, true],
    ...[1, 2, 3, 4, 5, 6].map((k) => [`zz22-h${k}`, 'S9202', 'zz22-lead', 'helper', `ZZ probe helper ${k}`, T2, k % 2 ? OPUS : SONNET, k === 4])];
  return flowDb(now, rows);
}
// B: T-9201 with every step once: rewrite, plan r1, plan r2, check, context, build W1, test W1, run W1, review, final r1, rework r1; final r2 and Done pending
function seedB(now) {
  const row = (id, desc, model) => [id, 'S9201', 'zz31-lead', 'helper', desc, T1, model, false];
  return flowDb(now, [['zz31-lead', 'S9201', 'S9201', 'lead', `ZZ probe lead ${T1}`, T1, OPUS, false],
    row('zz31-rw', `rewrite ${T1}: ZZ probe brief`, MODEL.rewrite), row('zz31-p1', `plan ${T1} r1: ZZ probe plan`, MODEL.plan1), row('zz31-p2', `plan ${T1} r2: ZZ probe plan again`, MODEL.plan2),
    row('zz31-c1', `check ${T1} r1: ZZ probe check`, MODEL.check), row('zz31-cx', `context ${T1} r1: ZZ probe context`, MODEL.context),
    row('zz31-bW1', `build ${T1}: W1 ZZ probe build`, MODEL.build), row('zz31-tW1', `test ${T1}: W1 ZZ probe tests`, MODEL.test), row('zz31-rnW1', `run ${T1}: W1 ZZ probe run`, MODEL.run),
    row('zz31-rv', `review ${T1}: ZZ probe review`, MODEL.review), row('zz31-f1', `final ${T1} r1: ZZ probe consolidate`, MODEL.final), row('zz31-rwk', `rework ${T1} r1: W1 ZZ probe rework`, MODEL.rework)]);
}
async function listenFree(server) {
  for (const port of PORTS) {
    const ok = await new Promise((r) => { server.once('error', () => r(false)); server.listen(port, '127.0.0.1', () => r(true)); });
    if (ok) return port;
  }
  throw new Error(`no free port in ${PORTS[0]}-${PORTS.at(-1)}`);
}
async function startServer({ kind, publicDir = null, tmp }) {
  const now = Date.now(); const dir = mkdtempSync(join(tmp, 'srv-'));
  const store = seedStore(dir, kind === 'A' ? [T1, T2] : [T1]);
  const example = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8'));
  const config = { flow: { ...example.flow, rewriteSince: '2026-12-13' } }; // set here, never written to a repo file
  const chainFlow = openChainFlow({ file: join(dir, 'chain-flow'), logFile: join(dir, 'log.jsonl'), pinned: 'medium' });
  const server = createDeskServer(store, { ...(publicDir ? { publicDir } : {}), flow: { db: kind === 'A' ? seedA(now) : seedB(now), config, chainFlow, status: () => ({ runs: 1 }), now: () => Date.now() } });
  const port = await listenFree(server);
  return { base: `http://127.0.0.1:${port}`, stop: () => { server.closeAllConnections(); server.close(); store.close(); } };
}

// ---- page helpers ----
const sel = (id) => `[data-node="${String(id).replace(/"/g, '\\"')}"]`;
async function settle(page, ms = 700) {
  await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
  for (let i = 0; i < 25; i++) { // until no card animation (the fade-in) runs
    const busy = await page.evaluate(() => document.getAnimations().some((a) => a.playState === 'running' && a.effect?.target?.classList?.contains('fnode')));
    if (!busy) break; await page.waitForTimeout(200);
  }
  await page.waitForTimeout(ms);
}
async function openGraph(page, base, { past = false, chain = 'ask:T-9201' } = {}) {
  await page.goto(base + '/', { waitUntil: 'load' });
  await page.waitForSelector('#cards .dcard[data-card="activity"]', { state: 'attached' });
  // the Activity card in front: when it is the narrow one, a click on it swaps the cards
  if (await page.$('#cards .dcard.narrow[data-card="activity"]')) await page.click('#stripR'); // Delta 2026-12-29 (T-0336): the narrow card is not pressed any more; the side tab on the right opens Activity (as wire-browser does)
  await page.waitForSelector('[data-show="all"]', { state: 'attached', timeout: 15_000 });
  await page.click('[data-show="all"]'); // Show = All (the default shows running agents only)
  await page.waitForSelector(`[data-open="${chain}"]`, { state: 'attached', timeout: 15_000 }); await page.click(`[data-open="${chain}"]`, { position: { x: 24, y: 10 } }); // T-0447: All chains is a grid; open the chain first, by a click on its words (under them may be the helpers)
  await page.waitForSelector('[data-node]', { state: 'attached', timeout: 15_000 });
  if (past) await setPast(page, true);
  await settle(page);
}
// Show the whole chain (plan .. Done) before a shot (T-0094 rework r1 F1): Fit shows the active part at scale 1, so zoom out (the - button) until every card is inside the frame
async function fitAll(page) {
  await page.click('.fzoom .zfit'); await page.waitForTimeout(300);
  const inside = () => page.$$eval('[data-node]', (l) => { const st = document.querySelector('svg.fgraph').getBoundingClientRect(); return l.every((g) => { const r = g.getBoundingClientRect(); return r.left >= st.left - 1 && r.right <= st.right + 1 && r.top >= st.top - 1 && r.bottom <= st.bottom + 1; }); });
  let tries = 0;
  for (; tries < 8 && !(await inside()); tries++) { await page.click('.fzoom button[aria-label="Zoom out"]'); await page.waitForTimeout(150); }
  assert.ok(await inside(), `fitAll: not every card is inside the frame (left, right, top, bottom) after ${tries} zoom-outs`);
  await settle(page, 300);
}
// T-0094 rework r2: a close-up at Fit scale (cards at full size), panned with the wheel until every named card is inside the frame on all four edges
const inFrame = (page, ids) => page.evaluate((list) => { const st = document.querySelector('svg.fgraph').getBoundingClientRect();
  return list.map((id) => { const g = document.querySelector(`[data-node="${id.replace(/"/g, '\\"')}"]`); if (!g) return { id, ok: false, why: 'no card' }; const r = g.getBoundingClientRect();
    return { id, ok: r.left >= st.left - 1 && r.right <= st.right + 1 && r.top >= st.top - 1 && r.bottom <= st.bottom + 1, left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), frame: [Math.round(st.left), Math.round(st.right), Math.round(st.top), Math.round(st.bottom)] }; }); }, ids);
async function closeUp(page, ids, name) {
  await page.click('.fzoom .zfit'); await page.waitForTimeout(300); await settle(page, 300);
  const frame = await rect(page, 'svg.fgraph'); await page.mouse.move(frame.x + frame.w / 2, frame.y + frame.h / 2);
  const scale = async () => Number((await camOf(page)).match(/scale\(([\d.]+)\)/)?.[1] ?? 0);
  const state = async () => (await inFrame(page, ids));
  const pan = async () => { for (let i = 0; i < 12; i++) {
    const st = await state(); if (st.every((x) => x.ok)) return true;
    const dx = st.some((x) => x.right > x.frame?.[1]) ? 200 : st.some((x) => x.left < x.frame?.[0]) ? -200 : 0;
    const dy = st.some((x) => x.bottom > x.frame?.[3]) ? 200 : st.some((x) => x.top < x.frame?.[2]) ? -200 : 0;
    if (!dx && !dy) return false; await page.mouse.wheel(dx, dy); await page.waitForTimeout(120);
  } return (await state()).every((x) => x.ok); };
  let k = await scale(); assert.ok(k >= 0.8, `${name}: Fit scale ${k} keeps the cards near full size (FIT_MIN 0.85)`);
  if (!(await pan())) { // the span is a few px wider than the frame at Fit: one zoom-out step, never more
    await page.click('.fzoom button[aria-label="Zoom out"]'); await page.waitForTimeout(200); k = await scale(); assert.ok(k >= 0.65, `${name}: one zoom-out step leaves scale ${k} readable`); await pan();
  }
  const fin = await state(); assert.ok(fin.every((x) => x.ok), `${name}: every card is inside the frame (left, right, top, bottom): ${JSON.stringify(fin.filter((x) => !x.ok))}`);
  assert.equal(await scale(), k, `${name}: the zoom did not change while panning`);
  const w = await page.$eval(sel(ids[0]), (g) => g.getBoundingClientRect().width); assert.ok(w >= 170, `${name}: a card is ${w} px wide, readable`);
  await settle(page, 300); return fin;
}
async function setPast(page, on) { await page.$eval('[data-past-active]', (c, v) => { c.checked = v; c.dispatchEvent(new Event('change', { bubbles: true })); }, on); await page.waitForTimeout(250); }
const exists = (page, id) => page.$$eval(sel(id), (l) => l.length);
const rect = (page, s) => page.$eval(s, (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
const countText = (page, id) => page.$eval(sel(id), (g) => g.querySelector('.fgcount')?.textContent ?? '');
const camOf = (page) => page.$eval('.fcam', (c) => c.getAttribute('transform'));
const css = (page, s, prop) => page.$eval(s, (e, p) => getComputedStyle(e)[p], prop);
async function shot(page, dir, name) {
  const p = join(dir, name); await page.screenshot({ path: p, type: 'png' });
  assert.ok(existsSync(p) && statSync(p).size > 20_000, `${name} exists and is over 20 kB`); return p;
}

test('R14-T1 to T7: the graph at 1920 in a real browser, 6 shots', { skip: !pw && !SHOTS ? 'Playwright not found (DD_SHOTS=1 makes this a failure)' : false, timeout: 900_000 }, async (t) => {
  assert.ok(pw, 'DD_SHOTS=1 but Playwright was not found');
  const tmp = mkdtempSync(join(tmpdir(), 'desk-r14-')); mkdirSync(SHOT_DIR, { recursive: true });
  const stops = []; const written = [];
  const browser = await pw.chromium.launch();
  t.after(async () => { await browser.close(); for (const s of stops) s(); rmSync(tmp, { recursive: true, force: true }); console.log(`R14 shots: ${written.join(' ')}`); });
  const A = await startServer({ kind: 'A', tmp }); stops.push(A.stop);
  const B = await startServer({ kind: 'B', tmp }); stops.push(B.stop);
  const mk = async (base, { scheme = 'light', motion = 'no-preference' } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, colorScheme: scheme, reducedMotion: motion });
    await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner'); } catch {} });
    const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.on('pageerror', (e) => t.diagnostic(`page error: ${e?.message ?? e}`)); return { ctx, page, base };
  };
  const keep = async (page, name) => { written.push(await shot(page, SHOT_DIR, name)); };

  // ---------- R14-T1: every node of the process, chain B ----------
  await t.test('R14-T1 one card per step rewrite .. Done, per-module test and run, final lists 3 reviews, no HELPER AGENTS head over build cards', async () => {
    const { ctx, page, base } = await mk(B.base); await openGraph(page, base, { past: true });
    const need = ['zz31-rw', 'zz31-p1', 'zz31-p2', 'zz31-c1', 'zz31-cx', 'zz31-bW1', 'zz31-tW1', 'zz31-rnW1', 'zz31-rv', 'zz31-f1', 'zz31-rwk', `done:${T1}`];
    for (const id of need) assert.equal(await exists(page, id), 1, `${id}: one card`);
    const fin = await page.$$eval(`${sel('zz31-f1')} .freview`, (l) => l.length); assert.equal(fin, 3, 'the final card lists the 3 reviews');
    const heads = await page.$$eval('.fcolhead', (l) => l.map((x) => x.textContent));
    assert.equal(heads.some((h) => h.includes('HELPER AGENTS')), false, `no HELPER AGENTS head over build cards (${heads.join(' | ')})`);
    assert.ok(heads.some((h) => /^BUILD/.test(h)), `a BUILD head (${heads.join(' | ')})`);
    await fitAll(page);
    const vis = await page.$$eval('[data-node]', (l) => { const st = document.querySelector('svg.fgraph').getBoundingClientRect(); return l.filter((g) => { const r = g.getBoundingClientRect(); return r.left >= st.left - 1 && r.right <= st.right + 1; }).map((g) => g.getAttribute('data-node')); });
    const fr = await rect(page, 'svg.fgraph'); const dbg = await page.$$eval('[data-node]', (l) => l.map((g) => { const r = g.getBoundingClientRect(); return `${g.getAttribute('data-node')}@${Math.round(r.left)}-${Math.round(r.right)}`; }).join(' '));
    for (const id of ['zz31-bW1', 'zz31-rv', 'zz31-f1', `done:${T1}`]) assert.ok(vis.includes(id), `${JSON.stringify(fr)} ${dbg} ` + `${id} is inside the graph frame after Fit`);
    await keep(page, 'graph-chain-all-nodes-1920.png');
    await closeUp(page, [`ask:${T1}`, `ticket:${T1}`, 'zz31-lead', 'zz31-rw', 'zz31-p1', 'zz31-c1', 'zz31-cx'], 'ask-to-context'); await keep(page, 'graph-chain-ask-to-context-1920.png');
    await closeUp(page, ['zz31-bW1', 'zz31-tW1', 'zz31-rnW1', 'zz31-rv', 'zz31-f1', 'zz31-rwk', `done:${T1}`], 'build-to-done'); await keep(page, 'graph-chain-build-to-done-1920.png');
    await ctx.close();
  });

  // ---------- R14-T2 and T3: groups, chain A ----------
  const G = { buildUp: 'group:zz21-bW1', buildDown: 'group:zz21-bW4', helpUp: 'group:zz22-h1', helpDown: 'group:zz22-h5', testDone: 'group:zz21-tW1' };
  {
    const { ctx, page, base } = await mk(A.base); await openGraph(page, base); const one = page;
    const two = await mk(A.base); await openGraph(two.page, base, { chain: 'ask:T-9202' }); // T-0447: the grid opens one chain at a time; the helper runs belong to T-9202
    await t.test('R14-T2 folded: "2 done" above and below the running build, "3 done" and "2 done" around the running helper, a planned group, no member in the DOM', async () => {
      const runs = [[G.buildUp, '2 done', 'zz21-bW3', 'above', ['zz21-bW1', 'zz21-bW2']], [G.buildDown, '2 done', 'zz21-bW3', 'below', ['zz21-bW4', 'zz21-bW5']],
        [G.helpUp, '3 done', 'zz22-h4', 'above', ['zz22-h1', 'zz22-h2', 'zz22-h3']], [G.helpDown, '2 done', 'zz22-h4', 'below', ['zz22-h5', 'zz22-h6']]];
      for (const [gid, label, run, side, members] of runs) {
        const page = gid === G.helpUp || gid === G.helpDown ? two.page : one; // T-0447
        assert.equal(await exists(page, gid), 1, `${gid} is one card`); assert.equal(await countText(page, gid), label, `${gid} says ${label}`);
        const g = await rect(page, sel(gid)), r = await rect(page, sel(run));
        assert.ok(Math.abs(g.x - r.x) < 2, `${gid} is in the column of ${run}`); assert.ok(side === 'above' ? g.y < r.y : g.y > r.y, `${gid} is ${side} ${run}`);
        for (const m of members) assert.equal(await exists(page, m), 0, `member ${m} of the folded ${gid} is not in the DOM`);
      }
      const planned = await page.$$eval('.fnode.k-group.q-planned', (l) => l.map((g) => g.querySelector('.fgcount')?.textContent ?? ''));
      assert.ok(planned.some((c) => /\d+ planned/.test(c)), `a planned group for the pending test steps (${JSON.stringify(planned)})`);
      await keep(page, 'graph-groups-folded-1920.png');
    });
    await t.test('R14-T3 click opens the build group, the camera stays, Enter on the tab folds, a double click toggles once', async () => {
      const cam = await camOf(page);
      await page.click(`${sel(G.buildUp)} .fbox`); await page.waitForTimeout(400);
      const tab = await page.$eval(`.fgroup[data-group="${G.buildUp}"] .fgtabtext`, (x) => x.textContent); assert.equal(tab, '2 done');
      for (const m of ['zz21-bW1', 'zz21-bW2']) assert.equal(await exists(page, m), 1, `${m} drawn`);
      assert.equal(await camOf(page), cam, 'the camera did not move');
      await keep(page, 'graph-groups-open-1920.png');
      await page.focus(`.fgroup[data-group="${G.buildUp}"]`); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
      assert.equal(await exists(page, G.buildUp), 1, 'Enter on the tab folded it'); assert.equal(await exists(page, 'zz21-bW1'), 0);
      await page.dblclick(`${sel(G.buildUp)} .fbox`); await page.waitForTimeout(500);
      assert.equal(await exists(page, 'zz21-bW1'), 1, 'a double click opened it once (it did not toggle twice)'); assert.equal(await camOf(page), cam, 'no zoom from a double click');
    });
    await ctx.close(); await two.ctx.close();
  }

  // ---------- R14-T4: shapes legend, chain B (past shown as active so no card is folded) ----------
  const KINDS10 = ['plan', 'reprompt', 'check', 'context', 'build', 'testwrite', 'testrun', 'review', 'final', 'rework'];
  await t.test('R14-T4 Shapes key open, one card of each of 10 kinds, each 256 x 76, every text inside its textBox', async () => {
    if (BEFORE) {
      const bsrv = await startServer({ kind: 'B', publicDir: BEFORE, tmp }); stops.push(bsrv.stop);
      const b = await mk(bsrv.base); await openGraph(b.page, bsrv.base, { past: true }); await keep(b.page, 'graph-shapes-before-1920.png'); await b.ctx.close();
    }
    const { ctx, page, base } = await mk(B.base); await openGraph(page, base, { past: true });
    await page.$eval('details.fshapekey', (d) => { d.open = true; }); await page.waitForTimeout(300);
    for (const kind of KINDS10) {
      const cards = await page.$$(`.fnode[data-shape="${kind}"]`); assert.ok(cards.length >= 1, `a ${kind} card is on the graph`);
      const m = await page.$eval(`.fnode[data-shape="${kind}"]`, (g) => {
        const b = g.querySelector('.fbox').getBBox(); const tx = (el) => { const q = el.getBBox(); return { x: q.x, y: q.y, w: q.width, h: q.height, s: el.textContent }; };
        return { box: { w: b.width, h: b.height }, texts: [...g.querySelectorAll('.ft1, .ft2, .ft3, .freview')].map(tx), badge: tx(g.querySelector('.badge') ?? g.querySelector('.fbox')) };
      });
      assert.ok(Math.abs(m.box.w - 256) <= 1 && Math.abs(m.box.h - 76) <= 1, `${kind}: box ${m.box.w} x ${m.box.h} is 256 x 76 (T-0092)`);
      const tb = S.textBox(kind, 256, 76);
      for (const x of m.texts) assert.ok(x.x >= tb.x - 1 && x.x + x.w <= tb.x + tb.w + 1 && x.y >= tb.y - 1 && x.y + x.h <= tb.y + tb.h + 1, `${kind}: text "${x.s}" ${JSON.stringify(x)} inside ${JSON.stringify(tb)}`);
    }
    await fitAll(page);
    await page.$eval('details.fshapekey', (d) => { d.open = true; }); await page.waitForTimeout(300); // the redraw closes it: open it again for the shot
    const key = await rect(page, 'details.fshapekey'), pl = await rect(page, sel('zz31-p1'));
    assert.ok(key.x + key.w <= pl.x + 1 || pl.x + pl.w <= key.x + 1 || key.y + key.h <= pl.y + 1 || pl.y + pl.h <= key.y + 1, `the open Shapes key (${JSON.stringify(key)}) does not cover the plan card (${JSON.stringify(pl)})`);
    await keep(page, 'graph-shapes-legend-1920.png'); await ctx.close();
  });

  // ---------- R14-T5 and T6: inactive look ----------
  for (const [id, scheme] of [['R14-T5', 'light'], ['R14-T6', 'dark']]) {
    await t.test(`${id} ${scheme}: ended card fill-opacity = --idle-fill, g opacity 1 in both motion modes, running 1, past-as-active 1${scheme === 'dark' ? ', done and planned group faces differ' : ''}`, async () => {
      let idle = null;
      for (const motion of ['reduce', 'no-preference']) {
        const { ctx, page, base } = await mk(A.base, { scheme, motion }); await openGraph(page, base);
        idle = (await page.$eval('.act', (a) => getComputedStyle(a).getPropertyValue('--idle-fill'))).trim();
        assert.ok(idle !== '', '--idle-fill is defined on the Activity card');
        const ended = 'zz21-rw'; // a single ended card (the rewrite disk sits alone in its column, so it is never folded)
        const gop = await css(page, `${sel(ended)}`, 'opacity'); assert.equal(gop, '1', `${motion}: the g of an ended card is at opacity 1 (the look is on the face, not the group)`);
        assert.equal(await css(page, `${sel(ended)} .fbox`, 'fillOpacity'), String(Number(idle)), `${motion}: ended .fbox fill-opacity = --idle-fill (${idle})`);
        assert.equal(await css(page, `${sel('zz21-bW3')} .fbox`, 'fillOpacity'), '1', `${motion}: the running card is at fill-opacity 1`);
        await setPast(page, true);
        assert.equal(await css(page, `${sel(ended)} .fbox`, 'fillOpacity'), '1', `${motion}: Show past as active -> fill-opacity 1`);
        await setPast(page, false); await settle(page);
        if (motion === 'no-preference') {
          if (scheme === 'dark') {
            const faces = await page.$$eval('.fnode.k-group', (l) => ({ done: l.filter((g) => g.classList.contains('q-done')).map((g) => getComputedStyle(g.querySelector('.fbox')).fill),
              planned: l.filter((g) => g.classList.contains('q-planned')).map((g) => getComputedStyle(g.querySelector('.fbox')).fill) }));
            assert.ok(faces.done.length && faces.planned.length, 'both a done and a planned group are drawn');
            assert.notEqual(faces.done[0], faces.planned[0], `done and planned group faces differ (${faces.done[0]} vs ${faces.planned[0]})`);
          }
          await keep(page, scheme === 'light' ? 'graph-inactive-light-1920.png' : 'graph-inactive-dark-1920.png');
        }
        await ctx.close();
      }
    });
  }

  // ---------- R14-T7: where the graph starts ----------
  await t.test('R14-T7 graph top / 1080 is written; r14 does not sit lower than live', async () => {
    const top = async (base) => { const { ctx, page } = await mk(base); await openGraph(page, base); const y = (await rect(page, 'svg.fgraph')).y; await ctx.close(); return y / 1080; };
    const mine = await top(A.base); let line = `r14 ${mine.toFixed(4)}`;
    if (BEFORE) {
      const bsrv = await startServer({ kind: 'A', publicDir: BEFORE, tmp }); stops.push(bsrv.stop);
      const live = await top(bsrv.base); line += ` live ${live.toFixed(4)}`;
      assert.ok(mine <= live + 0.002, `r14 graph top ${mine} is not lower than live ${live}`);
    }
    writeFileSync(join(SHOT_DIR, 'graph-top.txt'), line + '\n'); assert.ok(mine > 0 && mine < 1, 'a top was measured');
  });
});
