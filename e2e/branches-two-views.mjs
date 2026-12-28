// BRN-T90 e2e [sev:med] Dev Desk T-0277: in a real browser at 1920x1080 the Branches page has two views, and a reader who had chosen the deleted one lands on the Dial.
// Owner words (2026-12-25, verbatim): "Simply delete the 3D version of branches. That doesn't make a lot of sense. What we have in Radial is much more sensible."
// These words replace those of 12-22 ("more 3d") on the third view.
// 01 the older desk: the switch has three words · 02 the older desk: a kept choice of the third view draws it
// 03 this desk: the switch reads Stages, Dial · 04 this desk: the same kept choice opens the Dial, and the browser now keeps "dial"
// 05 one picture 1920 wide of the switch: before left, after right, each with its commit · 06 the same for the kept choice · 07 no error, nothing leaves 127.0.0.1
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder, default the temp folder), DESK_E2E_PORT (default 5140; never 4780 or 4800),
//   DESK_E2E_SHOTS (default <worktree>/.playwright-mcp), DESK_E2E_OLD (folder with the older version, unpacked: git archive 29641aa) and DESK_E2E_OLD_SHA (its commit), both needed;
//   DESK_E2E_HEAD and DESK_E2E_BRANCH: commit and name for the labels and the folder, read from git when not set.
//   Result: docs/before-after/<branch>/branches-switch-has-two-views.png and kept-3d-choice-opens-the-dial.png, and the four single pictures in the shots folder.
// Both desks answer /api/branches with the same made-up branches (test/brn-shapes.mjs). Own temp HOME and desk folder, removed at the end. The last line has the count. Exit 1 on a failed step, 2 when it cannot start.
import { existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { openBench, must, WT } from '../test/fixtures/desk-bench.mjs';
import { shapes, viewOf } from '../test/brn-shapes.mjs';

const E = process.env; const stop = (why) => { console.log(why); process.exit(2); }; const git1 = (...a) => { try { return execFileSync('git', a, { cwd: WT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const OLD_DIR = E.DESK_E2E_OLD ? realpathSync(E.DESK_E2E_OLD) : null, OLD_SHA = (E.DESK_E2E_OLD_SHA ?? '').slice(0, 7), HEAD = (E.DESK_E2E_HEAD || git1('rev-parse', 'HEAD')).slice(0, 7), BRANCH = E.DESK_E2E_BRANCH || git1('branch', '--show-current');
if (!OLD_DIR || !existsSync(join(OLD_DIR, 'src/server.mjs')) || OLD_DIR === realpathSync(WT) || !OLD_SHA || !HEAD || !BRANCH) stop('DESK_E2E_OLD must be the older version of the desk, with DESK_E2E_OLD_SHA; DESK_E2E_HEAD and DESK_E2E_BRANCH when git does not tell them');
if (E.DESK_E2E_SCRATCH) { mkdirSync(E.DESK_E2E_SCRATCH, { recursive: true }); process.env.TMPDIR = E.DESK_E2E_SCRATCH; } // desk-bench makes its folder there
const b = await openBench({ name: 'two', port: 5140, want: 7 }); const eq = (a, c, w) => must(JSON.stringify(a) === JSON.stringify(c), `${w}: got ${JSON.stringify(a)}, want ${JSON.stringify(c)}`);
const M = '#branchesMain'; const OWN = join(WT, 'docs', 'before-after', BRANCH); const PAIRS = { switch: 'branches-switch-has-two-views.png', kept: 'kept-3d-choice-opens-the-dial.png' };
const KEPT = { v: 1, fav: [], view: 'yard', viewPicked: true }; // what the browser of a reader who chose the third view holds
const outside = []; let stored = null; // stored: put into the browser before the page loads
try {
  const answer = JSON.stringify(viewOf(shapes().map(([, r]) => r)));
  b.config((c) => ({ branches: { ...c.branches, enabled: true, gh: join(b.TOP, 'no-gh'), replayHome: join(b.TOP, 'replay'), shots: { roots: [] }, repos: [] } }));
  b.routes = async (ctx) => {
    if (stored) await ctx.addInitScript((s) => { try { localStorage.setItem('desk-branches', s); } catch { /* none */ } }, JSON.stringify(stored));
    await ctx.route('**/api/branches*', (r) => (/\/api\/branches(\?|$)/.test(r.request().url()) ? r.fulfill({ contentType: 'application/json', body: answer }) : r.fallback()));
    ctx.on('request', (r) => { const u = new URL(r.url()); if (u.protocol.startsWith('http') && u.hostname !== '127.0.0.1' && !/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) outside.push(u.hostname); });
  };
  const at = (sel) => b.page.locator(`${M} ${sel}`); const words = async () => (await at('[role="radio"]').allTextContents()).map((t) => t.trim()); const checked = async () => (await at('[role="radio"][aria-checked="true"]').allTextContents()).map((t) => t.trim());
  // The page as a reader opens it: with nothing kept, or with the kept choice. The picture is taken when the drawing stands.
  const open = async (kept, drawn, file) => { stored = kept; if (b.page) await b.page.context().close(); b.page = await b.open('owner1', { hash: '#branches' }); await at(drawn).first().waitFor({ state: 'visible', timeout: 30_000 }); await b.page.waitForTimeout(900); await b.shot(file); };

  await b.serve(OLD_DIR);
  await b.step('01 the older desk: three words in the switch', async () => { await open(null, '[data-lane-row]', 'two-switch-before.png'); eq(await words(), ['Stages', 'Dial', '3D'], 'the switch'); eq(await checked(), ['Stages'], 'on'); });
  await b.step('02 the older desk: the kept choice draws the third view', async () => { await open(KEPT, '.byard [data-spoke]', 'two-kept-before.png'); eq(await checked(), ['3D'], 'on'); });
  await b.page?.context().close(); b.page = null; await b.stop(); b.errors.length = 0; outside.length = 0;

  await b.serve(WT);
  await b.step('03 this desk: Stages and Dial', async () => { await open(null, '[data-lane-row]', 'two-switch-after.png'); eq(await words(), ['Stages', 'Dial'], 'the switch'); eq(await checked(), ['Stages'], 'on'); eq(await at('[data-key="v:yard"]').count(), 0, 'no third key'); });
  await b.step('04 this desk: the kept choice opens the Dial and is written back', async () => {
    await open(KEPT, '.brdial [data-spoke]', 'two-kept-after.png'); eq(await checked(), ['Dial'], 'on'); eq(await at('[data-lane-row]').count(), 0, 'no rows of Stages');
    const now = await b.page.evaluate(() => JSON.parse(localStorage.getItem('desk-branches'))); eq([now.view, now.viewPicked], ['dial', true], 'what the browser keeps');
  });
  const pair = async (name, title, before, after) => {
    const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); const half = (which, label, file) => `<section><h2 class="${which}">${esc(label)}</h2><img src="data:image/png;base64,${readFileSync(join(b.SHOTS, file)).toString('base64')}"></section>`;
    const p = await b.page.context().newPage(); await p.setViewportSize({ width: 1920, height: 600 }); await p.setContent(`<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;width:1920px;background:#fff;color:#16202c;font-family:"IBM Plex Sans","Segoe UI",Arial,sans-serif}h1{margin:0;padding:12px 16px;font-size:20px;font-weight:600}main{display:flex;gap:20px}section{width:950px}h2{margin:0;padding:10px 16px;font-size:18px;font-weight:600}.before{background:#eceff3;color:#3d4856}.after{background:#e3effd;color:#0a4fa8}img{display:block;width:950px;height:auto;margin:0 0 12px}</style><h1>${esc(title)} (T-0277), ${esc(BRANCH)}</h1><main>${half('before', `Before ${OLD_SHA}`, before)}${half('after', `After ${HEAD}`, after)}</main>`);
    mkdirSync(OWN, { recursive: true }); await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode()))); await p.screenshot({ path: join(OWN, name), fullPage: true }); await p.close(); const png = readFileSync(join(OWN, name)); eq(png.readUInt32BE(16), 1920, 'the width'); must(png.readUInt32BE(20) > 500, 'the height');
  };
  await b.step('05 one picture of the switch: before left, after right', () => pair(PAIRS.switch, 'Branches page: the switch of the views', 'two-switch-before.png', 'two-switch-after.png'));
  await b.step('06 one picture of the kept choice: before left, after right', () => pair(PAIRS.kept, 'Branches page: a reader who had chosen the third view', 'two-kept-before.png', 'two-kept-after.png'));
  await b.step('07 no error, nothing leaves the machine', async () => { eq(b.errors.slice(0, 3), [], 'errors'); eq(outside.slice(0, 3), [], 'other hosts'); });
} catch (e) { console.log(`stopped: ${String(e.stack).split('\n').slice(0, 2).join(' ')}`); }
await b.end();
