// SYS-T11 e2e [sev:high] Dev Desk T-0158: the Machines page at 1920x1080 on a scratch stack (own HOME and desk folder).
// Delta 2026-12-29 (T-0324, class b): addresses are paths, so step 01 reads /machines at the end of the address, not #machines. What it checks is unchanged.
// Owner words (2026-12-21, verbatim): "dev desk upgrade for mac , qserver status like htop , btop , pending"
// Owner words (2026-12-21, verbatim): "refresh rate should be 10s only when someone is watching the page also disaply current accpunt usage (claude)and details what has consume max token ,every 10s"
// SYS-T11 s1 #machines opens the tab; label "Machines 2"; two panes side by side; core bars; first pane top <= 162.
// SYS-T11 s2 Pending strip count; usage and token slots filled; each table shows at least 8 rows.
// SYS-T11 s3 no page scroll: slot row bottom <= 1080, document scrollHeight <= 1080, #systemMain scrollHeight <= clientHeight.
// SYS-T11 s4 the page asks again about every 10 s while watched (video of the timed step).
// SYS-T11 s5 no console error; no request to the Anthropic host; usage stub on 127.0.0.1 only.
// SYS-T11 s6 shots machines-1920.png (night) and machines-1920-day.png; one shot per step.
// Δ 2026-12-22 (T-0171, owner: "use public ip only for qserver information transmission, make this as a service on mac to check and send at lower
// frequency lets say 1 min with manual refresh option on dev desk, also make the qserver and mac system information 50% smaller in height and
// 30% by width to accommodate account usage information to the right"). Steps 01 to 09 = SYS-T11 (05 and 06 re-pinned); steps 10 to 15 = SYS-T16:
// SYS-T16 s7 (step 10) each pane width <= 0.70 x BASE_W and height <= 0.50 x BASE_H; panes on one row, on the left; usage card on the right; top <= 162.
// SYS-T16 s8 (step 11) document and #systemMain do not scroll; each process wrap scrolls by itself; 4+ rows seen.
// SYS-T16 s9 (step 12) usage card: each account label, 5 h %, Week %, a reset time.
// SYS-T16 s10 (step 13) Refresh on QServer: one POST /api/system/refresh; "updated N s ago" with N <= 3 after.
// SYS-T16 s11 (step 14) Refresh on Mac: refresh-mac stamp in the scratch inbox; "waiting for Mac" (shot); a mac.json with no system block does not end
//   the wait; the test (playing the Mac) writes mac.sys; the wait ends; "updated N s ago" with N <= 5.
// SYS-T16 s12 (step 15) shots system-1920.png (night, the handoff shot) and system-1920-day.png; no console error; no Anthropic request.
// Δ 2026-12-22 (T-0171 join with T-0218): s13 to s17 (steps 16 to 20): nothing saved; Refresh inside a head that moves the card; the first drag and the
//            narrowest head; Reset layout; Refresh by keyboard and three machines. Shots t0171-<name>-<width>.png, the 1920 ones also in <worktree>/.playwright-mcp.
// Run by hand by the lead, only under load 18: node e2e/machines-page.mjs
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder), DESK_E2E_PORT (free port), DESK_E2E_SHOTS (folder for the screenshots).
// Never reads or writes the real ~/.claude (scratch HOME, fake credentials "e2e-fake"), never touches a live port. Kills the server it started in a finally block. Exit 1 on any failed step.
import { createRequire } from 'node:module';
import { rmSync, mkdirSync, writeFileSync, readFileSync, openSync, utimesSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { resetLayout } from '../test/helpers/top-bar.mjs'; // T-0449
import { theme as topTheme } from '../test/helpers/top-bar.mjs'; // T-0449: one theme button, pressed by its test id

for (const k of ['PLAYWRIGHT_DIR', 'DESK_E2E_SCRATCH', 'DESK_E2E_PORT', 'DESK_E2E_SHOTS']) if (!process.env[k]) { console.log(`need env ${k}`); process.exit(2); }
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test');
const WT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { openStore } = await import(join(WT, 'src/store.mjs'));
const SCR = process.env.DESK_E2E_SCRATCH, PORT = Number(process.env.DESK_E2E_PORT), SHOTS = process.env.DESK_E2E_SHOTS;
const HOME = join(SCR, 'home'), DESK = join(SCR, 'desk'), INBOX = join(DESK, 'inbox');
const BASE = `http://127.0.0.1:${PORT}`;
const CORES = os.cpus().length;
const GB = 2 ** 30;
// Δ 2026-12-22 (T-0171): the QServer pane (section.sysm[data-machine]) as the owner saw it before T-0171: origin/main f84e29c, measured
// 2026-12-22 at 1920x1080 by scratch/devdesk-sys-1221/baseline.mjs (procN 25, a mac.json with a system block). Owner: 50% height, 30% less width.
// Measured: QServer 936 x 928 px, top 56 (24 cores, 25 rows); Mac 936 x 816. Limits: width <= 655.2, height <= 464.
const BASE_W = 936, BASE_H = 928;

const busy = await new Promise((res) => { const s = net.connect(PORT, '127.0.0.1'); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); });
if (busy) { console.log(`port ${PORT} is busy`); process.exit(2); }

// The usage stub: the scratch config leaves system.usageUrl out, so the desk uses its built-in default (config.example.json),
// which claude-usage-read.mjs usageTarget requires to be on the Anthropic host. The child loads a preload (NODE_OPTIONS
// --import) that sends an Anthropic-host request for path /api/oauth/usage to this 127.0.0.1 stub and refuses every other
// Anthropic-host request. Scratch HOME holds a fake token "e2e-fake" with a future expiry; nothing leaves 127.0.0.1.
let stubHits = 0;
const stub = http.createServer((req, res) => {
  stubHits++; const in5h = new Date(Date.now() + 2 * 3600_000).toISOString(); const in3d = new Date(Date.now() + 3 * 86400_000).toISOString();
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ five_hour: { utilization: 42, resets_at: in5h }, seven_day: { utilization: 93, resets_at: in3d } }));
});
await new Promise((r) => stub.listen(0, '127.0.0.1', r));
const STUB_URL = `http://127.0.0.1:${stub.address().port}/api/oauth/usage`;
if (new URL(STUB_URL).hostname !== '127.0.0.1') { console.log('usage stub is not on 127.0.0.1'); process.exit(2); }

rmSync(DESK, { recursive: true, force: true }); rmSync(HOME, { recursive: true, force: true });
mkdirSync(join(HOME, '.claude', 'hooks'), { recursive: true }); mkdirSync(join(HOME, '.claude', 'projects'), { recursive: true });
mkdirSync(INBOX, { recursive: true }); mkdirSync(SHOTS, { recursive: true }); mkdirSync(join(WT, '.playwright-mcp'), { recursive: true });
writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'medium\n');
// Δ 2026-12-21 (T-0158 rework r1): fake sign-in (future expiry) so the usage card shows 42% / 93%, and the fetch preload.
writeFileSync(join(HOME, '.claude', '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: 'e2e-fake', expiresAt: Date.now() + 3600_000 } }), { mode: 0o600 });
const PRELOAD = join(SCR, 'usage-stub-preload.mjs');
writeFileSync(PRELOAD, `const real = globalThis.fetch; const STUB = ${JSON.stringify(STUB_URL)};
globalThis.fetch = (input, init) => { const u = new URL(typeof input === 'string' ? input : input.url ?? String(input));
  const anth = /(^|\\.)anthropic\\.com$/.test(u.hostname);
  if (anth && u.pathname === '/api/oauth/usage') return real(STUB, init);
  if (anth) return Promise.reject(new Error('e2e: Anthropic host refused'));
  return real(input, init); };
`);
// Transcripts for Top token use: session a has replies in the last 5 h, session b only 2 days ago (7 d window).
const PROJ = join(HOME, '.claude', 'projects', '-e2e-repo'); mkdirSync(PROJ, { recursive: true });
const reply = (id, model, at, n) => JSON.stringify({ timestamp: new Date(at).toISOString(), cwd: '/e2e/repo', gitBranch: 'feature/e2e',
  message: { id, model, usage: { input_tokens: n, output_tokens: Math.round(n / 4), cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } } });
const T0 = Date.now();
writeFileSync(join(PROJ, 'aaaaaaaa-0000-0000-0000-000000000001.jsonl'), [reply('m1', 'claude-opus-5-5', T0 - 3600_000, 120000), reply('m2', 'claude-sonnet-4-5', T0 - 600_000, 40000)].join('\n') + '\n');
const fileB = join(PROJ, 'bbbbbbbb-0000-0000-0000-000000000002.jsonl');
writeFileSync(fileB, reply('m3', 'claude-sonnet-4-5', T0 - 2 * 86400_000, 300000) + '\n'); utimesSync(fileB, new Date(T0 - 2 * 86400_000), new Date(T0 - 2 * 86400_000));
const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8'));
Object.assign(cfg, { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], host: '127.0.0.1', allowedHosts: [],
  // Δ 2026-12-22 (T-0171): sysStaleMs 30000 -> 150000 (the Mac now pushes every 60 s); refreshWaitMs 15000 (the floor) so "no answer" comes fast.
  system: { refreshMs: 10000, topN: 10, procN: 15, staleMs: 90000, sysStaleMs: 150000, refreshWaitMs: 15000, name: 'QServer', loadLimit: 18, machines: ['mac'],
    claudeUsage: true, usageMs: 60000, usageLimitPct: 91, relayMeterFile: null },
  // Δ 2026-12-21 (T-0158 rework r1): prompts on (local listener only), as on the live desk, so the page's GET /api/prompts is 200.
  prompt: { ...(cfg.prompt ?? {}), enabled: true, publicOn: false } });
delete cfg.loginCommand; delete cfg.repos;
if ('usageUrl' in cfg.system) { console.log('scratch config must not set usageUrl'); process.exit(2); }
if (!existsSync(PRELOAD) || new URL(STUB_URL).hostname !== '127.0.0.1') { console.log('usage preload missing or stub not on 127.0.0.1'); process.exit(2); }
writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));
const store = openStore(join(DESK, 'desk.sqlite'), cfg);
store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Plain ticket', ownerWords: 'plain', repo: 'dev-desk' }, 'owner1');
store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Held ticket', ownerWords: 'held', repo: 'dev-desk', fields: { blocker: 'Held: QServer load over 18' } }, 'owner1');
store.close();

// The Mac: a fresh .sys file (new reporter, watched) and a mac.json with no system block.
const macProcs = Array.from({ length: 30 }, (_, i) => ({ pid: 3000 + i, user: 'u1', state: 'R', cpu: 60 - i * 1.5, mem: Number((2 + i * 0.1).toFixed(1)), rss: 356515840, time: 125, cmd: i < 3 ? 'claude' : i < 6 ? 'node' : `macproc${i}`, ...(i < 3 ? { group: 'claude' } : i < 6 ? { group: 'node' } : {}) }));
const macSystem = { cpu: 21.5, cores: 10, mem: { used: 9 * GB, total: 16 * GB }, load: [1.2, 1.5, 1.7],
  top: Array.from({ length: 10 }, (_, i) => ({ pid: 200 + i, cpu: 30 - i, mem: 1 + i / 10, cmd: `macproc${i}` })),
  perCore: [5, 20, 40, 59.9, 60, 70, 84.9, 85, 90, 100], swap: { used: 1288490189, total: 8589934592 }, uptime: 11520, tasks: 431, procs: macProcs,
  disk: [{ mount: '/', used: 300 * GB, total: 500 * GB }, { mount: '/Volumes/x', used: 10 * GB, total: 100 * GB }], net: { rx: 20480, tx: 4096 }, pressure: 64,
  groups: { claude: { n: 3, cpu: 40, mem: 6 }, node: { n: 3, cpu: 20, mem: 3 }, chrome: { n: 0, cpu: 0, mem: 0 }, postgres: { n: 0, cpu: 0, mem: 0 }, docker: { n: 0, cpu: 0, mem: 0 } } };
// Δ 2026-12-22 (T-0171): the test plays the Mac reporter; writeJson = the 60 s agents push (no system block), writeMacSys = the .sys push.
const writeJson = () => writeFileSync(join(INBOX, 'mac.json'), JSON.stringify({ machine: 'mac', at: Date.now(), agents: [], chainFlow: 'medium' }));
const writeMacSys = () => writeFileSync(join(INBOX, 'mac.sys'), JSON.stringify({ machine: 'mac', at: Date.now(), system: macSystem, usage: [] }));
const writeSys = () => { writeJson(); writeMacSys(); };
writeSys();

const logFd = openSync(join(SCR, 'stack.log'), 'w');
const child = spawn('node', ['--no-warnings', 'src/server.mjs'], { cwd: WT, stdio: ['ignore', logFd, logFd], env: { ...process.env, HOME, DESK_HOME: DESK, DESK_PORT: String(PORT), NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${PRELOAD}`.trim() } });
let passed = 0, total = 0; let browser = null; let page = null;
const shot = async (name) => { try { await page.screenshot({ path: join(SHOTS, name) }); } catch (e) { console.log(`shot ${name} failed: ${e.message}`); } };
async function step(name, fn) {
  total++; writeSys();
  try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); }
  // Δ 2026-12-22 (T-0171): steps 10 to 15 are SYS-T16; their shots carry that ID.
  await shot(`${Number.parseInt(name, 10) >= 10 ? 'sys-t16' : 'sys-t11'}-${name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()}.png`);
}
const eq = (a, b, w) => { if (a !== b) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
const consoleErrors = [], pageErrors = [], anthropicHits = [];
try {
  let up = false;
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/board', { headers: { 'x-desk-user': 'owner1' } })).ok) { up = true; break; } } catch { /* not yet */ } await sleep(500); }
  if (!up) { console.log('server did not answer in 30 s'); try { console.log(readFileSync(join(SCR, 'stack.log'), 'utf8').split('\n').slice(-15).join('\n')); } catch { /* none */ } throw new Error('boot'); }
  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, recordVideo: { dir: join(SHOTS, 'video'), size: { width: 1920, height: 1080 } } });
  await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner1'); } catch { /* none */ } });
  page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const url = m.location()?.url ?? '';
    if (/fonts\.(googleapis|gstatic)\.com/.test(url)) return; // the scratch box may have no internet for the font link
    if (url === `${BASE}/api/ci/runs` && /^Failed to load resource.*404/.test(m.text())) return; // CI tab off = 404 by design
    consoleErrors.push(`${m.text()} ${url}`);
  });
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('request', (r) => { if (/(^|\.)anthropic\.com$/.test(new URL(r.url()).hostname)) anthropicHits.push(r.url()); });
  // Δ 2026-12-22 (T-0171): every POST /api/system/refresh the page sends, with its body.
  const refreshPosts = [];
  page.on('request', (r) => { if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/system/refresh') refreshPosts.push(r.postData() ?? ''); });
  const viewer = () => page.waitForResponse((r) => { const u = new URL(r.url()); return u.pathname === '/api/system' && !u.searchParams.has('peek'); }, { timeout: 20000 });
  const firstViewer = viewer();
  await page.goto(BASE + '/#machines', { waitUntil: 'load' });
  await page.bringToFront();
  const panes = () => page.locator('#systemMain [data-machine]');
  const pane = (i) => panes().nth(i);

  await step('01 #machines opens the tab, label Machines 2, two panes', async () => {
    const f = await page.evaluate(() => ({ vis: document.visibilityState, focus: document.hasFocus() }));
    console.log(`page visibility ${f.vis}, focus ${f.focus}`);
    await firstViewer;
    await page.waitForFunction(() => /^Machines\s*2$/.test((document.getElementById('sysTab')?.textContent ?? '').trim()), null, { timeout: 10000 });
    eq(await page.locator('#systemMain').isVisible(), true, '#systemMain visible');
    await page.waitForSelector('#systemMain [data-machine] .syscore');
    eq(await panes().count(), 2, 'panes');
    if (!/\/machines$/.test(page.url())) throw new Error(`url ${page.url()} lost #machines`);
  });
  await step('02 side by side, core bars, first pane in the top 15 percent', async () => {
    const r = await page.evaluate(() => { const a = document.querySelectorAll('#systemMain [data-machine]'); const b = (i) => a[i].getBoundingClientRect(); return { t0: b(0).top, t1: b(1).top, l0: b(0).left, l1: b(1).left }; });
    console.log(`first pane top ${r.t0.toFixed(1)} px, second ${r.t1.toFixed(1)} px`);
    if (Math.abs(r.t0 - r.t1) > 2) throw new Error(`pane tops differ: ${r.t0} vs ${r.t1}`);
    if (!(r.l0 < r.l1)) throw new Error(`local pane left ${r.l0} not left of Mac ${r.l1}`);
    if (!(r.t0 <= 162)) throw new Error(`first pane top ${r.t0.toFixed(1)} px, want <= 162`);
    eq(await pane(0).locator('.syscore').count(), CORES, 'local core bars'); eq(await pane(1).locator('.syscore').count(), 10, 'Mac core bars');
    const t = (await pane(1).textContent()) ?? ''; if (/offline|waiting|no system numbers/i.test(t)) throw new Error(`Mac pane not live: ${t.slice(0, 80)}`);
  });
  await step('03 pending strip count, held by load ticket, not paused while watched', async () => {
    const t = (await page.locator('#systemMain').textContent()) ?? '';
    if (!/Pending\s*\d+/.test(t)) throw new Error('no "Pending <n>"');
    if (!/Held by load\s*1/.test(t)) throw new Error('no "Held by load 1"');
    if (/Paused/.test(t)) throw new Error('Paused mark while the page is watched');
  });
  await step('04 usage and token slots filled', async () => {
    await page.waitForSelector('.sysu-usage .sysu-acct', { timeout: 15000 });
    const u = (await page.locator('.sysu-usage').textContent()) ?? ''; const k = (await page.locator('.sysu-tokens').textContent()) ?? '';
    if (!u.includes('Claude usage')) throw new Error('usage card title'); if (!u.includes('QServer')) throw new Error(`usage account label: ${u.slice(0, 120)}`);
    if (!k.includes('Top token use')) throw new Error('token card title');
    for (const s of ['.sysu-usage', '.sysu-tokens']) { const n = await page.locator(s).count(); eq(n, 1, `${s} count`); if (await page.locator(`#systemMain [data-machine] ${s}`).count()) throw new Error(`${s} inside a pane`); }
    // Δ 2026-12-21 (T-0158 rework r1): the owner's ask is visible: 5 h and weekly percent with reset times, over 91% red, token rows.
    const acct = page.locator('.sysu-usage .sysu-acct').first();
    const meters = await acct.locator('.sysu-meter').evaluateAll((a) => a.map((m) => ({ pct: m.querySelector('.sysu-pct')?.textContent?.trim(), crit: m.classList.contains('crit'),
      over: Boolean(m.querySelector('.sysu-over')), reset: Boolean(m.querySelector('.sysu-reset')) })));
    console.log(`usage meters ${JSON.stringify(meters)}`);
    const m42 = meters.find((m) => m.pct === '42%'), m93 = meters.find((m) => m.pct === '93%');
    if (!m42 || !m93) throw new Error(`usage row lacks 42% and 93%: ${u.slice(0, 120)}`);
    if (m42.crit || m42.over) throw new Error('42% meter is marked over');
    if (!m93.crit || !m93.over) throw new Error('93% meter lacks the red over mark');
    if (!m42.reset || !m93.reset) throw new Error('a meter has no reset time');
    for (const win of ['h5', 'd7']) {
      await page.click(`.sysu-tokens button[data-win="${win}"]`);
      const n = await page.locator('.sysu-tokens .sysu-row').count(); console.log(`token rows ${win}: ${n}`);
      if (n < 1) throw new Error(`Top token use ${win} has no rows`);
    }
    await page.click('.sysu-tokens button[data-win="h5"]');
  });
  // Δ 2026-12-22 (T-0171 re-pin, owner 12-21 "50% smaller in height"): old = the wrap holds 8 rows; new = 8+ rows in the table,
  // the wrap holds 4 of them and scrolls for the rest (plan 4.4: .sysprocwrap min-height 4 rows, all rows by inner scroll).
  await step('05 each process table holds 4 visible rows and scrolls for the rest', async () => {
    for (const i of [0, 1]) {
      const r = await pane(i).evaluate((p) => { const w = p.querySelector('.sysprocwrap'); const h = p.querySelector('table.sysprocs thead'); const row = p.querySelector('table.sysprocs tbody tr');
        return w && h && row ? { wrap: w.clientHeight, sh: w.scrollHeight, head: h.getBoundingClientRect().height, row: row.getBoundingClientRect().height, rows: p.querySelectorAll('table.sysprocs tbody tr').length } : null; });
      if (!r) throw new Error(`pane ${i} has no process table`);
      console.log(`pane ${i}: wrap ${r.wrap} px (scroll ${r.sh}), head ${r.head.toFixed(1)}, row ${r.row.toFixed(1)}, rows ${r.rows}`);
      if (r.rows < 8) throw new Error(`pane ${i} rows ${r.rows}, want >= 8`);
      if (r.wrap + 1 < r.head + 4 * r.row) throw new Error(`pane ${i} table wrap ${r.wrap} px holds fewer than 4 rows (${(r.head + 4 * r.row).toFixed(1)} needed)`);
      if (!(r.sh > r.wrap)) throw new Error(`pane ${i} table wrap does not scroll: scrollHeight ${r.sh} <= clientHeight ${r.wrap}`);
    }
  });
  // Δ 2026-12-22 (T-0171 re-pin, owner 12-21 "to accommodate account usage information to the right"): old = the slot row box bottom <= 1080;
  // new = the slot row is display: contents (no box of its own), so the usage card and the tokens card bottoms are pinned instead.
  await step('06 no page scroll, usage and tokens cards inside 1080, systemMain does not overflow', async () => {
    const r = await page.evaluate(() => { const card = document.querySelector('.sysu-usage'); const slot = card?.parentElement; const row = slot?.parentElement; const m = document.getElementById('systemMain'); const d = document.documentElement;
      const tok = document.querySelector('.sysu-tokens');
      return { card: card?.getBoundingClientRect().bottom, slot: slot?.getBoundingClientRect().bottom, row: row ? getComputedStyle(row).display : null, tok: tok?.getBoundingClientRect().bottom,
        tokSlot: tok?.parentElement?.getBoundingClientRect().bottom, msh: m.scrollHeight, mch: m.clientHeight, sh: d.scrollHeight, sw: d.scrollWidth }; });
    console.log(`slot row display ${r.row}, usage ${r.card?.toFixed(1)}, tokens ${r.tok?.toFixed(1)}, systemMain ${r.msh}/${r.mch}, page ${r.sw}x${r.sh}`);
    eq(r.row, 'contents', 'slot row display');
    for (const k of ['card', 'slot', 'tok', 'tokSlot']) if (!(Number.isFinite(r[k]) && r[k] <= 1080)) throw new Error(`${k} bottom ${r[k]}, want <= 1080`);
    if (!(r.msh <= r.mch)) throw new Error(`#systemMain scrollHeight ${r.msh} > clientHeight ${r.mch}`);
    if (!(r.sh <= 1080)) throw new Error(`document scrollHeight ${r.sh}`); if (!(r.sw <= 1920)) throw new Error(`document scrollWidth ${r.sw}`);
  });
  await step('07 asks again about every 10 s while watched', async () => {
    const t0 = Date.now(); await viewer(); const t1 = Date.now(); await viewer(); const t2 = Date.now();
    console.log(`viewer calls ${t1 - t0} ms then ${t2 - t1} ms apart`);
    if (!(t2 - t1 >= 9000 && t2 - t1 <= 15000)) throw new Error(`refresh gap ${t2 - t1} ms, want about 10000`);
  });
  await step('08 no console error, no Anthropic request', async () => {
    if (consoleErrors.length) throw new Error(`console errors: ${consoleErrors.slice(0, 3).join(' | ')}`);
    if (pageErrors.length) throw new Error(`page errors: ${pageErrors.slice(0, 3).join(' | ')}`);
    if (anthropicHits.length) throw new Error(`requests to the Anthropic host: ${anthropicHits.length}`);
    console.log(`usage stub hits: ${stubHits}`);
  });
  await step('09 night and day shots', async () => {
    eq(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', 'night by default');
    await shot('machines-1920.png');
    await topTheme(page, 'light'); await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    await page.waitForTimeout(300); await shot('machines-1920-day.png');
  });
  // Δ 2026-12-22 (T-0171): SYS-T16 s7 to s12.
  await step('10 compact panes: width <= 70 percent, height <= 50 percent of f84e29c, usage card on the right', async () => {
    const r = await page.evaluate(() => { const a = [...document.querySelectorAll('#systemMain section.sysm[data-machine]')].map((s) => s.getBoundingClientRect());
      const u = document.querySelector('.sysu-usage')?.getBoundingClientRect();
      return { p: a.map((b) => ({ l: b.left, r: b.right, t: b.top, w: b.width, h: b.height })), u: u ? { l: u.left, t: u.top, b: u.bottom } : null }; });
    console.log(`panes ${JSON.stringify(r.p.map((b) => [Math.round(b.w), Math.round(b.h), Math.round(b.t)]))} vs base ${BASE_W}x${BASE_H}; usage card ${JSON.stringify(r.u)}`);
    eq(r.p.length, 2, 'panes');
    for (const [i, b] of r.p.entries()) {
      if (!(b.w <= 0.70 * BASE_W)) throw new Error(`pane ${i} width ${b.w.toFixed(1)}, want <= ${(0.70 * BASE_W).toFixed(1)}`);
      if (!(b.h <= 0.50 * BASE_H)) throw new Error(`pane ${i} height ${b.h.toFixed(1)}, want <= ${(0.50 * BASE_H).toFixed(1)}`);
    }
    if (Math.abs(r.p[0].t - r.p[1].t) > 2) throw new Error(`pane tops differ: ${r.p[0].t} vs ${r.p[1].t}`);
    if (!(r.p[0].r <= r.p[1].l)) throw new Error(`pane 0 right ${r.p[0].r} overlaps pane 1 left ${r.p[1].l}`);
    if (!(r.p[0].t <= 162)) throw new Error(`first pane top ${r.p[0].t.toFixed(1)} px, want <= 162`);
    if (!r.u) throw new Error('no usage card');
    if (!(r.u.l >= r.p[1].r)) throw new Error(`usage card left ${r.u.l.toFixed(1)} is left of the second pane right ${r.p[1].r.toFixed(1)}`);
    if (!(r.u.t < r.p[1].t + r.p[1].h)) throw new Error(`usage card top ${r.u.t.toFixed(1)} is below the panes`);
  });
  await step('11 one scroller: page and systemMain still, each process table scrolls, 4+ rows seen', async () => {
    const d = await page.evaluate(() => { const m = document.getElementById('systemMain'); const e = document.documentElement;
      return { msh: m.scrollHeight, mch: m.clientHeight, sh: e.scrollHeight, ch: e.clientHeight, sw: e.scrollWidth }; });
    if (!(d.sh <= 1080 && d.sh <= d.ch)) throw new Error(`document scrolls: scrollHeight ${d.sh}, clientHeight ${d.ch}`);
    if (!(d.sw <= 1920)) throw new Error(`document scrollWidth ${d.sw}`);
    if (!(d.msh <= d.mch)) throw new Error(`#systemMain scrolls: ${d.msh} > ${d.mch}`);
    for (const i of [0, 1]) {
      const r = await pane(i).evaluate((p) => {
        const w = p.querySelector('.sysprocwrap'); if (!w) return null;
        const wr = w.getBoundingClientRect(); const head = p.querySelector('table.sysprocs thead')?.getBoundingClientRect().bottom ?? wr.top;
        const seen = [...w.querySelectorAll('tbody tr')].filter((tr) => { const b = tr.getBoundingClientRect(); return b.top >= head - 1 && b.bottom <= wr.bottom + 1; }).length;
        w.scrollTop = 0; const before = w.scrollTop; w.scrollTop = 60; const after = w.scrollTop; w.scrollTop = 0;
        return { seen, before, after, doc: document.documentElement.scrollTop };
      });
      if (!r) throw new Error(`pane ${i} has no process wrap`);
      console.log(`pane ${i}: rows seen ${r.seen}, wrap scrollTop 0 -> ${r.after}`);
      if (r.seen < 4) throw new Error(`pane ${i} shows ${r.seen} whole rows, want >= 4`);
      if (!(r.after > r.before)) throw new Error(`pane ${i} process wrap did not scroll (scrollTop ${r.after})`);
      eq(r.doc, 0, `document scrollTop after pane ${i} wrap scroll`);
    }
  });
  await step('12 usage card: account label, 5 h percent, Week percent, reset time', async () => {
    const accts = await page.locator('.sysu-usage .sysu-acct').evaluateAll((a) => a.map((x) => ({
      label: x.querySelector('.sysu-label')?.firstChild?.textContent?.trim() ?? '',
      meters: [...x.querySelectorAll('.sysu-meter')].map((m) => ({ k: m.querySelector('.sysu-k')?.textContent?.trim(), pct: m.querySelector('.sysu-pct')?.textContent?.trim(), reset: m.querySelector('.sysu-reset')?.textContent?.trim() ?? '' })) })));
    console.log(`usage accounts ${JSON.stringify(accts)}`);
    if (!accts.length) throw new Error('no account in the usage card');
    if (!accts.some((a) => a.label === 'QServer')) throw new Error('no QServer account (the 127.0.0.1 stub)');
    for (const a of accts) {
      if (!a.label) throw new Error('an account has no label');
      for (const k of ['5 h', 'Week']) { const m = a.meters.find((x) => x.k === k); if (!m || !/^\d+%$/.test(m.pct ?? '')) throw new Error(`${a.label}: no ${k} percent`); }
      if (!a.meters.some((m) => /^resets \S/.test(m.reset))) throw new Error(`${a.label}: no reset time`);
    }
  });
  await step('13 Refresh on QServer: one POST, updated N s ago with N <= 3', async () => {
    const btn = pane(0).locator('button.sysrefresh');
    eq(await btn.count(), 1, 'QServer Refresh buttons'); eq(((await btn.textContent()) ?? '').trim(), 'Refresh', 'button text');
    const machine = await btn.getAttribute('data-refresh'); if (!machine) throw new Error('no data-refresh on the QServer button');
    const n0 = refreshPosts.length;
    const answer = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/system/refresh' && r.request().method() === 'POST', { timeout: 15000 });
    await btn.click(); const res = await answer; eq(res.status(), 200, 'refresh status');
    await page.waitForTimeout(500);
    eq(refreshPosts.length - n0, 1, 'POSTs for one click');
    eq(JSON.parse(refreshPosts.at(-1) || '{}').machine, machine, 'POST body machine');
    const age = ((await pane(0).locator('.sysage').textContent()) ?? '').trim(); console.log(`QServer age after Refresh: "${age}"`);
    const n = /^updated (\d+) s ago$/.exec(age); if (!n) throw new Error(`QServer age text "${age}", want "updated N s ago"`);
    if (!(Number(n[1]) <= 3)) throw new Error(`QServer updated ${n[1]} s ago, want <= 3`);
    eq(existsSync(join(INBOX, `refresh-${machine.toLowerCase()}`)), false, 'no stamp for the local machine');
  });
  await step('14 Refresh on Mac: stamp, waiting for Mac, mac.json alone does not answer, mac.sys does', async () => {
    const stamp = join(INBOX, 'refresh-mac');
    eq(existsSync(stamp), false, 'no refresh-mac before the click');
    await sleep(50); // the mac.sys the step wrote is older than the stamp
    const btn = pane(1).locator('button.sysrefresh'); eq(await btn.count(), 1, 'Mac Refresh buttons');
    const answer = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/system/refresh' && r.request().method() === 'POST', { timeout: 15000 });
    await btn.click(); eq((await answer).status(), 200, 'refresh status');
    eq(JSON.parse(refreshPosts.at(-1) || '{}').machine, 'mac', 'POST body machine');
    if (!existsSync(stamp)) throw new Error('refresh-mac not in the scratch inbox');
    const stampMs = Number(readFileSync(stamp, 'utf8').trim()); if (!(Number.isInteger(stampMs) && Math.abs(stampMs - Date.now()) < 10000)) throw new Error(`stamp content ${stampMs}`);
    await page.waitForFunction(() => /waiting for Mac/.test(document.querySelectorAll('#systemMain section.sysm[data-machine]')[1]?.querySelector('.syswait')?.textContent ?? ''), null, { timeout: 5000 });
    if (!(await pane(1).locator('.syscore').count())) throw new Error('Mac numbers gone while waiting');
    await shot('sys-t16-14-waiting-for-mac.png');
    // The Mac's agents push (mac.json, no system block) lands first: the numbers come from mac.sys, so the wait goes on.
    writeJson(); await sleep(5000);
    if (!(await pane(1).locator('.syswait').count())) throw new Error('a mac.json with no system block ended "waiting for Mac"');
    if (await pane(1).locator('.sysnoans').count()) throw new Error('"no answer" inside refreshWaitMs');
    // The Mac answers: the .sys push.
    writeMacSys(); const wrote = Date.now();
    await page.waitForFunction(() => !document.querySelectorAll('#systemMain section.sysm[data-machine]')[1]?.querySelector('.syswait'), null, { timeout: 8000 });
    console.log(`waiting gone ${Date.now() - wrote} ms after mac.sys`);
    const age = ((await pane(1).locator('.sysage').textContent()) ?? '').trim(); console.log(`Mac age after the answer: "${age}"`);
    const n = /^updated (\d+) s ago$/.exec(age); if (!n) throw new Error(`Mac age text "${age}", want "updated N s ago"`);
    if (!(Number(n[1]) <= 5)) throw new Error(`Mac updated ${n[1]} s ago, want <= 5`);
    if (await pane(1).locator('.sysnoans').count()) throw new Error('"no answer" after the Mac answered');
  });
  await step('15 handoff shots night and day, no console error, no Anthropic request', async () => {
    await topTheme(page, 'dark'); await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await page.waitForTimeout(300); await shot('system-1920.png');
    await topTheme(page, 'light'); await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    await page.waitForTimeout(300); await shot('system-1920-day.png');
    for (const f of ['system-1920.png', 'system-1920-day.png']) if (!existsSync(join(SHOTS, f))) throw new Error(`${f} not written`);
    if (consoleErrors.length) throw new Error(`console errors: ${consoleErrors.slice(0, 3).join(' | ')}`);
    if (pageErrors.length) throw new Error(`page errors: ${pageErrors.slice(0, 3).join(' | ')}`);
    if (anthropicHits.length) throw new Error(`requests to the Anthropic host: ${anthropicHits.length}`);
  });
  // Δ 2026-12-22 (T-0171 join with T-0218): SYS-T16 s13 to s16.
  const sizes = [[1920, 1080], [1366, 768]];
  const threePlaces = async (name) => { // night and day at both sizes; the 1920 ones also where the Branches page reads them
    for (const [width, height] of sizes) { await page.setViewportSize({ width, height }); await page.waitForTimeout(300);
      for (const [btn, t] of [['#themeNight', ''], ['#themeDay', '-day']]) { await topTheme(page, btn === '#themeNight' ? 'dark' : 'light'); await page.mouse.move(5, 5); await page.waitForTimeout(250); await shot(`t0171-${name}${t}-${width}.png`); if (width === 1920) await page.screenshot({ path: join(WT, '.playwright-mcp', `t0171-${name}${t}-1920.png`) }); } }
    await page.setViewportSize({ width: 1920, height: 1080 }); await topTheme(page, 'dark'); await page.waitForTimeout(300); };
  const cardsNow = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#systemMain [data-card]')].map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.card, { l: r.left, t: r.top, r: r.right, b: r.bottom }]; })));
  const inside = () => page.evaluate(() => [...document.querySelectorAll('#systemMain .syscores')].map((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length).join());
  const far = (a, b, but = []) => Math.max(...Object.keys(a).filter((k) => !but.includes(k)).flatMap((k) => ['l', 't', 'r', 'b'].map((e) => Math.abs(a[k][e] - b[k][e]))));
  const isGrid = () => page.locator('#systemMain[data-grid-on]').count();
  const drag = async (loc, dx, dy) => { const b = await loc.boundingBox(); const x = b.x + b.width / 2, y = b.y + b.height / 2; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 5 }); await page.mouse.move(x + dx, y + dy, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(150); };
  const headRow = () => page.evaluate(() => [...document.querySelectorAll('#systemMain .syshead')].map((h) => { const r = h.getBoundingClientRect(); const k = [...h.children].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.getBoundingClientRect()); const b = h.querySelector('.sysrefresh').getBoundingClientRect();
    return { h: r.height, one: k.every((c) => c.top >= r.top - 1 && c.bottom <= r.bottom + 1), button: b.right <= r.right + 1 && b.width > 40, free: k.every((c, i) => !i || c.left >= k[i - 1].right - 1), name: h.querySelector('.sysname').getBoundingClientRect().width }; }));
  const headOk = async (why) => { for (const [i, r] of (await headRow()).entries()) if (!(r.h <= 30 && r.one && r.button && r.free && r.name > 20)) throw new Error(`${why}: head ${i} ${JSON.stringify(r)}`); };
  let first = null;
  await step('16 nothing saved: compact start layout at 1920 and 1366, heads on one row', async () => {
    first = await cardsNow(); eq(await isGrid(), 0, 'no grid while nothing is saved'); await headOk('1920'); await page.setViewportSize({ width: 1366, height: 768 }); await page.waitForTimeout(300); await headOk('1366'); await threePlaces('nothing-saved');
  });
  await step('17 a press on Refresh that slides is no drag; a press held over a redraw still asks', async () => {
    const btn = pane(0).locator('button.sysrefresh'); await drag(btn, -200, 260); eq(await isGrid(), 0, 'a drag from the button'); const n = refreshPosts.length; const b = await btn.boundingBox();
    await page.mouse.move(b.x + 10, b.y + 10); await page.mouse.down(); await viewer(); await page.waitForTimeout(300); await page.mouse.up(); await page.waitForTimeout(800); eq(refreshPosts.length - n, 1, 'asks after a press held over a redraw'); eq(await isGrid(), 0, 'grid after the press');
  });
  await step('18 the first drag: the moved card moves, no other edge over 32 px, the cards look the same inside; the narrowest head has one row', async () => {
    first = await cardsNow(); const look = await inside(); await drag(page.locator('#systemMain .sysu-tokens .sysu-head'), 0, 128); eq(await isGrid(), 1, 'the grid is on'); const now = await cardsNow(); const off = far(first, now, ['tokens']); console.log(`first drag: other edges moved ${off.toFixed(1)} px at most, tokens ${(now.tokens.t - first.tokens.t).toFixed(1)} px`);
    if (off > 32) throw new Error(`another card moved ${off.toFixed(1)} px`); if (Math.abs(now.tokens.t - first.tokens.t - 128) > 32) throw new Error('the card is not where it was put'); eq(await inside(), look, 'core columns inside the cards'); await threePlaces('one-card-moved');
    await drag(page.locator('#systemMain [data-card="m:mac"] [data-edge="se"]'), -400, 0); await sleep(50); await pane(1).locator('button.sysrefresh').click(); await page.waitForSelector('#systemMain [data-card="m:mac"] .syswait'); const w = (await cardsNow())['m:mac']; console.log(`narrowest card ${Math.round(w.r - w.l)} px`); await headOk('narrowest, waiting'); await shot('t0171-narrowest-1920.png'); writeMacSys();
    await page.setViewportSize({ width: 1290, height: 800 }); await page.waitForTimeout(300); await headOk('narrowest at 1290'); await page.setViewportSize({ width: 1920, height: 1080 }); await page.waitForTimeout(300);
  });
  await step('19 Reset layout goes back to the compact layout, also after a reload; under 1280 and 800 px it fits', async () => {
    await resetLayout(page); await page.waitForTimeout(700); eq(await isGrid(), 0, 'grid after the reset'); let off = far(first, await cardsNow()); if (off > 1) throw new Error(`after the reset ${off.toFixed(1)} px off`); await threePlaces('after-reset');
    await page.reload(); await page.waitForSelector('#systemMain [data-machine="mac"] .syscore'); await page.waitForTimeout(600); eq(await isGrid(), 0, 'grid after the reload'); off = far(first, await cardsNow()); if (off > 1) throw new Error(`after the reload ${off.toFixed(1)} px off`);
    for (const [width, height] of [[1024, 768], [700, 900]]) { await page.setViewportSize({ width, height }); await page.waitForTimeout(400); const c = Object.entries(await cardsNow()); await shot(`t0171-start-${width}.png`);
      for (const [k, r] of c) { if (r.l < 0 || r.r > width || r.b - r.t < 100) throw new Error(`${width}: ${k} ${JSON.stringify(r)}`); for (const [j, q] of c) if (j !== k && r.l < q.r - 1 && q.l < r.r - 1 && r.t < q.b - 1 && q.t < r.b - 1) throw new Error(`${width}: ${k} on ${j}`); } }
    if (consoleErrors.length || pageErrors.length) throw new Error(`errors: ${[...consoleErrors, ...pageErrors].slice(0, 3).join(' | ')}`);
  });
  await step('20 Refresh by keyboard keeps the focus; three machines: every card keeps its height, the page scrolls', async () => { // Δ 2026-12-22 (T-0171 review r2)
    await page.setViewportSize({ width: 1920, height: 1080 }); await page.waitForTimeout(300); const b = pane(1).locator('button.sysrefresh'); await b.focus(); const n = refreshPosts.length; await page.keyboard.press('Enter'); await page.waitForSelector('#systemMain .syswait');
    const focus = () => page.evaluate(() => document.activeElement?.dataset?.refresh ?? document.activeElement?.tagName); eq(await focus(), 'mac', 'focus while it waits'); await page.keyboard.press('Enter'); await page.waitForTimeout(300); eq(refreshPosts.length - n, 1, 'one ask'); writeMacSys(); await page.waitForFunction(() => !document.querySelector('#systemMain .syswait'), null, { timeout: 8000 }); eq(await focus(), 'mac', 'focus after the answer');
    await page.route((u) => u.pathname === '/api/system', async (r) => { const res = await r.fetch(); const v = await res.json(); v.machines.push({ ...v.machines[1], name: 'mini' }); await r.fulfill({ response: res, json: v }); }); await page.reload(); await page.waitForSelector('#systemMain [data-machine="mini"] .syscore'); await page.waitForTimeout(500); await shot('t0171-three-machines-1920.png');
    const c = Object.entries(await cardsNow()); for (const [k, r] of c.filter(([k]) => k.startsWith('m:'))) if (Math.abs(r.b - r.t - 432) > 1) throw new Error(`${k} is ${Math.round(r.b - r.t)} px high, want 432`);
    for (const [k, r] of c) for (const [j, q] of c) if (j !== k && r.l < q.r - 1 && q.l < r.r - 1 && r.t < q.b - 1 && q.t < r.b - 1) throw new Error(`${k} on ${j}`); if (!(await page.evaluate(() => { const m = document.getElementById('systemMain'); return m.scrollHeight > m.clientHeight; }))) throw new Error('the page does not scroll');
  });
} finally {
  try { await page?.context().close(); } catch { /* closed; video flushed */ }
  try { await browser?.close(); } catch { /* closed */ }
  try { child.kill('SIGTERM'); } catch { /* gone */ }
  try { stub.close(); } catch { /* closed */ }
}
console.log(`shots in ${SHOTS}, video in ${join(SHOTS, 'video')}`);
console.log(`steps passed: ${passed} of ${total}`);
process.exit(passed < total || total < 20 ? 1 : 0); // Δ 2026-12-22 (T-0171): 9 -> 15 steps, 20 with the join (T-0218)
