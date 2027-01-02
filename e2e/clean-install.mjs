// INS-T3 and MOD-T104 [sev:critical] Dev Desk T-0425: a stranger with a clean machine follows INSTALL-PROMPT.md, connects what it has, disconnects it, and starts again.
// Owner words (lead, 1 Jan 2027, verbatim): "Test: a clean Linux user or container with nothing of ours follows the prompt to a running desk with 0 connectors,
// adds a repo connector, sees its board." and "anyone can start using it"
// 01 a fresh clone of the commit, mounted read-only, is all that the container gets: no network, no home of ours, 8 GB memory cap, its own name devorch-walk-<runid>
// 02 the steps A1 to A6 of the prompt: versions, clone, installer twice, npm start, curl 200, the passcode on stdin
// 03 first start: 0 connectors, no module on but system and signin; the Claude folder of the person is found, and its file was not read
// 04 nothing of this machine and no word of ours in any GET answer, page file, log line or data file
// 05 the browser (image of Playwright, in the network of the desk container): 1920 pictures; connect Sessions, a Repo and Chat by the page, a ticket, one module open,
//    disconnect Chat and Repos, Delete data of Repos
// 06 a second start keeps the choice: what was off stays off, what was on comes back, the ticket is there
// 07 04 once more. Always at the end: docker rm -f of the two full container names, and the scratch folder. No image is built, so none is removed.
// Dev Desk T-0448 (changed ask; owner words verbatim: "connect and have a sub window and a sub window that keeps the process sequential. Rather than showing it like this. And even if you want to show it like this after it has been connected, I would want it to be side by side, not one on the left corner and the other on the right corner. That doesn't make a lot of sense. It's very difficult to correlate whether a module has been linked or not."):
//    step 05: Connect and Add go through the window: the helper fills con-pass, presses con-save, waits for the end of walk-result (works, next or fails: in this clean container the test of Chat fails, tmux is not there, and the row still says connected), presses con-cancel and waits until con-dlg is gone; the state is read from data-state (the word on the row is "connected" now). Disconnect and Delete data keep their one dialog. The Test press on the Repo row waits 5.5 s: the window tested it a moment before and the desk lets one connector be tested each 5 s.
// Env: DESK_E2E_SHOTS (default <worktree>/.playwright-mcp), DESK_E2E_REF (default HEAD), DESK_E2E_DIRTY=1 (the changed files of this folder on top), PLAYWRIGHT_DIR (a folder with playwright-core of the version of the image: it is copied
//   into the browser container, never mounted), DESK_CLEAN_BROWSER_IMAGE, DESK_CLEAN_NODE_IMAGE. No pull is done. Exit 0 all good, 1 a failed step, 2 not started or no pictures.
import { execFile } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, hostname, networkInterfaces, tmpdir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'); const E = process.env;
const RUN = randomBytes(4).toString('hex'); const DESK = `devorch-walk-${RUN}`, BROWSER = `devorch-walk-${RUN}-browser`;
const NODE_IMG = E.DESK_CLEAN_NODE_IMAGE ?? 'node:22-bookworm', PW_IMG = E.DESK_CLEAN_BROWSER_IMAGE ?? 'mcr.microsoft.com/playwright:v1.62.0-noble';
const SHOTS = E.DESK_E2E_SHOTS ?? join(ROOT, '.playwright-mcp'); const REF = E.DESK_E2E_REF ?? 'HEAD'; const HOME = '/home/zz', DIR = `${HOME}/dev-ai-desk`, RUNLOG = `${DIR}/desk.log`, PASS = 'made up words of owner', MARK = 'zzmark-words-of-a-session';
const SESSION = `${HOME}/.claude/projects/-home-zz-my-app/aaaaaaaa-0000-4000-8000-000000000001.jsonl`;
const docker = (args, { input = null, timeout = 120_000 } = {}) => new Promise((ok) => { const c = execFile('docker', args, { timeout, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' }, (error, stdout, stderr) => ok({ code: error ? (error.code ?? 1) : 0, out: `${stdout ?? ''}${stderr ?? ''}`, stdout: stdout ?? '' })); if (input !== null) c.stdin.end(input); else c.stdin?.end(); });
const inBox = (args, o = {}) => docker(['exec', ...(o.input !== undefined && o.input !== null ? ['-i'] : []), '-w', o.cwd ?? DIR, DESK, ...args], o);
const sh = (line, o = {}) => inBox(['sh', '-c', line], o);
const git = (args) => new Promise((ok) => execFile('git', args, { encoding: 'utf8' }, (error, stdout, stderr) => ok({ code: error ? 1 : 0, out: `${stdout}${stderr}`.trim() })));
const load = () => Number(readFileSync('/proc/loadavg', 'utf8').split(' ')[0]);
const later = (ms) => new Promise((ok) => setTimeout(ok, ms));
let passed = 0, total = 0, shotsDone = false, scratch = null;
const WORDS = /QServer|Qserver_IP|Maple|AC_ERP|AC ERP|my-ops|ag-ci-replay|Asia\/Kolkata|en-IN|\bAWS\b|agerp|ac-erp|com\.maple|dev\.erp\.example\.com/i;
// What only this machine has: its name, its user, its home, its addresses, the folder of this checkout. Never printed: a hit says where, not what.
const MINE = [...new Set([hostname(), userInfo().username, homedir(), ROOT, ...Object.values(networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal).map((a) => a.address)])].filter((v) => v.length > 3 && !['root', 'user', 'node'].includes(v));
const must = (ok, why) => { if (!ok) throw new Error(why); };
const step = async (what, fn) => { total++; try { const note = await fn(); passed++; console.log(`ok   ${what}${note ? ` (${note})` : ''}`); } catch (e) { console.log(`FAIL ${what}: ${String(e.message).split('\n').slice(0, 6).join(' | ').slice(0, 1200)}`); } };
// Always: the two full names, then the scratch folder. Never a pattern, never another container.
const cleanup = async () => { for (const name of [BROWSER, DESK]) await docker(['rm', '-f', name], { timeout: 60_000 }); if (scratch) rmSync(scratch, { recursive: true, force: true }); };
const stop = async (why, code = 2) => { console.log(why); await cleanup(); process.exit(code); };
const ask = async (js) => { const r = await inBox(['node', '--input-type=module', '-'], { input: `const H = { 'x-desk-user': 'owner' }; const get = async (p) => { const r = await fetch('http://127.0.0.1:4780' + p, { headers: H }); return { status: r.status, text: await r.text() }; }; const json = async (p) => JSON.parse((await get(p)).text);\n${js}` }); must(r.code === 0, `asked inside: ${r.out.slice(-500)}`); return JSON.parse(r.stdout.trim().split('\n').at(-1)); };
const states = () => ask(`console.log(JSON.stringify(Object.fromEntries((await json('/api/modules')).modules.map((m) => [m.kind, { state: m.state, found: m.found, reason: m.reason }]))))`);
const onNow = (s) => Object.entries(s).filter(([, m]) => m.state !== 'off').map(([k]) => k).sort();
async function startDesk() {
  const r = await docker(['exec', '-d', '-w', DIR, DESK, 'sh', '-c', `npm start > ${RUNLOG} 2>&1`]); must(r.code === 0, `start: ${r.out}`);
  for (let i = 0; i < 60; i++) { await later(500); if (/^Dev-orch on http:\/\/127\.0\.0\.1:4780$/m.test((await inBox(['cat', RUNLOG])).stdout)) return; } throw new Error(`no start line: ${(await inBox(['cat', RUNLOG])).out}`);
}
async function nothingOfOurs() {
  const words = [...MINE.map((v) => v.toLowerCase())];
  const got = await ask(`import { ROUTES } from '${DIR}/test/sgn-t2-routes.mjs'; import { readdirSync, readFileSync } from 'node:fs'; import { join } from 'node:path';
    const re = ${WORDS.toString()}, mine = ${JSON.stringify(words)}, bad = [], look = (where, text) => { if (re.test(text)) bad.push(where + ': a word of ours ' + re.exec(text)[0]); const low = text.toLowerCase(); mine.forEach((v, i) => { if (low.includes(v)) bad.push(where + ': value ' + i + ' of this machine'); }); };
    const paths = [...new Set(ROUTES.filter((r) => r.method === 'GET' && r.doors !== 'public').map((r) => r.path))]; for (const p of paths) look(p, (await get(p)).text);
    const pages = readdirSync('${DIR}/public').filter((f) => /\\.(js|css|html|svg|txt)$/.test(f)); for (const f of pages) { const r = await get('/' + f); if (r.status === 200) look(f, r.text); }
    const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : e.isFile() ? [join(d, e.name)] : []); const files = [...walk('${DIR}/data'), '${RUNLOG}', '${DIR}/config.json']; for (const f of files) look(f, readFileSync(f).toString('latin1'));
    console.log(JSON.stringify({ bad, n: [paths.length, pages.length, files.length] }));`);
  must(!got.bad.length, got.bad.join(' | ')); return `${got.n[0]} addresses, ${got.n[1]} page files, ${got.n[2]} files`;
}

const end = Date.now() + 10 * 60_000; while (load() >= 24) { if (Date.now() > end) await stop('the 1-minute load stays over 24: not started'); await later(10_000); }
for (const img of [NODE_IMG, PW_IMG]) { const r = await docker(['image', 'inspect', '--format', '{{.Id}}', img], { timeout: 30_000 }); if (r.code !== 0) await stop(`the image ${img} is not on this box (no pull is done)`); }
mkdirSync(SHOTS, { recursive: true }); scratch = mkdtempSync(join(tmpdir(), 'devorch-walk-'));
process.on('SIGINT', () => { cleanup().finally(() => process.exit(130)); }); process.on('SIGTERM', () => { cleanup().finally(() => process.exit(143)); });

try {
  await step('01 a fresh clone, read-only, and a container that holds nothing of ours', async () => {
    const sha = (await git(['-C', ROOT, 'rev-parse', REF])).out, clone = join(scratch, 'clone'); const c = await git(['clone', '-q', '--no-local', '--no-checkout', `file://${ROOT}`, clone]); must(c.code === 0, `clone: ${c.out}`);
    for (const a of [['checkout', '-q', '-B', 'main', sha], ['remote', 'remove', 'origin']]) { const r = await git(['-C', clone, ...a]); must(r.code === 0, `git ${a[0]}: ${r.out}`); }
    if (E.DESK_E2E_DIRTY === '1') { // the work of this folder on top, committed in the scratch clone only
      const files = (await git(['-C', ROOT, 'ls-files', '-m', '-o', '--exclude-standard'])).out.split('\n').filter(Boolean); for (const f of files) cpSync(join(ROOT, f), join(clone, f), { recursive: true });
      for (const a of [['add', '--all'], ['-c', 'user.name=someone', '-c', 'user.email=someone@example.test', '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '-m', 'the work of today']]) { const r = await git(['-C', clone, ...a]); must(r.code === 0, `git: ${r.out}`); }
    }
    const r = await docker(['run', '-d', '--name', DESK, '--memory=8g', '--network', 'none', '--user', '1000:1000', '--tmpfs', `${HOME}:uid=1000,gid=1000,exec`, '-e', `HOME=${HOME}`, '-v', `${clone}:/src:ro`, NODE_IMG, 'sleep', '3600']); must(r.code === 0, `docker run: ${r.out}`);
    const ls = await docker(['exec', DESK, 'ls', '-A', HOME]); must(ls.stdout.trim() === '', `the home is not empty: ${ls.stdout}`);
    const net = await docker(['exec', DESK, 'node', '-e', "fetch('https://example.com').then(()=>process.exit(1),()=>process.exit(0))"]); must(net.code === 0, 'the container has a network'); return sha.slice(0, 7);
  });
  await step('02 the steps of the prompt: versions, clone, installer twice, npm start, curl 200, the passcode', async () => {
    // what the person has: a repo with a branch, and a Claude folder with one session
    const mine = await sh(`set -e; git init -q -b main my-app; cd my-app; git config user.email someone@example.test; git config user.name someone; git commit -q --allow-empty -m first; git branch feature/one; mkdir -p "$(dirname ${SESSION})"; printf '%s\\n' '{"type":"user","cwd":"${HOME}/my-app","message":{"role":"user","content":"${MARK}"},"timestamp":"2027-01-01T10:00:00.000Z"}' > ${SESSION}; touch -d '2027-01-01T10:00:00Z' ${SESSION}; touch -a -d '2026-12-31T10:00:00Z' ${SESSION}`, { cwd: HOME }); must(mine.code === 0, `the person's own things: ${mine.out}`);
    const n = await inBox(['node', '--version'], { cwd: HOME }); must(/^v(22\.(1[3-9]|[2-9]\d)|2[3-9]|[3-9]\d)/.test(n.stdout.trim()), `node: ${n.out}`); const g = await inBox(['git', '--version'], { cwd: HOME }); must(/^git version/.test(g.stdout), `git: ${g.out}`);
    const c = await inBox(['git', '-c', 'safe.directory=*', 'clone', '/src', DIR], { cwd: HOME }); must(c.code === 0 && !/^fatal/m.test(c.out), `clone: ${c.out}`);
    const one = await inBox(['node', 'scripts/install.mjs']); must(one.code === 0 && !/^STOP/m.test(one.stdout), `install.mjs: ${one.out}`); for (const l of one.stdout.split('\n').filter(Boolean)) must(/^(OK|MISSING|SKIP|STOP|NEXT)\b/.test(l), `a line with no word: ${l}`);
    const two = await inBox(['node', 'scripts/install.mjs']); must(two.code === 0 && /^SKIP .*config\.json/m.test(two.stdout), `the second run: ${two.out}`);
    must(/^NEXT npm start$/m.test(one.stdout), 'the next line is npm start'); await startDesk(); const code = await inBox(['curl', '-s', '-o', '/dev/null', '-w', '%{http_code}', 'http://127.0.0.1:4780/']); must(code.stdout.trim() === '200', `curl: ${code.out}`);
    const p = await inBox(['node', 'src/passcode.mjs', 'owner'], { input: `${PASS}\n${PASS}\n` }); must(/saved for owner/.test(p.out), `passcode: ${p.out}`);
  });
  await step('03 first start: nothing is connected, the Claude folder is found and not read', async () => {
    await later(4000); const s = await states(); must(onNow(s).join() === 'signin,system', `on: ${onNow(s)}`); must(s.sessions.found === true, 'the sessions are found');
    const c = await ask(`const c = await json('/api/connectors'), b = await json('/api/board'); console.log(JSON.stringify([c.connectors.length, b.tickets.length, (await get('/api/activity')).text.includes('${MARK}')]))`); must(JSON.stringify(c) === '[0,0,false]', `connectors, tickets, a session shown: ${JSON.stringify(c)}`);
    const at = await sh(`stat -c %X ${SESSION}; date -d 2026-12-31T10:00:00Z +%s`); const [a, was] = at.stdout.trim().split('\n'); must(a === was, 'the session file was read before a click');
  });
  await step('04 nothing of this machine anywhere', nothingOfOurs);
  await step('05 the browser: connect, use, disconnect, delete data', async () => {
    const r0 = await docker(['run', '-d', '--name', BROWSER, '--memory=8g', '--network', `container:${DESK}`, PW_IMG, 'sleep', '1800']); must(r0.code === 0, `browser: ${r0.out}`);
    let core = null; try { const need = createRequire(join(realpathSync(E.PLAYWRIGHT_DIR ?? ''), '/')); core = dirname(createRequire(createRequire(need.resolve('@playwright/test')).resolve('playwright')).resolve('playwright-core/package.json')); } catch (e) { throw new Error(`PLAYWRIGHT_DIR does not give playwright-core: ${e.message.split('\n')[0]}`); }
    cpSync(core, join(scratch, 'playwright-core'), { recursive: true, dereference: true }); await docker(['exec', BROWSER, 'mkdir', '-p', '/shots', '/pw/node_modules']); const cp = await docker(['cp', join(scratch, 'playwright-core'), `${BROWSER}:/pw/node_modules/playwright-core`]); must(cp.code === 0, `copy: ${cp.out}`);
    const page = `
import { createRequire } from 'node:module'; const { chromium } = createRequire('/pw/')('playwright-core');
const URL = 'http://127.0.0.1:4780', b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1920, height: 1080 } }); c.setDefaultTimeout(15000); const p = await c.newPage(), errors = [];
p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push((/status of (\\d+)|net::(\\w+)/.exec(m.text())?.slice(1).filter(Boolean)[0] ?? m.text()) + ' ' + m.location().url.replace(URL, '')); });
const shot = async (f) => { await p.mouse.move(960, 4); await p.waitForTimeout(500); await p.screenshot({ path: '/shots/walk-' + f + '.png' }); };
const row = (k) => p.locator('.modrow[data-kind="' + k + '"]'), press = (k, what) => row(k).getByTestId('mod-' + what).click(), state = (k) => row(k).getByTestId('mod-state').getAttribute('data-state'); // T-0448: the word is now "connected" and so on; the raw state is data-state
const passOff = async () => { await p.getByTestId('con-pass').fill(${JSON.stringify(PASS)}); await p.getByTestId('con-save').click(); await p.getByTestId('con-dlg').waitFor({ state: 'detached', timeout: 60000 }).catch(async () => { throw new Error('the dialog stays: ' + await p.getByTestId('con-fault').innerText()); }); };
const toPass = async () => { for (let i = 0; i < 6 && !(await p.getByTestId('con-pass').isVisible()); i++) await p.getByTestId('walk-next').click(); };
const pass = async () => { await toPass(); await p.getByTestId('con-pass').fill(${JSON.stringify(PASS)}); await p.getByTestId('con-save').click(); await p.locator('[data-testid="walk-result"]:is([data-result="works"], [data-result="next"], [data-result="fails"])').first().waitFor({ timeout: 60000 }); await p.getByTestId('con-cancel').click(); await p.getByTestId('con-dlg').waitFor({ state: 'detached', timeout: 60000 }); };
const until = async (k, want) => { for (let i = 0; i < 80; i++) { if (await state(k) === want) return; await p.waitForTimeout(250); } throw new Error(k + ' is ' + await state(k) + ', not ' + want + ': ' + await row(k).innerText()); };
const tabs = () => p.$$eval('nav.tabs button', (l) => l.filter((x) => x.offsetWidth).map((x) => x.id));
const say = (x) => console.log('NOTE ' + x);
try {
await p.goto(URL + '/'); /* Δ 2027-01-02 (T-0449 slice 2): a clean install has one person, so no "I am" picker: the page is the owner, the press is gone */ await p.waitForTimeout(1200); if (!/Start here/i.test(await p.locator('#startHere').innerText())) throw new Error('no Start here card'); say('tabs at the first start: ' + (await tabs()).join(' ')); await shot('01-first-start');
await p.locator('#setBtn').click(); await p.getByTestId('set-modules').click(); await row('sessions').waitFor(); await shot('02-modules-first-start');
await press('sessions', 'connect'); await pass(); await until('sessions', 'on');
await p.getByTestId('set-connectors').click(); await p.getByTestId('con-add-repo').click(); await p.getByTestId('walk-next').click(); await p.getByTestId('con-f-name').fill('my-app'); await p.getByTestId('con-f-path').fill('${HOME}/my-app'); await pass(); await p.getByTestId('con-row').getByText('my-app').first().waitFor();
await p.waitForTimeout(5500); await p.getByTestId('con-test').first().click(); await p.getByTestId('con-state').filter({ hasText: /works/i }).first().waitFor(); await shot('03-repo-works');
await p.getByTestId('set-modules').click(); await until('repos', 'on'); await press('chat', 'open'); await row('chat').getByTestId('mod-f-chat').locator('input').check(); await press('chat', 'connect'); await pass(); await until('chat', 'on'); const note = await row('chat').innerText(); if (!/chat on/.test(note)) throw new Error('the chat is not on: ' + note); await shot('04-modules-connected-chat-open'); say('tabs with sessions, repos, chat: ' + (await tabs()).join(' '));
await p.goto(URL + '/branches'); await p.getByText('feature/one').first().waitFor(); await shot('05-branches');
await p.locator('#deskTab').click(); await p.evaluate(async () => { const r = await fetch('/api/tickets', { method: 'POST', headers: { 'content-type': 'application/json', 'x-desk-user': 'owner' }, body: JSON.stringify({ name: 'My first ticket', ownerWords: 'try the board', repo: 'my-app' }) }); if (!r.ok) throw new Error('ticket ' + r.status + await r.text()); }); await p.reload(); await p.getByText('My first ticket').first().waitFor(); await shot('06-board-with-ticket');
await p.goto(URL + '/settings/modules'); await row('chat').waitFor(); await press('chat', 'disconnect'); await passOff(); await until('chat', 'off');
await press('repos', 'disconnect'); await passOff(); await until('repos', 'off'); await press('repos', 'open'); await row('repos').getByTestId('mod-delete').click(); await passOff(); say('tabs after the disconnect: ' + (await tabs()).join(' ')); await shot('07-modules-disconnected');
say('errors of the page: ' + JSON.stringify([...new Set(errors)]));
} catch (e) { await p.screenshot({ path: '/shots/walk-failed.png' }); throw e; }
await b.close(); console.log('BROWSER-DONE');`;
    const r = await docker(['exec', '-i', BROWSER, 'node', '--input-type=module', '-'], { input: page, timeout: 240_000 }); for (const l of r.stdout.split('\n').filter((x) => x.startsWith('NOTE '))) console.log(`     ${l.slice(5)}`);
    const got = await docker(['cp', `${BROWSER}:/shots/.`, SHOTS]); shotsDone = got.code === 0; must(/BROWSER-DONE/.test(r.out), `browser: ${/Error: [^]*/.exec(r.out.replace(/^NOTE .*\n/gm, ''))?.[0].slice(0, 900) ?? r.out.slice(-900)}`);
    const left = await sh('ls data'); must(!/branches-state\.json/.test(left.stdout), `Delete data left: ${left.stdout}`);
  });
  await step('06 the second start keeps the choice', async () => {
    const before = await states(); await sh('pkill -f src/server.mjs'); for (let i = 0; i < 40 && (await sh('pgrep -f src/server.mjs')).stdout.trim(); i++) await later(250); await startDesk(); await later(3000); const s = await states();
    must(JSON.stringify(Object.entries(s).map(([k, m]) => [k, m.state])) === JSON.stringify(Object.entries(before).map(([k, m]) => [k, m.state])), `before ${onNow(before)}, now ${onNow(s)}`); must(s.repos.state === 'off' && s.chat.state === 'off' && s.sessions.state === 'on', `on: ${onNow(s)}`);
    const t = await ask(`console.log(JSON.stringify((await json('/api/board')).tickets.map((t) => t.name)))`); must(t.includes('My first ticket'), `tickets: ${t}`); return `on: ${onNow(s).join(', ')}`;
  });
  await step('07 nothing of this machine anywhere, after all of it', nothingOfOurs);
} finally { await cleanup(); }
console.log(`${passed}/${total} steps passed; pictures ${shotsDone ? `in ${SHOTS}` : 'NOT DONE'}; containers ${DESK} and ${BROWSER} removed`);
process.exit(passed !== total ? 1 : shotsDone ? 0 : 2);
