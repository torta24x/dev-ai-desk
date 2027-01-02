// DSK-E01..E14 e2e [sev:high] Dev Desk T-0120: the redesign (dark default, one tab bar, one button system) on a scratch stack.
// red on bc500e6: E09 (ArrowRight x5 lands on actBtn), E13 (body colours 16,20,24 and 251,252,253 against the pinned 15,17,20 and 246,247,249), E14 (a 404 on /api/prompts in the console); the same on the merged page.
// Delta 2026-12-29 (T-0333, class b): Threads and Prompts are off unless the config says tabs: {prompts, threads}; the fixture config now says so. What the steps check is unchanged.
// Delta 2026-12-29 (T-0324, class b): the narrow card is not shown any more (D11); the steps that pressed it press the side tab #stripL (Board) or #stripR (Activity). What they check is unchanged.
// Run: WT=<checkout to serve> MODE=before|after node e2e/desk-redesign.mjs     (WT defaults to this script's worktree, MODE to after)
// MODE=before: only the 8 screenshots into shots/before (stack on 5121). MODE=after: 8 + the light shot into shots/after, then 14 steps (stack on 5120).
// Never reads or writes the real ~/.claude, never touches the live desk (4780 / 4800). The after stack is left running.
import { createRequire } from 'node:module';
import { rmSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, openSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import { theme as topTheme } from '../test/helpers/top-bar.mjs'; // T-0449: one theme button, pressed by its test id
const require = createRequire('/home/person/code/AC_ERP/node_modules/@playwright/test/');
const { chromium } = require('@playwright/test');

const MODE = process.env.MODE === 'before' ? 'before' : 'after';
const WT = process.env.WT ?? join(dirname(fileURLToPath(import.meta.url)), '..');
const { openStore } = await import(join(WT, 'src/store.mjs'));
const { listAgents } = await import(join(WT, 'src/collector.mjs'));
const SCR = '/home/person/code/my-ops/scratch/t0120';
const PORT = MODE === 'after' ? 5120 : 5121;
const HOME = join(SCR, `home-${MODE}`), DESK = join(SCR, `desk-${MODE}`);
const SHOTS = join(SCR, 'shots', MODE);
const PIDF = join(SCR, `stack-${MODE}.pid`), LOGF = join(SCR, `stack-${MODE}.log`);
const FLOWFILE = join(HOME, '.claude', 'hooks', 'chain-flow');
const BASE = `http://127.0.0.1:${PORT}`;
const MIN = 60_000;

// stop our own earlier stack for this mode (only the pid we wrote ourselves)
try { process.kill(Number(readFileSync(PIDF, 'utf8')), 'SIGTERM'); await sleep(800); } catch { /* none */ }

// ---- fresh folders, seeded before the server starts ----
rmSync(DESK, { recursive: true, force: true }); rmSync(HOME, { recursive: true, force: true }); rmSync(SHOTS, { recursive: true, force: true });
mkdirSync(dirname(FLOWFILE), { recursive: true }); mkdirSync(DESK, { recursive: true }); mkdirSync(SHOTS, { recursive: true });
writeFileSync(FLOWFILE, 'medium\n');
const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8'));
Object.assign(cfg, { tabs: { prompts: true, threads: true }, users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], host: '0.0.0.0', allowedHosts: ['192.168.1.50'] });
delete cfg.repos; cfg.loginCommand = ['/bin/true']; // a fake command only switches the Accounts page on (it is never run; no sign-in file exists under the fake HOME)
writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));
const store = openStore(join(DESK, 'desk.sqlite'), cfg);
const SEED = [ // name, status, repo, feature, priority
  ['Fix the login redirect', 'inbox', 'dev-desk', 'Board', 'normal'], ['Add a dark theme toggle', 'inbox', 'ac-erp', 'Flow', 'high'], ['Tidy the readme', 'inbox', 'dev-desk', 'Board', 'low'],
  ['Cache the usage read', 'ready', 'dev-desk', 'Flow', 'normal'], ['Rename the threads dialog', 'ready', 'ac-erp', 'Board', 'normal'],
  ['Slim the tab bar', 'building', 'dev-desk', 'Board', 'normal'], ['Flow graph legend', 'building', 'ac-erp', 'Flow', 'normal'],
  ['Pause sheet copy', 'paused', 'dev-desk', 'Board', 'normal'],
  ['Header spacing', 'review', 'dev-desk', 'Board', 'normal'], ['Accounts restart table', 'review', 'ac-erp', 'Flow', 'normal'],
  ['Trial usage cards', 'waiting_owner', 'dev-desk', 'Flow', 'normal'], ['Filter sheet', 'waiting_owner', 'ac-erp', 'Board', 'normal'],
  ['Chain flow switch', 'done', 'dev-desk', 'Flow', 'normal'], ['Card quick look', 'done', 'ac-erp', 'Board', 'normal'],
];
const keys = SEED.map(([name, , repo, feature, priority]) => store.createTicket({ ownerWords: name, repo, version: 'v1', category: 'ui', feature, priority }, 'owner').key);
store.update(keys[1], { fields: { blocker: { what: 'Needs the brand colour', evidence: 'two candidates', solution: 'pick one', word: 'blue' } } }, 'owner');
store.close();
const N = Date.now();
const db = new DatabaseSync(join(DESK, 'desk.sqlite'));
SEED.forEach(([, status], i) => db.prepare('UPDATE tickets SET status=? WHERE id=?').run(status, i + 1));
listAgents(db);
const ins = db.prepare(`INSERT INTO flow_agent (id, session, parent, kind, name, description, ticket, model, state, prompt, files, tokens, by_model, context, started, last, seen_at, machine)
  VALUES (?,?,?,?,?,?,?,?,?,?,'[]','{}','{}',0,?,?,?,?)`);
const M = { fable: 'claude-fable-5-2', opus: 'claude-opus-5-5', sonnet: 'claude-sonnet-5-5', haiku: 'claude-haiku-4-5' };
let n = 0;
const agent = (name, ticket, model, minAgo) => { const s = N - minAgo * MIN; ins.run(`e2e${++n}`, 'S0', 'S0', 'helper', name, name, ticket, M[model], 'ended', null, s, s + 60_000, N, null); };
agent('plan T-0001 r1: a', 'T-0001', 'fable', 95); agent('check T-0001 r1: a', 'T-0001', 'fable', 93); agent('build T-0001: W1 a', 'T-0001', 'sonnet', 90);
agent('plan T-0002 r1: b', 'T-0002', 'fable', 50); agent('check T-0002 r1: b', 'T-0002', 'opus', 48); agent('build T-0002: W1 b', 'T-0002', 'sonnet', 45);
agent('test T-0002: W1 b', 'T-0002', 'sonnet', 45); agent('run T-0002 r1: W1 b', 'T-0002', 'haiku', 40); agent('build T-0002: W2 b', 'T-0002', 'opus', 44);
db.close();
writeFileSync(join(DESK, 'chain-flow-log.jsonl'), JSON.stringify({ at: N - 60 * MIN, flow: 'medium', by: 'owner' }) + '\n');

// ---- the stack, detached; fake HOME and fake desk folder ----
const logFd = openSync(LOGF, 'w');
const child = spawn('node', ['--no-warnings', 'src/server.mjs'], { cwd: WT, detached: true, stdio: ['ignore', logFd, logFd],
  env: { ...process.env, HOME, DESK_HOME: DESK, DESK_PORT: String(PORT) } });
child.unref(); writeFileSync(PIDF, String(child.pid));
for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/board', { headers: { 'x-desk-user': 'owner' } })).ok) break; } catch { /* not yet */ } await sleep(500); }

const browser = await chromium.launch();
const consoleErrors = [];
const USAGE = { readAt: new Date(N - 10 * MIN).toISOString(), refreshMinutes: 30, orgs: [
  { orgId: 'org-trial-two-alex', company: 'Two Alex', emails: ['alex@example.com'], endsAt: new Date(N + 3 * 864e5).toISOString(), signIns: 4, internal: 7, failed: 2, lastSignIn: new Date(N - 3600e3).toISOString(), created: 3, edited: 5, viewed: 12, clicks: 'not tracked', lastActivity: new Date(N - 1800e3).toISOString(),
    daily: [6, 5, 4, 3, 2, 1, 0].map((d, i) => ({ day: new Date(N - d * 864e5).toISOString().slice(0, 10), signIns: i === 6 ? 2 : 0, actions: i === 6 ? 8 : i, views: i === 5 ? 3 : 0 })) },
  { orgId: 'org-trial-two-raymond', company: null, endsAt: null, signIns: 0, lastSignIn: null, created: 0, edited: 0, viewed: 0, clicks: 'not tracked', lastActivity: null, daily: [] },
] };
const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
async function mk(opts = {}, { usage = USAGE, flow = null, activity = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, colorScheme: 'dark', ...opts });
  await ctx.route('**/api/usage', (r) => r.fulfill(json(usage)));
  if (flow) await ctx.route('**/api/chainflow', (r) => r.fulfill(json(flow)));
  if (activity) await ctx.route('**/api/activity', (r) => r.fulfill(json(activity)));
  // /api/accounts/live reads the live sign-in file under the fake HOME; there is none, so the desk never calls the network: not routed.
  ctx.on('page', (p) => {
    p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text() + (m.location()?.url ?? '')) && !(/403/.test(m.text()) && /\/api\/board$/.test(m.location()?.url ?? ''))) consoleErrors.push(`${m.text()} @${m.location()?.url ?? ''}`); });
    p.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));
  });
  return ctx;
}
async function openPage(ctx) {
  const p = await ctx.newPage(); await p.goto(BASE + '/', { waitUntil: 'load' });
  await p.waitForSelector('#board .card', { timeout: 20000 }); await p.waitForTimeout(900);
  return p;
}

// ---- the in-page probe: everything the steps judge, collected per screen ----
const PROBE = () => {
  const SKIP = new Set(['SCRIPT', 'STYLE', 'OPTION', 'OPTGROUP', 'TITLE', 'HEAD', 'NOSCRIPT']);
  const desc = (e) => (e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + [...(e.classList ?? [])].map((c) => '.' + c).join('')) + ((e.textContent ?? '').trim() ? `("${e.textContent.trim().replace(/\s+/g, ' ').slice(0, 18)}")` : '');
  const vis = (e) => { const r = e.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return false; const cs = getComputedStyle(e); return cs.visibility === 'visible' && cs.display !== 'none'; };
  const own = (e) => [...e.childNodes].filter((x) => x.nodeType === 3 && x.textContent.trim()).map((x) => x.textContent.trim()).join(' ');
  const num = (x) => (String(x).endsWith('%') ? parseFloat(x) / 100 : parseFloat(x));
  const parse = (c) => {
    let m = /^rgba?\(([^)]+)\)/.exec(c); if (m) { const p = m[1].split(/[ ,/]+/).filter(Boolean).map(num); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
    m = /^color\(srgb ([^)]+)\)/.exec(c); if (m) { const p = m[1].split(/[ /]+/).filter(Boolean).map(num); return [p[0] * 255, p[1] * 255, p[2] * 255, p.length > 3 ? p[3] : 1]; }
    return null;
  };
  const over = (top, under) => { const a = top[3]; return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1); };
  const bgOf = (e) => { const layers = []; for (let n = e; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } }
    let base = [255, 255, 255, 1]; if (layers.length && layers.at(-1)[3] >= 1) base = layers.pop(); for (const l of layers.reverse()) base = over(l, base); return base; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const out = { controls: [], fonts: [], contrast: [], texts: [], hdr: [], centers: [], unparsed: [] };
  const all = [...document.querySelectorAll('body, body *')].filter((e) => !SKIP.has(e.tagName));
  const exemptCtl = '.frow, .value, .card, .dcard, textarea';
  for (const e of document.querySelectorAll('button, select, input:not([type=checkbox]):not([type=radio]):not([type=hidden])')) {
    if (!vis(e) || e.matches(exemptCtl)) continue;
    const h = e.getBoundingClientRect().height; if (Math.abs(h - 28) > 0.5 && Math.abs(h - 32) > 0.5) out.controls.push(`${desc(e)} h=${h.toFixed(1)}`);
  }
  for (const e of all) {
    if (!vis(e)) continue; const t = own(e); if (!t) continue;
    out.texts.push(t);
    const cs = getComputedStyle(e); const fs = parseFloat(cs.fontSize);
    if (![12, 13, 14, 15, 17, 20].includes(fs)) out.fonts.push(`${desc(e)} ${cs.fontSize}`);
    if (e.closest('svg') || e.matches(':disabled') || e.closest(':disabled') || e.closest('.fnode.ended')) continue;
    const fg = parse(cs.color); if (!fg) { out.unparsed.push(`${desc(e)} ${cs.color}`); continue; }
    const bg = bgOf(e); const f = over(fg, bg); const a = lum(f), b = lum(bg); const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (ratio < 4.5) out.contrast.push(`${desc(e)} ${ratio.toFixed(2)}`);
  }
  for (const r of ['body > header', '.filters', '.ftoolbar']) for (const c of ['.path', '.muted', '.fsub', '.usub']) for (const e of document.querySelectorAll(`${r} ${c}`)) if (vis(e)) out.hdr.push(desc(e));
  const dt = document.getElementById('deskTab'); if (dt) { const cy = (e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; }; const t0 = cy(dt);
    for (const e of document.querySelectorAll('body > header button, body > header select, body > header input')) if (vis(e) && Math.abs(cy(e) - t0) > 1) out.centers.push(`${desc(e)} dy=${(cy(e) - t0).toFixed(1)}`); }
  return out;
};

const R = {}; // per screen probe results
const M2 = { colTop: {}, misc: {} };
const closeAll = async (p) => { for (let i = 0; i < 3; i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(150); } await p.evaluate(() => { const d = document.getElementById('dlg'); if (d?.open) d.close(); }); await p.waitForTimeout(200); };
const showDesk = async (p) => { if (await p.$('[data-card="board"].narrow')) await p.click('#stripL'); await p.waitForSelector('#board .col'); await p.waitForTimeout(500); };
const topOf = (p, sel) => p.evaluate((s) => document.querySelector(s)?.getBoundingClientRect().top ?? null, sel);
async function screen(p, name, fn, { probe = true, dir = SHOTS } = {}) {
  try {
    await fn();
    if (MODE === 'after' && probe) R[name] = await p.evaluate(PROBE);
    await p.screenshot({ path: join(dir, name + '.png') });
  } catch (e) { (R.errors ??= []).push(`${name}: ${String(e.message).split('\n')[0]}`); await closeAll(p).catch(() => {}); }
}

// ---- the tour: the 8 screens ----
const ctx = await mk();
const page = await openPage(ctx);
await screen(page, '01-desk-board', async () => { await showDesk(page); M2.deskBodyFont = await page.evaluate(() => getComputedStyle(document.body).fontSize); });
await screen(page, '06-ticket-panel', async () => { await page.click('#board .card'); await page.waitForSelector('.panel.open'); await page.waitForTimeout(500); });
await closeAll(page);
await screen(page, '07-new-ticket', async () => {
  await page.click('#newBtn'); await page.waitForSelector('dialog[open] textarea'); await page.waitForTimeout(400);
  if (MODE === 'after') {
    const cancel = page.locator('dialog[open] button', { hasText: /^Cancel$/ }).first();
    const bg = () => cancel.evaluate((b) => getComputedStyle(b).backgroundColor);
    M2.cancelBg = await bg(); await cancel.hover(); await page.waitForTimeout(350); M2.cancelHover = await bg(); await page.mouse.move(5, 600);
  }
});
await closeAll(page);
await screen(page, '03-threads-dialog', async () => { await page.click('#actBtn'); await page.waitForSelector('dialog[open] .threads'); await page.waitForTimeout(400); });
await closeAll(page);
await screen(page, '04-accounts-dialog', async () => { await page.click('#accBtn'); await page.waitForSelector('dialog[open] #accLive'); await page.waitForTimeout(400); });
await closeAll(page);
await screen(page, '08-filters-open', async () => {
  const open = () => page.evaluate(() => document.getElementById('filtBtn').getAttribute('aria-expanded') === 'true');
  if (await open()) { await page.click('#filtBtn'); await page.waitForTimeout(400); }
  M2.colTop.closed = await topOf(page, '#board .col');
  await page.click('#filtBtn'); await page.waitForTimeout(500);
  M2.colTop.open = await topOf(page, '#board .col');
});
if (MODE === 'after') { // the Pause sheet text, from a building ticket's move to Paused (probed for E08 only, no shot)
  try {
    await closeAll(page); await showDesk(page);
    await page.locator('#board .col[data-status="building"] .card').first().focus(); await page.keyboard.press('m'); await page.waitForSelector('.menu');
    await page.locator('.menu button.mok', { hasText: /Paused/ }).first().click(); await page.waitForSelector('dialog[open]'); await page.waitForTimeout(400);
    R.pauseTexts = (await page.evaluate(PROBE)).texts;
  } catch (e) { (R.errors ??= []).push('pause sheet: ' + String(e.message).split('\n')[0]); }
  await closeAll(page);
}
await screen(page, '02-activity-flow', async () => {
  await closeAll(page);
  if (await page.$('[data-card="activity"].narrow')) await page.click('#stripR');
  await page.waitForSelector('.fstage'); await page.waitForTimeout(1800);
  M2.colTop.activity = await topOf(page, '.fstage');
});
await screen(page, '05-trial-usage', async () => { await page.click('#usageTab'); await page.waitForSelector('.ugrid'); await page.waitForTimeout(600); M2.colTop.usage = await topOf(page, '.ugrid'); });
await page.click('#deskTab').catch(() => {});

if (MODE === 'before') {
  await browser.close();
  try { process.kill(child.pid, 'SIGTERM'); } catch { /* gone */ }
  console.log(`before shots: ${readdirSync(SHOTS).length} files in ${SHOTS}`);
  if (R.errors) console.log(R.errors.join('\n'));
  process.exit(0);
}

// ---- the light desk (09) and the theme steps (E13) ----
const L = {};
{
  const lctx = await mk({ colorScheme: 'light' }); const lp = await openPage(lctx);
  try {
    L.bodyBg = await lp.evaluate(() => getComputedStyle(document.body).backgroundColor);
    if (await lp.$('[data-card="activity"].narrow')) await lp.click('#stripR');
    await lp.waitForSelector('.fstage'); await lp.waitForSelector('[data-show="all"]'); await lp.click('[data-show="all"]'); await lp.waitForSelector('.mbadge', { timeout: 15000 });
    L.mbadge = await lp.evaluate(() => getComputedStyle(document.querySelector('.mbadge')).color);
    await showDesk(lp);
    // T-0449 C4: the button has no aria-pressed; the state is data-theme (same question: was it night before the click)
    if ((await lp.evaluate(() => document.documentElement.dataset.theme)) !== 'dark') (R.errors ??= []).push('light: the page is not dark before the click');
    await topTheme(lp, 'light'); await lp.waitForTimeout(500);
    L.attr = await lp.evaluate(() => document.documentElement.getAttribute('data-theme'));
    L.lightBg = await lp.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await lp.reload({ waitUntil: 'load' }); await lp.waitForSelector('#board .card'); await lp.waitForTimeout(900);
    L.attrAfter = await lp.evaluate(() => document.documentElement.getAttribute('data-theme'));
    L.bgAfter = await lp.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await showDesk(lp);
    R['09-desk-light'] = await lp.evaluate(PROBE);
  } catch (e) { (R.errors ??= []).push('light: ' + String(e.message).split('\n')[0]); }
  await lp.screenshot({ path: join(SHOTS, '09-desk-light.png') }).catch(() => {});
  const bctx = await mk({ colorScheme: 'light' }); await bctx.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('storage blocked'); } }); });
  const before = consoleErrors.length;
  try { const bp = await bctx.newPage(); await bp.goto(BASE + '/', { waitUntil: 'load' }); await bp.waitForSelector('#board .card', { timeout: 15000 }); await bp.waitForTimeout(900);
    L.blockedBg = await bp.evaluate(() => getComputedStyle(document.body).backgroundColor); } catch (e) { L.blockedErr = String(e.message).split('\n')[0]; }
  L.blockedErrors = consoleErrors.slice(before).filter((x) => /^pageerror/.test(x)); // the throwing storage is this page's own doing: only uncaught errors count
  await lctx.close(); await bctx.close();
}

// ---- the steps ----
let passed = 0;
async function step(name, fn) { try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).slice(0, 900)}`); } }
const rgb = (s) => String(s).replace(/\s+/g, '');
const eq = (a, b, w) => { if (rgb(a) !== rgb(b)) throw new Error(`${w}: got ${a} want ${b}`); };
const DARK = ['01-desk-board', '02-activity-flow', '03-threads-dialog', '04-accounts-dialog', '05-trial-usage', '06-ticket-panel', '07-new-ticket', '08-filters-open'];
const gather = (key, names = DARK) => names.flatMap((s) => (R[s]?.[key] ?? []).map((x) => `[${s.slice(0, 2)}] ${x}`).concat(R[s] ? [] : [`[${s.slice(0, 2)}] no probe`]));
const must = (list, what) => { if (list.length) throw new Error(`${what}: ${list.length} offenders: ${[...new Set(list)].slice(0, 8).join(' | ')}`); };
const pct = (v) => (v == null ? 'n/a' : (v / 1080 * 100).toFixed(1));

await step('E01 9 shots, each over 10 kB', async () => {
  const files = readdirSync(SHOTS).filter((f) => f.endsWith('.png')); const small = files.filter((f) => statSync(join(SHOTS, f)).size <= 10_240);
  if (files.length !== 9 || small.length) throw new Error(`files ${files.length} of 9; small: ${small.join(', ')}; errors: ${(R.errors ?? []).join(' | ')}`);
});
await step('E02 work area starts under 15%', async () => {
  const { colTop: c } = M2; console.log(`working area starts at: desk ${pct(c.closed)}% | activity ${pct(c.activity)}% | usage ${pct(c.usage)}%`);
  const bad = Object.entries({ desk: c.closed, activity: c.activity, usage: c.usage }).filter(([, v]) => !(v < 162)).map(([k, v]) => `${k} top=${v}`);
  if (c.open !== c.closed) bad.push(`filters moved the board: ${c.closed} -> ${c.open}`);
  must(bad, 'work area');
});
await step('E03 controls are 28 or 32 high', async () => must(gather('controls'), 'controls'));
await step('E04 tab bar', async () => {
  const t = await page.evaluate(() => ['deskTab', 'actBtn', 'accBtn', 'usageTab'].map((id) => { const b = document.getElementById(id), cs = getComputedStyle(b);
    return { id, h: b.getBoundingClientRect().height, fs: cs.fontSize, pad: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].join(' '), br: cs.borderRadius, fw: cs.fontWeight, color: cs.color, bg: cs.backgroundColor,
      sel: b.getAttribute('aria-selected') === 'true', text: b.textContent.trim().replace(/\s+/g, ' '), inner: b.innerText.trim().replace(/\s+/g, ' ') }; }));
  const bad = []; const same = (k, list) => { if (new Set(list.map((x) => x[k])).size > 1) bad.push(`${k} differs: ${list.map((x) => `${x.id}=${x[k]}`).join(', ')}`); };
  for (const x of t) if (Math.abs(x.h - 32) > 0.5) bad.push(`${x.id} height ${x.h}`);
  for (const x of t) if (x.fs !== '14px') bad.push(`${x.id} font-size ${x.fs}`);
  for (const k of ['pad', 'br']) same(k, t);
  const un = t.filter((x) => !x.sel), se = t.filter((x) => x.sel);
  for (const k of ['fw', 'color', 'bg']) same(k, un);
  if (se.length !== 1) bad.push(`selected tabs: ${se.length}`); else { if (se[0].bg === un[0].bg) bad.push('selected bg equals unselected'); if (se[0].fw === un[0].fw) bad.push('selected weight equals unselected'); }
  const ok = (id, re) => { const x = t.find((y) => y.id === id); if (!re.test(x.text) && !re.test(x.inner)) bad.push(`${id} text "${x.text}" / "${x.inner}" vs ${re}`); };
  // Δ 2026-12-16 (ship): r14 T-0122 names the first view Board (tabs-t0122 pins it)
  ok('deskTab', /^Board \d+$/); ok('actBtn', /^Threads \d+$/);
  bad.push(...gather('centers', ['01-desk-board']));
  must(bad, 'tabs');
});
await step('E05 buttons: colours, hover, disabled', async () => {
  const bad = [];
  const col = (sel) => page.evaluate((s) => { const e = document.querySelector(s), cs = getComputedStyle(e); return { bg: cs.backgroundColor, color: cs.color }; }, sel);
  const hover = async (sel) => { await page.mouse.move(5, 600); await page.waitForTimeout(300); const a = (await col(sel)).bg; await page.hover(sel); await page.waitForTimeout(350); const b = (await col(sel)).bg; await page.mouse.move(5, 600); return [a, b]; };
  await showDesk(page); if (await page.$('#usageMain:not([hidden])')) await page.click('#deskTab');
  const nb = await col('#newBtn'); if (rgb(nb.bg) !== 'rgb(77,157,255)' || rgb(nb.color) !== 'rgb(11,18,32)') bad.push(`#newBtn ${nb.bg} / ${nb.color}`);
  if (rgb(M2.cancelBg) !== 'rgb(30,33,38)') bad.push(`Cancel bg ${M2.cancelBg}`);
  const fb = await col('#filtBtn'); if (rgb(fb.bg) !== 'rgba(0,0,0,0)') bad.push(`#filtBtn bg ${fb.bg}`);
  for (const sel of ['#newBtn', '#filtBtn']) { const [a, b] = await hover(sel); if (a === b) bad.push(`${sel} hover unchanged ${a}`); }
  if (M2.cancelBg === M2.cancelHover) bad.push(`Cancel hover unchanged ${M2.cancelBg}`);
  const dctx = await mk({}, { flow: { flow: 'medium', canSwitch: false, pinned: false, mac: { synced: true, flow: 'medium' } } }); const dp = await openPage(dctx);
  try { await dp.waitForSelector('#flowSw:not([hidden]) button'); const d = await dp.$$eval('#flowSw button', (a) => a.map((b) => `${getComputedStyle(b).opacity}/${getComputedStyle(b).cursor}`));
    if (!d.length || d.some((x) => x !== '0.5/not-allowed')) bad.push(`flow switch disabled look: ${d.join(',')}`); } catch (e) { bad.push('flow switch: ' + String(e.message).split('\n')[0]); }
  await dctx.close(); must(bad, 'buttons');
});
await step('E06 font sizes on the scale', async () => { const bad = gather('fonts'); if (M2.deskBodyFont !== '15px') bad.push(`body ${M2.deskBodyFont}`); must(bad, 'font sizes'); });
await step('E07 contrast 4.5 (dark and light)', async () => must([...gather('contrast'), ...gather('contrast', ['09-desk-light']), ...gather('unparsed', DARK.concat('09-desk-light'))], 'contrast'));
await step('E08 copy gone', async () => {
  const gone = ['It lands in Inbox', 'Ctrl or Cmd + Enter files it', 'Auto refresh every', 'The card shows Pause requested', 'One ask: this ticket'];
  const text = [...DARK.flatMap((s) => R[s]?.texts ?? []), ...(R.pauseTexts ?? [])].join('\n').toLowerCase();
  const bad = gone.filter((g) => text.includes(g.toLowerCase())).map((g) => `visible: "${g}"`);
  if (!R.pauseTexts) bad.push('pause sheet not reached');
  bad.push(...gather('hdr').map((x) => `muted line: ${x}`)); must(bad, 'copy');
});
await step('E09 keyboard', async () => {
  const bad = []; const p = await openPage(await mk()); const act = () => p.evaluate(() => document.activeElement?.id ?? document.activeElement?.className ?? '');
  for (let i = 0; i < 40 && (await act()) !== 'deskTab'; i++) await p.keyboard.press('Tab');
  if ((await act()) !== 'deskTab') bad.push('Tab never reached #deskTab');
  // Δ 2026-12-16 (ship): r14 adds Activity and System after Board, so usageTab is 6 steps right (desk, flow, sys, act, acc, usage)
  for (let i = 0; i < 5; i++) await p.keyboard.press('ArrowRight');
  if ((await act()) !== 'usageTab') bad.push(`ArrowRight x5 landed on ${await act()}`);
  const o = await p.evaluate(() => { const cs = getComputedStyle(document.activeElement); return `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineColor}`; });
  if (rgb(o) !== '2pxsolidrgb(77,157,255)') bad.push(`outline ${o}`);
  await p.click('#deskTab').catch(() => {}); await showDesk(p); await closeAll(p);
  const isOpen = (sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e) && e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility === 'visible'; }, sel);
  const sheet = () => p.evaluate(() => { const f = document.getElementById('filters'); return !f.hidden && f.getBoundingClientRect().height > 0; });
  await p.click('#board .card'); await p.waitForSelector('.panel.open'); await p.keyboard.press('Escape'); await p.waitForTimeout(400); if (await isOpen('.panel.open')) bad.push('Esc left the ticket drawer open');
  await p.click('#newBtn'); await p.waitForSelector('dialog[open]'); await p.keyboard.press('Escape'); await p.waitForTimeout(400); if (await isOpen('dialog[open]')) bad.push('Esc left New ticket open');
  await closeAll(p); if (!(await sheet())) { await p.click('#filtBtn'); await p.waitForTimeout(400); }
  await p.keyboard.press('Escape'); await p.waitForTimeout(400); if (await sheet()) bad.push('Esc left the filter sheet open');
  await p.evaluate(() => document.activeElement?.blur()); await p.keyboard.press('/'); await p.waitForTimeout(400); if (!(await sheet())) bad.push('/ on Board did not open the filter sheet');
  await closeAll(p);
  await p.click('#stripR'); await p.waitForSelector('.fsearch'); await p.waitForTimeout(600); await p.evaluate(() => document.activeElement?.blur()); await p.keyboard.press('/'); await p.waitForTimeout(300);
  if (!(await p.evaluate(() => document.activeElement?.classList?.contains('fsearch')))) bad.push(`/ on Activity focused ${await act()}`);
  await p.context().close(); must(bad, 'keyboard');
});
await step('E10 empty states', async () => {
  const bad = []; const ectx = await mk({}, { usage: { orgs: [] }, activity: { sessions: [], summary: { agentsRunning: 0, sessions: 0, total: 0, cacheRead: 0, byRepo: {}, byModel: {} } } });
  const p = await openPage(ectx); const seeUnder = (sel) => p.evaluate((s) => [...document.querySelectorAll(s)].some((e) => e.getBoundingClientRect().height > 0), sel);
  if (!(await p.evaluate(() => document.getElementById('filtBtn').getAttribute('aria-expanded') === 'true'))) { await p.click('#filtBtn'); await p.waitForTimeout(400); }
  await p.evaluate(() => { const s = [...document.querySelectorAll('.fsec')].find((x) => /status/i.test(x.querySelector('.fhead b')?.textContent ?? '')); [...s.querySelectorAll('button')].find((b) => /^None$/.test(b.textContent.trim())).click(); });
  await p.waitForTimeout(600);
  const lacking = await p.evaluate(() => [...document.querySelectorAll('#board .col')].filter((c) => ![...c.querySelectorAll('.empty')].some((e) => e.getBoundingClientRect().height > 0)).map((c) => c.dataset.status));
  const cols = await p.$$eval('#board .col', (a) => a.length); if (cols !== 7) bad.push(`columns ${cols}`); if (lacking.length) bad.push(`columns with no empty line: ${lacking.join(',')}`);
  await closeAll(p); await p.click('#actBtn'); await p.waitForSelector('dialog[open]'); await p.waitForTimeout(500);
  if (!(await seeUnder('dialog[open] .empty'))) bad.push('Threads: no .empty'); if (!(await p.evaluate(() => /No sessions yet/.test(document.querySelector('dialog[open]').innerText)))) bad.push('Threads: no "No sessions yet"');
  await closeAll(p); await p.click('#accBtn'); await p.waitForSelector('dialog[open] #accLive'); await p.waitForTimeout(400);
  if (!(await p.evaluate(() => /No accounts saved/.test(document.querySelector('dialog[open]').innerText)))) bad.push('Accounts: no "No accounts saved"');
  await closeAll(p); await p.click('#usageTab'); await p.waitForSelector('.ugrid'); await p.waitForTimeout(400); if (!(await seeUnder('.ugrid .empty'))) bad.push('Usage: no .empty');
  await p.click('#deskTab'); await p.waitForTimeout(300); await p.click('#stripR'); await p.waitForSelector('.fagents'); await p.waitForTimeout(1200);
  if (!(await seeUnder('.fagents .fnone'))) bad.push('Activity: no .fnone on Active');
  await ectx.close(); must(bad, 'empty states');
});
await step('E11 motion 100-200 ms, reduced 0', async () => {
  const bad = []; const read = async (p) => p.evaluate(() => { const max = (s) => Math.max(...s.split(',').map((x) => { const v = parseFloat(x); return /ms\s*$/.test(x) ? v : v * 1000; }));
    return Object.fromEntries([['#newBtn', '#newBtn'], ['tab', '#deskTab'], ['.fchip', '.fchip'], ['.panel', '.panel']].map(([k, s]) => [k, document.querySelector(s) ? max(getComputedStyle(document.querySelector(s)).transitionDuration) : null])); });
  const a = await read(page); for (const [k, v] of Object.entries(a)) if (v == null || v < 100 || v > 200) bad.push(`${k} ${v} ms`);
  const rctx = await mk({ reducedMotion: 'reduce' }); const rp = await openPage(rctx); const b = await read(rp);
  for (const [k, v] of Object.entries(b)) if (v == null || v > 1) bad.push(`reduced ${k} ${v} ms`); await rctx.close(); must(bad, 'motion');
});
await step('E12 raised surfaces', async () => {
  const bad = []; const p = await openPage(await mk());
  const look = async (label, sel) => { const r = await p.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const cs = getComputedStyle(e), d = getComputedStyle(document.querySelector('.dcard'));
    return { shadow: cs.boxShadow, bg: cs.backgroundColor, dcard: d.backgroundColor }; }, sel);
    if (!r) bad.push(`${label} missing`); else { if (r.shadow === 'none') bad.push(`${label} no shadow`); if (r.bg === r.dcard || /, 0\)$/.test(r.bg)) bad.push(`${label} bg ${r.bg} vs dcard ${r.dcard}`); } };
  await showDesk(p);
  const bg2 = await p.evaluate(() => [getComputedStyle(document.querySelector('.dcard')).backgroundColor, getComputedStyle(document.body).backgroundColor]); if (bg2[0] === bg2[1]) bad.push(`.dcard bg equals body ${bg2[0]}`);
  await p.click('#board .card'); await p.waitForSelector('.panel.open'); await p.waitForTimeout(400); await look('.panel.open', '.panel.open'); await closeAll(p);
  await p.click('#newBtn'); await p.waitForSelector('dialog[open]'); await p.waitForTimeout(300); await look('dialog[open]', 'dialog[open]'); await closeAll(p);
  await p.locator('#board .card').first().focus(); await p.keyboard.press('m'); await p.waitForSelector('.menu'); await p.waitForTimeout(300); await look('.menu', '.menu'); await closeAll(p);
  await p.locator('#board .card').first().focus(); await p.keyboard.press(' '); await p.waitForSelector('.quickpop:not([hidden])'); await p.waitForTimeout(300); await look('.quickpop', '.quickpop'); await closeAll(p);
  await p.evaluate(() => { const t = document.querySelector('.toast'); t.textContent = 'Saved'; t.hidden = false; }); await look('.toast', '.toast');
  await p.context().close(); must(bad, 'surfaces');
});
await step('E13 theme: dark default, toggle, reload, no storage', async () => {
  const bad = []; if (R.errors?.some((x) => /^light:/.test(x))) bad.push(R.errors.find((x) => /^light:/.test(x)));
  try { eq(L.bodyBg, 'rgb(15,17,20)', 'body on a light OS'); } catch (e) { bad.push(e.message); }
  try { eq(L.mbadge, 'rgb(11,18,32)', '.mbadge colour'); } catch (e) { bad.push(e.message); }
  if (L.attr !== 'light') bad.push(`data-theme after click: ${L.attr}`);
  try { eq(L.lightBg, 'rgb(246,247,249)', 'light body'); } catch (e) { bad.push(e.message); }
  if (L.attrAfter !== 'light') bad.push(`data-theme after reload: ${L.attrAfter}`);
  try { eq(L.bgAfter, 'rgb(246,247,249)', 'light body after reload'); } catch (e) { bad.push(e.message); }
  try { eq(L.blockedBg, 'rgb(15,17,20)', 'body with storage throwing'); } catch (e) { bad.push(e.message + (L.blockedErr ? ` (${L.blockedErr})` : '')); }
  if (L.blockedErrors?.length) bad.push(`pageerror with storage throwing: ${L.blockedErrors.join(' | ')}`);
  must(bad, 'theme');
});
await step('E14 regression guard', async () => {
  const bad = []; const p = await openPage(await mk());
  const ids = ['title', 'me', 'filtBtn', 'count', 'actBtn', 'accBtn', 'deskTab', 'usageTab', 'flowSw', 'newBtn', 'outBtn', 'cards', 'usageMain', 'filters', 'boardMain', 'board', 'dlg', 'dlgBody'];
  const missing = await p.evaluate((l) => l.filter((i) => !document.getElementById(i)), ids); if (missing.length) bad.push(`ids missing: ${missing.join(',')}`);
  for (const t of ['usage-tab', 'usage-main']) if (!(await p.$(`[data-testid="${t}"]`))) bad.push(`data-testid ${t} missing`);
  await showDesk(p); await p.click('#board .card'); try { await p.waitForSelector('.panel.open', { timeout: 5000 }); } catch { bad.push('card click did not open the panel'); } await closeAll(p);
  await p.mouse.move(5, 600); await p.waitForTimeout(800); await closeAll(p); await p.evaluate(() => document.activeElement?.blur()); await p.keyboard.press(']'); await p.waitForTimeout(900); if (await p.$('[data-card="activity"].narrow')) bad.push('] did not swap to Activity');
  await p.evaluate(() => document.activeElement?.blur()); await p.keyboard.press('['); await p.waitForTimeout(900); if (await p.$('[data-card="board"].narrow')) bad.push('[ did not swap back to Board');
  const count = async () => (await (await fetch(BASE + '/api/board', { headers: { 'x-desk-user': 'owner' } })).json()).tickets.length; const before = await count();
  await p.click('#newBtn'); await p.waitForSelector('dialog[open] textarea'); await p.fill('dialog[open] textarea', 'e2e: a ticket filed from the redesign test');
  await p.click('dialog[open] button[type=submit]'); await p.waitForTimeout(1500); if ((await count()) !== before + 1) bad.push(`New ticket did not file (${before} -> ${await count()})`);
  const errs = [...new Set(consoleErrors)]; if (errs.length) bad.push(`console errors: ${errs.slice(0, 4).join(' | ')}`);
  const te = (R.errors ?? []).filter((x) => !/^light:/.test(x)); if (te.length) bad.push(`tour errors: ${te.join(' | ')}`);
  must(bad, 'regression');
});

await browser.close();
console.log(`TRY URL http://192.168.1.50:${PORT}/`);
console.log(`steps passed: ${passed} of 14`);
process.exit(passed < 14 ? 1 : 0);
