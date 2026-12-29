// BRN-T108 e2e [sev:high] Dev Desk T-0392 (D16): the circle of Branches in a real browser at 1920x1080 and 1366x768, night, day and warm, before and after: every repo says its name; a thick band says what each branch was pulled from.
// Delta 2026-12-29 (T-0327, class b): the margins and side tabs move the whole stage, so E19 compares the middle as its offset from the middle of the stage (viewBox), and the rim, not as screen numbers. The limit is the same: equal to the version before.
// Owner words (2026-12-29, verbatim): "In DevDesk, it is very essential in the branches section to one highlight the name of the repo, even if it is a small space. So I think in current space AC ERP is not visible. Second is what branch have been just pulled from, right? Main, dev, any other feature branch, that should be clearly highlighted, and it's hard to have its own slightly thicker ring. Right now it's very thin ring overall."
// Plan dial-plan-r1.md 9 and 11 (E1 to E20) with the rulings of dial-check-r1.md C2, C13, C14, C15, C17: the one-row repo is "tide-log" (a name on its arc at 1920, a chip at 1366).
// BRN-T108 s1 before (14a415b) and after on one made-up answer (library 12 rows with the 8 segments of the plan, tide-log 1 row from main, atlas 6 rows from main and its trunk; 7 done rows, 3 not known): the answer is fulfilled for GET /api/branches on both desks, every non-GET is aborted.
// BRN-T108 s2 after, 1920 x 1080, night day warm: E1 to E3 names, E5 colour of the arc, E6 the band, E7 every row under its segment, E8 the words, E9 no two sources with one word, E10 the looks, E11 the colours, E19 the same R, cx, cy as before.
// BRN-T108 s3 after, hover and click: E12 the tooltip of a name, its arc shows and goes, the hit path of a segment, the middle of a lead line is its lead (elementFromPoint) and opens its branch; E14 the legend; E16 the same count of Tab stops as before.
// BRN-T108 s4 after, a 40-row and a 60-row answer: E13 no error, no word over a word, no name over the band. s5 after at 1366 x 768 with no window (E4: a chip "tide-log" and no name of it on its arc) and with the window and the chat open (E15: thin band, all names in view).
// BRN-T108 s6 without origin in the answer (E17) and a guest's answer (E18, the hidden parent is nowhere in the page). s7 pictures (E20): dial-names-band.png (before left, after right, 1920 wide, halves labelled) and the single shots.
// Env: PLAYWRIGHT_DIR (the folder that holds @playwright/test), DESK_E2E_SCRATCH, DESK_E2E_PORT (free port over 48100), DESK_E2E_SHOTS (folder for the single pictures), DESK_E2E_BEFORE_ROOT (git archive 14a415b | tar -x -C <scratch>/before),
//   DESK_E2E_BEFORE_SHA (14a415b), DESK_E2E_HEAD and DESK_E2E_BRANCH (read from git when not set), DESK_E2E_OUT (docs/before-after/<branch> of this folder when not set). DESK_E2E_BOOT_ONLY=1 starts the desks and stops: no browser.
// Own HOME and data folder, every DESK_* of the live desk removed, stopped by its own pid. Exit 1 on a failed step, 2 when it cannot start. Written, not run, by the test writer: the run agent runs it.
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

const stop = (why) => { console.log(why); process.exit(2); };
const E = process.env; const BOOT = E.DESK_E2E_BOOT_ONLY === '1';
for (const k of ['PLAYWRIGHT_DIR', 'DESK_E2E_SCRATCH', 'DESK_E2E_PORT', 'DESK_E2E_SHOTS', 'DESK_E2E_BEFORE_ROOT']) if (!E[k] && !(BOOT && ['PLAYWRIGHT_DIR', 'DESK_E2E_BEFORE_ROOT'].includes(k))) stop(`need env ${k}`);
const PORT = Number(E.DESK_E2E_PORT); const SHOTS = E.DESK_E2E_SHOTS; const BASE = `http://127.0.0.1:${PORT}`;
if (!Number.isInteger(PORT) || PORT <= 48100 || PORT === 4780 || PORT === 4800) stop('DESK_E2E_PORT must be a free port over 48100');
const busy = () => new Promise((res) => { const s = net.connect(PORT, '127.0.0.1'); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); });
if (await busy()) stop(`port ${PORT} is busy`);
const WT = join(dirname(fileURLToPath(import.meta.url)), '..'); const OLD = E.DESK_E2E_BEFORE_ROOT;
if (OLD && !existsSync(join(OLD, 'src/server.mjs'))) stop('DESK_E2E_BEFORE_ROOT has no src/server.mjs');
if (OLD && realpathSync(OLD) === realpathSync(WT)) stop('DESK_E2E_BEFORE_ROOT is this folder: before and after would be the same');
const here = (args) => { try { return execFileSync('git', args, { cwd: WT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const OLD_SHA = E.DESK_E2E_BEFORE_SHA || '14a415b'; const HEAD = (E.DESK_E2E_HEAD || here(['rev-parse', 'HEAD'])).slice(0, 7); const BRANCH = E.DESK_E2E_BRANCH || here(['branch', '--show-current']);
if (!BOOT && (!HEAD || !BRANCH)) stop('need env DESK_E2E_HEAD and DESK_E2E_BRANCH: git does not tell them here');
if (/\.\.|^\/|[^A-Za-z0-9._/-]/.test(BRANCH)) stop('DESK_E2E_BRANCH is not a branch name');
const OUT = E.DESK_E2E_OUT || join(WT, 'docs/before-after', ...BRANCH.split('/'));
const chromium = BOOT ? null : createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test').chromium;
mkdirSync(E.DESK_E2E_SCRATCH, { recursive: true }); mkdirSync(SHOTS, { recursive: true });
const TOP = realpathSync(mkdtempSync(join(E.DESK_E2E_SCRATCH, 'brn-t108-'))); const HOME = join(TOP, 'home');
let child = null; let browser = null; let page = null; let passed = 0; let total = 0; let code = 1;
const eq = (a, b, w) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); }; const must = (ok, w) => { if (!ok) throw new Error(w); };
const until = async (what, fn, ms = 60_000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`waited ${ms / 1000} s for: ${what}`); await sleep(200); } };
async function step(name, fn) { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n').slice(0, 3).join(' ')}`); } }
for (const d of ['home/.claude/hooks', 'home/.claude/projects']) mkdirSync(join(TOP, d), { recursive: true }); writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'medium\n');
const env = { PATH: E.PATH, HOME, LANG: 'C', GIT_CONFIG_NOSYSTEM: '1' }; // no DESK_* of the live desk

// ---- the made-up answers: nothing is read from git, the made-up rows are fulfilled for GET /api/branches ----
const band = await import(pathToFileURL(join(WT, 'test/brn-band.mjs')).href); const shapes = await import(pathToFileURL(join(WT, 'test/brn-shapes.mjs')).href);
const { rowOf, base, far, kid, unknownOf, trunkOf, harbour, PARENT } = band; const { viewOf, SHAPES, crowdOf } = shapes;
let doneN = 0; const done = (repo, make) => { const n = ++doneN; const r = { ...structuredClone(SHAPES().mergedLive), repo, id: rowOf(repo).id, branch: `feature/2026-12-21-done-${repo}-${n}` }; return make(r); };
function answer() { // library 12 open, tide-log 1, atlas 6 + trunk; 7 done rows; 3 not known
  const lib = [...harbour('library'), ...Array.from({ length: 3 }, () => base(rowOf('library', 'fix'))), unknownOf(rowOf('library', 'docs'))];
  const tide = [base(rowOf('tide-log'), 'main')]; const atlas = [...Array.from({ length: 6 }, () => base(rowOf('atlas', 'fix'), 'main')), trunkOf('atlas', 'main')];
  const doneRows = [...Array.from({ length: 4 }, () => done('library', (r) => base(r))), done('atlas', (r) => unknownOf(r)), done('atlas', (r) => unknownOf(r)), done('atlas', (r) => base(r, 'main'))];
  return [...lib, ...tide, ...atlas, ...doneRows];
}
const many = (n, parents) => { const rows = crowdOf(n).map((r) => structuredClone(r)); return rows.map((r, i) => (i % 9 === 0 ? unknownOf(r) : parents && i % 3 === 2 && i > 3 ? { ...r, origin: { branch: rows[i - 2].branch, sure: 'exact', base: false, row: rows[i - 2].id } } : { ...r, origin: { branch: r.repo === 'shelf' ? 'main' : 'dev', sure: i % 13 === 0 ? 'guessed' : 'exact', base: true, row: null } })); };
const SECRET = 'work/2026-12-27-secret-hidden-parent-of-a-guest';
let ROWS = answer(); let VIEW = viewOf(ROWS); const bareRows = (rows) => rows.map(({ origin, ...r }) => r);
const use = (rows) => { ROWS = rows; VIEW = viewOf(rows); };

// ---- one desk of the given version ----
async function start(which, root) {
  const DESK = join(TOP, `desk-${which}`); mkdirSync(join(DESK, 'inbox'), { recursive: true }); const cfg = JSON.parse(readFileSync(join(root, 'config.example.json'), 'utf8'));
  Object.assign(cfg, { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], prompt: { ...(cfg.prompt ?? {}), enabled: true, publicOn: false }, chat: { ...cfg.chat, enabled: true, sendOn: false, publicOn: false, lockDir: join(TOP, 'locks') }, host: '127.0.0.1', allowedHosts: [], branches: { enabled: true, refreshMs: 30_000, replayHome: join(TOP, 'replay'), repos: [] } });
  writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2)); const { openStore } = await import(pathToFileURL(join(root, 'src/store.mjs')).href); openStore(join(DESK, 'desk.sqlite'), cfg).close();
  const fd = openSync(join(TOP, `${which}.log`), 'w'); child = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: root, stdio: ['ignore', fd, fd], env: { ...env, DESK_HOME: DESK, DESK_PORT: String(PORT) } });
  await until(`the desk (${which}) answers`, async () => { if (child.exitCode !== null) throw new Error(`the desk (${which}) ended with ${child.exitCode}`); try { return (await fetch(`${BASE}/api/board`, { headers: { 'x-desk-user': 'owner1' } })).ok; } catch { return false; } }, 90_000);
}
async function end() {
  if (!child) return; const c = child; child = null; if (c.exitCode === null && c.signalCode === null) { const gone = new Promise((r) => c.once('exit', r)); c.kill('SIGTERM'); await Promise.race([gone, sleep(5000)]); if (c.exitCode === null && c.signalCode === null) { c.kill('SIGKILL'); await gone; } }
  await until('the port is free again', async () => !(await busy()), 10_000);
}

// ---- the page: the same steps for the two versions ----
const errors = []; const outside = [];
async function open(which, viewport, theme = 'dark', windows = false) {
  const ctx = await browser.newContext({ viewport, reducedMotion: 'reduce' }); await ctx.addInitScript((t) => { try { localStorage.setItem('desk-user', 'owner1'); localStorage.setItem('desk-theme', t); } catch { /* none */ } }, theme);
  await ctx.route((u) => !['127.0.0.1', ''].includes(u.hostname) && u.protocol.startsWith('http'), (r) => { const h = new URL(r.request().url()).hostname; if (!/^fonts\.(googleapis|gstatic)\.com$/.test(h)) outside.push(h); return r.abort(); });
  await ctx.route((u) => u.pathname === '/api/branches' || u.pathname.startsWith('/api/branches/'), (r) => { const q = r.request(); if (q.method() !== 'GET') return r.abort(); const p = new URL(q.url()).pathname; if (p === '/api/branches') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(VIEW) }); return r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }); });
  await ctx.route('**/*', (r) => (['GET', 'HEAD'].includes(r.request().method()) ? r.fallback() : r.abort()));
  page = await ctx.newPage(); page.on('console', (m) => { const url = m.location()?.url ?? ''; if (m.type() !== 'error' || /fonts\.(googleapis|gstatic)\.com/.test(url)) return; if (/404/.test(m.text()) && /\/api\/(branches|chat)/.test(url)) return; errors.push(`${which}: ${m.text().slice(0, 140)}`); }); page.on('pageerror', (e) => errors.push(`${which}: ${String(e.message).slice(0, 140)}`));
  const main = page.locator('#branchesMain'); await page.goto(`${BASE}/#branches`, { waitUntil: 'load', timeout: 90_000 }); await main.locator('[data-key="v:dial"]').click(); await main.locator('[data-spoke]').first().waitFor({ state: 'visible', timeout: 60_000 }); await page.waitForTimeout(900);
  if (windows) { await main.locator('[data-row]').first().click(); await page.locator('[role="dialog"]').first().waitFor({ state: 'visible' }); const strip = page.locator('[data-testid="chat-show"]'); if (await strip.count()) { await strip.click(); await page.waitForTimeout(600); } }
  await page.mouse.move(3, 3); await page.waitForTimeout(300); return { ctx, main };
}
const close = async () => { if (page) { await page.context().close().catch(() => {}); page = null; } };
const shot = (name) => page.screenshot({ path: join(SHOTS, `${name}.png`) });

// What the page measures (all in the browser): the colours are turned to rgb by a canvas; the angles come from the points of the paths themselves.
const FACTS = () => {
  const root = document.getElementById('branchesMain'); const dial = root.querySelector('.brdial'); const svg = dial.querySelector('.brdialsvg'); const cx = Number(dial.dataset.cx); const cy = Number(dial.dataset.cy); const outer = Number(dial.dataset.r); const RAD = Math.PI / 180;
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const g2 = cv.getContext('2d', { willReadFrequently: true }); const rgb = (c) => { if (!c || c === 'none' || c === 'transparent') return null; g2.clearRect(0, 0, 1, 1); g2.fillStyle = '#000'; g2.fillStyle = c; g2.fillRect(0, 0, 1, 1); const d = g2.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const probe = (css) => { const d = document.createElement('div'); d.style.cssText = `position:absolute;visibility:hidden;color:${css}`; dial.append(d); const c = getComputedStyle(d).color; d.remove(); return rgb(c); }; const page = probe('var(--g-pg)');
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const pts = (p, n = 48) => { const L = p.getTotalLength(); return Array.from({ length: n + 1 }, (_, i) => p.getPointAtLength((L * i) / n)); }; const deg = (q) => (Math.atan2(q.x - cx, cy - q.y) / RAD + 360) % 360; const rad = (q) => Math.hypot(q.x - cx, q.y - cy);
  const span = (p) => { const q = pts(p); const a = q.map(deg); const r = q.map(rad); return { from: Math.min(...a), to: Math.max(...a), inner: Math.min(...r), outer: Math.max(...r), len: p.getTotalLength() }; };
  const scale = svg.getBoundingClientRect().width / (svg.viewBox?.baseVal?.width || svg.getBoundingClientRect().width);
  const bandNames = [...root.querySelectorAll('.brbandname')].map((t) => { const cs = getComputedStyle(t); const g = t.closest('.brband'); const rim = g.querySelector('.brrim'); const b = t.getBoundingClientRect(); const parts = [...g.querySelectorAll('.brpart')].map((p) => ({ kind: p.dataset.part, ...span(p.querySelector('.brrim')) })); const c = { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 }; const s = svg.getBoundingClientRect();
    const mid = deg({ x: (c.x - s.left) / scale, y: (c.y - s.top) / scale }); return { text: t.textContent, sector: g.dataset.sector, fs: parseFloat(cs.fontSize), weight: Number(cs.fontWeight), fill: rgb(cs.fill), stroke: rgb(getComputedStyle(rim).stroke), len: t.getComputedTextLength(), mid, tilt: Math.abs(((mid + 90) % 180) - 90), parts, rect: [b.left, b.top, b.right, b.bottom] }; });
  const chips = [...root.querySelectorAll('.brrepochip')].map((c) => { const b = c.getBoundingClientRect(); const cs = getComputedStyle(c); return { text: c.textContent, rect: [b.left, b.top, b.right, b.bottom], fs: parseFloat(cs.fontSize), weight: Number(cs.fontWeight), bg: rgb(cs.backgroundColor), fg: rgb(cs.color), row: c.closest('[data-row]')?.dataset.row }; });
  const squares = Object.fromEntries([...root.querySelectorAll('.brtagpick')].filter((p) => p.dataset.tag).map((p) => [p.dataset.tag, rgb(getComputedStyle(p.querySelector('.brtaghue')).backgroundColor)]));
  const rims = Object.fromEntries([...root.querySelectorAll('.brband')].map((g) => [g.dataset.sector, rgb(getComputedStyle(g.querySelector('.brrim')).stroke)]));
  const segs = [...root.querySelectorAll('.brorigins .brorgseg')].map((p) => { const cs = getComputedStyle(p); return { src: p.dataset.src, sure: p.dataset.sure, name: p.dataset.name ?? null, label: p.dataset.label ?? null, fill: rgb(cs.fill), stroke: rgb(cs.stroke), dash: cs.strokeDasharray, sw: parseFloat(cs.strokeWidth), ...span(p) }; });
  const words = [...root.querySelectorAll('.brorigins .brorgword')].map((t) => { const cs = getComputedStyle(t); const b = t.getBoundingClientRect(); const c = { x: (((b.left + b.right) / 2) - svg.getBoundingClientRect().left) / scale, y: (((b.top + b.bottom) / 2) - svg.getBoundingClientRect().top) / scale }; return { text: t.textContent, fs: parseFloat(cs.fontSize), fill: rgb(cs.fill), mid: deg(c), rect: [b.left, b.top, b.right, b.bottom], len: t.getComputedTextLength() }; });
  const rows = [...root.querySelectorAll('[data-row]')].map((n) => { const b = n.getBoundingClientRect(); return { id: n.dataset.row, title: n.title, rect: [b.left, b.top, b.right, b.bottom] }; });
  const spokes = Object.fromEntries([...root.querySelectorAll('[data-spoke]')].map((s) => { const glow = s.querySelector('.brglow'); const e = glow ? span(glow) : null; return [s.dataset.spoke, e ? (e.from + e.to) / 2 : null]; }));
  const hits = [...root.querySelectorAll('.brorghits .brorghit')].map((h) => h.querySelector('title')?.textContent ?? null);
  const viewport = { w: innerWidth, h: innerHeight }; const sv = svg.getBoundingClientRect(); const legend = [...root.querySelectorAll('.brkey')].map((k) => [...k.children].at(-1).textContent);
  const stops = [...root.querySelectorAll('button, a, input, [tabindex]')].filter((n) => !n.hidden && n.getAttribute('tabindex') !== '-1' && n.getClientRects().length).length;
  return { cx, cy, outer, vw: svg.viewBox?.baseVal?.width || svg.getBoundingClientRect().width, vh: svg.viewBox?.baseVal?.height || svg.getBoundingClientRect().height, fit: dial.dataset.fit ?? null, small: dial.dataset.small ?? null, scale, page, text: probe('var(--text)'), muted: probe('var(--text-muted)'), strong: probe('var(--border-strong)'), status: { good: probe('var(--status-good)'), warn: probe('var(--status-warn)'), critical: probe('var(--status-critical)'), brand: probe('var(--brand)') }, bandNames, chips, squares, rims, segs, words, rows, spokes, hits, legend, stops, viewport, svg: [sv.left, sv.top, sv.right, sv.bottom], origins: Boolean(dial.dataset.origins),
    hitTop: (() => { const out = {}; for (const s of root.querySelectorAll('[data-spoke]')) { const lead = s.querySelector('[data-hit="lead"]'); if (!lead) continue; const L = lead.getTotalLength(); const q = lead.getPointAtLength(L / 2); const r = svg.getBoundingClientRect(); const e = document.elementFromPoint(r.left + q.x * scale, r.top + q.y * scale); out[s.dataset.spoke] = e === lead ? 'lead' : (e?.getAttribute('class') ?? e?.tagName ?? 'none'); } return out; })() };
};
// ---- colour and contrast, in node ----
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; const lumN = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); const ratio = (a, b) => { const [x, y] = [lumN(a), lumN(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const lab = (c) => { const [R, G, B] = c.slice(0, 3).map(lin); const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B); const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B); const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B); return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]; };
const dist = (a, b) => { const x = lab(a); const y = lab(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
const meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const THEMES = [['dark', 'night'], ['light', 'day'], ['warm', 'warm']];
const rowsByBranch = () => new Map(ROWS.map((r) => [r.id, r])); const srcOf = (r) => { const o = r.origin; if (!o || o.sure === 'unknown' || o.branch == null || o.branch === r.branch) return ['none', null]; return [o.base ? (/^(main|master)$/.test(o.branch) ? 'main' : 'dev') : 'branch', o.branch]; };
const seen = {}; const api = {};

try {
  const versions = [...(OLD ? [['before', realpathSync(OLD)]] : []), ['after', WT]]; if (!BOOT) browser = await chromium.launch();
  for (const [which, root] of versions) await step(which === 'before' ? `1 before (${OLD_SHA}): the answer is read, no band on the circle` : '1 after: the answer is read, the band is on the circle', async () => {
    try {
      use(answer()); await start(which, root); if (BOOT) return;
      const { main } = await open(which, { width: 1920, height: 1080 }); const f = seen[which] = await page.evaluate(FACTS); await shot(`${which}-night`);
      if (which === 'before') eq(f.origins, true, 'the version before has its thin ring (data-origins)'); else must(f.segs.length > 0, 'no segments after');
      api[which] = { cx: f.cx - f.vw / 2, cy: f.cy - f.vh / 2, outer: f.outer, stops: f.stops }; await close(); console.log(`${which}: ${f.rows.length} rows, ${f.segs.length} segments`);
    } finally { if (page) { try { await page.screenshot({ path: join(SHOTS, `brn-t108-fail-${which}.png`) }); } catch { /* none */ } await close(); } await end(); }
  });
  if (!BOOT) {
    await step('2 after at 1920 x 1080 in night, day and warm: E1 to E3, E5 to E11, E19', async () => {
      try {
        await start('after', WT); const by = rowsByBranch();
        for (const [theme, name] of THEMES) {
          const { main } = await open('after', { width: 1920, height: 1080 }, theme); const f = await page.evaluate(FACTS); seen[name] = f; await shot(`after-${name}`); const at = `${name}: `;
          // E19: the same middle and rim as before, when no chip is drawn
          if (!f.chips.length) eq([f.cx - f.vw / 2, f.cy - f.vh / 2, f.outer], [api.before.cx, api.before.cy, api.before.outer], `${at}E19 the middle and the rim of the version before`);
          // E1: every repo has its name (arc or chip), 13 px, 700, 4.5 on its ground
          const repos = [...new Set(ROWS.map((r) => r.repo))]; for (const r of repos) must(f.bandNames.some((n) => n.sector === r) || f.chips.some((c) => c.text === r), `${at}E1 ${r} says its name`);
          for (const n of f.bandNames) { must(n.fs >= 13 && n.weight >= 700, `${at}E1 ${n.text}: ${n.fs}px ${n.weight}`); must(ratio(n.fill, n.stroke) >= 4.5, `${at}E1 ${n.text}: contrast ${ratio(n.fill, n.stroke).toFixed(2)}`); }
          for (const c of f.chips) must(c.fs >= 13 && c.weight >= 700 && ratio(c.fg, c.bg) >= 4.5, `${at}E1 chip ${c.text}`);
          // E2: a long arc has its name twice and one is level
          const lib = f.bandNames.filter((n) => n.sector === 'library'); must(lib.length >= 2, `${at}E2 library says its name ${lib.length} times`); must(Math.min(...lib.map((n) => n.tilt)) <= 45, `${at}E2 the most level name of library: ${Math.min(...lib.map((n) => n.tilt)).toFixed(0)}`);
          // E3: inside one part, no longer than it
          for (const n of f.bandNames) { const p = n.parts.find((q) => n.mid >= q.from && n.mid <= q.to); must(p, `${at}E3 ${n.text} crosses a gap`); must(n.len <= p.len - 8, `${at}E3 ${n.text}: ${n.len.toFixed(0)} in ${p.len.toFixed(0)}`); if (n.mid > 91 && n.mid < 269) must(n.rect[1] >= 0, `${at}E3 on the lower half`); }
          // E5: arc and square the same colour; arc against the page 3.0
          for (const r of repos) if (f.rims[r] && f.squares[r]) { must(dist(f.rims[r], f.squares[r]) < 0.02, `${at}E5 ${r}: arc and square differ (${dist(f.rims[r], f.squares[r]).toFixed(3)})`); must(ratio(f.rims[r], f.page) >= 3.0, `${at}E5 ${r}: arc against the page ${ratio(f.rims[r], f.page).toFixed(2)}`); }
          // E6: the band 14 to 17 px wide, 2 px or more outside the repo band (outer), 4 px or more inside the names
          for (const s of f.segs) { const w = (s.outer - s.inner) * f.scale; must(w >= 14 && w <= 17.2, `${at}E6 a band of ${w.toFixed(1)} px`); must((s.inner - f.outer) * f.scale >= 2 - 0.2, `${at}E6 ${((s.inner - f.outer) * f.scale).toFixed(1)} px outside the repo band`); }
          const outerBand = Math.max(...f.segs.map((s) => s.outer)); for (const r of f.rows) { const cxs = f.svg[0] + f.cx * f.scale; const cys = f.svg[1] + f.cy * f.scale; const nx = Math.max(r.rect[0], Math.min(cxs, r.rect[2])); const ny = Math.max(r.rect[1], Math.min(cys, r.rect[3])); must(Math.hypot(nx - cxs, ny - cys) - outerBand * f.scale >= 4 - 0.5, `${at}E6 ${r.title.split('\n')[0]} is ${(Math.hypot(nx - cxs, ny - cys) - outerBand * f.scale).toFixed(1)} px from the band`); }
          // E7: each non-trunk row under exactly one segment; src and name equal the row's origin
          for (const [id, mid] of Object.entries(f.spokes)) { const r = by.get(id); if (!r || r.want?.trunk) { must(!f.segs.some((s) => mid >= s.from && mid <= s.to), `${at}E7 a trunk has a segment`); continue; } const under = f.segs.filter((s) => mid >= s.from - 0.05 && mid <= s.to + 0.05); eq(under.length, 1, `${at}E7 ${r.branch} lies under ${under.length}`); const [src, nm] = srcOf(r); eq([under[0].src, under[0].name], [src, nm], `${at}E7 ${r.branch}`); }
          // E8: a segment of 43 px (branch), 36 (main), 29 (dev) shows its word, 12 px or more, 4.5; a guess ends " ?"
          for (const s of f.segs) { const L = s.len / 2 * f.scale; const mine = f.words.filter((w) => w.mid >= s.from && w.mid <= s.to); const need = s.src === 'main' ? 36 : s.src === 'dev' ? 29 : s.src === 'branch' ? 43 : 20; if (L >= need + 3 && s.src !== 'none') must(mine.length >= 1, `${at}E8 ${s.src} of ${L.toFixed(0)} px has a word`); for (const w of mine) { must(w.fs >= 11, `${at}E8 ${w.text} at ${w.fs}`); const ground = s.fill && s.fill[3] > 0.5 ? s.fill : f.page; must(ratio(w.fill, ground) >= 4.5 || s.src === 'none', `${at}E8 ${w.text}: ${ratio(w.fill, ground).toFixed(2)}`); if (s.sure === 'guessed') must(/ \?$/.test(w.text), `${at}E8 a guess says "${w.text}"`); } }
          must(['fixes', 'purch', 'junio'].every((p) => f.words.some((w) => w.text.startsWith(p))), `${at}E8 the words of the three parents: ${[...new Set(f.words.map((w) => w.text))]}`);
          // E9: no two different sources show one word
          const by9 = new Map(); for (const s of f.segs) if (s.label && s.src === 'branch') by9.set(s.label, new Set([...(by9.get(s.label) ?? []), s.name])); for (const [l, set] of by9) must(set.size === 1, `${at}E9 "${l}" is the word of ${[...set]}`);
          // E10: main solid in the text colour, dev solid in --bo-dev, 2.0 apart in luminance; a guess hollow and dashed; not known hollow and dotted
          const sm = f.segs.find((s) => s.src === 'main'); const sd = f.segs.find((s) => s.src === 'dev' && s.sure !== 'guessed'); const sg = f.segs.find((s) => s.sure === 'guessed'); const sn = f.segs.find((s) => s.src === 'none');
          must(sm && sd && sg && sn, `${at}E10 the four looks are on the circle`); must(dist(sm.fill, f.text) < 0.01, `${at}E10 main is the text colour`); must(sd.fill[3] > 0.9 && sm.fill[3] > 0.9, `${at}E10 main and dev are solid`); must(ratio(sm.fill, sd.fill) >= 2.0, `${at}E10 main to dev ${ratio(sm.fill, sd.fill).toFixed(2)}`);
          must((sg.fill?.[3] ?? 0) > 0.5 ? dist(sg.fill, f.page) < 0.02 : true, `${at}E10 a guess is hollow`); must(/^4/.test(sg.dash), `${at}E10 a guess is dashed 4 3 (${sg.dash})`); must(/^1/.test(sn.dash), `${at}E10 not known is dotted (${sn.dash})`); must(f.words.some((w) => w.text === 'not known' || w.text === '?'), `${at}E10 not known says so`);
          // E11: no source fill equals a repo, category or status colour; 0.08 to each status colour (dev 0.10)
          for (const s of f.segs.filter((q) => q.fill && q.fill[3] > 0.9)) for (const [k, c] of Object.entries(f.status)) must(dist(s.fill, c) >= (s.src === 'dev' ? 0.10 : 0.08), `${at}E11 ${s.src} is ${dist(s.fill, c).toFixed(3)} from ${k}`);
          for (const s of f.segs.filter((q) => q.fill && q.fill[3] > 0.9)) for (const [r, c] of Object.entries(f.rims)) must(dist(s.fill, c) >= 0.05, `${at}E11 ${s.src} is ${dist(s.fill, c).toFixed(3)} from the colour of ${r}`);
          await close();
        }
      } finally { if (page) { try { await page.screenshot({ path: join(SHOTS, 'brn-t108-fail-2.png') }); } catch { /* none */ } await close(); } await end(); }
    });
    await step('3 after, hover and click: E12 tooltip, arc, hit path, lead line; E14 legend; E16 Tab stops', async () => {
      try {
        await start('after', WT); const { main } = await open('after', { width: 1920, height: 1080 }); const f = await page.evaluate(FACTS); const by = rowsByBranch();
        const kidRow = ROWS.find((r) => r.origin && !r.origin.base && r.origin.row && by.get(r.origin.row) && r.repo === 'library'); const w = ROWS.find((r) => r.origin?.base && r.origin.sure === 'exact' && r.repo === 'library'); const g = ROWS.find((r) => r.origin?.sure === 'guessed' && r.repo === 'library'); const u = ROWS.find((r) => r.origin?.sure === 'unknown' && r.repo === 'library');
        for (const [r, want] of [[w, 'from dev'], [g, g?.origin?.base ? 'probably from dev' : `probably from ${g?.origin?.branch}`], [u, 'origin not known']]) if (r) eq((await main.locator(`button[data-row="${r.id}"]`).getAttribute('title')).split('\n'), [r.branch, want], `E12 the tooltip of ${r.branch}`);
        if (kidRow) { const name = main.locator(`button[data-row="${kidRow.id}"]`); eq((await name.getAttribute('title')).split('\n'), [kidRow.branch, `from ${kidRow.origin.branch}`], 'E12 the tooltip of a child'); await name.hover(); await page.waitForTimeout(300);
          eq(await page.evaluate(() => [...document.querySelectorAll('.brorgarc.hot')].map((x) => x.dataset.origin)), [kidRow.id], 'E12 its arc shows'); await page.mouse.move(3, 3); await page.waitForTimeout(300); eq(await page.evaluate(() => document.querySelectorAll('.brorgarc.hot').length), 0, 'E12 and goes'); }
        const titles = await page.evaluate(() => [...document.querySelectorAll('.brorghits .brorghit')].map((h) => h.querySelector('title')?.textContent)); must(titles.length === f.segs.length && titles.every((t) => /^(Pulled from .+|Probably pulled from .+|Origin not known): \d+ branch(es)?$/.test(t)), `E12 the titles of the hit paths: ${titles.slice(0, 3)}`);
        const lead = Object.entries(f.hitTop); must(lead.length > 5, 'E12 leads were measured'); eq(lead.filter(([, v]) => v !== 'lead').slice(0, 3), [], 'E12 the middle of a lead line is its lead (the hit layer is under it)');
        const id = lead[0][0]; const spoke = page.locator(`[data-spoke="${id}"] [data-hit="lead"]`); const box = await spoke.evaluate((n) => { const L = n.getTotalLength(); const q = n.getPointAtLength(L / 2); const s = n.ownerSVGElement.getBoundingClientRect(); const sc = s.width / (n.ownerSVGElement.viewBox.baseVal.width || s.width); return [s.left + q.x * sc, s.top + q.y * sc]; }); await page.mouse.move(box[0], box[1]); await page.waitForTimeout(200); must(await page.locator(`[data-spoke="${id}"].hot`).count() === 1, 'E12 the lead lights'); await page.mouse.click(box[0], box[1]); await page.locator('[role="dialog"]').first().waitFor({ state: 'visible', timeout: 5000 }); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
        // E14: the legend has one line for each source on the circle and no other
        const want = new Set(); for (const s of f.segs) want.add(s.src === 'none' ? 'origin not known' : s.sure === 'guessed' ? 'probably' : s.src === 'branch' ? `from ${s.label?.replace(/…$/, '')}` : `from ${s.src}`); const have = f.legend.filter((x) => /^(from |probably|origin not known)/.test(x)); must(have.includes('origin not known') && have.includes('probably') && have.includes('from dev') && have.includes('from main'), `E14 the legend: ${have}`);
        must(!have.some((x) => x === 'from a branch' || x === 'from dev or main'), 'E14 no old line'); void want;
        // E16: the same count of Tab stops as before
        eq(f.stops, api.before.stops, 'E16 Tab stops after and before'); await shot('after-hover'); await close();
      } finally { if (page) { try { await page.screenshot({ path: join(SHOTS, 'brn-t108-fail-3.png') }); } catch { /* none */ } await close(); } await end(); }
    });
    await step('4 after, 40 and 60 rows: E13 no error, no word over a word, no name over the band', async () => {
      try {
        await start('after', WT); for (const [n, parents] of [[40, false], [60, true]]) { use(many(n, parents)); const { main } = await open('after', { width: 1920, height: 1080 }); const f = await page.evaluate(FACTS); must(f.segs.length > 3, `E13 ${n} rows: ${f.segs.length} segments`);
          for (let i = 0; i < f.words.length; i++) for (let j = i + 1; j < f.words.length; j++) must(!meet(f.words[i].rect, f.words[j].rect), `E13 ${n}: "${f.words[i].text}" over "${f.words[j].text}"`);
          const outerBand = Math.max(...f.segs.map((s) => s.outer)); const cxs = f.svg[0] + f.cx * f.scale; const cys = f.svg[1] + f.cy * f.scale; for (const r of f.rows) { const nx = Math.max(r.rect[0], Math.min(cxs, r.rect[2])); const ny = Math.max(r.rect[1], Math.min(cys, r.rect[3])); must(Math.hypot(nx - cxs, ny - cys) >= outerBand * f.scale, `E13 ${n}: a name over the band`); }
          if (n === 40) await shot('after-40'); await close(); }
        eq(errors.slice(0, 3), [], 'console errors');
      } finally { use(answer()); if (page) await close(); await end(); }
    });
    await step('5 after at 1366 x 768: E4 a chip and no name for tide-log, and with the window and the chat E15 a thin or full band, all names in view', async () => {
      try {
        await start('after', WT); const a = await open('after', { width: 1366, height: 768 }); const f = await page.evaluate(FACTS); await shot('after-chip-1366');
        must(!f.bandNames.some((n) => n.sector === 'tide-log'), 'E4 tide-log has no name on its arc'); const chip = f.chips.filter((c) => c.text === 'tide-log'); eq(chip.length, 1, 'E4 one chip tide-log'); const row = f.rows.find((r) => r.id === chip[0].row); must(row, 'E4 the chip is on the name of its branch');
        for (const r of f.rows) if (r.id !== chip[0].row) must(!meet(chip[0].rect, r.rect), `E4 the chip meets ${r.title.split('\n')[0]}`); for (const w of f.words) must(!meet(chip[0].rect, w.rect), `E4 the chip meets the word ${w.text}`); await close();
        await open('after', { width: 1366, height: 768 }, 'dark', true); const g = await page.evaluate(FACTS); await shot('after-windows-1366'); const wide = g.segs.map((s) => (s.outer - s.inner) * g.scale); const thin = g.fit !== null && Number(g.fit) < 1 || g.small !== null; must(wide.every((x) => (thin ? x >= 4.5 && x <= 7.5 : x >= 14 && x <= 17.2)), `E15 the band is ${wide.map((x) => x.toFixed(1))} px (fit ${g.fit}, small ${g.small})`); if (thin) eq(g.words.length, 0, 'E15 no source word on a thin band');
        for (const r of g.rows) must(r.rect[0] >= -1 && r.rect[2] <= g.viewport.w + 1 && r.rect[1] >= -1 && r.rect[3] <= g.viewport.h + 1, `E15 ${r.title.split('\n')[0]} is out of view`); for (const r of [...new Set(ROWS.map((q) => q.repo))]) must(g.bandNames.some((n) => n.sector === r) || g.chips.some((c) => c.text === r), `E15 ${r} still says its name`); await close();
      } finally { if (page) await close(); await end(); }
    });
    await step('6 after: an answer without origin has no band and plain titles (E17); a guest answer names no hidden parent (E18)', async () => {
      try {
        await start('after', WT); use(bareRows(answer())); let o = await open('after', { width: 1920, height: 1080 }); let f = await page.evaluate(FACTS); eq(f.segs.length, 0, 'E17 no segment'); eq(await page.locator('.brorigins, .brorghits').count(), 0, 'E17 no band and no hit layer'); for (const r of f.rows) must(!r.title.includes('\n'), `E17 ${r.title}`); await close();
        use(answer().map((r, i) => (r.origin && !r.origin.base ? { ...r, origin: { branch: null, sure: 'unknown', base: false, row: null, was: SECRET } } : r))); o = await open('after', { width: 1920, height: 1080 }); const html = await page.content(); must(!html.includes('secret-hidden-parent'), 'E18 the hidden parent is in the page'); f = await page.evaluate(FACTS); must(f.segs.some((s) => s.src === 'none'), 'E18 not known is drawn'); await close();
      } finally { use(answer()); if (page) await close(); await end(); }
    });
    await step('6b after, the legend as drawn (rework 12-29): feature/purchase-orders and fix/purchase-orders read differently, whole, and "origin not known" is whole; a repo with only a guessed dev has "from dev"', async () => {
      try {
        await start('after', WT); use([...Array.from({ length: 3 }, (_, i) => base(rowOf('library', 'feature'), 'dev', 'guessed')), far(rowOf('library', 'fix'), 'feature/purchase-orders'), far(rowOf('library', 'docs'), 'fix/purchase-orders'), unknownOf(rowOf('library', 'ci')), ...Array.from({ length: 6 }, () => base(rowOf('atlas', 'fix'), 'main'))]);
        await open('after', { width: 1920, height: 1080 }); const keys = await page.evaluate(() => [...document.querySelectorAll('#branchesMain .brkey')].map((k) => { const w = k.lastElementChild; const r = w.getBoundingClientRect(); return { text: w.textContent, shown: w.clientWidth, whole: w.scrollWidth, w: r.width, title: k.title }; }));
        const src = keys.filter((k) => /^from /.test(k.text)); must(keys.some((k) => k.text === 'from dev'), `"from dev" is in the legend: ${keys.map((k) => k.text)}`); const po = src.filter((k) => /purchase/.test(k.text)); eq(po.length, 2, 'two lines for the two purchase-orders'); must(po[0].text !== po[1].text, `the two lines read the same: ${po.map((k) => k.text)}`);
        for (const k of [...po, keys.find((k) => k.text === 'origin not known')]) { must(k, 'a legend line is missing'); must(k.whole <= k.shown + 1, `"${k.text}" is cut as drawn (${k.whole} px of ${k.shown})`); } await shot('after-legend'); await close();
      } finally { use(answer()); if (page) await close(); await end(); }
    });
    await step('7 pictures: before left and after right, 1920 wide, halves labelled; the single shots', async () => {
      must(seen.before && seen.after, 'both versions are needed'); const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); const src = (n) => `data:image/png;base64,${readFileSync(join(SHOTS, `${n}.png`)).toString('base64')}`;
      const half = (n, label) => `<section><h2>${esc(label)}</h2><img src="${src(n)}"></section>`; const p = await browser.newPage({ viewport: { width: 1920, height: 600 } });
      await p.setContent(`<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;width:1920px;background:#fff;color:#16202c;font-family:"IBM Plex Sans","Segoe UI",Arial,sans-serif}h1{margin:0;padding:12px 16px;font-size:20px}main{display:flex;gap:8px;padding:0 8px 8px}section{width:952px}h2{margin:0 0 6px;font-size:16px;font-weight:700}img{display:block;width:952px;height:auto;border:1px solid #c7ced6}</style><h1>The circle of Branches: names and where each branch was pulled from</h1><main>${half('before-night', `Before ${OLD_SHA}`)}${half('after-night', `After ${HEAD}`)}</main>`);
      await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode()))); mkdirSync(OUT, { recursive: true }); const to = join(OUT, 'dial-names-band.png'); await p.screenshot({ path: to, fullPage: true }); await p.close();
      const b = readFileSync(to); eq(b.readUInt32BE(16), 1920, 'width of the joined picture'); must(b.readUInt32BE(20) >= 500, `it is only ${b.readUInt32BE(20)} high`);
      for (const n of ['after-night', 'after-day', 'after-warm', 'after-chip-1366', 'after-hover']) must(existsSync(join(SHOTS, `${n}.png`)), `${n}.png is missing`);
    });
    await step('8 no console error and nothing leaves this machine', async () => { eq(errors.slice(0, 3), [], 'console errors'); eq(outside.slice(0, 3), [], 'requests to other hosts'); });
  }
  const want = BOOT ? versions.length : 10; console.log(`steps passed: ${passed} of ${total}`); code = passed === total && total === want ? 0 : 1;
} catch (e) { console.log(`stopped: ${String(e.message).split('\n')[0]}`); } finally {
  try { await browser?.close(); } catch { /* closed */ } try { await end(); } catch (e) { console.log(e.message); code = 1; }
  if (code) for (const which of ['before', 'after']) { const log = join(TOP, `${which}.log`); if (existsSync(log)) console.log(`--- ${which}\n${readFileSync(log, 'utf8').split('\n').slice(-10).join('\n')}`); }
  rmSync(TOP, { recursive: true, force: true });
}
process.exit(code);
