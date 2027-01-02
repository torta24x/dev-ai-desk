// Account handover (T-0247): the only place of the handover that presses a key in a pane. Two hands: a Claude that has to
// leave, and the bare shell it leaves behind. Prompts to a Claude go through chat-pane.mjs, not through here.
// - A key into a pane in copy mode ends the whole tmux 3.0a server when no client is attached: guard() stands before every key.
// - /exit goes only into the empty box of an idle Claude. A draft is a named stop; no key here ever clears a box.
// - In the exit menu only the line "Exit and stop tasks" is picked, by the digit read from that line, once.
// - Anything else is left as it is and gets a code. No screen text leaves this file. Nothing here sends a signal.
// - With no tmux client attached no key is sent at all.
// - What a run typed before it was killed is finished with one Enter, only when its journal says it typed there and the screen
//   shows exactly that text and nothing else (ruling of 2026-12-25). One letter more or less = not ours, left as it is.
// Loops count their looks, so a clock that stands still cannot hold them.
import { linkSync, mkdirSync, readFileSync, readlinkSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { basename, join } from 'node:path';
import { openChatPane, readScreen } from './chat-pane.mjs';
import { parseStat, wrapped } from './proc-stat.mjs';
import { ASKING } from './sessions.mjs';

const PANE = /^%\d+$/, TMUX_KEY = /^[^|]+:@\d+\.(%\d+)$/, SHELLS = ['bash', 'zsh', 'sh', 'dash', 'fish'], CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const INFO = '#{pane_dead}|#{pane_in_mode}|#{pane_input_off}|#{pane_pid}|#{pane_current_command}|#{session_name}:#{window_id}.#{pane_id}';
const MENU = /Enter to (?:confirm|select)|Esc to exit/i, SCREEN_LINES = 15; // the same words as chat-pane.mjs
const STOP_LINE = 'Exit and stop tasks', HEADING = /^\s*Background work is running\s*$/, FOOTER = /^\s*Enter to confirm\b/, OPTION = /^\s*(?:[❯›]\s*)?(\d)\.\s+(.+?)\s*$/;
export const HELPER = /^\s{0,2}\S\s+Waiting for \d+ background agents? to finish\s*$/; // the turn is over, only helpers run; the session file says busy then
const OWN_GAP_MS = 2000; // between two looks at text of our own, so that a person who is typing is seen
const LOCK_STALE_MS = 60_000, LOCK_USE_MS = 40_000, TYPED_LOOKS = 40, TYPED_LOOK_MS = 125, LINE_MAX = 2000; // the lock times of chat-pane.mjs
// The shipped patterns of config.prompt.inputLine and config.chat.inputFrame, and a prompt with its one sign at the end.
const DEFAULTS = { exitWaitSec: 60, exitPollMs: 500, settleMs: 400, inputLine: '^\\s*[\\u2502|]?\\s*[>\\u276f]\\s?(.*?)\\s*[\\u2502|]?\\s*$',
  inputFrame: '^\\s*[\\u256d\\u2570]?\\u2500{10,}[\\u256e\\u256f]?\\s*$', shellPrompt: '^[^$#%\\u276f]*[$#%\\u276f]\\s*$' };
const CHAT = { draft: 'pane_draft', busy: 'pane_busy', waiting: 'pane_question', copy_mode: 'pane_copy_mode', not_running: 'pane_no_claude' };

const flat = (s) => s.replace(/\s/g, '');
// Claude lists its helpers under the box, one row each. A long list would hide the box from chat-pane, and each row has a clock and a count of
// tokens that go on while nothing happens: two looks at the same screen would differ. So all three readers of a chat leave these rows out.
export const bare = (l) => l.replace(/\x1b\[[0-9;]*m/g, '');
export function withoutHelperList(raw, frame) {
  const lines = raw.split('\n'), plain = lines.map(bare), end = plain.findLastIndex((l) => frame.test(l));
  return lines.filter((_, i) => end < 0 || i <= end || !/^\s*(?:\u25ef\s|\u25cf\s+main\s*$)/.test(plain[i])).join('\n');
}
// ---------------------------------------------------------------- the one list of processes
const RUNTIME = /^(?:node|bun|bunx|deno)$/, SCRIPT = /(?:^|\/)claude$|\/claude-code\/(?:.*\/)?cli\.[cm]?js$/;
const VALUE = /^(?:-r|--require|--import|--loader|--experimental-loader|--env-file|-C|--conditions|--title|--preload|--cwd|--config)$/;
const EXE = /(?:^|\/)claude(?:\.exe)?$|\/claude\/versions\/[^/]+$|\/ccd-cli\/\d[^/]*(?:\/.+)?$/, TOOL = /^(?:ugrep|grep|rg|bfs|find)$/; // Claude runs its own file as these search tools
const ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, UUID = new RegExp(`^${ID.source}$`, 'i');
const WORD = /(?:^|[\s"'`=;&|(])(?:[\w.~$@{}+-]*\/)*claude(?=$|[\s"'`;&|)])/g, AGAIN = /(?:^|\s)(?:--resume|--continue|-[rc])(?=$|[\s=;"'`])/;
const FIRST = /(?:^|[;&|({]|\b(?:exec|do|then|eval|env))\s*["'`]?\s*(?:\w+=\S*\s+)*$/; // a command begins here
// The script behind node or bun: the first word that is no flag of theirs.
function script(t) { let i = 1; while (t[i] === 'run' || t[i]?.startsWith('-')) i += VALUE.test(t[i]) ? 2 : 1; return t[i] ?? ''; }
// 2027-01-02: Chrome starts Claude's own file with this one word as a bridge to its extension. It holds no conversation.
const isBridge = (t) => t[1] === '--chrome-native-host' || (RUNTIME.test(basename(t[0] ?? '')) && t[2] === '--chrome-native-host');
export const isClaude = (t, exe = null) => {
  if (isBridge(t)) return false;
  const name = basename(t[0] ?? ''), file = exe?.replace(/ \(deleted\)$/, '') ?? '';
  if (/^claude(?:\.exe)?$/.test(name) || /\/ccd-cli\/\d[^/]*$/.test(t[0] ?? '') || (EXE.test(file) && !TOOL.test(name))) return true;
  return (RUNTIME.test(name) || RUNTIME.test(basename(file))) && SCRIPT.test(script(t));
};
// A shell: { asks } = it waits for a person; else text = what it was told to run: a line, or a script with its words.
function shellOf(t) {
  if (!SHELLS.includes(basename(t[0] ?? '').replace(/^-/, ''))) return null;
  for (let i = 1; i < t.length; i++) {
    if (/^(?:--rcfile|--init-file|[-+][oO])$/.test(t[i])) { i++; continue; }
    if (/^-[a-zA-Z]*c[a-zA-Z]*$/.test(t[i])) return { text: t.slice(i + 1).join(' ') };
    if (!/^[-+]/.test(t[i])) return { text: t.slice(i).join(' ') };
  }
  return { asks: true };
}
function aboutToStart(t) {
  const sh = shellOf(t); if (!sh || sh.asks) return false;
  return [...sh.text.matchAll(WORD)].some((m) => {
    const word = m[0].replace(/^[\s"'`=;&|(]/, ''), at = m.index + m[0].length - word.length;
    return sh.text.search(ID) >= 0 || AGAIN.test(sh.text.slice(at + word.length)) || FIRST.test(sh.text.slice(0, at));
  });
}
function conversation(t, kind) {
  const flags = t.map((x, i) => ({ x, next: t[i + 1] ?? '' })), ids = new Set(); let open = false;
  for (const { x, next } of flags) {
    const m = /^(--resume|--session-id)=(.*)$/.exec(x), id = m ? m[2] : /^(?:--resume|-r|--session-id)$/.test(x) ? next : null;
    if (UUID.test(id ?? '')) ids.add(id.toLowerCase()); else if (/^(?:--continue|-c)$/.test(x) || /^(?:--resume(?:=.*)?|-r)$/.test(x)) open = true;
  }
  if (kind === 'claude') return { ids: [...ids], open, fork: t.includes('--fork-session') };
  const line = t.join(' '), all = [...new Set((line.match(ID) ?? []).map((x) => x.toLowerCase()))];
  const again = [...line.matchAll(WORD)].some((m) => { const rest = line.slice(m.index + m[0].length); return AGAIN.test(rest) && rest.search(ID) < 0; });
  return { ids: all, open: again, fork: line.includes('--fork-session') };
}
const linkOf = (procDir, pid, name) => { try { return readlinkSync(join(procDir, String(pid), name)); } catch { return null; } };
export const folderOf = (procDir, pid) => linkOf(procDir, pid, 'cwd');

// "claude auth login", which waits for its code. It counts as a Claude all the same: it can write a sign-in.
export const isSignIn = (t = []) => { const i = t.indexOf('auth'); return i > 0 && t[i + 1] === 'login'; };

// Every process as ps shows it, or null when it cannot be read. A dead one that waits for its parent is no process any more.
// kind: 'claude' = a Claude now; 'about' = a shell or script that is about to become one. Shape: build note SEAMS-C of T-0247.
export async function processes(box) {
  let r; try { r = await box.exec('ps', ['-eo', 'pid=,ppid=,stat=,args=']); } catch { return null; }
  if (r?.code !== 0) return null; const all = new Map();
  for (const l of String(r.stdout ?? '').split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(l); if (!m || /^[ZX]/.test(m[3])) continue;
    const args = m[4].trim(), tokens = args.split(/\s+/), pid = Number(m[1]);
    const kind = isClaude(tokens, linkOf(box.procDir, pid, 'exe')) ? 'claude' : aboutToStart(tokens) ? 'about' : null;
    all.set(pid, { pid, ppid: Number(m[2]), stopped: /^t/i.test(m[3]), tokens, args, kind, ...(kind ? conversation(tokens, kind) : { ids: [], open: false, fork: false }) });
  }
  // Below a shell line that has done its part runs the Claude itself, the shell that came after it, or the next line of the kind.
  const past = new Set();
  for (const p of all.values()) if (p.kind || shellOf(p.tokens)?.asks) for (let up = all.get(p.ppid); up && !past.has(up.pid); up = all.get(up.ppid)) past.add(up.pid);
  for (const pid of past) if (all.get(pid).kind === 'about') Object.assign(all.get(pid), { kind: null, ids: [], open: false, fork: false });
  return all.size ? all : null;
}

// /proc/<pid>/stat: false = there is no such process, null = it could not be read.
export function readStat(procDir, pid) {
  if (!Number.isInteger(pid) || pid < 1) return null;
  try {
    return parseStat(readFileSync(join(procDir, String(pid), 'stat'), 'utf8'));
  } catch (e) {
    if (e.code === 'ESRCH') return false; if (e.code !== 'ENOENT') return null;
    try { return statSync(procDir).isDirectory() ? false : null; } catch { return null; }
  }
}
// Is that process, with that start time, still there? null = cannot tell.
export function lives(procDir, pid, start) {
  const st = readStat(procDir, pid); if (!st) return st;
  return start == null ? null : st.start === String(start);
}

// tmux names a pane by the leader of the group that holds the terminal. A Claude started by "sh -c ..." is not that leader: the pane
// is then called "sh". Δ 2027-01-01: that is fine when only its own shells share the group (wrapped); anything else there is not known, so no key goes in.
export function windowShape(procDir, claudePid) {
  const st = readStat(procDir, claudePid); return st && st.tpgid > 0 && st.pgrp > 0 && st.pgrp !== claudePid && !wrapped(claudePid, (pid) => readStat(procDir, pid)) ? 'window_shape' : null;
}

// The lock file of chat-pane.mjs (same folder, name and rules; it does not export it): the desk chat and this never type at once.
function takeLock(dir, pane) {
  const file = join(dir, `pane-${pane.slice(1)}.lock`), token = `${process.pid} ${randomBytes(8).toString('hex')}\n`, at = Date.now();
  const create = () => { try { writeFileSync(file, token, { flag: 'wx', mode: 0o600 }); return true; } catch { return false; } };
  const read = () => { try { return readFileSync(file, 'utf8'); } catch { return null; } };
  try { mkdirSync(dir, { recursive: true, mode: 0o700 }); } catch { return null; }
  if (!create()) {
    let old; try { if (Date.now() - statSync(file).mtimeMs < LOCK_STALE_MS) return null; old = read(); } catch { return null; }
    const aside = `${file}.${token.slice(-9, -1)}`; let moved = null; // moved aside, then looked at: it may be a new one of somebody else
    try { renameSync(file, aside); } catch { return null; }
    try { moved = readFileSync(aside, 'utf8'); if (moved !== old) linkSync(aside, file); } catch { /* the other one's own check stops it */ }
    try { unlinkSync(aside); } catch { /* nothing to remove */ }
    if (moved !== old || !create()) return null;
  }
  return { held: () => Date.now() - at < LOCK_USE_MS && read() === token, free: () => { if (read() === token) try { unlinkSync(file); } catch { /* gone */ } } };
}

// The exit menu, when it is the last thing on the screen: { digit } of the one line to pick, or null. helpers = how many it names;
// null = it names something else too.
function exitMenu(lines) {
  const shown = lines.filter((l) => l.trim()); let i = shown.length - 1; if (!FOOTER.test(shown[i] ?? '')) return null;
  const options = []; for (i--; i >= 0 && OPTION.test(shown[i]); i--) options.unshift(OPTION.exec(shown[i]));
  const hits = options.filter((o) => o[2] === STOP_LINE);
  const head = shown.slice(0, i + 1).findLastIndex((l) => HEADING.test(l)), work = shown.slice(head + 1, i + 1).filter((l) => /^\s*\S.*? · /.test(l));
  if (head < 0 || hits.length !== 1 || !options.every((o, k) => Number(o[1]) === k + 1)) return null;
  return { digit: hits[0][1], helpers: work.length && work.every((l) => /^\s*subagent · /.test(l)) ? work.length : null };
}

export function openKeys({ box, config = {}, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const c = { ...DEFAULTS, lockDir: join(box.home, '.cache/dev-desk/chat-locks'), ...Object.fromEntries(Object.entries(config).filter(([, v]) => v != null)) };
  const lineRe = new RegExp(c.inputLine), frameRe = new RegExp(c.inputFrame), promptRe = new RegExp(c.shellPrompt);
  const tmux = async (...a) => { try { return (await box.exec('tmux', a)) ?? { code: 1 }; } catch { return { code: 1 }; } };
  const stat = (pid) => readStat(box.procDir, pid) || null;
  const readSession = (pid) => { try { return JSON.parse(readFileSync(join(box.claudeDir, 'sessions', `${Number(pid)}.json`), 'utf8')); } catch { return null; } };
  const resting = new Set(); // pids whose file says busy for a helper only; filled for the length of one check
  const readChat = (pid) => { const f = readSession(pid); return f?.status === 'busy' && resting.has(pid) ? { ...f, status: 'shell' } : f; };
  const seen = async (cmd, args, ...more) => { const r = await box.exec(cmd, args, ...more); return args[0] === 'capture-pane' && r?.code === 0 ? { ...r, stdout: withoutHelperList(String(r.stdout ?? ''), frameRe) } : r; };
  const chat = openChatPane({ exec: seen, inputLine: c.inputLine, inputFrame: c.inputFrame, lockDir: c.lockDir, settleMs: c.settleMs, sleep, readStat: stat, readSession: readChat });
  const exitLooks = Math.max(1, Math.ceil((c.exitWaitSec * 1000) / Math.max(1, c.exitPollMs)));
  const press = async (pane, ...keys) => (await tmux('send-keys', '-t', pane, ...keys)).code === 0;

  async function info(row) {
    if (!PANE.test(row.pane ?? '')) return { code: 'pane_other' };
    const clients = await tmux('list-clients', '-F', '#{client_tty}'), none = clients.code !== 0 || !String(clients.stdout ?? '').trim();
    const r = await tmux('display-message', '-p', '-t', row.pane, INFO); // the last question before a key
    const [dead, mode, off, pid, command, where, more] = r.code === 0 ? String(r.stdout).trim().split('|') : [];
    if (more !== undefined || dead !== '0' || off !== '0' || !where?.endsWith(`.${row.pane}`) || !Number(pid)) return { code: 'pane_other' };
    if (row.panePid != null && row.panePid !== Number(pid)) return { code: 'pane_other' }; // another tmux server gives the same names again
    return { code: mode !== '0' ? 'pane_copy_mode' : none ? 'no_client' : null, mode: mode !== '0', panePid: Number(pid), command, where };
  }
  async function locked(pane, fn, stop) {
    const lock = PANE.test(pane ?? '') ? takeLock(c.lockDir, pane) : null; if (!lock) return stop(PANE.test(pane ?? '') ? 'pane_locked' : 'pane_other');
    try { return await fn(lock); } finally { lock.free(); }
  }

  // ---------------------------------------------------------------- a bare shell
  function shell(arg) {
    const row = typeof arg === 'string' ? { pane: arg } : { pane: arg?.pane, panePid: arg?.panePid };
    // The shell that holds the terminal: the first program of the pane, or, when that one only runs a line (sh -c), the shell below it
    // that waits for a person. No Claude hangs below the pane (one stopped with Ctrl-Z would), and none is about to start there.
    async function guard() {
      const all = await processes(box), i = await info(row); if (!i.panePid) return i;
      const st = stat(i.panePid), front = i.command || null;
      const fail = (code) => ({ ...i, front, code: i.code ?? code });
      if (!all || !st) return fail('pane_screen');
      if (all.get(i.panePid)?.kind === 'claude') return fail('root_claude');
      const below = new Set([i.panePid]); for (const pid of below) for (const p of all.values()) if (p.ppid === pid) below.add(p.pid);
      if ([...below].some((pid) => all.get(pid)?.kind)) return fail('shell_has_claude');
      const own = st.pgrp > 0 && st.pgrp === st.tpgid; if (!SHELLS.includes(i.command) || !(own || behind(all, i.panePid, st.tpgid))) return fail('shell_not_front');
      return { ...i, front };
    }
    function behind(all, first, pid) {
      const f = stat(pid); if (!f || f.pgrp !== pid || f.tpgid !== pid || !shellOf(all.get(pid)?.tokens ?? [])?.asks) return false;
      for (let up = all.get(all.get(pid).ppid), k = 0; up && k < 6; up = all.get(up.ppid), k++) {
        const sh = shellOf(up.tokens); if (!sh || sh.asks) return false; if (up.pid === first) return true;
      }
      return false;
    }
    // last = one more question of the caller, asked right before Enter: null = go on, or a code.
    const asked = async (last) => { if (!last) return null; try { return (await last()) ?? null; } catch { return 'start_unknown'; } };
    // The last line of the screen, a wrapped one as one line.
    async function lastLine() {
      const r = await tmux('capture-pane', '-p', '-J', '-t', row.pane); if (r.code !== 0) return null;
      return String(r.stdout ?? '').split('\n').findLast((l) => l.trim()) ?? '';
    }
    async function see() {
      const line = await lastLine(), g = await guard(), empty = line !== null && promptRe.test(line); // the guard last: it is the newest word
      return { front: g.front ?? null, empty, mode: Boolean(g.mode), code: g.code ?? (line === null ? 'pane_screen' : empty ? null : 'shell_not_empty'), line };
    }
    const look = async () => { const { line: _line, ...v } = await see(); return v; };
    async function type(text, { last = null } = {}) {
      const stop = (code) => ({ sent: false, code });
      // tmux reads a ";" at the end as the end of its own command; a control character is a key.
      if (typeof text !== 'string' || !text.trim() || text.length > LINE_MAX || CONTROL.test(text) || /^-|;$/.test(text)) return stop('line_refused');
      return locked(row.pane, async (lock) => {
        const ready = async () => { const g = await guard(); return !lock.held() ? 'pane_locked' : g.code; };
        const a = await see(); if (a.code) return stop(a.code); const early = await asked(last); if (early) return stop(early);
        if (!(await press(row.pane, 'C-u'))) return stop('key_failed'); // the line looks empty; this takes away what cannot be seen
        await sleep(c.settleMs); const b = await see(); if (b.code) return stop(b.code);
        if (!lock.held()) return stop('pane_locked');
        if (!(await press(row.pane, '-l', text))) return stop('key_failed');
        const want = flat(b.line + text); let there = false;
        for (let i = 0; i < TYPED_LOOKS && !there; i++) { there = flat((await lastLine()) ?? '') === want; if (!there) await sleep(TYPED_LOOK_MS); }
        const late = await asked(last), no = await ready(); if (late || no || !there) return stop(late ?? no ?? 'pane_box_changed');
        return (await press(row.pane, 'Enter')) ? { sent: true, code: null } : stop('key_failed');
      }, stop);
    }
    // Is this whole line, behind the prompt, all that stands there?
    const stands = (v, text) => { const l = v.line?.trimEnd() ?? ''; return v.code === 'shell_not_empty' && l.endsWith(text) && l.length > text.length && promptRe.test(l.slice(0, -text.length)); };
    // The Enter that a killed run did not press any more. No text goes in.
    async function enter(text, { last = null } = {}) {
      const stop = (code) => ({ sent: false, code }); if (typeof text !== 'string' || !text.trim() || CONTROL.test(text) || text !== text.trimEnd()) return stop('line_refused');
      return locked(row.pane, async (lock) => {
        const a = await see(); if (!stands(a, text)) return stop(a.code ?? 'line_other'); await sleep(OWN_GAP_MS);
        const late = await asked(last), b = await see(); if (!stands(b, text) || b.line !== a.line) return stop(b.code ?? 'line_other');
        if (late) return stop(late); if (!lock.held()) return stop('pane_locked');
        return (await press(row.pane, 'Enter')) ? { sent: true, code: null } : stop('key_failed');
      }, stop);
    }
    return { look, type, enter };
  }

  // ---------------------------------------------------------------- a Claude that has to leave
  function claude(arg) {
    const stop = (code) => ({ state: 'stuck', code }), GONE = { state: 'gone', code: null };
    // Who is meant: from the record, or, with only a pane, the one that holds its terminal now.
    async function who() {
      if (typeof arg !== 'string') return arg && { pane: arg.pane, panePid: arg.panePid, pid: arg.claudePid, start: arg.procStart, sessionId: arg.sessionId };
      const i = await info({ pane: arg }), pid = i.panePid ? stat(i.panePid)?.tpgid : null, f = pid > 0 ? readSession(pid) : null;
      return { pane: arg, pid, start: stat(pid)?.start, sessionId: f?.sessionId };
    }
    // This very Claude runs, holds the terminal of this pane, stands above a shell, and the pane takes keys.
    async function guard(s) {
      const i = await info(s); if (!i.panePid) return i;
      const f = readSession(s.pid), st = stat(s.pid);
      if (!f || f.pid !== s.pid || !s.sessionId || f.sessionId !== s.sessionId || s.start == null || String(f.procStart) !== String(s.start)
        || TMUX_KEY.exec(f.tmux ?? '')?.[1] !== s.pane || f.tmux !== i.where) return { code: 'pane_no_claude' };
      if (s.pid !== i.panePid && windowShape(box.procDir, s.pid)) return { code: 'window_shape' }; if (!['claude', 'node'].includes(i.command) && !wrapped(s.pid, stat)) return { code: 'pane_no_claude' };
      if (!st || st.start !== String(s.start) || !['R', 'S', 'D'].includes(st.state) || !(st.pgrp > 0) || st.pgrp !== st.tpgid) return { code: 'pane_no_claude' };
      let pid = s.pid; for (let k = 0; k < 6 && pid > 1 && pid !== i.panePid; k++) pid = stat(pid)?.ppid ?? 0;
      if (pid !== i.panePid) return { code: 'pane_no_claude' };
      return { ...i, code: i.code ?? (s.pid === i.panePid ? 'root_claude' : null), quiet: ['idle', 'shell'].includes(f.status) && !f.waitingFor, busy: f.status === 'busy' && !f.waitingFor };
    }
    // The screen, for three questions: is it the exit menu, is it another question, does the box hold /exit and nothing else.
    async function view(s) {
      const r = await tmux('capture-pane', '-p', '-e', '-t', s.pane); if (r.code !== 0) return null;
      const { text, grey, odd } = readScreen(String(r.stdout ?? '')), lines = text.split('\n'), solid = []; let n = 0;
      for (const l of lines) { solid.push([...l].length === l.length ? [...l].map((ch, k) => (grey[n + k] ? ' ' : ch)).join('') : l); n += l.length + 1; }
      const end = lines.findLastIndex((l) => frameRe.test(l)), boxed = end >= 2 && frameRe.test(lines[end - 2]), ours = boxed && lineRe.exec(solid[end - 1])?.[1]?.trim() === '/exit';
      // Under the box Claude lists commands; Enter takes the one its pointer is on.
      const at = ours ? lines.slice(end + 1).map((l) => /^\s*[❯›]\s*(\S+)/.exec(l)?.[1]).find(Boolean) : null;
      const menu = exitMenu(lines), asks = lines.filter((l) => l.trim()).slice(-SCREEN_LINES).some((l) => MENU.test(l) || ASKING.test(l));
      const helper = boxed && HELPER.test(lines.slice(0, end - 2).findLast((l) => l.trim()) ?? '');
      return { menu, asks, helper, exitTyped: Boolean(ours) && !odd && (!at || at === '/exit') };
    }
    // Its turn is over: by its file, or, when helpers of it still run, by the line right above its box.
    const rests = (g, v) => g.quiet || (g.busy && Boolean(v?.helper));
    async function check(s) {
      if ((await view(s))?.helper) resting.add(s.pid);
      try { return await chat.check(s); } finally { resting.delete(s.pid); }
    }
    // Waits for the end of the process; an exit menu ends the wait early when it is asked for.
    async function wait(s, menuToo) {
      let other = 0;
      for (let i = 0; i < exitLooks; i++) {
        if (lives(box.procDir, s.pid, s.start) === false) return GONE;
        if (menuToo) {
          const v = await view(s), g = await guard(s); if (v?.menu && !g.code) return { state: 'menu', code: null };
          other = v?.asks && !v.menu && !g.code ? other + 1 : 0; if (other >= 3) return stop('exit_menu_other');
        }
        await sleep(c.exitPollMs);
      }
      return lives(box.procDir, s.pid, s.start) === false ? GONE : stop('exit_slow');
    }

    async function exit() {
      const s = await who(); if (!s) return stop('pane_no_claude');
      if (typeof arg !== 'string' && s.start != null && lives(box.procDir, s.pid, s.start) === false) return GONE;
      const done = await locked(s.pane, async (lock) => {
        const v = await view(s), g = await guard(s); if (g.code) return stop(g.code); if (!v) return stop('pane_screen');
        if (v.menu) return null; // left open by a run that ended in the middle
        if (!(v.exitTyped && rests(g, v))) { // else: typed by a run that ended before its Enter
          const a = await check(s); if (a.state !== 'idle') return stop(CHAT[a.state] ?? 'pane_screen');
          await sleep(c.settleMs);
          const b = await check(s); if (b.state !== 'idle' || b.same !== a.same) return stop(b.state === 'idle' ? 'pane_busy' : CHAT[b.state] ?? 'pane_screen');
          const no = await guard(s); if (no.code || !lock.held()) return stop(no.code ?? 'pane_locked');
          if (!(await press(s.pane, '-l', '/exit'))) return stop('key_failed');
        }
        let good = 0, seen = null;
        for (let i = 0; i < TYPED_LOOKS && good < 2; i++) { if (i) await sleep(TYPED_LOOK_MS); seen = await view(s); good = seen?.exitTyped ? good + 1 : 0; }
        const then = await guard(s); if (then.code) return stop(then.code); if (good < 2) return stop('pane_box_changed');
        if (!rests(then, seen)) return stop(then.busy ? 'pane_busy' : 'pane_question');
        if (!lock.held()) return stop('pane_locked');
        await press(s.pane, 'Enter'); return null; // a failed Enter may have arrived: only the process tells
      }, stop);
      return done ?? wait(s, true);
    }
    // resting = how many helpers were seen at rest right before. Anything else in the menu began later: it is not ended.
    async function pick({ resting = 0 } = {}) {
      const s = await who(); if (!s) return stop('pane_no_claude');
      const done = await locked(s.pane, async (lock) => {
        const v = await view(s), g = await guard(s); if (g.code) return stop(g.code);
        if (!v?.menu) return stop('exit_menu_other'); if (v.menu.helpers === null || v.menu.helpers > resting) return stop('work_started'); if (!lock.held()) return stop('pane_locked');
        await press(s.pane, '-l', v.menu.digit); return null;
      }, stop);
      return done ?? wait(s, false);
    }
    // Does the box hold /exit and nothing else?
    async function exitTyped() { const s = await who(); if (!s) return false; const v = await view(s), g = await guard(s); return Boolean(v?.exitTyped) && !g.code; }
    // All that stands in the box, without white space (a long line is folded there); null = not to be told: no box, a grey hint
    // beside the text, or signs that are not known.
    async function boxText(s) {
      const r = await tmux('capture-pane', '-p', '-e', '-t', s.pane); if (r.code !== 0) return null;
      const { text, grey, odd } = readScreen(String(r.stdout ?? '')), lines = text.split('\n'); if (odd) return null;
      const end = lines.findLastIndex((l) => frameRe.test(l)), top = end < 1 ? -1 : lines.slice(0, end).findLastIndex((l) => frameRe.test(l)); if (top < 0 || end - top < 2) return null;
      const first = lineRe.exec(lines[top + 1])?.[1]; if (first === undefined) return null;
      const from = lines.slice(0, top + 1).reduce((n, l) => n + l.length + 1, 0), to = from + lines.slice(top + 1, end).join('\n').length;
      if (grey.slice(from, to).some((g, k) => g && text[from + k].trim())) return null;
      return flat([first, ...lines.slice(top + 2, end)].join(''));
    }
    // A message of a killed run: text = header and body, as they were pasted. -> 'entered' (it stood there whole, Enter pressed),
    // 'empty' (at rest twice, nothing in the box), 'busy' (look again later), 'other' (something that is not known to be ours).
    async function message(text) {
      const s = await who(); if (!s) return 'busy'; const want = flat(text), LATER = ['busy', 'waiting', 'copy_mode', 'not_running'];
      return locked(s.pane, async (lock) => {
        const a = await check(s); if (LATER.includes(a.state)) return 'busy'; const one = a.state === 'draft' ? await boxText(s) : null; if (a.state !== 'idle' && one !== want) return 'other';
        await sleep(OWN_GAP_MS); const b = await check(s); if (LATER.includes(b.state)) return 'busy'; if (b.state !== a.state) return 'other';
        if (a.state === 'idle') return b.same === a.same ? 'empty' : 'busy';
        if (await boxText(s) !== want) return 'other'; const v = await view(s), g = await guard(s); if (g.code || !rests(g, v) || !lock.held()) return 'busy';
        return (await press(s.pane, 'Enter')) ? 'entered' : 'other';
      }, () => 'busy');
    }
    return { exit, pick, exitTyped, message };
  }
  return { shell, claude };
}
