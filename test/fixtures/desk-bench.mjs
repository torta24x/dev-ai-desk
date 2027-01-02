// Fixture for WIN-E2 and WIN-E3 (T-0218): a scratch desk for a real browser, the same data served once by the code before T-0218
// and once by this tree, with what both need to drag, measure and compare. Own temp HOME and desk folder; tmux and gh are stand-ins.
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { resetLayout } from '../helpers/top-bar.mjs'; // T-0449

export const WT = join(dirname(fileURLToPath(import.meta.url)), '..', '..'); export const BEFORE = 'b00d730'; // the live code without T-0218
export const must = (ok, why) => { if (!ok) throw new Error(why); };
export const until = async (what, fn, ms = 30_000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`waited ${ms / 1000} s for: ${what}`); await sleep(100); } };

export async function openBench({ name, port, want }) {
  const PORT = Number(process.env.DESK_E2E_PORT ?? port), BASE = `http://127.0.0.1:${PORT}`, SHOTS = process.env.DESK_E2E_SHOTS ?? join(WT, '.playwright-mcp');
  if ([4780, 4800].includes(PORT)) { console.log('that port is live'); process.exit(2); }
  if (await new Promise((res) => { const s = net.connect(PORT, '127.0.0.1'); s.once('connect', () => { s.destroy(); res(true); }); s.once('error', () => res(false)); })) { console.log(`port ${PORT} is busy`); process.exit(2); }
  const { chromium } = createRequire((process.env.PLAYWRIGHT_DIR ?? '/tmp/jd-demo/repo').replace(/\/?$/, '/'))('@playwright/test');
  mkdirSync(SHOTS, { recursive: true }); const TOP = realpathSync(mkdtempSync(join(tmpdir(), `desk-win-${name}-`))); const HOME = join(TOP, 'home'), DESK = join(TOP, 'desk');
  for (const d of ['home/.claude/hooks', 'home/.claude/projects', 'home/.claude/sessions', 'desk/inbox', 'bin', 'wt']) mkdirSync(join(TOP, d), { recursive: true });
  writeFileSync(join(HOME, '.claude', 'hooks', 'chain-flow'), 'medium\n'); for (const c of ['tmux', 'gh']) writeFileSync(join(TOP, 'bin', c), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const env = { PATH: `${join(TOP, 'bin')}:${process.env.PATH}`, HOME, LANG: 'C.UTF-8', GIT_CONFIG_NOSYSTEM: '1', NODE_OPTIONS: '--max-old-space-size=1024' };
  const LOG = join(TOP, 'stack.log'); const fd = openSync(LOG, 'w'); let child = null;
  const b = { TOP, HOME, DESK, BASE, SHOTS, env, errors: [], extra: {}, passed: 0, total: 0, page: null, first: {} };
  b.config = (more) => { const cfg = JSON.parse(readFileSync(join(WT, 'config.example.json'), 'utf8')); Object.assign(cfg, { users: ['owner1', 'person2', 'agent1'], owners: ['owner1'], agents: ['agent1'], host: '127.0.0.1', allowedHosts: [] }); delete cfg.loginCommand; delete cfg.repos; Object.assign(cfg, more(cfg)); writeFileSync(join(DESK, 'config.json'), JSON.stringify(cfg, null, 2)); return cfg; };
  b.stop = async () => { if (!child || child.exitCode !== null) return; const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await Promise.race([gone, sleep(3000)]); if (child.exitCode === null) child.kill('SIGKILL'); };
  b.ask = async (path, who = 'owner1') => (await fetch(BASE + path, { headers: { 'x-desk-user': who } })).json();
  b.serve = async (dir) => { child = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: dir, stdio: ['ignore', fd, fd], env: { ...env, ...b.extra, DESK_HOME: DESK, DESK_PORT: String(PORT) } });
    await until(`the desk answers (${readFileSync(LOG, 'utf8').slice(-300)})`, async () => { try { return (await fetch(`${BASE}/api/board`, { headers: { 'x-desk-user': 'owner1' } })).ok; } catch { return false; } }); };
  b.before = () => { const dir = join(TOP, 'before'); mkdirSync(dir); execFileSync('tar', ['x', '-C', dir], { input: execFileSync('git', ['-C', WT, 'archive', BEFORE], { maxBuffer: 1 << 28 }) }); return dir; };
  const browser = await chromium.launch();
  b.open = async (user = 'owner1', { size = { width: 1920, height: 1080 }, hash = '', motion = 'no-preference' } = {}) => {
    const ctx = await browser.newContext({ viewport: size, reducedMotion: motion }); ctx.setDefaultTimeout(8000); await ctx.addInitScript((u) => { try { if (!localStorage.getItem('desk-user')) localStorage.setItem('desk-user', u); } catch { /* none */ } }, user);
    await ctx.route((u) => u.hostname !== '127.0.0.1' && u.protocol.startsWith('http'), (r) => r.abort()); await b.routes?.(ctx); const p = await ctx.newPage(); p.on('pageerror', (e) => b.errors.push(e.message));
    p.on('console', (m) => { const at = m.location()?.url ?? ''; if (m.type() !== 'error' || /ERR_NETWORK_CHANGED/.test(m.text()) /* this machine's own network, containers come and go */ || !at.startsWith(BASE) || (/40[134]|409/.test(m.text()) && /\/api\/(prompts|ci\/runs|branches\/shot|board|usage|accounts)/.test(at))) return; b.errors.push(`${m.text()} ${at}`); });
    await p.goto(`${BASE}/${hash}`, { waitUntil: 'load' }); await p.bringToFront(); return p;
  };
  b.shot = async (file, p = b.page) => { await p.mouse.move(960, 4); await p.waitForTimeout(250); await p.screenshot({ path: join(SHOTS, file) }); };
  b.step = async (what, fn) => { if (b.skip?.(Number(what.slice(0, 2)))) { want--; return; } b.total++; try { await fn(); b.passed++; console.log(`ok   ${what}`); } catch (e) { console.log(`FAIL ${what}: ${String(e.message).split('\n').slice(0, 2).join(' ').slice(0, 700)}`); await b.page?.screenshot({ path: join(SHOTS, `t0218-${name}-fail-${what.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}.png`) }).catch(() => {}); } };
  b.end = async () => { await browser.close().catch(() => {}); await b.stop(); b.done?.(); rmSync(TOP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); console.log(`steps passed: ${b.passed} of ${b.total} (want ${want}); shots in ${SHOTS}`); process.exit(b.passed === b.total && b.total === want ? 0 : 1); };

  // ---- measure ----
  const vis = (sel) => b.page.locator(sel).filter({ visible: true }).first();
  b.vis = vis; b.box = async (sel) => { const r = await vis(sel).boundingBox(); must(r, `${sel} is not there`); return r; };
  b.fits = async (why) => { const o = await b.page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); must(o[0] <= o[1], `${why}: the page scrolls sideways, ${o[0]} of ${o[1]}`); };
  /** Every word on the page and where it stands, but no ages and clocks: what a person sees, free of the way it is built. */
  b.words = (sel) => b.page.evaluate((s) => { const out = []; const seen = new Map(); for (const root of document.querySelectorAll(s)) { const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = walk.nextNode());) { const t = n.textContent.trim().replace(/\s+/g, ' ').slice(0, 60); if (!t || /\d+\s?(s|m|h|d|min|sec|ms)\b|\d:\d\d|ago|just now|updated/i.test(t)) continue; const line = n.parentElement.closest('li')?.textContent ?? ''; if (line.length < 300 && /\bfor \d+(s|m|h|d)\b/.test(line)) continue; const g = document.createRange(); g.selectNodeContents(n); const r = g.getBoundingClientRect(); if (!r.width || !r.height || !n.parentElement.checkVisibility({ visibilityProperty: true })) continue; const i = seen.get(t) ?? 0; seen.set(t, i + 1); out.push([`${t} #${i}`, [r.left, r.top, r.width, r.height]]); } } return Object.fromEntries(out); }, sel);
  b.same = (was, now, why, px = 1, fixed = null) => { const k = Object.keys(was); must(k.length > 0, `${why}: nothing to compare`); const gone = k.filter((x) => !now[x]); const more = Object.keys(now).filter((x) => !was[x]); must(gone.length + more.length <= Math.floor(k.length * 0.02), `${why}: gone ${gone.slice(0, 4)}; new ${more.slice(0, 4)}`);
    const off = k.filter((x) => now[x] && now[x].some((v, i) => Math.abs(v - was[x][i]) > (fixed?.in(was[x]) ? fixed.px : px))); must(!off.length, `${why}: ${off.length} of ${k.length} moved, first ${off.slice(0, 2).map((x) => `"${x}" ${was[x].map((v) => v.toFixed(1))} -> ${now[x].map((v) => v.toFixed(1))}`).join('; ')}`); };
  /** Can a mouse take this edge? The place of it that is on top, near the middle. */
  b.grip = async (sel) => { await vis(sel).waitFor({ state: 'visible' }); const look = () =>  b.page.evaluate((s) => { for (const h of document.querySelectorAll(s)) { const r = h.getBoundingClientRect(); if (!r.width || !r.height || !h.checkVisibility({ visibilityProperty: true })) continue; for (const at of [0.5, 0.4, 0.6, 0.25, 0.75, 0.1, 0.9]) { const x = r.width > r.height ? r.left + r.width * at : r.left + r.width / 2; const y = r.width > r.height ? r.top + r.height / 2 : r.top + r.height * at; if (x >= 0 && y >= 0 && x < innerWidth && y < innerHeight && h === document.elementFromPoint(x, y)?.closest('.pane-handle')) return { x, y }; } } return null; }, sel); let p = await look(); if (!p) { await vis(sel).evaluate((h) => h.scrollIntoView({ block: 'center' })); p = await look(); } must(p, `no place of ${sel} can be taken with the mouse`); return p; };
  b.edgeOf = (id) => `.pane-handle[data-edge][data-pane="${id}"]:not([data-pane-y])`; b.cornerOf = (id) => `.pane-handle[data-edge][data-pane="${id}-w"][data-pane-y="${id}-h"]`;
  /** A drag with the real mouse. Nothing else on the page may answer it: no window opens or closes, the address stays. */
  b.drag = async (sel, dx, dy, { hold = null } = {}) => { const p = b.page; const a = await b.grip(sel); const state = () => p.evaluate(() => [location.hash, [...document.querySelectorAll('dialog[open], .bdwin, .panel.open, .panel.apanel, .dpanel, .quickpop, .bdlarge, .menu.floating, #filters')].filter((n) => n.checkVisibility()).map((n) => n.id || n.className.split(' ')[0]).sort().join()].join(' | ')); const was = await state(); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(a.x + dx / 2, a.y + dy / 2, { steps: 5 }); if (hold) await hold(); await p.mouse.move(a.x + dx, a.y + dy, { steps: 5 }); await p.waitForTimeout(80); await p.mouse.up(); /* a hand stops before it lets go */ await p.waitForTimeout(300); const now = await state(); must(now === was, `the drag opened or closed something: "${was}" is now "${now}"`); };
  b.saved = async (id) => until(`${id} is on the desk`, async () => Object.values((await b.ask('/api/layout')).pages).some((o) => id in o), 5000);
  b.reset = async () => { await resetLayout(b.page); await b.page.waitForTimeout(400); }; // T-0449 C6: the Settings row resets every page, this one included
  /** The window is on the screen, and the ends of what it holds can be reached: they show, or something in it scrolls. */
  b.whole = async (sel, why) => { const r = await b.page.evaluate((s) => { const w = [...document.querySelectorAll(s)].find((n) => n.checkVisibility()); const f = w.getBoundingClientRect(); const cut = []; for (const n of w.querySelectorAll('*')) { const r = n.getBoundingClientRect(); if (!r.width || !r.height || n.closest('svg, .pane-handle') || !n.checkVisibility({ visibilityProperty: true })) continue; let clip = null; for (let p = n.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if (['auto', 'scroll'].includes(o)) { clip = null; break; } if (p.getBoundingClientRect().bottom < r.bottom - 2 && (['hidden', 'clip'].includes(o) || p === w)) { clip = p; break; } if (p === w) break; } if (clip && clip !== n && n.textContent.trim() && !n.children.length && getComputedStyle(n).textOverflow !== 'ellipsis') cut.push(n.textContent.trim().slice(0, 30)); } return { l: f.left, r: f.right, t: f.top, b: f.bottom, W: innerWidth, H: innerHeight, cut }; }, sel); must(r.l >= -1 && r.r <= r.W + 1 && r.t >= -1 && r.b <= r.H + 1, `${why}: outside the screen, ${r.l.toFixed(0)}..${r.r.toFixed(0)} of ${r.W}, ${r.t.toFixed(0)}..${r.b.toFixed(0)} of ${r.H}`); must(!r.cut.length, `${why}: cut off: ${r.cut.slice(0, 4).join(' | ')}`); };
  return b;
}
