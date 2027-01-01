import { guardEnv, REAL_HOME } from '../test/helpers/no-real-home.mjs';
// ACS e2e [sev:high] Dev Desk T-0431: in a real browser at 390 and at 1920, "Use now" on the accounts page and the end date of each sign-in.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// For each width: 01 each row shows its date, no tick before a press · 02 Sign in again on the other row: the tick is off, its line is 44 px or more high and starts where the code field starts, no sideways scroll
// 03 Save account with the tick off: saved, the live account is the same · 04 the line pressed beside its text: ticked, Save account switches · 05 Add account: off again, in both themes
// Then 06 no error, nothing asked outside this machine · 07 (with DESK_E2E_OLD) two pictures, 390 and 1920: before left, after right.
// Run by hand: node e2e/accounts-use-now-page.mjs
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_SCRATCH (default the temp folder), DESK_E2E_SHOTS (default <worktree>/.playwright-mcp),
//   DESK_E2E_OLD (folder with the older desk, unpacked) and DESK_E2E_OLD_SHA (its commit), DESK_E2E_HEAD (for the label, read from git when not set).
// Result: use-now-<width>-<step>.png, use-now-390.png and use-now-1920.png. Exit 1 on a failed step, 2 when it cannot start.
// Own HOME and desk folder, removed at the end; accounts, tokens and the profile server are made up; the desk is started with a fetch that reaches only 127.0.0.1.
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openAccounts } from '../src/accounts.mjs';
import { freePort } from '../test/helpers/desk-two.mjs';

const E = process.env, WT = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..')), stop = (why) => { console.log(why); process.exit(2); };
const SHOTS = E.DESK_E2E_SHOTS || join(WT, '.playwright-mcp'), OLD = E.DESK_E2E_OLD && existsSync(E.DESK_E2E_OLD) ? realpathSync(E.DESK_E2E_OLD) : null, OLD_SHA = (E.DESK_E2E_OLD_SHA ?? '').slice(0, 7);
let head = E.DESK_E2E_HEAD ?? ''; if (!head) try { head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: WT, encoding: 'utf8' }).trim().slice(0, 7); } catch { /* no git */ }
if (E.DESK_E2E_OLD && (!OLD || OLD === WT || !OLD_SHA)) stop('DESK_E2E_OLD must be another version of the desk, with DESK_E2E_OLD_SHA'); if (!E.PLAYWRIGHT_DIR) stop('need env PLAYWRIGHT_DIR');
E.PLAYWRIGHT_BROWSERS_PATH ??= join(REAL_HOME, '.cache', 'ms-playwright'); // HOME is made up here; the browser itself is not
const { chromium } = createRequire(E.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test'), SIZES = [[390, 844], [1920, 1080]];
const scratch = E.DESK_E2E_SCRATCH || tmpdir(); mkdirSync(scratch, { recursive: true }); mkdirSync(SHOTS, { recursive: true });
const TOP = realpathSync(mkdtempSync(join(scratch, 'desk-usenow-'))), BIN = join(TOP, 'bin'), LOG = join(TOP, 'desk.log'), WANT = 11 + (OLD ? 1 : 0);
let child = null, browser = null, page = null, BASE = null, passed = 0, total = 0, code = 1; const errors = [], outside = [], DAY = 86_400_000, FAR = Date.now() + 27.5 * DAY, NEAR = Date.now() + 6.5 * DAY;
const long = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const eq = (a, c, w) => { if (JSON.stringify(a) !== JSON.stringify(c)) throw new Error(`${w}: got ${JSON.stringify(a)}, want ${JSON.stringify(c)}`); };
async function step(name, fn) { total += 1; try { await fn(); passed += 1; console.log(`ok   ${name}`); } catch (e) { console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); await page?.screenshot({ path: join(SHOTS, `use-now-failed-${name.slice(0, 7).replace(/\W+/g, '-')}.png`) }).catch(() => {}); } }

// ---- made-up accounts: the code "<who> <tag> <end>" signs in as that account until <end>; a token tok-<who>-<tag> belongs to it
const profile = createServer((req, res) => { const who = /^Bearer tok-([a-z]+)-/.exec(req.headers.authorization ?? '')?.[1]; res.writeHead(who ? 200 : 401, { 'content-type': 'application/json' }); res.end(JSON.stringify(who ? { account: { uuid: `made-up-${who}`, email: `person ${who}` } } : {})); });
await new Promise((r) => profile.listen(0, '127.0.0.1', r)); const PROFILE = `http://127.0.0.1:${profile.address().port}/profile`;
mkdirSync(BIN); for (const c of ['tmux', 'ps', 'gh', 'claude']) writeFileSync(join(BIN, c), '#!/bin/sh\nexit 0\n', { mode: 0o755 }); const LOGIN = join(BIN, 'made-up-login'), ONLY_HERE = join(TOP, 'only-here.mjs');
writeFileSync(LOGIN, `#!/bin/sh
echo 'visit: https://claude.example/oauth?state=made-up'
read who tag end
printf '{"claudeAiOauth":{"accessToken":"tok-%s-%s","refreshToken":"ref-%s-%s","expiresAt":%s,"refreshTokenExpiresAt":%s,"subscriptionType":"max"}}' "$who" "$tag" "$who" "$tag" ${Date.now() + 5 * 3_600_000} "$end" > "$CLAUDE_CONFIG_DIR/.credentials.json"
printf '{"oauthAccount":{"accountUuid":"made-up-%s","planDisplayName":"Max"}}' "$who" > "$CLAUDE_CONFIG_DIR/.claude.json"
`, { mode: 0o755 });
writeFileSync(ONLY_HERE, `const real = globalThis.fetch;
globalThis.fetch = async (to, how) => { const u = new URL(typeof to === 'string' || to instanceof URL ? to : to.url);
  if (u.host + u.pathname === 'api.anthropic.com/api/oauth/profile') return real(${JSON.stringify(PROFILE)}, how); if (u.hostname !== '127.0.0.1') throw new Error('this run asks nothing outside'); return real(to, how); };
`);
// A desk with its own HOME: first is live, second and third are saved beside it.
async function side(name) {
  const HOME = join(TOP, name, 'person'), DESK = join(TOP, name, 'desk'), slots = join(HOME, '.claude-accounts'), live = join(HOME, '.claude', '.credentials.json'); for (const d of [join(HOME, '.claude/projects'), join(HOME, '.claude/sessions'), join(DESK, 'inbox')]) mkdirSync(d, { recursive: true });
  const acc = openAccounts({ slotsDir: slots, liveFile: live, loginCommand: [LOGIN], profileUrl: PROFILE }); for (const [n, who, end] of [['first', 'ash', FAR], ['second', 'oak', FAR], ['third', 'elm', NEAR]]) { const { id } = await acc.startLogin(n); await acc.finishLogin(id, `${who} saved ${end}`); } await acc.use('first');
  const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8')); delete cfg.repos; delete cfg.public; Object.assign(cfg, { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], host: '127.0.0.1', allowedHosts: [], loginCommand: [LOGIN], access: { enabled: false } }); writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg));
  const token = (f) => JSON.parse(readFileSync(f, 'utf8')).claudeAiOauth.accessToken; return { HOME, DESK, state: () => ({ second: token(join(slots, 'second.json')), live: token(live), current: readFileSync(join(slots, '.current'), 'utf8').trim() }) };
}
const halt = async () => { if (!child || child.exitCode !== null || child.signalCode) return; const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await Promise.race([gone, sleep(3000)]); if (child.exitCode === null && !child.signalCode) { child.kill('SIGKILL'); await gone; } };
const ask = async (method, path, body) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', 'x-desk-user': 'owner1' }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
async function serve(folder, s) {
  await halt(); const port = await freePort(); BASE = `http://127.0.0.1:${port}`; const fd = openSync(LOG, 'a');
  child = spawn(process.execPath, ['--no-warnings', '--import', pathToFileURL(ONLY_HERE).href, 'src/server.mjs'], { cwd: folder, stdio: ['ignore', fd, fd], env: guardEnv({ PATH: `${BIN}:${E.PATH}`, HOME: s.HOME, LANG: 'C.UTF-8', TMPDIR: TOP, GIT_CONFIG_NOSYSTEM: '1', DESK_HOME: s.DESK, DESK_CONFIG: join(s.DESK, 'config.json'), DESK_DB: join(s.DESK, 'desk.sqlite'), DESK_PORT: String(port) }) }); closeSync(fd);
  for (const end = Date.now() + 30_000; ;) { if (child.exitCode !== null) throw new Error('the desk stopped at its start'); if (Date.now() > end) throw new Error('the desk does not answer'); try { if ((await ask('GET', '/api/accounts')).status === 200) return; } catch { /* not yet */ } await sleep(200); }
}
const START = { second: 'tok-oak-saved', live: 'tok-ash-saved', current: 'first' };
const open = async () => { await page.goto('about:blank'); await page.goto(`${BASE}/`, { waitUntil: 'load' }); await page.locator('#accBtn').focus(); await page.keyboard.press('Enter'); await page.locator('#accLive', { hasText: 'Live now: person' }).waitFor(); };
const still = () => page.evaluate(async () => { await document.fonts.ready; await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))); });
const picture = async (name) => { await still(); const f = join(SHOTS, `use-now-${name}.png`); await page.screenshot({ path: f }); return f; };
const theme = (t) => page.evaluate((x) => { document.documentElement.dataset.theme = x; }, t), shot = {};
const start = async (name) => { await page.locator(`#accAgain-${name}`).click(); await page.locator('#accCode').waitFor(); };
const save = async (text, says) => { await page.locator('#accCode').fill(text); await page.getByRole('button', { name: 'Save account' }).click(); await page.locator('#accNote', { hasText: says }).waitFor(); };
// Nothing on the page is wider than its place (#dlg itself never scrolls: only the handle that sizes it stands over its edge); the tick line can be pressed with a finger and starts where the code field starts.
const shape = async (phone) => {
  const m = await page.evaluate(() => { const wide = ['html', '#dlgBody'].filter((q) => { const n = document.querySelector(q); return n.scrollWidth > n.clientWidth; }), box = (n) => { const r = n.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height * 10) / 10 }; };
    const at = { line: box(document.querySelector('#accUseNowLine')), code: box(document.querySelector('#accCode')), save: box([...document.querySelectorAll('.accstep button')].find((b) => b.textContent === 'Save account')) }; return { wide, ...at, on: document.querySelector('#accUseNow').checked }; });
  eq(m.wide, [], 'scrolls sideways'); eq(m.on, false, 'the tick'); if (m.line.h < 44) throw new Error(`the tick line is ${m.line.h} px high`); eq(m.line.x, m.code.x, 'left edge of the tick line'); eq(m.code.y < m.line.y && m.line.y < m.save.y, true, 'code, tick, Save from top to bottom');
  eq(m.save.w <= m.code.w, true, 'Save account is no wider than the field'); if (phone) { eq(m.save.w, m.code.w, 'one column'); eq([m.save.h >= 44, m.code.h >= 44], [true, true], 'the height of the field and the button'); }
};
async function newPage([width, height]) {
  await page?.context().close(); const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width < 640 }); ctx.setDefaultTimeout(15_000); await ctx.addInitScript(() => { try { localStorage.setItem('desk-user', 'owner1'); } catch { /* none */ } });
  await ctx.route((u) => u.protocol.startsWith('http') && u.hostname !== '127.0.0.1', (r) => { const { hostname } = new URL(r.request().url()); if (!/^fonts\.(googleapis|gstatic)\.com$/.test(hostname)) outside.push(hostname); return r.abort(); }); page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
}

try {
  browser = await chromium.launch();
  if (OLD) { await serve(OLD, await side('before')); for (const size of SIZES) { await newPage(size); await open(); await start('second'); for (const t of ['light', 'dark']) { await theme(t); shot[`before-${size[0]}-${t}`] = await picture(`${size[0]}-before-${t}`); } } }
  for (const size of SIZES) {
    const w = size[0], s = await side(`after-${w}`); await serve(WT, s); await newPage(size);
    await step(`${w} 01 each row shows the day its sign-in ends; no tick before a press`, async () => {
      eq(s.state(), START, 'at the start'); await open(); eq(await page.locator('.accends').allInnerTexts(), [`Sign-in ends ${long(FAR)}`, `Sign-in ends ${long(FAR)}`, `Sign-in ends ${long(NEAR)}, 7 days left. Sign in again before then.`], 'the second lines'); eq(await page.locator('#accUseNow').count(), 0, 'ticks');
    });
    await step(`${w} 02 Sign in again on the other row: the tick is off and easy to press`, async () => { await start('second'); eq(await page.locator('#accUseNowLine').innerText(), 'Use now: switch this machine to second', 'its words'); await shape(w < 640); for (const t of ['dark', 'light']) { await theme(t); shot[`after-${w}-${t}`] = await picture(`${w}-after-${t}`); } });
    await step(`${w} 03 Save account with the tick off: the live account is the same`, async () => { await save(`oak renewed ${FAR}`, 'Saved second.'); eq(s.state(), { ...START, second: 'tok-oak-renewed' }, 'after it'); });
    await step(`${w} 04 the line pressed at its right end: Save account switches`, async () => { await start('second'); const b = await page.locator('#accUseNowLine').boundingBox(); await page.mouse.click(b.x + b.width - 6, b.y + 4); eq(await page.locator('#accUseNow').isChecked(), true, 'the tick'); await save(`oak again ${FAR}`, 'Live now: second'); eq(s.state(), { second: 'tok-oak-again', live: 'tok-oak-again', current: 'second' }, 'after it'); });
    await step(`${w} 05 Add account: the tick is off again`, async () => { await page.locator('#accName').fill('fourth'); await page.getByRole('button', { name: 'Add account' }).click(); await page.locator('#accCode').waitFor(); eq(await page.locator('#accUseNowLine').innerText(), 'Use now: switch this machine to this account', 'its words'); await shape(w < 640); await page.locator('#accUseNowLine').scrollIntoViewIfNeeded(); await picture(`${w}-add-account`); });
  }
  await step('06 no error, nothing asked outside this machine', async () => eq([errors.slice(0, 3), outside.slice(0, 3)], [[], []], 'errors, other hosts'));
  if (OLD) await step('07 two pictures: before left, after right', async () => {
    const label = head.replace(/[&<>"]/g, ''), ctx = await browser.newContext({ viewport: { width: 1920, height: 900 } }), p = await ctx.newPage(), img = (f) => `<img src="data:image/png;base64,${readFileSync(f).toString('base64')}">`;
    for (const [w] of SIZES) {
      const half = (when, name) => `<section><h2 class="${when}">${name}</h2><div>${['light', 'dark'].map((t) => img(shot[`${when}-${w}-${t}`])).join('')}</div></section>`;
      await p.setContent(`<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;width:1920px;background:#fff;color:#16202c;font-family:"IBM Plex Sans","Segoe UI",Arial,sans-serif}h1{margin:0;padding:12px 16px;font-size:20px;font-weight:600}main{display:flex;gap:20px}section{width:950px}h2{margin:0;padding:10px 16px;font-size:18px;font-weight:600}.before{background:#eceff3;color:#3d4856}.after{background:#e3effd;color:#0a4fa8}section div{display:flex;flex-wrap:wrap;gap:12px;padding:12px 0}img{display:block;width:${w < 640 ? 'calc(50% - 6px)' : '100%'};height:auto;border:1px solid #c9d1da}</style><h1>Accounts at ${w}: Use now, and the end of each sign-in (T-0431)</h1><main>${half('before', `Before ${OLD_SHA}`)}${half('after', `After ${label}`)}</main>`);
      await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode()))); const f = join(SHOTS, `use-now-${w}.png`); await p.screenshot({ path: f, fullPage: true }); eq(readFileSync(f).readUInt32BE(16), 1920, 'the width');
    } await ctx.close();
  });
  code = passed === total && total === WANT ? 0 : 1;
} catch (e) { console.log(`stopped: ${String(e.message).split('\n')[0]}`); try { console.log(readFileSync(LOG, 'utf8').split('\n').slice(-12).join('\n')); } catch { /* none */ } }
finally { await browser?.close().catch(() => {}); await halt(); profile.close(); rmSync(TOP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
console.log(`steps passed: ${passed} of ${total} (want ${WANT}); pictures in ${SHOTS}`); process.exit(code);
