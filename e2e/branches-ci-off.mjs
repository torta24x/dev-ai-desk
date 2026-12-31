// BRN-T89 e2e [sev:high] Dev Desk T-0276: the Branches page says "CI off" and why, not "no run", in a real browser at 1920x1080, before and after.
// Owner words (2026-12-25, verbatim): "pull request issue ... multiple feature branches ... PR has no CI run"
// The same steps run on two versions of the desk, one after the other, on the same three made-up projects (real git, a made-up gh):
//   loans  (acme/loans): workflow "test" disabled by hand, no runner, remark "hosted disabled 12-25" in the config; 3 branches with an open pull request:
//          no run at all; an earlier cancelled run (the shape of pull request 47); no run and a local check of this commit that passed.
//   ledger (acme/ledger): workflow active on a self-hosted runner, no runner registered; 1 branch.   stock (acme/stock): active, 4 runners online; 1 branch with no run.
// BRN-T89 s1 before: every such pull request says "has no CI run yet. Next: start one" (or "run them again"), and the desk asks GitHub nothing about workflows or runners.
// BRN-T89 s2 after, the list (Stages): "CI is off" and why for loans and ledger, the local check beside it, never "start one"; the row of stock is the one of before.
// BRN-T89 s3 after, the window of the cancelled run: the fact "CI tests" keeps the link of the run and says the reason behind it.
// BRN-T89 s4 after, the dial: a mark "CI off" on the ring of GitHub CI, its tip says the reason, the legend names it; stock has no such mark.
// BRN-T89 s5 three pictures 1920 wide, before left and after right: list.png, window.png, radial.png in docs/before-after/<branch>/.
// BRN-T89 s6 no console error, nothing leaves 127.0.0.1, at most 2 new gh calls for each project in two minutes.
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder), DESK_E2E_PORT (free port), DESK_E2E_SHOTS (folder for the single pictures),
//   DESK_E2E_BEFORE_ROOT (a folder with the version before, 513d9d3), DESK_E2E_BEFORE_SHA (its commit for the label, 513d9d3 when not set), DESK_E2E_HEAD and
//   DESK_E2E_BRANCH (commit and name of the branch under test; read from git when not set), DESK_E2E_OUT (where the joined pictures go; docs/before-after/<branch> of this folder when not set).
// DESK_E2E_BOOT_ONLY=1 starts the desks, asks the API and stops: no browser, no picture; without DESK_E2E_BEFORE_ROOT then only this version.
// Own HOME and desk folder; no network. Exit 1 on any failed step, 2 when it cannot start.
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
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
const OLD_SHA = E.DESK_E2E_BEFORE_SHA || '513d9d3'; const HEAD = (E.DESK_E2E_HEAD || here(['rev-parse', 'HEAD'])).slice(0, 7); const BRANCH = E.DESK_E2E_BRANCH || here(['branch', '--show-current']);
if (!BOOT && (!HEAD || !BRANCH)) stop('need env DESK_E2E_HEAD and DESK_E2E_BRANCH: git does not tell them here');
if (/\.\.|^\/|[^A-Za-z0-9._/-]/.test(BRANCH)) stop('DESK_E2E_BRANCH is not a branch name');
const OUT = E.DESK_E2E_OUT || join(WT, 'docs/before-after', ...BRANCH.split('/'));
const chromium = BOOT ? null : createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test').chromium;
mkdirSync(E.DESK_E2E_SCRATCH, { recursive: true }); mkdirSync(SHOTS, { recursive: true });
const TOP = realpathSync(mkdtempSync(join(E.DESK_E2E_SCRATCH, 'brn-t89-'))); const HOME = join(TOP, 'home'); const MIN = 60_000; const T0 = Date.now(); const iso = (ms) => new Date(ms).toISOString();
let child = null; let browser = null; let page = null; let passed = 0; let total = 0; let code = 1;

const eq = (a, b, w) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); }; const must = (ok, w) => { if (!ok) throw new Error(w); };
const until = async (what, fn, ms = 60_000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`waited ${ms / 1000} s for: ${what}`); await sleep(200); } };
async function step(name, fn) { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n').slice(0, 3).join(' ')}`); } }

// ---- three made-up projects with real git; each has a bare copy as its remote "gh" ----
const REMARK = 'hosted disabled 12-25'; const HOSTED = 'name: test\non: [pull_request]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps: []\n'; const OWN = HOSTED.replace('ubuntu-latest', '[self-hosted, linux]');
const NO_RUN = 'feature/loan-terms-on-the-offer-letter'; const CUT = 'feature/interest-table-for-each-loan'; const PROVED = 'feature/early-repayment-fee-on-the-loan'; const LEDGER = 'feature/month-end-totals-of-the-ledger'; const STOCK = 'feature/shelf-count-by-aisle';
const PROJECTS = { loans: { yml: HOSTED, branches: [[NO_RUN, 11], [CUT, 12], [PROVED, 13]] }, ledger: { yml: OWN, branches: [[LEDGER, 21]] }, stock: { yml: OWN, branches: [[STOCK, 31]] } };
for (const d of ['home/.claude/hooks', 'home/.claude/projects', 'bin', 'gh', 'remote', 'replay/green']) mkdirSync(join(TOP, d), { recursive: true });
writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'medium\n');
const env = { PATH: `${join(TOP, 'bin')}:${E.PATH}`, HOME, LANG: 'C', GIT_CONFIG_NOSYSTEM: '1' };
const gitIn = (name) => (args, min) => { const d = `${Math.floor((T0 - min * MIN) / 1000)} +0000`; return execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', ...args], { cwd: join(TOP, name), env: { ...env, GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); };
const TIPS = {};
for (const [name, p] of Object.entries(PROJECTS)) {
  mkdirSync(join(TOP, name, '.github/workflows'), { recursive: true }); const git = gitIn(name); const bare = join(TOP, 'remote', `${name}.git`);
  execFileSync('git', ['init', '-q', '--bare', bare], { env, stdio: 'ignore' }); git(['init', '-q'], 900); git(['symbolic-ref', 'HEAD', 'refs/heads/main'], 900); writeFileSync(join(TOP, name, '.github/workflows/test.yml'), p.yml); writeFileSync(join(TOP, name, 'readme.txt'), `${name}\n`);
  git(['add', '--', '.github/workflows/test.yml', 'readme.txt'], 900); git(['commit', '-q', '-m', 'start'], 900); git(['remote', 'add', 'gh', bare], 900); git(['push', '-q', 'gh', 'main'], 900);
  // Younger than two hours, so that no branch is "stuck" on either version: the pictures differ by the words alone.
  p.branches.forEach(([branch], i) => { git(['checkout', '-q', '-b', branch, 'main'], 80 - i); writeFileSync(join(TOP, name, `${branch.split('/')[1]}.txt`), 'work\n'); git(['add', '--', `${branch.split('/')[1]}.txt`], 70 - i); git(['commit', '-q', '-m', `Work on ${branch.split('/')[1].replaceAll('-', ' ')}`], 70 - i); git(['push', '-q', 'gh', branch], 60 - i); TIPS[branch] = git(['rev-parse', 'HEAD'], 0); });
  git(['checkout', '-q', '--detach', 'main'], 50);
}
// The local check of one commit passed: a green stamp of the replay, as the desk reads it.
const stamp = join(TOP, 'replay/green', `${TIPS[PROVED]}.json`); writeFileSync(stamp, '{}'); utimesSync(stamp, new Date(T0 - 40 * MIN), new Date(T0 - 40 * MIN));

// ---- what GitHub answers, as files; the made-up gh prints them and writes each call into gh.log ----
const suite = (conclusion, min) => ({ status: 'COMPLETED', conclusion, createdAt: iso(T0 - min * MIN), updatedAt: iso(T0 - min * MIN), workflowRun: { url: 'https://github.com/acme/loans/actions/runs/7', runNumber: 7, workflow: { name: 'test' } } });
const pull = (slug, branch, n, suites = []) => ({ number: n, title: `${branch.split('/')[1].replaceAll('-', ' ')}`, url: `https://github.com/${slug}/pull/${n}`, state: 'OPEN', isDraft: false, createdAt: iso(T0 - 55 * MIN), updatedAt: iso(T0 - 55 * MIN), headRefName: branch, headRefOid: TIPS[branch], baseRefName: 'main', reviewDecision: null, isCrossRepository: false,
  commits: { nodes: [{ commit: { oid: TIPS[branch], checkSuites: { totalCount: suites.length, nodes: suites } } }] } });
const flow = (state) => ({ total_count: 1, workflows: [{ id: 1, name: 'test', path: '.github/workflows/test.yml', state, created_at: iso(T0 - 30 * 24 * 60 * MIN), updated_at: iso(T0 - 17 * 60 * MIN) }] });
const runners = (n) => ({ total_count: n, runners: Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `box-${i + 1}`, os: 'linux', status: 'online', busy: false, labels: ['self-hosted', 'linux', 'x64'].map((l, k) => ({ id: k, name: l, type: 'read-only' })) })) });
const HUB = { loans: [flow('disabled_manually'), runners(0)], ledger: [flow('active'), runners(0)], stock: [flow('active'), runners(4)] };
for (const [name, p] of Object.entries(PROJECTS)) {
  const slug = `acme/${name}`; const open = p.branches.map(([branch, n]) => pull(slug, branch, n, branch === CUT ? [suite('CANCELLED', 50)] : [])); mkdirSync(join(TOP, 'gh', name));
  writeFileSync(join(TOP, 'gh', name, 'graphql.json'), JSON.stringify({ data: { rateLimit: { cost: 1, limit: 5000, remaining: 4900, resetAt: iso(T0 + 60 * MIN) }, repository: { open: { totalCount: open.length, pageInfo: { hasNextPage: false }, nodes: open }, done: { totalCount: 0, pageInfo: { hasNextPage: false }, nodes: [] } } } }));
  writeFileSync(join(TOP, 'gh', name, 'workflows.json'), JSON.stringify(HUB[name][0])); writeFileSync(join(TOP, 'gh', name, 'runners.json'), JSON.stringify(HUB[name][1]));
}
const LOG = join(TOP, 'gh.log'); writeFileSync(LOG, '');
writeFileSync(join(TOP, 'bin', 'gh'), `#!${process.execPath}
const fs = require('fs'); const path = require('path'); const a = process.argv.slice(2); const top = path.join(__dirname, '..'); const line = a.join(' ');
const say = (name, kind, body) => { fs.appendFileSync(path.join(top, 'gh.log'), name + ' ' + kind + '\\n'); process.stdout.write(body); process.exit(0); };
const file = (name, kind) => { if (!/^[a-z]+$/.test(name) || !fs.existsSync(path.join(top, 'gh', name, kind + '.json'))) { fs.appendFileSync(path.join(top, 'gh.log'), name + ' ' + kind + ' unknown\\n'); process.stderr.write('gh: Not Found (HTTP 404)\\n'); process.exit(1); } say(name, kind, fs.readFileSync(path.join(top, 'gh', name, kind + '.json'), 'utf8')); };
let m;
if (a[0] === 'api' && a[1] === 'graphql') { const name = (a.find((x) => x.startsWith('name=')) || '').slice(5); file(name, 'graphql'); }
if (a[0] === 'api' && a[1] === 'rate_limit') say('-', 'rate', JSON.stringify({ resources: { core: { limit: 5000, remaining: 4900, reset: 1 } } }));
if (a[0] === 'api' && (m = /^repos\\/acme\\/([a-z]+)\\/actions\\/(workflows|runners)\\?per_page=\\d+$/.exec(a[1] || ''))) file(m[1], m[2]);
if (a[0] === 'run' && a[1] === 'list' && (m = /-R acme\\/([a-z]+)\\b/.exec(line))) say(m[1], 'runs', '[]');
fs.appendFileSync(path.join(top, 'gh.log'), '- other ' + a.slice(0, 2).join(' ') + '\\n'); process.stderr.write('gh: Not Found (HTTP 404)\\n'); process.exit(1);
`, { mode: 0o755 });
const calls = () => readFileSync(LOG, 'utf8').split('\n').filter(Boolean); const newCalls = (name) => calls().filter((l) => l === `${name} workflows` || l === `${name} runners`);

// ---- one desk of the given version, with a data folder of its own ----
let startedAt = 0;
async function start(which, root) {
  const DESK = join(TOP, `desk-${which}`); mkdirSync(join(DESK, 'inbox'), { recursive: true }); const cfg = JSON.parse(readFileSync(join(root, 'config.example.json'), 'utf8'));
  const repos = Object.keys(PROJECTS).map((name) => ({ name, dir: join(TOP, name), remote: 'gh', github: `acme/${name}`, main: 'gh/main', ci: ['test'], ...(name === 'loans' ? { proof: true, ciOffNote: REMARK } : {}) }));
  Object.assign(cfg, { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], prompt: { ...(cfg.prompt ?? {}), enabled: true, publicOn: false }, host: '127.0.0.1', allowedHosts: [], branches: { enabled: true, refreshMs: 30_000, replayHome: join(TOP, 'replay'), repos } }); delete cfg.loginCommand; delete cfg.repos;
  writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2)); const { openStore } = await import(pathToFileURL(join(root, 'src/store.mjs')).href); openStore(join(DESK, 'desk.sqlite'), cfg).close();
  writeFileSync(LOG, ''); startedAt = Date.now(); const fd = openSync(join(TOP, `${which}.log`), 'w'); child = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: root, stdio: ['ignore', fd, fd], env: { ...env, DESK_HOME: DESK, DESK_PORT: String(PORT) } });
  await until(`the desk (${which}) answers`, async () => { if (child.exitCode !== null) throw new Error(`the desk (${which}) ended with ${child.exitCode}`); try { return (await get('/api/board')).ok; } catch { return false; } }, 90_000);
}
async function end() {
  if (!child) return; const c = child; child = null; if (c.exitCode === null && c.signalCode === null) { const gone = new Promise((r) => c.once('exit', r)); c.kill('SIGTERM'); await Promise.race([gone, sleep(5000)]); if (c.exitCode === null && c.signalCode === null) { c.kill('SIGKILL'); await gone; } }
  await until('the port is free again', async () => !(await busy()), 10_000);
}
const get = (path) => fetch(BASE + path, { headers: { 'x-desk-user': 'owner1' } });
const ALL = [NO_RUN, CUT, PROVED, LEDGER, STOCK];
// What the API says of the five branches, once GitHub is read: { branch: { state, stuck, ci: [s, word, tone, note], ciOff } }.
async function facts() {
  const rows = await until('a full read with the pull requests', async () => { const x = await (await get('/api/branches')).json(); const all = (x.repos ?? []).flatMap((p) => p.rows ?? []); const mine = ALL.map((b) => all.find((r) => r.branch === b)); return !x.reading && mine.every((r) => r?.cells?.pr?.s === 'open') ? mine : null; }, 120_000);
  return Object.fromEntries(rows.map((r) => [r.branch, { state: r.state, stuck: r.stuck?.word ?? null, ci: [r.cells.ci.s, r.cells.ci.word, r.cells.ci.tone, r.cells.ci.note], proof: r.cells.proof.s, ciOff: r.ciOff ?? null }]));
}
const OFF_LOANS = `CI off: no runner (${REMARK})`; const off = (why, reason, fix, note, local = null) => ({ why, reason, fix, note, local });
const WANT = {
  before: { [NO_RUN]: ['none', 'no run', 'none', 'no CI run for this sha'], [CUT]: ['cancelled', 'cancelled', 'info', 'test run 7 cancelled'], [PROVED]: ['none', 'no run', 'none', 'no CI run for this sha'], [LEDGER]: ['none', 'no run', 'none', 'no CI run for this sha'], [STOCK]: ['none', 'no run', 'none', 'no CI run for this sha'] },
  after: { [NO_RUN]: ['off', 'CI off', 'none', OFF_LOANS], [CUT]: ['cancelled', 'cancelled', 'info', `test run 7 cancelled; ${OFF_LOANS}`], [PROVED]: ['off', 'CI off', 'none', `${OFF_LOANS}; local check passed`], [LEDGER]: ['off', 'CI off', 'none', 'CI off: no runner'], [STOCK]: ['none', 'no run', 'none', 'no CI run for this sha'] },
  ciOff: { [NO_RUN]: off('no-runner', 'no runner', 'connect a runner', OFF_LOANS), [CUT]: off('no-runner', 'no runner', 'connect a runner', OFF_LOANS), [PROVED]: off('no-runner', 'no runner', 'connect a runner', OFF_LOANS, 'passed'), [LEDGER]: off('no-runner', 'no runner', 'connect a runner', 'CI off: no runner'), [STOCK]: null },
};

// ---- the page: the same steps for the two versions ----
const errors = []; const outside = []; const seen = {}; const api = {};
const OLD_WORDS = /has no CI run yet|start one|run them again|No CI run|no run found/;
async function look(which) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' }); await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner1'); } catch { /* none */ } });
  await ctx.route((u) => !['127.0.0.1', ''].includes(u.hostname) && u.protocol.startsWith('http'), (r) => { const h = new URL(r.request().url()).hostname; if (!/^fonts\.(googleapis|gstatic)\.com$/.test(h)) outside.push(h); return r.abort(); });
  page = await ctx.newPage(); page.on('console', (m) => { const url = m.location()?.url ?? ''; if (m.type() !== 'error' || /fonts\.(googleapis|gstatic)\.com/.test(url)) return; if (/404/.test(m.text()) && (/\/api\/branches\/shot/.test(url) || url === `${BASE}/api/ci/runs`)) return; errors.push(`${which}: ${m.text()} ${url}`); }); page.on('pageerror', (e) => errors.push(`${which}: ${e.message}`));
  const main = page.locator('#branchesMain'); const row = (name) => main.locator('[data-lane-row]').filter({ has: page.locator(`[aria-label="Open ${name}"]`) }); const panel = main.locator('#brPanel'); const shot = (name) => page.screenshot({ path: join(SHOTS, `ci-off-${name}-${which}.png`) });
  // What a row says to a reader: its words and the tips of its cells (the sentence stands in the tip of the marker).
  const said = (name) => row(name).evaluate((n) => [n.innerText, ...[...n.querySelectorAll('[title]')].map((x) => x.getAttribute('title'))].join(' | ').replace(/\s+/g, ' '));
  await page.goto(`${BASE}/#branches`, { waitUntil: 'load', timeout: 90_000 }); await main.locator('[data-key="v:stages"]').click(); for (const b of ALL) await row(b).waitFor({ state: 'visible', timeout: 60_000 });
  const out = { list: {}, window: null, dial: null };
  // 1 the list
  for (const b of ALL) out.list[b] = await said(b); await page.mouse.move(3, 3); await page.waitForTimeout(600); await shot('list');
  // 2 the window of the branch with the cancelled run
  await row(CUT).locator('.blopen').click(); await panel.waitFor({ state: 'visible' }); await panel.locator('.bdfact').first().waitFor({ state: 'visible', timeout: 30_000 });
  out.window = { say: (await panel.locator('.bdsay').innerText()).replace(/\s+/g, ' ').trim(), ci: await panel.locator('.bdfact').evaluateAll((list) => { const f = list.find((x) => x.querySelector('.bdkey')?.textContent.trim() === 'CI tests'); return f ? { text: f.innerText.replace(/\s+/g, ' ').trim(), links: [...f.querySelectorAll('a')].map((a) => a.getAttribute('href')) } : null; }),
    runs: await panel.locator('.bdruns').evaluateAll((list) => list.filter((x) => !x.hidden).map((x) => x.innerText.replace(/\s+/g, ' ').trim()).join(' ')) };
  await page.mouse.move(3, 3); await page.waitForTimeout(600); await shot('window'); await page.keyboard.press('Escape'); await panel.waitFor({ state: 'detached' });
  // 3 the dial: the marks on the ring of GitHub CI, their tips, the legend
  await main.locator('[data-key="v:dial"]').click(); await main.locator('[data-spoke]').first().waitFor({ state: 'visible', timeout: 60_000 }); await page.waitForTimeout(600);
  const legend = main.locator('.brlegend'); if (await legend.count() && await legend.getAttribute('data-folded') === 'true') await legend.locator('.brlegendbtn').click();
  out.dial = await main.evaluate((root) => ({ marks: [...root.querySelectorAll('[data-spoke] [data-shape]')].map((n) => ({ shape: n.dataset.shape, tip: n.querySelector('title')?.textContent ?? '' })), legend: (root.querySelector('.brlegend')?.innerText ?? '').replace(/\s+/g, ' ').trim() }));
  const mark = main.locator('[data-spoke] [data-shape="off"]').first(); if (await mark.count()) await mark.hover({ force: true }).catch(() => {}); await page.waitForTimeout(900); await shot('radial');
  await ctx.close(); page = null; console.log(`${which}: ${JSON.stringify(out)}`); return out;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Two pictures side by side, before left and after right, nothing cut or stretched: one PNG 1920 wide.
async function join2(name, title) {
  const src = (which) => `data:image/png;base64,${readFileSync(join(SHOTS, `ci-off-${name}-${which}.png`)).toString('base64')}`; const half = (which, label) => `<section><h2 class="${which}">${esc(label)}</h2><img src="${src(which)}"></section>`;
  const p = await browser.newPage({ viewport: { width: 1920, height: 600 } }); await p.setContent(`<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;width:1920px;background:#fff;color:#16202c;font-family:"IBM Plex Sans","Segoe UI",Arial,sans-serif}h1{margin:0;padding:12px 16px;font-size:20px;font-weight:600}main{display:flex;gap:20px;align-items:flex-start}section{width:950px}h2{margin:0;padding:10px 16px;font-size:18px;font-weight:600}.before{background:#eceff3;color:#3d4856}.after{background:#e3effd;color:#0a4fa8}img{display:block;max-width:950px;height:auto;margin:0 auto}</style><h1>${esc(title)} (T-0276), ${esc(BRANCH)}</h1><main>${half('before', `Before ${OLD_SHA}`)}${half('after', `After ${HEAD}`)}</main>`);
  await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode()))); mkdirSync(OUT, { recursive: true }); const to = join(OUT, `${name}.png`); await p.screenshot({ path: to, fullPage: true }); await p.close();
  const b = readFileSync(to); eq(b.readUInt32BE(16), 1920, `width of ${name}.png`); must(b.readUInt32BE(20) >= 500, `${name}.png is only ${b.readUInt32BE(20)} high`);
}

try {
  const versions = [...(OLD ? [['before', realpathSync(OLD)]] : []), ['after', WT]]; if (!BOOT) browser = await chromium.launch(); const budget = {};
  for (const [which, root] of versions) await step(which === 'before' ? `1 before (${OLD_SHA}): "no run", and GitHub is not asked about workflows or runners` : '2 after: "CI off" and why in the answer of the desk; stock as before', async () => {
    try {
      await start(which, root); const f = api[which] = await facts(); for (const b of ALL) { eq(f[b].ci, WANT[which][b], `${which}, the CI cell of ${b}`); must(f[b].state !== 'stuck' && f[b].stuck === null, `${b} is stuck (${f[b].stuck}): the pictures would differ by more than the words`); }
      eq(f[PROVED].proof, 'green', 'the local check of the third branch');
      if (which === 'before') for (const b of ALL) eq(f[b].ciOff, null, `before, ciOff of ${b}`); else for (const b of ALL) eq(f[b].ciOff, WANT.ciOff[b], `ciOff of ${b}`);
      if (!BOOT) seen[which] = await look(which);
      const spans = 1 + Math.floor((Date.now() - startedAt) / (2 * MIN)); budget[which] = Object.fromEntries(Object.keys(PROJECTS).map((name) => [name, [newCalls(name).length, spans]]));
    } finally { // the page goes before the desk, so it never asks a desk that is gone
      if (page) { try { await page.screenshot({ path: join(SHOTS, `brn-t89-fail-${which}.png`) }); } catch { /* no page */ } await page.context().close().catch(() => {}); page = null; }
      appendFileSync(join(SHOTS, 'gh.log'), `--- ${which}\n${calls().join('\n')}\n`); await end();
    }
  });
  if (!BOOT) {
    const a = seen.after; const b = seen.before;
    await step('3 the list: "CI is off" and why, the local check beside it, never "start one"; stock is the row of before', async () => {
      must(a, 'the page of this version was not read'); for (const name of [NO_RUN, CUT]) { must(a.list[name].includes('CI is off, no runner'), `${name} says: ${a.list[name]}`); must(!OLD_WORDS.test(a.list[name]), `${name} still says: ${a.list[name]}`); }
      must(a.list[PROVED].includes('CI is off, no runner. Local check passed'), `${PROVED} says: ${a.list[PROVED]}`); must(a.list[LEDGER].includes('CI is off, no runner') && !OLD_WORDS.test(a.list[LEDGER]), `${LEDGER} says: ${a.list[LEDGER]}`);
      must(!/CI is off|CI off/.test(a.list[STOCK]), `stock says: ${a.list[STOCK]}`); // a project that never had a run has no CI step: its row says "is open", as before
      const still = (t) => t.replace(/\b\d{1,2}:\d{2}\b|\b\d+ (?:m|min|h|d)\b( ago)?|just now/g, '~'); // a clock in the row may tick between the two desks: "same as GitHub at 18:26", "5 m ago"
      const same = (x, y, w) => { const p = still(x).split(' | '); const q = still(y).split(' | '); const i = p.findIndex((v, k) => v !== q[k]); if (i >= 0 || p.length !== q.length) { const k = i >= 0 ? i : Math.min(p.length, q.length); throw new Error(`${w}: first difference at part ${k + 1}: after "${p[k] ?? '(none)'}", before "${q[k] ?? '(none)'}"`); } };
      if (b) { same(a.list[STOCK], b.list[STOCK], 'the row of stock, before and after'); eq(api.after[STOCK], api.before[STOCK], 'the answer for stock, before and after'); for (const name of [NO_RUN, PROVED]) must(/has no CI run yet/.test(b.list[name]), `before, ${name} said: ${b.list[name]}`); must(!/CI is off/.test(b.list[LEDGER]), `before, ${LEDGER} said: ${b.list[LEDGER]}`); must(/cancelled/.test(b.list[CUT]) && !/CI is off/.test(b.list[CUT]), `before, ${CUT} said: ${b.list[CUT]}`); }
    });
    await step('4 the window of the cancelled run: the link of the run stays, the reason stands behind it', async () => {
      must(a?.window?.ci, 'the window has no fact "CI tests"'); eq(a.window.ci.links, ['https://github.com/acme/loans/actions/runs/7'], 'the link of the run'); must(a.window.ci.text.includes('cancelled, open the run') && a.window.ci.text.includes(OFF_LOANS), `CI tests says: ${a.window.ci.text}`);
      must(a.window.say.includes('CI is off, no runner') && !OLD_WORDS.test(a.window.say), `the sentence says: ${a.window.say}`); must(!/no run found/.test(a.window.runs), `the runs box says: ${a.window.runs}`);
      if (b) { eq(b.window.ci.links, a.window.ci.links, 'the same link before'); must(!b.window.ci.text.includes('CI off'), `before, CI tests said: ${b.window.ci.text}`); must(/run them again/.test(b.window.say), `before, the sentence said: ${b.window.say}`); }
    });
    await step('5 the dial: a mark "CI off" for each branch that has no run, its tip says the reason, the legend names it', async () => {
      must(a?.dial, 'the dial was not read'); const marks = a.dial.marks.filter((m) => m.shape === 'off'); eq(marks.map((m) => m.tip).sort(), [`GitHub CI: ${OFF_LOANS}`, `GitHub CI: ${OFF_LOANS}; local check passed`, 'GitHub CI: CI off: no runner'].sort(), 'the tips of the marks');
      must(/CI off/.test(a.dial.legend), `the legend says: ${a.dial.legend}`); must(a.dial.marks.some((m) => m.tip.includes(OFF_LOANS) && m.shape !== 'off'), 'the mark of the cancelled run says the reason too');
      if (b) { eq(b.dial.marks.filter((m) => m.shape === 'off').length, 0, 'before: no such mark'); must(!/CI off/.test(b.dial.legend), `before, the legend said: ${b.dial.legend}`); }
    });
    await step('6 three pictures, before left and after right', async () => { must(b && a, 'both versions are needed'); await join2('list', 'Branches, Stages: CI off and why, not "no run"'); await join2('window', 'The window of a branch with a cancelled run: the reason behind the link'); await join2('radial', 'The dial: the mark "CI off" on the ring of GitHub CI'); });
    await step('7 no console error and nothing leaves this machine', async () => { eq(errors.slice(0, 3), [], 'console errors'); eq(outside.slice(0, 3), [], 'requests to other hosts'); });
  }
  await step(`${BOOT ? 3 : 8} at most 2 new gh calls for each project in two minutes; none before`, async () => {
    for (const [name, [n, spans]] of Object.entries(budget.after ?? {})) { must(n >= 1, `${name}: the state of CI was never asked for`); must(n <= 2 * spans, `${name}: ${n} calls in ${spans} spans of two minutes`); }
    must(budget.after, 'this version did not run'); if (budget.before) for (const [name, [n]] of Object.entries(budget.before)) eq(n, 0, `before, new calls of ${name}`);
  });
  const want = BOOT ? versions.length + 1 : 8; console.log(`steps passed: ${passed} of ${total}`); code = passed === total && total === want ? 0 : 1;
} catch (e) { console.log(`stopped: ${String(e.message).split('\n')[0]}`); } finally {
  try { await browser?.close(); } catch { /* closed */ } try { await end(); } catch (e) { console.log(e.message); code = 1; }
  for (const which of ['before', 'after']) { const log = join(TOP, `${which}.log`); if (existsSync(log)) { const text = readFileSync(log, 'utf8'); appendFileSync(join(SHOTS, 'stack.log'), `--- ${which}\n${text}`); if (code) console.log(`--- ${which}\n${text.split('\n').slice(-10).join('\n')}`); } }
  rmSync(TOP, { recursive: true, force: true });
}
process.exit(code);
