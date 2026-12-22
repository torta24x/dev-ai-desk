// BMV e2e [sev:high] Dev Desk T-0214: the Board beside Activity at 1920 on a scratch desk with made-up agents and tickets.
// Owner words (2026-12-22, verbatim): "major ambigity , there are 18 agnt running in activity but in barod there is only 1 task in review , are we failing to add task while wortking /retro"
// Run by hand: PLAYWRIGHT_DIR=<folder holding @playwright/test> node e2e/board-follows-agents.mjs
// Env: PLAYWRIGHT_DIR; DESK_E2E_SHOTS (optional, a second folder for the pictures; the first is .playwright-mcp here).
// Own HOME, desk folder, database, transcripts and port; no page may ask another host. Never port 4780 or 4800. Stops the
// server it started and removes its folder at the end. Exit 1 on any failed step.
import { createRequire } from 'node:module';
import { copyFileSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';

if (!process.env.PLAYWRIGHT_DIR) { console.log('need env PLAYWRIGHT_DIR'); process.exit(2); }
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test');
const WT = join(dirname(fileURLToPath(import.meta.url)), '..'); const { openStore } = await import(join(WT, 'src/store.mjs'));
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.once('error', rej); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
let PORT = await freePort(); while ([4780, 4800].includes(PORT)) PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`, TOP = mkdtempSync(join(tmpdir(), 'bmv-e2e-')), HOME = join(TOP, 'home'), DESK = join(TOP, 'desk'), PROJECTS = join(TOP, 'projects');
const SHOTS = [join(WT, '.playwright-mcp'), ...(process.env.DESK_E2E_SHOTS ? [process.env.DESK_E2E_SHOTS] : [])];
for (const d of [join(HOME, '.claude', 'hooks'), join(DESK, 'inbox'), PROJECTS, ...SHOTS]) mkdirSync(d, { recursive: true });
writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'medium\n');

let passed = 0, total = 0, child = null, browser = null;
async function step(name, fn) { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); } }
const eq = (a, b, w) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
const yes = (v, w) => { if (!v) throw new Error(w); };
try {
  const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8'));
  Object.assign(cfg, { title: 'Scratch desk', users: ['owner1', 'manager', 'auto'], owners: ['owner1'], agents: ['manager', 'auto'], similarAt: 0.5 }); delete cfg.loginCommand; delete cfg.repos;
  Object.assign(cfg.flow, { refreshMs: 1500, activeMs: 3_600_000, projectsDir: PROJECTS });
  cfg.autoMove = { ...cfg.autoMove, mode: 'on', since: new Date(Date.now() - 60_000).toISOString() };
  // The Branches reader is on for its merged list; its folder holds only git's worktree files, so a git read ends at once and no gh starts.
  cfg.branches = { ...cfg.branches, enabled: true, repos: [{ name: 'alpha', dir: join(TOP, 'alpha'), remote: 'gh', github: null, dev: 'gh/dev', main: 'gh/main', ci: [] }] };
  writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg));
  const store = openStore(join(DESK, 'desk.sqlite'), cfg);
  const add = (name, ownerWords, more = {}, fields = { repeatCheck: 'clear' }) => store.createTicket({ version: '1.0', category: 'Site', feature: 'Daily work', repo: 'alpha', name, ownerWords, prompt: `Build: ${ownerWords}`, fields, ...more }, 'owner1').key;
  const K = {};
  K.moved = add('Weekly site diary', 'one page with photos for each week', {}, {}); K.old = add('Supplier rate list', 'show supplier rates in a list'); K.like = add('Supplier rate list', 'show supplier rates in a list now', {}, {});
  K.blank = add('Crane booking calendar', 'book the tower crane by the hour', { prompt: null }); K.ready = add('Concrete test results', 'cube strength at seven days'); K.merged = add('Gate pass scanner', 'scan a visitor badge'); K.quiet = add('Tool store count', 'count drills every month', { prompt: null });
  const give = (key, branch) => store.update(key, { agent: 'by hand', model: 'sonnet', branch }, 'manager'); give(K.ready, 'work/cubes'); store.move(K.ready, 'ready', 'manager'); give(K.merged, 'work/gate'); store.move(K.merged, 'ready', 'manager'); store.move(K.merged, 'building', 'manager'); store.close();
  writeFileSync(join(DESK, 'branches-state.json'), JSON.stringify({ v: 1, seen: {}, merged: { alpha: { ['a'.repeat(40)]: { number: 12, base: 'dev', mergedAt: Date.now() + 1000, mergeOid: 'b'.repeat(40), branch: 'work/gate' } } } }));
  const tree = (branch) => { const id = branch.replace(/\W+/g, '-'), at = join(TOP, 'trees', id), g = join(TOP, 'alpha', '.git', 'worktrees', id); mkdirSync(at, { recursive: true }); mkdirSync(g, { recursive: true }); writeFileSync(join(g, 'gitdir'), join(at, '.git') + '\n'); writeFileSync(join(g, 'HEAD'), `ref: refs/heads/${branch}\n`); return at; };
  // Transcripts: one lead with no ticket, five helpers under it.
  const S = '00000000-0000-4000-8000-000000000001', P = join(PROJECTS, 'made-up'); mkdirSync(join(P, S, 'subagents'), { recursive: true }); const at = (min) => new Date(Date.now() - min * 60_000).toISOString();
  const lines = (min, prompt, branch, extra = []) => [...extra, { type: 'user', timestamp: at(min), cwd: '/nowhere/alpha', gitBranch: branch, message: { role: 'user', content: prompt } }, { type: 'assistant', timestamp: at(0), cwd: '/nowhere/alpha', gitBranch: branch, message: { id: `m${min}`, role: 'assistant', model: 'claude-sonnet-5-5', usage: { input_tokens: 900, output_tokens: 80 }, content: [{ type: 'text', text: 'Reading the page code' }] } }].map((x) => JSON.stringify(x)).join('\n') + '\n';
  writeFileSync(join(P, `${S}.jsonl`), lines(50, 'Keep the morning round going', 'dev', [{ type: 'custom-title', customTitle: 'Morning round' }]));
  const agents = [['build', K.moved, 'work/diary', 30], ['test', K.moved, 'work/diary-tests', 25], ['build', K.like, 'work/rates', 20], ['build', K.blank, 'work/crane', 15], ['run', K.ready, 'work/cubes', 10]];
  for (const [i, [word, key, branch, min]] of agents.entries()) { const id = `b00000000000000${i}`; writeFileSync(join(P, S, 'subagents', `agent-${id}.jsonl`), lines(min, `Work on ${key}. Folder ${tree(branch)}`, 'feature/of-the-session')); writeFileSync(join(P, S, 'subagents', `agent-${id}.meta.json`), JSON.stringify({ description: `${word} ${key}: made up` })); }
  const N = agents.length + 1, M = 4, NONE = 1, FIGURE = `${N} agents on ${M} tickets, ${NONE} with no ticket`;

  const log = openSync(join(TOP, 'server.log'), 'w');
  child = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: WT, stdio: ['ignore', log, log], env: { PATH: process.env.PATH, LANG: 'C.UTF-8', HOME, DESK_HOME: DESK, DESK_PORT: String(PORT) } });
  const get = async (p) => { const r = await fetch(BASE + p, { headers: { 'x-desk-user': 'owner1' } }); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };
  for (let i = 0; ; i++) { try { if ((await get('/api/auto-move')).last?.moved === 0 && (await get('/api/board')).activity.figure?.agents) break; } catch { /* not up yet */ } if (i > 120) throw new Error(`no server: ${readFileSync(join(TOP, 'server.log'), 'utf8').slice(-600)}`); await sleep(500); }

  browser = await chromium.launch(); const asked = [], errors = [];
  const open = async (width, theme = null) => { const ctx = await browser.newContext({ viewport: { width, height: 1080 } }); await ctx.addInitScript((t) => { localStorage.setItem('desk-user', 'owner1'); if (t) localStorage.setItem('desk-theme', t); }, theme);
    await ctx.route((u) => u.host !== `127.0.0.1:${PORT}`, (r) => { asked.push(new URL(r.request().url()).host); return r.abort(); }); const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(BASE + '/', { waitUntil: 'load' }); await p.waitForSelector('.card.running'); await p.waitForTimeout(400); return p; };
  const activity = async (p) => { await p.click('#flowTab'); await p.waitForFunction(() => [...document.querySelectorAll('.figure')].some((n) => n.offsetParent && n.textContent && !n.closest('#boardMain'))); await p.waitForTimeout(900); };
  const words = (p) => p.evaluate(() => [...document.querySelectorAll('.figure')].filter((n) => n.offsetParent && n.textContent).map((n) => n.textContent));
  const shot = async (p, name) => { const file = `t0214-${name}-1920.png`; await p.screenshot({ path: join(SHOTS[0], file) }); for (const d of SHOTS.slice(1)) copyFileSync(join(SHOTS[0], file), join(d, file)); };
  const card = (p, key) => p.locator('.card', { has: p.locator('.id', { hasText: key }) });
  const column = (p, key) => card(p, key).evaluate((n) => n.closest('.col').dataset.status);
  const board = await open(1920), act = await open(1920);

  await step('01 one ticket moved by itself: Building, "running 2", two moves by auto', async () => {
    eq(await column(board, K.moved), 'building', 'column'); eq(await card(board, K.moved).locator('.crun').textContent(), 'running 2', 'chip'); eq(await card(board, K.moved).locator('.cauto').count(), 0, 'red lines');
    const t = await get(`/api/tickets/${K.moved}`); eq(t.history.filter((h) => h.action === 'moved').map((h) => [h.who, h.detail.from, h.detail.to]), [['auto', 'inbox', 'ready'], ['auto', 'ready', 'building']], 'moves'); eq([t.branch, t.fields.repeatCheckBy.by], ['work/diary', 'auto'], 'filled'); eq(await column(board, K.ready), 'building', 'the ready ticket');
  });
  await step('02 red "Repeat check missing", in Inbox', async () => { eq(await column(board, K.like), 'inbox', 'column'); eq(await card(board, K.like).locator('.cauto').textContent(), `Repeat check missing: like ${K.old}`, 'red line'); });
  await step('03 red "Needs a prompt", in Inbox; a blank ticket with no agent stays plain', async () => { eq(await column(board, K.blank), 'inbox', 'column'); eq(await card(board, K.blank).locator('.cauto').textContent(), 'Needs a prompt', 'red line'); eq(await card(board, K.quiet).locator('.cauto').count(), 0, 'plain ticket'); });
  await step('04 merged: in Review with "Proof not recorded", no agent running', async () => { eq(await column(board, K.merged), 'review', 'column'); eq(await card(board, K.merged).locator('.cauto').textContent(), 'Proof not recorded', 'red line'); eq(await card(board, K.merged).locator('.crun').count(), 0, 'running chip'); });
  await step('05 the same figure on both pages; agents, tickets and none add up', async () => {
    await activity(act); eq(await words(board), [FIGURE], 'Board'); eq(await words(act), [FIGURE], 'Activity'); eq(await board.locator('.card.running').count(), M, 'running cards'); eq((await get('/api/flow/agents?state=active')).length, N, 'active agents');
    for (const p of [board, act]) eq((await p.locator('#flowN').textContent()).trim(), String(N), 'the count on the Activity tab');
  });
  await step('06 red lines whole and readable (4.5 to 1 or more) in the dark, light and warm looks', async () => {
    for (const theme of ['dark', 'light', 'warm']) { const p = await open(1920, theme); const got = await p.evaluate(() => { const rgb = (c) => { const x = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
      const lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
      return [...document.querySelectorAll('.cauto, .crun')].map((n) => { let b = n; while (b && rgb(getComputedStyle(b).backgroundColor)[3] < 255) b = b.parentElement; const x = lum(rgb(getComputedStyle(n).color)), y = lum(rgb(getComputedStyle(b ?? document.body).backgroundColor)); return { text: n.textContent, ratio: (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05), cut: n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1 }; }); });
      eq(got.length, 7, `${theme}: lines and chips`); for (const g of got) { yes(!g.cut, `${theme}: "${g.text}" is cut`); yes(g.ratio >= 4.5, `${theme}: "${g.text}" ${g.ratio.toFixed(2)} to 1`); } await p.context().close(); }
  });
  await step('07 the Board still starts in the top 15% and the page does not scroll sideways', async () => { const r = await board.evaluate(() => ({ top: document.querySelector('.col').getBoundingClientRect().top, w: document.documentElement.scrollWidth })); console.log(`     columns start at ${Math.round(r.top)} px`); yes(r.top <= 162, `columns start at ${r.top} px`); yes(r.w <= 1920, `page width ${r.w}`); });
  await step('08 pictures: Board, Activity, and both side by side', async () => {
    await shot(board, 'board'); await shot(act, 'activity'); const left = await open(960), right = await open(960); await activity(right); eq(await words(left), await words(right), 'the figure in the two halves'); const img = async (p) => `data:image/png;base64,${(await p.screenshot()).toString('base64')}`;
    const both = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage(); await both.setContent(`<body style="margin:0;display:flex"><img src="${await img(left)}" width="960" height="1080"><img src="${await img(right)}" width="960" height="1080"></body>`); await shot(both, 'board-beside-activity');
  });
  await step('09 more collections change nothing: no extra move, no extra history row', async () => { const keys = Object.values(K); const rows = async () => Promise.all(keys.map(async (k) => (await get(`/api/tickets/${k}`)).history.length)); const before = await rows(), runs = (await get('/api/flow')).collector.runs; for (let i = 0; i < 40 && (await get('/api/flow')).collector.runs < runs + 3; i++) await sleep(500); yes((await get('/api/flow')).collector.runs >= runs + 3, 'no three collections'); eq(await rows(), before, 'history rows'); });
  await step('10 the config file is read again with no restart: skipRepos, off, a bad value, on', async () => {
    const write = (auto) => writeFileSync(join(DESK, 'config.json'), JSON.stringify({ ...cfg, autoMove: { ...cfg.autoMove, ...auto } })); const until = async (what, fn) => { for (let i = 0; i < 40; i++) { if (await fn()) return; await sleep(500); } throw new Error(what); };
    const mode = async () => (await get('/api/auto-move')).mode, state = async (k) => (await get(`/api/tickets/${k}`)).status, runs = async () => (await get('/api/flow')).collector.runs, three = async () => { const n = await runs(); await until('no three collections', async () => (await runs()) >= n + 3); };
    const cwd = join(TOP, 'gamma'); mkdirSync(join(cwd, '.git'), { recursive: true }); writeFileSync(join(cwd, '.git', 'HEAD'), 'ref: refs/heads/dev\n'); const file = async (name, id) => { const r = await fetch(BASE + '/api/tickets', { method: 'POST', headers: { 'x-desk-user': 'owner1', 'content-type': 'application/json' }, body: JSON.stringify({ name, ownerWords: name, prompt: `Build ${name}`, repo: 'alpha', fields: { repeatCheck: 'clear' } }) }); const { key } = await r.json();
      const text = lines(1, `Work on ${key}. Folder ${tree(`work/${id}`)}`, 'dev').replaceAll('/nowhere/alpha', cwd); writeFileSync(join(P, S, 'subagents', `agent-${id}.meta.json`), JSON.stringify({ description: `build ${key}: made up` })); writeFileSync(join(P, S, 'subagents', `agent-${id}.jsonl`), text); return key; };
    write({ skipRepos: ['gamma'] }); await three(); const key = await file('Ladder inspection form', 'c000000000000001'); await three(); const seen = (await get('/api/flow/agents?state=active')).find((x) => x.id === 'c000000000000001'); eq(seen.repo ?? null, 'alpha', 'its ticket names the repo on the page'); eq(await state(key), 'inbox', 'an agent of a skipped repo');
    write({ mode: 'off' }); await until('still on', async () => (await mode()) === 'off'); await three(); eq(await state(key), 'inbox', 'off'); write({ skipRepos: 'gamma' }); await three(); eq([await mode(), await state(key)], ['off', 'inbox'], 'a bad value');
    write({}); await until('it did not start again', async () => (await state(key)) === 'building'); eq(await mode(), 'on', 'mode');
  });
  await step('11 no page error; no other host but the font service asked for, and that was blocked', async () => { eq(errors, [], 'errors'); eq([...new Set(asked)].filter((h) => !/^fonts\.(googleapis|gstatic)\.com$/.test(h)), [], 'hosts'); });
} finally {
  try { await browser?.close(); } catch { /* closed */ }
  if (child && child.exitCode === null) { const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await Promise.race([gone, sleep(5000)]); }
  rmSync(TOP, { recursive: true, force: true });
}
console.log(`pictures in ${SHOTS.join(' and ')}`); console.log(`steps passed: ${passed} of ${total}`);
process.exit(passed < total || total < 11 ? 1 : 0);
