// DOC-T17 e2e [sev:mid] Dev Desk T-0246 points 10 and 11: the row of home chips of the Docs page without the homes that have no file, in a real browser at 1920x1080 and 1366x768, before and after.
// Owner words: none. The points come from the review of 24 December 2026 (lead).
// The same steps run on two versions of the desk, one after the other, on the same made-up home (test/fixtures/docs/wide.mjs): 14 homes, 840 files; Dock is empty, Loft holds no md file, the folder of Well is not there.
// DOC-T17 s1 before: 14 chips, three of them with 0; at 1366 the row is wider than its space. s2 after: 11 chips, none with 0, the row stands in its space at both sizes.
// DOC-T17 s3 after: the missing folder of Well is still in "left out", with its count. s4 after: the first file of Dock brings its chip by itself, at the next read.
// DOC-T17 s5 pictures 1920 wide, before left and after right: empty-chips-1920.png, empty-chips-1366.png. s6 point 11: the old and the new logic (three copies, one place), and the output of DOC-T16.
// DOC-T17 s7 no console error, nothing leaves 127.0.0.1.
// Run by hand by the lead or the run agent: node e2e/docs-empty-chips.mjs
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder), DESK_E2E_PORT (free port, the next one must be free too), DESK_E2E_SHOTS (folder for the single pictures),
//   DESK_E2E_BEFORE_ROOT (a folder with the version before, a git archive of f063c1a), DESK_E2E_BEFORE_SHA (its commit for the label, f063c1a when not set), DESK_E2E_HEAD and
//   DESK_E2E_BRANCH (commit and name of the branch under test; read from git when not set), DESK_E2E_OUT (where the joined pictures go; docs/before-after/<branch> of this folder when not set).
// DESK_E2E_BOOT_ONLY=1 starts the desk, checks the numbers of the made-up home and stops: no browser, no picture.
// Own HOME and desk folder, removed at the end; each picture is also kept in .playwright-mcp of this checkout. Exit 1 on any failed step, 2 when it cannot start.
import { ship } from '../test/helpers/top-bar.mjs'; // T-0449: the tab stands in the Ship strip
import { createRequire } from 'node:module';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

const quit = (why) => { console.log(why); process.exit(2); };
const E = process.env, BOOT = E.DESK_E2E_BOOT_ONLY === '1';
for (const k of ['PLAYWRIGHT_DIR', 'DESK_E2E_SCRATCH', 'DESK_E2E_PORT', 'DESK_E2E_SHOTS', 'DESK_E2E_BEFORE_ROOT']) if (!E[k] && !(BOOT && ['PLAYWRIGHT_DIR', 'DESK_E2E_BEFORE_ROOT', 'DESK_E2E_SHOTS'].includes(k))) quit(`need env ${k}`);
const PORT = Number(E.DESK_E2E_PORT), OPEN = PORT + 1, BASE = `http://127.0.0.1:${PORT}`;
if (!Number.isInteger(PORT) || PORT < 1024 || PORT > 65534 || [PORT, OPEN].some((p) => p === 4780 || p === 4781 || p === 4800)) quit('DESK_E2E_PORT must be a free port that is not a live desk port');
for (const p of [PORT, OPEN]) if (await new Promise((res) => { const s = net.connect(p, '127.0.0.1'); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); })) quit(`port ${p} is busy`);
const WT = join(dirname(fileURLToPath(import.meta.url)), '..'), OLD = E.DESK_E2E_BEFORE_ROOT;
if (OLD && !existsSync(join(OLD, 'src/server.mjs'))) quit('DESK_E2E_BEFORE_ROOT has no src/server.mjs');
if (OLD && realpathSync(OLD) === realpathSync(WT)) quit('DESK_E2E_BEFORE_ROOT is this folder: before and after would be the same');
const git = (...a) => { try { return execFileSync('git', ['-C', WT, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const OLD_SHA = E.DESK_E2E_BEFORE_SHA || 'f063c1a', HEAD = E.DESK_E2E_HEAD || (git('rev-parse', '--short=7', 'HEAD') && `${git('rev-parse', '--short=7', 'HEAD')}${git('status', '--porcelain', '--', 'src', 'public') ? ' + changes not committed' : ''}`), BRANCH = E.DESK_E2E_BRANCH || git('branch', '--show-current');
if (!BOOT && (!/^[0-9a-f]{7,40}( \+ changes not committed)?$/.test(HEAD) || !/^[0-9a-f]{7,40}$/.test(OLD_SHA) || !/^[\w./-]+$/.test(BRANCH) || BRANCH.includes('..') || BRANCH.startsWith('/'))) quit('need good values of DESK_E2E_HEAD, DESK_E2E_BEFORE_SHA and DESK_E2E_BRANCH');
const OUT = E.DESK_E2E_OUT || join(WT, 'docs/before-after', BRANCH), KEEP = join(WT, '.playwright-mcp'), SHOTS = E.DESK_E2E_SHOTS || KEEP;
const chromium = BOOT ? null : createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test').chromium;
const { openStore } = await import(join(WT, 'src/store.mjs')); const { makeWide } = await import(join(WT, 'test/fixtures/docs/wide.mjs'));
for (const d of [E.DESK_E2E_SCRATCH, ...(BOOT ? [] : [SHOTS, KEEP, OUT])]) mkdirSync(d, { recursive: true });
const TOP = realpathSync(mkdtempSync(join(E.DESK_E2E_SCRATCH, 'doc-t17-'))), HOME = join(TOP, 'marlowe'), DESK = join(TOP, 'desk'), LOG = join(TOP, 'stack.log');
let child = null, browser = null, page = null, passed = 0, total = 0, code = 1; const STEPS = 7, EMPTY = ['dock', 'loft', 'well'];

const eq = (a, b, w) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); }; const must = (ok, w) => { if (!ok) throw new Error(w); };
const until = async (what, f, ms = 30_000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error(`${what}: not in ${ms / 1000} s`); await sleep(300); } };
async function step(name, fn) { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); await page?.screenshot({ path: join(SHOTS, `failed-${name.slice(0, 2)}.png`) }).catch(() => {}); } }
const env = { PATH: E.PATH, HOME, LANG: 'C', GIT_CONFIG_NOSYSTEM: '1' };
const get = async (path) => { const r = await fetch(BASE + path, { headers: { 'x-desk-user': 'owner1' } }); return { status: r.status, json: await r.json().catch(() => null) }; };
const stop = async () => { if (!child || child.exitCode !== null) return; const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await Promise.race([gone, sleep(3000)]); if (child.exitCode === null) { child.kill('SIGKILL'); await gone; } };
const start = async (folder) => {
  await stop(); const fd = openSync(LOG, 'a'); child = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: folder, stdio: ['ignore', fd, fd], env: { ...env, DESK_HOME: DESK, DESK_PORT: String(PORT) } }); closeSync(fd);
  await until('the desk answers', async () => { if (child.exitCode !== null) throw new Error('the server stopped at its start'); try { return (await get('/api/board')).status === 200; } catch { return false; } });
  await until('the first scan', async () => (await get('/api/docs?peek=1')).json?.reading === false, 60_000);
};

try {
  // ---- made-up data ----
  for (const d of ['marlowe/.claude/hooks', 'marlowe/.claude/projects', 'desk/inbox', 'alpha', 'replay']) mkdirSync(join(TOP, d), { recursive: true });
  for (const args of [['init', '-q'], ['symbolic-ref', 'HEAD', 'refs/heads/main'], ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', 'commit', '-q', '--allow-empty', '-m', 'start']]) execFileSync('git', args, { cwd: join(TOP, 'alpha'), env });
  const { docs, expect } = makeWide(HOME); const FULL = expect.homes - EMPTY.length; const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8'));
  Object.assign(cfg, { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], host: '127.0.0.1', allowedHosts: [], system: { ...cfg.system, name: 'Desk', claudeUsage: false }, prompt: { ...cfg.prompt, enabled: true, publicOn: false }, public: { port: OPEN, host: '127.0.0.1' }, access: { enabled: false }, docs: { ...docs, enabled: true },
    ci: { ...cfg.ci, enabled: true, runsDir: join(TOP, 'runs'), replayRoots: [], replayHome: join(TOP, 'replay'), nightlyDir: join(TOP, 'nightly') }, branches: { ...cfg.branches, enabled: true, gh: join(TOP, 'no-gh'), replayHome: join(TOP, 'replay'), repos: [{ name: 'alpha', dir: join(TOP, 'alpha'), main: 'main' }] } });
  delete cfg.loginCommand; delete cfg.repos; writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2)); const store = openStore(join(DESK, 'desk.sqlite'), cfg); store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Plain ticket', ownerWords: 'plain', repo: 'alpha' }, 'owner1'); store.close();
  // What the server says is the same before and after: the change is on the page only.
  const facts = async () => { const m = (await get('/api/docs/map')).json; eq([m.files.length, m.homes.length, m.homes.filter((h) => h.files === 0).map((h) => h.id)], [expect.files, expect.homes, EMPTY], 'files, homes, homes without a file'); eq(m.homes.find((h) => h.id === 'well').leftOut.rootMissing, 1, 'the missing folder of Well'); };

  if (BOOT) { await start(WT); await facts(); console.log(`${expect.files} files in ${expect.homes} homes, ${EMPTY.length} of them empty; boot ok`); code = 0; } else {
    browser = await chromium.launch(); const errors = [], outside = []; const shots = {};
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' }); await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => { if (!/^fonts\.(googleapis|gstatic)\.com$/.test(new URL(r.request().url()).hostname)) outside.push(r.request().url()); return r.abort(); });
    await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner1'); } catch { /* none */ } }); page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)\.com/.test(m.location()?.url ?? '')) errors.push(`${m.text()} ${m.location()?.url ?? ''}`); }); page.on('pageerror', (e) => errors.push(e.message));
    const T = (id, more = '') => page.locator(`#docsMain [data-testid="${id}"]${more}`), text = async (l) => (await l.textContent()).replace(/\s+/g, ' ').trim();
    // The way of a person: open the desk, press the tab Docs, wait for the map.
    const open = async (width, height) => { await page.setViewportSize({ width, height }); await page.goto('about:blank'); await page.goto(`${BASE}/`, { waitUntil: 'load' }); await ship(page, 'docs'); await page.locator('#docsMain [data-testid="docs-seg-map"]').click(); /* Delta 2026-12-29 (T-0330): Docs opens on Agent levels; a desk before it is on the Map already */ await page.waitForFunction(() => { const m = document.getElementById('docsMain'); return !m.hidden && m.dataset.view === 'homes' && m.dataset.state === 'ready'; }, null, { timeout: 30_000 }); await page.mouse.move(width / 2, height - 4); await page.waitForTimeout(500); };
    // The row as it stands: its words, how wide it is, how much space it has, and the chips that do not stand whole in it.
    const row = () => page.evaluate(() => { const q = [...document.querySelectorAll('#docsMain [data-testid="docs-chip"]')], host = q[0].parentElement, r = host.getBoundingClientRect(); return { words: q.map((c) => c.textContent.replace(/\s+/g, ' ').trim()), ids: q.map((c) => c.dataset.home), needs: host.scrollWidth, space: host.clientWidth, cut: q.filter((c) => { const b = c.getBoundingClientRect(); return b.left < r.left - 1 || b.right > r.right + 1; }).map((c) => c.dataset.home) }; });
    const take = async (side, width) => { const names = [`t0246-docs-chips-${side}-${width}.png`, `t0246-docs-chips-${side}-${width}-bar.png`]; await page.screenshot({ path: join(SHOTS, names[0]) }); await page.locator('#docsMain .docsbar').screenshot({ path: join(SHOTS, names[1]) }); for (const n of names) if (SHOTS !== KEEP) copyFileSync(join(SHOTS, n), join(KEEP, n)); shots[`${side}${width}`] = names.map((n) => join(SHOTS, n)); };
    const look = async (side) => { const out = {}; for (const [w, h] of [[1920, 1080], [1366, 768]]) { await open(w, h); out[w] = await row(); await take(side, w); console.log(`     ${side} at ${w}: ${out[w].words.length} chips, the row needs ${out[w].needs} px and has ${out[w].space}, not whole: ${out[w].cut.join(', ') || 'none'}`); } return out; };

    await step('01 before', async () => { await start(OLD); await facts(); const b = await look('before'); for (const w of [1920, 1366]) { eq(b[w].words.length, expect.homes, `chips at ${w}`); eq(b[w].words.filter((x) => / 0$/.test(x)), ['Dock 0', 'Loft 0', 'Well 0'], `chips with 0 at ${w}`); } must(b[1366].needs > b[1366].space, 'at 1366 the old row stands in its space: the picture shows no fault'); });
    await step('02 after', async () => { await start(WT); await facts(); const a = await look('after'); for (const w of [1920, 1366]) { eq(a[w].words.length, FULL, `chips at ${w}`); eq(a[w].ids.filter((x) => EMPTY.includes(x)), [], `chips of empty homes at ${w}`); eq(a[w].words.filter((x) => / 0$/.test(x)), [], `chips with 0 at ${w}`); must(a[w].needs <= a[w].space, `at ${w} the row needs ${a[w].needs} px and has ${a[w].space}`); eq(a[w].cut, [], `chips that are not whole at ${w}`); } });
    await step('03 left-out', async () => { await open(1920, 1080); must(/^[\d,]+ left out$/.test(await text(T('docs-status-left'))), 'the count'); await T('docs-status-left').click(); await T('docs-panel-item').first().waitFor(); const all = (await T('docs-panel-item').allTextContents()).map((x) => x.replace(/\s+/g, ' ')); const lost = all.filter((x) => /home folder not found/.test(x)); eq(lost.length, 1, 'rows of a missing folder'); must(/Well/.test(lost[0]) && /\b1\b/.test(lost[0]), lost[0]); });
    await step('04 first-file', async () => { await open(1920, 1080); eq(await T('docs-chip', '[data-home="dock"]').count(), 0, 'the chip of Dock before its first file'); writeFileSync(join(HOME, 'dock/docs/pier.md'), '# Pier\n\nThe first page.\n'); await until('the chip of Dock', async () => await T('docs-chip', '[data-home="dock"]').count() === 1, 90_000); eq(await text(T('docs-chip', '[data-home="dock"]')), 'Dock 1', 'its words'); eq(await T('docs-chip').count(), FULL + 1, 'chips'); });

    const uri = (f) => `data:image/png;base64,${readFileSync(f).toString('base64')}`; const safe = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
    const CSS = '*{box-sizing:border-box}body{margin:0;width:1920px;background:#fff;color:#16202c;font:15px "IBM Plex Sans",Arial,sans-serif}main{display:flex;gap:20px}section{width:950px}h2{margin:0;padding:10px 16px;height:44px;font-size:18px;font-weight:600;background:#eceff3}.new{background:#e3effd;color:#0a4fa8}section>img{display:block;width:950px}.bar{margin-top:20px}.bar img{display:block;max-width:1920px}svg{display:block;width:950px;height:520px}pre{margin:0;padding:16px;font:15px/1.5 "IBM Plex Mono",monospace;white-space:pre-wrap}';
    const join_ = async (file, body) => { const c = await browser.newContext({ viewport: { width: 1920, height: 400 } }); try { const p = await c.newPage(); await p.setContent(`<!doctype html><meta charset="utf-8"><style>${CSS}</style>${body}`); await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode()))); const f = join(OUT, file); await p.screenshot({ path: f, fullPage: true }); eq(readFileSync(f).readUInt32BE(16), 1920, `${file} is 1920 wide`); copyFileSync(f, join(KEEP, `t0246-${file}`)); } finally { await c.close(); } };
    const was = `Before ${OLD_SHA}`, now = `After ${HEAD}`;
    await step('05 before-after', async () => { for (const w of [1920, 1366]) { const [b, a] = [shots[`before${w}`], shots[`after${w}`]]; must(a && b, `the pictures of 01 and 02 at ${w}`); await join_(`empty-chips-${w}.png`, `<main><section><h2>${was}, ${w} wide</h2><img src="${uri(b[0])}"></section><section><h2 class="new">${now}, ${w} wide</h2><img src="${uri(a[0])}"></section></main><div class="bar"><h2>${was}: the bar in its real size</h2><img src="${uri(b[1])}"></div><div class="bar"><h2 class="new">${now}: the bar in its real size</h2><img src="${uri(a[1])}"></div>`); } });
    await step('06 one-place', async () => {
      const box = (x, y, w, title, say, ink = '#5b6673') => `<rect x="${x}" y="${y}" width="${w}" height="76" rx="6" fill="#fff" stroke="${ink}" stroke-width="2"/><text x="${x + w / 2}" y="${y + 32}" text-anchor="middle" font-size="17" font-weight="600" fill="#16202c">${title}</text><text x="${x + w / 2}" y="${y + 56}" text-anchor="middle" font-size="14" fill="#5b6673">${say}</text>`; const line = (x1, y1, x2, y2) => `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="#5b6673" stroke-width="2" marker-end="url(#tip)"/>`;
      const art = (inner) => `<svg viewBox="0 0 950 520"><defs><marker id="tip" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#5b6673"/></marker></defs>${inner}</svg>`; const red = '#b42318', blue = '#0969dd', X = [30, 335, 640], uses = [['The scan', 'when no limit is given'], ['The config of the desk', 'when a key is left out'], ['The tests of the Docs', 'LIMITS']];
      const old = X.map((x, i) => box(x, 90, 280, ['src/docs-scan.mjs', 'src/docs-api.mjs', 'test/fixtures/docs/homes.mjs'][i], `copy ${i + 1} of the 4 values`, red) + line(x + 140, 166, x + 140, 300) + box(x, 304, 280, ...uses[i])).join('') + '<text x="475" y="450" text-anchor="middle" font-size="16" fill="#b42318">A value changed in one copy: the other two stay old</text>';
      const one = box(335, 90, 280, 'src/docs-scan.mjs', 'DOCS_LIMITS: the 4 values, frozen', blue) + X.map((x, i) => line(475, 166, x + 140, 300) + box(x, 304, 280, ...uses[i])).join('') + '<text x="475" y="450" text-anchor="middle" font-size="16" fill="#0a4fa8">A value changed in the one place: all three follow</text>';
      await join_('one-limits-place.png', `<main><section><h2>${was}: three copies</h2>${art(old)}</section><section><h2 class="new">${now}: one place</h2>${art(one)}</section></main>`);
      const r = spawnSync(process.execPath, ['--no-warnings', '--test', '--test-reporter=spec', 'test/doc-t16-one-limits-place.test.mjs'], { cwd: WT, encoding: 'utf8', timeout: 120_000, env: { PATH: E.PATH, HOME, LANG: 'C.UTF-8' } }); await join_('one-limits-place-test-results.png', `<h2 class="new">${now}: DOC-T16</h2><pre>${safe(r.stdout.replace(/\x1b\[[0-9;]*m/g, ''))}</pre>`); eq(r.status, 0, 'DOC-T16');
    });
    await step('07 quiet', async () => { eq(errors.slice(0, 3), [], 'console errors'); eq(outside.slice(0, 3), [], 'requests to other hosts'); });
    await ctx.close(); console.log(`shots in ${SHOTS} and ${KEEP}, joined pictures in ${OUT}`); console.log(`steps passed: ${passed} of ${total}`); code = passed === total && total === STEPS ? 0 : 1;
  }
} catch (e) { console.log(`stopped: ${String(e.message).split('\n')[0]}`); try { console.log(readFileSync(LOG, 'utf8').split('\n').slice(-15).join('\n')); } catch { /* none */ } } finally {
  try { await browser?.close(); } catch { /* closed */ }
  await stop(); rmSync(TOP, { recursive: true, force: true });
}
process.exit(code);
