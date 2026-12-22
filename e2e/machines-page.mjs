// SYS-T11 e2e [sev:high] Dev Desk T-0158: the Machines page at 1920x1080 on a scratch stack (own HOME and desk folder).
// Owner words (2026-12-21, verbatim): "dev desk upgrade for mac , qserver status like htop , btop , pending"
// Owner words (2026-12-21, verbatim): "refresh rate should be 10s only when someone is watching the page also disaply current accpunt usage (claude)and details what has consume max token ,every 10s"
// SYS-T11 s1 #machines opens the tab; label "Machines 2"; two panes side by side; core bars; first pane top <= 162.
// SYS-T11 s2 Pending strip count; usage and token slots filled; each table shows at least 8 rows.
// SYS-T11 s3 no page scroll: slot row bottom <= 1080, document scrollHeight <= 1080, #systemMain scrollHeight <= clientHeight.
// SYS-T11 s4 the page asks again about every 10 s while watched (video of the timed step).
// SYS-T11 s5 no console error; no request to the Anthropic host; usage stub on 127.0.0.1 only.
// SYS-T11 s6 shots machines-1920.png (night) and machines-1920-day.png; one shot per step.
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

for (const k of ['PLAYWRIGHT_DIR', 'DESK_E2E_SCRATCH', 'DESK_E2E_PORT', 'DESK_E2E_SHOTS']) if (!process.env[k]) { console.log(`need env ${k}`); process.exit(2); }
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test');
const WT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { openStore } = await import(join(WT, 'src/store.mjs'));
const SCR = process.env.DESK_E2E_SCRATCH, PORT = Number(process.env.DESK_E2E_PORT), SHOTS = process.env.DESK_E2E_SHOTS;
const HOME = join(SCR, 'home'), DESK = join(SCR, 'desk'), INBOX = join(DESK, 'inbox');
const BASE = `http://127.0.0.1:${PORT}`;
const CORES = os.cpus().length;
const GB = 2 ** 30;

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
mkdirSync(INBOX, { recursive: true }); mkdirSync(SHOTS, { recursive: true });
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
  system: { refreshMs: 10000, topN: 10, procN: 15, staleMs: 90000, sysStaleMs: 30000, name: 'QServer', loadLimit: 18, machines: ['mac'],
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
const writeSys = () => {
  writeFileSync(join(INBOX, 'mac.json'), JSON.stringify({ machine: 'mac', at: Date.now(), agents: [], chainFlow: 'medium' }));
  writeFileSync(join(INBOX, 'mac.sys'), JSON.stringify({ machine: 'mac', at: Date.now(), system: macSystem, usage: [] }));
};
writeSys();

const logFd = openSync(join(SCR, 'stack.log'), 'w');
const child = spawn('node', ['--no-warnings', 'src/server.mjs'], { cwd: WT, stdio: ['ignore', logFd, logFd], env: { ...process.env, HOME, DESK_HOME: DESK, DESK_PORT: String(PORT), NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${PRELOAD}`.trim() } });
let passed = 0, total = 0; let browser = null; let page = null;
const shot = async (name) => { try { await page.screenshot({ path: join(SHOTS, name) }); } catch (e) { console.log(`shot ${name} failed: ${e.message}`); } };
async function step(name, fn) {
  total++; writeSys();
  try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); }
  await shot(`sys-t11-${name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()}.png`);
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
    if (!/#machines$/.test(page.url())) throw new Error(`url ${page.url()} lost #machines`);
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
  await step('05 each process table shows at least 8 rows', async () => {
    for (const i of [0, 1]) {
      const r = await pane(i).evaluate((p) => { const w = p.querySelector('.sysprocwrap'); const h = p.querySelector('table.sysprocs thead'); const row = p.querySelector('table.sysprocs tbody tr');
        return w && h && row ? { wrap: w.clientHeight, head: h.getBoundingClientRect().height, row: row.getBoundingClientRect().height, rows: p.querySelectorAll('table.sysprocs tbody tr').length } : null; });
      if (!r) throw new Error(`pane ${i} has no process table`);
      console.log(`pane ${i}: wrap ${r.wrap} px, head ${r.head.toFixed(1)}, row ${r.row.toFixed(1)}, rows ${r.rows}`);
      if (r.rows < 8) throw new Error(`pane ${i} rows ${r.rows}, want >= 8`);
      if (r.wrap + 1 < r.head + 8 * r.row) throw new Error(`pane ${i} table wrap ${r.wrap} px holds fewer than 8 rows (${(r.head + 8 * r.row).toFixed(1)} needed)`);
    }
  });
  await step('06 no page scroll, slot row bottom inside 1080, systemMain does not overflow', async () => {
    const r = await page.evaluate(() => { const card = document.querySelector('.sysu-usage'); const slot = card?.parentElement; const row = slot?.parentElement; const m = document.getElementById('systemMain'); const d = document.documentElement;
      const tok = document.querySelector('.sysu-tokens');
      return { card: card?.getBoundingClientRect().bottom, slot: slot?.getBoundingClientRect().bottom, row: row?.getBoundingClientRect().bottom, tok: tok?.getBoundingClientRect().bottom,
        msh: m.scrollHeight, mch: m.clientHeight, sh: d.scrollHeight, sw: d.scrollWidth }; });
    console.log(`slot row bottom ${r.row?.toFixed(1)}, usage ${r.card?.toFixed(1)}, tokens ${r.tok?.toFixed(1)}, systemMain ${r.msh}/${r.mch}, page ${r.sw}x${r.sh}`);
    for (const k of ['card', 'slot', 'row', 'tok']) if (!(Number.isFinite(r[k]) && r[k] <= 1080)) throw new Error(`${k} bottom ${r[k]}, want <= 1080`);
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
    await page.click('#themeDay'); await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    await page.waitForTimeout(300); await shot('machines-1920-day.png');
  });
} finally {
  try { await page?.context().close(); } catch { /* closed; video flushed */ }
  try { await browser?.close(); } catch { /* closed */ }
  try { child.kill('SIGTERM'); } catch { /* gone */ }
  try { stub.close(); } catch { /* closed */ }
}
console.log(`shots in ${SHOTS}, video in ${join(SHOTS, 'video')}`);
console.log(`steps passed: ${passed} of ${total}`);
process.exit(passed < total || total < 9 ? 1 : 0);
