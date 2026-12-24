// BRN-T86 e2e [sev:high] Dev Desk T-0244: a committed before and after picture is the visual of its own branch only, in a real browser at 1920x1080.
// Owner words (2026-12-24, verbatim): "one screenshot that has both the segment in one screenshot. Left will be the previous one, the right will be the new one"
// The same steps run on two versions of the desk, one after the other, on one scratch project: an older version (before) and this folder (after).
// Two branches changed a screen. The first committed docs/before-after/<its name>/due-date.png; the second was cut from it, so its worktree has that folder too.
// BRN-T86 s1 before: both rows miss their screenshot, and the window of the first has no picture.
// BRN-T86 s2 after: the first row misses nothing and its window shows that picture, its real bytes; the second row still misses its own.
// BRN-T86 s3 the two pages become one picture 1920 wide, before left and after right, and the desk counts that picture for the branch that commits it.
// BRN-T86 s4 no console error; no request leaves 127.0.0.1.
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder), DESK_E2E_PORT (free port), DESK_E2E_SHOTS (folder for the pictures),
//   DESK_E2E_OLD (folder with the older version, unpacked), DESK_E2E_OLD_SHA (its commit, a6f7b52 when not set), DESK_E2E_HEAD and DESK_E2E_BRANCH
//   (commit and name of the branch under test for the labels; read from git when not set). Result: own-folder-counts.png and own-folder-counts-close.png in DESK_E2E_SHOTS.
// DESK_E2E_BOOT_ONLY=1 starts the stacks, asks the API and stops: no browser, no picture; without DESK_E2E_OLD then only this version.
// Own HOME and desk folder; no network. Exit 1 on any failed step, 2 when it cannot start.
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

const stop = (why) => { console.log(why); process.exit(2); };
const E = process.env; const BOOT = E.DESK_E2E_BOOT_ONLY === '1';
for (const k of ['PLAYWRIGHT_DIR', 'DESK_E2E_SCRATCH', 'DESK_E2E_PORT', 'DESK_E2E_SHOTS', 'DESK_E2E_OLD']) if (!E[k] && !(BOOT && ['PLAYWRIGHT_DIR', 'DESK_E2E_OLD'].includes(k))) stop(`need env ${k}`);
const PORT = Number(E.DESK_E2E_PORT); const SHOTS = E.DESK_E2E_SHOTS; const BASE = `http://127.0.0.1:${PORT}`;
if (!Number.isInteger(PORT) || PORT < 1024 || PORT === 4780 || PORT === 4800) stop('DESK_E2E_PORT must be a free port that is not a live desk port');
const busy = () => new Promise((res) => { const s = net.connect(PORT, '127.0.0.1'); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); });
if (await busy()) stop(`port ${PORT} is busy`);
const WT = join(dirname(fileURLToPath(import.meta.url)), '..');
if (E.DESK_E2E_OLD && !existsSync(join(E.DESK_E2E_OLD, 'src/server.mjs'))) stop('DESK_E2E_OLD has no src/server.mjs');
if (E.DESK_E2E_OLD && realpathSync(E.DESK_E2E_OLD) === realpathSync(WT)) stop('DESK_E2E_OLD is this folder: before and after would be the same');
const here = (args) => { try { return execFileSync('git', args, { cwd: WT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const OLD_SHA = E.DESK_E2E_OLD_SHA || 'a6f7b52'; const HEAD = (E.DESK_E2E_HEAD || here(['rev-parse', 'HEAD'])).slice(0, 7); const BRANCH = E.DESK_E2E_BRANCH || here(['branch', '--show-current']);
if (!BOOT && (!HEAD || !BRANCH)) stop('need env DESK_E2E_HEAD and DESK_E2E_BRANCH: git does not tell them here');
const chromium = BOOT ? null : createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test').chromium;
mkdirSync(E.DESK_E2E_SCRATCH, { recursive: true }); mkdirSync(SHOTS, { recursive: true });
const TOP = realpathSync(mkdtempSync(join(E.DESK_E2E_SCRATCH, 'brn-t86-'))); const HOME = join(TOP, 'home'); const H = 3600_000; const T0 = Date.now();
let child = null; let browser = null; let page = null; let passed = 0; let total = 0; let code = 1;

const eq = (a, b, w) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); }; const must = (ok, w) => { if (!ok) throw new Error(w); };
const until = async (what, fn, ms = 60_000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`waited ${ms / 1000} s for: ${what}`); await sleep(200); } };
async function step(name, fn) { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n').slice(0, 3).join(' ')}`); } }

// ---- one project, made with real git: two branches that changed a screen ----
const OWN = 'feature/due-date-on-the-loan-list'; const SIBLING = 'feature/reminder-on-the-loan-list'; const PICTURE = `docs/before-after/${OWN}/due-date.png`;
for (const d of ['home/.claude/hooks', 'home/.claude/projects', 'bin', 'wt', 'replay/green', 'alpha/public']) mkdirSync(join(TOP, d), { recursive: true });
writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'medium\n'); writeFileSync(join(TOP, 'bin', 'gh'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
const env = { PATH: `${join(TOP, 'bin')}:${E.PATH}`, HOME, LANG: 'C', GIT_CONFIG_NOSYSTEM: '1' };
const git = (args, h) => { const d = `${Math.floor((T0 - h * H) / 1000)} +0000`; return execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', ...args], { cwd: join(TOP, 'alpha'), env: { ...env, GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); };
const save = (subject, files, h) => { for (const [name, text] of Object.entries(files)) { const p = join(TOP, 'alpha', name); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); git(['add', '--', name], h); } git(['commit', '-q', '-m', subject], h); };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body)); return Buffer.concat([len, body, crc]); };
// A stand-in for a joined picture: a list in grey on the left, the same list with one blue column more on the right.
const joined = (w = 1920, h = 1080) => {
  const row = (y) => { const b = Buffer.alloc(w * 3 + 1, 255); const line = y > 90 && y % 60 < 14; for (let x = 0; x < w; x++) { const half = x >= w / 2; const at = half ? x - w / 2 : x; const c = y < 60 ? (half ? [10, 79, 168] : [96, 108, 124]) : line && at > 40 && at < 560 ? [190, 198, 208] : line && half && at > 640 && at < 860 ? [9, 105, 221] : null; if (c) b.set(c, x * 3 + 1); } b[0] = 0; return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('tEXt', Buffer.from(`pad\0${'.'.repeat(24 * 1024)}`)), chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: h }, (_, y) => row(y))))), chunk('IEND', Buffer.alloc(0))]);
};
const IMAGE = joined();
git(['init', '-q'], 90); git(['symbolic-ref', 'HEAD', 'refs/heads/main'], 90); save('start', { 'public/loans.css': 'a{}\n' }, 90);
// Younger than two hours: an older branch with no pull request is quiet, and a first visit does not show quiet branches.
git(['checkout', '-q', '-b', OWN], 1.5); save('Show the due date on the loan list', { 'public/due.css': 'b{}\n', [PICTURE]: IMAGE }, 1.2);
git(['checkout', '-q', '-b', SIBLING], 1); save('Show a reminder on the loan list', { 'public/reminder.css': 'c{}\n' }, .5); git(['checkout', '-q', '--detach', 'main'], .4);
git(['worktree', 'add', '-q', join(TOP, 'wt', 'own'), OWN], .4); git(['worktree', 'add', '-q', join(TOP, 'wt', 'sibling'), SIBLING], .4);
for (const w of ['own', 'sibling']) if (!existsSync(join(TOP, 'wt', w, PICTURE))) stop(`the picture is not in the worktree ${w}`);

// ---- one desk of the given version, with a data folder of its own ----
async function start(which, root) {
  const DESK = join(TOP, `desk-${which}`); mkdirSync(join(DESK, 'inbox'), { recursive: true }); const cfg = JSON.parse(readFileSync(join(root, 'config.example.json'), 'utf8'));
  Object.assign(cfg, { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], prompt: { ...(cfg.prompt ?? {}), enabled: true, publicOn: false }, host: '127.0.0.1', allowedHosts: [], branches: { enabled: true, refreshMs: 30_000, replayHome: join(TOP, 'replay'), shots: { roots: [join(TOP, 'wt')] }, repos: [{ name: 'alpha', dir: join(TOP, 'alpha'), main: 'main' }] } }); delete cfg.loginCommand; delete cfg.repos;
  writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2)); const { openStore } = await import(pathToFileURL(join(root, 'src/store.mjs')).href); openStore(join(DESK, 'desk.sqlite'), cfg).close();
  const fd = openSync(join(TOP, `${which}.log`), 'w'); child = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: root, stdio: ['ignore', fd, fd], env: { ...env, DESK_HOME: DESK, DESK_PORT: String(PORT) } });
  await until(`the desk (${which}) answers`, async () => { if (child.exitCode !== null) throw new Error(`the desk (${which}) ended with ${child.exitCode}`); try { return (await get('/api/board')).ok; } catch { return false; } }, 90_000);
}
async function end() {
  if (!child) return; const c = child; child = null; if (c.exitCode === null && c.signalCode === null) { const gone = new Promise((r) => c.once('exit', r)); c.kill('SIGTERM'); await Promise.race([gone, sleep(5000)]); if (c.exitCode === null && c.signalCode === null) { c.kill('SIGKILL'); await gone; } }
  await until('the port is free again', async () => !(await busy()), 10_000);
}
const get = (path) => fetch(BASE + path, { headers: { 'x-desk-user': 'owner1' } });
// What the API says for the two branches: state and count of the pictures, and the picture itself.
async function facts() {
  const rows = await until('a full read', async () => { const x = await (await get('/api/branches')).json(); const r = x.repos?.[0]?.rows ?? []; const two = [OWN, SIBLING].map((b) => r.find((y) => y.branch === b)); return !x.reading && two.every((y) => y?.shots && y.shots.state !== 'unknown') ? two : null; });
  for (const r of rows) must(r.state !== 'quiet', `${r.branch} is quiet: the page would hide it`); const out = []; for (const r of rows) { const res = await get(`/api/branches/shot?id=${r.id}&n=0`); out.push([r.shots.state, r.shots.have, res.status, res.ok && Buffer.from(await res.arrayBuffer()).equals(IMAGE)]); } return out;
}
const NONE = ['missing', 0, 404, false]; const WANT = { before: [NONE, NONE], after: [['ok', 1, 200, true], NONE] };

// ---- the page: the same steps for the two versions ----
const errors = []; const outside = [];
async function look(which) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' }); await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner1'); } catch { /* none */ } });
  await ctx.route((u) => !['127.0.0.1', ''].includes(u.hostname) && u.protocol.startsWith('http'), (r) => { const h = new URL(r.request().url()).hostname; if (!/^fonts\.(googleapis|gstatic)\.com$/.test(h)) outside.push(h); return r.abort(); });
  page = await ctx.newPage(); page.on('console', (m) => { const url = m.location()?.url ?? ''; if (m.type() !== 'error' || /fonts\.(googleapis|gstatic)\.com/.test(url)) return; if (/404/.test(m.text()) && (/\/api\/branches\/shot/.test(url) || url === `${BASE}/api/ci/runs`)) return; errors.push(`${which}: ${m.text()} ${url}`); }); page.on('pageerror', (e) => errors.push(`${which}: ${e.message}`));
  const row = (name) => page.locator('#branchesMain [data-lane-row]').filter({ has: page.locator(`[aria-label="Open ${name}"]`) }); const panel = page.locator('#branchesMain #brPanel');
  await page.goto(`${BASE}/#branches`, { waitUntil: 'load', timeout: 90_000 }); for (const b of [OWN, SIBLING]) await row(b).waitFor({ state: 'visible', timeout: 60_000 });
  const seen = {};
  for (const b of [SIBLING, OWN]) { // its own window last: it stays open for the picture
    await row(b).locator('.blopen').click(); await panel.waitFor({ state: 'visible' }); await panel.locator('.bdpic img, .bdnoshot').first().waitFor({ state: 'visible', timeout: 30_000 });
    const img = panel.locator('.bdpic img'); const there = await img.count() > 0; if (there) await until('the picture is drawn', async () => (await img.evaluate((x) => x.complete && x.naturalWidth)) === 1920, 20_000);
    seen[b] = { row: await row(b).locator('.blshots').count() ? 'missing' : 'none missing', window: there ? 'picture' : await panel.locator('.bdnoshot').innerText(), tally: await panel.locator('.bdtally').innerText(), name: there ? /due-date/.test(await panel.locator('.bdshotat').innerText()) : false };
    if (b === SIBLING) { await page.keyboard.press('Escape'); await panel.waitFor({ state: 'detached' }); }
  }
  await page.mouse.move(3, 3); await page.waitForTimeout(900); await page.screenshot({ path: join(SHOTS, `own-folder-${which}.png`) }); await panel.screenshot({ path: join(SHOTS, `own-folder-${which}-close.png`) });
  if (which === 'after') { await panel.locator('.bdpic').click(); const big = panel.locator('.bdlarge > img'); await big.waitFor({ state: 'visible' }); await until('the large picture', async () => (await big.evaluate((x) => x.naturalWidth)) === 1920, 20_000); await page.keyboard.press('Escape'); await panel.locator('.bdlarge').waitFor({ state: 'detached' }); }
  await ctx.close(); page = null; console.log(`${which}: ${JSON.stringify(seen)}`); return seen;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Two pictures side by side, before left and after right, nothing cut or stretched: one PNG 1920 wide.
async function join2(tail, out) {
  const src = (which) => `data:image/png;base64,${readFileSync(join(SHOTS, `own-folder-${which}${tail}.png`)).toString('base64')}`; const half = (which, label) => `<section><h2 class="${which}">${esc(label)}</h2><img src="${src(which)}"></section>`;
  const p = await browser.newPage({ viewport: { width: 1920, height: 600 } }); await p.setContent(`<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;width:1920px;background:#fff;color:#16202c;font-family:"IBM Plex Sans","Segoe UI",Arial,sans-serif}h1{margin:0;padding:12px 16px;font-size:20px;font-weight:600}main{display:flex;gap:20px;align-items:flex-start}section{width:950px}h2{margin:0;padding:10px 16px;font-size:18px;font-weight:600}.before{background:#eceff3;color:#3d4856}.after{background:#e3effd;color:#0a4fa8}img{display:block;max-width:950px;height:auto;margin:0 auto}</style><h1>A committed before and after picture counts for its own branch (T-0244), ${esc(BRANCH)}</h1><main>${half('before', `Before ${OLD_SHA}`)}${half('after', `After ${HEAD}`)}</main>`);
  await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode()))); await p.screenshot({ path: join(SHOTS, out), fullPage: true }); await p.close();
  const b = readFileSync(join(SHOTS, out)); eq(b.readUInt32BE(16), 1920, `width of ${out}`); must(b.readUInt32BE(20) >= 500, `${out} is only ${b.readUInt32BE(20)} high`); return b;
}

try {
  const versions = [...(E.DESK_E2E_OLD ? [['before', realpathSync(E.DESK_E2E_OLD)]] : []), ['after', WT]]; if (!BOOT) browser = await chromium.launch(); const missing = { row: 'missing', window: 'No screenshot saved' };
  for (const [which, root] of versions) await step(which === 'before' ? `1 before (${OLD_SHA}): the committed picture does not count` : '2 after: it counts for its own branch and for no other', async () => {
    try {
      await start(which, root); eq(await facts(), WANT[which], `${which}, the API: own, sibling`); if (BOOT) return; const seen = await look(which); const short = (s) => ({ row: s.row, window: s.window });
      eq(short(seen[SIBLING]), missing, 'the sibling'); must(/^Screenshots missing/.test(seen[SIBLING].tally), `the window of the sibling says: ${seen[SIBLING].tally}`);
      if (which === 'before') { eq(short(seen[OWN]), missing, 'its own branch'); return; }
      eq(short(seen[OWN]), { row: 'none missing', window: 'picture' }, 'its own branch'); must(!/missing/i.test(seen[OWN].tally), `its window says: ${seen[OWN].tally}`); must(seen[OWN].name, 'the window names the picture');
    } finally { // the page goes before the desk, so it never asks a desk that is gone
      if (page) { try { await page.screenshot({ path: join(SHOTS, `brn-t86-fail-${which}.png`) }); } catch { /* no page */ } await page.context().close().catch(() => {}); page = null; } await end();
    }
  });
  if (!BOOT) {
    await step('3 one picture, before left and after right, that the desk counts for its branch', async () => {
      const pair = [['own-folder-counts.png', await join2('', 'own-folder-counts.png')], ['own-folder-counts-close.png', await join2('-close', 'own-folder-counts-close.png')]]; const dir = join(TOP, 'wt', 'this'); const shelf = join(dir, 'docs/before-after', ...BRANCH.split('/')); mkdirSync(shelf, { recursive: true }); for (const [name, buf] of pair) writeFileSync(join(shelf, name), buf);
      const { countShots } = await import(pathToFileURL(join(WT, 'src/branch-shots.mjs')).href); const ask = { dir, roots: [join(TOP, 'wt')] }; const mine = await countShots({ ...ask, branch: BRANCH }); eq([mine.have, mine.results, mine.flow], [1, 0, true], 'the picture and its close look, for this branch'); const other = await countShots({ ...ask, branch: SIBLING }); eq([other.have, other.results, other.flow], [0, 0, false], 'for another branch');
    });
    await step('4 no console error and nothing leaves this machine', async () => { eq(errors.slice(0, 3), [], 'console errors'); eq(outside.slice(0, 3), [], 'requests to other hosts'); });
  }
  console.log(`steps passed: ${passed} of ${total}`); code = passed === total && total === (BOOT ? versions.length : 4) ? 0 : 1;
} catch (e) { console.log(`stopped: ${String(e.message).split('\n')[0]}`); } finally {
  try { await browser?.close(); } catch { /* closed */ } try { await end(); } catch (e) { console.log(e.message); code = 1; }
  for (const which of ['before', 'after']) { const log = join(TOP, `${which}.log`); if (existsSync(log)) { const text = readFileSync(log, 'utf8'); appendFileSync(join(SHOTS, 'stack.log'), `--- ${which}\n${text}`); if (code) console.log(`--- ${which}\n${text.split('\n').slice(-10).join('\n')}`); } }
  rmSync(TOP, { recursive: true, force: true });
}
process.exit(code);
