// ACG-T12 [sev:high] Dev Desk T-0447: the grid in a real browser, for the runner on the MERGED head (written, not run by the writer).
// Owner words (2026-01-02, verbatim): "In the dev desk, we have the activity. In activity, the start is owner as, right? Rather than owner as, it should be the repo. Name, right, in a very short box. A repo name and then the following content."
// Owner words (line 2, verbatim): "let's make the stages ... more columnar kind of a setup. Where the first is the repo and the second is the first ... if there is no agent or have worked on it, then it will pass on directly to the next one."
// Seam: a desk of the head under test, given as DD_ACG_URL (never port 4780, the live desk); the answers of /api/flow are given by the browser route, so no store or seed is needed.
// DD_ACG_BEFORE_URL (a desk of main) makes the before shots; DD_ACG_SHOTS is the folder for the png files. Skips with a reason when a URL or Playwright is missing.
// §1 1920 and 1366: 12 heads, the whole width, no sideways scroll, row height 44, no text over another (no two prompt texts overlap). Mutant: a fixed px stage column.
// §2 390: no sideways scroll, the page not wider than 390, every press target 44 px. Mutant: five chips to a line.
// §3 the running mark moves and stops under reduced motion. Mutant: the animation on under reduced motion.
// §4 R4 Tab to the last row brings it whole into the stage. Mutant: no camera move on focus.
// §5 30 agents in one stage show "30"; a chain with no repo is in the box "no repo", last.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chains, withEdges, answer, STAGES } from './helpers/grid.mjs';

// Playwright the way the other browser tests find it (fgt-t14): DD_PLAYWRIGHT, DD_PLAYWRIGHT_ROOT, then the package itself
async function loadPlaywright() {
  const tries = [];
  if (process.env.DD_PLAYWRIGHT) tries.push(() => import(pathToFileURL(process.env.DD_PLAYWRIGHT).href));
  if (process.env.DD_PLAYWRIGHT_ROOT) tries.push(() => createRequire(join(process.env.DD_PLAYWRIGHT_ROOT, '/'))('@playwright/test'));
  tries.push(() => import('playwright'));
  for (const f of tries) { try { const m = await f(); const x = m.default ?? m; if (x.chromium) return x; } catch { /* next */ } }
  return null;
}
const pw = await loadPlaywright();
const AFTER = process.env.DD_ACG_URL || null; const BEFORE = process.env.DD_ACG_BEFORE_URL || null;
const SHOTS = process.env.DD_ACG_SHOTS || join(process.env.TMPDIR || '/tmp', 'acg-shots');
const skip = !pw ? 'Playwright not found' : !AFTER ? 'DD_ACG_URL not set' : /:4780(\/|$)/.test(AFTER + '/') || /:4780(\/|$)/.test((BEFORE ?? '') + '/') ? 'the live desk (4780) is never used' : false;

const REPOS = ['north-repo', 'south-repo', 'east-repo'];
function fixture() {
  const specs = Array.from({ length: 26 }, (_, i) => ({ id: `m${i}`, ask: { repo: REPOS[i % 3], ticket: `T-${i}`, label: `A made-up first prompt number ${i} that is long enough to be cut` },
    agents: STAGES.slice(0, 1 + (i % 10)).map((s, k) => [`a${i}-${k}`, s, { state: i === 2 && k === 0 ? 'active' : 'ended' }]) }));
  specs.push({ id: 'crowd', ask: { repo: 'east-repo', ticket: 'T-500', label: 'thirty builders' }, agents: Array.from({ length: 30 }, (_, k) => [`cb${k}`, 'build']) });
  specs.push({ id: 'norepo', ask: { repo: null, label: 'a chain with no repo' }, agents: [['nr', 'plan']] });
  return answer(withEdges(chains(specs)));
}
async function open(browser, base, { w = 1920, h = 1080, motion = 'no-preference' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: motion });
  await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner'); } catch {} });
  const page = await ctx.newPage(); page.setDefaultTimeout(10000);
  const body = JSON.stringify(fixture());
  await page.route('**/api/flow?**', (r) => r.fulfill({ contentType: 'application/json', body })); await page.route('**/api/flow', (r) => r.fulfill({ contentType: 'application/json', body }));
  await page.goto(base + '/', { waitUntil: 'load' });
  await page.waitForSelector('#cards .dcard[data-card="activity"]', { state: 'attached' });
  if (await page.$('#cards .dcard.narrow[data-card="activity"]')) await page.click('#stripR');
  await page.waitForSelector('[data-show="all"]', { state: 'attached' }); await page.click('[data-show="all"]');
  await page.waitForSelector('[data-testid="act-grid"]', { state: 'attached' });
  return { ctx, page };
}
const shot = async (page, name) => { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: join(SHOTS, `${name}.png`) }); };

test('ACG-T12 the grid in a real browser', { skip, timeout: 600_000 }, async (t) => {
  const browser = await pw.chromium.launch(); t.after(() => browser.close());
  for (const w of [1920, 1366]) await t.test(`${w}: 12 heads, no sideways scroll, rows 44 high, no prompt over another`, async () => {
    const { ctx, page } = await open(browser, AFTER, { w, h: 1080 }); await shot(page, `acg-after-${w}`);
    assert.equal(await page.$$eval('[data-testid="grid-head"]', (l) => l.length), 12);
    const sc = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: innerWidth })); assert.ok(sc.doc <= sc.win, `page ${sc.doc} > ${sc.win}`);
    const svgBox = await page.$eval('svg.fgraph', (s) => { const r = s.getBoundingClientRect(); return { l: r.left, r: r.right }; });
    const heads = await page.$$eval('[data-testid="grid-head"]', (l) => l.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.right]));
    assert.ok(heads.every(([a, b]) => a >= svgBox.l - 1 && b <= svgBox.r + 1), 'every head inside the stage');
    const rows = await page.$$eval('g.grow', (l) => l.slice(0, 8).map((e) => Math.round(e.getBoundingClientRect().height))); assert.ok(rows.every((x) => x === 44), `rows ${rows}`);
    const boxes = await page.$$eval('text.gp1', (l) => l.map((e) => e.getBoundingClientRect()).filter((r) => r.width)); boxes.sort((a, b) => a.top - b.top);
    for (let i = 1; i < boxes.length; i++) assert.ok(boxes[i].top >= boxes[i - 1].bottom - 1 || boxes[i].left >= boxes[i - 1].right, 'no text over another');
    if (BEFORE) { const b = await open(browser, BEFORE, { w, h: 1080 }); await shot(b.page, `acg-before-${w}`); await b.ctx.close(); }
    await ctx.close();
  });
  await t.test('390: no sideways scroll, every press target 44 px', async () => {
    const { ctx, page } = await open(browser, AFTER, { w: 390, h: 844 }); await shot(page, 'acg-after-390');
    const sc = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: innerWidth })); assert.ok(sc.doc <= 390 && sc.doc <= sc.win);
    const small = await page.$$eval('[data-cell], [data-open], [data-agent]', (l) => l.map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height < 43.5).length); assert.equal(small, 0);
    if (BEFORE) { const b = await open(browser, BEFORE, { w: 390, h: 844 }); await shot(b.page, 'acg-before-390'); await b.ctx.close(); }
    await ctx.close();
  });
  await t.test('the running mark moves, and stops under reduced motion', async () => {
    const moving = async (motion) => { const { ctx, page } = await open(browser, AFTER, { motion }); const a = await page.$eval('.gcell.active .gbox, .gcell.active .glive', (e) => getComputedStyle(e).animationName); await ctx.close(); return a; };
    assert.notEqual(await moving('no-preference'), 'none'); assert.equal(await moving('reduce'), 'none');
  });
  await t.test('R4 Tab to the last row brings it whole into the stage', async () => {
    const { ctx, page } = await open(browser, AFTER, { w: 1920, h: 1080 });
    await page.focus('[data-open="norepo"]');
    const ok = await page.$eval('[data-open="norepo"]', (e) => { const r = e.getBoundingClientRect(), s = document.querySelector('svg.fgraph').getBoundingClientRect(); return r.top >= s.top && r.bottom <= s.bottom; }); assert.ok(ok);
    await shot(page, 'acg-after-last-row'); await ctx.close();
  });
  await t.test('30 agents in one stage, and a chain with no repo in the box no repo, last', async () => {
    const { ctx, page } = await open(browser, AFTER); const num = await page.$eval('[data-cell="crowd|build"] .gnum', (e) => e.textContent); assert.equal(num, '30');
    const names = await page.$$eval('[data-testid="grid-repo"] .grname', (l) => l.map((e) => e.textContent)); assert.equal(names.at(-1), 'no repo');
    await ctx.close();
  });
});
