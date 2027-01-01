// T-0334: src/server.mjs as a process over a made-up HOME with accounts and no live sign-in, so nothing is ever asked of Anthropic. Its env is
// built by hand (check R10): no DESK_* of this shell, a free port over 48100. Stopped by the process that this file started.
import { guardEnv } from './no-real-home.mjs';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const ROOT = new URL('../..', import.meta.url);
export async function freePort() {
  for (;;) { const port = 48_101 + Math.floor(Math.random() * 12_000); if (await new Promise((r) => { const n = createServer(); n.once('error', () => r(false)); n.listen(port, '127.0.0.1', () => n.close(() => r(true))); })) return port; }
}
// The desks of a test, ended before its folder goes: a desk that still writes makes the removal fail, and then nothing ends it (seen in a full run, T-0431).
const desks = new WeakMap(), endAll = async (t) => { for (const d of desks.get(t) ?? []) { d.child.kill('SIGKILL'); await d.end; } };
export function madeUpHome(t, names) {
  const top = mkdtempSync(join(tmpdir(), 'desk-two-')); t.after(async () => { await endAll(t); rmSync(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }); const home = join(top, 'home'), deskHome = join(top, 'desk'), bin = join(top, 'bin'), slots = join(home, '.claude-accounts');
  for (const d of [join(home, '.claude'), slots, deskHome, bin]) mkdirSync(d, { recursive: true, mode: 0o700 }); for (const c of ['tmux', 'git', 'ps', 'docker', 'crontab', 'claude', 'gh', 'script', 'systemd-run']) writeFileSync(join(bin, c), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  for (const n of names) { writeFileSync(join(slots, `${n}.json`), JSON.stringify({ claudeAiOauth: { accessToken: `tok-${n}`, refreshToken: `ref-${n}`, expiresAt: 1 } }), { mode: 0o600 }); writeFileSync(join(slots, `${n}.meta`), JSON.stringify({ ids: [`u:${n}`] }), { mode: 0o600 }); }
  return { top, home, deskHome, slots, port: null, env: guardEnv({ PATH: [bin, dirname(process.execPath), '/usr/bin', '/bin'].join(':'), HOME: home, TMPDIR: top, DESK_HOME: deskHome, DESK_CONFIG: join(deskHome, 'config.json'), DESK_DB: join(deskHome, 'desk.sqlite'), LANG: 'C.UTF-8' }) };
}
export async function configure(h, more) {
  h.port ??= await freePort(); h.env.DESK_PORT = String(h.port); const config = { ...JSON.parse(readFileSync(new URL('config.example.json', ROOT), 'utf8')), users: ['owner1'], owners: ['owner1'], agents: [], host: '127.0.0.1', port: h.port, loginCommand: ['true'], access: { enabled: false }, ...more };
  delete config.repos; if (!more.public) delete config.public; writeFileSync(h.env.DESK_CONFIG, JSON.stringify(config)); return config;
}
export function start(t, h) {
  const child = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: ROOT, env: h.env, stdio: ['ignore', 'pipe', 'pipe'] }); const d = { child, said: '', over: null };
  for (const s of [child.stdout, child.stderr]) s.on('data', (x) => { d.said += x; }); d.end = new Promise((r) => child.on('close', (status, signal) => { d.over = { status, signal }; r(d.over); })); desks.set(t, [...desks.get(t) ?? [], d]); t.after(() => endAll(t));
  return d;
}
// Waits until the desk answers; throws with its last words when it stops or does not answer in a minute.
export async function answers(d, url, headers) {
  for (const end = Date.now() + 60_000; ;) { if (d.over) throw new Error(`the desk stopped at its start: ${d.said.slice(-400)}`); try { if ((await fetch(url, { headers, redirect: 'manual' })).status < 500) return; } catch { /* not yet */ } if (Date.now() > end) throw new Error('the desk does not answer'); await new Promise((r) => setTimeout(r, 100)); }
}
