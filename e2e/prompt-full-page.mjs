// DDN-T44 e2e [sev:high] Dev Desk T-0105 r14: a 1,222-character Mac prompt on the agent page at 1920, and a first-part-only row.
// Delta 2026-12-29 (T-0324, class b): the Activity card is not shown beside the Board any more; the step reaches Activity by the side tab #stripR (D11). What it checks is unchanged.
// Owner words (2026-12-06, verbatim): "prompts in dev desk nodes are not visibale , if they are ther but not visible then make them suraface to UI else identify the gap and fix this post that run /retro"
// Run by hand: node e2e/prompt-full-page.mjs   Never gives the live desk folder to the server: it runs on a copy in the scratch folder.
import { createRequire } from 'node:module';
import { rmSync, mkdirSync, writeFileSync, readFileSync, cpSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';

const { chromium } = createRequire(join(homedir(), 'code/personal/career-ops-desk/'))('@playwright/test');
const WT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCR = join(homedir(), 'code/my-ops/scratch/t0105'), HOME = join(SCR, 'home'), DESK = join(SCR, 'desk');
const SHOTS = join(homedir(), 'code/my-ops/dev-desk-work/T-0105/shots');
const LIVE = join(homedir(), 'code/my-ops/dev-desk');
const free = (p) => new Promise((res) => { const s = net.createServer(); s.once('error', () => res(false)); s.listen(p, '127.0.0.1', () => s.close(() => res(true))); });
let PORT = 0; for (let p = 4790; p <= 4799 && !PORT; p++) if (await free(p)) PORT = p;
if (!PORT) { console.log('no free port 4790-4799'); process.exit(2); }
const BASE = `http://127.0.0.1:${PORT}`;

rmSync(DESK, { recursive: true, force: true }); rmSync(HOME, { recursive: true, force: true });
mkdirSync(join(HOME, '.claude', 'hooks'), { recursive: true }); mkdirSync(join(DESK, 'inbox'), { recursive: true }); mkdirSync(SHOTS, { recursive: true });
writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'medium\n');
// the copy of the live data: VACUUM INTO from a read-only handle, else a plain file copy
let copy = 'vacuum', macRowsAt100 = null;
try { const src = new DatabaseSync(join(LIVE, 'data/desk.sqlite'), { readOnly: true });
  try { macRowsAt100 = src.prepare("SELECT count(*) c FROM flow_agent WHERE machine IS NOT NULL AND length(prompt) = 100").get().c; } catch { /* old shape */ }
  src.exec(`VACUUM INTO '${join(DESK, 'desk.sqlite')}'`); src.close(); }
catch { copy = 'cp'; for (const x of ['', '-wal', '-shm']) { const f = join(LIVE, 'data/desk.sqlite' + x); if (existsSync(f)) cpSync(f, join(DESK, 'desk.sqlite' + x)); } }
const cfg = JSON.parse(readFileSync(join(LIVE, 'config.json'), 'utf8'));
for (const k of ['public', 'loginCommand', 'usage', 'heldFile', 'dual', 'repos']) delete cfg[k];
cfg.host = '127.0.0.1'; cfg.flow = { refreshMs: 2000 };
writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));

const lines = []; while (lines.join('\n').length < 1100) lines.push(`line ${lines.length + 1}: the prompt text that has to stay whole on the page`);
const full = (lines.join('\n') + '\n').padEnd(1222 - 7, '.') + 'END1222';
const ask = full.split('\n')[0].slice(0, 100).padEnd(100, 'x');
const N = Date.now();
const agent = (id, session, title, extra) => ({ id, session, parent: null, kind: 'lead', project: 'e2e', model: 'claude-opus-5-5', title, state: 'active', started: N - 60_000, last: N, ...extra });
writeFileSync(join(DESK, 'inbox', 'mac.json'), JSON.stringify({ machine: 'mac', at: N, agents: [
  agent('e2e-full-0001', 'e2e-s1', 'T-0105 full prompt', { prompt: full, ask }),
  agent('e2e-part-0002', 'e2e-s2', 'T-0105 first part only', { ask: 'p'.repeat(100) })] }));

const env = { ...process.env, HOME, DESK_HOME: DESK, DESK_PORT: String(PORT) };
for (const k of ['DESK_DB', 'DESK_CONFIG', 'DESK_USAGE_ENV']) delete env[k];
const child = spawn('node', ['--no-warnings', 'src/server.mjs'], { cwd: WT, stdio: 'ignore', env });
writeFileSync(join(SCR, 'stack.pid'), String(child.pid));
let failed = 0, browser, page;
const check = (name, ok, why = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ': ' + why}`); if (!ok) failed++; };
const shots = [];
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/board', { headers: { 'x-desk-user': 'owner' } })).ok) break; } catch { /* not yet */ } await sleep(500); }
  const get = async (id) => { for (let i = 0; i < 40; i++) { const r = await fetch(`${BASE}/api/flow/agents/${id}`, { headers: { 'x-desk-user': 'owner' } }); if (r.status === 200) return r.json(); await sleep(500); } return null; };
  const A = await get('mac-e2e-full-0001'), B = await get('mac-e2e-part-0002');
  check('1a API whole prompt: 1222 chars, no promptPartial', A?.prompt?.length === 1222 && !('promptPartial' in A), JSON.stringify([A?.prompt?.length, A?.promptPartial]));
  check('1b API ask-only: 100 chars, promptPartial true', B?.prompt?.length === 100 && B?.promptPartial === true, JSON.stringify([B?.prompt?.length, B?.promptPartial]));

  browser = await chromium.launch();
  page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
  await page.goto(BASE + '/', { waitUntil: 'load' }); await page.waitForSelector('#me option', { state: 'attached' });
  await page.evaluate(() => { const me = document.getElementById('me'); me.value = 'owner'; me.dispatchEvent(new Event('change')); });
  await page.waitForTimeout(1200);
  if (await page.$('[data-card="activity"].narrow')) await page.click('#stripR');
  await page.waitForSelector('[data-show="all"]'); await page.click('[data-show="all"]');
  await page.waitForSelector('.fnode', { timeout: 20000 }); await page.waitForTimeout(2500);
  const open = async (id, title) => { // the Agents list row (the graph is crowded by the copied live data)
    const row = page.locator('.frow', { hasText: title }).first();
    await row.scrollIntoViewIfNeeded(); await row.click({ timeout: 8000 }); return 'list';
  };
  const via = await open('mac-e2e-full-0001', 'T-0105 full prompt');
  await page.waitForSelector('.apanel', { state: 'visible', timeout: 10000 });
  const txt = await page.locator('.apanel').innerText();
  check('3a panel label "(1,222 characters)"', txt.includes('Prompt it was given (1,222 characters)'), txt.slice(0, 200));
  const fp = (await page.locator('.fprompt-full').innerText()).replace(/\r/g, '');
  check('3b .fprompt-full 1222 chars, ends END1222', fp.length === 1222 && fp.endsWith('END1222'), `${fp.length}`);
  const topFrac = await page.locator('.fprompt-full').evaluate((e) => e.getBoundingClientRect().top / 1080);
  console.log(`info: .fprompt-full top at ${(topFrac * 100).toFixed(1)}% of 1080 (opened via ${via})`);
  await page.waitForTimeout(1200); // the panel slides in
  await page.screenshot({ path: join(SHOTS, '01-mac-node-full-prompt-1222.png') }); shots.push('01-mac-node-full-prompt-1222.png');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await open('mac-e2e-part-0002', 'T-0105 first part only'); await page.waitForSelector('.apanel', { state: 'visible', timeout: 10000 });
  const t2 = await page.locator('.apanel').innerText();
  check('4 panel shows the 100 chars', t2.includes('(100 characters)') || t2.includes('first part, 100'), t2.slice(0, 200));
  console.log(`info: "Only the first part reached the desk" on screen: ${t2.includes('Only the first part reached the desk') ? 'yes' : 'no'}`);
  await page.waitForTimeout(1200); // the panel slides in
  await page.screenshot({ path: join(SHOTS, '02-mac-node-partial-100.png') }); shots.push('02-mac-node-partial-100.png');
  console.log(JSON.stringify({ port: PORT, copy, macRowsAt100, shots }));
} catch (e) { check('run', false, e.message.split('\n')[0]); if (typeof page !== 'undefined') { await page.screenshot({ path: join(SCR, 'fail.png') }); console.log('info:', await page.evaluate(() => [document.querySelectorAll('.fnode').length, [...document.querySelectorAll('.frow')].slice(0, 8).map((x) => x.textContent.slice(0, 60)), [...document.querySelectorAll('.fchips button, .fchip')].map((x) => x.textContent)])); } }
finally {
  try { await browser?.close(); } catch { /* closed */ }
  child.kill('SIGTERM'); await sleep(500);
  rmSync(DESK, { recursive: true, force: true }); rmSync(HOME, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
