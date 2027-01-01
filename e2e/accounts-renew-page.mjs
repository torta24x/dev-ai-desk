import { guardEnv, REAL_HOME } from '../test/helpers/no-real-home.mjs';
// ACS e2e [sev:high] Dev Desk T-0431 part B: in a real browser at 1920 and at 1366, the second line of each row says what the renewal of a saved sign-in does.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// For each width: 01 the rows: live (Sign-in ends), ready (Ready until), retry (Not ready yet, next try), stopped (Not ready, press Sign in again), renewing (Renewing now)
// 02 nothing is wider than its place, at 1366 too 03 one picture of each state: renew-<width>-<state>.png and the whole list renew-<width>-rows.png. Then 04 no error, nothing asked outside this machine.
// Run by hand: node e2e/accounts-renew-page.mjs
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (default the temp folder), DESK_E2E_SHOTS (default <worktree>/.playwright-mcp).
// Result: renew-<width>-<state>.png. Exit 1 on a failed step, 2 when it cannot start.
// Own HOME and desk folder, removed at the end. The Claude program is the stand-in of test/helpers/fake-claude.mjs; accounts, tokens and the profile server are made up; the desk fetch reaches 127.0.0.1 only.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openAccounts } from '../src/accounts.mjs';
import { renewOf, startProgram } from '../src/accounts-renew.mjs';
import { FAKE, pidsOf, writePlan } from '../test/helpers/fake-claude.mjs';
import { freePort } from '../test/helpers/desk-two.mjs';

const E = process.env, WT = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..')), stop = (why) => { console.log(why); process.exit(2); };
const SHOTS = E.DESK_E2E_SHOTS || join(WT, '.playwright-mcp'); if (!E.PLAYWRIGHT_DIR) stop('need env PLAYWRIGHT_DIR');
E.PLAYWRIGHT_BROWSERS_PATH ??= join(REAL_HOME, '.cache', 'ms-playwright'); // HOME is made up here; the browser itself is not
const { chromium } = createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test'), SIZES = [[1366, 768], [1920, 1080]];
const scratch = E.DESK_E2E_SCRATCH || tmpdir(); mkdirSync(scratch, { recursive: true }); mkdirSync(SHOTS, { recursive: true });
const TOP = realpathSync(mkdtempSync(join(scratch, 'desk-renew-'))), BIN = join(TOP, 'bin'), LOG = join(TOP, 'desk.log'), WANT = 3 * SIZES.length + 1, DAY = 86_400_000, FAR = Date.now() + 27.5 * DAY;
let child = null, browser = null, page = null, BASE = null, passed = 0, total = 0, code = 1; const errors = [], outside = [], stand = join(TOP, 'stand-in'), plan = join(stand, 'plan.json'); mkdirSync(stand);
const long = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const eq = (a, c, w) => { if (JSON.stringify(a) !== JSON.stringify(c)) throw new Error(`${w}: got ${JSON.stringify(a)}, want ${JSON.stringify(c)}`); };
async function step(name, fn) { total += 1; try { await fn(); passed += 1; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); await page?.screenshot({ path: join(SHOTS, `renew-failed-${name.slice(0, 7).replace(/\W/g, '-')}.png`) }).catch(() => {}); } }

const profile = createServer((req, res) => { const who = /^Bearer tok-([a-z]+)-/.exec(req.headers.authorization ?? '')?.[1]; res.writeHead(who ? 200 : 401, { 'content-type': 'application/json' }); res.end(JSON.stringify(who ? { account: { uuid: `made-up-${who}`, email: `person ${who}` } } : {})); });
await new Promise((r) => profile.listen(0, '127.0.0.1', r)); const PROFILE = `http://127.0.0.1:${profile.address().port}/profile`;
mkdirSync(BIN); for (const c of ['tmux', 'ps', 'gh', 'claude']) writeFileSync(join(BIN, c), '#!/bin/sh\nexit 0\n', { mode: 0o755 }); const LOGIN = join(BIN, 'made-up-login'), ONLY_HERE = join(TOP, 'only-here.mjs');
writeFileSync(LOGIN, `#!/bin/sh
echo 'visit: https://claude.example/oauth?state=made-up'
read who tag end
printf '{"claudeAiOauth":{"accessToken":"tok-%s-%s","refreshToken":"ref-%s-%s","expiresAt":${Date.now() + 5 * 3_600_000},"refreshTokenExpiresAt":%s,"subscriptionType":"max"}}' "$who" "$tag" "$who" "$tag" "$end" > "$CLAUDE_CONFIG_DIR/.credentials.json"
printf '{"oauthAccount":{"accountUuid":"made-up-%s","planDisplayName":"Max"}}' "$who" > "$CLAUDE_CONFIG_DIR/.claude.json"
`, { mode: 0o755 });
writeFileSync(ONLY_HERE, `const real = globalThis.fetch;
globalThis.fetch = async (to, how) => { const u = new URL(typeof to === 'string' || to instanceof URL ? to : to.url);
  if (u.host + u.pathname === 'api.anthropic.com/api/oauth/profile') return real(${JSON.stringify(PROFILE)}, how); if (u.hostname !== '127.0.0.1') throw new Error('this run asks nothing outside'); return real(to, how); };
`);
const RENEW = { enabled: true, command: [process.execPath, FAKE, '--plan', plan], timeoutSec: 600, everyHours: 999 }, HANDOVER = { strayWaitMin: 15 };

// first is live; second is ready (renewed once), fourth is on retry (one failure), fifth is stopped (three failures), third is renewing (its program hangs).
async function side(name) {
  const HOME = join(TOP, name, 'person'), DESK = join(TOP, name, 'desk'), slots = join(HOME, '.claude-accounts'), live = join(HOME, '.claude', '.credentials.json'); for (const d of [join(HOME, '.claude/projects'), join(HOME, '.claude/sessions'), join(DESK, 'inbox')]) mkdirSync(d, { recursive: true });
  const base = { slotsDir: slots, liveFile: live, loginCommand: [LOGIN], profileUrl: PROFILE }; const acc = openAccounts(base);
  for (const [n, who] of [['first', 'ash'], ['second', 'oak'], ['third', 'elm'], ['fourth', 'yew'], ['fifth', 'fir']]) { const { id } = await acc.startLogin(n); await acc.finishLogin(id, `${who} saved ${FAR}`); } await acc.use('first');
  const ago = new Date(Date.now() - 2 * 3_600_000); utimesSync(join(slots, '.current'), ago, ago); // an account rests after a switch: this one was long ago
  let clock = Date.now(); const cfg = renewOf({ accounts: { renew: RENEW }, handover: HANDOVER }); const starter = (a) => startProgram({ ...a, cfg, env: { PATH: E.PATH }, spawn });
  const maker = openAccounts({ ...base, renew: cfg, starter, held: () => null, oldClaudes: async () => 0, now: () => clock });
  const go = async (n, mode, settle = true) => { writePlan(plan, mode); const r = await maker.startRenewal(n); if (['off', 'busy', 'live', 'rest', 'not_due', 'stopped', 'no_proc', 'old_sessions', 'twin', 'disk', 'ended', 'no_account', 'held', 'not_listed'].includes(r.code)) throw new Error(`renewal of ${n}: ${r.code}`); if (settle) await maker.settleRenewals({ wait: 30_000 }); };
  await go('second', 'ok'); await go('fourth', 'refuse'); for (let i = 0; i < 3; i += 1) { await go('fifth', 'refuse'); clock += 2 * 3_600_000; } clock = Date.now(); await go('third', 'hang', false);
  const cfgFile = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8')); delete cfgFile.repos; delete cfgFile.public; Object.assign(cfgFile, { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], host: '127.0.0.1', allowedHosts: [], loginCommand: [LOGIN], access: { enabled: false }, handover: { ...cfgFile.handover, ...HANDOVER } });
  cfgFile.accounts = { ...cfgFile.accounts, renew: RENEW }; writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfgFile)); return { HOME, DESK, maker };
}
const halt = async () => { if (!child || child.exitCode !== null || child.signalCode) return; const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await Promise.race([gone, sleep(3000)]); if (child.exitCode === null && !child.signalCode) { child.kill('SIGKILL'); await gone; } };
const ask = async (method, path) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', 'x-desk-user': 'owner1' } }); return { status: r.status, body: await r.json() }; };
async function serve(s) {
  await halt(); const port = await freePort(); BASE = `http://127.0.0.1:${port}`; const fd = openSync(LOG, 'a');
  child = spawn(process.execPath, ['--no-warnings', '--import', pathToFileURL(ONLY_HERE).href, 'src/server.mjs'], { cwd: WT, stdio: ['ignore', fd, fd], env: guardEnv({ PATH: `${BIN}:${E.PATH}`, HOME: s.HOME, LANG: 'C.UTF-8', TMPDIR: TOP, GIT_CONFIG_NOSYSTEM: '1', DESK_HOME: s.DESK, DESK_CONFIG: join(s.DESK, 'config.json'), DESK_DB: join(s.DESK, 'desk.sqlite'), DESK_PORT: String(port) }) }); closeSync(fd);
  for (const end = Date.now() + 30_000; ;) { if (child.exitCode !== null) throw new Error('the desk stopped at its start'); if (Date.now() > end) throw new Error('the desk does not answer'); try { if ((await ask('GET', '/api/accounts')).status === 200) return; } catch { /* not yet */ } await sleep(200); }
}
const open = async () => { await page.goto('about:blank'); await page.goto(`${BASE}/`, { waitUntil: 'load' }); await page.locator('#accBtn').focus(); await page.keyboard.press('Enter'); await page.locator('#accLive', { hasText: 'Live now: person ash' }).waitFor(); };
const still = () => page.evaluate(async () => { await document.fonts.ready; await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))); });
const line = (n) => page.locator(`#accEnds-${n}`);
async function newPage([width, height]) {
  await page?.context().close(); const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width < 640 }); ctx.setDefaultTimeout(15_000); await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner1'); } catch { /* none */ } });
  await ctx.route((u) => u.protocol.startsWith('http') && u.hostname !== '127.0.0.1', (r) => { const { hostname } = new URL(r.request().url()); if (!/^fonts\.(googleapis|gstatic)\.com$/.test(hostname)) outside.push(hostname); return r.abort(); }); page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
}
const STATES = { first: 'live', second: 'ready', fourth: 'retry', fifth: 'stopped', third: 'renewing' };

try {
  browser = await chromium.launch();
  for (const size of SIZES) {
    const w = size[0], s = await side(`after-${w}`); await serve(s); await newPage(size);
    await step(`${w} 01 the second line of each row`, async () => {
      await open(); for (const n of Object.keys(STATES)) await line(n).waitFor();
      eq(await line('first').innerText(), `Sign-in ends ${long(FAR)}`, 'the live row'); eq(await line('second').innerText(), `Ready until ${long(FAR)}`, 'ready'); eq(await line('third').innerText(), 'Renewing now', 'renewing');
      const retry = await line('fourth').innerText(); if (!/^Not ready yet\. Next try at \S.*\.$/.test(retry)) throw new Error(`retry: ${retry}`); eq(await line('fifth').innerText(), 'Not ready. Press Sign in again.', 'stopped');
    });
    await step(`${w} 02 nothing is wider than its place`, async () => { const wide = await page.evaluate(() => ['html', '#dlgBody'].filter((q) => { const n = document.querySelector(q); return n.scrollWidth > n.clientWidth; })); eq(wide, [], 'scrolls sideways'); });
    await step(`${w} 03 one picture of each state and of the list`, async () => {
      await still(); const dlg = await page.locator('#dlg').boundingBox();
      for (const [n, state] of Object.entries(STATES)) { await line(n).scrollIntoViewIfNeeded(); const b = await line(n).boundingBox(); await page.screenshot({ path: join(SHOTS, `renew-${w}-${state}.png`), clip: { x: Math.max(0, dlg?.x ?? 0), y: Math.max(0, b.y - 60), width: Math.min(size[0], dlg?.width ?? size[0]), height: 120 } }); }
      await page.screenshot({ path: join(SHOTS, `renew-${w}-rows.png`) }); eq(readFileSync(join(SHOTS, `renew-${w}-rows.png`)).readUInt32BE(16), w, 'the width of the list picture');
    });
    for (const p of pidsOf(stand)) try { process.kill(p, 'SIGKILL'); } catch { /* it has ended */ }
  }
  await step('04 no error, nothing asked outside this machine', async () => eq([errors.slice(0, 3), outside.slice(0, 3)], [[], []], 'errors, other hosts'));
  code = passed === total && total === WANT ? 0 : 1;
} catch (e) { console.log(`stopped: ${String(e.message).split('\n')[0]}`); try { console.log(readFileSync(LOG, 'utf8').split('\n').slice(-12).join('\n')); } catch { /* none */ } }
finally { for (const p of pidsOf(stand)) try { process.kill(p, 'SIGKILL'); } catch { /* it has ended */ } await browser?.close().catch(() => {}); await halt(); profile.close(); rmSync(TOP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
console.log(`steps passed: ${passed} of ${total} (want ${WANT}); pictures in ${SHOTS}`); process.exit(code);
