// A private tmux server for one test (T-0210). Every call carries -L desk-cht-<pid>-<n>, TMUX is unset and TMUX_TMPDIR is in
// the test's own folder, so the default server of this machine can never be reached. `exec` is what the code under test
// gets: it records every call and refuses one that names another socket.
import { execFile, execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url)); export const FAKE_CLAUDE = join(HERE, 'fake-claude.mjs');
export const hasTmux = (() => { try { return execFileSync('tmux', ['-V'], { encoding: 'utf8' }).trim(); } catch { return null; } })();
export const nap = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(what, fn, ms = 20_000) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`waited ${ms} ms for: ${what}`); await nap(25); } }
let count = 0;

export function tmuxBox(t, { top = null } = {}) {
  const own = top === null; const dir = own ? realpathSync(mkdtempSync(join(tmpdir(), 'cht-tmux-'))) : top; const sock = `desk-cht-${process.pid}-${++count}`; const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'cht-s-'))); // its own short folder: a socket path may not pass 107 characters
 
  const env = { ...process.env, TMUX_TMPDIR: tmp, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8', TERM: 'xterm-256color', HOME: join(dir, 'home'), HISTFILE: '/dev/null' }; // a shell that ends writes nothing into the folder
  delete env.TMUX; delete env.TMUX_PANE; mkdirSync(env.HOME, { recursive: true });
  const raw = (...args) => execFileSync('tmux', ['-L', sock, '-f', '/dev/null', ...args], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).replace(/\n$/, '');
  const calls = []; const hooks = []; // hooks: async (args) => void, run before the call reaches tmux
  const strip = (args) => { const a = [...args]; while (a[0] === '-L' || a[0] === '-f') { if (a[0] === '-L' && a[1] !== sock) throw new Error('a tmux call named another socket'); a.splice(0, 2); } if (a.includes('-S')) throw new Error('a tmux call named a socket path'); return a; };
  const run = async (cmd, args, input) => {
    if (cmd !== 'tmux') return new Promise((res) => execFile(cmd, args, { env, shell: false, maxBuffer: 1 << 24 }, (e, stdout, stderr) => res({ code: e ? (typeof e.code === 'number' ? e.code : 127) : 0, stdout: String(stdout), stderr: String(stderr) })));
    const a = strip(args); for (const h of [...hooks]) await h(a); calls.push({ args: a, input: input === undefined ? null : Buffer.from(input).toString('utf8') });
    return new Promise((res) => { const p = spawn('tmux', ['-L', sock, '-f', '/dev/null', ...a], { env, shell: false }); let o = ''; let e = ''; p.stdout.on('data', (d) => (o += d)); p.stderr.on('data', (d) => (e += d)); p.on('error', (x) => res({ code: 127, stdout: '', stderr: x.message })); p.on('close', (code) => res({ code: code ?? 1, stdout: o, stderr: e })); p.stdin.on('error', () => {}); p.stdin.end(input ?? ''); });
  };
  const box = { dir, tmp, home: env.HOME, sock, env, raw, calls, hooks, exec: (cmd, args) => run(cmd, args), execIn: (cmd, args, input) => run(cmd, args, input),
    keys: () => calls.filter((c) => ['send-keys', 'send', 'paste-buffer', 'pasteb'].includes(c.args[0])), verbs: () => calls.map((c) => c.args[0]), clear: () => { calls.length = 0; },
    alive: () => { try { raw('list-sessions'); return true; } catch { return false; } }, close };
  let n = 0; const pids = [];
  // One pane with the stand-in in front. viaShell: a bash stays under it, so the stand-in can be suspended or left.
  box.claude = async (name = 'one', { ctl = {}, cwd = dir, viaShell = false, id = null, client = true } = {}) => {
    n++; const d = join(dir, `p${n}`); mkdirSync(d); const uuid = id ?? `0000000${n}-aaaa-4bbb-8ccc-00000000000${n}`; if (Object.keys(ctl).length) writeFileSync(join(d, 'ctl.json'), JSON.stringify(ctl));
    const cmd = `'${process.execPath}' '${FAKE_CLAUDE}' '${d}'`;
    const spot = raw('new-session', '-d', '-P', '-F', '#{session_name}:#{window_id}.#{pane_id}', '-s', name, '-x', '120', '-y', '40', viaShell ? 'PS1="made-up-shell$ " exec bash --norc --noprofile -i' : `exec ${cmd}`);
    raw('set-option', '-g', 'history-limit', '2000'); const pane = spot.split('.').pop(); writeFileSync(join(d, 'place.json'), JSON.stringify({ id: uuid, tmux: spot, name, cwd })); if (viaShell) raw('send-keys', '-t', pane, cmd, 'Enter');
    const events = () => (existsSync(join(d, 'events.log')) ? readFileSync(join(d, 'events.log'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
    const ready = await until('the stand-in is ready', () => events().find((e) => e.did === 'ready')); pids.push(ready.pid); let step = 0; let last = { ...ctl };
    const set = async (next) => { step++; last = { ...last, ...next, n: step }; writeFileSync(join(d, 'c.tmp'), JSON.stringify(last)); renameSync(join(d, 'c.tmp'), join(d, 'ctl.json')); const want = step; await until('the stand-in took the switch', () => events().some((e) => e.did === 'ctl' && e.n === want)); await nap(60); };
    const session = () => JSON.parse(readFileSync(ready.sessionFile, 'utf8'));
    const bytes = () => (existsSync(join(d, 'bytes.log')) ? readFileSync(join(d, 'bytes.log')) : Buffer.alloc(0));
    const screen = () => raw('capture-pane', '-p', '-t', pane); await until('the first screen', () => /\u276f|proceed/.test(screen()));
    return { name, dir: d, id: uuid, pane, spot, pid: ready.pid, transcript: ready.transcript, sessionFile: ready.sessionFile, set, events, bytes, session, screen, rows: () => readFileSync(ready.transcript, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)), addRow: (o) => appendFileSync(ready.transcript, JSON.stringify(o) + '\n'), did: (w) => events().filter((e) => e.did === w) };
  };
  // The stand-ins first: a suspended one does not hear the end of its server and one that still runs writes into the folder.
  function close() {
    for (const pid of pids) { try { if (readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes(FAKE_CLAUDE)) process.kill(pid, 'SIGKILL'); } catch { /* gone */ } }
    try { raw('kill-server'); } catch { /* it is down already */ }
    for (const d of own ? [tmp, dir] : [tmp]) { for (let i = 0; ; i++) { try { rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); break; } catch (e) { if (i >= 20) throw e; execFileSync('sleep', ['0.1']); } } } // the last writer may still be on its way out
  }
  t?.after(close);
  return box;
}
