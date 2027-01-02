// DSK-E15..E23 e2e [sev:high] Dev Desk T-0120 addendum "same for dev desk": resizable panes, sortable and resizable tables, sun/moon theme pair, 20 shots, work area under 15%.
// Delta 2026-12-29 (T-0333, class b): Threads and Prompts are off unless the config says tabs: {prompts, threads}; the fixture config now says so. What the steps check is unchanged.
// Delta 2026-12-29 (T-0324, class b): the narrow card is not shown any more (D11); the steps that pressed it press the side tab #stripL (Board) or #stripR (Activity). What they check is unchanged.
// Delta 2026-12-29 (T-0324, class b): the address holds the open ticket (C6), so after a reload the panel is already open; the drawer step presses the card only when no panel is open. The hairline probe of E22 hovers the first handle that is there, as the dual edge between the cards is gone (12-29). What they check is unchanged.
// Run: WT=<checkout to serve> node e2e/desk-resize.mjs     (WT defaults to this script's worktree)
// Own stack on port 5122, fake HOME and fake desk folder; never touches the live desk (4780 / 4800 / 4805 / 4806 / 4820). The stack is left running at the end.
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

const WT = process.env.WT ?? join(dirname(fileURLToPath(import.meta.url)), '..');
const { openStore } = await import(join(WT, 'src/store.mjs'));
const { listAgents } = await import(join(WT, 'src/collector.mjs'));
const SCR = '/home/person/code/my-ops/scratch/t0120';
const PORT = 5122;
const HOME = join(SCR, 'resize-home'), DESK = join(SCR, 'resize-desk');
const SHOTS = join(SCR, 'shots', 'resize');
const PIDF = join(SCR, 'stack-resize.pid'), LOGF = join(SCR, 'stack-resize.log');
const FLOWFILE = join(HOME, '.claude', 'hooks', 'chain-flow');
const BASE = `http://127.0.0.1:${PORT}`;
const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;

// stop our own earlier stack (only the pid we wrote ourselves)
try { process.kill(Number(readFileSync(PIDF, 'utf8')), 'SIGTERM'); await sleep(800); } catch { /* none */ }

// ---- fresh folders, seeded before the server starts ----
rmSync(DESK, { recursive: true, force: true }); rmSync(HOME, { recursive: true, force: true }); rmSync(SHOTS, { recursive: true, force: true });
mkdirSync(dirname(FLOWFILE), { recursive: true }); mkdirSync(DESK, { recursive: true }); mkdirSync(SHOTS, { recursive: true });
writeFileSync(FLOWFILE, 'medium\n');
const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8'));
Object.assign(cfg, { tabs: { prompts: true, threads: true }, users: ['owner', 'manager'], owners: ['owner'], agents: ['manager'], host: '0.0.0.0', allowedHosts: ['192.168.1.50'] });
delete cfg.repos; cfg.loginCommand = ['/bin/true']; // a fake command only switches the Accounts page on (never run)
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
const agent = (name, ticket, model, minAgo, tookMin) => { const s = N - minAgo * MIN; ins.run(`e2e${++n}`, 'S0', 'S0', 'helper', name, name, ticket, M[model], 'ended', null, s, s + tookMin * MIN, N, null); };
agent('plan T-0001 r1: a', 'T-0001', 'fable', 95, 1); agent('check T-0001 r1: a', 'T-0001', 'fable', 93, 5); agent('build T-0001: W1 a', 'T-0001', 'sonnet', 90, 65);
agent('plan T-0002 r1: b', 'T-0002', 'fable', 50, 2); agent('check T-0002 r1: b', 'T-0002', 'opus', 48, 30); agent('build T-0002: W1 b', 'T-0002', 'sonnet', 45, 12);
agent('test T-0002: W1 b', 'T-0002', 'sonnet', 45, 8); agent('run T-0002 r1: W1 b', 'T-0002', 'haiku', 40, 3); agent('build T-0002: W2 b', 'T-0002', 'opus', 44, 90);
const task = db.prepare("INSERT OR IGNORE INTO flow_task (id, ticket, title, agent, model, started, finished, took_ms, tokens, peak_mem_kb, result, prompt, saved_at) VALUES (?,?,?,?,?,?,?,?,'{}',0,'ok',NULL,?)");
[['a', 30e3, 3 * MIN], ['b', 4 * MIN, 50 * MIN], ['c', 65 * MIN, 20 * HOUR / 60], ['d', 12 * MIN, 2 * HOUR], ['e', 2 * MIN, 10 * MIN]].forEach(([k, took, ago], i) => // Done tasks: distinct Took and Finished, in an order sorted by neither
  task.run(`e2et${k}`, i < 3 ? 'T-0001' : 'T-0002', `Task ${k}`, `build T-000${i < 3 ? 1 : 2}: W${i}`, Object.values(M)[i % 4], N - ago - took, N - ago, took, N));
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
  { orgId: 'org-trial-two-alex', company: 'Two Alex', emails: ['alex@example.com'], endsAt: new Date(N + 3 * DAY).toISOString(), signIns: 4, internal: 7, failed: 2, lastSignIn: new Date(N - HOUR).toISOString(), created: 3, edited: 5, viewed: 12, clicks: 'not tracked', lastActivity: new Date(N - 1800e3).toISOString(),
    daily: [6, 5, 4, 3, 2, 1, 0].map((d, i) => ({ day: new Date(N - d * DAY).toISOString().slice(0, 10), signIns: i === 6 ? 2 : 0, actions: i === 6 ? 8 : i, views: i === 5 ? 3 : 0 })) },
  { orgId: 'org-trial-two-raymond', company: null, endsAt: null, signIns: 0, lastSignIn: null, created: 0, edited: 0, viewed: 0, clicks: 'not tracked', lastActivity: null, daily: [] },
] };
// 4 sessions, distinct totals / repos / last-active, listed in an order that is sorted by none of them
const SES = (repo, ago, total, model) => ({ repo, branch: 'main', running: false, tokens: { [model]: total }, subagents: 1, lastAt: new Date(N - ago).toISOString(), total });
const ACT = { sessions: [SES('repo-a', 3 * HOUR, 8000, 'claude-opus-5-5'), SES('repo-b', 2 * DAY, 120000, 'claude-sonnet-5-5'), SES('repo-c', 30e3, 45, 'claude-haiku-4-5'), SES('repo-d', 5 * MIN, 1500, 'claude-fable-5-2')],
  summary: { agentsRunning: 0, sessions: 4, total: 129545, cacheRead: 1000, byRepo: { 'repo-a': 8000, 'repo-b': 120000, 'repo-c': 45, 'repo-d': 1500 }, byModel: { 'claude-opus-5-5': 8000, 'claude-sonnet-5-5': 120000, 'claude-haiku-4-5': 45, 'claude-fable-5-2': 1500 } } };
const REPO_ORDER = ['repo-a', 'repo-b', 'repo-c', 'repo-d'], REPO_BY_TIME = ['repo-b', 'repo-a', 'repo-d', 'repo-c'];
const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
async function mk(opts = {}, { init = [] } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, colorScheme: 'dark', ...opts });
  ctx.setDefaultTimeout(5000);
  for (const f of init) await ctx.addInitScript(f);
  await ctx.route('**/api/usage', (r) => r.fulfill(json(USAGE)));
  await ctx.route('**/api/activity', (r) => r.fulfill(json(ACT)));
  ctx.on('page', (p) => {
    p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text() + (m.location()?.url ?? '')) && !(/403/.test(m.text()) && /\/api\/board$/.test(m.location()?.url ?? '')) && !(/404/.test(m.text()) && /\/api\/prompts$/.test(m.location()?.url ?? '')) /* Δ 2026-12-22 (T-0218): prompts are off on this desk (T-0128) */) consoleErrors.push(`${m.text()} @${m.location()?.url ?? ''}`); });
    p.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));
  });
  return ctx;
}
async function openPage(ctx) {
  const p = await ctx.newPage(); await p.goto(BASE + '/', { waitUntil: 'load' });
  await p.waitForSelector('#board .card', { state: 'attached', timeout: 20000 }); await p.waitForTimeout(900);
  return p;
}

// ---- the in-page probe (copied from e2e/desk-redesign.mjs): everything the contrast step judges, collected per screen ----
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

const HAIR = () => { // contrast of a handle's hairline (::before, hovered) against what is behind it (non-text, 3:1)
  const parse = (c) => { const m = /^rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map((x) => (x.endsWith('%') ? parseFloat(x) / 100 : parseFloat(x))); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const h = document.querySelector('.pane-handle:hover') ?? document.querySelector('.pane-handle'); if (!h) return null;
  const line = parse(getComputedStyle(h, '::before').backgroundColor); let bg = null;
  for (let e = h.parentElement; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c[3] >= 1) { bg = c; break; } }
  bg ??= [255, 255, 255, 1]; if (!line) return { ratio: 0, why: 'no ::before colour' };
  const a = lum(line), b = lum(bg); return { ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), why: `${getComputedStyle(h, '::before').backgroundColor} on rgb(${bg.slice(0, 3)})` };
};

const R = {}; // per screen probe results
const closeAll = async (p) => { for (let i = 0; i < 3; i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(150); } await p.evaluate(() => { const d = document.getElementById('dlg'); if (d?.open) d.close(); }); await p.waitForTimeout(200); };
const showDesk = async (p) => { if (await p.$('[data-card="board"].narrow')) await p.click('#stripL'); await p.waitForSelector('#board .col'); await p.waitForTimeout(500); };
const showActivity = async (p) => { if (await p.$('[data-card="activity"].narrow')) await p.click('#stripR'); await p.waitForSelector('.fstage'); await p.waitForTimeout(900); };
const err = (e) => String(e?.message ?? e).split('\n')[0].slice(0, 160);

// ---- E15 / E16 / E22: the 20 screens ----
const SIZES = [[1920, 1080], [1366, 768]], SCHEMES = ['dark', 'light'];
const VIEWS = [
  ['01-desk', '#board .col', async (p) => { await showDesk(p); }],
  ['02-activity', '.fstage', async (p) => { await showActivity(p); await p.waitForTimeout(900); }],
  ['03-threads', 'dialog[open]', async (p) => { await p.click('#actBtn'); await p.waitForSelector('dialog[open] .threads'); await p.waitForTimeout(400); }],
  ['04-accounts', 'dialog[open]', async (p) => { await p.click('#accBtn'); await p.waitForSelector('dialog[open] #accLive'); await p.waitForTimeout(400); }],
  ['05-usage', '.ugrid', async (p) => { await p.click('#usageTab'); await p.waitForSelector('.ugrid'); await p.waitForTimeout(600); }],
];
const WA = {}; // WA[`w${W}-${scheme}-${view}`] = { top, H, sw, hh }
const hair = {};
for (const [W, H] of SIZES) for (const scheme of SCHEMES) {
  const ctx = await mk({ viewport: { width: W, height: H } }); const p = await openPage(ctx);
  if (scheme === 'light') { try { await topTheme(p, 'light'); await p.waitForTimeout(500); } catch (e) { (R.errors ??= []).push(`w${W} light: #themeDay: ${err(e)}`); } }
  for (const [view, sel, go] of VIEWS) {
    const name = `w${W}-${scheme}-${view}`;
    try {
      await go(p);
      WA[name] = await p.evaluate(([s]) => ({ top: document.querySelector(s)?.getBoundingClientRect().top ?? null, sw: document.documentElement.scrollWidth, hh: document.querySelector('body > header')?.getBoundingClientRect().height ?? null }), [sel]);
      WA[name].H = H;
      R[name] = await p.evaluate(PROBE);
      if (W === 1920 && view === '01-desk') { await p.hover('[data-pane="dual"], .pane-handle', { timeout: 3000 }).catch(() => {}); await p.waitForTimeout(350); hair[scheme] = await p.evaluate(HAIR); await p.mouse.move(5, 600); await p.waitForTimeout(250); }
      await p.screenshot({ path: join(SHOTS, name + '.png') });
    } catch (e) { (R.errors ??= []).push(`${name}: ${err(e)}`); await p.screenshot({ path: join(SHOTS, name + '.png') }).catch(() => {}); }
    await closeAll(p).catch(() => {});
    if (view === '05-usage') await p.click('#deskTab').catch(() => {});
  }
  await ctx.close();
}

// ---- E17 / E18: the 9 panes at 1920x1080 dark ----
const W0 = 1920, H0 = 1080;
const px = (v) => parseFloat(v);
const openDlg = (btn, inner) => async (p) => { await closeAll(p); await p.click(btn); await p.waitForSelector(inner); await p.waitForTimeout(500); };
const PANES = [
  { id: 'dual', tab: 'desk', v: '--pane-dual', axis: 'x', min: 0.75, max: 0.95, tolV: 0.003, tolS: 3, shot: 'resized-01-desk-split',
    open: async (p) => { await showDesk(p); }, measure: (p) => p.evaluate(() => [...document.querySelectorAll('#cards > .dcard')].find((c) => !c.classList.contains('narrow')).getBoundingClientRect().width), alive: 'body' },
  { id: 'filters', tab: 'desk', v: '--pane-filters', axis: 'y', min: 160, max: 0.8 * H0, sizeMax: 0.8 * H0, tolV: 1.5, tolS: 2,
    open: async (p) => { await showDesk(p); if (!(await p.evaluate(() => document.getElementById('filtBtn').getAttribute('aria-expanded') === 'true'))) { await p.click('#filtBtn'); await p.waitForTimeout(500); } },
    measure: (p) => p.evaluate(() => document.getElementById('filters').getBoundingClientRect().height), alive: '#filters:not([hidden])' },
  { id: 'stage', tab: 'desk', v: '--pane-stage', axis: 'y', min: 240, max: H0 - 160, sizeMax: H0 - 160, tolV: 1.5, tolS: 2,
    open: async (p) => { await showActivity(p); }, measure: (p) => p.evaluate(() => document.querySelector('.fstage').getBoundingClientRect().height), alive: '.fstage' },
  { id: 'agents', tab: 'desk', v: '--pane-agents', axis: 'x', min: 20, max: 80, tolV: 0.6, tolS: 2, shot: 'resized-02-graph-agents',
    open: async (p) => { await showActivity(p); }, measure: (p) => p.evaluate(() => document.querySelector('.fagents').getBoundingClientRect().width), alive: '.fagents' },
  { id: 'drawer', tab: 'desk', v: '--pane-drawer', axis: 'x', min: 400, max: 900, sizeMax: 900, tolV: 1.5, tolS: 2, shot: 'resized-06-drawer',
    open: async (p) => { await showDesk(p); if (!(await p.$('.panel.open'))) await p.click('#board .card'); await p.waitForSelector('.panel.open'); await p.waitForTimeout(500); }, measure: (p) => p.evaluate(() => document.querySelector('.panel.open').getBoundingClientRect().width), alive: '.panel.open', sel: '.panel.open > [data-pane="drawer"]' },
  { id: 'threads', tab: 'threads', v: '--pane-threads', axis: 'y', min: 160, max: 0.7 * H0, sizeMax: 0.7 * H0, tolV: 1.5, tolS: 2, shot: 'resized-03-threads',
    open: openDlg('#actBtn', 'dialog[open] .threadsholder'), measure: (p) => p.evaluate(() => document.querySelector('.threadsholder').getBoundingClientRect().height), alive: 'dialog[open]' },
  { id: 'dlg-threads', tab: 'threads', v: '--pane-dlg-threads', axis: 'x', min: 560, max: 0.94 * W0, sizeMax: 0.94 * W0, tolV: 2, tolS: 4, scale: 2, dlgTall: true,
    open: openDlg('#actBtn', 'dialog[open] .threadsholder'), measure: (p) => p.evaluate(() => document.querySelector('dialog[open]').getBoundingClientRect().width), alive: 'dialog[open]' },
  { id: 'dlg-accounts', tab: 'accounts', v: '--pane-dlg-accounts', axis: 'x', min: 560, max: 0.94 * W0, sizeMax: 0.94 * W0, tolV: 2, tolS: 4, scale: 2, shot: 'resized-04-accounts',
    open: openDlg('#accBtn', 'dialog[open] #accLive'), measure: (p) => p.evaluate(() => document.querySelector('dialog[open]').getBoundingClientRect().width), alive: 'dialog[open]' },
  { id: 'ucard', tab: 'usage', v: '--pane-ucard', axis: 'x', min: 320, max: 960, tolV: 1.5, tolS: 2, shot: 'resized-05-usage', varSize: 420,
    open: async (p) => { await closeAll(p); await p.click('#usageTab'); await p.waitForSelector('.ugrid'); await p.waitForTimeout(600); },
    measure: (p) => p.evaluate(() => parseFloat(document.body.style.getPropertyValue('--pane-ucard')) || 420), alive: '.ugrid', sel: '.ucard > [data-pane="ucard"]' },
];
const PR = {}; // PR[id] = { e17: [], e18: [], line }
const close = (a, b, tol) => Math.abs(a - b) <= tol;
const getVar = (p, v) => p.evaluate((n) => document.body.style.getPropertyValue(n), v);
const isAlive = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return Boolean(e) && (e.tagName === 'BODY' || e.getBoundingClientRect().height > 0); }, sel);
async function dragBy(p, sel, dx, dy) {
  const el = await p.waitForSelector(sel, { timeout: 3000 }); await el.scrollIntoViewIfNeeded(); const b = await el.boundingBox(); const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await p.mouse.move(x, y); await p.mouse.down(); for (let i = 1; i <= 8; i++) await p.mouse.move(x + dx * i / 8, y + dy * i / 8); await p.mouse.up(); await p.waitForTimeout(250);
}
async function dragEdge(p, sel, axis, dir) { // up to 3 drags to the viewport edge (positive = bigger)
  for (let i = 0; i < 3; i++) {
    const el = await p.waitForSelector(sel, { timeout: 3000 }); await el.scrollIntoViewIfNeeded(); const b = await el.boundingBox(); const x = b.x + b.width / 2, y = b.y + b.height / 2;
    const to = dir > 0 ? (axis === 'x' ? W0 - 1 : H0 - 1) : 1; await dragBy(p, sel, axis === 'x' ? to - x : 0, axis === 'y' ? to - y : 0);
  }
}
const pctClose = (spec, v, want) => close(v, want, spec.tolV + (spec.v === '--pane-dual' || spec.v === '--pane-agents' ? 0 : 3)); // edge clamps: a few px slack, the pointer cannot leave the viewport
const pctx = await mk(); // one context: saved sizes live on the desk, with a copy in its localStorage
for (const spec of PANES) {
  const out = PR[spec.id] = { e17: [], e18: [] };
  const sel = spec.sel ?? `[data-pane="${spec.id}"]`; const dir = spec.axis === 'x' ? 'ArrowRight' : 'ArrowDown';
  let p = await openPage(pctx);
  try {
    await spec.open(p);
    try { await p.waitForSelector(sel, { timeout: 3000 }); } catch { out.e17.push('handle missing'); out.e18.push('handle missing'); await p.close(); continue; }
    const m0 = await spec.measure(p); const sMax = spec.sizeMax ?? Infinity;
    const d = m0 + 80 <= sMax ? 80 : -80; const want = Math.min(m0 + d * (spec.scale ?? 1), sMax);
    // 1. drag by hand
    await dragBy(p, sel, spec.axis === 'x' ? d : 0, spec.axis === 'y' ? d : 0);
    const m1 = await spec.measure(p);
    if (!close(m1, want, spec.tolS)) out.e17.push(`drag ${d}: size ${m0.toFixed(1)} -> ${m1.toFixed(1)}, want ${want.toFixed(1)} +-${spec.tolS}`);
    if (!(await isAlive(p, spec.alive))) out.e17.push(`drag closed the ${spec.alive}`);
    if (spec.shot) await p.screenshot({ path: join(SHOTS, spec.shot + '.png') });
    if (spec.dlgTall) { // C3: the handle runs the whole dialog height, also with the body scrolled to its end
      await p.evaluate(() => { const dlg = document.querySelector('dialog[open]'); for (const e of [dlg, ...dlg.querySelectorAll('*')]) if (e.scrollHeight > e.clientHeight + 2) e.scrollTop = e.scrollHeight; }); await p.waitForTimeout(250);
      const hh = await p.evaluate(() => [document.querySelector('[data-pane="dlg-threads"]').getBoundingClientRect().height, document.querySelector('dialog[open]').getBoundingClientRect().height]);
      if (!close(hh[0], hh[1], 2)) out.e17.push(`dialog handle height ${hh[0].toFixed(1)} vs dialog ${hh[1].toFixed(1)} after scrolling to the end`);
    }
    // 2. past the edge: clamps at max, then at min
    await dragEdge(p, sel, spec.axis, +1); const vMax = px(await getVar(p, spec.v));
    if (!pctClose(spec, vMax, spec.max)) out.e17.push(`to the far edge: ${spec.v} ${vMax}, max ${spec.max}`);
    if (!(await isAlive(p, spec.alive))) out.e17.push(`edge drag closed the ${spec.alive}`);
    await dragEdge(p, sel, spec.axis, -1); const vMin = px(await getVar(p, spec.v));
    if (!pctClose(spec, vMin, spec.min)) out.e17.push(`back to the near edge: ${spec.v} ${vMin}, min ${spec.min}`);
    if (!(await isAlive(p, spec.alive))) out.e17.push(`edge drag back closed the ${spec.alive}`);
    // 3. double click resets to the pre-drag size
    await p.locator(sel).first().dblclick(); await p.waitForTimeout(350);
    const m2 = await spec.measure(p); if (!close(m2, m0, 1.5)) out.e18.push(`dblclick: size ${m2.toFixed(1)}, want back ${m0.toFixed(1)} +-1`);
    // 4. keys: 2 arrows = +32 px, Home = min, End = max
    await p.locator(sel).first().focus(); await p.keyboard.press(dir); await p.keyboard.press(dir); await p.waitForTimeout(250);
    const m3 = await spec.measure(p), wantK = Math.min(m0 + 32, sMax); if (!close(m3, wantK, spec.tolS)) out.e18.push(`${dir} x2: size ${m3.toFixed(1)}, want ${wantK.toFixed(1)} +-${spec.tolS}`);
    await p.keyboard.press('Home'); await p.waitForTimeout(200); const vH = px(await getVar(p, spec.v)); if (!pctClose(spec, vH, spec.min)) out.e18.push(`Home: ${spec.v} ${vH}, want ${spec.min}`);
    await p.keyboard.press('End'); await p.waitForTimeout(250); const vE = px(await getVar(p, spec.v)); if (!pctClose(spec, vE, spec.max)) out.e18.push(`End: ${spec.v} ${vE}, want ${spec.max}`);
    // 5. saved: JSON with the id; kept after a reload
    const mE = await spec.measure(p);
    // Δ 2026-12-22 (T-0218): sizes are kept per person: { pages, pending } in desk-layout:<who>, and on the desk
    const saved = await p.evaluate((t) => { try { const o = JSON.parse(localStorage.getItem('desk-layout:' + document.getElementById('me').value)); return { ...o.pages?.[t], ...o.pending?.[t] }; } catch { return 'junk'; } }, spec.tab);
    if (!saved || typeof saved !== 'object' || typeof saved[spec.id] !== 'number') out.e18.push(`desk-layout, page ${spec.tab} = ${JSON.stringify(saved)}, no size of "${spec.id}"`);
    await p.reload({ waitUntil: 'load' }); await p.waitForSelector('#board .card', { state: 'attached' }); await p.waitForTimeout(900);
    const vR = px(await getVar(p, spec.v)); if (!pctClose(spec, vR, spec.max)) out.e18.push(`after reload ${spec.v} ${vR}, want ${spec.max}`);
    await spec.open(p); const mR = await spec.measure(p); if (!close(mR, mE, spec.tolS)) out.e18.push(`after reload size ${mR.toFixed(1)}, want ${mE.toFixed(1)}`);
    await p.waitForSelector(sel, { timeout: 3000 }); await p.locator(sel).first().dblclick(); await p.waitForTimeout(300); // leave it reset
  } catch (e) { out.e17.push('step error: ' + err(e)); out.e18.push('step error: ' + err(e)); }
  await p.close().catch(() => {});
}
await pctx.close();

// ---- E19 / E20: sort and column resize (1920 dark) ----
const D = {}; // misc results for E19 / E20 / E22
const sctx = await mk(); let sp = await openPage(sctx);
const thBtn = (scope, i) => sp.locator(`${scope} >> nth=${i}`).locator('.th-sort');
const cellsOf = (rowSel, i) => sp.$$eval(rowSel, (rs, k) => rs.filter((r) => !r.classList.contains('fhdr') && !r.classList.contains('fsechead')).map((r) => (r.children[k]?.textContent ?? '').trim()), i);
const trCells = (tbl, i) => tbl.evaluate((t, k) => [...t.querySelectorAll('tr')].filter((r) => r.querySelector('td')).map((r) => (r.children[k]?.textContent ?? '').trim()), i);
const tok = (s) => { const m = /^([\d.,]+)\s*([kM])?$/.exec(s); return m ? parseFloat(m[1].replace(/,/g, '')) * ({ k: 1e3, M: 1e6 }[m[2]] ?? 1) : NaN; };
const secs = (s) => { let t = 0, any = false; for (const [, v, u] of s.matchAll(/(\d+)\s*(s|min|h|d)\b/g)) { any = true; t += +v * { s: 1, min: 60, h: 3600, d: 86400 }[u]; } return any ? t : NaN; };
const sortedBy = (xs, key, dir) => xs.every((x, i) => i === 0 || (dir === 'asc' ? key(xs[i - 1]) <= key(x) : key(xs[i - 1]) >= key(x)));
const ariaOf = (scope, i) => sp.locator(`${scope} >> nth=${i}`).evaluate((e) => e.getAttribute('aria-sort'));
const e19 = [], e20 = [];
const SESS = '.sessions table.act th', SESSRows = '.sessions table.act';
try { // sessions
  await closeAll(sp); await sp.click('#actBtn'); await sp.waitForSelector('dialog[open] .sessions table.act'); await sp.waitForTimeout(500);
  const tbl = sp.locator(SESSRows); const repos = () => trCells(tbl, 1), tokens = () => trCells(tbl, 6);
  if (JSON.stringify(await repos()) !== JSON.stringify(REPO_ORDER)) e19.push(`sessions start order ${await repos()}`);
  await thBtn(SESS, 6).click({ timeout: 3000 }); await sp.waitForTimeout(250);
  let t = (await tokens()).map(tok); if (!sortedBy(t, (x) => x, 'asc') || (await ariaOf(SESS, 6)) !== 'ascending') e19.push(`Tokens click 1: ${t} aria-sort=${await ariaOf(SESS, 6)}`);
  const ar = await sp.locator(SESS).nth(6).locator('.sort-ar').evaluate((e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility === 'visible' && cs.display !== 'none'; }).catch(() => false);
  if (!ar) e19.push('Tokens: .sort-ar not visible while sorted');
  await thBtn(SESS, 6).click(); await sp.waitForTimeout(250); t = (await tokens()).map(tok); if (!sortedBy(t, (x) => x, 'desc') || (await ariaOf(SESS, 6)) !== 'descending') e19.push(`Tokens click 2: ${t} aria-sort=${await ariaOf(SESS, 6)}`);
  await thBtn(SESS, 6).click(); await sp.waitForTimeout(250); if (JSON.stringify(await repos()) !== JSON.stringify(REPO_ORDER) || (await ariaOf(SESS, 6)) !== null) e19.push(`Tokens click 3: order ${await repos()} aria-sort=${await ariaOf(SESS, 6)}, want original and none`);
  await thBtn(SESS, 5).click(); await sp.waitForTimeout(250); const byTime = await repos(); // C11: Last active sorts in time order
  if (JSON.stringify(byTime) !== JSON.stringify(REPO_BY_TIME)) e19.push(`Last active asc: ${byTime}, want ${REPO_BY_TIME}`);
  await thBtn(SESS, 6).click(); await sp.waitForTimeout(250); // leave Tokens ascending
  await sp.screenshot({ path: join(SHOTS, 'sorted-01-sessions-desc.png') });
  D.sessionsSorted = await sp.evaluate(PROBE);
  // C13 + E20: Repo column
  const widths = () => sp.locator(SESS).evaluateAll((a) => a.map((e) => e.getBoundingClientRect().width));
  const grip = '.sessions table.act th >> nth=1 >> .col-grip';
  const w0 = await widths(); await dragBy(sp, grip, 60, 0); const w1 = await widths();
  if (!close(w1[1], w0[1] + 60, 2)) e20.push(`sessions Repo +60: ${w0[1].toFixed(1)} -> ${w1[1].toFixed(1)}`);
  const other = w0.map((w, i) => (i === 1 ? 0 : Math.abs(w - w1[i]))); if (Math.max(...other) > 1) e20.push(`sessions other columns moved: ${w0.map((w, i) => `${i}:${w.toFixed(0)}>${w1[i].toFixed(0)}`).join(' ')}`);
  await dragBy(sp, grip, -500, 0); const w2 = await widths(); if (!close(w2[1], 60, 2)) e20.push(`sessions Repo -500: ${w2[1].toFixed(1)}, want 60`);
  await dragBy(sp, grip, 100, 0); const w3 = await widths(); if (!close(w3[1], 160, 3)) e20.push(`sessions Repo +100 from 60: ${w3[1].toFixed(1)}, want 160`);
  await sp.screenshot({ path: join(SHOTS, 'resized-07-columns.png') });
  D.reposW = w3[1]; D.reposW0 = w0[1];
  // asks: State, then Shift+ID
  const idx = await sp.locator('#dlgBody table.asks').evaluateAll((a) => a.reduce((b, t, i) => (t.querySelectorAll('td').length > (a[b]?.querySelectorAll('td').length ?? -1) ? i : b), 0));
  const asks = sp.locator('#dlgBody table.asks').nth(idx); const ath = (i) => asks.locator('th').nth(i);
  await ath(3).locator('.th-sort').click({ timeout: 3000 }); await ath(0).locator('.th-sort').click({ modifiers: ['Shift'] }); await sp.waitForTimeout(250);
  const st = await trCells(asks, 3), ids = await trCells(asks, 0); const pairs = st.map((s, i) => [s.toLowerCase(), ids[i].toLowerCase()]);
  const cmp = (a, b) => a.localeCompare(b, undefined, { numeric: true });
  if (pairs.length < 3 || !pairs.every((x, i) => i === 0 || cmp(pairs[i - 1][0], x[0]) < 0 || (cmp(pairs[i - 1][0], x[0]) === 0 && cmp(pairs[i - 1][1], x[1]) <= 0))) e19.push(`asks not ordered by state then id: ${pairs.map((x) => x.join('/')).join(', ')}`);
  if ((await ath(3).getAttribute('aria-sort')) !== 'ascending' || (await ath(0).getAttribute('data-sort-rank')) !== '2') e19.push(`asks header marks: State aria-sort=${await ath(3).getAttribute('aria-sort')}, ID rank=${await ath(0).getAttribute('data-sort-rank')}`);
  await sp.screenshot({ path: join(SHOTS, 'sorted-02-asks-two-keys.png') });
  D.asksIdx = idx;
} catch (e) { e19.push('sessions / asks: ' + err(e)); }
try { // agents list (Model) and done tasks (Took), then the column grip
  await closeAll(sp); await showActivity(sp); await sp.click('[data-show="all"]'); await sp.waitForSelector('.fsecrows .frow', { timeout: 6000 }); await sp.waitForTimeout(500);
  await sp.locator('.fagents .fhdr > *').nth(2).locator('.th-sort').click({ timeout: 3000 }); await sp.waitForTimeout(300);
  const groups = await sp.$$eval('.fagents .fsecrows', (gs) => gs.map((g) => [...g.querySelectorAll('.frow')].filter((r) => !r.classList.contains('fsechead')).map((r) => (r.children[2]?.textContent ?? '').trim().toLowerCase())));
  if (!groups.some((g) => new Set(g).size > 1)) e19.push(`agents: no group holds two models (${JSON.stringify(groups)})`);
  if (!groups.every((g) => sortedBy(g, (x) => x, 'asc'))) e19.push(`agents Model not sorted inside each group: ${JSON.stringify(groups)}`);
  if (!(await sp.locator('.fagents .fhdr > *').nth(2).getAttribute('aria-sort'))) e19.push('agents Model cell has no aria-sort');
  await sp.screenshot({ path: join(SHOTS, 'sorted-03-agents-model.png') });
  D.agentsSorted = await sp.evaluate(PROBE);
  const took = () => sp.$$eval('.ftasks .frows .frow', (rs) => rs.map((r) => (r.children[4]?.textContent ?? '').trim())); // C11: Took in time order
  const tk0 = await took(); await sp.locator('.ftasks .fhdr > *').nth(4).locator('.th-sort').click({ timeout: 3000 }); await sp.waitForTimeout(300); const tk1 = await took();
  if (tk1.length < 3) e19.push(`done tasks: only ${tk1.length} rows to sort`); else if (!sortedBy(tk1.map(secs), (x) => x, 'asc')) e19.push(`Took not in time order: ${tk1.join(' | ')} (was ${tk0.join(' | ')})`);
  // E20: agents Model grip +40
  const cols = () => sp.locator('.fagents').evaluate((e) => getComputedStyle(e).getPropertyValue('--frow-cols').trim().split(/\s+(?![^(]*\))/));
  const g = '.fagents .fhdr > * >> nth=2 >> .col-grip';
  await dragBy(sp, g, 40, 0); const c1 = await cols(); if (c1[2] !== '148px') e20.push(`agents --frow-cols 3rd track ${c1[2]} (all: ${c1.join(' ')}), want 148px`);
} catch (e) { e19.push('agents / tasks: ' + err(e)); }
try { // board Ready column
  await closeAll(sp); await showDesk(sp);
  const cw = () => sp.$$eval('#board .col', (a) => a.map((c) => ({ s: c.dataset.status, w: c.getBoundingClientRect().width })));
  const b0 = await cw(); await dragBy(sp, '#board .col[data-status="ready"] .col-grip', 80, 0); const b1 = await cw(); const r0 = b0.find((x) => x.s === 'ready').w, r1 = b1.find((x) => x.s === 'ready').w;
  if (!close(r1, r0 + 80, 2)) e20.push(`board Ready +80: ${r0.toFixed(1)} -> ${r1.toFixed(1)}`);
  const narrow = b1.filter((x) => x.s !== 'ready' && x.w < 160); if (narrow.length) e20.push(`board columns under 160: ${narrow.map((x) => `${x.s}=${x.w.toFixed(0)}`)}`);
  D.ready0 = r0; D.ready1 = r1;
} catch (e) { e20.push('board: ' + err(e)); }
// reload keeps, dblclick resets (E19 sorts, E20 widths)
try {
  await sp.reload({ waitUntil: 'load' }); await sp.waitForSelector('#board .card', { state: 'attached' }); await sp.waitForTimeout(900);
  const r1 = (await sp.$$eval('#board .col', (a) => a.find((c) => c.dataset.status === 'ready').getBoundingClientRect().width)); if (!close(r1, D.ready1, 2)) e20.push(`reload: board Ready ${r1.toFixed(1)}, want ${D.ready1?.toFixed(1)}`);
  await sp.dblclick('#board .col[data-status="ready"] .col-grip', { timeout: 3000 }).catch((e) => e20.push('board grip dblclick: ' + err(e))); await sp.waitForTimeout(350);
  const r2 = (await sp.$$eval('#board .col', (a) => a.find((c) => c.dataset.status === 'ready').getBoundingClientRect().width)); if (!close(r2, D.ready0, 3)) e20.push(`dblclick: board Ready ${r2.toFixed(1)}, want ${D.ready0?.toFixed(1)}`);
  await showActivity(sp); await sp.click('[data-show="all"]').catch(() => {}); await sp.waitForSelector('.fsecrows .frow'); await sp.waitForTimeout(400);
  if (!(await sp.locator('.fagents .fhdr > *').nth(2).getAttribute('aria-sort'))) e19.push('reload: agents Model sort lost');
  const c2 = (await sp.locator('.fagents').evaluate((e) => getComputedStyle(e).getPropertyValue('--frow-cols').trim().split(/\s+(?![^(]*\))/))); if (c2[2] !== '148px') e20.push(`reload: agents 3rd track ${c2[2]}, want 148px`);
  await sp.dblclick('.fagents .fhdr > * >> nth=2 >> .col-grip', { timeout: 3000 }).catch((e) => e20.push('agents grip dblclick: ' + err(e))); await sp.waitForTimeout(300);
  const c3 = (await sp.locator('.fagents').evaluate((e) => getComputedStyle(e).getPropertyValue('--frow-cols').trim().split(/\s+(?![^(]*\))/))); if (c3[2] && c3[2] !== '108px') e20.push(`dblclick: agents 3rd track ${c3[2]}, want 108px or unset`);
  await closeAll(sp); await sp.click('#actBtn'); await sp.waitForSelector('dialog[open] .sessions table.act'); await sp.waitForTimeout(500);
  if ((await ariaOf(SESS, 6)) !== 'ascending') e19.push(`reload: sessions Tokens aria-sort ${await ariaOf(SESS, 6)}, want ascending`);
  const asks = sp.locator('#dlgBody table.asks').nth(D.asksIdx ?? 0); if ((await asks.locator('th').nth(3).getAttribute('aria-sort')) !== 'ascending') e19.push('reload: asks State sort lost');
  const wr = await sp.locator(SESS).nth(1).evaluate((e) => e.getBoundingClientRect().width); if (!close(wr, D.reposW, 3)) e20.push(`reload: sessions Repo ${wr.toFixed(1)}, want ${D.reposW?.toFixed(1)}`);
  await sp.dblclick('.sessions table.act th >> nth=1 >> .col-grip', { timeout: 3000 }).catch((e) => e20.push('sessions grip dblclick: ' + err(e))); await sp.waitForTimeout(350);
  const w4 = await sp.locator(SESS).evaluateAll((a) => a.map((e) => e.getBoundingClientRect().width)); if (!close(w4[1], D.reposW0, 3)) e20.push(`dblclick: sessions Repo ${w4[1].toFixed(1)}, want ${D.reposW0?.toFixed(1)}`);
} catch (e) { e19.push('reload / reset: ' + err(e)); }
await sctx.close();

// ---- E21: the sun / moon pair ----
const e21 = [];
const rgbs = (s) => String(s).replace(/\s+/g, '');
try {
  for (const [W, H] of SIZES) {
    const c = await mk({ viewport: { width: W, height: H } }); const p = await openPage(c);
    const m = await p.evaluate(() => { const vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility === 'visible' && cs.display !== 'none'; };
      const sw = document.getElementById('themeSw'); if (!sw || !vis(sw)) return { missing: true };
      const rs = sw.getBoundingClientRect(); const others = [...document.querySelectorAll('body > header button, body > header select, body > header input, body > header a, body > header #flowSw')].filter((e) => !sw.contains(e) && vis(e) && e.id !== 'themeSw' && !e.closest('#flowSw:empty'));
      const far = others.filter((e) => e.getBoundingClientRect().right > rs.right + 0.5).map((e) => e.id || e.className || e.tagName); const edge = Math.max(rs.right, ...others.map((e) => e.getBoundingClientRect().right)); // T-0449 C1: after the theme group stand New ticket and Sign out (#newBtn, #outBtn), nothing else
      return { right: rs.right, edge, vw: innerWidth, far, btns: [...sw.querySelectorAll('button')].map((b) => ({ id: b.id, w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height, pressed: b.getAttribute('aria-pressed') })) }; });
    if (m.missing) { e21.push(`w${W}: #themeSw missing`); await c.close(); continue; }
    if (m.vw - m.edge > 16 || m.vw - m.edge < -0.5) e21.push(`w${W}: the last control of the bar ends at ${Math.round(m.edge)} of ${m.vw} (want within 16 px)`); // T-0449: the edge moved from the theme group to the last control
    if (m.far.some((id) => !['newBtn', 'outBtn'].includes(id))) e21.push(`w${W}: controls right of #themeSw: ${m.far.join(', ')} (T-0449 C1: only newBtn and outBtn)`);
    if (m.btns.length !== 1 || m.btns[0].id !== 'themeFlip' || m.btns[0].pressed !== null || m.btns[0].w < 24 || m.btns[0].h < 24) e21.push(`w${W}: buttons ${JSON.stringify(m.btns)}, want one themeFlip, no aria-pressed, 24 px or more (T-0449 C4: one button, no aria-pressed)`); // Δ 2026-12-22 (T-0218): Warm is the third (T-0140), 24 px wide since the reset button stands beside them
    if (W === 1920) {
      // Δ 2026-12-22 (T-0218): the ground is the one of the shared grid (grid.css, T-0140)
      const cs = () => p.evaluate(() => ({ attr: document.documentElement.getAttribute('data-theme'), bg: getComputedStyle(document.body).backgroundColor, label: document.querySelector('[data-testid="top-theme"]')?.getAttribute('aria-label') }));
      let s = await cs(); if (s.attr !== 'dark' || s.label !== 'Day') e21.push(`default: ${JSON.stringify(s)} (night, and the button offers Day)`);
      await topTheme(p, 'light'); await p.waitForTimeout(450); s = await cs();
      if (s.attr !== 'light' || rgbs(s.bg) !== 'rgb(251,252,253)' || s.label !== 'Night') e21.push(`day: ${JSON.stringify(s)}`);
      await p.reload({ waitUntil: 'load' }); await p.waitForSelector('#board .card', { state: 'attached' }); await p.waitForTimeout(700); s = await cs(); if (s.attr !== 'light' || rgbs(s.bg) !== 'rgb(251,252,253)') e21.push(`reload keeps light: ${JSON.stringify(s)}`);
      await topTheme(p, 'dark'); await p.waitForTimeout(450); s = await cs(); if (s.attr === 'light' || rgbs(s.bg) !== 'rgb(16,20,24)' || s.label !== 'Day') e21.push(`night: ${JSON.stringify(s)}`);
    }
    await c.close();
  }
  const flash = async (stored) => {
    const init = [() => { window.__t = null; const rec = () => { if (document.body && window.__t === null) { window.__t = document.documentElement.dataset.theme ?? ''; return true; } return false; }; if (!rec()) new MutationObserver((_, o) => { if (rec()) o.disconnect(); }).observe(document, { childList: true, subtree: true }); }];
    if (stored) init.unshift(() => { try { localStorage.setItem('desk-theme', 'light'); } catch { /* none */ } }); // C21: script 1 stores, script 2 records
    const c = await mk({}, { init }); const p = await openPage(c); const v = await p.evaluate(() => window.__t); await c.close(); return v;
  };
  const f1 = await flash(true), f0 = await flash(false);
  if (f1 !== 'light') e21.push(`no flash: stored light, data-theme when <body> appeared = "${f1}"`);
  if (f0 !== 'dark') e21.push(`no flash: empty storage, data-theme when <body> appeared = "${f0}"`);
} catch (e) { e21.push('theme: ' + err(e)); }

// ---- E23: keyboard ----
const e23 = [], seen = { handle: 0, sort: 0, grip: 0 };
const kctx = await mk(); const kp = await openPage(kctx);
async function tabScan(p, max) {
  await p.evaluate(() => document.activeElement?.blur());
  for (let i = 0; i < max; i++) {
    await p.keyboard.press('Tab');
    const r = await p.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const k = e.classList.contains('pane-handle') ? 'handle' : e.classList.contains('th-sort') ? 'sort' : e.classList.contains('col-grip') ? 'grip' : null;
      if (!k) return null; const cs = getComputedStyle(e); return { k, d: (e.dataset.pane ?? e.textContent.trim().slice(0, 14)) || k, o: `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineColor}` }; });
    if (!r) continue; seen[r.k]++;
    if (rgbs(r.o) !== '2pxsolidrgb(77,157,255)') e23.push(`${r.k} ${r.d}: outline "${r.o}"`);
  }
}
try {
  await showDesk(kp); await tabScan(kp, 160);
  await showActivity(kp); await kp.click('[data-show="all"]').catch(() => {}); await kp.waitForTimeout(400); await tabScan(kp, 200);
  await closeAll(kp); await kp.click('#actBtn'); await kp.waitForSelector('dialog[open] .sessions table.act'); await tabScan(kp, 120);
  for (const [k, what] of [['handle', '.pane-handle'], ['sort', '.th-sort'], ['grip', '.col-grip']]) if (!seen[k]) e23.push(`Tab never reached a ${what}`);
  await closeAll(kp); await showActivity(kp); await kp.click('[data-show="all"]').catch(() => {}); await kp.waitForTimeout(300);
  await kp.locator('.fagents .fhdr > *').nth(2).locator('.th-sort').focus({ timeout: 3000 }); await kp.keyboard.press('Enter'); await kp.waitForTimeout(250);
  const a = await kp.locator('.fagents .fhdr > *').nth(2).getAttribute('aria-sort'); if (!a) e23.push('Enter on a .th-sort did not sort');
} catch (e) { e23.push('keyboard: ' + err(e)); }
await kctx.close();

// ---- the steps ----
let passed = 0;
async function step(name, fn) { try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).slice(0, 1500)}`); } }
const must = (list, what) => { if (list.length) throw new Error(`${what}: ${list.length} offenders: ${[...new Set(list)].slice(0, 10).join(' | ')}`); };
const NAMES = SIZES.flatMap(([W]) => SCHEMES.flatMap((s) => VIEWS.map(([v]) => `w${W}-${s}-${v}`)));
await step('E15 20 shots, each over 10 kB', async () => {
  const have = new Set(readdirSync(SHOTS)); const bad = NAMES.filter((n) => !have.has(n + '.png') || statSync(join(SHOTS, n + '.png')).size <= 10_240);
  must(bad.concat(R.errors ?? []), 'shots');
});
await step('E16 work area under 15% (both sizes), 1366 fits', async () => {
  const bad = []; const line = {};
  for (const n of NAMES) { const w = WA[n]; const [W, , v] = [n.split('-')[0].slice(1), n.split('-')[1], n.split('-').slice(2).join('-')]; const key = `${W}:${v.slice(3)}`;
    if (!w || w.top == null) { bad.push(`${n} no work area`); continue; }
    const pc = w.top / w.H * 100; line[key] = Math.max(line[key] ?? 0, pc); if (pc >= 15) bad.push(`${n} top ${w.top.toFixed(0)} = ${pc.toFixed(1)}%`);
    if (W === '1366') { if (w.sw > 1366) bad.push(`${n} scrollWidth ${w.sw}`); if (w.hh == null || Math.abs(w.hh - 44) > 1) bad.push(`${n} header ${w.hh}`); } }
  const f = (W) => ['desk', 'activity', 'threads', 'accounts', 'usage'].map((v) => `${v} ${(line[`${W}:${v}`] ?? NaN).toFixed(1)}%`).join(' ');
  console.log(`work area: w1920 ${f(1920)} | w1366 ${f(1366)}`); must(bad, 'work area');
});
await step('E17 9 handles drag, clamp, stay open', async () => must(Object.entries(PR).flatMap(([id, r]) => r.e17.map((x) => `${id}: ${x}`)), 'drag'));
await step('E18 keys, reset, saved', async () => must(Object.entries(PR).flatMap(([id, r]) => r.e18.map((x) => `${id}: ${x}`)), 'keys'));
await step('E19 sort', async () => must(e19, 'sort'));
await step('E20 column resize', async () => must(e20, 'columns'));
await step('E21 theme pair', async () => must(e21, 'theme'));
await step('E22 contrast 4.5 on 20 screens, hairline 3:1', async () => {
  const bad = [];
  for (const n of NAMES) { const r = R[n]; if (!r) bad.push(`${n} no probe`); else { bad.push(...r.contrast.map((x) => `[${n}] ${x}`), ...r.unparsed.map((x) => `[${n}] unparsed ${x}`)); } }
  for (const [k, v] of Object.entries({ sessions: D.sessionsSorted, agents: D.agentsSorted })) if (!v) bad.push(`sorted ${k}: no probe`); else bad.push(...v.contrast.map((x) => `[sorted ${k}] ${x}`));
  for (const s of SCHEMES) { const h = hair[s]; if (!h) bad.push(`hairline ${s}: no .pane-handle`); else if (h.ratio < 3) bad.push(`hairline ${s} ${h.ratio.toFixed(2)} (${h.why})`); }
  must(bad, 'contrast');
});
await step('E23 keyboard: focus ring, Enter sorts, no console error', async () => {
  const errs = [...new Set(consoleErrors)]; if (errs.length) e23.push(`console errors: ${errs.slice(0, 4).join(' | ')}`); must(e23, 'keyboard');
});

await browser.close();
console.log(`TRY URL http://192.168.1.50:${PORT}/`);
console.log(`steps passed: ${passed} of 9`);
process.exit(passed < 9 ? 1 : 0);
