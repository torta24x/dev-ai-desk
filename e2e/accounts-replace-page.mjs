// HND e2e [sev:high] Dev Desk T-0247 part 4: in a real browser at 1920x1080 the owner signs in to "home" while the browser is signed in to another account.
// 01 (with DESK_E2E_OLD) the older desk, same presses: the saved sign-in is replaced without a word · 02 refused, nothing changed · 03 Replace is shown, and how long the sign-in is kept
// 04 Replace pressed: the new sign-in is saved, the old copy is in the history, the live account is the same · 05 no error, nothing asked outside this machine
// 06 (with DESK_E2E_OLD) one picture 1920 wide: before left, after right, each with its commit
// Run by hand: node e2e/accounts-replace-page.mjs
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (default the temp folder), DESK_E2E_PORT (default 5150), DESK_E2E_SHOTS (default <worktree>/.playwright-mcp),
//   DESK_E2E_OLD (folder with the older desk, unpacked) and DESK_E2E_OLD_SHA (its commit), DESK_E2E_HEAD and DESK_E2E_BRANCH (for the labels, read from git when not set).
//   DESK_E2E_BOOT_ONLY=1: the same presses through the routes of both desks, without a browser and without pictures.
// Result: accounts-replace-<step>-1920.png and account-replace-on-an-express-word.png, the one for docs/before-after/<branch>/.
// Own HOME and desk folder, removed at the end. Accounts, tokens and the profile server are made up; the desk is started with a fetch that
// reaches only 127.0.0.1, so no made-up token goes to Anthropic. tmux, ps, gh and claude are stand-ins. Exit 1 on a failed step, 2 when it cannot start.
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openAccounts } from '../src/accounts.mjs';

const E = process.env, WT = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..')); const stop = (why) => { console.log(why); process.exit(2); };
const git = (...a) => { try { return execFileSync('git', a, { cwd: WT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const BOOT = E.DESK_E2E_BOOT_ONLY === '1', PORT = Number(E.DESK_E2E_PORT || 5150), BASE = `http://127.0.0.1:${PORT}`, SHOTS = E.DESK_E2E_SHOTS || join(WT, '.playwright-mcp');
const OLD = E.DESK_E2E_OLD && existsSync(E.DESK_E2E_OLD) ? realpathSync(E.DESK_E2E_OLD) : null, OLD_SHA = (E.DESK_E2E_OLD_SHA ?? '').slice(0, 7);
const HEAD = (E.DESK_E2E_HEAD || git('rev-parse', 'HEAD')).slice(0, 7), BRANCH = E.DESK_E2E_BRANCH || git('branch', '--show-current'), PAIR = 'account-replace-on-an-express-word.png';
if (E.DESK_E2E_OLD && (!OLD || OLD === WT || !existsSync(join(OLD, 'src/server.mjs')) || !OLD_SHA || !HEAD)) stop('DESK_E2E_OLD must be another version of the desk, with DESK_E2E_OLD_SHA; DESK_E2E_HEAD when git does not tell it');
if (!Number.isInteger(PORT) || PORT < 1024 || PORT > 65535 || [4780, 4781, 4800].includes(PORT)) stop('DESK_E2E_PORT must be a free port that is not a live desk port');
if (await new Promise((res) => { const s = net.connect(PORT, '127.0.0.1'); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); })) stop(`port ${PORT} is busy`);
if (!BOOT && !E.PLAYWRIGHT_DIR) stop('need env PLAYWRIGHT_DIR, or DESK_E2E_BOOT_ONLY=1');
const chromium = BOOT ? null : createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test').chromium;

const scratch = E.DESK_E2E_SCRATCH || tmpdir(); mkdirSync(scratch, { recursive: true }); if (!BOOT) mkdirSync(SHOTS, { recursive: true });
const TOP = realpathSync(mkdtempSync(join(scratch, 'desk-replace-'))), BIN = join(TOP, 'bin'), LOG = join(TOP, 'stack.log'), WANT = BOOT ? (OLD ? 3 : 2) : OLD ? 6 : 4;
let child = null, browser = null, page = null, passed = 0, total = 0, code = 1; const errors = [], outside = [], shot = {};
const eq = (a, c, w) => { if (JSON.stringify(a) !== JSON.stringify(c)) throw new Error(`${w}: got ${JSON.stringify(a)}, want ${JSON.stringify(c)}`); };
async function step(name, fn) {
  total += 1; try { await fn(); passed += 1; console.log(`ok   ${name}`); } catch (e) {
    console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); await page?.screenshot({ path: join(SHOTS, `accounts-replace-failed-${name.slice(0, 2)}.png`) }).catch(() => {});
  }
}
const look = BOOT ? () => {} : step; // steps that only a browser can take

// ---- made-up accounts: a token tok-<name> belongs to <name>@example.com; the code of a sign-in is the name of the account in the browser ----
const profile = createServer((req, res) => {
  const who = /^Bearer tok-([a-z]+)$/.exec(req.headers.authorization ?? '')?.[1]; res.writeHead(who ? 200 : 401, { 'content-type': 'application/json' });
  res.end(JSON.stringify(who ? { account: { uuid: `made-up-${who}`, email: `${who}@example.com` } } : {}));
});
await new Promise((r) => profile.listen(0, '127.0.0.1', r)); const PROFILE = `http://127.0.0.1:${profile.address().port}/profile`;
mkdirSync(BIN); for (const c of ['tmux', 'ps', 'gh', 'claude']) writeFileSync(join(BIN, c), '#!/bin/sh\nexit 0\n', { mode: 0o755 }); // tmux: a server with no session
const LOGIN = join(BIN, 'made-up-login'), ONLY_HERE = join(TOP, 'only-here.mjs');
writeFileSync(LOGIN, `#!/bin/sh
echo 'visit: https://claude.example/oauth?state=made-up'
read who
printf '{"claudeAiOauth":{"accessToken":"tok-%s","refreshToken":"ref-%s","expiresAt":4000000000000,"subscriptionType":"max"}}' "$who" "$who" > "$CLAUDE_CONFIG_DIR/.credentials.json"
printf '{"oauthAccount":{"accountUuid":"made-up-%s","emailAddress":"%s@example.com","planDisplayName":"Max"}}' "$who" "$who" > "$CLAUDE_CONFIG_DIR/.claude.json"
`, { mode: 0o755 });
writeFileSync(ONLY_HERE, `const real = globalThis.fetch;
globalThis.fetch = async (to, how) => {
  const u = new URL(typeof to === 'string' || to instanceof URL ? to : to.url);
  if (u.protocol === 'https:' && u.host + u.pathname + u.search === 'api.anthropic.com/api/oauth/profile') return real(${JSON.stringify(PROFILE)}, how);
  if (u.hostname !== '127.0.0.1') throw new Error('this run asks nothing outside');
  return real(to, how);
};
`);
// One desk with its own HOME: work is live, home is saved with the account "home".
async function side(name) {
  const HOME = join(TOP, name, 'person'), DESK = join(TOP, name, 'desk'), slots = join(HOME, '.claude-accounts'), live = join(HOME, '.claude/.credentials.json');
  for (const d of [join(HOME, '.claude/hooks'), join(HOME, '.claude/projects'), join(HOME, '.claude/sessions'), join(DESK, 'inbox')]) mkdirSync(d, { recursive: true });
  const acc = openAccounts({ slotsDir: slots, liveFile: live, loginCommand: [LOGIN], profileUrl: PROFILE });
  for (const who of ['home', 'work']) { const { id } = await acc.startLogin(who); await acc.finishLogin(id, who); } await acc.use('work');
  const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8')); delete cfg.repos;
  Object.assign(cfg, { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], host: '127.0.0.1', allowedHosts: [], loginCommand: [LOGIN] }); writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2));
  const token = (f) => JSON.parse(readFileSync(f, 'utf8')).claudeAiOauth.accessToken;
  return { HOME, DESK, state: () => ({ home: token(join(slots, 'home.json')), work: token(join(slots, 'work.json')), live: token(live), current: readFileSync(join(slots, '.current'), 'utf8').trim(),
    history: readdirSync(slots).filter((f) => f.startsWith('home.json.prev-')).map((f) => token(join(slots, f))) }) };
}
const halt = async () => {
  if (!child || child.exitCode !== null) return; const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM');
  await Promise.race([gone, sleep(3000)]); if (child.exitCode === null) { child.kill('SIGKILL'); await gone; }
};
async function serve(folder, s) {
  await halt(); const fd = openSync(LOG, 'a');
  child = spawn(process.execPath, ['--no-warnings', '--import', pathToFileURL(ONLY_HERE).href, 'src/server.mjs'], { cwd: folder, stdio: ['ignore', fd, fd],
    env: { PATH: `${BIN}:${E.PATH}`, HOME: s.HOME, LANG: 'C.UTF-8', TMPDIR: TOP, GIT_CONFIG_NOSYSTEM: '1', DESK_HOME: s.DESK, DESK_PORT: String(PORT) } }); closeSync(fd);
  for (const end = Date.now() + 30_000; ;) {
    if (child.exitCode !== null) throw new Error('the desk stopped at its start'); if (Date.now() > end) throw new Error('the desk does not answer');
    try { if ((await ask('GET', '/api/accounts')).status === 200) return; } catch { /* not yet */ } await sleep(200);
  }
}
const ask = async (method, path, body) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', 'x-desk-user': 'owner1' }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json() };
};
const AS_IT_WAS = { home: 'tok-home', work: 'tok-work', live: 'tok-work', current: 'work', history: [] }, REPLACED = { ...AS_IT_WAS, home: 'tok-studio', history: ['tok-home'] };

// ---- the presses, by the page or by the routes: a sign-in for "home" while the browser is signed in as "studio" ----
let login = null, last = null;
async function signIn() {
  if (BOOT) { login = (await ask('POST', '/api/accounts/login', { name: 'home' })).body; last = await ask('POST', `/api/accounts/login/${login.id}/code`, { code: 'studio' }); return; }
  await page.goto('about:blank'); await page.goto(`${BASE}/`, { waitUntil: 'load' }); await page.locator('#accBtn').click(); await page.locator('#accLive', { hasText: 'work@example.com' }).waitFor();
  await page.locator('#accName').fill('home'); await page.locator('#accUseNow').uncheck(); await page.getByRole('button', { name: 'Add account' }).click();
  await page.locator('#accCode').fill('studio'); await page.getByRole('button', { name: 'Save account' }).click(); await page.locator('#accErr, #accNote').first().waitFor();
}
const picture = async (name) => {
  if (BOOT) return; await page.mouse.move(960, 1070); await page.waitForTimeout(400); shot[name] = [join(SHOTS, `accounts-replace-${name}-1920.png`), join(TOP, `${name}-close.png`)];
  await page.screenshot({ path: shot[name][0] }); await page.locator('#dlg').screenshot({ path: shot[name][1] });
};
const reads = async (sel, want) => { const got = await page.locator(sel).innerText(); if (!want.test(got)) throw new Error(`${sel}: ${got.replace(/\s+/g, ' ').slice(0, 200)}`); };

try {
  if (!BOOT) {
    browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } }); ctx.setDefaultTimeout(15_000);
    await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner1'); } catch { /* none */ } });
    await ctx.route((u) => u.protocol.startsWith('http') && u.hostname !== '127.0.0.1', (r) => { const { hostname } = new URL(r.request().url()); if (!/^fonts\.(googleapis|gstatic)\.com$/.test(hostname)) outside.push(hostname); return r.abort(); });
    page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  }
  if (OLD) await step('01 the older desk replaces the saved sign-in without a word', async () => {
    const s = await side('before'); await serve(OLD, s); eq(s.state(), AS_IT_WAS, 'at the start'); await signIn(); eq(s.state(), REPLACED, 'after the presses');
    if (BOOT) eq(last.status, 200, 'the answer'); else { await reads('#accNote', /^Saved home\.$/); await picture('before'); }
  });
  const s = await side('after'); await serve(WT, s);
  await step('02 refused: another account, and nothing changed', async () => {
    eq(s.state(), AS_IT_WAS, 'at the start'); await signIn(); eq(s.state(), AS_IT_WAS, 'after the refusal');
    if (BOOT) eq([last.status, last.body.error], [409, 'wrong_account'], 'the answer'); else await reads('#accErr', /signed in to another account, not home.*nothing was changed[\s\S]*Fix: /);
  });
  await look('03 Replace is shown, and how long the sign-in is kept', async () => {
    await reads('#accReplace', /^Replace what is saved as home$/); await reads('#accKept', /15 minutes from the link/); eq(await page.locator('#accCode').inputValue(), 'studio', 'the code field'); await picture('refused');
  });
  await step('04 Replace pressed: saved, the old copy kept, the live account the same', async () => {
    if (BOOT) { last = await ask('POST', `/api/accounts/login/${login.id}/code`, { code: '', replace: true }); eq([last.status, last.body.name], [200, 'home'], 'the answer'); } else {
      await page.locator('#accReplace').click(); await page.locator('#accNote').waitFor(); await reads('#accNote', /^Saved home\.$/); await reads('.accrows', /s\*\*\*@example\.com/); eq(await page.locator('#accReplace').count(), 0, 'Replace is gone'); await picture('replaced');
    }
    eq(s.state(), REPLACED, 'after Replace');
  });
  await look('05 no error, nothing asked outside this machine', async () => { eq([errors.slice(0, 3), outside.slice(0, 3)], [[], []], 'errors, other hosts'); });
  if (OLD) await look('06 one picture: before left, after right', async () => {
    if (!shot.before || !shot.refused) throw new Error('the pictures of 01 and 03');
    const esc = (x) => String(x).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`); const img = (f) => `<img src="data:image/png;base64,${readFileSync(f).toString('base64')}">`;
    const half = (cls, label, what, files) => `<section><h2 class="${cls}">${esc(label)}</h2><p>${esc(what)}</p>${files.map(img).join('')}</section>`; const p = await page.context().newPage(); await p.setViewportSize({ width: 1920, height: 700 });
    await p.setContent(`<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;width:1920px;background:#fff;color:#16202c;font-family:"IBM Plex Sans","Segoe UI",Arial,sans-serif}
h1{margin:0;padding:12px 16px;font-size:20px;font-weight:600}main{display:flex;gap:20px}section{width:950px}h2{margin:0;padding:10px 16px;font-size:18px;font-weight:600}p{margin:0;padding:8px 16px;font-size:15px}
.before{background:#eceff3;color:#3d4856}.after{background:#e3effd;color:#0a4fa8}img{display:block;max-width:950px;height:auto;margin:0 0 12px}</style>
<h1>Sign in to "home" while the browser is signed in to another account (T-0247), ${esc(BRANCH)}</h1><main>
${half('before', `Before ${OLD_SHA}`, 'The saved sign-in was replaced without a word.', shot.before)}${half('after', `After ${HEAD}`, 'Refused. Only a press on Replace changes it.', shot.refused)}</main>`);
    await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode()))); await p.screenshot({ path: join(SHOTS, PAIR), fullPage: true }); await p.close(); eq(readFileSync(join(SHOTS, PAIR)).readUInt32BE(16), 1920, 'the width');
  });
  code = passed === total && total === WANT ? 0 : 1;
} catch (e) { console.log(`stopped: ${String(e.message).split('\n')[0]}`); try { console.log(readFileSync(LOG, 'utf8').split('\n').slice(-12).join('\n')); } catch { /* none */ } }
finally { await browser?.close().catch(() => {}); await halt(); profile.close(); rmSync(TOP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
console.log(`steps passed: ${passed} of ${total} (want ${WANT})${BOOT ? '; set-up only, no browser' : `; pictures in ${SHOTS}`}`); process.exit(code);
