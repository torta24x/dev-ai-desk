// Changed 12-29 (T-0392), owner: "Second is what branch have been just pulled from, right? Main, dev, any other feature branch, that should be clearly highlighted, and it's hard to have its own slightly thicker ring. Right now it's very thin ring overall."
//   The 8 marks (dot, triangle, "?") are gone: the 8 rows lie under segments of a band (3 from the base, 1 of them a guess; 4 from a branch, 1 a guess, f without an arc; 1 not known), counted from the titles of the hit layer ("Pulled from X: n branches").
//   The arcs are hidden at rest and light on hover, as before. Earlier ask held: T-0297 (12-26) "one outer circle ... which branch from where it has been pulled". Pictures: BRN-T108.
// BRN-T102 e2e [sev:high] Dev Desk T-0297: the outer ring of the dial says from where each branch was cut, in a real browser at 1920x1080 and 1366x768, before and after.
// Owner words (2026-12-26, verbatim): "Just have one outer circle up on the radial part, which shows which branch from where it has been pulled".
// The same steps run on two versions of the desk, one after the other, on one made-up project (real git, no network): main, dev and 8 branches, each cut a different way:
//   a from dev by name; b from a; c from b (a chain); d from a sha on the dev line; e from a sha of a that has moved on since, no reflog (not known);
//   f from ci-try/ring-x, a branch the desk hides (no line on the dial); g on the tip of a, no reflog (a guess, from a); h from dev, no reflog (probably dev).
// BRN-T102 s1 before: no ring, no origin in the answer. s2 after: the answer and the dial agree: 8 marks = from the base 3 (1 hollow), from a branch 4 (1 hollow, f has no arc), not known 1; no mark on main or dev.
// BRN-T102 s3 after, hover c: its arc and mark light, b is kin, the card says "Pulled from <b>". s4 after at 1366x768: the same 8 marks.
// BRN-T102 s5 pictures: origin-ring.png (before left, after right, 1920 wide), origin-ring-1366.png, origin-ring-hover.png in docs/before-after/<branch>/. s6 no console error, nothing leaves 127.0.0.1.
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder), DESK_E2E_PORT (free port), DESK_E2E_SHOTS (folder for the single pictures),
//   DESK_E2E_BEFORE_ROOT (a folder with the version before, 15856e2), DESK_E2E_BEFORE_SHA (its commit for the label), DESK_E2E_HEAD and DESK_E2E_BRANCH (commit and name of the branch under test;
//   read from git when not set), DESK_E2E_OUT (where the pictures go; docs/before-after/<branch> of this folder when not set).
// DESK_E2E_BOOT_ONLY=1 starts the desks, asks the API and stops: no browser, no picture; without DESK_E2E_BEFORE_ROOT then only this version.
// Own HOME and desk folder. Exit 1 on any failed step, 2 when it cannot start. Written, not run, by the test writer: the run agent runs it.
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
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
const OLD_SHA = E.DESK_E2E_BEFORE_SHA || '15856e2'; const HEAD = (E.DESK_E2E_HEAD || here(['rev-parse', 'HEAD'])).slice(0, 7); const BRANCH = E.DESK_E2E_BRANCH || here(['branch', '--show-current']);
if (!BOOT && (!HEAD || !BRANCH)) stop('need env DESK_E2E_HEAD and DESK_E2E_BRANCH: git does not tell them here');
if (/\.\.|^\/|[^A-Za-z0-9._/-]/.test(BRANCH)) stop('DESK_E2E_BRANCH is not a branch name');
const OUT = E.DESK_E2E_OUT || join(WT, 'docs/before-after', ...BRANCH.split('/'));
const chromium = BOOT ? null : createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test').chromium;
mkdirSync(E.DESK_E2E_SCRATCH, { recursive: true }); mkdirSync(SHOTS, { recursive: true });
const TOP = realpathSync(mkdtempSync(join(E.DESK_E2E_SCRATCH, 'brn-t102-'))); const HOME = join(TOP, 'home'); const MIN = 60_000; const T0 = Date.now();
let child = null; let browser = null; let page = null; let passed = 0; let total = 0; let code = 1;
const eq = (a, b, w) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); }; const must = (ok, w) => { if (!ok) throw new Error(w); };
const until = async (what, fn, ms = 60_000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`waited ${ms / 1000} s for: ${what}`); await sleep(200); } };
async function step(name, fn) { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n').slice(0, 3).join(' ')}`); } }

// ---- one made-up project: main, dev and 8 branches ----
const N = { a: 'feature/ring-a-from-dev', b: 'feature/ring-b-from-a', c: 'feature/ring-c-from-b', d: 'feature/ring-d-from-a-dev-sha', e: 'feature/ring-e-not-known', f: 'feature/ring-f-parent-hidden', g: 'feature/ring-g-guess-from-a', h: 'feature/ring-h-guess-dev' };
const HIDDEN = 'ci-try/ring-x'; const NAMES = Object.values(N).sort();
for (const d of ['home/.claude/hooks', 'home/.claude/projects', 'stock']) mkdirSync(join(TOP, d), { recursive: true });
writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'medium\n');
const env = { PATH: E.PATH, HOME, LANG: 'C', GIT_CONFIG_NOSYSTEM: '1' };
const git = (args, min) => { /* min / 20: a branch without a commit for some hours is quiet and stands on no dial */ const d = `${Math.floor((T0 - min * MIN / 20) / 1000)} +0000`; return execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: join(TOP, 'stock'), env: { ...env, GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); };
const save = (subject, file, min) => { writeFileSync(join(TOP, 'stock', file), `${subject}\n`); git(['add', '--', file], min); git(['commit', '-q', '-m', subject], min); return git(['rev-parse', 'HEAD'], min); };
const noLog = (b) => rmSync(join(TOP, 'stock/.git/logs/refs/heads', b), { force: true });
git(['init', '-q'], 900); git(['symbolic-ref', 'HEAD', 'refs/heads/main'], 900); git(['commit', '-q', '--allow-empty', '-m', 'start'], 900);
git(['checkout', '-q', '-b', 'dev', 'main'], 850); const d1 = save('dev one', 'dev1.txt', 800); save('dev two', 'dev2.txt', 700);
git(['checkout', '-q', '-b', N.a, 'dev'], 650); const a1 = save('T-0901 a one', 'a1.txt', 600);
git(['checkout', '-q', '-b', N.e, a1], 595); save('T-0905 e one', 'e1.txt', 590); noLog(N.e); // e: cut by sha from a, a moves on, no reflog
git(['checkout', '-q', N.a], 585); save('T-0901 a two', 'a2.txt', 580); const a3 = save('T-0901 a three', 'a3.txt', 570);
git(['checkout', '-q', '-b', N.b, N.a], 565); save('T-0902 b one', 'b1.txt', 560);
git(['checkout', '-q', '-b', N.c, N.b], 555); save('T-0903 c one', 'c1.txt', 550);
git(['checkout', '-q', '-b', N.d, d1], 545); save('T-0904 d one', 'd1.txt', 540); // a sha of the dev line, older than its tip
git(['checkout', '-q', '-b', HIDDEN, 'dev'], 535); save('try one', 'x1.txt', 530); git(['checkout', '-q', '-b', N.f, HIDDEN], 525); save('T-0906 f one', 'f1.txt', 520);
git(['checkout', '-q', '-b', N.g, a3], 515); save('T-0907 g one', 'g1.txt', 510); noLog(N.g); // g: on the tip of a, no reflog
git(['checkout', '-q', '-b', N.h, 'dev'], 505); save('T-0908 h one', 'h1.txt', 500); noLog(N.h); // h: from dev, no reflog
git(['checkout', '-q', '--detach', 'main'], 20);
// What the answer must say of each row.
const WANT = { [N.a]: ['dev', 'exact', true], [N.b]: [N.a, 'exact', false], [N.c]: [N.b, 'exact', false], [N.d]: ['dev', 'exact', true], [N.e]: [null, 'unknown', false], [N.f]: [HIDDEN, 'exact', false], [N.g]: [N.a, 'guessed', false], [N.h]: ['dev', 'guessed', true] };

// ---- one desk of the given version, with a data folder of its own ----
async function start(which, root) {
  const DESK = join(TOP, `desk-${which}`); mkdirSync(join(DESK, 'inbox'), { recursive: true }); const cfg = JSON.parse(readFileSync(join(root, 'config.example.json'), 'utf8'));
  Object.assign(cfg, { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], prompt: { ...(cfg.prompt ?? {}), enabled: true, publicOn: false }, host: '127.0.0.1', allowedHosts: [], branches: { enabled: true, refreshMs: 30_000, replayHome: join(TOP, 'replay'), repos: [{ name: 'stock', dir: join(TOP, 'stock'), main: 'main', dev: 'dev' }] } }); delete cfg.loginCommand; delete cfg.repos;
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
  const p = await until('a full read', async () => { const x = await (await get('/api/branches')).json(); const r = x.repos?.[0]; return !x.reading && r?.read?.git?.ok && NAMES.every((n) => r.rows.some((q) => q.branch === n)) ? r : null; }, 120_000);
  const all = [...p.rows, ...p.done]; const row = (n) => all.find((r) => r.branch === n);
  return { origins: Object.fromEntries(NAMES.map((n) => [n, row(n).origin ?? null])), ids: Object.fromEntries(NAMES.map((n) => [n, row(n).id])), trunk: all.filter((r) => ['main', 'dev'].includes(r.branch)).map((r) => [r.branch, 'origin' in r]), hasKey: all.some((r) => 'origin' in r) };
}

// ---- the page: the same steps for the two versions ----
const errors = []; const outside = []; const seen = {}; const api = {};
async function open(which, viewport) {
  const ctx = await browser.newContext({ viewport, reducedMotion: 'reduce' }); await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner1'); } catch { /* none */ } });
  await ctx.route((u) => !['127.0.0.1', ''].includes(u.hostname) && u.protocol.startsWith('http'), (r) => { const h = new URL(r.request().url()).hostname; if (!/^fonts\.(googleapis|gstatic)\.com$/.test(h)) outside.push(h); return r.abort(); });
  page = await ctx.newPage(); page.on('console', (m) => { const url = m.location()?.url ?? ''; if (m.type() !== 'error' || /fonts\.(googleapis|gstatic)\.com/.test(url)) return; if (/404/.test(m.text()) && (/\/api\/branches\/shot/.test(url) || url === `${BASE}/api/ci/runs`)) return; errors.push(`${which}: ${m.text()} ${url}`); }); page.on('pageerror', (e) => errors.push(`${which}: ${e.message}`));
  const main = page.locator('#branchesMain'); await page.goto(`${BASE}/#branches`, { waitUntil: 'load', timeout: 90_000 }); await main.locator('[data-key="v:dial"]').click(); await main.locator('[data-spoke]').first().waitFor({ state: 'visible', timeout: 60_000 }); await page.waitForTimeout(900);
  await page.mouse.move(3, 3); await page.waitForTimeout(300); return { ctx, main };
}
// The rows under each segment of the band: the sources and the count of the title of its hit path ("Pulled from X: n branches"); an arc for each child that has a parent on the dial.
const marksOn = (main) => main.evaluate((n) => { const segs = [...n.querySelectorAll('.brorigins .brorgseg')]; const hits = [...n.querySelectorAll('.brorghits .brorghit')]; return segs.map((x, i) => ({ sign: x.dataset.src === 'none' ? 'none' : x.dataset.src === 'branch' ? 'branch' : 'base', sure: x.dataset.sure === 'guessed' ? 'guessed' : 'exact', many: Number(/: (\d+) branch/.exec(hits[i]?.querySelector('title')?.textContent ?? '')?.[1] ?? 0) })); }, null);
const close = async () => { if (page) { await page.context().close().catch(() => {}); page = null; } };
const shot = (name, which) => page.screenshot({ path: join(SHOTS, `ring-${name}-${which}.png`) });
async function look(which) {
  const { main } = await open(which, { width: 1920, height: 1080 }); const out = { ring: await main.locator('.brorigins').count(), arcs: await main.locator('.brorigins .brorgarc').count(), marks: await marksOn(main), rows: await main.locator('[data-spoke]').count() }; await shot('dial', which);
  if (which === 'after') { out.trunk = await main.evaluate((n) => [...n.querySelectorAll('button[data-row]')].filter((b) => ['main', 'dev'].includes(b.title)).map((b) => b.dataset.row), null); }
  await close(); console.log(`${which}: ${JSON.stringify({ ring: out.ring, marks: out.marks.length, rows: out.rows })}`); return out;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Two pictures side by side, before left and after right, nothing cut or stretched: one PNG 1920 wide.
async function join2(name, title) {
  const src = (which) => `data:image/png;base64,${readFileSync(join(SHOTS, `ring-${name}-${which}.png`)).toString('base64')}`; const half = (which, label) => `<section><h2 class="${which}">${esc(label)}</h2><img src="${src(which)}"></section>`;
  const p = await browser.newPage({ viewport: { width: 1920, height: 600 } }); await p.setContent(`<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;width:1920px;background:#fff;color:#16202c;font-family:"IBM Plex Sans","Segoe UI",Arial,sans-serif}h1{margin:0;padding:12px 16px;font-size:20px;font-weight:600}main{display:flex;gap:20px;align-items:flex-start}section{width:950px}h2{margin:0;padding:10px 16px;font-size:18px;font-weight:600}.before{background:#eceff3;color:#3d4856}.after{background:#e3effd;color:#0a4fa8}img{display:block;max-width:950px;height:auto;margin:0 auto}</style><h1>${esc(title)} (T-0297), ${esc(BRANCH)}</h1><main>${half('before', `Before ${OLD_SHA}`)}${half('after', `After ${HEAD}`)}</main>`);
  await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode()))); mkdirSync(OUT, { recursive: true }); const to = join(OUT, 'origin-ring.png'); await p.screenshot({ path: to, fullPage: true }); await p.close();
  const b = readFileSync(to); eq(b.readUInt32BE(16), 1920, `width of ${name}`); must(b.readUInt32BE(20) >= 500, `${name} is only ${b.readUInt32BE(20)} high`);
}
const count = (marks, sign) => marks.filter((m) => m.sign === sign).reduce((k, m) => k + m.many, 0); const hollow = (marks, sign) => marks.filter((m) => m.sign === sign && m.sure === 'guessed').reduce((k, m) => k + m.many, 0);
const shapeOf = (marks) => ({ base: count(marks, 'base'), baseHollow: hollow(marks, 'base'), branch: count(marks, 'branch'), branchHollow: hollow(marks, 'branch'), none: count(marks, 'none'), all: marks.reduce((k, m) => k + m.many, 0) });
const SHAPE = { base: 3, baseHollow: 1, branch: 4, branchHollow: 1, none: 1, all: 8 };

try {
  const versions = [...(OLD ? [['before', realpathSync(OLD)]] : []), ['after', WT]]; if (!BOOT) browser = await chromium.launch();
  for (const [which, root] of versions) await step(which === 'before' ? `1 before (${OLD_SHA}): no ring and no origin in the answer` : '2 after: the answer says where each branch was cut, the dial draws 8 marks and no ring on a trunk', async () => {
    try {
      await start(which, root); const f = api[which] = await facts();
      if (which === 'before') must(!f.hasKey, 'an origin is in the answer of the version before');
      else {
        eq(Object.fromEntries(NAMES.map((n) => [n, [f.origins[n]?.branch ?? null, f.origins[n]?.sure ?? null, f.origins[n]?.base ?? null]])), WANT, 'origin of each branch'); must(f.trunk.every(([, has]) => !has), 'a trunk row has an origin key');
        eq(f.origins[N.b].row, f.ids[N.a], 'b names the row of a'); eq(f.origins[N.c].row, f.ids[N.b], 'c names the row of b'); eq(f.origins[N.f].row, null, 'the parent of f has no row'); eq(f.origins[N.g].row, f.ids[N.a], 'g names the row of a');
      }
      if (!BOOT) {
        const s = seen[which] = await look(which);
        if (which === 'before') eq(s.ring, 0, 'a ring on the dial before');
        else { must(s.ring === 1, 'no ring group on the dial after'); eq(shapeOf(s.marks), SHAPE, 'the signs of the 8 marks'); eq(s.arcs, 3, 'three arcs at rest: b to a, c to b, g to a; f has none'); must(!s.marks.some((m) => m.many === 0), 'no empty segment'); }
      }
    } finally { // the page goes before the desk, so it never asks a desk that is gone
      if (page) { try { await page.screenshot({ path: join(SHOTS, `brn-t102-fail-${which}.png`) }); } catch { /* no page */ } await close(); }
      await end();
    }
  });
  if (!BOOT) {
    // the after desk is stopped here; the hover and the small window need it again
    await step('3 after, hover c: its arc and mark light, b is kin, the card says where it was pulled from', async () => {
      try {
        await start('after', WT); await facts(); const { main } = await open('after', { width: 1920, height: 1080 }); const c = api.after.ids[N.c]; const b = api.after.ids[N.b];
        await main.locator(`button[data-row="${c}"]`).hover(); await page.waitForTimeout(400);
        const lit = await page.evaluate(() => [...document.querySelectorAll('.brorigins .brorgarc.hot')].map((x) => [x.dataset.origin, x.dataset.from ?? null])); eq(lit.map((x) => x[0]), [c], 'the arc of c is hot'); eq(lit.filter((x) => x[1]).map((x) => x[1]), [b], 'the arc of c goes to b');
        eq(await page.evaluate(() => [...document.querySelectorAll('.kin')].map((x) => x.dataset.spoke ?? x.dataset.row).sort()), [b, b], 'b: its line and its name are kin');
        eq((await page.locator('.brcard .brcardo').allInnerTexts()), [`Pulled from ${N.b}`], 'the card'); must(await page.locator('.brcard').isVisible(), 'the card is shown'); await shot('hover', 'after');
        await page.mouse.move(3, 3); await page.waitForTimeout(300); eq(await page.evaluate(() => document.querySelectorAll('.brorigins .hot, .kin').length), 0, 'leaving clears'); await close();
        const small = await open('after', { width: 1366, height: 768 }); eq(shapeOf(await marksOn(small.main)), SHAPE, 'the same 8 marks at 1366'); await shot('1366', 'after'); await close();
      } finally { if (page) { try { await page.screenshot({ path: join(SHOTS, 'brn-t102-fail-hover.png') }); } catch { /* none */ } await close(); } await end(); }
    });
    await step('5 pictures: before left and after right, 1920 wide; the 1366 and the hover picture', async () => {
      must(seen.before && seen.after, 'both versions are needed'); await join2('dial', 'The dial: where each branch was cut from');
      mkdirSync(OUT, { recursive: true }); copyFileSync(join(SHOTS, 'ring-1366-after.png'), join(OUT, 'origin-ring-1366.png')); copyFileSync(join(SHOTS, 'ring-hover-after.png'), join(OUT, 'origin-ring-hover.png'));
      for (const f of ['origin-ring-1366.png', 'origin-ring-hover.png']) { const b = readFileSync(join(OUT, f)); must(b.readUInt32BE(16) >= 1366, `${f} is too narrow`); }
    });
    await step('6 no console error and nothing leaves this machine', async () => { eq(errors.slice(0, 3), [], 'console errors'); eq(outside.slice(0, 3), [], 'requests to other hosts'); });
  }
  const want = BOOT ? versions.length : 5; console.log(`steps passed: ${passed} of ${total}`); code = passed === total && total === want ? 0 : 1;
} catch (e) { console.log(`stopped: ${String(e.message).split('\n')[0]}`); } finally {
  try { await browser?.close(); } catch { /* closed */ } try { await end(); } catch (e) { console.log(e.message); code = 1; }
  if (code) for (const which of ['before', 'after']) { const log = join(TOP, `${which}.log`); if (existsSync(log)) console.log(`--- ${which}\n${readFileSync(log, 'utf8').split('\n').slice(-10).join('\n')}`); }
  rmSync(TOP, { recursive: true, force: true });
}
process.exit(code);
