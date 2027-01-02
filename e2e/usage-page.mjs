// USG-T1 e2e [sev:high] Dev Desk T-0117: Trial usage tab at 1920 on a copied board, fixture usage, no network.
// Owner words (T-0117, verbatim): "Can we build a dashboard, a simple dashboard that just gives us an understanding of how many times Alex have logged in, how many times Raymond have logged in? ... actions they have taken ... number of clicks or number of records created, number of records viewed ... a very simple way to know if someone is actually using our product ... refresh rate ... 30 minutes, an hour, and it should be a manual refresh option ... on dev desk itself. As another tab in dev desk, and the existing tab need to be shorter ... broad tab on the left side and a broad tab on the right side ... very sleek."
// Env (required): PLAYWRIGHT_DIR, DESK_E2E_SCRATCH, DESK_E2E_PORT (4790-4799), DESK_E2E_DATA_SRC (a desk.sqlite, read only), DESK_E2E_CONFIG_SRC (a config.json, read only).
// Env (optional): DESK_E2E_SHOTS (default <scratch>/shots), DESK_E2E_NO_USAGE=1 (red-first: no stub, no DESK_USAGE_ENV), KEEP=1 (leave the server up).
// Run: PLAYWRIGHT_DIR=... DESK_E2E_SCRATCH=... DESK_E2E_PORT=4790 DESK_E2E_DATA_SRC=... DESK_E2E_CONFIG_SRC=... node e2e/usage-page.mjs
// The usage rows come through the real boot path: a stub `docker` on the child's PATH prints a fixture; src is not changed.
import { createRequire } from 'node:module';
import { rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync, openSync, statSync } from 'node:fs';
import { join, dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';

for (const k of ['PLAYWRIGHT_DIR', 'DESK_E2E_SCRATCH', 'DESK_E2E_PORT', 'DESK_E2E_DATA_SRC', 'DESK_E2E_CONFIG_SRC']) if (!process.env[k]) { console.log(`need env ${k}`); process.exit(2); }
const WANT = Number(process.env.DESK_E2E_PORT);
if (!(Number.isInteger(WANT) && WANT >= 4790 && WANT <= 4799)) { console.log(`port ${process.env.DESK_E2E_PORT} is not in 4790-4799`); process.exit(2); }
const inside = (child, parent) => child === parent || child.startsWith(parent + sep);
const SCR = resolve(process.env.DESK_E2E_SCRATCH);
const DATA_SRC = resolve(process.env.DESK_E2E_DATA_SRC), CONFIG_SRC = resolve(process.env.DESK_E2E_CONFIG_SRC);
for (const src of [DATA_SRC, CONFIG_SRC]) if (inside(SCR, dirname(src)) || inside(dirname(src), SCR)) { console.log(`scratch ${SCR} overlaps the source folder ${dirname(src)}`); process.exit(2); }
const isBusy = (port) => new Promise((res) => { const s = net.connect(port, '127.0.0.1'); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); });
// Δ 2026-12-15 (T-0124 F2): a busy port moves the run to the next free one in 4790-4799; none free fails loudly.
let PORT = 0;
for (let p = WANT; p <= 4799 && !PORT; p++) if (!(await isBusy(p))) PORT = p;
if (!PORT) { console.log(`no free port from ${WANT} to 4799`); process.exit(2); }
if (PORT !== WANT) console.log(`info: port ${WANT} busy, using ${PORT}`);

const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test');
const WT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NO_USAGE = process.env.DESK_E2E_NO_USAGE === '1';
const DESK = join(SCR, 'desk'), HOME = join(SCR, 'home'), BIN = join(SCR, 'bin'), CALLS = join(SCR, 'docker-calls.log');
const SHOTS = resolve(process.env.DESK_E2E_SHOTS || join(SCR, 'shots'));
const BASE = `http://127.0.0.1:${PORT}`;
const USAGE_ENV = join(SCR, 'usage.env');

for (const p of [DESK, HOME, BIN, CALLS]) rmSync(p, { recursive: true, force: true });
mkdirSync(DESK, { recursive: true }); mkdirSync(BIN, { recursive: true }); mkdirSync(SHOTS, { recursive: true });
mkdirSync(join(HOME, '.claude', 'hooks'), { recursive: true });
writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'medium\n');

// ---- the board: a copy made through SQLite, never the live file ----
const src = new DatabaseSync(DATA_SRC, { readOnly: true });
src.exec(`VACUUM INTO '${join(DESK, 'desk.sqlite').replace(/'/g, "''")}'`); src.close();

// ---- config: the source config with every path-bearing key removed ----
const cfg = JSON.parse(readFileSync(CONFIG_SRC, 'utf8'));
for (const k of ['public', 'loginCommand', 'usage', 'ci', 'heldFile', 'activityDir', 'repos', 'allowedHosts']) delete cfg[k];
if (cfg.flow) for (const k of ['projectsDir', 'inboxDir', 'credentialsFile']) delete cfg.flow[k];
cfg.usage = { refreshMinutes: 180 }; // the owner's 3 h ruling (12-10), so the shot shows it; no paths in it
cfg.host = '127.0.0.1'; cfg.port = PORT;
(function walk(v) {
  if (typeof v === 'string') { if (v.startsWith('/') && !inside(resolve(v), SCR)) throw new Error(`config holds a path outside the scratch folder: ${v}`); }
  else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.values(v).forEach(walk);
})(cfg);
writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));

// ---- fixture usage: a stub docker prints it ----
const ist = (offset) => new Date(Date.now() + 330 * 60000 + offset * 86400000).toISOString().slice(0, 10);
const days = (f) => [6, 5, 4, 3, 2, 1, 0].map((n, i) => ({ day: ist(-n), ...f(i) }));
const mins = (m) => new Date(Date.now() - m * 60000).toISOString();
const fixture = [
  { orgId: 'org-e2e-used', company: 'ZZ e2e Used', emails: ['alex@x.test'], endsAt: mins(-60 * 24 * 5), people: 1, signIns: 4, lastSignIn: mins(6), internal: 7, failed: 2, created: 3, edited: 5, viewed: 12, lastActivity: mins(3),
    daily: days((i) => ({ signIns: i === 6 ? 4 : i % 2, actions: i === 6 ? 8 : i % 3, views: i === 6 ? 12 : i })) },
  { orgId: 'org-e2e-unused', company: null, emails: [], endsAt: null, people: 0, signIns: 0, lastSignIn: null, internal: 0, failed: 0, created: 0, edited: 0, viewed: 0, lastActivity: null,
    daily: days(() => ({ signIns: 0, actions: 0, views: 0 })) },
];
writeFileSync(join(SCR, 'usage.json'), JSON.stringify(fixture) + '\n');
writeFileSync(USAGE_ENV, '');
writeFileSync(join(BIN, 'docker'), `#!/bin/sh\n{ echo "$*"; cat; } >> '${CALLS}'\ncat '${join(SCR, 'usage.json')}'\n`);
chmodSync(join(BIN, 'docker'), 0o755);

// ---- the stack ----
const env = { ...process.env };
for (const k of ['DESK_HOME', 'DESK_CONFIG', 'DESK_DB', 'DESK_PORT', 'DESK_USAGE_ENV']) delete env[k];
Object.assign(env, { HOME, DESK_HOME: DESK, DESK_CONFIG: join(DESK, 'config.json'), DESK_DB: join(DESK, 'desk.sqlite'), DESK_PORT: String(PORT) });
if (!NO_USAGE) { env.DESK_USAGE_ENV = USAGE_ENV; env.PATH = `${BIN}:${process.env.PATH}`; }
const logFd = openSync(join(SCR, 'stack.log'), 'w');
const child = spawn('node', ['--no-warnings', 'src/server.mjs'], { cwd: WT, detached: false, stdio: ['ignore', logFd, logFd], env });
let stopped = false;
const stop = () => { if (stopped || process.env.KEEP === '1') return; stopped = true; try { child.kill('SIGTERM'); } catch { /* gone */ } };
process.on('SIGINT', () => { stop(); process.exit(130); });

let browser; let passed = 0;
try {
  let up = false;
  for (let i = 0; i < 40 && !up; i++) { try { up = (await fetch(BASE + '/')).ok; } catch { await sleep(500); } }
  // Δ 2026-12-15 (T-0124 F2): the answer must come from OUR child: alive, and its own log says it listens here.
  const ours = () => child.exitCode === null && child.signalCode === null && readFileSync(join(SCR, 'stack.log'), 'utf8').includes(`Dev-orch on ${BASE}`);
  if (up && !ours()) { console.log(`port ${PORT} answers but not from this run's server (child exited or never logged its listen); not testing someone else's build`); process.exitCode = 1; throw new Error('not ours'); }
  if (!up) { console.log('server did not answer in 20 s'); try { console.log(readFileSync(join(SCR, 'stack.log'), 'utf8').split('\n').slice(-15).join('\n')); } catch { /* none */ } process.exitCode = 1; throw new Error('boot'); }

  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await ctx.newPage();
  const consoleErrors = [], pageErrors = [], aborted = [];
  // T-0248 r4 (owner-lead decision): the page links Google fonts on purpose (T-0127) and QServer has no internet,
  // so the check does not count an outside font miss; the page stays. Only these 2 exact hosts (same rule as limits-page.mjs).
  const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);
  const fontUrl = (url) => { try { return FONT_HOSTS.has(new URL(url).hostname); } catch { return false; } };
  await page.route('**/*', (r) => {
    const u = r.request().url();
    if (/^(data:|about:|blob:)/.test(u) || new URL(u).host === `127.0.0.1:${PORT}`) return r.continue();
    if (fontUrl(u)) return r.abort(); // cut, not counted
    aborted.push(u); return r.abort();
  });
  page.on('console', (m) => { if (m.type() === 'error' && !fontUrl(m.location()?.url ?? '') && !(m.location()?.url === `${BASE}/api/ci/runs` && /^Failed to load resource.*404/.test(m.text()))) consoleErrors.push(`${m.text()} ${m.location()?.url ?? ''}`); });
  page.on('pageerror', (e) => pageErrors.push(e.message));
  const who = (cfg.users ?? [])[0]; // the page boots as the remembered user, as a returning owner would
  if (who) await page.addInitScript((u) => { try { localStorage.setItem('desk-user', u); } catch { /* none */ } }, who);
  await page.goto(BASE + '/', { waitUntil: 'load' });
  await page.waitForSelector('#me option', { state: 'attached' });
  // Δ 2027-01-02 (T-0449 slice 2): the example desk has one person, so no "I am" picker: the page boots as the remembered user above and there is nothing to select
  const calls = () => (existsSync(CALLS) ? readFileSync(CALLS, 'utf8') : '');
  const callCount = () => (calls().match(/begin transaction read only/g) || []).length;
  const step = async (name, fn) => { try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); } };

  await step('01 open the tab', async () => {
    await page.click('[data-testid="usage-tab"]');
    await page.waitForSelector('#usageMain', { state: 'visible', timeout: 5000 });
    if (await page.locator('#cards').isVisible()) throw new Error('#cards still visible');
    if (await page.locator('#tabs').isVisible()) throw new Error('#tabs still visible');
    const sel = await page.getAttribute('#usageTab', 'aria-selected'); if (sel !== 'true') throw new Error(`aria-selected ${sel}`);
  });
  await step('02 cards', async () => {
    await page.waitForSelector('#usageMain [data-org]', { timeout: 8000 }).catch(async () => { throw new Error(`0 cards: ${((await page.locator('#usageMain').textContent()) || '').trim().slice(0, 80)}`); });
    const orgs = await page.locator('#usageMain [data-org]').evaluateAll((a) => a.map((x) => x.dataset.org));
    if (orgs.join() !== 'org-e2e-used,org-e2e-unused') throw new Error(`cards: ${orgs.join() || 'none'}`);
    const c1 = page.locator('[data-org="org-e2e-used"]'), c2 = page.locator('[data-org="org-e2e-unused"]');
    const stat = async (k) => (await c1.locator(`[data-stat="${k}"]`).textContent()).trim();
    if (!(await stat('signIns')).startsWith('4')) throw new Error(`signIns ${await stat('signIns')}`);
    if (!(await stat('signIns')).includes('7 by our tests, not counted')) throw new Error('internal sub-text missing');
    for (const [k, v] of [['failed', '2'], ['created', '3'], ['edited', '5'], ['viewed', '12']]) if (!(await stat(k)).startsWith(v)) throw new Error(`${k} ${await stat(k)}`);
    if (!(await stat('clicks')).startsWith('not tracked')) throw new Error(`clicks ${await stat('clicks')}`);
    if (!(await c1.locator('.uverdict').textContent()).startsWith('In use')) throw new Error('verdict 1');
    if ((await c2.locator('.uverdict').textContent()).trim() !== 'Not used yet') throw new Error('verdict 2');
    if (!(await c2.locator('.uorg').textContent()).includes('org-e2e-unused')) throw new Error('card 2 heading');
  });
  await step('03 bars', async () => {
    const c1 = page.locator('[data-org="org-e2e-used"]');
    const cols = await c1.locator('[data-day]').evaluateAll((a) => a.map((x) => x.dataset.day));
    if (cols.length !== 7) throw new Error(`${cols.length} day bars`);
    if (cols[6] !== ist(0)) throw new Error(`last day ${cols[6]}, want ${ist(0)}`);
    const hs = await c1.locator('[data-day] .ustack').evaluateAll((a) => a.map((x) => [...x.children].reduce((t, c) => t + c.getBoundingClientRect().height, 0)));
    if (hs[6] !== Math.max(...hs) || hs.filter((h) => h === hs[6]).length > 1) throw new Error(`newest bar not the tallest: ${hs.map((h) => h.toFixed(0))}`);
  });
  await step('04 refresh', async () => {
    const btn = page.locator('.urefresh').first();
    if ((await btn.textContent()).trim() !== 'Refresh') throw new Error('button text');
    if (!(await page.locator('#usageMain').textContent()).includes('Auto refresh every 3 hours')) throw new Error('auto refresh text is not the 3 hours ruling');
    const before = callCount();
    const [resp] = await Promise.all([page.waitForResponse((r) => r.url().endsWith('/api/usage/refresh') && r.request().method() === 'POST', { timeout: 15000 }), btn.click()]);
    if (resp.status() !== 200) throw new Error(`refresh status ${resp.status()}`);
    await page.waitForFunction(() => document.querySelector('#usageMain')?.textContent.includes('Last read'), null, { timeout: 8000 });
    const grew = callCount() - before; if (grew !== 1) throw new Error(`docker calls grew by ${grew}, want 1`);
  });
  await step('05 layout 1920', async () => {
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, top: document.querySelector('.ucard').getBoundingClientRect().top, gw: document.querySelector('.ugrid').getBoundingClientRect().width }));
    console.log(`info: scrollWidth ${m.sw}, first card top ${m.top.toFixed(0)} px (limit 162), grid ${m.gw.toFixed(0)} px (${(m.gw / 19.2).toFixed(1)}%)`);
    if (m.sw > 1920) throw new Error(`scrollWidth ${m.sw}`);
    if (m.top > 162) throw new Error(`first card top ${m.top.toFixed(0)} px over 162`);
    if (m.gw < 0.7 * 1920) throw new Error(`grid ${m.gw.toFixed(0)} px under 70%`);
  });
  await step('06 screenshot', async () => {
    const f = join(SHOTS, 'usage-1920.png'); await page.screenshot({ path: f });
    if (!existsSync(f) || statSync(f).size <= 20000) throw new Error('png missing or under 20 kB');
  });
  await step('07 clean run', async () => {
    if (consoleErrors.length) throw new Error(`console errors: ${consoleErrors[0]}`);
    if (pageErrors.length) throw new Error(`page errors: ${pageErrors[0]}`);
    if (aborted.length) throw new Error(`aborted requests: ${aborted[0]}`);
    const log = calls(); if (!log.includes('begin transaction read only')) throw new Error('no docker call logged');
    const lines = log.split('\n').filter((l) => l.includes('--env-file'));
    if (!lines.length || lines.some((l) => !l.includes(`--env-file ${USAGE_ENV}`))) throw new Error('a docker call lacks the scratch --env-file');
  });
  const xs = await page.evaluate(() => Object.fromEntries(['#usageTab', '.spacer', '#newBtn'].map((s) => [s, Math.round(document.querySelector(s)?.getBoundingClientRect().x ?? -1)])));
  console.log(`info: x of #usageTab ${xs['#usageTab']}, .spacer ${xs['.spacer']}, #newBtn ${xs['#newBtn']}`);
  console.log(`steps passed: ${passed} of 7`);
  if (passed < 7) process.exitCode = 1;
} finally {
  try { await browser?.close(); } catch { /* closed */ }
  stop();
  if (process.env.KEEP === '1') console.log(`kept: ${BASE}/ pid ${child.pid}`);
}
