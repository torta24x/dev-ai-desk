// BRN-T98 e2e [sev:high] Dev Desk T-0246 point 7: throwaway branches (CI tries) make no row on the Branches page, in a real browser at 1920x1080, before and after.
// Owner words: none (a review point of 24 December).
// The same steps run on two versions of the desk, one after the other, on one made-up project (real git, no network): 2 real branches (one waits 5 h, one
// is young) and 4 try branches (2 ci-try/, 2 e2e-try/), each with a commit whose local proof passed 5 h ago and that was never pushed.
// BRN-T98 s1 before: the 4 try rows stand in the list, each "stuck"; the project counts 5 stuck and the tab says 7 (main is one of them).
// BRN-T98 s2 after: no try row and no try name in the answer; the stuck number is lower by 4 (1) and the tab says 3; the rows of the real branches are the same.
// BRN-T98 s3 after, the dial: a line for each real branch, none for a try branch.
// BRN-T98 s4 two pictures 1920 wide, before left and after right: hidden-list.png, hidden-radial.png in docs/before-after/<branch>/.
// BRN-T98 s5 no console error, nothing leaves 127.0.0.1.
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder), DESK_E2E_PORT (free port), DESK_E2E_SHOTS (folder for the single pictures),
//   DESK_E2E_BEFORE_ROOT (a folder with the version before, f063c1a), DESK_E2E_BEFORE_SHA (its commit for the label), DESK_E2E_HEAD and DESK_E2E_BRANCH (commit and
//   name of the branch under test; read from git when not set), DESK_E2E_OUT (where the joined pictures go; docs/before-after/<branch> of this folder when not set).
// DESK_E2E_BOOT_ONLY=1 starts the desks, asks the API and stops: no browser, no picture; without DESK_E2E_BEFORE_ROOT then only this version.
// Own HOME and desk folder. Exit 1 on any failed step, 2 when it cannot start.
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

const stop = (why) => { console.log(why); process.exit(2); };
const E = process.env; const BOOT = E.DESK_E2E_BOOT_ONLY === '1';
for (const k of ['PLAYWRIGHT_DIR', 'DESK_E2E_SCRATCH', 'DESK_E2E_PORT', 'DESK_E2E_SHOTS', 'DESK_E2E_BEFORE_ROOT']) if (!E[k] && !(BOOT && ['PLAYWRIGHT_DIR', 'DESK_E2E_BEFORE_ROOT'].includes(k))) stop(`need env ${k}`);
const PORT = Number(E.DESK_E2E_PORT); const SHOTS = E.DESK_E2E_SHOTS; const BASE = `http://127.0.0.1:${PORT}`;
if (!Number.isInteger(PORT) || PORT < 1024 || PORT === 4780 || PORT === 4800) stop('DESK_E2E_PORT must be a free port that is not a live desk port');
const busy = () => new Promise((res) => { const s = net.connect(PORT, '127.0.0.1'); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); });
if (await busy()) stop(`port ${PORT} is busy`);
const WT = join(dirname(fileURLToPath(import.meta.url)), '..'); const OLD = E.DESK_E2E_BEFORE_ROOT;
if (OLD && !existsSync(join(OLD, 'src/server.mjs'))) stop('DESK_E2E_BEFORE_ROOT has no src/server.mjs');
if (OLD && realpathSync(OLD) === realpathSync(WT)) stop('DESK_E2E_BEFORE_ROOT is this folder: before and after would be the same');
const here = (args) => { try { return execFileSync('git', args, { cwd: WT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const OLD_SHA = E.DESK_E2E_BEFORE_SHA || 'f063c1a'; const HEAD = (E.DESK_E2E_HEAD || here(['rev-parse', 'HEAD'])).slice(0, 7); const BRANCH = E.DESK_E2E_BRANCH || here(['branch', '--show-current']);
if (!BOOT && (!HEAD || !BRANCH)) stop('need env DESK_E2E_HEAD and DESK_E2E_BRANCH: git does not tell them here');
if (/\.\.|^\/|[^A-Za-z0-9._/-]/.test(BRANCH)) stop('DESK_E2E_BRANCH is not a branch name');
const OUT = E.DESK_E2E_OUT || join(WT, 'docs/before-after', ...BRANCH.split('/'));
const chromium = BOOT ? null : createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test').chromium;
mkdirSync(E.DESK_E2E_SCRATCH, { recursive: true }); mkdirSync(SHOTS, { recursive: true });
const TOP = realpathSync(mkdtempSync(join(E.DESK_E2E_SCRATCH, 'brn-t98-'))); const HOME = join(TOP, 'home'); const MIN = 60_000; const T0 = Date.now();
let child = null; let browser = null; let page = null; let passed = 0; let total = 0; let code = 1;
const eq = (a, b, w) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); }; const must = (ok, w) => { if (!ok) throw new Error(w); };
const until = async (what, fn, ms = 60_000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`waited ${ms / 1000} s for: ${what}`); await sleep(200); } };
async function step(name, fn) { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n').slice(0, 3).join(' ')}`); } }

// ---- one made-up project ----
const WAITS = 'feature/shelf-count-by-aisle-for-each-store'; const YOUNG = 'feature/month-end-totals-of-the-ledger'; const REAL = [WAITS, YOUNG].sort();
const TRIES = ['ci-try/3f2a91c', 'ci-try/77be012', 'e2e-try/shelf-count', 'e2e-try/month-end'].sort();
for (const d of ['home/.claude/hooks', 'home/.claude/projects', 'stock', 'replay/green']) mkdirSync(join(TOP, d), { recursive: true });
writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'medium\n');
const env = { PATH: E.PATH, HOME, LANG: 'C', GIT_CONFIG_NOSYSTEM: '1' };
const git = (args, min) => { const d = `${Math.floor((T0 - min * MIN) / 1000)} +0000`; return execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', ...args], { cwd: join(TOP, 'stock'), env: { ...env, GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); };
execFileSync('git', ['init', '-q', '--bare', join(TOP, 'stock.git')], { env, stdio: 'ignore' }); git(['init', '-q'], 900); git(['symbolic-ref', 'HEAD', 'refs/heads/main'], 900); git(['commit', '-q', '--allow-empty', '-m', 'start'], 900);
git(['remote', 'add', 'gh', join(TOP, 'stock.git')], 900); git(['push', '-q', 'gh', 'main'], 900);
[WAITS, ...TRIES, YOUNG].forEach((b, i) => {
  const min = b === YOUNG ? 30 : 310 + i; git(['checkout', '-q', '-b', b, 'main'], min + 5); git(['commit', '-q', '--allow-empty', '-m', `Work on ${b.split('/')[1].replaceAll('-', ' ')}`], min); if (b === YOUNG) return;
  const f = join(TOP, 'replay/green', `${git(['rev-parse', 'HEAD'], 0)}.json`); const at = new Date(T0 - 300 * MIN); writeFileSync(f, '{}'); utimesSync(f, at, at);
});
git(['checkout', '-q', '--detach', 'main'], 20);

// ---- one desk of the given version, with a data folder of its own ----
async function start(which, root) {
  const DESK = join(TOP, `desk-${which}`); mkdirSync(join(DESK, 'inbox'), { recursive: true }); const cfg = JSON.parse(readFileSync(join(root, 'config.example.json'), 'utf8'));
  // The prefixes are not set here: the default of the version is what is tested.
  Object.assign(cfg, { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], prompt: { ...(cfg.prompt ?? {}), enabled: true, publicOn: false }, host: '127.0.0.1', allowedHosts: [], branches: { enabled: true, refreshMs: 30_000, replayHome: join(TOP, 'replay'), repos: [{ name: 'stock', dir: join(TOP, 'stock'), remote: 'gh', main: 'gh/main', proof: true }] } }); delete cfg.loginCommand; delete cfg.repos;
  writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2)); const { openStore } = await import(pathToFileURL(join(root, 'src/store.mjs')).href); openStore(join(DESK, 'desk.sqlite'), cfg).close();
  const fd = openSync(join(TOP, `${which}.log`), 'w'); child = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: root, stdio: ['ignore', fd, fd], env: { ...env, DESK_HOME: DESK, DESK_PORT: String(PORT) } });
  await until(`the desk (${which}) answers`, async () => { if (child.exitCode !== null) throw new Error(`the desk (${which}) ended with ${child.exitCode}`); try { return (await get('/api/board')).ok; } catch { return false; } }, 90_000);
}
async function end() {
  if (!child) return; const c = child; child = null; if (c.exitCode === null && c.signalCode === null) { const gone = new Promise((r) => c.once('exit', r)); c.kill('SIGTERM'); await Promise.race([gone, sleep(5000)]); if (c.exitCode === null && c.signalCode === null) { c.kill('SIGKILL'); await gone; } }
  await until('the port is free again', async () => !(await busy()), 10_000);
}
const get = (path) => fetch(BASE + path, { headers: { 'x-desk-user': 'owner1' } });
async function facts() {
  const p = await until('a full read', async () => { const x = await (await get('/api/branches')).json(); const r = x.repos?.[0]; return !x.reading && r?.read?.git?.ok && r.read.remote?.ok && r.rows.some((q) => q.branch === WAITS) ? r : null; }, 120_000);
  const rows = p.rows.filter((r) => r.branch !== 'main'); return { names: rows.map((r) => r.branch).sort(), stuck: rows.filter((r) => r.state === 'stuck').map((r) => r.branch).sort(), count: p.counts.stuck, real: REAL.map((b) => rows.find((r) => r.branch === b)).map((r) => [r.branch, r.state, r.stuck?.stage ?? null]), text: JSON.stringify(p) };
}

// ---- the page: the same steps for the two versions ----
const errors = []; const outside = []; const seen = {}; const api = {};
async function look(which) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' }); await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner1'); } catch { /* none */ } });
  await ctx.route((u) => !['127.0.0.1', ''].includes(u.hostname) && u.protocol.startsWith('http'), (r) => { const h = new URL(r.request().url()).hostname; if (!/^fonts\.(googleapis|gstatic)\.com$/.test(h)) outside.push(h); return r.abort(); });
  page = await ctx.newPage(); page.on('console', (m) => { const url = m.location()?.url ?? ''; if (m.type() !== 'error' || /fonts\.(googleapis|gstatic)\.com/.test(url)) return; if (/404/.test(m.text()) && (/\/api\/branches\/shot/.test(url) || url === `${BASE}/api/ci/runs`)) return; errors.push(`${which}: ${m.text()} ${url}`); }); page.on('pageerror', (e) => errors.push(`${which}: ${e.message}`));
  const main = page.locator('#branchesMain'); const shot = (name) => page.screenshot({ path: join(SHOTS, `hidden-${name}-${which}.png`) }); const want = which === 'before' ? [...REAL, ...TRIES] : REAL;
  await page.goto(`${BASE}/#branches`, { waitUntil: 'load', timeout: 90_000 }); await main.locator('[data-key="v:stages"]').click();
  for (const b of want) await main.locator('[data-lane-row]').filter({ has: page.locator(`[aria-label="Open ${b}"]`) }).waitFor({ state: 'visible', timeout: 60_000 });
  await page.mouse.move(3, 3); await page.waitForTimeout(600); const out = { rows: (await main.locator('[data-lane-row] [aria-label^="Open "]').evaluateAll((l) => [...new Set(l.map((n) => n.getAttribute('aria-label').slice(5)))])).filter((n) => n !== 'main').sort(), tab: (await page.locator('#brN').innerText()).trim() };
  await shot('list'); await main.locator('[data-key="v:dial"]').click(); await main.locator('[data-spoke]').first().waitFor({ state: 'visible', timeout: 60_000 }); await page.waitForTimeout(900);
  out.spokes = await main.locator('[data-spoke]').evaluateAll((l) => new Set(l.map((n) => n.dataset.spoke)).size); out.dial = (await main.evaluate((n) => n.textContent)); await shot('radial');
  await ctx.close(); page = null; console.log(`${which}: ${JSON.stringify({ ...out, dial: undefined })}`); return out;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Two pictures side by side, before left and after right, nothing cut or stretched: one PNG 1920 wide.
async function join2(name, title) {
  const src = (which) => `data:image/png;base64,${readFileSync(join(SHOTS, `hidden-${name}-${which}.png`)).toString('base64')}`; const half = (which, label) => `<section><h2 class="${which}">${esc(label)}</h2><img src="${src(which)}"></section>`;
  const p = await browser.newPage({ viewport: { width: 1920, height: 600 } }); await p.setContent(`<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;width:1920px;background:#fff;color:#16202c;font-family:"IBM Plex Sans","Segoe UI",Arial,sans-serif}h1{margin:0;padding:12px 16px;font-size:20px;font-weight:600}main{display:flex;gap:20px;align-items:flex-start}section{width:950px}h2{margin:0;padding:10px 16px;font-size:18px;font-weight:600}.before{background:#eceff3;color:#3d4856}.after{background:#e3effd;color:#0a4fa8}img{display:block;max-width:950px;height:auto;margin:0 auto}</style><h1>${esc(title)} (T-0246), ${esc(BRANCH)}</h1><main>${half('before', `Before ${OLD_SHA}`)}${half('after', `After ${HEAD}`)}</main>`);
  await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode()))); mkdirSync(OUT, { recursive: true }); const to = join(OUT, `hidden-${name}.png`); await p.screenshot({ path: to, fullPage: true }); await p.close();
  const b = readFileSync(to); eq(b.readUInt32BE(16), 1920, `width of ${name}`); must(b.readUInt32BE(20) >= 500, `${name} is only ${b.readUInt32BE(20)} high`);
}

const ALL = [...REAL, ...TRIES].sort(); const WANT = { before: { names: ALL, stuck: [WAITS, ...TRIES].sort(), count: 5, tab: '7' }, after: { names: REAL, stuck: [WAITS], count: 1, tab: '3' } };
try {
  const versions = [...(OLD ? [['before', realpathSync(OLD)]] : []), ['after', WT]]; if (!BOOT) browser = await chromium.launch();
  for (const [which, root] of versions) await step(which === 'before' ? `1 before (${OLD_SHA}): 4 try rows, each stuck` : '2 after: no try row, the stuck number lower by 4', async () => {
    try {
      await start(which, root); const f = api[which] = await facts(); const w = WANT[which];
      eq(f.names, w.names, `${which}, the rows`); eq(f.stuck, w.stuck, `${which}, the stuck rows`); eq(f.count, w.count, `${which}, the stuck number`); if (which === 'after') must(!/ci-try\/|e2e-try\//.test(f.text), 'a try name is still in the answer');
      if (!BOOT) { const s = seen[which] = await look(which); eq(s.rows, w.names, `${which}, the rows of the list`); eq(s.tab, w.tab, `${which}, the number of the tab`); }
    } finally { // the page goes before the desk, so it never asks a desk that is gone
      if (page) { try { await page.screenshot({ path: join(SHOTS, `brn-t98-fail-${which}.png`) }); } catch { /* no page */ } await page.context().close().catch(() => {}); page = null; }
      await end();
    }
  });
  if (api.before) await step('3 the real branches say the same before and after', async () => { must(api.after, 'this version was not read'); eq(api.after.real, api.before.real, 'the real rows'); });
  if (!BOOT) {
    await step('4 the dial: a line for each real branch, none for a try branch', async () => { must(seen.after && seen.before, 'the dial was not read'); eq(seen.before.spokes - seen.after.spokes, TRIES.length, 'lines fewer'); must(!/ci-try|e2e-try/.test(seen.after.dial), 'the dial names a try branch'); });
    await step('5 two pictures, before left and after right', async () => { must(seen.before && seen.after, 'both versions are needed'); await join2('list', 'Branches, Stages: throwaway CI branches make no row'); await join2('radial', 'The dial: only the real branches'); });
    await step('6 no console error and nothing leaves this machine', async () => { eq(errors.slice(0, 3), [], 'console errors'); eq(outside.slice(0, 3), [], 'requests to other hosts'); });
  }
  const want = BOOT ? versions.length + (OLD ? 1 : 0) : 6; console.log(`steps passed: ${passed} of ${total}`); code = passed === total && total === want ? 0 : 1;
} catch (e) { console.log(`stopped: ${String(e.message).split('\n')[0]}`); } finally {
  try { await browser?.close(); } catch { /* closed */ } try { await end(); } catch (e) { console.log(e.message); code = 1; }
  if (code) for (const which of ['before', 'after']) { const log = join(TOP, `${which}.log`); if (existsSync(log)) console.log(`--- ${which}\n${readFileSync(log, 'utf8').split('\n').slice(-10).join('\n')}`); }
  rmSync(TOP, { recursive: true, force: true });
}
process.exit(code);
