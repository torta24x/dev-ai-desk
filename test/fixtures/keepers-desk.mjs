// Fixture for T-0432 step NH (NH-T1 to T8): a real start of the desk (node src/server.mjs) on a scratch home with a "keepers" block in its config,
// and, for the phone tests, one in-process desk with a public listener, the accounts page, the flow switch and the view ticks.
// Every name is made up; nothing of the live desk is read (no DESK_HOME, no DESK_CONFIG, no real port, no real Claude, no network outside 127.0.0.1).
// The keepers code is imported or asked at call time, so a missing file fails the test that needs it, not the whole file.
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, linkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { PASS } from './signin-desk.mjs';
import { ROOT, startDesk, offConfig } from '../sgn-t9-kept.mjs';
import { wire, sessionOf } from './signin-doors.mjs';

export { PASS, ROOT, wire };
// A keeper that stops more than itself says so in its own label (ruling of the lead): the page shows the label.
export const ALPHA_LABEL = 'Alpha (also stops Bravo cards)';
// Three rows: alpha (resumes after 24 h, stops one more thing), bravo (no resume time), gone (its folder is not there).
export const rowsOf = (flagDir) => [
  { id: 'alpha', label: ALPHA_LABEL, flag: join(flagDir, 'alpha', 'stopped'), resumeHours: 24 },
  { id: 'bravo', label: 'Bravo keeper', flag: join(flagDir, 'bravo', 'stopped'), resumeHours: null },
  { id: 'gone', label: 'Gone keeper', flag: join(flagDir, 'no-such-folder', 'stopped'), resumeHours: null }];

// A folder that this test owns, with the folders of the flags made (not "gone").
export function flagFolder(t) {
  const dir = mkdtempSync(join(tmpdir(), 'nh-flags-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const d of ['alpha', 'bravo']) mkdirSync(join(dir, d));
  return dir;
}
export const flagOf = (dir, id) => join(dir, id === 'gone' ? 'no-such-folder' : id, 'stopped');
// What is at a path, without following a link. -> null | { kind, mode, bytes, nlink }
export const look = (file) => { try { const s = lstatSync(file); return { kind: s.isSymbolicLink() ? 'link' : s.isDirectory() ? 'folder' : 'file', mode: s.mode & 0o777, nlink: s.nlink, bytes: s.isFile() ? readFileSync(file, 'utf8') : null }; } catch { return null; } };

// A real start. o: keepers (the value of the config key; undefined = the rows above; null = no key), people, more (more config keys).
// -> { L, P, dir, flags (the folder), flag(id), call(door, method, path, {who, own, origin, headers, body, raw}), get, post, log(), logFile, rows(door,who), stop }
export async function keepersDesk(t, { keepers = undefined, people = ['owner1', 'viewer1'], more = {}, env = {} } = {}) {
  const flags = flagFolder(t);
  const value = keepers === undefined ? { rows: rowsOf(flags) } : keepers;
  const desk = await startDesk({ people, config: { public: { secureCookie: true }, ...(value === null ? {} : { keepers: value }), ...more }, env });
  t.after(() => desk.stop());
  const cookies = {};
  const cookie = async (who) => (cookies[who] ??= sessionOf(await wire(desk.P, 'POST', '/login', { host: `127.0.0.1:${desk.P}`, origin: `http://127.0.0.1:${desk.P}`, 'content-type': 'application/json' }, { user: who, passcode: PASS(who) })));
  const port = (door) => (door === 'public' ? desk.P : desk.L);
  // who: a name (local: the header, public: a session); null = nobody. own: what the desk's own page sends with a change. origin: another Origin.
  const call = async (door, method, path, { who = 'owner1', own = method !== 'GET', origin = null, headers = {}, body = undefined, raw = undefined } = {}) => {
    const p = port(door); const h = { host: `127.0.0.1:${p}`, ...(own ? { origin: origin ?? `http://127.0.0.1:${p}`, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' } : {}),
      ...(who ? (door === 'public' ? { cookie: await cookie(who) } : { 'x-desk-user': who }) : {}), ...(door === 'public' ? { 'x-forwarded-proto': 'https' } : {}), ...headers };
    return wire(p, method, path, h, raw !== undefined ? raw : method === 'GET' ? null : (body ?? {}));
  };
  const get = (door, who = 'owner1', o = {}) => call(door, 'GET', '/api/keepers', { who, ...o });
  // Body of the ruling: exactly { id, state: 'pause'|'play', passcode }. A test may say { action } (the old word) and gets state; the passcode of `who` is added
  // unless the body names one (also `passcode: undefined`, which is left out of the JSON).
  const bodyOf = (body, who) => { if (!body || typeof body !== 'object' || Array.isArray(body)) return body; const b = { ...body };
    if ('action' in b) { b.state = b.action; delete b.action; } if (!('passcode' in b) && who) b.passcode = PASS(who); return b; };
  const post = (door, body, who = 'owner1', o = {}) => call(door, 'POST', '/api/keepers/switch', { who, body: bodyOf(body, who), ...o });
  const logFile = join(desk.board, 'keepers-log.jsonl');
  const log = () => (existsSync(logFile) ? readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  return { ...desk, flags, flag: (id) => flagOf(flags, id), call, get, post, cookie, log, logFile, logText: () => (existsSync(logFile) ? readFileSync(logFile, 'utf8') : ''),
    rowsOf: async (door = 'public', who = 'owner1') => (await get(door, who)).json?.rows };
}
// The row of GET /api/keepers: { id, label, state, since }. state is a word that starts with "paus" while the keeper is paused.
export const paused = (r) => /^paus/i.test(String(r?.state));
export { symlinkSync, linkSync, writeFileSync, mkdirSync, chmodSync };

// What a bad config does to a real start: the desk must end, and must not open its listener. -> { ended, out }
export async function startWith(keepers, { wait = 15000 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'nh-bad-')); const board = join(dir, 'board'); mkdirSync(board, { mode: 0o700 });
  const free = () => new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
  const L = await free(), P = await free(); const config = join(dir, 'config.json');
  writeFileSync(config, JSON.stringify({ ...offConfig(), prompt: undefined, public: { port: P, host: '127.0.0.1' }, keepers }));
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DESK_') && !['TMUX', 'TMUX_PANE'].includes(k))), TMUX_TMPDIR: dir, HOME: dir, DESK_CONFIG: config, DESK_HOME: board, DESK_PORT: String(L) };
  const child = spawn(process.execPath, ['--no-warnings', join(ROOT, 'src', 'server.mjs')], { env }); let out = '';
  child.stdout.on('data', (c) => (out += c)); child.stderr.on('data', (c) => (out += c));
  try {
    return await new Promise((ok) => { const timer = setTimeout(() => ok({ ended: false, out }), wait);
      child.stdout.on('data', () => { if (/Dev-orch on http|Dev Desk on http/.test(out)) { clearTimeout(timer); ok({ ended: false, out }); } });
      child.on('exit', (status) => { clearTimeout(timer); ok({ ended: true, status, out }); }); });
  } finally { child.kill(); rmSync(dir, { recursive: true, force: true }); }
}

// ---- Playwright, as test/fgt-t14-browser.test.mjs finds it ----
export async function loadPlaywright() {
  const tries = [];
  if (process.env.DD_PLAYWRIGHT) tries.push(() => import(pathToFileURL(process.env.DD_PLAYWRIGHT).href));
  if (process.env.DD_PLAYWRIGHT_ROOT) tries.push(() => createRequire(join(process.env.DD_PLAYWRIGHT_ROOT, '/'))('playwright'));
  if (process.env.DD_PLAYWRIGHT_ROOT) tries.push(() => createRequire(join(process.env.DD_PLAYWRIGHT_ROOT, '/'))('@playwright/test'));
  tries.push(() => import('playwright'));
  for (const f of tries) { try { const m = await f(); const pw = m.default ?? m; if (pw.chromium) return pw; } catch { /* next */ } }
  return null;
}
export const SHOTS = process.env.DD_SHOTS === '1';
export const SHOT_DIR = process.env.DD_SHOT_DIR || join(tmpdir(), 'nh-shots');
export const skipWhy = (pw) => (!pw && !SHOTS ? 'Playwright not found (set DD_PLAYWRIGHT_ROOT, or DD_SHOTS=1 to make this a failure)' : false);
export { dirname };

// ---- one in-process desk for the phone tests (NH-T1 to T3): public listener, the owner signed in by the page, Accounts, the flow switch, the view ticks ----
// The Claude program is test/fixtures/fake-login.sh, its profile answer a stand-in on 127.0.0.1; the flow file, the accounts and the ticks sit in a scratch folder.
export async function phoneDesk(t, { flow = 'medium' } = {}) {
  const { openStore, withTransitions } = await import('../../src/store.mjs'); const { createDeskServer } = await import('../../src/server.mjs');
  const { openPasscodes } = await import('../../src/auth.mjs'); const { openAccounts } = await import('../../src/accounts.mjs');
  const { openChainFlow } = await import('../../src/chain-flow.mjs'); const { openViewProjects } = await import('../../src/view-projects.mjs'); const { listAgents } = await import('../../src/collector.mjs');
  const { DatabaseSync } = await import('node:sqlite');
  const dir = mkdtempSync(join(tmpdir(), 'nh-phone-')); const inbox = join(dir, 'inbox'); const slots = join(dir, 'slots'); for (const d of [inbox, slots, join(dir, 'hooks')]) mkdirSync(d);
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const profile = createServer((req, res) => { const tok = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? ''; const who = /^tok-([a-z0-9]+)/.exec(tok)?.[1];
    if (!who || req.url !== '/api/oauth/profile') { res.writeHead(401); return res.end('{}'); } res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ account: { uuid: `uuid-${who}`, email: `${who}@example.com` }, organization: { uuid: 'org-1' } })); });
  await new Promise((r) => profile.listen(0, '127.0.0.1', r)); t.after(() => { profile.closeAllConnections?.(); profile.close(); });
  writeFileSync(join(slots, 'work.json'), JSON.stringify({ claudeAiOauth: { accessToken: 'tok-work', refreshToken: 'ref-work', expiresAt: Date.now() + 3_600_000 } }), { mode: 0o600 });
  const flowFile = join(dir, 'hooks', 'chain-flow'); writeFileSync(flowFile, `${flow}\n`);
  const config = { users: ['owner1', 'viewer1'], owners: ['owner1'], agents: [], maxBuilding: 8, similarAt: 0.5, models: {}, branches: { repos: [{ name: 'alpha-app', dir: join(dir, 'alpha-app') }, { name: 'bravo-app', dir: join(dir, 'bravo-app') }] } };
  const example = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8')); const full = withTransitions(config, example.transitions ?? []);
  const store = openStore(':memory:', full); store.createTicket({ version: 'V', category: 'C', feature: 'F', name: 'made up ticket', repo: 'alpha-app' }, 'owner1');
  const passcodes = openPasscodes(join(dir, 'passcodes.json')); passcodes.set('owner1', PASS('owner1'));
  process.env.STUB_WHO = 'work';
  const accounts = openAccounts({ slotsDir: slots, liveFile: join(dir, 'live.json'), loginCommand: ['sh', join(ROOT, 'test', 'fixtures', 'fake-login.sh')], profileUrl: `http://127.0.0.1:${profile.address().port}/api/oauth/profile`, profileTimeoutMs: 2000 });
  const chainFlow = openChainFlow({ file: flowFile, logFile: join(dir, 'chain-flow-log.jsonl'), outboxFile: join(inbox, 'chain-flow'), inboxDir: inbox, other: null });
  const db = new DatabaseSync(':memory:'); listAgents(db);
  const viewProjects = openViewProjects({ file: join(dir, 'view-projects.json'), config: full, repos: () => store.kept().map((x) => x.repo) });
  const server = createDeskServer(store, { passcodes, accounts, flow: { db, config: {}, chainFlow }, viewProjects, publicMode: true, secureCookie: false });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.closeAllConnections(); server.close(); try { store.close?.(); db.close(); } catch { /* closed */ } });
  const port = server.address().port;
  return { dir, port, base: `http://127.0.0.1:${port}`, flowFile, flowWord: () => readFileSync(flowFile, 'utf8').trim(), viewFile: join(dir, 'view-projects.json'), ticks: () => (existsSync(join(dir, 'view-projects.json')) ? JSON.parse(readFileSync(join(dir, 'view-projects.json'), 'utf8')).open : []),
    slot: () => JSON.parse(readFileSync(join(slots, 'work.json'), 'utf8')).claudeAiOauth, accounts };
}

// A phone-size browser on one of the desks above. The owner signs in with the page's own form. Every request must go to the desk's own address.
// -> { page, by(testid), shot(name), outside, errors, wide() }   wide(): the width of the page scroll (sideways scroll when over the viewport)
export async function phoneBrowser(t, pw, base, { who = 'owner1', size = { width: 390, height: 844 }, tag = '390', id = 'nh', start = '/', https = false } = {}) {
  const browser = await pw.chromium.launch(); t.after(() => browser.close());
  const ctx = await browser.newContext({ viewport: size, ...(https ? { extraHTTPHeaders: { 'x-forwarded-proto': 'https' } } : {}) }); const page = await ctx.newPage(); const outside = [], errors = [];
  page.on('request', (q) => { const u = q.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//.test(u)) outside.push(u); }); page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/login`); await page.fill('#u', who); await page.fill('#p', PASS(who)); await page.click('#b'); await page.waitForURL(`${base}/`); await page.locator('#deskTab').waitFor();
  if (start !== '/') await page.goto(base + start);
  if (SHOTS) mkdirSync(SHOT_DIR, { recursive: true });
  const shot = (name) => (SHOTS ? page.screenshot({ path: join(SHOT_DIR, `${id}-${name}-${tag}.png`) }) : null);
  return { page, browser, outside, errors, shot, by: (x) => page.locator(`[data-testid="${x}"]`), wide: () => page.evaluate(() => document.documentElement.scrollWidth) };
}
