// WIN-E1 e2e [sev:critical] Dev Desk T-0218: a person moves and sizes the cards of the Machines page with the mouse, at 1920x1080.
// red on bc500e6: step 12 (the public address, signed in as person2): the Machines page never draws #systemMain [data-machine=mac] .syscore after the sign-in; the same on the merged page.
// Owner words (2026-12-22, verbatim): "in the system information, I should be able to control the width and the height of the modules created. It should be more dynamic, should be placeable anywhere."
// 01 nothing saved: the compact start layout of T-0171 (Δ 2026-12-22: was "where they stood before T-0218", compared with the desk of bf83342) · 02 a card dropped on another pushes it down; the first drag moves no other card over 32 px · 03 reload: same places, from the first paint
// 04 a corner drag sizes a card · 05 free space stays free · 06 a drag that goes on over two refreshes · 07 another person has the first look; back = the own one · 08 another browser of the same person
// 09 arrows and focus ring · 10 a click in a card is no move · 11 1366, 1024 and 700 wide · 12 the public address: own layout only · 13 night and day · 14 the reset menu, and a reload after it · 15 no errors
// Run: PLAYWRIGHT_DIR=/tmp/jd-demo/repo node e2e/windows-machines.mjs   Env: DESK_E2E_PORT (default 5128), DESK_E2E_SHOTS (default <worktree>/.playwright-mcp).
// Own temp HOME and desk folder, removed at the end with every server it started; never a live port. Exit 1 on a failed step.
import { createRequire } from 'node:module';
import { rmSync, mkdirSync, mkdtempSync, writeFileSync, readFileSync, openSync, utimesSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { resetLayout } from '../test/helpers/top-bar.mjs'; // T-0449
import { theme as topTheme } from '../test/helpers/top-bar.mjs'; // T-0449: one theme button, pressed by its test id

const WT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire((process.env.PLAYWRIGHT_DIR ?? '/tmp/jd-demo/repo').replace(/\/?$/, '/'))('@playwright/test');
const { openStore } = await import(join(WT, 'src/store.mjs')); const { openPasscodes } = await import(join(WT, 'src/auth.mjs'));
const PORT = Number(process.env.DESK_E2E_PORT ?? 5128), SHOTS = process.env.DESK_E2E_SHOTS ?? join(WT, '.playwright-mcp'); mkdirSync(SHOTS, { recursive: true });
if ([4780, 4800].includes(PORT)) { console.log('that port is live'); process.exit(2); }
const free = () => new Promise((res) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
const SCR = mkdtempSync(join(os.tmpdir(), 'desk-win-e1-')), OPEN = await free(); const HOME = join(SCR, 'home'), DESK = join(SCR, 'desk'), INBOX = join(DESK, 'inbox');
const BASE = `http://127.0.0.1:${PORT}`, PUBLIC = `http://127.0.0.1:${OPEN}`; const GB = 2 ** 30;
const busy = await new Promise((res) => { const s = net.connect(PORT, '127.0.0.1'); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); });
if (busy) { console.log(`port ${PORT} is busy`); rmSync(SCR, { recursive: true, force: true }); process.exit(2); }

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

mkdirSync(join(HOME, '.claude', 'hooks'), { recursive: true }); mkdirSync(join(HOME, '.claude', 'projects'), { recursive: true });
mkdirSync(INBOX, { recursive: true });
writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'medium\n');
// fake sign-in (future expiry) so the usage card shows 42% / 93%, and the fetch preload.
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
Object.assign(cfg, { users: ['owner1', 'person2', 'agent1'], owners: ['owner1'], agents: ['agent1'], host: '127.0.0.1', allowedHosts: [], public: { host: '127.0.0.1', port: OPEN },
  system: { refreshMs: 1500, topN: 10, procN: 15, staleMs: 90000, sysStaleMs: 30000, name: 'QServer', loadLimit: 18, machines: ['mac'],
    claudeUsage: true, usageMs: 60000, usageLimitPct: 91, relayMeterFile: null },
  // prompts on (local listener only), as on the live desk, so the page's GET /api/prompts is 200.
  prompt: { ...(cfg.prompt ?? {}), enabled: true, publicOn: false } });
delete cfg.loginCommand; delete cfg.repos;
if ('usageUrl' in cfg.system) { console.log('scratch config must not set usageUrl'); process.exit(2); }
if (!existsSync(PRELOAD) || new URL(STUB_URL).hostname !== '127.0.0.1') { console.log('usage preload missing or stub not on 127.0.0.1'); process.exit(2); }
writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));
const store = openStore(join(DESK, 'desk.sqlite'), cfg);
store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Plain ticket', ownerWords: 'plain', repo: 'dev-desk' }, 'owner1');
store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Held ticket', ownerWords: 'held', repo: 'dev-desk', fields: { blocker: 'Held: QServer load over 18' } }, 'owner1');
store.close(); const passcodes = openPasscodes(join(DESK, 'passcodes.json')); for (const u of ['owner1', 'person2']) passcodes.set(u, `pass for ${u} 1234`);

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

const logFd = openSync(join(SCR, 'stack.log'), 'w'); let child = null;
const stop = async () => { if (!child || child.exitCode !== null) return; const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await gone; };
const serve = async (cwd) => {
  child = spawn('node', ['--no-warnings', 'src/server.mjs'], { cwd, stdio: ['ignore', logFd, logFd], env: { ...process.env, HOME, DESK_HOME: DESK, DESK_PORT: String(PORT), NODE_OPTIONS: `--import=${PRELOAD}` } });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`${BASE}/api/board`, { headers: { 'x-desk-user': 'owner1' } })).ok) return; } catch { /* not yet */ } await sleep(250); } throw new Error(`the desk did not start: ${readFileSync(join(SCR, 'stack.log'), 'utf8').slice(-800)}`);
};
let passed = 0, total = 0, browser = null, page = null; const errors = [];
const shot = (name, p = page) => p.screenshot({ path: join(SHOTS, `t0218-${name}-1920.png`) });
async function step(name, fn) { total++; writeSys(); try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n').slice(0, 3).join(' ')}`); await page?.screenshot({ path: join(SHOTS, `t0218-fail-${name.slice(0, 2)}.png`) }).catch(() => {}); } }
const must = (v, why) => { if (!v) throw new Error(why); };
const layout = async (who = 'owner1') => (await fetch(`${BASE}/api/layout`, { headers: { 'x-desk-user': who } })).json();
const rects = (p = page) => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#systemMain [data-machine], #systemMain .sysslot')].map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.machine ? `m:${e.dataset.machine}` : e.classList.contains('sysslot-usage') ? 'usage' : 'tokens', { l: r.left, t: r.top + document.getElementById('systemMain').scrollTop + scrollY, w: r.width, h: r.height }]; })));
const over = (r) => { const e = Object.entries(r); return e.flatMap(([i, a], n) => e.slice(n + 1).filter(([, b]) => a.l < b.l + b.w - 1 && b.l < a.l + a.w - 1 && a.t < b.t + b.h - 1 && b.t < a.t + a.h - 1).map(([j]) => `${i} on ${j}`)); };
const far = (a, b, but = []) => Math.max(...Object.keys(a).filter((k) => !but.includes(k)).flatMap((k) => ['l', 't'].map((e) => Math.abs(a[k][e] - b[k][e])).concat(Math.abs(a[k].l + a[k].w - b[k].l - b[k].w), Math.abs(a[k].t + a[k].h - b[k].t - b[k].h))));
const same = (a, b, why, px = 1) => must(Object.keys(a).length === Object.keys(b).length && far(a, b) <= px, `${why}: ${far(a, b).toFixed(1)} px off`);
const card = (id, p = page) => p.locator(`#systemMain [data-card="${id}"]`); const head = (id, p = page) => card(id, p).locator('.syshead, .sysu-head').first();
const ready = async (p = page) => { for (const m of ['mac', 'QServer']) await p.waitForSelector(`#systemMain [data-machine="${m}"] .syscore`); await p.waitForSelector('#systemMain .sysu-usage .sysu-head'); await p.waitForTimeout(300); };
const open = async (user, { size = { width: 1920, height: 1080 }, video = false, url = BASE } = {}) => {
  const ctx = await browser.newContext({ viewport: size, ...(video ? { recordVideo: { dir: join(SHOTS, 't0218-video'), size } } : {}) });
  await ctx.addInitScript((u) => { try { if (u && !localStorage.getItem('desk-user')) localStorage.setItem('desk-user', u); } catch { /* none */ }
    const see = () => { const c = document.querySelector('#systemMain [data-card^="m:"]'); if (c && c.getBoundingClientRect().height > 0) { globalThis.firstPaintGrid = document.getElementById('systemMain').hasAttribute('data-grid-on'); return; } requestAnimationFrame(see); }; requestAnimationFrame(see); }, user);
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { const at = m.location()?.url ?? ''; if (new URL(at || BASE).pathname === '/api/prompts' && /40[34]/.test(m.text())) return; /* by design: prompts are for owners (403), and off on the public address (404) */ if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)\.com/.test(at)) errors.push(`${m.text()} ${at}`); });
  if (url === BASE) { await p.goto(`${BASE}/#machines`); await p.bringToFront(); await ready(p); } return p;
};
const mid = async (loc) => { await loc.scrollIntoViewIfNeeded(); const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const drag = async (loc, dx, dy, { p = page, hold = null, shotAt = null } = {}) => { const a = await mid(loc); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(a.x + dx / 2, a.y + dy / 2, { steps: 6 }); if (hold) await hold(); await p.mouse.move(a.x + dx, a.y + dy, { steps: 6 }); if (shotAt) await shotAt(); await p.mouse.up(); await p.waitForTimeout(60); };
const saved = (p, act) => Promise.all([p.waitForResponse((r) => r.url().endsWith('/api/layout') && r.request().method() === 'POST' && r.ok(), { timeout: 5000 }), act()]);
let first, moved, sized;
try {
  browser = await chromium.launch();
  await serve(WT); page = await open('owner1', { video: true });

  await step('01 nothing saved: two machine cards on the left, usage on the right in full height, top token use under the cards', async () => {
    first = await rects(); must(Object.keys(first).length === 4, `cards ${Object.keys(first)}`);
    const q = first['m:QServer'], m = first['m:mac'], u = first.usage, k = first.tokens; must(Math.abs(q.t - m.t) <= 1 && Math.abs(q.t - u.t) <= 1, 'one top edge'); must(q.l + q.w < m.l && m.l + m.w < u.l, 'QServer, Mac, usage from left to right'); must(q.w <= 655 && q.h <= 464 && m.w <= 655 && m.h <= 464, `machine cards ${q.w}x${q.h}`);
    must(k.t > q.t + q.h && Math.abs(k.l - q.l) <= 1 && Math.abs(k.l + k.w - m.l - m.w) <= 1, 'top token use under both'); must(u.t + u.h > 1000 && Math.abs(u.t + u.h - k.t - k.h) <= 1, 'usage goes down to the end');
    must(!(await page.locator('#systemMain[data-grid-on]').count()), 'a grid without a change'); must((await layout()).rev === 0, 'opening the page wrote a layout'); await page.mouse.move(5, 5); await shot('machines-default');
  });
  await step('02 the usage card is dropped on the Mac card: it stays there, the Mac card goes down, nobody else moves', async () => {
    await saved(page, () => drag(head('usage'), first['m:mac'].l - first.usage.l, -(first.usage.t - first['m:mac'].t))); moved = await rects();
    must(over(moved).length === 0, over(moved).join()); must(Math.abs(moved.usage.l - first['m:mac'].l) <= 32 && Math.abs(moved.usage.t - first['m:mac'].t) <= 32, `usage is at ${JSON.stringify(moved.usage)}`);
    must(moved['m:mac'].t >= moved.usage.t + moved.usage.h, 'the Mac card is under it'); const o = far({ q: first['m:QServer'] }, { q: moved['m:QServer'] }); must(o <= 32, `the other card moved ${o} px`); await page.mouse.move(5, 5); await shot('machines-moved');
    must(Object.keys((await layout()).pages.system).length === 4, 'four cells are saved');
  });
  await step('03 reload: the same places, already at the first paint', async () => { await page.reload(); await ready(); same(moved, await rects(), 'after the reload'); must(await page.evaluate(() => globalThis.firstPaintGrid === true), 'the first look was painted first'); });
  await step('04 the corner of the QServer card makes it smaller, its content scrolls inside', async () => {
    await page.locator('#systemMain').evaluate((e) => { e.scrollTop = 0; }); const a = moved['m:QServer']; await saved(page, () => drag(card('m:QServer').locator('[data-edge="se"]'), -a.w * 0.34, -200)); sized = await rects(); const b = sized['m:QServer'];
    must(b.w < a.w - 100 && b.h < a.h - 130, `size ${b.w}x${b.h} from ${a.w}x${a.h}`); must(over(sized).length === 0, over(sized).join()); same({ u: moved.usage, m: moved['m:mac'] }, { u: sized.usage, m: sized['m:mac'] }, 'a smaller card moves nobody'); await page.mouse.move(5, 5); await shot('machines-resized');
    const cut = await card('m:QServer').evaluate((c) => c.scrollWidth > c.clientWidth + 1); must(!cut, 'content is cut off at the side'); const body = await card('m:QServer').locator('.syscardbody').evaluate((c) => getComputedStyle(c).overflowY); must(body === 'auto', `card body overflow ${body}`);
    const short = await page.locator('#systemMain .sysdiskv').evaluateAll((a) => a.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent)); must(!short.length, `disk numbers cut off: ${short}`);
  });
  await step('05 a card put far below stays there, with free space above it; it is there after a reload', async () => {
    await page.locator('#systemMain').evaluate((e) => { e.scrollTop = 0; }); const t0 = (await rects()).tokens; await head('tokens').focus(); await saved(page, async () => { for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown'); }); const r = await rects(); must(Math.abs(r.tokens.t - t0.t - 320) <= 2, `moved ${r.tokens.t - t0.t} px, want 5 cells of 64`); must(over(r).length === 0, over(r).join());
    await page.waitForTimeout(500); await page.reload(); await ready(); same(r, await rects(), 'after the reload'); sized = r;
  });
  await step('06 two refreshes land in the middle of a drag: the card stays under the pointer to the end', async () => {
    await page.locator('#systemMain').evaluate((e) => { e.scrollTop = 0; }); const a = (await rects())['m:QServer']; const fresh = () => page.waitForResponse((r) => new URL(r.url()).pathname === '/api/system', { timeout: 15000 });
    await saved(page, () => drag(head('m:QServer'), 0, 256, { hold: async () => { await fresh(); await fresh(); await page.waitForTimeout(100); must(await page.locator('body.moving').count() === 1, 'the refresh ended the drag'); } }));
    const r = await rects(); must(Math.abs(r['m:QServer'].t - a.t - 256) <= 33, `moved ${r['m:QServer'].t - a.t} px, want 256`); must(over(r).length === 0, over(r).join()); await fresh(); await page.waitForTimeout(150); same(r, await rects(), 'after the next refresh'); sized = r;
  });
  await step('07 another person on this browser has the first look; the first person\'s cards come back', async () => {
    const be = async (u) => { await page.evaluate((v) => localStorage.setItem('desk-user', v), u); await page.reload(); await ready(); must(await page.locator('#me').inputValue() === u, `the page is not ${u}`); }; await be('person2'); must(!(await page.locator('#systemMain[data-grid-on]').count()), 'person2 sees moved cards'); same(first, await rects(), 'the look of person2'); must((await layout('person2')).rev === 0, 'person2 has a record');
    await be('owner1'); same(sized, await rects(), 'back to owner1');
  });
  await step('08 another browser of the same person shows the same; two open pages both keep their change', async () => {
    const q = await open('owner1'); same(sized, await rects(q), 'the other browser'); await saved(q, async () => { await head('usage', q).focus(); await q.keyboard.press('ArrowLeft'); }); await page.bringToFront(); await saved(page, async () => { await head('tokens').focus(); await page.keyboard.press('ArrowDown'); });
    await q.context().close(); await page.reload(); await ready(); const r = await rects(); must(r.usage.l < sized.usage.l - 60, 'the change of the other page is lost'); must(r.tokens.t > sized.tokens.t + 60, 'the change of this page is lost'); must(over(r).length === 0, over(r).join()); sized = r;
  });
  await step('09 with keys alone: a visible ring, an arrow is one cell, Esc gives it back', async () => {
    await page.keyboard.press('Tab'); await card('usage').locator('[data-edge="s"]').focus(); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab'); await card('usage').locator('[data-edge="s"]').focus(); const ring = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return `${s.outlineStyle} ${s.outlineWidth}`; }); must(/solid [2-9]px/.test(ring), `ring ${ring}`);
    const a = (await rects()).usage.h; await page.keyboard.press('ArrowDown'); await page.waitForTimeout(80); must(Math.abs((await rects()).usage.h - a - 64) <= 1, 'one cell higher'); await page.keyboard.press('Escape'); await page.waitForTimeout(80); must(Math.abs((await rects()).usage.h - a) <= 1, 'Esc gives it back'); must(await page.locator('#systemMain').isVisible(), 'the page is still open');
  });
  await step('10 a click on a head, a sort button or a group chip moves nothing and works', async () => {
    await page.waitForTimeout(600); const r = await rects(), rev = (await layout()).rev; await head('m:mac').click(); const sort = card('m:mac').locator('button[data-sort="mem"]'); await sort.scrollIntoViewIfNeeded(); await sort.click(); must(await card('m:mac').locator('th[aria-sort="descending"]').textContent() === 'Mem %', 'the table is not sorted');
    const chip = card('m:mac').locator('.syschip').first(); await chip.click(); must(await card('m:mac').locator('.syschip[aria-pressed="true"]').count() === 1, 'the chip is not on'); await chip.click(); await page.waitForTimeout(600); same(r, await rects(), 'after clicks'); must((await layout()).rev === rev, 'a click wrote a layout');
  });
  await step('11 1366, 1024 and 700 wide: all cards inside, no overlap, the saved layout unchanged', async () => {
    const before = await layout(); for (const [width, height] of [[1366, 768], [1024, 768]]) { await page.setViewportSize({ width, height }); await page.waitForTimeout(400); const r = await rects(); must(over(r).length === 0, `${width}: ${over(r).join()}`); for (const [k, c] of Object.entries(r)) must(c.l >= 0 && c.l + c.w <= width, `${width}: ${k} ends at ${c.l + c.w}`); await page.screenshot({ path: join(SHOTS, `t0218-machines-moved-${width}.png`) }); }
    await page.setViewportSize({ width: 700, height: 900 }); await page.waitForTimeout(300); must(await page.locator('.pane-handle').count() === 0, 'handles on a phone'); must(await page.locator('#systemMain[data-grid-on]').count() === 0, 'a grid on a phone'); must(!(await page.locator('#layoutReset').isVisible()), 'a reset button on a phone');
    await page.setViewportSize({ width: 1920, height: 1080 }); await page.waitForTimeout(400); same(sized, await rects(), 'back at 1920'); must(JSON.stringify(await layout()) === JSON.stringify(before), 'the saved layout changed');
  });
  await step('12 the public address: signed in as person2, own cards only; a forged name changes nothing for owner1', async () => {
    const mine = await layout(), p = await open('', { url: PUBLIC }); await p.goto(`${PUBLIC}/login`); await p.fill('#u', 'person2'); await p.fill('#p', 'pass for person2 1234'); await p.click('#b'); await p.waitForURL((u) => u.pathname === '/'); await p.goto(`${PUBLIC}/#machines`); await p.reload(); await ready(p);
    must(!(await p.locator('#systemMain[data-grid-on]').count()), 'person2 sees a moved card'); await saved(p, () => drag(head('usage', p), 0, 128, { p })); must((await layout('person2')).rev === 1, 'the move of person2 is not saved');
    const forged = await p.evaluate(async () => { const h = { 'content-type': 'application/json', 'x-desk-user': 'owner1' }; const g = await (await fetch('/api/layout', { headers: h })).json(); const s = await (await fetch('/api/layout', { method: 'POST', headers: h, body: JSON.stringify({ reset: 'all', who: 'owner1', user: 'owner1' }) })).json(); return [g.who, s.who]; }); must(forged.join() === 'person2,person2', `answered as ${forged}`);
    must(JSON.stringify(await layout()) === JSON.stringify(mine), 'the layout of owner1 changed'); must((await fetch(`${PUBLIC}/api/layout`, { headers: { 'x-desk-user': 'owner1' } })).status === 401, 'answered without a sign-in'); await p.context().close();
  });
  await step('13 day look with moved cards', async () => { await topTheme(page, 'light'); await page.waitForTimeout(300); await shot('machines-day'); await topTheme(page, 'dark'); });
  await step('14 the reset menu brings back the start layout, also after a reload; then a first drag at 1366', async () => {
    await page.locator('#systemMain').evaluate((e) => { e.scrollTop = 0; }); await page.click('#setBtn'); await page.waitForSelector('[data-testid="set-layout-reset"]'); must(((await page.locator('[data-testid="set-layout-reset"]').textContent()) ?? '').trim() === 'Reset layout of all pages', 'the Settings row (T-0449 C6: no menu, no This page)'); await page.goBack(); await shot('reset-row');
    await saved(page, () => resetLayout(page)); await page.waitForTimeout(200); same(first, await rects(), 'after the reset'); await page.reload(); await ready(); same(first, await rects(), 'after the reload'); must(!Object.keys((await layout()).pages.system ?? {}).length, 'cells are still saved');
    await page.setViewportSize({ width: 1366, height: 768 }); await page.waitForTimeout(400); const small = await rects(); await saved(page, () => drag(head('tokens'), 0, 192)); const r = await rects(), off = far(small, r, ['tokens']); must(off <= 32.01, `the first drag at 1366 moved another card ${off} px`); must(over(r).length === 0, over(r).join());
  });
  await step('15 no error on the page in any step', async () => { must(errors.length === 0, errors.slice(0, 3).join(' | ')); });
} catch (e) { total++; console.log(`FAIL setup: ${e.message}`); } finally {
  await page?.context().close().catch(() => {}); await browser?.close().catch(() => {}); await stop(); stub.close(); rmSync(SCR, { recursive: true, force: true });
}
console.log(`steps passed: ${passed} of ${total}; shots in ${SHOTS}`); process.exit(passed === total && total === 15 ? 0 : 1);
