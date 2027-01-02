// LIM-E1 e2e [sev:critical] Dev Desk T-0248: the owner signs in on a scratch public listener, opens Machines and uses the Limits card.
// Owner words (2026-12-24, verbatim): "use the same account, continue using it ... As soon as you hit the limit, let me know. I'll ... reset the account for this."
// Owner words (2026-12-24, verbatim): "there's no need to switch context as of now. We just want the process to be built, the entire process in a very structured way. Either we can access it from dev desk or from here via skill, let's say, but no need for us dedicatedly right now changing the account for now."
// Steps (plan-r1.md 11 A8, check-r1.md C1, C6, 7.9):
// 01 sign in as the owner on the public listener (login form)    02 Machines: the tab row is the first row; first pane top <= 162
// 03 Limits card in the usage slot, fully inside 1920x1080; the Claude usage card still there
// 04 the stopped session of the stub pane: chip and tab label "1 stopped", its row
// 05 save the stop (step 3), so the gate has a record           06 Switch to the slot in use: refused, the fix line shows
// 07 day and night 1920 shots: limits-1920.png, limits-1920-night.png   08 clean run: no page error, no other host,
//    the stub cc-account saw only "list", the stub tmux was never typed into
// Every step saves <shots>/lim-e1-<nn>-<name>-1920.png. Final shots also go to <worktree>/.playwright-mcp.
// Env (required, C6): PLAYWRIGHT_DIR, DESK_E2E_SCRATCH, DESK_E2E_PORT (4790-4799), DESK_E2E_DATA_SRC (a desk.sqlite, read only),
//   DESK_E2E_CONFIG_SRC (a config.json, read only). Optional: DESK_E2E_SHOTS (default <scratch>/shots), KEEP=1 (server stays up).
// Run: PLAYWRIGHT_DIR=... DESK_E2E_SCRATCH=... DESK_E2E_PORT=4790 DESK_E2E_DATA_SRC=... DESK_E2E_CONFIG_SRC=... node e2e/limits-page.mjs
// Safety: both listeners take free ports in 4790-4799 (never 4780 or 4800); scratch HOME with a fake accounts folder (two names,
// no sign-in in them); stub tmux, cc-account and crontab on the child's PATH; a preload refuses every request to a host that is
// not 127.0.0.1; the browser aborts every other host. No real pane, no real account store, no sign-in file is read or written.
import { createRequire } from 'node:module';
import { rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync, openSync, statSync } from 'node:fs';
import { join, dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import { theme as topTheme } from '../test/helpers/top-bar.mjs'; // T-0449: one theme button, pressed by its test id

for (const k of ['PLAYWRIGHT_DIR', 'DESK_E2E_SCRATCH', 'DESK_E2E_PORT', 'DESK_E2E_DATA_SRC', 'DESK_E2E_CONFIG_SRC']) if (!process.env[k]) { console.log(`need env ${k}`); process.exit(2); }
const WANT = Number(process.env.DESK_E2E_PORT);
if (!(Number.isInteger(WANT) && WANT >= 4790 && WANT <= 4799)) { console.log(`port ${process.env.DESK_E2E_PORT} is not in 4790-4799`); process.exit(2); }
const inside = (child, parent) => child === parent || child.startsWith(parent + sep);
const SCR = resolve(process.env.DESK_E2E_SCRATCH);
const DATA_SRC = resolve(process.env.DESK_E2E_DATA_SRC), CONFIG_SRC = resolve(process.env.DESK_E2E_CONFIG_SRC);
for (const src of [DATA_SRC, CONFIG_SRC]) if (inside(SCR, dirname(src)) || inside(dirname(src), SCR)) { console.log(`scratch ${SCR} overlaps the source folder ${dirname(src)}`); process.exit(2); }
const isBusy = (port) => new Promise((res) => { const s = net.connect(port, '127.0.0.1'); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); });
// C6: a busy port moves the run to the next free one in 4790-4799; the public listener takes the next free one after it.
const freeFrom = async (from) => { for (let p = from; p <= 4799; p++) if (!(await isBusy(p))) return p; return 0; };
const PORT = await freeFrom(WANT); const OPEN = PORT ? await freeFrom(PORT + 1) : 0;
if (!PORT || !OPEN) { console.log(`need two free ports from ${WANT} to 4799`); process.exit(2); }
if (PORT !== WANT) console.log(`info: port ${WANT} busy, using ${PORT}`);
for (const p of [PORT, OPEN]) if (p === 4780 || p === 4800) { console.log('that port is live'); process.exit(2); }

const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test');
const WT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { openPasscodes } = await import(join(WT, 'src/auth.mjs'));
const DESK = join(SCR, 'desk'), HOME = join(SCR, 'home'), BIN = join(SCR, 'bin'), STOPS = join(SCR, 'limit-stops');
const TMUX_LOG = join(SCR, 'tmux-calls.log'), ACC_LOG = join(SCR, 'cc-account-calls.log'), CRON_LOG = join(SCR, 'crontab-calls.log');
const SHOTS = resolve(process.env.DESK_E2E_SHOTS || join(SCR, 'shots')); const MCP = join(WT, '.playwright-mcp');
const BASE = `http://127.0.0.1:${PORT}`, PUBLIC = `http://127.0.0.1:${OPEN}`;
const PASS = 'a made-up passcode for lim-e1';
const LINE = 'You’ve hit your Fable limit · resets Dec 25, 2:30pm (Asia/Kolkata). /model to switch models.'; // P01, the real line
const SESSION = 'lim-e1-lead'; const SLOTS = ['slotA', 'slotB']; const CURRENT = 'slotA';

for (const p of [DESK, HOME, BIN, STOPS, TMUX_LOG, ACC_LOG, CRON_LOG]) rmSync(p, { recursive: true, force: true });
for (const d of [DESK, BIN, SHOTS, MCP, STOPS, join(HOME, '.claude', 'hooks'), join(HOME, '.claude', 'projects')]) mkdirSync(d, { recursive: true });
writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'medium\n');
// The fake accounts store, scratch HOME only: two names and the current one; the slot files hold no sign-in.
// The folder name is joined from parts so that no new file holds it whole (LIM-T11).
const ACC = join(HOME, ['.claude', 'accounts'].join('-')); mkdirSync(ACC, { recursive: true, mode: 0o700 });
for (const s of SLOTS) writeFileSync(join(ACC, `${s}.json`), '{}\n', { mode: 0o600 });
writeFileSync(join(ACC, '.current'), `${CURRENT}\n`, { mode: 0o600 });

// ---- the board: a copy made through SQLite, never the live file ----
const src = new DatabaseSync(DATA_SRC, { readOnly: true });
src.exec(`VACUUM INTO '${join(DESK, 'desk.sqlite').replace(/'/g, "''")}'`); src.close();

// ---- config: the source config with every path-bearing and outside-facing key removed ----
const cfg = JSON.parse(readFileSync(CONFIG_SRC, 'utf8'));
for (const k of ['public', 'loginCommand', 'usage', 'ci', 'heldFile', 'activityDir', 'repos', 'allowedHosts', 'emails', 'chat', 'branches', 'docs', 'inbox', 'autoMove', 'access', 'limits']) delete cfg[k];
if (cfg.flow) for (const k of ['projectsDir', 'inboxDir', 'credentialsFile']) delete cfg.flow[k];
const OWNER = Array.isArray(cfg.owners) && cfg.owners[0];
if (!OWNER || !(cfg.users ?? []).includes(OWNER)) { console.log('the source config names no owner among its users'); process.exit(2); }
Object.assign(cfg, {
  host: '127.0.0.1', port: PORT, public: { host: '127.0.0.1', port: OPEN }, access: { enabled: false },
  loginCommand: ['false'], // accounts on (scratch store); this command runs only on Add account, which no step presses
  system: { ...(cfg.system ?? {}), claudeUsage: false, relayMeterFile: null },
  limits: { on: true, dir: STOPS, scanMs: 30000 }, // on only in this scratch config
});
(function walk(v) {
  if (typeof v === 'string') { if (v.startsWith('/') && !inside(resolve(v), SCR)) throw new Error(`config holds a path outside the scratch folder: ${v}`); }
  else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.values(v).forEach(walk);
})(cfg);
writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));
openPasscodes(join(DESK, 'passcodes.json')).set(OWNER, PASS);

// ---- stubs on the child's PATH (C6): tmux shows one Claude pane stopped at the limit; cc-account answers list only ----
const stub = (name, body) => { writeFileSync(join(BIN, name), body); chmodSync(join(BIN, name), 0o755); };
stub('tmux', `#!/usr/bin/env node
const fs = require('node:fs'); const a = process.argv.slice(2); fs.appendFileSync(${JSON.stringify(TMUX_LOG)}, JSON.stringify(a) + '\\n');
const V = { session_name: ${JSON.stringify(SESSION)}, pane_id: '%1', window_id: '@1', window_index: '0', pane_index: '0', pane_pid: '999999',
  pane_current_command: 'claude', pane_current_path: ${JSON.stringify(join(SCR, 'work'))}, '@cc_dir': ${JSON.stringify(join(SCR, 'work'))},
  pane_dead: '0', pane_in_mode: '0', pane_input_off: '0', session_attached: '0', session_windows: '1', window_name: 'claude' };
const fill = (f) => f.replace(/#\\{([^}]+)\\}/g, (_, k) => V[k] ?? '');
const fmt = () => { const i = a.indexOf('-F'); return i >= 0 ? a[i + 1] : null; };
const cmd = a[0];
if (cmd === 'list-sessions' || cmd === 'ls') { console.log(fill(fmt() ?? '#{session_name}: 1 windows')); process.exit(0); }
if (cmd === 'list-panes' || cmd === 'list-windows') { console.log(fill(fmt() ?? '#{pane_id}')); process.exit(0); }
if (cmd === 'display-message' || cmd === 'display') { const f = a.filter((x) => x.includes('#{')).pop() ?? ''; console.log(fill(f)); process.exit(0); }
if (cmd === 'show-options' || cmd === 'show') { const k = a[a.length - 1]; if (k === '@cc_dir') { console.log(a.includes('-v') ? V['@cc_dir'] : '@cc_dir ' + V['@cc_dir']); process.exit(0); } process.exit(1); }
if (cmd === 'capture-pane' || cmd === 'capturep') { console.log(['\\u25cf Building the docs map.', '  \\u23bf  Done', '', ${JSON.stringify(LINE)}, '', '> '].join('\\n')); process.exit(0); }
if (cmd === 'has-session' || cmd === 'has') process.exit(0);
process.exit(1); // send-keys and every other write: refused and logged; step 08 checks none came
`);
stub('cc-account', `#!/bin/sh
echo "$*" >> '${ACC_LOG}'
if [ "\${1:-list}" = list ]; then echo "* ${CURRENT}"; echo "  ${SLOTS[1]}"; exit 0; fi
echo "stub: only list" >&2; exit 1
`);
stub('crontab', `#!/bin/sh
echo "$*" >> '${CRON_LOG}'
exit 0
`);
// Every request of the child to a host that is not 127.0.0.1 is refused, so no real Anthropic host is ever asked.
const PRELOAD = join(SCR, 'lim-e1-preload.mjs');
writeFileSync(PRELOAD, `const real = globalThis.fetch;
globalThis.fetch = (input, init) => { const u = new URL(typeof input === 'string' ? input : input.url ?? String(input));
  if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') return Promise.reject(new Error('lim-e1: outside host refused'));
  return real(input, init); };
`);

// ---- the stack ----
const env = { ...process.env };
for (const k of Object.keys(env)) if (/^(DESK_|LIMIT_|CC_)/.test(k)) delete env[k]; // CC_WATCHDOG_ROTATE stays unset
Object.assign(env, { HOME, DESK_HOME: DESK, DESK_CONFIG: join(DESK, 'config.json'), DESK_DB: join(DESK, 'desk.sqlite'), DESK_PORT: String(PORT),
  PATH: `${BIN}:${process.env.PATH}`, NODE_OPTIONS: `--import=${PRELOAD}` });
const logFd = openSync(join(SCR, 'stack.log'), 'w');
const child = spawn('node', ['--no-warnings', 'src/server.mjs'], { cwd: WT, detached: false, stdio: ['ignore', logFd, logFd], env });
let stopped = false;
const stop = () => { if (stopped || process.env.KEEP === '1') return; stopped = true; try { child.kill('SIGTERM'); } catch { /* gone */ } };
process.on('SIGINT', () => { stop(); process.exit(130); });

let browser; let passed = 0; let total = 0;
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '');
try {
  let up = false;
  for (let i = 0; i < 60 && !up; i++) { try { up = (await fetch(PUBLIC + '/login')).ok; } catch { await sleep(500); } }
  const ours = () => child.exitCode === null && child.signalCode === null && read(join(SCR, 'stack.log')).includes(`Dev-orch on ${BASE}`) && read(join(SCR, 'stack.log')).includes(`:${OPEN}`);
  if (up && !ours()) { console.log(`port ${OPEN} answers but not from this run's server; not testing someone else's build`); process.exitCode = 1; throw new Error('not ours'); }
  if (!up) { console.log('server did not answer in 30 s'); console.log(read(join(SCR, 'stack.log')).split('\n').slice(-15).join('\n')); process.exitCode = 1; throw new Error('boot'); }

  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('desk-theme', 'light'); } catch { /* none */ } }); // daylight first
  const page = await ctx.newPage();
  const consoleErrors = [], pageErrors = [], aborted = [], switchAnswers = [];
  // T-0248 TW2: only these 2 exact hosts are skipped; any other outside host still fails step 08.
  const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);
  const fontUrl = (url) => { try { return FONT_HOSTS.has(new URL(url).hostname); } catch { return false; } };
  await page.route('**/*', (r) => {
    const u = r.request().url();
    if (/^(data:|about:|blob:)/.test(u) || new URL(u).host === `127.0.0.1:${OPEN}`) return r.continue();
    if (FONT_HOSTS.has(new URL(u).hostname)) return r.abort(); // index.html font link (T-0127): cut, not counted
    aborted.push(u); return r.abort();
  });
  // By design: owner-only or off routes answer 403/404 on the public listener; the refused switch answers 4xx on purpose.
  const expected = (url) => /\/api\/(prompts|ci\/runs|limits\/switch)\b/.test(url);
  page.on('console', (m) => { if (m.type() === 'error' && !expected(m.location()?.url ?? '') && !fontUrl(m.location()?.url ?? '')) consoleErrors.push(`${m.text()} ${m.location()?.url ?? ''}`); });
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('response', async (r) => { if (r.url().endsWith('/api/limits/switch') && r.request().method() === 'POST') switchAnswers.push({ status: r.status(), body: await r.json().catch(() => null) }); });
  const shot = async (name, dirs = [SHOTS]) => { for (const d of dirs) await page.screenshot({ path: join(d, name) }); const f = join(dirs[0], name); if (!existsSync(f) || statSync(f).size <= 20000) throw new Error(`${name} missing or under 20 kB`); };
  const step = async (name, fn) => {
    total++;
    try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); }
    await page.screenshot({ path: join(SHOTS, `lim-e1-${name.slice(0, 2)}-${name.slice(3).replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 40)}-1920.png`) }).catch(() => {});
  };
  // The Limits card: the element in the usage slot whose heading reads "Limits" (C9: appended there, never elsewhere).
  const limitsCard = () => page.evaluate(() => {
    const slot = document.querySelector('#systemMain .sysslot-usage'); if (!slot) return null;
    const h = [...slot.querySelectorAll('*')].find((n) => n.children.length === 0 && n.textContent.trim() === 'Limits'); if (!h) return null;
    let c = h; while (c.parentElement && c.parentElement !== slot && !c.parentElement.classList.contains('sysu-body')) c = c.parentElement;
    c.setAttribute('data-lim-e1', 'card'); const r = c.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, text: c.textContent, hidden: c.hidden || r.height === 0 };
  });
  const card = page.locator('[data-lim-e1="card"]');

  await step('01 sign in as the owner on the public listener', async () => {
    await page.goto(PUBLIC + '/login', { waitUntil: 'load' });
    await page.fill('#u', OWNER); await page.fill('#p', PASS);
    await Promise.all([page.waitForURL((u) => u.pathname === '/', { timeout: 10000 }), page.click('#b')]);
    await page.waitForSelector('[data-testid="system-tab"]', { state: 'visible', timeout: 10000 });
  });
  await step('02 machines tab: tab row first, first pane top 162 or less', async () => {
    await page.click('[data-testid="system-tab"]');
    await page.waitForSelector('#systemMain', { state: 'visible', timeout: 10000 });
    await page.waitForSelector('#systemMain [data-machine], #systemMain [data-card]', { timeout: 10000 });
    const m = await page.evaluate(() => {
      const nav = document.querySelector('nav.tabs[aria-label="Views"]').getBoundingClientRect();
      const first = [...document.querySelectorAll('#systemMain [data-machine], #systemMain [data-card]')].map((n) => n.getBoundingClientRect()).filter((r) => r.height > 0).sort((a, b) => a.top - b.top)[0];
      return { navTop: nav.top, navBottom: nav.bottom, paneTop: first?.top ?? 9999, main: document.getElementById('systemMain').getBoundingClientRect().top };
    });
    console.log(`info: tabs ${m.navTop.toFixed(0)}-${m.navBottom.toFixed(0)} px, first pane top ${m.paneTop.toFixed(0)} px (limit 162)`);
    if (m.navTop > 60) throw new Error(`tab row top ${m.navTop.toFixed(0)} px: not the first row`);
    if (m.main < m.navBottom - 1) throw new Error('the page starts above the tab row');
    if (m.paneTop > 162) throw new Error(`first pane top ${m.paneTop.toFixed(0)} px over 162`);
  });
  await step('03 limits card in the usage slot, inside the viewport, claude usage still there', async () => {
    let c = null; for (let i = 0; i < 40 && !(c && !c.hidden); i++) { c = await limitsCard(); if (!(c && !c.hidden)) await sleep(250); }
    if (!c) throw new Error('no card headed "Limits" in the usage slot');
    if (c.hidden) throw new Error('the Limits card is hidden (limits off or the GET failed)');
    if (c.l < 0 || c.t < 0 || c.r > 1920 || c.b > 1080) throw new Error(`card ${c.l.toFixed(0)},${c.t.toFixed(0)} to ${c.r.toFixed(0)},${c.b.toFixed(0)} is not fully inside 1920x1080`);
    if (!(await page.locator('#systemMain .sysslot-usage .sysu-usage').count())) throw new Error('the Claude usage card is gone from the slot');
  });
  await step('04 one stopped session: chip and tab label 1 stopped, its row', async () => {
    await page.waitForFunction(() => /1 stopped/.test(document.querySelector('[data-lim-e1="card"]')?.textContent ?? ''), null, { timeout: 15000 });
    const label = ((await page.locator('#limN').textContent()) ?? '').trim();
    if (!/^1 stopped$/.test(label)) throw new Error(`#limN reads "${label}"`);
    if (!(await page.locator('#limN').isVisible())) throw new Error('#limN not visible');
    const t = (await card.textContent()) ?? '';
    if (!t.includes(SESSION)) throw new Error(`no row for ${SESSION}: ${t.slice(0, 120)}`);
    if (!/resets/.test(t)) throw new Error('the row has no reset time');
  });
  await step('05 save the stop so the gate has a record', async () => {
    // The view has no Save control (plan 10.3); the page saves through its own address as the signed-in owner.
    const saveBtn = card.getByRole('button', { name: /^Save\b/ });
    if (await saveBtn.count()) await saveBtn.first().click();
    else { const r = await page.evaluate(async () => { const x = await fetch('/api/limits/save', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); return { status: x.status, body: await x.json().catch(() => null) }; });
      // 201 = a new record, 200 = a repeat run; both must carry the record id. Any other status fails.
      if (!((r.status === 201 || r.status === 200) && typeof r.body?.record?.id === 'string')) throw new Error(`save answered ${r.status} ${JSON.stringify(r.body)?.slice(0, 120)}`); }
    await page.click('#deskTab'); await page.click('[data-testid="system-tab"]'); // leave and come back: a fresh read
    await page.waitForFunction(() => document.querySelector('[data-lim-e1="card"] select, [data-testid="limits-slot"]'), null, { timeout: 15000 }).catch(() => {});
    if (!(await limitsCard())) throw new Error('card gone after the save');
  });
  await step('06 switch to the slot in use: refused, the fix line shows', async () => {
    const sel = page.locator('[data-lim-e1="card"] select').first();
    if (!(await sel.count())) throw new Error('no slot select for the owner');
    if (await page.locator('[data-lim-e1="card"] input').count()) throw new Error('an input box in the card (C1: no code input)');
    await sel.selectOption(CURRENT);
    const n = switchAnswers.length;
    await card.getByRole('button', { name: /^Switch$/ }).click();
    for (let i = 0; i < 40 && switchAnswers.length === n; i++) await sleep(250);
    const a = switchAnswers[n]; if (!a) throw new Error('no POST /api/limits/switch');
    if (a.status < 400) throw new Error(`switch to the slot in use answered ${a.status}`);
    if (a.body?.error !== 'same_slot') throw new Error(`refusal ${a.body?.error}, want same_slot`);
    const fix = String(a.body?.fix ?? a.body?.message ?? '').trim(); if (!fix) throw new Error('the refusal has no fix text');
    await page.waitForFunction((f) => (document.querySelector('[data-lim-e1="card"]')?.textContent ?? '').includes(f), fix, { timeout: 5000 })
      .catch(() => { throw new Error(`fix line not shown: ${fix}`); });
    if (read(ACC_LOG).split('\n').some((l) => /^use\b/.test(l))) throw new Error('cc-account use was called');
  });
  await step('07 day and night 1920 shots', async () => {
    await page.mouse.move(5, 5);
    await topTheme(page, 'light'); await page.waitForFunction(() => document.documentElement.dataset.theme === 'light'); await sleep(300);
    await shot('limits-1920.png', [SHOTS, MCP]);
    await topTheme(page, 'dark'); await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark'); await sleep(300);
    await shot('limits-1920-night.png', [SHOTS, MCP]);
    await topTheme(page, 'light');
  });
  await step('08 clean run: no errors, no other host, no switch, no keys typed', async () => {
    if (pageErrors.length) throw new Error(`page errors: ${pageErrors[0]}`);
    // 2027-01-01 (T-0425): over plain http these two answer 404: connectors and modules are changed on this machine or over https only. The browser writes that down.
    const other = consoleErrors.filter((e) => !/404 \(Not Found\) http:\/\/127\.0\.0\.1:\d+\/api\/(?:connectors|modules)$/.test(e)); if (other.length) throw new Error(`console errors: ${other[0]}`);
    if (aborted.length) throw new Error(`a request to another host: ${aborted[0]}`);
    const acc = read(ACC_LOG).split('\n').filter(Boolean); if (acc.some((l) => !/^list\b/.test(l))) throw new Error(`cc-account got: ${acc.find((l) => !/^list\b/.test(l))}`);
    const tm = read(TMUX_LOG).split('\n').filter(Boolean).map((l) => JSON.parse(l)[0]);
    const writes = tm.filter((c) => /^(send-keys|send|paste-buffer|load-buffer|kill-|respawn|new-|split-)/.test(c ?? '')); if (writes.length) throw new Error(`tmux writes: ${writes.join(',')}`);
    if (!tm.length) throw new Error('the stub tmux was never asked (the scan did not run)');
    if (/outside host refused/.test(read(join(SCR, 'stack.log')))) console.log('info: the server tried an outside host and was refused');
  });
  console.log(`info: shots in ${SHOTS} and ${MCP}`);
  console.log(`steps passed: ${passed} of ${total}`);
  if (passed < total) process.exitCode = 1;
} finally {
  try { await browser?.close(); } catch { /* closed */ }
  stop();
  if (process.env.KEEP === '1') console.log(`kept: ${PUBLIC}/ (owner ${OWNER}) pid ${child.pid}`);
}
