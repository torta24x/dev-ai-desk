// Helper of HND-T1..T9 (T-0247): a made-up box for the handover engine. Everything lives in one temp folder; names, ids,
// tokens and addresses are invented. No real tmux, credentials file, session or crontab is touched.
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, '..');
export const CLI = join(ROOT, 'bin', 'handover.mjs');
export const uuid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
// Planted secrets, built from parts so that the secret scan of this repo stays clean.
export const PLANTED = {
  token: ['sk', 'ant', 'oat01', 'MadeUpTokenForHandoverTests0123456789abcdef'].join('-'),
  refresh: ['sk', 'ant', 'ort01', 'MadeUpRefreshForHandoverTests987654321fed'].join('-'),
  email: ['zebra.keeper', 'made-up-zoo.example'].join('@'),
  masked: ['z***', 'made-up-zoo.example'].join('@'),
  transcript: 'the purple giraffe counts seven quiet teapots',
  pane: 'an orange lighthouse hums behind the pantry',
};
export const nap = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(what, fn, ms = 20_000) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`waited ${ms} ms for: ${what}`); await nap(50); } }
export function tempDir(t, tag = 'hnd-') { const d = realpathSync(mkdtempSync(join(tmpdir(), tag))); t.after(() => rmSync(d, { recursive: true, force: true })); return d; }
export const walk = (dir) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap((e) => { const p = join(dir, e.name); return e.isDirectory() ? [p, ...walk(p)] : [p]; }) : []);
export const modeOf = (p) => (lstatSync(p).mode & 0o777).toString(8);
// path -> type, mode, bytes; what "nothing changed" is measured with.
export const picture = (dir, skip = () => false) => Object.fromEntries(walk(dir).filter((p) => !skip(p)).map((p) => {
  const s = lstatSync(p); return [relative(dir, p), `${s.isDirectory() ? 'd' : s.isFile() ? createHash('sha256').update(readFileSync(p)).digest('hex') : 'other'} ${s.mode.toString(8)}`];
}));

export function sessionRow(name, n, more = {}) {
  return { name, pane: `%${n}`, panePid: 5_000_000 + n, claudePid: 5_100_000 + n, procStart: String(7000 + n), sessionId: uuid(n), why: null, cwd: '/srv/x/work', args: [], model: null,
    branch: 'feature/made-up', sha: 'abc1234', ticket: null, status: 'idle', dialog: false, children: [], agents: [], workflows: [], crons: [], statusFile: null, transcript: { path: `/srv/x/t/${n}.jsonl`, bytes: 10 + n }, ...more };
}
export function snapshotOf(sessions, more = {}) {
  return { at: '2026-12-24T10:00:00.000Z', sessions, others: [{ name: 'keeper', command: 'sleep' }], strays: [], typers: [], proof: { held: false, holder: null, waiting: [] }, pushes: [], load: 1,
    versions: { tmux: '3.0a', claude: '2.1.329', clients: 1 }, notLooked: [], ...more };
}
export const PASS = [{ code: 'ok', level: 'PASS', words: 'fine', fix: 'nothing to do', about: 'tmux' }];
export const HCONF = { enabled: true, beatSec: 10, beatStaleSec: 60, loadMax: 18, parkLast: [], proofLock: null, typerFiles: [], sumRoots: [], historyMax: 50 };
export const ASK = { from: 'alpha', to: 'beta', flowAfter: 'advanced3', startedBy: 'owner', door: 'cli', dryRun: true };

// The parts openHandover() takes, all made up. over = replaced parts; snap / checks = what the look finds.
export function parts(dir, { snap = snapshotOf([sessionRow('one', 1)]), checks = PASS, over = {} } = {}) {
  const calls = []; const launches = []; const lines = []; // launches = calls of systemd-run; answer.launch = what it says
  const answer = { launch: { code: 0, stdout: '', stderr: '' } };
  const exec = async (cmd, args) => { calls.push([cmd, ...args]); if (cmd.endsWith('systemd-run')) { launches.push([cmd, ...args]); return answer.launch; } return { code: 0, stdout: '', stderr: '' }; };
  const runsDir = join(dir, 'runs'); const home = join(dir, 'home'); mkdirSync(join(home, '.claude'), { recursive: true });
  const live = { verified: true, email: PLANTED.email, masked: PLANTED.masked, plan: 'max', slot: 'alpha', checkedAt: '2026-12-24T10:00:00.000Z', problem: null, current: 'alpha' };
  const touched = [];
  const accounts = new Proxy({ list: () => [{ name: 'alpha', email: PLANTED.email, masked: PLANTED.masked }, { name: 'beta', email: PLANTED.email }], liveNow: async () => live, current: () => 'alpha' },
    { get: (o, k) => { if (typeof k === 'string' && k !== 'then') touched.push(k); return o[k]; } });
  const opts = { file: join(dir, 'desk.sqlite'), config: { ...HCONF, runsDir }, box: { exec, crontab: async () => '', home, claudeDir: join(home, '.claude'), procDir: join(dir, 'proc'), runsDir, now: Date.now, load: () => 1 },
    accounts, scan: async () => [], flowWord: () => 'advanced2', env: { HOME: home, PATH: '/made/up/bin:/usr/bin' }, sha: 'abc1234def',
    onLine: (l) => lines.push(l),
    snapshot: { take: async () => structuredClone(snap), checks: () => structuredClone(checks), manifest: async () => ({ files: {} }), page: (s) => `# ${s.name}\n` }, ...over };
  return { opts, calls, launches, answer, lines, touched, runsDir, home, file: opts.file };
}
export const engine = async (opts) => (await import('../src/handover.mjs')).openHandover(opts);
export const store = async (file, now = Date.now) => (await import('../src/handover-store.mjs')).openHandoverStore({ file, now });
export async function dryRun(t, dir, o) { const p = parts(dir, o); const e = await engine(p.opts); t.after(() => e.end()); const run = await e.begin(ASK); const view = await e.run(run.id); return { ...p, e, run, view, folder: view.run.dir }; }

// The environment of this shell without the places of a desk: a program that a test starts must never see the live desk's folder.
export const cleanEnv = (more = {}) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DESK_'))), ...more });
export function child(file, args, { env = cleanEnv(), cwd, kill = 60_000 } = {}) {
  const p = spawn(process.execPath, ['--no-warnings', file, ...args], { env, cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; let err = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
  const timer = setTimeout(() => p.kill('SIGKILL'), kill);
  return new Promise((r) => p.on('close', (code, signal) => { clearTimeout(timer); r({ code, signal, out, err, pid: p.pid }); }));
}

// ---------------------------------------------------------------- the made-up box for a real process: programs first in PATH
// tmux, ps, cat, readlink, crontab, claude, git and systemd-run are stand-ins that log each call to calls.log (JSON lines).
const SHIM = (log, world) => `#!${process.execPath}
import { appendFileSync, readFileSync, readlinkSync } from 'node:fs'; import { basename } from 'node:path';
const cmd = basename(process.argv[1]); const a = process.argv.slice(2);
appendFileSync(${JSON.stringify(log)}, JSON.stringify({ cmd, args: a, cwd: process.cwd() }) + '\\n');
const w = JSON.parse(readFileSync(${JSON.stringify(world)}, 'utf8')); const say = (s) => process.stdout.write(s);
if (cmd === 'tmux') {
  if (a[0] === '-V') say('tmux 3.0a\\n');
  else if (a[0] === 'list-clients') say('/dev/pts/9: one [120x40 xterm] (utf8)\\n');
  else if (a[0] === 'capture-pane') say(w.screen);
  else if (['list-panes', 'list-sessions', 'display-message'].includes(a[0])) {
    const f = a[a.indexOf('-F') + 1]; const rows = a[0] === 'list-sessions' ? w.panes : w.panes;
    for (const p of rows) say(f.replace(/#\\{(\\w+)\\}/g, (_, k) => p[k] ?? '0') + '\\n');
  }
} else if (cmd === 'ps') say(w.ps);
else if (cmd === 'crontab') say(w.crontab);
else if (cmd === 'claude') say('2.1.329 (Claude Code)\\n');
else if (cmd === 'cat' || cmd === 'readlink') { const f = a[a.length - 1]; try { say(cmd === 'cat' ? readFileSync(f, 'latin1') : readlinkSync(f) + '\\n'); } catch { process.exit(1); } }
else if (cmd === 'git') process.exit(1);
`;
// The session itself is a real harmless process (a script named claude that only waits), because the desk reads its /proc.
export function cliBox(t, { flags = [] } = {}) {
  const top = tempDir(t, 'hnd-cli-'); const home = join(top, 'home'); const deskHome = join(top, 'desk'); const bin = join(top, 'bin'); const runsDir = join(top, 'runs'); const work = join(top, 'work');
  for (const d of [home, deskHome, bin, work]) mkdirSync(d, { recursive: true });
  const log = join(top, 'calls.log'); const world = join(top, 'world.json'); writeFileSync(log, ''); writeFileSync(join(bin, 'package.json'), '{"type":"module"}');
  for (const n of ['tmux', 'ps', 'cat', 'readlink', 'crontab', 'claude', 'git', 'systemd-run']) { writeFileSync(join(bin, n), SHIM(log, world)); chmodSync(join(bin, n), 0o755); }
  const cl = join(home, '.claude'); const folder = join(cl, 'projects', work.replace(/[^A-Za-z0-9]/g, '-')); mkdirSync(join(cl, 'sessions'), { recursive: true }); mkdirSync(folder, { recursive: true });
  const slots = join(home, '.claude-accounts'); mkdirSync(slots, { recursive: true });
  const cred = JSON.stringify({ claudeAiOauth: { accessToken: PLANTED.token, refreshToken: PLANTED.refresh, expiresAt: 1000, subscriptionType: 'max' } }); // long expired: the desk never sends it
  writeFileSync(join(cl, '.credentials.json'), cred, { mode: 0o600 });
  for (const n of ['alpha', 'beta']) { writeFileSync(join(slots, `${n}.json`), cred.replace(PLANTED.token, n === 'alpha' ? PLANTED.token : `${PLANTED.token}2`), { mode: 0o600 }); writeFileSync(join(slots, `${n}.meta`), JSON.stringify({ email: PLANTED.email, ids: [`made-up-${n}`] }), { mode: 0o600 }); }
  writeFileSync(join(slots, '.current'), 'alpha\n');
  writeFileSync(join(home, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: PLANTED.email } }), { mode: 0o600 });
  const id = uuid(1);
  writeFileSync(join(folder, `${id}.jsonl`), [{ type: 'user', message: { role: 'user', content: PLANTED.transcript } }, { type: 'assistant', message: { role: 'assistant', model: 'claude-opus-made-up', content: [{ type: 'text', text: `${PLANTED.transcript} ${PLANTED.token} ${PLANTED.email}` }] } }].map((x) => JSON.stringify(x)).join('\n') + '\n');
  const own = join(top, 'own'); mkdirSync(own); const prog = join(own, 'claude'); writeFileSync(prog, `#!${process.execPath}\nsetTimeout(() => {}, 300000);\n`); chmodSync(prog, 0o755);
  const sleeper = spawn(prog, ['--resume', id, '--model', 'opus', ...flags], { cwd: work, stdio: 'ignore', env: { HOME: home, PATH: '/usr/bin:/bin' } }); t.after(() => sleeper.kill('SIGKILL')); const pid = sleeper.pid;
  const line = [process.execPath, prog, '--resume', id, '--model', 'opus', ...flags].join(' '); const start = readFileSync(`/proc/${pid}/stat`, 'latin1').split(') ').pop().split(' ')[19];
  const w = { screen: `${PLANTED.pane}\n${PLANTED.token}\n> \n`, crontab: `*/5 * * * * API=${PLANTED.token} MAIL=${PLANTED.email} tmux send-keys -t one '${PLANTED.transcript}' Enter\n`,
    panes: [{ pane_id: '%1', session_name: 'one', window_index: '0', pane_index: '0', pane_pid: '5000001', pane_current_command: 'claude', pane_in_mode: '0' }],
    ps: `5000001 1 Ss -bash\n${pid} 5000001 Sl+ ${line}\n` };
  writeFileSync(join(cl, 'sessions', `${pid}.json`), JSON.stringify({ pid, sessionId: id, cwd: work, status: 'idle', procStart: start }));
  const save = () => writeFileSync(world, JSON.stringify(w)); save();
  const conf = { users: ['owner'], owners: ['owner'], handover: { ...HCONF, runsDir, sumRoots: [], typerFiles: [], proofLock: join(top, 'none.lock') } };
  writeFileSync(join(deskHome, 'config.json'), JSON.stringify(conf));
  const env = { PATH: [bin, dirname(process.execPath), '/usr/bin', '/bin'].join(delimiter), HOME: home, DESK_HOME: deskHome, LANG: 'C.UTF-8', USER: 'owner' };
  return { top, home, deskHome, bin, runsDir, work, slots, world: w, save, env, pid, file: join(deskHome, 'desk.sqlite'),
    calls: () => readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)), cli: (...args) => child(CLI, args, { env, cwd: top }) };
}
export const START = ['start', '--from', 'alpha', '--to', 'beta', '--flow-after', 'advanced3'];
// tmux words that only read. Anything else would type, stop, start or change something.
export const TMUX_READS = new Set(['list-panes', 'list-sessions', 'list-clients', 'list-windows', 'display-message', 'capture-pane', 'show-options', 'has-session', '-V']);
export const tmuxWord = (args) => args.find((a, i) => !(a === '-L' || args[i - 1] === '-L'));
