// NAV-T12 e2e [sev:high] Dev Desk T-0220: a desk whose first answers fail, then come: the tabs and the address in a real browser at 1920x1080.
// Owner words: none (seen twice in December: a page opened just after a restart lacked the Branches and CI tabs, and /branches opened the Board).
// Run by hand: node e2e/t0220-first-answers-fail.mjs   (twice: with DESK_E2E_CODE = the version before, then without)
// Env: PLAYWRIGHT_DIR (folder holding @playwright/test), DESK_E2E_PORT (free), DESK_E2E_SHOTS (folder for the picture), DESK_E2E_CODE (another version of the desk: the picture before).
// The browser routes the asks of Branches (peek), CI (runs) and Docs (peek): the first 2 of each answer 503, then they pass to the desk.
// s1 after: /branches opens Branches, the address stays /branches, and the tabs Branches, CI, Docs all show, with no reload. s1 before (old code): the Board, no tabs, the address /board.
// s2 a real no (the desk has Docs off): its tab stays hidden and it is asked once. s3 no page error, no request leaves 127.0.0.1.
// Own HOME and desk folder, removed at the end; stops its own server by the pid it started. Exit 1 on a failed step.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
const ROOT = join(import.meta.dirname, '..'), PORT = Number(process.env.DESK_E2E_PORT || 48973), SHOTS = process.env.DESK_E2E_SHOTS, BASE = `http://127.0.0.1:${PORT}`;
if (PORT === 4780 || PORT === 4800) throw new Error('not a live desk port');
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR.replace(/\/?$/, '/'))('@playwright/test');
const CODE = process.env.DESK_E2E_CODE || ROOT, BEFORE = CODE !== ROOT;
const TOP = mkdtempSync(join(tmpdir(), 'asks-')), HOME = join(TOP, 'marlowe'), DESK = join(TOP, 'desk'); let child, browser, bad = 0;
const ok = (word, is, more = '') => { console.log(`${is ? 'ok ' : 'NOT OK'} ${word}${is ? '' : ` ${more}`}`); if (!is) bad++; };
try {
  for (const d of [join(HOME, '.claude', 'projects'), join(DESK, 'inbox'), join(TOP, 'runs')]) mkdirSync(d, { recursive: true }); if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const cfg = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8'));
  Object.assign(cfg, { users: ['owner1', 'agent1'], owners: ['owner1'], agents: ['agent1'], host: '127.0.0.1', allowedHosts: [], system: { ...cfg.system, claudeUsage: false }, ci: { ...cfg.ci, enabled: true, runsDir: join(TOP, 'runs'), replayRoots: [], nightlyDir: join(TOP, 'runs') }, docs: { enabled: false } });
  delete cfg.public; delete cfg.repos; cfg.branches = { ...cfg.branches, enabled: true }; writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg));
  const { openStore } = await import('../src/store.mjs'); openStore(join(DESK, 'desk.sqlite'), cfg);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DESK_'))); const fd = openSync(join(TOP, 'log'), 'a');
  child = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: CODE, stdio: ['ignore', fd, fd], env: { ...env, HOME, DESK_HOME: DESK, DESK_PORT: String(PORT) } });
  for (let i = 0; ; i++) { try { if ((await fetch(`${BASE}/api/people`)).ok) break; } catch { /* not yet */ } if (i > 60 || child.exitCode !== null) throw new Error(`no answer: ${readFileSync(join(TOP, 'log'), 'utf8').slice(-600)}`); await sleep(500); }
  browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } }); await ctx.addInitScript(() => localStorage.setItem('desk-user', 'owner1'));
  const p = await ctx.newPage(); const errs = [], out = [], asked = { branches: 0, ci: 0, docs: 0 };
  p.on('pageerror', (e) => errs.push(e.message)); p.on('request', (r) => { if (!r.url().startsWith(BASE) && !/^(data:|https:\/\/fonts\.(googleapis|gstatic)\.com\/)/.test(r.url())) out.push(r.url()); });
  const sick = (key, re) => p.route(re, (route) => { asked[key] += 1; if (asked[key] <= 2) return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"starting"}' }); return route.continue(); });
  await sick('branches', /\/api\/branches\?peek=1/); await sick('ci', /\/api\/ci\/runs$/); await sick('docs', /\/api\/docs\?peek=1/);
  await p.goto(`${BASE}/branches`); const wait = BEFORE ? 9000 : 15000; await sleep(wait);
  const shown = await p.evaluate(() => Object.fromEntries(['brTab', 'ciTab', 'docsTab'].map((id) => [id, !document.getElementById(id).hidden]))); const path = new URL(p.url()).pathname; console.log(JSON.stringify({ shown, path, asked }));
  if (SHOTS) await p.screenshot({ path: join(SHOTS, BEFORE ? 'before.png' : 'after.png') });
  if (BEFORE) { ok('s1 before: the first failed answer cost the tabs (known fault)', !shown.brTab || path !== '/branches', JSON.stringify({ shown, path })); }
  else {
    ok('s1 the Branches tab shows with no reload', shown.brTab); ok('s1 the CI tab shows with no reload', shown.ciTab); ok('s1 the address /branches opened Branches and stays', path === '/branches' && await p.locator('#branchesMain').isVisible(), path);
    ok('s1 each failing ask was repeated', asked.branches >= 3 && asked.ci >= 3 && asked.docs >= 3, JSON.stringify(asked));
    ok('s2 Docs is really off: hidden, and asked once more than the 2 failures', !shown.docsTab && asked.docs === 3, JSON.stringify(asked));
    ok('s3 no page error', !errs.length, errs.join(' | ')); ok('s3 nothing leaves this machine', !out.length, out.join(' '));
  }
} catch (e) { ok('the run', false, e.stack); } finally { await browser?.close(); if (child && child.exitCode === null) { const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await gone; } rmSync(TOP, { recursive: true, force: true }); }
console.log(bad ? `${bad} failed` : 'all ok'); process.exit(bad ? 1 : 0);
