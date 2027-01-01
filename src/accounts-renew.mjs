// 2027-01-01 (T-0431): keeping the saved Claude sign-in that is not live renewed: the config, the timing, the program and the timer.
// This file never opens a sign-in: the copy, the mark and the filing are in accounts.mjs. Off unless accounts.renew.enabled is true.
// The program is Claude Code itself, started once with a copy of the sign-in in a folder of its own; it renews that copy.
import { spawn as realSpawn } from 'node:child_process';
import { closeSync, constants as FS, existsSync, fstatSync, lstatSync, openSync, readFileSync, readdirSync, readlinkSync, realpathSync, statSync, writeSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { dayWords, daysLeftWords, endState } from '../public/accounts-ends.js';
import { parseStat } from './proc-stat.mjs';
import { DeskError } from './store.mjs';

export const RENEW_DEFAULTS = Object.freeze({ enabled: false, command: Object.freeze(['claude']), model: 'haiku', everyHours: 4, timeoutSec: 120, afterSwitchMin: 30, warnDays: 10, noticeFile: null, rereads: Object.freeze([]) });
const MIN = 60_000, HOUR = 60 * MIN, STRAY_WAIT_MIN = 3; // the default of handover.strayWaitMin
const TICK_MS = 60_000, TICK_BUSY_MS = 5_000;
const msOf = (v) => { const ms = typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(ms) ? ms : null; };

// A bad value stops the start of the desk. A renewal must be over before an open handover gives up waiting for it.
export function renewOf(config) {
  const block = config?.accounts?.renew, bad = (what) => { throw new DeskError('bad_config', `config key accounts.renew${what}`, 'Put the value right, or take the key out; docs/config.md has the list.'); };
  if (block === undefined) return RENEW_DEFAULTS;
  if (block === null || typeof block !== 'object' || Array.isArray(block)) bad(' must be an object');
  const odd = Object.keys(block).find((k) => !Object.hasOwn(RENEW_DEFAULTS, k)); if (odd) bad(` has a key that is not known: ${odd.slice(0, 40)}`);
  const c = { ...RENEW_DEFAULTS, ...block }, num = (v) => typeof v === 'number' && Number.isFinite(v), text = (v) => typeof v === 'string' && v.trim() !== '' && !v.includes('\0');
  if (typeof c.enabled !== 'boolean') bad('.enabled must be true or false');
  if (!Array.isArray(c.command) || !c.command.length || !c.command.every(text)) bad('.command must be a list of words: the program and its first arguments');
  if (typeof c.model !== 'string' || !/^[A-Za-z0-9][\w.:[\]-]{0,79}$/.test(c.model)) bad('.model must be the name of a model');
  for (const k of ['everyHours', 'timeoutSec']) if (!num(c[k]) || c[k] <= 0) bad(`.${k} must be a number over 0`);
  for (const k of ['afterSwitchMin', 'warnDays']) if (!num(c[k]) || c[k] < 0) bad(`.${k} must be a number, 0 or more`);
  if (c.noticeFile !== null && !text(c.noticeFile)) bad('.noticeFile must be a path or null');
  if (!Array.isArray(c.rereads) || !c.rereads.every(text)) bad('.rereads must be a list of versions');
  const wait = config.handover?.strayWaitMin ?? STRAY_WAIT_MIN; if (!(c.timeoutSec * 1000 < wait * MIN)) bad(`.timeoutSec must be less than handover.strayWaitMin (${wait} minutes)`);
  // The program gets an empty home, and a name that is looked up in PATH can be a small script that needs the real one. This refusal has a code of its
  // own: it does not stop the desk, which then runs with the renewal off.
  if (c.enabled && !isAbsolute(c.command[0])) throw new DeskError('renew_command', 'config key accounts.renew.command must begin with the absolute path of the Claude program; the renewal is off', 'docs/config.md says how to find that path. Then start the desk again.');
  return Object.freeze({ ...c, command: Object.freeze([...c.command]), rereads: Object.freeze([...c.rereads]) });
}

// What the page of the Claude module may say: the field -> the key of accounts.renew. The program, its time limit, the versions and the file of the notices are for the config file only.
export const PAGE_KEYS = Object.freeze({ renew: 'enabled', renewHours: 'everyHours', renewWarnDays: 'warnDays' });
// The config with those values of the page that the file does not give.
export function renewConfig(config, values = {}) {
  const file = config?.accounts?.renew; if (file !== undefined && (file === null || typeof file !== 'object' || Array.isArray(file))) return config;
  const more = Object.fromEntries(Object.entries(PAGE_KEYS).filter(([field, key]) => values?.[field] !== undefined && (file?.[key] ?? null) === null).map(([field, key]) => [key, values[field]]));
  return Object.keys(more).length ? { ...config, accounts: { ...config?.accounts, renew: { ...file, ...more } } } : config;
}
// The same as renewOf, but a program that cannot work only switches the renewal off, and is said.
export function renewOrOff(config, say = () => {}) { // say(what, fix)
  try { return renewOf(config); } catch (e) { if (e.code !== 'renew_command') throw e; say(e.message, e.reason); return renewOf({ ...config, accounts: { ...config.accounts, renew: { ...config.accounts.renew, enabled: false } } }); }
}

// The file that gets one line for each finding. A line in a sign-in would end that sign-in, so the file may lie in none of `dirs` (the folders of the
// sign-ins), may be no link and no second name of another file, and must be a plain file or not there yet. Looked at again at each line.
// -> { bad: null or the words, write(line) }
export function openNotice({ file, home, dirs = [] }) {
  const path = resolve(file.replace(/^~(?=\/)/, home)), real = (p) => { try { return realpathSync(p); } catch { return resolve(p); } };
  const why = () => {
    const up = real(dirname(path)); if (dirs.some((d) => [up, join(up, basename(path))].some((p) => p === real(d) || p.startsWith(`${real(d)}/`)))) return 'lies in a folder of the sign-ins';
    let st; try { st = lstatSync(path); } catch (e) { return e.code === 'ENOENT' ? (existsSync(up) ? null : 'has no folder') : 'cannot be read'; }
    return st.isSymbolicLink() ? 'is a link' : !st.isFile() ? 'is no plain file' : st.nlink > 1 ? 'is a second name of another file' : null;
  };
  const say = (w) => (w ? `config key accounts.renew.noticeFile: the file ${w}, so no notice is written` : null);
  return { bad: say(why()), write(line) {
    const no = why(); if (no) throw new DeskError('bad_notice', say(no)); const fd = openSync(path, FS.O_WRONLY | FS.O_APPEND | FS.O_CREAT | FS.O_NOFOLLOW | FS.O_NONBLOCK, 0o600);
    try { const st = fstatSync(fd); if (!st.isFile() || st.nlink > 1) throw new DeskError('bad_notice', say('is no plain file')); writeSync(fd, `${line}\n`); } finally { closeSync(fd); }
  } };
}

// No tool, no setting, no server and no saved conversation: one short answer, for which Claude Code needs a sign-in that works.
export const argvOf = (cfg) => [...cfg.command, '-p', '--safe-mode', '--tools', '', '--strict-mcp-config', '--no-session-persistence', '--model', cfg.model, 'Reply OK'];
// A list of what the program may see, never the environment of the desk: a key in there would be used in place of the sign-in.
export const envOf = (env, workDir) => ({ PATH: env.PATH, LANG: 'C.UTF-8', ...(env.TMPDIR ? { TMPDIR: env.TMPDIR } : {}), HOME: workDir, CLAUDE_CONFIG_DIR: workDir, DISABLE_AUTOUPDATER: '1' });
export const backoffMin = (fails) => (fails <= 1 ? 15 : fails === 2 ? 30 : 60);

// Is it time? row = one of accounts.list(). nextAt = when it can be due, or null when only a person can change that.
export function dueOf({ now, row, cfg }) {
  const r = row?.renew ?? {}, no = (why, nextAt = null) => ({ due: false, why, nextAt: nextAt === null ? null : new Date(nextAt).toISOString() });
  if (cfg?.enabled !== true) return no('off'); if (!row || row.signedIn === false) return no('no_account'); if (r.state === 'stopped' || r.stopped) return no('stopped');
  const end = msOf(row.signInEndsAt), access = msOf(row.accessEndsAt), last = msOf(r.lastOkAt), left = msOf(r.leftLiveAt); if (end !== null && end <= now) return no('ended');
  const next = msOf(r.nextAt), rest = left === null ? null : left + cfg.afterSwitchMin * MIN;
  if (rest !== null && now < rest) return no('rest', Math.max(rest, next ?? 0)); if (next !== null && now < next) return no(r.state === 'rest' ? 'rest' : 'not_due', next);
  // Ended since the last renewal. One that was over at once (a clock that is wrong) waits its hours, so the program is never started each minute.
  const over = access !== null && access > (last ?? -Infinity) ? access : Infinity, hours = last === null ? now : last + cfg.everyHours * HOUR;
  if (now < hours && now < over) return no('not_due', Math.min(hours, over));
  return { due: true, why: 'due', nextAt: new Date(now).toISOString() };
}

// Detached, with a session of its own: a stop of the desk, or Ctrl-C in its window, never ends it between the answer of Anthropic and its file.
// What it prints goes nowhere. pid null = it could not be started.
export function startProgram({ cfg, workDir, env = process.env, spawn = realSpawn, onExit = null }) { // onExit({ code, signal }) while this desk lives
  const [cmd, ...args] = argvOf(cfg); const child = spawn(cmd, args, { detached: true, stdio: 'ignore', cwd: join(workDir, 'cwd'), env: envOf(env, workDir) });
  child.on?.('error', () => {}); if (onExit) child.on?.('exit', (code, signal) => onExit({ code, signal })); child.unref?.(); return { pid: child.pid ?? null };
}

// The installed program as a file, and its version: from the package beside it, else from the name of the file (.../versions/<version>). Nothing is started for it.
function installed(command) {
  try {
    const file = realpathSync(command), { dev, ino } = statSync(file); let version = /^\d+\.\d+\.\d+\S*$/.exec(basename(file))?.[0] ?? null;
    for (let dir = dirname(file), i = 0; i < 3 && !version; i += 1, dir = dirname(dir)) try { const p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')); if (p.name === '@anthropic-ai/claude-code') version = p.version; } catch { /* one folder up */ }
    return { dev, ino, version };
  } catch { return null; }
}
// A session of a version that is known to read the live file again (accounts.renew.rereads) holds no old sign-in, however long it runs. Only when all of
// this is certain: the same file as the installed program, a listed version, no folder and no token of its own in its environment, not stopped.
// Of the environment only names are looked at, and one folder is compared. An error = old.
function rereads(pid, { proc, state, now, cfg, liveDir }) {
  try {
    if (!now?.version || !cfg.rereads.includes(now.version) || !liveDir || /^t$/i.test(state)) return false;
    const exe = statSync(join(proc, String(pid), 'exe')); if (exe.dev !== now.dev || exe.ino !== now.ino) return false;
    const real = (p) => { try { return realpathSync(p); } catch { return resolve(p); } }, vars = readFileSync(join(proc, String(pid), 'environ'), 'utf8').split('\0'); if (!vars.some((v) => v.includes('='))) return false;
    return vars.every((v) => !v.startsWith('CLAUDE_CODE_OAUTH_TOKEN') && (!v.startsWith('CLAUDE_CONFIG_DIR=') || real(v.slice('CLAUDE_CONFIG_DIR='.length)) === real(liveDir)));
  } catch { return false; }
}

// How many Claude programs run that were started before sinceMs? One of them may still hold, and renew, the sign-in that left live then. null = cannot tell.
export const oldClaudesOf = ({ box, cfg = RENEW_DEFAULTS, liveDir = null }) => async (sinceMs, notPids = []) => {
  const { processes } = await import('./handover-keys.mjs'); const all = await processes(box); if (!all) return null;
  const proc = box.procDir ?? '/proc'; let boot; try { boot = Number(/^btime (\d+)$/m.exec(readFileSync(join(proc, 'stat'), 'utf8'))[1]) * 1000; } catch { return null; }
  const file = cfg.rereads?.length ? installed(cfg.command[0]) : null;
  let n = 0; for (const p of all.values()) {
    if (p.kind !== 'claude' || notPids.includes(p.pid)) continue;
    let st; try { st = parseStat(readFileSync(join(proc, String(p.pid), 'stat'), 'utf8')); } catch (e) { if (['ENOENT', 'ESRCH'].includes(e.code)) continue; return null; }
    if (!st) return null; if (boot + Number(st.start) * 10 < sinceMs && !rereads(p.pid, { proc, state: st.state, now: file, cfg, liveDir })) n += 1; // the start stands in hundredths of a second since the boot
  }
  return n;
};

// Every desk of this user that runs with this home: [{ pid, ports }]. An older one does not know the mark of a renewal, so its Use button could put a used-up
// copy live. self = a pid that is not meant. No path in the answer.
export function otherDesks({ home, self = null, proc = '/proc' }) {
  const text = (pid, f) => { try { return readFileSync(join(proc, String(pid), f), 'utf8'); } catch { return ''; } }, real = (p) => { try { return realpathSync(p); } catch { return resolve(p); } }, out = [];
  let pids; try { pids = readdirSync(proc).filter((n) => /^\d+$/.test(n)).map(Number); } catch { return []; }
  for (const pid of pids) {
    if (pid === self) continue; const words = text(pid, 'cmdline').split('\0'); if (!/^node/.test(basename(words[0]))) continue;
    const script = words.slice(1).find((w) => /(?:^|\/)src\/server\.mjs$/.test(w)); if (!script) continue;
    try { if (!existsSync(join(dirname(resolve(readlinkSync(join(proc, String(pid), 'cwd')), script)), 'accounts.mjs'))) continue; } catch { continue; } // the server of another program
    const own = text(pid, 'environ').split('\0').find((v) => v.startsWith('HOME='))?.slice(5); if (!own || real(own) !== real(home)) continue;
    const socks = new Set(); try { for (const f of readdirSync(join(proc, String(pid), 'fd'))) try { const m = /^socket:\[(\d+)\]$/.exec(readlinkSync(join(proc, String(pid), 'fd', f))); if (m) socks.add(m[1]); } catch { /* closed meanwhile */ } } catch { /* it has ended */ }
    const ports = new Set(['net/tcp', 'net/tcp6'].flatMap((f) => text(pid, f).split('\n').slice(1).map((l) => l.trim().split(/\s+/)).filter((c) => c[3] === '0A' && socks.has(c[9])).map((c) => parseInt(c[1].split(':').at(-1), 16))));
    out.push({ pid, ports: [...ports].sort((a, b) => a - b) });
  }
  return out;
}

// The timer of the desk: files what has ended, then starts one renewal at most. It is the only caller of startRenewal beside the script.
export function openRenewer({ accounts, cfg, log = () => {}, notice = () => {}, now = Date.now, every = setInterval }) {
  let timer = null, period = 0, turn = 0, going = null, ended = false; const tried = new Map(), told = new Set(), lastSaid = new Map();
  const on = () => cfg?.enabled === true;
  function set(ms) {
    if (period === ms) return; if (timer !== null) clearInterval(timer); period = ms; const mine = turn += 1;
    timer = every(() => { if (mine === turn) return tick(); }, ms); timer?.unref?.();
  }
  const say = (r) => { const again = r.code === 'disk' && lastSaid.get(r.name) === 'disk'; lastSaid.set(r.name, r.code); if (!again) log(`renew ${r.name} ${r.code} ${r.seconds}s`); }; // a disk that stays full is said once
  // One line for each finding. The accounts keep what was told, so a new start of the desk does not say it again.
  async function tell(row) {
    const end = row.signInEndsAt ?? null, { code, daysLeft } = endState(row, now(), cfg.warnDays), out = [], page = `press Sign in again on the row of ${row.name} on the Accounts page`;
    if (code === 'soon') out.push(['ends', `The Claude sign-in of ${row.name} ends ${dayWords(end)}, ${daysLeftWords(daysLeft)}: ${page}.`]);
    if (row.renew?.state === 'stopped' && row.renew.reason === 'failed') out.push(['failed', `The saved Claude sign-in of ${row.name} could not be renewed 3 times: ${page}.`]);
    if (row.renew?.state === 'stopped' && row.renew.reason === 'refused') out.push(['refused', `The saved Claude sign-in of ${row.name} was refused by Anthropic: ${page}.`]);
    if (row.renew?.state === 'stopped' && row.renew.reason === 'other_account') out.push(['other_account', `The saved Claude sign-in of ${row.name} belongs to another account: ${page}.`]);
    for (const [what, line] of out) { const key = `${row.name} ${what} ${end ?? '-'}`; if (told.has(key)) continue; if (accounts.tellOnce && !await accounts.tellOnce(row.name, key)) { told.add(key); continue; } told.add(key); notice(line); }
  }
  async function round() {
    for (const r of await accounts.settleRenewals()) say(r);
    if (!on()) { if (period && !accounts.renewals().length) stop(); return; } // off: only what was left is filed
    const rows = accounts.list().filter((a) => !a.name.startsWith('before-desk-'));
    for (const row of rows) try { await tell(row); } catch { /* the next tick tells it */ }
    if (!ended && !accounts.renewals().length) { // the one that waited longest, so that a name which cannot start never holds up another
      const due = rows.filter((a) => !a.active && dueOf({ now: now(), row: a, cfg }).due).sort((a, b) => (tried.get(a.name) ?? 0) - (tried.get(b.name) ?? 0))[0];
      if (due) { tried.set(due.name, tried.size ? Math.max(...tried.values()) + 1 : 1); await accounts.startRenewal(due.name); }
    }
    if (period) set(accounts.renewals().length ? TICK_BUSY_MS : TICK_MS);
  }
  function tick() { if (ended) return Promise.resolve(); going ??= round().catch(() => {}).finally(() => { going = null; }); return going; } // never two at once; an error of the disk is met again at the next tick
  function stop() { if (timer !== null) clearInterval(timer); timer = null; period = 0; turn += 1; }
  // close: no tick any more, and the one that is on has ended. Off, and nothing left behind: no timer at all.
  return { tick, stop, close: async () => { ended = true; stop(); await going; }, start() { const left = accounts.renewals().length > 0; if (!period && (on() || left)) set(left ? TICK_BUSY_MS : TICK_MS); } };
}
