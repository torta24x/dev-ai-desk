// BRN-T94 e2e [sev:med] Dev Desk T-0246 part A: the runs of a branch by real keys, the words of a silent proof, the missing picture in Stages; a real browser at 1920x1080, before and after.
// Owner words: none. Points 1, 2, 3 and 4 of the ticket come from reviews and the lead.
// The same steps run on two versions of the desk, one after the other, on one made-up project (acme/harbour: real git, a made-up gh), with three branches:
//   LEDGER: an open pull request, three local proofs of its commit (one failed) and two CI runs (one failed).
//   TIDE:   a local proof that runs; its log had its last change 13 min 30 s before the desk starts, so it turns silent (15 min) while the page is open.
//   RULE:   a change with no screen, its flowchart is saved and its result picture is not.
// BRN-T94 s1 a silent proof: once the window says "no news for n min" the title and the aria-label of the tick say it too (before: they lag); the circle is the same node.
// BRN-T94 s2 the window by the name: Enter on the name, then one closed line for each kind of run (before: none).
// BRN-T94 s3 Tab, Enter: the list of local proofs with the focus on the newest; it stays over a poll. Enter on the name, Tab, Tab, Enter: GitHub CI (before: neither).
// BRN-T94 s4 Stages: "Screenshots missing: the result picture" (before: "1 of 2 screenshots").
// BRN-T94 s5 four pictures 1920 wide, before left and after right: window-lines.png, runs-by-keys.png, silent-proof.png, stages-missing-picture.png.
// BRN-T94 s6 no console error, nothing leaves 127.0.0.1.
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder), DESK_E2E_PORT (free port), DESK_E2E_SHOTS (folder for the single pictures),
//   DESK_E2E_BEFORE_ROOT (a folder with the version before, a43f5f0), DESK_E2E_BEFORE_SHA (its commit for the label, a43f5f0 when not set), DESK_E2E_HEAD and
//   DESK_E2E_BRANCH (commit and name of the branch under test; read from git when not set), DESK_E2E_OUT (where the joined pictures go; docs/before-after/<branch> of this folder when not set).
// DESK_E2E_BOOT_ONLY=1 starts the desks, asks the API and stops: no browser, no picture; without DESK_E2E_BEFORE_ROOT then only this version.
// Own HOME and desk folder; no network. It takes about 3 minutes a version (it waits for the silence). Exit 1 on any failed step, 2 when it cannot start.
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { a3Log, ghJobs, ghRun, replayReport } from '../test/brn-runs.mjs';
import { png as pngOf } from '../test/brn-visual-box.mjs';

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
const OLD_SHA = E.DESK_E2E_BEFORE_SHA || 'a43f5f0'; const HEAD = (E.DESK_E2E_HEAD || here(['rev-parse', 'HEAD'])).slice(0, 7); const BRANCH = E.DESK_E2E_BRANCH || here(['branch', '--show-current']);
if (!BOOT && (!HEAD || !BRANCH)) stop('need env DESK_E2E_HEAD and DESK_E2E_BRANCH: git does not tell them here');
if (/\.\.|^\/|[^A-Za-z0-9._/-]/.test(BRANCH)) stop('DESK_E2E_BRANCH is not a branch name');
const OUT = E.DESK_E2E_OUT || join(WT, 'docs/before-after', ...BRANCH.split('/'));
const chromium = BOOT ? null : createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test').chromium;
mkdirSync(E.DESK_E2E_SCRATCH, { recursive: true }); mkdirSync(SHOTS, { recursive: true });
const TOP = realpathSync(mkdtempSync(join(E.DESK_E2E_SCRATCH, 'brn-t94-'))); const HOME = join(TOP, 'home'); const MIN = 60_000; const H = 60 * MIN; const T0 = Date.now(); const iso = (ms) => new Date(ms).toISOString();
let child = null; let browser = null; let page = null; let passed = 0; let total = 0; let code = 1;

const eq = (a, b, w) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); }; const must = (ok, w) => { if (!ok) throw new Error(w); };
const until = async (what, fn, ms = 60_000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`waited ${ms / 1000} s for: ${what}`); await sleep(200); } };
async function step(name, fn) { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n').slice(0, 3).join(' ')}`); } }

// ---- one made-up project with real git and a bare copy as its remote "gh" ----
const LEDGER = 'feature/harbour-ledger-with-the-berths-of-each-quay'; const TIDE = 'feature/tide-table-on-the-first-page-of-the-day'; const RULE = 'feature/late-fee-rule-for-boats-that-stay-over-night'; const ALL = [LEDGER, TIDE, RULE]; const TIPS = {}; const SLUG = 'acme/harbour';
for (const d of ['home/.claude/hooks', 'home/.claude/projects', 'bin', 'gh', 'remote', 'replay/green', 'replay/tried', 'preflight', 'reports', 'wt', 'harbour/.github/workflows']) mkdirSync(join(TOP, d), { recursive: true });
writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'medium\n');
const env = { PATH: `${join(TOP, 'bin')}:${E.PATH}`, HOME, LANG: 'C', GIT_CONFIG_NOSYSTEM: '1' }; const DIR = join(TOP, 'harbour');
const git = (args, min = 0) => { const d = `${Math.floor((T0 - min * MIN) / 1000)} +0000`; return execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', ...args], { cwd: DIR, env: { ...env, GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); };
execFileSync('git', ['init', '-q', '--bare', join(TOP, 'remote/harbour.git')], { env, stdio: 'ignore' }); git(['init', '-q'], 900); git(['symbolic-ref', 'HEAD', 'refs/heads/main'], 900);
writeFileSync(join(DIR, '.github/workflows/ci.yml'), 'name: ci\non: [pull_request]\njobs:\n  ci:\n    runs-on: [self-hosted, linux]\n    steps: []\n'); writeFileSync(join(DIR, 'readme.txt'), 'harbour\n'); git(['add', '--', '.github/workflows/ci.yml', 'readme.txt'], 900); git(['commit', '-q', '-m', 'start'], 900);
git(['remote', 'add', 'gh', join(TOP, 'remote/harbour.git')], 900); git(['push', '-q', 'gh', 'main'], 900);
// LEDGER is older than its runs; the two others are younger than two hours, so none of them is quiet or turns stuck while the page is open.
ALL.forEach((name, i) => { const ago = [460, 70, 60][i]; const file = `src/${name.split('/')[1]}.mjs`; git(['checkout', '-q', '-b', name, 'main'], ago); mkdirSync(join(DIR, 'src'), { recursive: true }); writeFileSync(join(DIR, file), 'export const x = 1;\n'); git(['add', '--', file], ago - 10); git(['commit', '-q', '-m', `Work on ${name.split('/')[1].replaceAll('-', ' ')}`], ago - 10); if (name !== RULE) git(['push', '-q', 'gh', name], ago - 20); TIPS[name] = git(['rev-parse', 'HEAD']); });
git(['checkout', '-q', '--detach', 'main'], 30); git(['worktree', 'add', '-q', join(TOP, 'wt/rule'), RULE], 30);
{ const d = join(TOP, 'wt/rule/.playwright-mcp'); mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'late-fee-flowchart-old-vs-new.png'), pngOf(1920, 1080)); }

// ---- the local proofs, as the replay and the preflight write them ----
const put = (path, body, at) => { writeFileSync(path, body); utimesSync(path, at / 1000, at / 1000); };
[['green', 6], ['red', 4], ['green', 2]].forEach(([word, h], i) => { const stamp = `20261220-10000${i + 1}`; const endedAt = T0 - h * H; put(join(TOP, 'reports', `replay-${stamp}.json`), JSON.stringify(replayReport({ stamp, sha: TIPS[LEDGER], branch: LEDGER, jobs: { 'e2e shard 1/4': word }, startedAt: endedAt - 40 * MIN, endedAt })), endedAt); });
const RUNNING = join(TOP, 'preflight', `${TIPS[TIDE].slice(0, 8)}-a3.log`); const QUIET = 13.5 * MIN; // its last change, at the start of each desk

// ---- what GitHub answers, as files; the made-up gh prints them ----
const HUB = `https://github.com/${SLUG}`; const RUNS = [ghRun({ id: 501, conclusion: 'failure', sha: TIPS[LEDGER], branch: LEDGER, from: T0 - 5 * H, to: T0 - 4.5 * H, hub: HUB }), ghRun({ id: 502, conclusion: 'success', sha: TIPS[LEDGER], branch: LEDGER, from: T0 - 3 * H, to: T0 - 2.5 * H, hub: HUB })];
const suites = RUNS.map((r) => ({ status: 'COMPLETED', conclusion: r.conclusion.toUpperCase(), createdAt: r.createdAt, updatedAt: r.updatedAt, workflowRun: { url: r.url, runNumber: r.databaseId, workflow: { name: 'ci' } } }));
const pull = { number: 41, title: 'The ledger of the harbour', url: `${HUB}/pull/41`, state: 'OPEN', isDraft: false, createdAt: iso(T0 - 6 * H), updatedAt: iso(T0 - H), closedAt: null, mergedAt: null, headRefName: LEDGER, headRefOid: TIPS[LEDGER], baseRefName: 'main', reviewDecision: null, isCrossRepository: false, mergeCommit: null, commits: { nodes: [{ commit: { oid: TIPS[LEDGER], checkSuites: { totalCount: suites.length, nodes: suites } } }] } };
const FILES = { graphql: { data: { rateLimit: { cost: 1, limit: 5000, remaining: 4900, resetAt: iso(T0 + H) }, repository: { open: { totalCount: 1, pageInfo: { hasNextPage: false }, nodes: [pull] }, done: { totalCount: 0, pageInfo: { hasNextPage: false }, nodes: [] } } } }, runs: RUNS.toReversed(), jobs: ghJobs(['e2e shard 2/4']),
  workflows: { total_count: 1, workflows: [{ id: 1, name: 'ci', path: '.github/workflows/ci.yml', state: 'active', created_at: iso(T0 - 720 * H), updated_at: iso(T0 - 720 * H) }] },
  runners: { total_count: 1, runners: [{ id: 1, name: 'box-1', os: 'linux', status: 'online', busy: false, labels: [{ id: 1, name: 'self-hosted', type: 'read-only' }, { id: 2, name: 'linux', type: 'read-only' }] }] }, rate: { resources: { core: { limit: 5000, remaining: 4900, reset: Math.floor(T0 / 1000) + 3000 } } } };
for (const [name, v] of Object.entries(FILES)) writeFileSync(join(TOP, 'gh', `${name}.json`), JSON.stringify(v));
writeFileSync(join(TOP, 'bin', 'gh'), `#!${process.execPath}
const fs = require('fs'); const path = require('path'); const a = process.argv.slice(2); const file = (n) => fs.readFileSync(path.join(__dirname, '..', 'gh', n + '.json'), 'utf8'); const say = (s) => { process.stdout.write(s); process.exit(0); }; const at = a.join(' ');
const opt = (n) => { const i = a.indexOf(n); if (i >= 0) return a[i + 1]; const b = a.find((x) => x.startsWith(n + '=')); return b ? b.slice(n.length + 1) : null; };
if (a[0] === 'run' && a[1] === 'list') { const f = (opt('--json') || '').split(',').filter(Boolean); say(JSON.stringify(JSON.parse(file('runs')).filter((r) => (!opt('--branch') || r.headBranch === opt('--branch')) && (!opt('--workflow') || r.workflowName === opt('--workflow'))).map((r) => Object.fromEntries(f.filter((k) => k in r).map((k) => [k, r[k]]))))); }
if (a[0] === 'api' && a[1] === 'graphql') say(file('graphql')); if (/rate_limit/.test(at)) say(file('rate')); if (/actions\\/workflows/.test(at)) say(file('workflows')); if (/actions\\/runners/.test(at)) say(file('runners')); if (/attempts\\/1\\/jobs/.test(at)) say(file('jobs'));
process.stderr.write('gh: Not Found (HTTP 404)\\n'); process.exit(1);
`, { mode: 0o755 });

// ---- one desk of the given version, with a data folder of its own ----
const get = (path) => fetch(BASE + path, { headers: { 'x-desk-user': 'owner1' } });
async function start(which, root) {
  const DESK = join(TOP, `desk-${which}`); mkdirSync(join(DESK, 'inbox'), { recursive: true }); const cfg = JSON.parse(readFileSync(join(root, 'config.example.json'), 'utf8'));
  Object.assign(cfg, { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], prompt: { ...(cfg.prompt ?? {}), enabled: true, publicOn: false }, host: '127.0.0.1', allowedHosts: [],
    branches: { enabled: true, refreshMs: 30_000, replayHome: join(TOP, 'replay'), preflightDir: join(TOP, 'preflight'), replayRoots: [join(TOP, 'reports')], shots: { roots: [join(TOP, 'wt')] }, repos: [{ name: 'harbour', dir: DIR, remote: 'gh', github: SLUG, main: 'gh/main', ci: ['ci'], proof: true }] } }); delete cfg.loginCommand; delete cfg.repos;
  writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2)); const { openStore } = await import(pathToFileURL(join(root, 'src/store.mjs')).href); openStore(join(DESK, 'desk.sqlite'), cfg).close();
  put(RUNNING, a3Log({ sha: TIPS[TIDE], end: 'none' }), Date.now() - QUIET);
  const fd = openSync(join(TOP, `${which}.log`), 'w'); child = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: root, stdio: ['ignore', fd, fd], env: { ...env, DESK_HOME: DESK, DESK_PORT: String(PORT) } });
  await until(`the desk (${which}) answers`, async () => { if (child.exitCode !== null) throw new Error(`the desk (${which}) ended with ${child.exitCode}`); try { return (await get('/api/board')).ok; } catch { return false; } }, 90_000);
}
async function end() {
  if (!child) return; const c = child; child = null; if (c.exitCode === null && c.signalCode === null) { const gone = new Promise((r) => c.once('exit', r)); c.kill('SIGTERM'); await Promise.race([gone, sleep(5000)]); if (c.exitCode === null && c.signalCode === null) { c.kill('SIGKILL'); await gone; } }
  await until('the port is free again', async () => !(await busy()), 10_000);
}
// What the API says, once the files and GitHub are read: the same on both versions, for only the page changed.
const WANT = { [LEDGER]: { proof: ['partial', 'failed', 'partial'], ci: ['failed', 'passed'] }, [TIDE]: { proof: ['running'], ci: [] }, [RULE]: { proof: [], ci: [], shots: { need: 2, have: 1, state: 'missing', want: 'logic', lack: ['result'] } } };
const factOf = (r) => ({ proof: (r?.runs?.proof ?? []).map((q) => q.result), ci: (r?.runs?.ci ?? []).map((q) => q.result), ...(r?.branch === RULE ? { shots: Object.fromEntries(['need', 'have', 'state', 'want', 'lack'].map((k) => [k, r.shots?.[k]])) } : {}) });
async function facts() {
  let last = null; try { return await until('the runs and the pictures', async () => { const x = await (await get('/api/branches')).json(); const all = (x.repos ?? []).flatMap((p) => p.rows ?? []); last = ALL.map((b) => all.find((r) => r.branch === b)); return !x.reading && ALL.every((b, i) => JSON.stringify(factOf(last[i])) === JSON.stringify(WANT[b])) ? Object.fromEntries(last.map((r) => [r.branch, r])) : null; }, 75_000); }
  catch { ALL.forEach((b, i) => eq(factOf(last?.[i]), WANT[b], `the answer of the desk for ${b}`)); throw new Error('the desk still reads'); }
}

// ---- the page: the same steps for the two versions ----
const errors = []; const outside = []; const seen = {}; const LINE = /^(Local proof|GitHub CI): \d/; const flat = (s) => String(s ?? '').replace(/[\s​]+/g, ' ').trim();
async function look(which, rows) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' }); await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner1'); } catch { /* none */ } });
  await ctx.route((u) => !['127.0.0.1', ''].includes(u.hostname) && u.protocol.startsWith('http'), (r) => { const h = new URL(r.request().url()).hostname; if (!/^fonts\.(googleapis|gstatic)\.com$/.test(h)) outside.push(h); return r.abort(); });
  page = await ctx.newPage(); page.on('console', (m) => { const url = m.location()?.url ?? ''; if (m.type() !== 'error' || /fonts\.(googleapis|gstatic)\.com/.test(url)) return; if (/404/.test(m.text()) && (/\/api\/branches\/shot/.test(url) || url === `${BASE}/api/ci/runs`)) return; errors.push(`${which}: ${m.text()} ${url}`); }); page.on('pageerror', (e) => errors.push(`${which}: ${e.message}`));
  const main = page.locator('#branchesMain'); const panel = main.locator('#brPanel');
  // A whole page of 1920x1080, and the part of it (940 wide, at its real size) that goes into the joined picture.
  const shot = async (name, box) => { await page.waitForTimeout(500); await page.screenshot({ path: join(SHOTS, `run-lines-${name}-${which}-1920.png`) }); const x = Math.max(0, Math.min(1920 - 940, Math.floor(box?.x ?? 0))); const y = Math.max(0, Math.min(1080 - 620, Math.floor(box?.y ?? 0))); await page.screenshot({ path: join(SHOTS, `run-lines-${name}-${which}.png`), clip: { x, y, width: 940, height: 620 } }); };
  const shut = async () => { if (!(await panel.count())) return; await page.keyboard.press('Escape'); await panel.waitFor({ state: 'detached', timeout: 10_000 }); await page.waitForTimeout(400); };
  const poll = () => page.waitForResponse((r) => new URL(r.url()).pathname === '/api/branches' && r.ok(), { timeout: 90_000 }).then(() => page.waitForTimeout(400));
  const inWindow = () => main.evaluate((root) => { const p = root.querySelector('#brPanel'); if (!p) return null; const vis = (n) => n.getClientRects().length > 0; const a = document.activeElement; return { lines: [...p.querySelectorAll('button')].filter(vis).map((b) => [b.textContent, b.getAttribute('aria-expanded')]), runs: [...p.querySelectorAll('[data-run]')].filter(vis).map((n) => n.dataset.run), focus: p.contains(a) ? { run: a.closest('[data-run]')?.dataset.run ?? null, text: a.textContent } : null }; }).then((v) => v && { ...v, lines: v.lines.map(([t, e]) => [flat(t), e]).filter(([t]) => LINE.test(t)), focus: v.focus && { ...v.focus, text: flat(v.focus.text) } });
  const name = (b) => main.locator(`.brdial [data-row="${rows[b].id}"]`).first(); const byKey = async (b) => { await name(b).focus(); await page.keyboard.press('Enter'); await panel.waitFor({ state: 'visible' }); await page.waitForTimeout(500); };
  await page.goto(`${BASE}/#branches`, { waitUntil: 'load', timeout: 90_000 }); await main.locator('[data-key="v:dial"]').click(); await name(LEDGER).waitFor({ state: 'visible', timeout: 60_000 }); await page.waitForTimeout(600); const out = {};
  // 1 the proof that turns silent, with its window open. Its circle must have been drawn before the 15 minutes.
  const key = rows[TIDE].runs.proof[0].key; const tick = main.locator(`[data-spoke="${rows[TIDE].id}"] [data-run="${key}"]`).first(); const says = () => tick.evaluate((n) => ({ title: n.querySelector('title')?.textContent ?? '', label: n.getAttribute('aria-label') ?? '', same: n.ownerDocument.querySelector('.brdial') === window.brnT94 }));
  const head = panel.locator(`[data-run="${key}"] b`).first(); await tick.click({ force: true }); await panel.waitFor({ state: 'visible' }); await head.waitFor({ state: 'visible' }); await page.waitForTimeout(600); await page.evaluate(() => { window.brnT94 = document.querySelector('.brdial'); }); const first = await says(); out.silent = { first, window: flat(await head.textContent()) };
  await until('the window says that there is no news', async () => /no news for \d+ min/.test(await head.textContent()), 200_000); await page.waitForTimeout(400); out.silent.then = { ...(await says()), window: flat(await head.textContent()) }; await page.mouse.move(3, 3); await shot('silent-proof', await panel.boundingBox()); await shut();
  // 2 the window by the name, with the keys alone
  await byKey(LEDGER); out.byName = await inWindow(); await shot('window-lines', await panel.boundingBox());
  // 3 Tab and Enter; then a poll; then the other kind from a new window
  await page.keyboard.press('Tab'); out.tab1 = await page.evaluate(() => document.activeElement?.textContent ?? '').then(flat); await page.keyboard.press('Enter'); await page.waitForTimeout(700); out.proofs = await inWindow(); await shot('runs-by-keys', (await panel.count()) ? await panel.boundingBox() : null);
  if (out.proofs?.runs.length) { await page.keyboard.press('Tab'); out.beforePoll = await inWindow(); await poll(); out.afterPoll = await inWindow(); } await shut();
  await byKey(LEDGER); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); out.tab2 = await page.evaluate(() => document.activeElement?.textContent ?? '').then(flat); if (LINE.test(out.tab2)) { await page.keyboard.press('Enter'); await page.waitForTimeout(700); out.ci = await inWindow(); } await shut();
  // 4 Stages
  await main.locator('[data-key="v:stages"]').click(); const lane = main.locator(`[data-lane-row="${rows[RULE].id}"]`); await lane.waitFor({ state: 'visible', timeout: 60_000 }); out.stages = await lane.evaluate((n) => ({ text: n.querySelector('.blshots')?.textContent ?? '', tip: n.querySelector('.blshots')?.title ?? '' })); await page.mouse.move(3, 3); const box = await lane.boundingBox(); await shot('stages-missing-picture', { x: box.x, y: box.y - 300 });
  await ctx.close(); page = null; console.log(`${which}: ${JSON.stringify(out)}`); return out;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Two pictures side by side, before left and after right, at their real size: one PNG 1920 wide. notes: a line under each half, for what a screenshot cannot show (the title of a tick).
async function join2(name, title, notes = {}) {
  const src = (which) => `data:image/png;base64,${readFileSync(join(SHOTS, `run-lines-${name}-${which}.png`)).toString('base64')}`; const half = (which, label) => `<section><h2 class="${which}">${esc(label)}</h2><img src="${src(which)}">${notes[which] ? `<p>${esc(notes[which])}</p>` : ''}</section>`;
  const p = await browser.newPage({ viewport: { width: 1920, height: 600 } }); await p.setContent(`<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;width:1920px;background:#fff;color:#16202c;font-family:"IBM Plex Sans","Segoe UI",Arial,sans-serif}h1{margin:0;padding:12px 16px;font-size:20px;font-weight:600}main{display:flex;gap:20px;align-items:flex-start}section{width:950px}h2{margin:0;padding:10px 16px;font-size:18px;font-weight:600}p{margin:0;padding:12px 16px;font-size:16px}.before{background:#eceff3;color:#3d4856}.after{background:#e3effd;color:#0a4fa8}img{display:block;width:940px;height:auto;margin:0 auto}</style><h1>${esc(title)} (T-0246), ${esc(BRANCH)}</h1><main>${half('before', `Before ${OLD_SHA}`)}${half('after', `After ${HEAD}`)}</main>`);
  await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode()))); mkdirSync(OUT, { recursive: true }); const to = join(OUT, `${name}.png`); await p.screenshot({ path: to, fullPage: true }); await p.close();
  const b = readFileSync(to); eq(b.readUInt32BE(16), 1920, `width of ${name}.png`); must(b.readUInt32BE(20) >= 500, `${name}.png is only ${b.readUInt32BE(20)} high`);
}

try {
  const versions = [...(OLD ? [['before', realpathSync(OLD)]] : []), ['after', WT]]; if (!BOOT) browser = await chromium.launch(); const at = {};
  for (const [which, root] of versions) await step(which === 'before' ? `1 before (${OLD_SHA}): the desk has the runs, the page is read` : '2 after: the same runs, the page is read', async () => {
    try { await start(which, root); at[which] = await facts(); if (!BOOT) seen[which] = await look(which, at[which]); }
    finally { // the page goes before the desk, so it never asks a desk that is gone
      if (page) { try { await page.screenshot({ path: join(SHOTS, `brn-t94-fail-${which}.png`) }); } catch { /* no page */ } await page.context().close().catch(() => {}); page = null; } await end();
    }
  });
  if (!BOOT) {
    const a = seen.after; const b = seen.before; const PROOF = 'Local proof: 3 runs, 1 failed'; const CI = 'GitHub CI: 2 runs, 1 failed'; const keys = (kind) => at.after[LEDGER].runs[kind].map((q) => q.key).reverse(); const both = () => must(a && b, 'the pages of both versions are needed');
    await step('3 a silent proof: the tick says what the window says, on the same circle; before it lagged', async () => {
      both(); for (const [w, v] of [['before', b], ['after', a]]) { must(!/no news/.test(v.silent.first.title), `${w}: the circle was drawn too late, the proof was silent already: ${v.silent.first.title}`); must(/^running, no news for \d+ min$/.test(v.silent.then.window), `${w}, the window: ${v.silent.then.window}`); must(v.silent.then.same, `${w}: the circle was drawn again`); }
      const t = a.silent.then; must(t.title.includes(t.window), `the title "${t.title}", the window "${t.window}"`); eq(t.label, t.title, 'the aria-label'); eq([b.silent.then.title, b.silent.then.label], [b.silent.first.title, b.silent.first.label], 'before: the old words');
    });
    await step('4 opened by the name: one closed line for each kind of run; before none', async () => { both(); eq(a.byName.lines, [[PROOF, 'false'], [CI, 'false']], 'the lines'); eq(a.byName.runs, [], 'no run is listed'); eq([b.byName.lines, b.byName.runs], [[], []], 'before'); });
    await step('5 Enter, Tab, Enter: the local proofs; Enter, Tab, Tab, Enter: GitHub CI; the list and the focus stay over a poll', async () => {
      both(); eq([a.tab1, a.tab2], [PROOF, CI], 'the two stops'); eq(a.proofs?.runs, keys('proof'), 'the local proofs'); eq(a.proofs.focus?.run, keys('proof')[0], 'the focus on the newest'); eq(a.beforePoll.focus?.run, keys('proof')[1], 'Tab goes to the second'); eq(a.afterPoll, a.beforePoll, 'over a poll'); eq(a.ci?.runs, keys('ci'), 'the CI runs'); eq(a.ci.focus?.run, keys('ci')[0], 'the focus on the newest CI run');
      must(!LINE.test(b.tab1) && !LINE.test(b.tab2) && !b.proofs?.runs.length, `before, the keys reached a run: ${b.tab1}, ${b.tab2}`);
    });
    await step('6 Stages names the missing picture; before a count', async () => { both(); const w = 'Screenshots missing: the result picture'; eq([flat(a.stages.text), a.stages.tip], [w, w], 'after'); eq([flat(b.stages.text), b.stages.tip], ['1 of 2 screenshots', '1 of 2 screenshots'], 'before'); });
    await step('7 four pictures, before left and after right', async () => {
      both(); await join2('window-lines', 'A window opened by the name of the branch: its runs in two closed lines'); await join2('runs-by-keys', 'Enter on the name, Tab, Enter: before the keys met Close, now the list of runs');
      const note = (v) => `Title of the tick: "${v.silent.then.title}"`; await join2('silent-proof', 'A local proof with no news: the tick says what the window says', { before: note(b), after: note(a) }); await join2('stages-missing-picture', 'Stages names the picture that is missing');
    });
    await step('8 no console error and nothing leaves this machine', async () => { eq(errors.slice(0, 3), [], 'console errors'); eq(outside.slice(0, 3), [], 'requests to other hosts'); });
  }
  const want = BOOT ? versions.length : 8; console.log(`steps passed: ${passed} of ${total}`); code = passed === total && total === want ? 0 : 1;
} catch (e) { console.log(`stopped: ${String(e.message).split('\n')[0]}`); } finally {
  try { await browser?.close(); } catch { /* closed */ } try { await end(); } catch (e) { console.log(e.message); code = 1; }
  for (const which of ['before', 'after']) { const log = join(TOP, `${which}.log`); if (existsSync(log)) { const text = readFileSync(log, 'utf8'); appendFileSync(join(SHOTS, 'stack.log'), `--- ${which}\n${text}`); if (code) console.log(`--- ${which}\n${text.split('\n').slice(-10).join('\n')}`); } }
  rmSync(TOP, { recursive: true, force: true });
}
process.exit(code);
