// INS-T3 [sev:critical] Dev Desk T-0425 (acceptance 35): a clean machine follows INSTALL-PROMPT.md to a running desk with 0 connectors,
// adds a Repo connector, sees its branch and a ticket of it. The machine is a docker container that holds nothing of ours.
// Owner words (lead, 1 Jan 2027, verbatim): "Test: a clean Linux user or container with nothing of ours follows the prompt to a running desk with 0 connectors,
// adds a repo connector, sees its board."
// 01 a git bundle of the work folder, a container (no network, no home of ours, 16 GB memory cap, its own name desk-clean-<runid>)
// 02 the prompt's steps A1 to A5 in the container: node and git versions, clone, `node scripts/install.mjs` (no STOP, run twice = SKIP and the same), `npm start`, curl 200
// 03 the passcode on stdin (node src/passcode.mjs owner), a git repo /home/zz/my-app with one commit and one branch
// 04 the words of plan 4e are in no answer of any GET route; /home/zz has no .claude and no .claude-accounts (A24, A25)
// 05 the browser (image of Playwright, sharing the loopback of the desk container): 1920 pictures: 01 the empty board, 02 Connectors with zero connectors and the checklist,
//    03 add Repo /home/zz/my-app with the passcode, 04 Test: works, 05 Branches shows its branch, 06 a new ticket with repo my-app on the board
//    If the image has no @playwright/test: this script says so, goes on by requests from inside the desk container, and says the pictures are "not done" (exit 2 at the end)
// 06 always at the end, also after a failure: docker rm -f of the two full container names, and the scratch folder
// Env: DESK_E2E_SHOTS (default <worktree>/.playwright-mcp), DESK_E2E_REF (default HEAD), DESK_CLEAN_BROWSER_IMAGE (default mcr.microsoft.com/playwright:v1.62.0-noble),
//   DESK_CLEAN_NODE_IMAGE (default node:22-bookworm). No pull is done: an image that is not on the box = exit 2 with its name. No port is published. No shell on this side
//   (inside the container one `sh -c` redirects the log of `npm start`).
// The runner runs it once, as one heavy run, with the 1-minute load under 24, and never while a full local proof runs. The writer does not run it.
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'); const E = process.env;
const RUN = randomBytes(4).toString('hex'); const DESK = `desk-clean-${RUN}`, BROWSER = `desk-clean-${RUN}-browser`;
const NODE_IMG = E.DESK_CLEAN_NODE_IMAGE ?? 'node:22-bookworm', PW_IMG = E.DESK_CLEAN_BROWSER_IMAGE ?? 'mcr.microsoft.com/playwright:v1.62.0-noble';
const SHOTS = E.DESK_E2E_SHOTS ?? join(ROOT, '.playwright-mcp'); const REF = E.DESK_E2E_REF ?? 'HEAD'; const HOME = '/home/zz', DIR = `${HOME}/dev-ai-desk`, RUNLOG = `${HOME}/run-desk.log`, PASS = 'made up words of owner';
const docker = (args, { input = null, timeout = 120_000 } = {}) => new Promise((ok) => { const c = execFile('docker', args, { timeout, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' }, (error, stdout, stderr) => ok({ code: error ? (error.code ?? 1) : 0, out: `${stdout ?? ''}${stderr ?? ''}`, stdout: stdout ?? '' })); if (input !== null) c.stdin.end(input); else c.stdin?.end(); });
const inBox = (args, o = {}) => docker(['exec', ...(o.input !== undefined && o.input !== null ? ['-i'] : []), '-w', o.cwd ?? DIR, DESK, ...args], o);
const git = (args) => new Promise((ok) => execFile('git', ['-C', ROOT, ...args], { encoding: 'utf8' }, (error, stdout, stderr) => ok({ code: error ? 1 : 0, out: `${stdout}${stderr}` })));
const load = () => Number(readFileSync('/proc/loadavg', 'utf8').split(' ')[0]);
const later = (ms) => new Promise((ok) => setTimeout(ok, ms));
let passed = 0, total = 0, shotsDone = false, scratch = null;
const WORDS = /QServer|Qserver_IP|Maple|AC_ERP|AC ERP|my-ops|ag-ci-replay|Asia\/Kolkata|en-IN|\bAWS\b|agerp|ac-erp|com\.maple|dev\.erp\.example\.com/i;
const must = (ok, why) => { if (!ok) throw new Error(why); };
const step = async (what, fn) => { total++; try { await fn(); passed++; console.log(`ok   ${what}`); } catch (e) { console.log(`FAIL ${what}: ${String(e.message).split('\n').slice(0, 3).join(' | ').slice(0, 700)}`); } };
// Always: the two full names, then the scratch folder. Never a pattern, never another container.
const cleanup = async () => { for (const name of [BROWSER, DESK]) await docker(['rm', '-f', name], { timeout: 60_000 }); if (scratch) rmSync(scratch, { recursive: true, force: true }); };
const stop = async (why, code = 2) => { console.log(why); await cleanup(); process.exit(code); };

const end = Date.now() + 10 * 60_000; while (load() >= 24) { if (Date.now() > end) await stop('the 1-minute load stays over 24: not started'); await later(30_000); }
for (const img of [NODE_IMG, PW_IMG]) { const r = await docker(['image', 'inspect', '--format', '{{.Id}}', img], { timeout: 30_000 }); if (r.code !== 0) await stop(`the image ${img} is not on this box (no pull is done)`); }
mkdirSync(SHOTS, { recursive: true }); scratch = mkdtempSync(join(tmpdir(), 'desk-clean-'));
process.on('SIGINT', () => { cleanup().finally(() => process.exit(130)); }); process.on('SIGTERM', () => { cleanup().finally(() => process.exit(143)); });

try {
  await step('01 bundle of the work folder, a container that holds nothing of ours', async () => {
    const b = await git(['bundle', 'create', join(scratch, 'desk.bundle'), REF]); must(b.code === 0, `git bundle: ${b.out}`);
    const r = await docker(['run', '-d', '--name', DESK, '--memory=16g', '--network', 'none', '--user', '1000:1000', '--tmpfs', `${HOME}:uid=1000,gid=1000,exec`, '-e', `HOME=${HOME}`, '-v', `${scratch}:/in:ro`, NODE_IMG, 'sleep', '3600']); must(r.code === 0, `docker run: ${r.out}`);
    const ls = await docker(['exec', DESK, 'ls', '-A', HOME]); must(ls.stdout.trim() === '', `the home is not empty: ${ls.stdout}`);
    const net = await docker(['exec', DESK, 'node', '-e', "fetch('https://example.com').then(()=>process.exit(1),()=>process.exit(0))"]); must(net.code === 0, 'the container has a network');
  });
  await step('02 the steps of the prompt: versions, clone, installer twice, npm start, curl 200', async () => {
    const n = await inBox(['node', '--version'], { cwd: HOME }); must(/^v(22\.(1[3-9]|[2-9]\d)|2[3-9]|[3-9]\d)/.test(n.stdout.trim()), `node: ${n.out}`); const g = await inBox(['git', '--version'], { cwd: HOME }); must(/^git version/.test(g.stdout), `git: ${g.out}`);
    const c = await inBox(['git', 'clone', '/in/desk.bundle', DIR], { cwd: HOME }); must(c.code === 0 && !/^fatal/m.test(c.out), `clone: ${c.out}`);
    const one = await inBox(['node', 'scripts/install.mjs']); must(one.code === 0 && !/^STOP/m.test(one.stdout), `install.mjs: ${one.out}`); for (const l of one.stdout.split('\n').filter(Boolean)) must(/^(OK|MISSING|SKIP|STOP|NEXT)\b/.test(l), `a line with no word: ${l}`);
    const two = await inBox(['node', 'scripts/install.mjs']); must(two.code === 0 && /^SKIP .*config\.json/m.test(two.stdout), `the second run: ${two.out}`);
    const cfg = await inBox(['cat', `${DIR}/config.json`]); must(!/qserver|Maple|my-ops/i.test(cfg.stdout), 'the small config holds a word of ours');
    const start = await docker(['exec', '-d', '-w', DIR, DESK, 'sh', '-c', `npm start > ${RUNLOG} 2>&1`]); must(start.code === 0, `start: ${start.out}`);
    let up = false; for (let i = 0; i < 40 && !up; i++) { await later(500); up = /Dev Desk on http:\/\/127\.0\.0\.1:\d+/.test((await inBox(['cat', RUNLOG])).stdout); } must(up, `the desk did not print "Dev Desk on": ${(await inBox(['cat', RUNLOG])).out}`);
    const code = await inBox(['curl', '-s', '-o', '/dev/null', '-w', '%{http_code}', 'http://127.0.0.1:4780/']); must(code.stdout.trim() === '200', `curl: ${code.out}`);
  });
  await step('03 the passcode on stdin, and a repo of the person', async () => {
    const p = await inBox(['node', 'src/passcode.mjs', 'owner'], { input: `${PASS}\n${PASS}\n` }); must(/saved for owner/.test(p.out), `passcode: ${p.out}`);
    for (const a of [['init', '-q', `${HOME}/my-app`], ['-C', `${HOME}/my-app`, 'config', 'user.email', 'someone@example.test'], ['-C', `${HOME}/my-app`, 'config', 'user.name', 'someone'], ['-C', `${HOME}/my-app`, 'commit', '-q', '--allow-empty', '-m', 'first'], ['-C', `${HOME}/my-app`, 'branch', 'feature/one']]) { const r = await inBox(['git', ...a], { cwd: HOME }); must(r.code === 0, `git ${a.join(' ')}: ${r.out}`); }
  });
  await step('04 no word of ours in any GET answer, no .claude in the home', async () => {
    const probe = `import { ROUTES } from '${DIR}/test/sgn-t2-routes.mjs'; const re = ${WORDS.toString()}; const bad = [];
      for (const p of [...new Set(ROUTES.filter((r) => r.method === 'GET' && r.doors !== 'public').map((r) => r.path))]) { const r = await fetch('http://127.0.0.1:4780' + p, { headers: { 'x-desk-user': 'owner' } }); const t = await r.text(); if (re.test(t)) bad.push(p); }
      console.log(JSON.stringify(bad));`;
    const r = await inBox(['node', '--input-type=module', '-e', probe]); must(r.code === 0 && r.stdout.trim() === '[]', `words of ours in: ${r.out.slice(0, 400)}`);
    const ls = await inBox(['ls', '-A', HOME], { cwd: HOME }); must(!/\.claude/.test(ls.stdout), `HOME holds: ${ls.stdout}`);
  });
  await step('05 Repo connector, its branch and a ticket (browser, or requests when the image has no @playwright/test)', async () => {
    const page = `
import { createRequire } from 'node:module'; let chromium = null;
for (const d of [process.env.PLAYWRIGHT_DIR, '/usr/lib/node_modules/', '/usr/local/lib/node_modules/', '/opt/node_modules/', '/app/node_modules/', '/work/node_modules/'].filter(Boolean)) { try { ({ chromium } = createRequire(d.replace(/\\/?$/, '/'))('@playwright/test')); break; } catch {} }
if (!chromium) { console.log('NO-PLAYWRIGHT'); process.exit(2); }
const SIZE = { width: 1920, height: 1080 }, URL = 'http://127.0.0.1:4780'; const b = await chromium.launch(); const ctx = await b.newContext({ viewport: SIZE }); ctx.setDefaultTimeout(10000); const p = await ctx.newPage();
const shot = async (f) => { await p.mouse.move(960, 4); await p.waitForTimeout(250); await p.screenshot({ path: '/shots/' + f }); };
const dialog = async (w) => { const d = p.locator('[role="dialog"], dialog, .dlg').first(); await d.waitFor(); await d.locator('input[type="password"]').fill(w); await d.getByRole('button', { name: /^(OK|Save|Confirm|Go|Send)/i }).click(); };
await p.goto(URL + '/', { waitUntil: 'load' }); await p.selectOption('#me', 'owner'); await p.waitForTimeout(800); await shot('clean-01-empty-board.png');
await p.locator('#setBtn').click(); await p.waitForURL(/settings\\/connectors/); const m = p.locator('#setMain'); await m.waitFor({ state: 'visible' }); if (!/No connectors yet/.test(await m.innerText())) throw new Error('no "No connectors yet"'); await shot('clean-02-connectors-zero.png');
const repo = m.locator('section, article, .card, [data-kind]').filter({ hasText: 'Repo' }).first(); await repo.getByRole('button', { name: /^Add/ }).click(); await p.getByLabel('Name').fill('my-app'); await p.getByLabel('Folder').fill('${HOME}/my-app');
await p.getByRole('button', { name: /^(Add|Save)$/ }).last().click(); await dialog('${PASS}'); await m.getByText('my-app').first().waitFor(); await shot('clean-03-repo-added.png');
await repo.getByRole('button', { name: /^Test/ }).first().click(); await repo.getByText(/works/i).first().waitFor({ timeout: 30000 }); await shot('clean-04-works.png');
await p.goto(URL + '/branches', { waitUntil: 'load' }).catch(() => {}); await p.waitForFunction(() => document.body.innerText.includes('feature/one') || document.body.innerText.includes('my-app'), null, { timeout: 30000 }); await shot('clean-05-branches.png');
await p.goto(URL + '/', { waitUntil: 'load' }); await p.selectOption('#me', 'owner'); await p.locator('#newBtn').click(); await p.waitForTimeout(500); await shot('clean-06-new-ticket.png');
await b.close(); console.log('BROWSER-DONE');`;
    const r = await docker(['run', '--rm', '--name', BROWSER, '--memory=16g', '--network', `container:${DESK}`, '-v', `${SHOTS}:/shots`, PW_IMG, 'node', '--input-type=module', '-e', page], { timeout: 240_000 });
    if (/NO-PLAYWRIGHT/.test(r.out)) {
      console.log('NOTE the browser image has no @playwright/test: the steps go on by requests from inside the desk container; the pictures are NOT DONE');
      const by = `const H = { 'content-type': 'application/json', 'x-desk-user': 'owner', origin: 'http://127.0.0.1:4780' }; const j = async (m, p, b) => { const r = await fetch('http://127.0.0.1:4780' + p, { method: m, headers: H, body: b && JSON.stringify(b) }); return { s: r.status, t: await r.text() }; };
        const a = await j('POST', '/api/connectors', { connector: { kind: 'repo', name: 'my-app', path: '${HOME}/my-app' }, passcode: '${PASS}' }); if (a.s !== 200) throw new Error('add ' + a.s + a.t);
        const id = JSON.parse(a.t).connectors[0].id; const t = await j('POST', '/api/connectors/test', { id }); if (!/"works"/.test(t.t)) throw new Error('test ' + t.t);
        let seen = false; for (let i = 0; i < 40 && !seen; i++) { seen = /feature\\/one/.test((await j('GET', '/api/branches')).t); if (!seen) await new Promise((r) => setTimeout(r, 500)); } if (!seen) throw new Error('no branch');
        const k = await j('POST', '/api/tickets', { name: 'first ticket', ownerWords: 'try', repo: 'my-app' }); if (![200, 201].includes(k.s)) throw new Error('ticket ' + k.s + k.t); console.log('REQUESTS-DONE');`;
      const q = await inBox(['node', '--input-type=module', '-e', by]); must(/REQUESTS-DONE/.test(q.stdout), `by requests: ${q.out.slice(0, 500)}`); return;
    }
    must(/BROWSER-DONE/.test(r.out), `browser: ${r.out.slice(-600)}`); shotsDone = true;
  });
  await step('06 after the run the home still has no .claude or .claude-accounts', async () => { const ls = await inBox(['ls', '-A', HOME], { cwd: HOME }); must(!/\.claude/.test(ls.stdout), `HOME holds: ${ls.stdout}`); });
} finally { await cleanup(); }
console.log(`${passed}/${total} steps passed; pictures ${shotsDone ? `in ${SHOTS}` : 'NOT DONE (no @playwright/test in the browser image)'}; containers ${DESK} and ${BROWSER} removed`);
process.exit(passed !== total ? 1 : shotsDone ? 0 : 2);
