import { guardEnv, REAL_HOME } from '../test/helpers/no-real-home.mjs';
// ACS e2e [sev:high] Dev Desk T-0334: in a real browser at 1920x1080, keyboard only, the accounts page with two names.
// 01 two rows, Sign in again on each, no name field (day and night) · 02 Hidden 2 opened and closed · 03 Sign in again on the live row: the new sign-in is live, two rows
// 04 Sign in again on the other row, the tick pressed (off from the start since 2027-01-01, T-0431): it is live, the first one is filed · 05 the browser is signed in to the other account: refused, nothing changed
// 06 no error, nothing asked outside this machine · 07 (with DESK_E2E_OLD) one picture 1920 wide: before left, after right, each with its commit
// Run by hand: node e2e/accounts-two-page.mjs
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (default the temp folder), DESK_E2E_SHOTS (default <worktree>/.playwright-mcp),
//   DESK_E2E_OLD (folder with the older desk, unpacked) and DESK_E2E_OLD_SHA (its commit), DESK_E2E_HEAD (for the label, read from git when not set).
//   DESK_E2E_BOOT_ONLY=1: the same steps through the routes, without a browser and without pictures.
// Result: accounts-two-<step>-1920.png and accounts-two-before-after.png. Exit 1 on a failed step, 2 when it cannot start.
// Own HOME and desk folder, removed at the end; free ports over 48100. Accounts, tokens and the profile server are made up; the desk is started
// with a fetch that reaches only 127.0.0.1. The first import blocks the Claude folders of the real home, here and in the desk.
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openAccounts } from '../src/accounts.mjs';
import { freePort } from '../test/helpers/desk-two.mjs';

const E = process.env, WT = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..')), stop = (why) => { console.log(why); process.exit(2); };
const BOOT = E.DESK_E2E_BOOT_ONLY === '1', SHOTS = E.DESK_E2E_SHOTS || join(WT, '.playwright-mcp'), OLD = E.DESK_E2E_OLD && existsSync(E.DESK_E2E_OLD) ? realpathSync(E.DESK_E2E_OLD) : null, OLD_SHA = (E.DESK_E2E_OLD_SHA ?? '').slice(0, 7);
let head = E.DESK_E2E_HEAD ?? ''; if (!head) try { head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: WT, encoding: 'utf8' }).trim(); } catch { /* no git */ } head = E.DESK_E2E_HEAD ? head : head.slice(0, 7);
if (E.DESK_E2E_OLD && (!OLD || OLD === WT || !OLD_SHA)) stop('DESK_E2E_OLD must be another version of the desk, with DESK_E2E_OLD_SHA'); if (!BOOT && !E.PLAYWRIGHT_DIR) stop('need env PLAYWRIGHT_DIR, or DESK_E2E_BOOT_ONLY=1');
E.PLAYWRIGHT_BROWSERS_PATH ??= join(REAL_HOME, '.cache', 'ms-playwright'); // HOME is made up here; the browser itself is not
const chromium = BOOT ? null : createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test').chromium;
const scratch = E.DESK_E2E_SCRATCH || tmpdir(); mkdirSync(scratch, { recursive: true }); if (!BOOT) mkdirSync(SHOTS, { recursive: true });
const TOP = realpathSync(mkdtempSync(join(scratch, 'desk-two-'))), BIN = join(TOP, 'bin'), LOG = join(TOP, 'desk.log'), WANT = (BOOT ? 4 : 6) + (OLD && !BOOT ? 1 : 0);
let child = null, browser = null, page = null, BASE = null, passed = 0, total = 0, code = 1; const errors = [], outside = [], shot = {};
const eq = (a, c, w) => { if (JSON.stringify(a) !== JSON.stringify(c)) throw new Error(`${w}: got ${JSON.stringify(a)}, want ${JSON.stringify(c)}`); };
async function step(name, fn) { total += 1; try { await fn(); passed += 1; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); await page?.screenshot({ path: join(SHOTS, `accounts-two-failed-${name.slice(0, 2)}.png`) }).catch(() => {}); } }

// ---- made-up accounts: the code "<who> <tag>" signs in as that account; a token tok-<who>-<tag> belongs to it
const profile = createServer((req, res) => { const who = /^Bearer tok-([a-z]+)-/.exec(req.headers.authorization ?? '')?.[1]; res.writeHead(who ? 200 : 401, { 'content-type': 'application/json' }); res.end(JSON.stringify(who ? { account: { uuid: `made-up-${who}`, email: `person ${who}` } } : {})); });
await new Promise((r) => profile.listen(0, '127.0.0.1', r)); const PROFILE = `http://127.0.0.1:${profile.address().port}/profile`;
mkdirSync(BIN); for (const c of ['tmux', 'ps', 'gh', 'claude']) writeFileSync(join(BIN, c), '#!/bin/sh\nexit 0\n', { mode: 0o755 }); const LOGIN = join(BIN, 'made-up-login'), ONLY_HERE = join(TOP, 'only-here.mjs');
writeFileSync(LOGIN, `#!/bin/sh
echo 'visit: https://claude.example/oauth?state=made-up'
read who tag
printf '{"claudeAiOauth":{"accessToken":"tok-%s-%s","refreshToken":"ref-%s-%s","expiresAt":4000000000000,"subscriptionType":"max"}}' "$who" "$tag" "$who" "$tag" > "$CLAUDE_CONFIG_DIR/.credentials.json"
printf '{"oauthAccount":{"accountUuid":"made-up-%s","planDisplayName":"Max"}}' "$who" > "$CLAUDE_CONFIG_DIR/.claude.json"
`, { mode: 0o755 });
writeFileSync(ONLY_HERE, `const real = globalThis.fetch;
globalThis.fetch = async (to, how) => { const u = new URL(typeof to === 'string' || to instanceof URL ? to : to.url);
  if (u.host + u.pathname === 'api.anthropic.com/api/oauth/profile') return real(${JSON.stringify(PROFILE)}, how); if (u.hostname !== '127.0.0.1') throw new Error('this run asks nothing outside'); return real(to, how); };
`);
// A desk with its own HOME: first and second are its two names, first is live; two more sign-ins lie in its folder.
async function side(name, only) {
  const HOME = join(TOP, name, 'person'), DESK = join(TOP, name, 'desk'), slots = join(HOME, '.claude-accounts'), live = join(HOME, '.claude', '.credentials.json'); for (const d of [join(HOME, '.claude/projects'), join(HOME, '.claude/sessions'), join(DESK, 'inbox')]) mkdirSync(d, { recursive: true });
  const acc = openAccounts({ slotsDir: slots, liveFile: live, loginCommand: [LOGIN], profileUrl: PROFILE }); for (const [n, who] of [['first', 'ash'], ['second', 'oak'], ['older', 'elm'], ['before-desk-20261201', 'fir']]) { const { id } = await acc.startLogin(n); await acc.finishLogin(id, `${who} saved`); } await acc.use('first');
  const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8')); delete cfg.repos; delete cfg.public; Object.assign(cfg, { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], host: '127.0.0.1', allowedHosts: [], loginCommand: [LOGIN], access: { enabled: false } }, only ? { accounts: { only } } : {}); writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg));
  const token = (f) => JSON.parse(readFileSync(f, 'utf8')).claudeAiOauth.accessToken; return { HOME, DESK, state: () => ({ first: token(join(slots, 'first.json')), second: token(join(slots, 'second.json')), live: token(live), current: readFileSync(join(slots, '.current'), 'utf8').trim(), names: readdirSync(slots).filter((f) => f.endsWith('.json')).length }) };
}
const halt = async () => { if (!child || child.exitCode !== null || child.signalCode) return; const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await Promise.race([gone, sleep(3000)]); if (child.exitCode === null && !child.signalCode) { child.kill('SIGKILL'); await gone; } };
const ask = async (method, path, body) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', 'x-desk-user': 'owner1' }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
async function serve(folder, s) {
  await halt(); const port = await freePort(); BASE = `http://127.0.0.1:${port}`; const fd = openSync(LOG, 'a');
  child = spawn(process.execPath, ['--no-warnings', '--import', pathToFileURL(ONLY_HERE).href, 'src/server.mjs'], { cwd: folder, stdio: ['ignore', fd, fd], env: guardEnv({ PATH: `${BIN}:${E.PATH}`, HOME: s.HOME, LANG: 'C.UTF-8', TMPDIR: TOP, GIT_CONFIG_NOSYSTEM: '1', DESK_HOME: s.DESK, DESK_CONFIG: join(s.DESK, 'config.json'), DESK_DB: join(s.DESK, 'desk.sqlite'), DESK_PORT: String(port) }) }); closeSync(fd);
  for (const end = Date.now() + 30_000; ;) { if (child.exitCode !== null) throw new Error('the desk stopped at its start'); if (Date.now() > end) throw new Error('the desk does not answer'); try { if ((await ask('GET', '/api/accounts')).status === 200) return; } catch { /* not yet */ } await sleep(200); }
}
const START = { first: 'tok-ash-saved', second: 'tok-oak-saved', live: 'tok-ash-saved', current: 'first', names: 4 };

// ---- the keyboard: Tab until the wanted control has the focus, then Enter
const focusOn = async (sel) => { for (let i = 0; i < 80; i += 1) { if (await page.evaluate((q) => { const n = document.activeElement; return n?.matches(q) && n.closest('#dlg') !== null; }, sel)) return; await page.keyboard.press('Tab'); } throw new Error(`the keyboard does not reach ${sel}`); };
const enter = async (sel) => { await focusOn(sel); await page.keyboard.press('Enter'); };
const reads = async (sel, want) => { const got = await page.locator(sel).innerText(); if (!want.test(got)) throw new Error(`${sel}: ${got.replace(/\s+/g, ' ').slice(0, 200)}`); };
const open = async () => { await page.goto('about:blank'); await page.goto(`${BASE}/`, { waitUntil: 'load' }); await page.locator('#accBtn').focus(); await page.keyboard.press('Enter'); await page.locator('#accLive', { hasText: 'Live now: person' }).waitFor(); };
const picture = async (name) => { if (BOOT) return; await page.waitForTimeout(400); shot[name] = [join(SHOTS, `accounts-two-${name}-1920.png`), join(TOP, `${name}.png`)]; await page.screenshot({ path: shot[name][0] }); await page.locator('#dlg').screenshot({ path: shot[name][1] }); };
// One sign-in again: by the page, or by the routes. -> the answer of the code route (routes only)
async function again(name, text, says) {
  if (BOOT) { const { id } = (await ask('POST', '/api/accounts/login', { name })).body; return ask('POST', `/api/accounts/login/${id}/code`, { code: text, useNow: true }); }
  await enter(`#accAgain-${name}`); await page.locator('#accCode').waitFor(); if (name === 'second') eq(await page.getByRole('checkbox', { name: /^Use now/ }).isChecked(), false, 'the tick by its name, off'); await focusOn('#accCode'); await page.keyboard.type(text); if (await page.locator('#accUseNow').count()) { await page.keyboard.press('Tab'); await page.keyboard.press('Space'); eq(await page.locator('#accUseNow').isChecked(), true, 'the tick, pressed'); } await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await page.locator('#accErr, #accNote', { hasText: says }).first().waitFor(); return null; // a note of the step before can still stand there
}

try {
  if (!BOOT) {
    browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } }); ctx.setDefaultTimeout(15_000); await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner1'); } catch { /* none */ } });
    await ctx.route((u) => u.protocol.startsWith('http') && u.hostname !== '127.0.0.1', (r) => { const { hostname } = new URL(r.request().url()); if (!/^fonts\.(googleapis|gstatic)\.com$/.test(hostname)) outside.push(hostname); return r.abort(); }); page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
    if (OLD) { const b = await side('before', null); await serve(OLD, b); await open(); await picture('before'); }
  }
  const s = await side('after', ['first', 'second']); await serve(WT, s);
  await step('01 two rows, Sign in again on each, no name field', async () => {
    eq(s.state(), START, 'at the start'); eq((await ask('GET', '/api/accounts')).body.map((a) => a.name), ['first', 'second'], 'the list'); if (BOOT) return;
    await open(); eq(await page.locator('.accrows .card').count(), 2, 'rows'); eq(await page.getByRole('button', { name: 'Sign in again' }).count(), 2, 'Sign in again'); eq(await page.locator('#accName').count(), 0, 'the name field'); eq(await page.getByRole('button', { name: 'Add account' }).count(), 0, 'Add account'); await picture('rows');
    const theme = await page.evaluate(() => document.documentElement.dataset.theme ?? ''); await page.evaluate((t) => { document.documentElement.dataset.theme = t === 'dark' || t === 'night' ? 'light' : 'dark'; }, theme); await picture('rows-other-theme'); await page.evaluate((t) => { if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }, theme);
  });
  await step('02 Hidden 2: names on a press, no button in them', async () => {
    if (BOOT) return eq((await ask('GET', '/api/accounts/live')).body.hidden, ['before-desk-20261201', 'older'], 'hidden');
    await reads('#accHidden', /^Hidden 2$/); await enter('#accHidden'); await reads('#accHiddenList', /before-desk-20261201\s+older/); eq(await page.locator('#accHiddenList button').count(), 0, 'buttons in the list'); await picture('hidden'); await enter('#accHidden'); eq(await page.locator('#accHiddenList').count(), 0, 'closed again');
  });
  await step('03 Sign in again on the live row: the new sign-in is live', async () => {
    const r = await again('first', 'ash renewed', 'Live now: first'); if (BOOT) eq(r.body.use, { done: true, kept: null }, 'the answer'); else { await reads('#accNote', /^Live now: first$/); eq(await page.locator('.accrows .card').count(), 2, 'rows'); await picture('renewed'); }
    eq(s.state(), { ...START, first: 'tok-ash-renewed', live: 'tok-ash-renewed' }, 'after it');
  });
  await step('04 Sign in again on the other row: it is live, no new name', async () => {
    const r = await again('second', 'oak renewed', 'Live now: second'); if (BOOT) eq(r.body.use.done, true, 'the answer'); else { await reads('#accNote', /^Live now: second$/); await picture('other-row'); }
    eq(s.state(), { ...START, first: 'tok-ash-renewed', second: 'tok-oak-renewed', live: 'tok-oak-renewed', current: 'second' }, 'after it');
  });
  if (!BOOT) await step('05 the browser is signed in to the other account: refused, nothing changed', async () => {
    const before = s.state(); await again('first', 'oak wrong', 'another account'); await reads('#accErr', /signed in to another account, not first/); eq(await page.evaluate(() => Boolean(document.activeElement?.closest('.accstep'))), true, 'the focus is on the step'); await picture('refused'); eq(s.state(), before, 'after it');
  });
  if (!BOOT) await step('06 no error, nothing asked outside this machine', async () => eq([errors.slice(0, 3), outside.slice(0, 3)], [[], []], 'errors, other hosts'));
  if (OLD && !BOOT) await step('07 one picture: before left, after right', async () => {
    const img = (f) => `<img src="data:image/png;base64,${readFileSync(f).toString('base64')}">`, half = (cls, label, f) => `<section><h2 class="${cls}">${label}</h2>${img(f)}</section>`, p = await page.context().newPage(); await p.setViewportSize({ width: 1920, height: 700 });
    await p.setContent(`<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;width:1920px;background:#fff;color:#16202c;font-family:"IBM Plex Sans","Segoe UI",Arial,sans-serif}h1{margin:0;padding:12px 16px;font-size:20px;font-weight:600}main{display:flex;gap:20px}section{width:950px}h2{margin:0;padding:10px 16px;font-size:18px;font-weight:600}.before{background:#eceff3;color:#3d4856}.after{background:#e3effd;color:#0a4fa8}img{display:block;max-width:950px;height:auto;margin:12px 0}</style><h1>Accounts: only the two names of the list (T-0334)</h1><main>${half('before', `Before ${OLD_SHA}`, shot.before[1])}${half('after', `After ${head.replace(/[&<>"]/g, '')}`, shot.rows[1])}</main>`);
    await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode()))); const f = join(SHOTS, 'accounts-two-before-after.png'); await p.screenshot({ path: f, fullPage: true }); await p.close(); eq(readFileSync(f).readUInt32BE(16), 1920, 'the width');
  });
  code = passed === total && total === WANT ? 0 : 1;
} catch (e) { console.log(`stopped: ${String(e.message).split('\n')[0]}`); try { console.log(readFileSync(LOG, 'utf8').split('\n').slice(-12).join('\n')); } catch { /* none */ } }
finally { await browser?.close().catch(() => {}); await halt(); profile.close(); rmSync(TOP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
console.log(`steps passed: ${passed} of ${total} (want ${WANT})${BOOT ? '; set-up only, no browser' : `; pictures in ${SHOTS}`}`); process.exit(code);
