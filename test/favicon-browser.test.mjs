// FAV-T5 the Dev Desk tab icon in a real browser (T-0136, team 10, round r14)
// Owner words (12-15): "Something I forgot, dev does don't have a favicon. I think we need to have a favicon for that.
// Whatever it is, like, but just build one and then apply it. It seems very not professional to have that, not have that."
// Seam: the board page of the worktree's own createDeskServer (in-memory store), driven in Chromium at 1920x1080.
// Headless cannot shoot browser chrome, so a same-origin harness page (not shipped) draws a mock tab row, the icons
// at 16 px, 32 px, natural size and enlarged 8x, and the real board in an iframe.
// Red before: no icon files and no links (the page has no rel=icon svg link, the icon URLs 404).
// Mutation (builder): index.html href /favicon.svg -> /favicon2.svg (T5).
// Skips with a reason when Playwright is not found; fails instead when DD_SHOTS=1.
// Shots only with DD_SHOTS=1, to DD_SHOT_DIR (default ~/code/my-ops/dev-desk-work/T-0136/shots): fav-01-tab,
// fav-01-tab-dark, fav-02-board. Ports: first free of 4790-4799 on 127.0.0.1.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openStore } from '../src/store.mjs';
import { createDeskServer } from '../src/server.mjs';

const CONFIG = { users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], maxBuilding: 8, similarAt: 0.5, models: {} };
const SHOTS = process.env.DD_SHOTS === '1';
const SHOT_DIR = process.env.DD_SHOT_DIR || join(homedir(), 'code', 'my-ops', 'dev-desk-work', 'T-0136', 'shots');

async function loadPlaywright() {
  const tries = [];
  if (process.env.DD_PLAYWRIGHT) tries.push(() => import(pathToFileURL(process.env.DD_PLAYWRIGHT).href));
  tries.push(() => createRequire(join(homedir(), 'code/personal/career-ops-desk/'))('@playwright/test'));
  tries.push(() => import('playwright'));
  const pnpm = join(homedir(), 'code', 'AC_ERP', 'node_modules', '.pnpm');
  if (existsSync(pnpm)) tries.push(async () => { const { readdirSync } = await import('node:fs'); const d = readdirSync(pnpm).filter((n) => /^playwright@\d/.test(n)).sort().reverse()[0]; return import(pathToFileURL(join(pnpm, d, 'node_modules', 'playwright', 'index.js')).href); });
  for (const f of tries) { try { const m = await f(); const pw = m.default ?? m; if (pw.chromium) return pw; } catch { /* next */ } }
  return null;
}
const pw = await loadPlaywright();
const SKIP = !pw && !SHOTS ? 'Playwright not found (set DD_PLAYWRIGHT, or DD_SHOTS=1 to make this a failure)' : false;

const free = (port) => new Promise((r) => { const s = createServer(); s.once('error', () => r(false)); s.listen(port, '127.0.0.1', () => s.close(() => r(true))); });
let server = null; let browser = null;
after(async () => { try { await browser?.close(); } catch { /* ignore */ } if (server) { server.closeAllConnections(); await new Promise((r) => server.close(r)); } });

const harness = (title) => `<!doctype html><meta charset="utf-8"><body style="margin:0;font:14px sans-serif;background:#e8eaed">
<div id="tabs" style="display:flex;gap:8px;padding:8px 8px 0;background:#dee1e6"><div style="display:flex;align-items:center;gap:8px;background:#fff;padding:8px 14px;border-radius:8px 8px 0 0;width:240px">
<img id="t16" src="/favicon.svg" width="16" height="16"><span>${title}</span></div></div>
<div id="row" style="display:flex;gap:24px;align-items:flex-end;padding:12px;background:#fff">
<figure><img id="s32" src="/favicon.svg" width="32" height="32"><figcaption>svg 32</figcaption></figure>
<figure><img id="ico" src="/favicon.ico?h=1"><figcaption>ico</figcaption></figure>
<figure><img id="apple" src="/apple-touch-icon.png"><figcaption>apple 180</figcaption></figure>
<figure><img src="/favicon.svg" width="128" height="128" style="image-rendering:pixelated"><figcaption>16 px</figcaption></figure>
<figure><img src="/favicon.svg" width="256" height="256" style="image-rendering:pixelated"><figcaption>32 px</figcaption></figure></div>
<iframe src="/" style="width:100%;height:560px;border:0"></iframe></body>`;

test('FAV-T5 the board page shows the icon in a real browser', { skip: SKIP }, async () => {
  assert.ok(pw, 'Playwright not found');
  server = createDeskServer(openStore(':memory:', CONFIG));
  let port = 0; for (let p = 4790; p <= 4799 && !port; p++) if (await free(p)) port = p;
  assert.ok(port, 'no free port 4790-4799');
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  const base = `http://127.0.0.1:${port}`;
  browser = await pw.chromium.launch();
  if (SHOTS) mkdirSync(SHOT_DIR, { recursive: true });
  const open = async (colorScheme) => {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, colorScheme });
    await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner'); } catch { /* ignore */ } });
    return ctx;
  };
  const ctx = await open('light'); const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + '/', { waitUntil: 'load' });
  const hrefs = await page.evaluate(() => [...document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]')].map((l) => l.href));
  assert.ok(hrefs.includes(base + '/favicon.svg'), `svg icon link resolves to /favicon.svg, got ${JSON.stringify(hrefs)}`);
  assert.equal(await page.evaluate(() => document.querySelectorAll('link[rel=icon][type="image/svg+xml"]').length), 1, 'one svg icon link');
  for (const h of [base + '/favicon.svg', base + '/favicon.ico', base + '/apple-touch-icon.png']) {
    assert.ok(hrefs.includes(h), `page links ${h}`);
    assert.equal(await page.evaluate(async (u) => (await fetch(u)).status, h), 200, `${h} fetches 200 in page`);
  }
  assert.deepEqual(errors, [], 'no page error');
  const title = await page.title();

  await page.route(base + '/__fav-harness', (r) => r.fulfill({ contentType: 'text/html', body: harness(title) }));
  await page.goto(base + '/__fav-harness', { waitUntil: 'load' });
  await page.waitForFunction(() => [...document.images].every((i) => i.complete));
  const sizes = await page.evaluate(() => [...document.images].map((i) => [i.id, i.naturalWidth]));
  for (const [id, w] of sizes) assert.ok(w > 0, `image ${id || '(enlarged)'} loaded`);
  assert.equal(sizes.find((s) => s[0] === 'ico')[1], 32, 'ico natural width 32');
  assert.equal(sizes.find((s) => s[0] === 'apple')[1], 180, 'apple icon natural width 180');
  await page.waitForTimeout(1500);
  if (SHOTS) await page.screenshot({ path: join(SHOT_DIR, 'fav-01-tab.png'), clip: { x: 0, y: 0, width: 1920, height: 360 } });

  const pixel = async (scheme) => {
    const c = await open(scheme); const p = await c.newPage(); await p.goto(base + '/', { waitUntil: 'load' });
    const px = await p.evaluate(async () => {
      const img = new Image(); img.src = '/favicon.svg'; await img.decode();
      const cv = document.createElement('canvas'); cv.width = 32; cv.height = 32; const g = cv.getContext('2d'); g.drawImage(img, 0, 0, 32, 32);
      return [...g.getImageData(9, 16, 1, 1).data];
    });
    if (SHOTS && scheme === 'dark') {
      await p.route(base + '/__fav-harness', (r) => r.fulfill({ contentType: 'text/html', body: harness(title) }));
      await p.goto(base + '/__fav-harness', { waitUntil: 'load' }); await p.waitForTimeout(1500);
      await p.screenshot({ path: join(SHOT_DIR, 'fav-01-tab-dark.png'), clip: { x: 0, y: 0, width: 1920, height: 360 } });
    }
    await c.close(); return px;
  };
  const light = await pixel('light'); const dark = await pixel('dark');
  assert.ok(light[2] >= 200 && dark[2] >= 200, `blue channel high in both: light ${light}, dark ${dark}`);
  assert.ok(Math.abs(light[0] - dark[0]) > 40, `red differs between light ${light} and dark ${dark}`);
  if (SHOTS) await page.screenshot({ path: join(SHOT_DIR, 'fav-02-board.png'), fullPage: false });
  await ctx.close();
});
