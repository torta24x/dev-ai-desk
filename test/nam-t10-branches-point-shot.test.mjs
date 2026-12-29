// NAM-T10 [sev:med] Dev Desk T-0389 (D13): the card of an opened point on the Branches dial says the agent's name, in a real browser at 1920.
// Owner words (12-29, verbatim): "In the whole graph system where we're doing the agents definition, let's have them named. So a reviewer will
// have its own name, right? But have an initial. So R is for review, D for development, T is for testing, something of that sort,
// and have a generic name to them, agent, so that it is very clearly understandable."
// Review of T-0389, 12-29: the point card (pointWords, branches.js) had no real-page proof. NAM-T8 s5 holds the words; this holds the page: hover a work-lane point of the dial, the card starts with the name.
// Runs only with PLAYWRIGHT_DIR (the folder holding @playwright/test); own HOME, desk folder, port over 48100, DESK_* dropped; stops its own server by the pid it started. Made-up data.
// Picture: .playwright-mcp/t0389-branches-point-1920.png (1920 x 1080).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { user, said, title } from './helpers/pse-fixture.mjs';
import { ROWS } from './fixtures/nam/tree.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MODEL = { 'claude-fable-zz': 'claude-fable-5-2', 'claude-opus-zz': 'claude-opus-5-5', 'claude-sonnet-zz': 'claude-sonnet-5-5', 'claude-haiku-zz': 'claude-haiku-4-5' };
const freeAt = (port) => new Promise((res) => { const s = net.createServer(); s.once('error', () => res(false)); s.listen(port, '127.0.0.1', () => s.close(() => res(true))); });

test('NAM-T10 the card of a work point on the Branches dial starts with the agent name (1920 picture)', { skip: process.env.PLAYWRIGHT_DIR ? false : 'NOT RUN: no PLAYWRIGHT_DIR' }, async (t) => {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test'); const { openStore } = await import(join(ROOT, 'src/store.mjs'));
  let PORT = 48100 + Math.floor(Math.random() * 800); while (!(await freeAt(PORT))) PORT++;
  const TOP = mkdtempSync(join(tmpdir(), 'nam10-')), HOME = join(TOP, 'home'), DESK = join(TOP, 'desk'), PROJECTS = join(TOP, 'projects'), ALPHA = join(TOP, 'alpha'), SHOTS = join(ROOT, '.playwright-mcp');
  for (const d of [join(HOME, '.claude', 'hooks'), join(DESK, 'inbox'), PROJECTS, ALPHA, SHOTS]) mkdirSync(d, { recursive: true }); writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'medium\n');
  let child = null, browser = null; t.after(async () => { try { await browser?.close(); } catch { /* closed */ } if (child && child.exitCode === null) { const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await Promise.race([gone, sleep(5000)]); } rmSync(TOP, { recursive: true, force: true }); });
  const cfg = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8')); Object.assign(cfg, { title: 'Scratch desk', users: ['owner1', 'manager'], owners: ['owner1'], agents: ['manager'] }); delete cfg.loginCommand; delete cfg.repos;
  Object.assign(cfg.flow, { refreshMs: 1500, activeMs: 90_000, projectsDir: PROJECTS }); cfg.autoMove = { ...cfg.autoMove, mode: 'off' };
  const git = (...a) => execFileSync('git', ['-c', 'user.name=Test Person', '-c', 'user.email=person@example.com', ...a], { cwd: ALPHA, stdio: 'ignore' });
  git('init', '-q'); git('symbolic-ref', 'HEAD', 'refs/heads/dev'); writeFileSync(join(ALPHA, 'a.txt'), 'made up\n'); git('add', 'a.txt'); git('commit', '-q', '-m', 'first'); git('checkout', '-q', '-b', 'feature/names-made-up-job'); writeFileSync(join(ALPHA, 'b.txt'), 'more\n'); git('add', 'b.txt'); git('commit', '-q', '-m', 'second');
  cfg.branches = { ...cfg.branches, enabled: true, repos: [{ name: 'alpha', dir: ALPHA, remote: 'gh', github: null, dev: 'dev', main: 'dev', ci: [] }] }; writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg));
  const store = openStore(join(DESK, 'desk.sqlite'), cfg); const KA = store.createTicket({ version: '1.0', category: 'Site', feature: 'Daily work', repo: 'alpha', name: 'Made-up amend job', ownerWords: 'amend the made-up bound list', prompt: 'Build: x', fields: { repeatCheck: 'clear' } }, 'owner1').key;
  store.update(KA, { agent: 'by hand', model: 'sonnet', branch: 'feature/names-made-up-job' }, 'manager');
  const S = '00000000-0000-4000-8000-0000000000bb', P = join(PROJECTS, 'made-up'); mkdirSync(join(P, S, 'subagents'), { recursive: true }); const T0 = Date.now() - 100 * 60_000, o = { cwd: '/nowhere/alpha', branch: 'feature/names-made-up-job' }, old = Date.now() - 45 * 60_000;
  writeFileSync(join(P, `${S}.jsonl`), [title('made-up lead'), user('do the made-up job', T0, o), said('lead1', T0 + 10, { ...o, text: 'planning' })].join('\n') + '\n');
  for (const [id, d, off, m] of ROWS.filter((r) => /T-0108/.test(r[1])).slice(0, 12)) { const w = d.replaceAll('T-0108', KA), f = join(P, S, 'subagents', `agent-${id}.jsonl`);
    writeFileSync(f, [user(`${w} please`, T0 + off, o), said(`m-${id}`, T0 + off + 10, { ...o, model: MODEL[m], text: 'working' })].join('\n') + '\n'); writeFileSync(join(P, S, 'subagents', `agent-${id}.meta.json`), JSON.stringify({ name: w, description: w })); utimesSync(f, old / 1000, old / 1000); }
  const env = { PATH: process.env.PATH, LANG: 'C.UTF-8', HOME, DESK_HOME: DESK, DESK_PORT: String(PORT) }; const log = openSync(join(TOP, 'server.log'), 'w');
  child = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: ROOT, stdio: ['ignore', log, log], env }); const BASE = `http://127.0.0.1:${PORT}`;
  const get = async (p) => { const r = await fetch(BASE + p, { headers: { 'x-desk-user': 'owner1' } }); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };
  for (let i = 0; ; i++) { try { const a = await get('/api/flow/agents?state=all&limit=1000'); if (a.filter((x) => x.who).length >= 10) break; } catch { /* not up yet */ } if (i > 150) assert.fail('no server or no names'); await sleep(500); }
  const row = async () => { const r = await get('/api/branches?repo=alpha'); return (r.repos ?? []).flatMap((x) => x.rows ?? []).find((x) => x.branch === 'feature/names-made-up-job'); };
  for (let i = 0; i < 40 && !((await row())?.trail?.steps ?? []).some((s) => s[5]); i++) await sleep(1000); assert.ok(((await row())?.trail?.steps ?? []).some((s) => s[5]), 'the steps of the branch carry names');
  browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } }); await ctx.addInitScript(() => localStorage.setItem('desk-user', 'owner1')); const page = await ctx.newPage();
  await page.goto(BASE + '/#branches', { waitUntil: 'load' }); await page.click('#brTab').catch(() => {}); const M = '#branchesMain'; await page.locator(`${M} [data-key="v:dial"]`).click(); await page.waitForSelector(`${M} [data-row]`, { timeout: 30_000 }).catch(async (e) => { t.diagnostic(`page: ${(await page.locator('body').innerText()).slice(0, 400).replace(/\n/g, ' | ')}; ${await page.locator('#brTab').getAttribute('aria-pressed')}`); throw e; });
  await page.waitForSelector(`${M} .brdialsvg`, { state: 'visible' }); await page.waitForTimeout(1200);
  const points = () => page.evaluate(() => [...document.querySelectorAll('#branchesMain [data-spoke] [data-kind][data-lane="work"]')].map((n) => { const b = n.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width }; }).filter((p) => p.w > 0));
  const work = await points(); assert.ok(work.length >= 1, 'a work-lane point is on the dial'); let said1 = null;
  for (const p of work) { await page.mouse.move(3, 3); await page.mouse.move(p.x, p.y); const card = page.locator(`${M} .brcard`); try { await card.waitFor({ state: 'visible', timeout: 3000 }); } catch { continue; } const text = (await card.textContent()) ?? ''; if (/\b[WPCXDTR]\d+ \w+ agent/.test(text)) { said1 = text; break; } }
  assert.ok(said1, 'the card of a work point says the name, like "D2 Dev agent"'); await page.screenshot({ path: join(SHOTS, 't0389-branches-point-1920.png') }); t.diagnostic(`card: ${said1.slice(0, 120)}`);
});
