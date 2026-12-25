process.env.TMPDIR = mkdtempSync(join(tmpdir(), 'hnd-t90-')); // first of all: no run, also a red one, ever makes or looks for a sign-in folder in the real /tmp
// Made-up box for HND-T90..T93 (T-0258): sign-in folders of a stand-in command, desks as processes of their own, leftovers of
// desks that ended. No real claude, credentials file, accounts folder or Anthropic. The box of HND-T60 gives accounts and profile server.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs, { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { procStat } from '../src/proc-stat.mjs';
import { box, sleep, until } from './hnd-t60-signin-box.mjs';

export const TMP = process.env.TMPDIR; const keeper = process.pid;
process.on('exit', () => { if (process.pid === keeper) try { rmSync(TMP, { recursive: true, force: true }); } catch { /* a folder a test made unremovable */ } });
export const ROOT_USER = process.getuid() === 0; // mode 500 stops nobody then
const src = (f) => new URL(`../src/${f}`, import.meta.url).href;

// Every sign-in folder this process asks for, by its path.
export const made = []; const realMk = fs.mkdtempSync;
fs.mkdtempSync = (p, ...more) => { const d = realMk(p, ...more); if (String(p).endsWith('desk-login-')) made.push(d); return d; }; syncBuiltinESMExports();

// Stands in for the sign-in command: writes its folder and pid into the box, gives a link, waits for a code "<name>/<id>", writes a made-up
// sign-in. nolink = gives none; early = ends at once; late = a child in a session of its own that heeds no TERM and no HUP and writes on;
// fork = such a child that writes through a new process each time. Both end themselves after 20 s.
const STANDIN = (dir) => `b='${dir}'; m=no; [ -f "$CLAUDE_CONFIG_DIR/.desk-mark" ] && m=yes
printf '{"dir":"%s","pid":%s,"mark":"%s"}\\n' "$CLAUDE_CONFIG_DIR" $$ $m >> "$b/seen"
case "$1" in nolink) exec sleep 20;; early) exit 3;;
late) setsid '${process.execPath}' "$b/writer.mjs" "$CLAUDE_CONFIG_DIR" "$b/writer" > /dev/null 2>&1 &
while [ ! -s "$b/writer" ]; do sleep 0.05; done;;
fork) setsid sh "$b/forker.sh" "$CLAUDE_CONFIG_DIR" "$b/w.$$" > /dev/null 2>&1 &
while [ ! -s "$b/w.$$" ]; do sleep 0.05; done;; esac
printf 'open https://claude.example/oauth?state=abc\\n'
read code || exit 0
[ "$code" = bad ] && exit 1
who=\${code%%/*}; id=\${code#*/}
printf '{"claudeAiOauth":{"accessToken":"tok-%s-new","refreshToken":"ref-%s-new","expiresAt":1900000000000,"subscriptionType":"max"}}' "$who" "$who" > "$CLAUDE_CONFIG_DIR/.credentials.json"
printf '{"oauthAccount":{"accountUuid":"uuid-%s","emailAddress":"%s@example.com","planDisplayName":"Max 20x"}}' "$id" "$who" > "$CLAUDE_CONFIG_DIR/.claude.json"
`;
const WRITER = `import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'; const [, , dir, told] = process.argv;
for (const s of ['SIGTERM', 'SIGHUP']) process.on(s, () => {});
setTimeout(() => process.exit(0), 20000); const start = readFileSync('/proc/self/stat', 'latin1').split(') ').pop().split(' ')[19]; let n = 0;
setInterval(() => { try { mkdirSync(dir, { recursive: true }); writeFileSync(dir + '/late', 'tok-late'); } catch {} n += 1; if (n === 1) writeFileSync(told, JSON.stringify({ pid: process.pid, start })); }, 50);`;

const FORKER = `trap '' TERM HUP; read -r line < /proc/$$/stat; d=$1; told=$2; set -- $line; printf '{"pid":%s,"start":"%s"}' $$ "\${22}" > "$told"
end=$(( $(date +%s) + 20 )); while [ "$(date +%s)" -lt $end ]; do mkdir -p "$d"; cp /dev/null "$d/late"; done
`;

export const running = (p) => { const s = procStat(p.pid); return Boolean(s) && !['Z', 'X'].includes(s.state) && s.start === p.start; };
// e of HND-T60 and: root (loginRoot), seen() (what the stand-in wrote), folder(n) (its n-th folder, proved to lie in this box), standin(mode).
export async function box90(t, { more = {}, mode = 'code' } = {}) {
  const root = realpathSync(mkdtempSync(join(TMP, 'root-'))); let e = null; // the hook below runs before the box of T60 removes its files
  t.after(() => { if (!e) return; try { for (const w of e.writers()) if (running(w)) process.kill(w.pid, 'SIGKILL'); } catch { /* just ended */ }
    // a stand-in that a red case left waiting: only one that this box started (its command line names the box)
    for (const { pid } of e.seen()) try { if (readFileSync(`/proc/${pid}/cmdline`, 'latin1').includes(e.dir)) process.kill(pid, 'SIGKILL'); } catch { /* over */ } });
  e = await box(t, { more: { loginRoot: root, killWaitMs: 300, ...more } });
  writeFileSync(join(e.dir, 'standin.sh'), STANDIN(e.dir)); writeFileSync(join(e.dir, 'writer.mjs'), WRITER); writeFileSync(join(e.dir, 'forker.sh'), FORKER);
  e.root = root; e.standin = (m) => ['sh', join(e.dir, 'standin.sh'), m]; e.options.loginCommand = e.standin(mode);
  e.seen = () => { try { return readFileSync(join(e.dir, 'seen'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
  e.folder = (n = -1) => { const d = e.seen().at(n)?.dir; if (!d?.startsWith(TMP + '/')) throw new Error('the stand-in did not run in a folder of this box'); return d; };
  e.writer = () => JSON.parse(readFileSync(join(e.dir, 'writer'), 'utf8'));
  e.writers = () => readdirSync(e.dir).filter((n) => /^(writer|w\.\d+)$/.test(n)).map((n) => JSON.parse(readFileSync(join(e.dir, n), 'utf8')));
  e.home = createHash('sha256').update(realpathSync(e.slots)).digest('hex').slice(0, 16);
  return e;
}
export const there = (p) => { try { lstatSync(p); return true; } catch { return false; } };
export const loginNames = (dir) => readdirSync(dir).filter((n) => n.startsWith('desk-login-'));
export const goneIn = (dir, ms = 3000) => until('the sign-in folder is gone', () => !there(dir), ms).then(() => true, () => false);
export const modeOf = (p) => (lstatSync(p).mode & 0o777).toString(8);

// ---------------------------------------------------------------- a desk as a process: openAccounts, and stopBySignal as server.mjs calls it
export function desk90(t, e, { options = {}, prelude = '', via = null } = {}) {
  const text = `import fs from 'node:fs'; import { tmpdir } from 'node:os'; import { syncBuiltinESMExports } from 'node:module'; import { createInterface } from 'node:readline';
${prelude}; syncBuiltinESMExports();
const { openAccounts } = await import(${JSON.stringify(src('accounts.mjs'))}); const { stopBySignal } = await import(${JSON.stringify(src('server.mjs'))});
const acc = openAccounts(${JSON.stringify({ ...e.options, ...options })}); stopBySignal?.(() => acc);
const ops = { hello: () => ({ tmp: tmpdir() }), start: (n) => acc.startLogin(n), finish: (id, code, o) => acc.finishLogin(id, code, o), cancel: (id) => { acc.cancelLogin(id); }, sweep: () => acc.sweepLogins(),
  dieAtGuard: (id, code) => acc.finishLogin(id, code, { guard: () => process.kill(process.pid, 'SIGKILL') }) };
for await (const line of createInterface({ input: process.stdin })) { const [n, op, ...a] = JSON.parse(line); Promise.resolve().then(() => ops[op](...a)).then((ok) => ({ n, ok }), (err) => ({ n, code: err.code ?? String(err) })).then((x) => process.stdout.write(JSON.stringify(x) + '\\n')); }`;
  const node = [process.execPath, '--no-warnings', '--input-type=module', '-e', text]; const [cmd, ...args] = via ? [...via, ...node] : node;
  const child = spawn(cmd, args, { env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DESK_'))), stdio: ['pipe', 'pipe', 'pipe'] });
  t.after(() => { try { child.kill('SIGKILL'); } catch {} }); child.stdin.on('error', () => {});
  const waiting = new Map(); let n = 0; const d = { child, err: '' }; child.stderr.on('data', (x) => { d.err += x; });
  createInterface({ input: child.stdout }).on('line', (l) => { const a = JSON.parse(l); waiting.get(a.n)?.(a); waiting.delete(a.n); });
  d.end = new Promise((r) => child.on('exit', (status, signal) => { d.over = { status, signal, at: Date.now() }; for (const f of waiting.values()) f({ ended: d.over }); r(d.over); }));
  d.ask = (op, ...a) => new Promise((r) => { if (d.over) return r({ ended: d.over }); n += 1; waiting.set(n, r); child.stdin.write(JSON.stringify([n, op, ...a]) + '\n'); });
  d.start = async (name) => { const a = await d.ask('start', name); if (!a.ok) throw new Error(`the desk gave no link: ${JSON.stringify(a)} ${d.err.slice(-300)}`); return a.ok.id; };
  return d;
}
// Sends the signal and says how the desk ended and after how long; it is killed when it lives on for 6 s.
export async function signalled(d, sig, child = d.child) {
  const from = Date.now(); child.kill(sig); const over = await Promise.race([d.end, sleep(6000)]);
  return over ? { signal: over.signal, status: over.status, ms: over.at - from } : { signal: null, status: null, ms: Infinity };
}

// ---------------------------------------------------------------- the whole desk, src/server.mjs as it is started, over a made-up home
const freePort = () => new Promise((r) => { const n = createServer(); n.listen(0, '127.0.0.1', () => { const { port } = n.address(); n.close(() => r(port)); }); });
export function home90(e) { // the accounts folder of the box is the one of this home; no live sign-in, so nothing is ever asked of Anthropic
  const home = join(e.dir, 'home'); const deskHome = join(e.dir, 'desk'); const bin = join(e.dir, 'bin'); for (const d of [join(home, '.claude'), deskHome, bin]) mkdirSync(d, { recursive: true, mode: 0o700 });
  for (const n of ['tmux', 'git', 'docker', 'crontab', 'claude', 'systemd-run', 'script']) writeFileSync(join(bin, n), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const accounts = join(home, '.claude-accounts'); fs.cpSync(e.slots, accounts, { recursive: true }); fs.chmodSync(accounts, 0o700);
  return { home, deskHome, bin, accounts, hash: createHash('sha256').update(realpathSync(accounts)).digest('hex').slice(0, 16) };
}
export async function server90(t, e, h) {
  const example = JSON.parse(readFileSync(new URL('../config.example.json', import.meta.url), 'utf8')); const port = await freePort();
  const config = { ...example, host: '127.0.0.1', port, loginCommand: e.options.loginCommand, access: { enabled: false } }; delete config.public; writeFileSync(join(h.deskHome, 'config.json'), JSON.stringify(config));
  const env = { PATH: [h.bin, dirname(process.execPath), '/usr/bin', '/bin'].join(delimiter), HOME: h.home, TMPDIR: e.root, DESK_HOME: h.deskHome, DESK_PORT: String(port), LANG: 'C.UTF-8' };
  const child = spawn(process.execPath, ['--no-warnings', 'src/server.mjs'], { cwd: new URL('..', import.meta.url), env, stdio: ['ignore', 'pipe', 'pipe'] });
  const d = { child, said: '' }; for (const s of [child.stdout, child.stderr]) s.on('data', (x) => { d.said += x; });
  d.end = new Promise((r) => child.on('exit', (status, signal) => { d.over = { status, signal, at: Date.now() }; r(d.over); })); t.after(async () => { child.kill('SIGKILL'); await d.end; });
  const headers = { 'x-desk-user': 'owner', 'content-type': 'application/json' };
  d.get = (path) => fetch(`http://127.0.0.1:${port}${path}`, { headers }); d.post = async (path, body) => { const r = await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  const end = Date.now() + 60_000; for (;;) { if (d.over) throw new Error(`the desk stopped at its start: ${d.said.slice(-400)}`); try { if ((await d.get('/api/board')).ok) break; } catch { /* not yet */ } if (Date.now() > end) throw new Error('the desk does not answer'); await sleep(100); }
  return d;
}

// ---------------------------------------------------------------- what an ended desk left
export const ended = () => { const { pid } = spawnSync('true'); return { pid, start: '12345' }; }; // a pid that was given out and is over
export const ns = () => readlinkSync('/proc/self/ns/pid');
export const markOf = (e, more = {}) => ({ ...ended(), ns: ns(), home: e.home, ...more });
let count = 0;
// A folder as a desk leaves it, under e.root: a made-up sign-in, a folder with a file in it, and the mark. mark = object, text or null (none).
export function leftover(e, { mark = markOf(e), name = `desk-login-${`L${count += 1}`.padEnd(6, 'x')}`, mode = 0o700, root = e.root } = {}) {
  const dir = join(root, name); mkdirSync(dir); writeFileSync(join(dir, '.credentials.json'), '{"claudeAiOauth":{"accessToken":"tok-left"}}', { mode: 0o600 }); mkdirSync(join(dir, 'cache')); writeFileSync(join(dir, 'cache', 'x'), 'left@example.com');
  if (mark !== null) writeFileSync(join(dir, '.desk-mark'), typeof mark === 'string' ? mark : JSON.stringify(mark), { mode: 0o600 });
  fs.chmodSync(dir, mode); return dir;
}
export const picture = (dir) => JSON.stringify(readdirSync(dir).sort().map((n) => { const p = join(dir, n); const s = lstatSync(p); return [n, (s.mode & 0o7777).toString(8), s.isDirectory() ? picture(p) : s.isSymbolicLink() ? readlinkSync(p) : s.isFile() ? readFileSync(p, 'latin1') : 'other']; }));
export const link = (to, at) => { symlinkSync(to, at); return at; };
export { existsSync };
