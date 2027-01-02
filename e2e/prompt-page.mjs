// PRM-T11 e2e [sev:high] Dev Desk T-0128: the Prompts tab on a scratch stack: public listener behind a fake Access token, passcode, send, deliver, reply, limits.
// Delta 2026-12-29 (T-0333, class b): Prompts and Threads are off unless the config says tabs: {prompts, threads}; the fixture config now says so. What the steps check is unchanged.
// Owner words (2026-12-13, verbatim): "deploy dev dash onto public URL ... We should be able to give prompt for this particular window from there."
// Run by hand after W1 and W2 are committed: node e2e/prompt-page.mjs
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (scratch folder), DESK_E2E_PORT (local listener port), DESK_E2E_PORT2 (public listener port).
// In-process scratch stack: own HOME and desk folder, createDeskServer for the local, the public and a public-with-prompts-off listener,
// one openPrompts with a fake exec (never a real tmux), the Access token made by test/fixtures/fake-access.mjs. No live port, no network, no tunnel.
// Shots 1920x1080 in <scratch>/shots. Prints "steps N of N" honestly: a step that fails or is skipped counts as not passed. Exits non-zero on any fail. Stops its own servers at the end.
import { createRequire } from 'node:module';
import { rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

for (const k of ['PLAYWRIGHT_DIR', 'DESK_E2E_SCRATCH', 'DESK_E2E_PORT', 'DESK_E2E_PORT2']) if (!process.env[k]) { console.log(`need env ${k}`); process.exit(2); }
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test');
const WT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCR = process.env.DESK_E2E_SCRATCH, PORT = Number(process.env.DESK_E2E_PORT), PORT2 = Number(process.env.DESK_E2E_PORT2);
const HOME = join(SCR, 'home'), DESK = join(SCR, 'desk'), SHOTS = join(SCR, 'shots');
for (const p of [PORT, PORT2]) {
  const busy = await new Promise((res) => { const s = net.connect(p, '127.0.0.1'); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); });
  if (busy) { console.log(`port ${p} is busy`); process.exit(2); }
}
rmSync(DESK, { recursive: true, force: true }); rmSync(HOME, { recursive: true, force: true }); rmSync(SHOTS, { recursive: true, force: true });
mkdirSync(join(HOME, '.claude'), { recursive: true }); mkdirSync(join(DESK, 'inbox'), { recursive: true }); mkdirSync(SHOTS, { recursive: true });
process.env.HOME = HOME; process.env.DESK_HOME = DESK;

const { openStore } = await import(join(WT, 'src/store.mjs'));
const { createDeskServer } = await import(join(WT, 'src/server.mjs'));
const { openPasscodes } = await import(join(WT, 'src/auth.mjs'));
const { openAccess } = await import(join(WT, 'src/access.mjs'));
const { openPrompts } = await import(join(WT, 'src/prompts.mjs'));
const { sign, claims, jwks, countingFetch, TEAM, AUD } = await import(join(WT, 'test/fixtures/fake-access.mjs'));
const { fakeExec, SCREENS } = await import(join(WT, 'test/fixtures/fake-pane.mjs'));

const PANE = 'desk-pane-1';
const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8'));
Object.assign(cfg, { tabs: { prompts: true, threads: true }, users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], host: '127.0.0.1', allowedHosts: [],
  system: { refreshMs: 60000, topN: 10, staleMs: 90000, name: 'QServer' },
  access: { enabled: true, teamDomain: TEAM, aud: AUD, emails: { 'owner1@example.test': 'owner1' } },
  prompt: { ...cfg.prompt, enabled: true, publicOn: true, perMinute: 3, pollMs: 1000, targets: { manager: PANE } } });
delete cfg.loginCommand; delete cfg.repos;
const mk = (name, c) => { const dir = join(DESK, name); mkdirSync(dir, { recursive: true }); const file = join(dir, 'desk.sqlite'); const store = openStore(file, c);
  store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'Plain ticket', ownerWords: 'plain', repo: 'dev-desk' }, 'owner1'); return { dir, file, store }; };
const exec = fakeExec({ [PANE]: SCREENS.idle });
const a = mk('main', cfg);
const passcodes = openPasscodes(join(a.dir, 'passcodes.json')); passcodes.set('owner1', 'scratch passcode 1234');
const prompts = openPrompts({ file: a.file, config: cfg, store: a.store, exec, passcodes }); // Δ 2026-12-16 (T-0128): passcode on every send
const access = openAccess({ teamDomain: TEAM, aud: AUD, emails: cfg.access.emails, fetchJson: countingFetch(() => jwks('k1')) });
const local = createDeskServer(a.store, { prompts });
const pub = createDeskServer(a.store, { publicMode: true, passcodes, access, prompts });
// A second public desk with prompts off (publicOn false), on its own folder and a free port.
const cfgOff = { ...cfg, prompt: { ...cfg.prompt, publicOn: false } }; const b = mk('off', cfgOff);
const promptsOff = openPrompts({ file: b.file, config: cfgOff, store: b.store, exec: fakeExec({ [PANE]: SCREENS.idle }) });
const passOff = openPasscodes(join(b.dir, 'passcodes.json')); passOff.set('owner1', 'scratch passcode 1234');
const pubOff = createDeskServer(b.store, { publicMode: true, passcodes: passOff, access, prompts: promptsOff });
const listen = (s, p) => new Promise((r) => s.listen(p, '127.0.0.1', r));
await listen(local, PORT); await listen(pub, PORT2); await listen(pubOff, 0);
const LOCAL = `http://127.0.0.1:${PORT}`, PUB = `http://127.0.0.1:${PORT2}`, OFF = `http://127.0.0.1:${pubOff.address().port}`;
const JWT = sign(claims({ email: 'owner1@example.test' }));
const stop = () => { for (const s of [local, pub, pubOff]) { s.closeAllConnections(); s.close(); } try { prompts.close(); promptsOff.close(); a.store.close(); b.store.close(); } catch { /* closed */ } };

const browser = await chromium.launch();
let passed = 0, total = 0;
async function step(name, fn) { total++; try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); } }
const shot = (p, f) => p.screenshot({ path: join(SHOTS, f) });
const eq = (x, y, w) => { if (x !== y) throw new Error(`${w}: got ${JSON.stringify(x)} want ${JSON.stringify(y)}`); };
const ctx = (extra = {}) => browser.newContext({ viewport: { width: 1920, height: 1080 }, ...extra });
const noHScroll = async (p, w) => { const o = await p.evaluate(() => ({ s: document.documentElement.scrollWidth, w: window.innerWidth })); if (o.s > o.w) throw new Error(`${w}: horizontal scroll ${o.s} > ${o.w}`); };
const login = async (p, base) => {
  await p.goto(base + '/', { waitUntil: 'load' }); await p.waitForSelector('#u'); await p.fill('#u', 'owner1'); await p.fill('#p', 'scratch passcode 1234'); await p.click('#b');
  await p.waitForSelector('#deskTab', { timeout: 8000 });
};
const own = (c) => c.newPage();
let ownerPage = null;

await step('01 public without a token: 403 access_required', async () => {
  const c = await ctx(); const p = await c.newPage(); const r = await p.goto(PUB + '/'); eq(r.status(), 403, 'status');
  if (!(await p.textContent('body')).includes('access_required')) throw new Error('body does not say access_required');
  await shot(p, '01-no-token-403.png'); await c.close();
});

await step('02 with a token: the passcode page', async () => {
  const c = await ctx({ extraHTTPHeaders: { 'cf-access-jwt-assertion': JWT } }); ownerPage = await own(c);
  await ownerPage.goto(PUB + '/', { waitUntil: 'load' }); await ownerPage.waitForSelector('#u'); await ownerPage.waitForSelector('#p');
  await shot(ownerPage, '02-passcode-page.png');
});

await step('03 Prompts tab, empty: tab in the first header row, working area under 162 px', async () => {
  const p = ownerPage; await p.fill('#u', 'owner1'); await p.fill('#p', 'scratch passcode 1234'); await p.click('#b'); await p.waitForSelector('#deskTab', { timeout: 8000 });
  await p.waitForSelector('#promptTab:not([hidden])', { timeout: 8000 });
  const tabs = await p.evaluate(() => ['deskTab', 'sysTab', 'promptTab'].map((id) => document.getElementById(id).getBoundingClientRect().top));
  if (Math.abs(tabs[2] - tabs[0]) > 4 || !(tabs[2] < 54)) throw new Error(`tab row tops ${tabs.map((t) => t.toFixed(1))}, want the same first row under 54`);
  await p.click('[data-testid="prompt-tab"]'); await p.waitForSelector('[data-testid="prompt-main"]:not([hidden])'); await p.waitForSelector('#promptText');
  const top = await p.evaluate(() => document.getElementById('promptMain').getBoundingClientRect().top); console.log(`#promptMain top ${top.toFixed(1)} px`);
  if (!(top < 162)) throw new Error(`#promptMain top ${top.toFixed(1)} px, want < 162`);
  const first = await p.evaluate(() => { const m = document.getElementById('promptMain'); const kid = m.firstElementChild; return kid ? kid.getBoundingClientRect().top : null; });
  if (first !== null && !(first < 162)) throw new Error(`the working area starts at ${first.toFixed(1)} px, want < 162`);
  eq((await p.textContent('#promptCount')).trim(), '0 / 8000', 'counter');
  await noHScroll(p, '1920'); await shot(p, '03-prompts-empty.png');
});

await step('04 send: Queued, then Delivered after deliver() (fake pane, one fixed line)', async () => {
  const p = ownerPage; await p.fill('#promptPass', 'scratch passcode 1234'); await p.fill('#promptText', 'Please add a dark mode to the board'); await p.click('#promptSend');
  await p.waitForSelector('.pmsg[data-role="owner"][data-state="queued"]', { timeout: 5000 });
  if (!(await p.textContent('.pmsg')).includes('Queued')) throw new Error('no Queued chip'); await shot(p, '04a-sent-queued.png');
  await prompts.deliver();
  await p.waitForSelector('.pmsg[data-role="owner"][data-state="delivered"]', { timeout: 6000 });
  if (!(await p.textContent('.pmsg')).includes('Delivered')) throw new Error('no Delivered chip');
  const lines = exec.sent().filter((c) => c.args.includes('-l')).map((c) => c.args[c.args.length - 1]);
  eq(lines.length, 1, 'one nudge'); if (!/^Desk prompt P-0001: run "desk prompt P-0001", answer with "desk reply P-0001"$/.test(lines[0])) throw new Error(`nudge line: ${lines[0]}`);
  if (JSON.stringify(exec.calls).includes('dark mode')) throw new Error('owner text reached tmux');
  await shot(p, '04b-delivered.png');
});

await step('05 an agent reply on the local listener appears in the thread', async () => {
  const p = ownerPage;
  const r = await fetch(`${LOCAL}/api/prompts/P-0001/reply`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-desk-user': 'agent1' }, body: JSON.stringify({ text: 'Done: dark mode is on its branch.' }) });
  eq(r.status, 201, 'reply status');
  await p.waitForSelector('.pmsg[data-role="agent"][data-state="reply"]', { timeout: 6000 });
  if (!(await p.textContent('.pmsg[data-role="agent"]')).includes('dark mode is on its branch')) throw new Error('reply text missing');
  await shot(p, '05-agent-reply.png');
});

await step('06 over the limit: counter 8001 / 8000 with Send off; then the 429 line', async () => {
  const p = ownerPage; await p.fill('#promptText', 'x'.repeat(8001));
  eq((await p.textContent('#promptCount')).trim(), '8001 / 8000', 'counter'); eq(await p.isDisabled('#promptSend'), true, 'Send disabled'); await shot(p, '06a-over-limit.png');
  await p.fill('#promptText', 'follow up one'); await p.click('#promptSend'); await p.waitForTimeout(500);
  await p.fill('#promptText', 'follow up two'); await p.click('#promptSend'); await p.waitForTimeout(500);
  await p.fill('#promptText', 'follow up three'); await p.click('#promptSend');
  await p.waitForFunction(() => (document.getElementById('promptErr')?.textContent ?? '').trim() === 'Wait a minute', null, { timeout: 5000 });
  eq(await p.getAttribute('#promptErr', 'role'), 'alert', 'role'); await shot(p, '06b-rate-limited.png');
});

await step('06c no horizontal scroll at 1920 and at 1280', async () => {
  const p = ownerPage; await noHScroll(p, '1920'); await p.setViewportSize({ width: 1280, height: 720 }); await p.waitForTimeout(300); await noHScroll(p, '1280');
  const top = await p.evaluate(() => document.getElementById('promptMain').getBoundingClientRect().top); if (!(top < 162)) throw new Error(`#promptMain top ${top.toFixed(1)} px at 1280`);
  await p.setViewportSize({ width: 1920, height: 1080 });
});

await step('07 public with prompts off: no Prompts tab', async () => {
  const c = await ctx({ extraHTTPHeaders: { 'cf-access-jwt-assertion': JWT } }); const p = await c.newPage(); await login(p, OFF); await p.waitForTimeout(1500);
  eq(await p.evaluate(() => document.getElementById('promptTab').hidden), true, 'tab hidden');
  eq(await p.isVisible('[data-testid="prompt-tab"]'), false, 'tab not visible');
  const r = await p.evaluate(async () => (await fetch('/api/prompts')).status); eq(r, 404, '/api/prompts on the off desk');
  await shot(p, '07-public-prompts-off.png'); await c.close();
});

await step('08 local listener: /api/people slow (800 ms), owner picked, the Prompts tab shows (T-0128 rework r1)', async () => {
  const c = await ctx(); const p = await c.newPage();
  await p.route('**/api/people', async (route) => { await new Promise((r) => setTimeout(r, 800)); await route.continue(); });
  await p.goto(LOCAL + '/', { waitUntil: 'load' }); await p.waitForSelector('#me option', { state: 'attached', timeout: 8000 });
  // Δ 2027-01-02 (T-0449 slice 2): a desk with one person has no "I am" picker: the page takes owner1 itself once /api/people answers (the 800 ms delay above still holds the first board), so the press is gone, not the wait for the tab
  await p.waitForFunction(() => document.getElementById('promptTab')?.hidden === false, null, { timeout: 5000 });
  eq(await p.isVisible('#promptTab'), true, 'tab visible for the owner'); await shot(p, '08-local-owner-tab.png'); await c.close();
});

await browser.close(); stop();
console.log(`steps ${passed} of ${total}`); console.log(`shots in ${SHOTS}`);
process.exit(passed === total ? 0 : 1);
