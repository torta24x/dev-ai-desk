// FLW-T84 e2e [sev:high] Dev Desk T-0206: Medium, L1, L2, L3 in the header on a scratch stack (free port, own HOME, desk folder and word file).
// Owner words (2026-12-22 08:30, verbatim): "Dev Desk flow switch: Fable-only with timer : not needed , insted lets ahev 3 level
// in advance from current advance to 3rd level with fable only and then deploy"
// Run by hand: node e2e/flow-levels-page.mjs   (BASE_WT=<tree of the base commit> adds the width comparison at 1366)
// Never reads or writes the real ~/.claude, never a live port. Stops its own servers and removes its folders; the shots stay.
import { createRequire } from 'node:module';
import { rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, openSync, statSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { userInfo } from 'node:os';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
const require = createRequire('/home/person/code/AC_ERP/node_modules/@playwright/test/');
const { chromium } = require('@playwright/test');

const WT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCR = '/home/person/code/my-ops/scratch/desk1216/t0206/e2e', SHOTS = join(SCR, 'shots'), KEEP = join(WT, '.playwright-mcp');
mkdirSync(SHOTS, { recursive: true }); mkdirSync(KEEP, { recursive: true });
const REAL = join(userInfo().homedir, '.claude', 'hooks', 'chain-flow');
const realState = () => JSON.stringify([existsSync(REAL) ? readFileSync(REAL, 'utf8') : null, existsSync(REAL) ? statSync(REAL).mtimeMs : null, existsSync(REAL + '-until')]);
const realBefore = realState();
const rd = (f) => readFileSync(f, 'utf8').trim();
const eq = (a, b, w) => { if (a !== b) throw new Error(`${w}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`); };
const freePort = () => new Promise((r) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

const stacks = [];
async function stack(name, tree, { word, until = null }) {
  const root = join(SCR, `run-${process.pid}-${name}`), HOME = join(root, 'home'), DESK = join(root, 'desk');
  const file = join(HOME, '.claude', 'hooks', 'chain-flow'); mkdirSync(dirname(file), { recursive: true }); mkdirSync(DESK, { recursive: true });
  writeFileSync(file, word + '\n'); if (until) writeFileSync(file + '-until', `${until}\n`);
  const cfg = JSON.parse(readFileSync(join(tree, 'config.example.json'), 'utf8'));
  Object.assign(cfg, { users: ['owner', 'manager', 'person2'], owners: ['owner'], agents: ['manager'], host: '127.0.0.1', chainFlowFile: file, paths: { ...(cfg.paths ?? {}), claudeDir: join(HOME, '.claude'), chainFlowFile: file } });
  delete cfg.loginCommand; delete cfg.repos;
  writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));
  const port = await freePort(); if ([4780, 4800].includes(port)) throw new Error('live port');
  const env = { ...process.env, HOME, DESK_HOME: DESK, DESK_PORT: String(port) }; delete env.DESK_CONFIG; delete env.DESK_DB;
  const fd = openSync(join(root, 'server.log'), 'w');
  const child = spawn('node', ['--no-warnings', 'src/server.mjs'], { cwd: tree, stdio: ['ignore', fd, fd], env });
  const base = `http://127.0.0.1:${port}`; const s = { root, file, until: file + '-until', outbox: join(DESK, 'inbox', 'chain-flow'), log: join(DESK, 'chain-flow-log.jsonl'), base, child }; stacks.push(s);
  for (let i = 0; i < 80; i++) { try { if ((await fetch(base + '/api/board', { headers: { 'x-desk-user': 'owner' } })).ok) return s; } catch { /* not yet */ } await sleep(250); }
  throw new Error(`the ${name} server did not start: ${rd(join(root, 'server.log')).slice(-300)}`);
}
const cleanUp = async () => { for (const s of stacks) { if (s.child.exitCode == null) { const gone = new Promise((r) => s.child.once('exit', r)); s.child.kill('SIGTERM'); await Promise.race([gone, sleep(3000)]); if (s.child.exitCode == null && s.child.signalCode == null) { s.child.kill('SIGKILL'); await gone; } } rmSync(s.root, { recursive: true, force: true }); } };

let passed = 0, total = 0, browser;
async function step(name, fn) { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); } }
async function open(s, user, viewport = { width: 1920, height: 1080 }) {
  const p = await (await browser.newContext({ viewport })).newPage(); p.asked = 0; p.on('dialog', (d) => { p.asked++; d.dismiss(); });
  await p.goto(s.base + '/', { waitUntil: 'load' }); await p.waitForSelector('#me option', { state: 'attached' });
  // /api/people hides the manager (config.agents), so the non-owner is added to "I am" first
  // Δ 2027-01-02 (T-0449 slice 2): this desk has a second person (person2), so the "I am" picker is still there and acting as manager still works; with one person the page would swap the name back to the owner
  await p.evaluate((u) => { const me = document.getElementById('me'); if (![...me.options].some((o) => o.value === u)) me.add(new Option(u, u)); me.value = u; me.dispatchEvent(new Event('change')); }, user);
  await p.waitForSelector('#flowSw:not([hidden]) [aria-pressed="true"]'); await p.waitForTimeout(800); return p;
}
const chip = async (p) => (await p.textContent('#flowSw .fswchip')).trim();
const shot = async (p, name) => { const f = join(SHOTS, `${name}.png`); await p.screenshot({ path: f }); copyFileSync(f, join(KEEP, `t0206-${name}${/-\d+$/.test(name) ? '' : '-1920'}.png`)); };
const press = async (p, flow) => { await p.click(`#flowSw [data-flow="${flow}"]`); await p.waitForSelector(`#flowSw [data-flow="${flow}"][aria-pressed="true"]`, { timeout: 5000 }); };
const files = (s, flow) => { eq(rd(s.file), flow, 'word file'); eq(rd(s.outbox), flow, 'outbox'); eq(existsSync(s.until), false, 'until file'); eq(JSON.parse(rd(s.log).split('\n').at(-1)).flow, flow, 'log'); };
const measure = (p) => p.evaluate(() => { const h = document.querySelector('body > header'), f = document.getElementById('flowSw'); const r = (x) => Math.round(x * 10) / 10;
  return { header: r(h.getBoundingClientRect().height), headerScroll: h.scrollWidth, headerClient: h.clientWidth, flowSw: r(f.getBoundingClientRect().width), flowScroll: f.scrollWidth, flowClient: f.clientWidth, mac: r(f.querySelector('[data-flow-mac]').getBoundingClientRect().width), rest: r([...f.children].filter((c) => !c.hidden && !c.matches('[data-flow-mac]')).reduce((n, c) => n + c.getBoundingClientRect().width, 0)) }; });

try {
  browser = await chromium.launch();
  const s = await stack('new', WT, { word: 'fable', until: Math.floor(Date.now() / 1000) + 6 * 3600 });
  const page = await open(s, 'owner');
  await step('01 a leftover fable with a future until reads Advanced L1 and the until file is gone (temp word file proven)', async () => {
    eq(await chip(page), 'Flow: Advanced L1', 'chip'); files(s, 'advanced'); eq(rd(s.log).includes('fable retired'), true, 'log line');
  });
  await step('02 four buttons Medium, L1, L2, L3; L1 pressed', async () => {
    eq((await page.$$eval('#flowSw button', (a) => a.map((b) => `${b.dataset.flow}=${b.textContent.trim()}=${b.getAttribute('aria-label') ?? ''}`))).join('|'),
      'medium=Medium=|advanced=L1=Advanced level 1|advanced2=L2=Advanced level 2|advanced3=L3=Advanced level 3', 'buttons');
    eq(await page.getAttribute('#flowSw [data-flow="advanced"]', 'aria-pressed'), 'true', 'L1 pressed'); await shot(page, 'levels-l1');
  });
  for (const [n, flow, text] of [['03', 'advanced2', 'Advanced L2'], ['04', 'advanced3', 'Advanced L3'], ['05', 'advanced', 'Advanced L1'], ['06', 'medium', 'Medium']]) {
    await step(`${n} one click sets ${text}; nothing asked`, async () => {
      await press(page, flow); eq(await chip(page), `Flow: ${text}`, 'chip'); files(s, flow);
      eq(page.asked, 0, 'dialogs'); eq(await page.locator('#flowSw input').count(), 0, 'inputs');
      if (/Start|End Fable/.test(await page.textContent('#flowSw'))) throw new Error('timer words in the switch');
      if (flow === 'advanced2') await shot(page, 'levels-l2'); if (flow === 'advanced3') await shot(page, 'levels-l3');
    });
  }
  await step('07 a reload keeps the level', async () => { await press(page, 'advanced3'); await page.reload({ waitUntil: 'load' }); await page.waitForSelector('#flowSw [data-flow="advanced3"][aria-pressed="true"]'); eq(await chip(page), 'Flow: Advanced L3', 'chip'); });
  await step('08 a non-owner sees all four disabled and the chip', async () => {
    const p = await open(s, 'manager'); eq((await p.$$eval('#flowSw [data-flow]', (a) => a.map((b) => b.disabled))).join(), 'true,true,true,true', 'disabled');
    eq(await p.isVisible('#flowSw .fswchip'), true, 'chip'); eq(await chip(p), 'Flow: Advanced L3', 'chip'); await shot(p, 'levels-non-owner'); await p.close();
  });
  await step('09 at 1920 the header is one 44 px row with no overflow', async () => {
    const m = await measure(page); console.log('     1920 new ', JSON.stringify(m)); eq(m.header, 44, 'header height');
    if (m.headerScroll > m.headerClient) throw new Error(`header overflows ${m.headerScroll} > ${m.headerClient}`); if (m.flowScroll > m.flowClient) throw new Error(`switch overflows ${m.flowScroll} > ${m.flowClient}`);
  });
  const small = { width: 1366, height: 768 };
  const p6 = await open(s, 'owner', small); const now = await measure(p6); await shot(p6, 'levels-1366'); console.log('     1366 new ', JSON.stringify(now));
  await step('10 at 1366 with L3 and "Mac not reporting" the header stays one 44 px row with no overflow', async () => {
    eq((await p6.textContent('#flowSw [data-flow-mac]')).trim(), 'Mac not reporting', 'Mac word'); eq(now.header, 44, 'header height');
    if (now.headerScroll > now.headerClient) throw new Error(`header overflows ${now.headerScroll} > ${now.headerClient}`);
  });
  if (process.env.BASE_WT) {
    const b = await stack('base', process.env.BASE_WT, { word: 'advanced' }); const was = await measure(await open(b, 'owner', small)); console.log('     1366 base', JSON.stringify(was));
    await step('11 at 1366 the switch hides no more than on the base', async () => { const hid = (m) => m.flowScroll - m.flowClient; if (hid(now) > Math.max(0, hid(was))) throw new Error(`hidden ${hid(now)} px, base ${hid(was)} px`); if (now.rest > was.rest || now.mac < was.mac) throw new Error(`chip and buttons ${now.rest} px, Mac word ${now.mac} px; base ${was.rest} and ${was.mac}`); });
  }
} catch (e) { total++; console.log(`FAIL ${e.message}`); } finally { await browser?.close(); await cleanUp(); }
await step('12 the real ~/.claude/hooks/chain-flow is untouched, no chain-flow-until appeared; own folders gone', async () => { eq(realState(), realBefore, 'real word file'); for (const s of stacks) eq(existsSync(s.root), false, s.root); });
console.log(`shots ${SHOTS}`); console.log(`steps passed: ${passed} of ${total}`);
process.exit(passed === total ? 0 : 1);
