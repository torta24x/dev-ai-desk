// Delta 2026-12-22 (T-0210): the only place that types into a live Claude session for the desk chat.
// It can end every session on the machine if it is wrong, so each rule fails closed: anything that is not exactly as
// expected means nothing is typed.
// - No text in an argument, ever (tmux reads ";" in one as the next command). Header and body go in one buffer by
//   stdin and in one paste. Arguments hold only the pane id, the buffer name, Enter or Escape.
// - send-keys into a pane in copy mode ends the whole tmux server when no client is attached (3.0a), so guard() runs
//   right before every paste and every key.
// - A shell in front of a suspended Claude would run a pasted line, so guard() also reads who holds the terminal.
import { spawn } from 'node:child_process';
import { linkSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { ASKING, BUSY } from './sessions.mjs';

const PANE = /^%\d+$/, TMUX_KEY = /^[\w.-]{1,64}:@\d+\.(%\d+)$/, PROMPT_ID = /^P-\d{4,}$/;
const HEADER = /^From the desk, [A-Za-z0-9_.-]{1,40}, P-\d{4,}:$/;
const MENU = /Enter to (?:confirm|select)|Esc to exit/i; // a guess until the proof with a real Claude has seen its menus
const POINTER = /^\s*[\u2502|]?\s*[\u276f\u203a]\s*\S/, OUTPUT = /^\s{0,2}[\u25cf\u23fa\u23bf\u2722\u2733\u2736\u273b\u273d]\s*\S/;
const SPINNER = /^\s{0,2}[\u00b7*] \S/; // two signs of Claude's turning star that also start plain lines: output only beside the busy sign
const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/;
const INFO = '#{pane_dead}|#{pane_in_mode}|#{pane_input_off}|#{pane_pid}|#{pane_current_command}|#{session_name}:#{window_id}.#{pane_id}';
const LOCK_STALE_MS = 60_000, LOCK_USE_MS = 40_000; // a holder stops typing well before anyone may take its lock
const PASTE_LOOKS = 40, PASTE_LOOK_MS = 125, STOP_LOOKS = 14, STOP_LOOK_MS = 150, STOP_GAP_MS = 200, STOP_TRIES = 16, TYPED_MS = 10_000, SCREEN_LINES = 15, INPUT_LINES = 6;

// A screen of "capture-pane -e" as plain text plus one mark per character: dim = grey, the way Claude draws its hint in an
// empty box. Only colour codes (SGR) are understood; odd = there was something else, so what is grey is not known.
export function readScreen(raw) {
  let text = '', dim = false, odd = false; const grey = [];
  for (let i = 0; i < raw.length;) {
    const c = raw[i];
    if (c !== '\x1b' && (c >= ' ' || c === '\n')) { text += c; grey.push(dim); i++; continue; }
    const m = c === '\x1b' ? /^\x1b\[([0-9;:?<=>]*)([@-~])/.exec(raw.slice(i, i + 80)) : null;
    if (!m) { odd = true; i++; continue; }
    i += m[0].length; if (m[2] !== 'm' || !/^[0-9;]*$/.test(m[1])) { odd = true; continue; }
    const codes = m[1].split(';').map(Number);
    for (let k = 0; k < codes.length; k++) {
      const n = codes[k];
      if (n === 0 || n === 22) dim = false; else if (n === 2) dim = true;
      else if (n === 38 || n === 48) { const more = { 5: 2, 2: 4 }[codes[k + 1]]; if (!more || k + more >= codes.length) { odd = true; break; } k += more; } // a colour's own numbers are no codes
      else if (!(n <= 9 || (n >= 21 && n <= 29) || (n >= 30 && n <= 49) || n === 53 || n === 55 || (n >= 90 && n <= 107))) odd = true;
    }
  }
  return { text, grey, odd };
}

// What tmux and Claude would read as a key, or a reader would not see, is taken out before the text is counted.
export function cleanText(text) {
  return String(text).replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/\t/g, '  ')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/\n{4,}/g, '\n\n\n');
}
export function headerFor(who, id) {
  const header = `From the desk, ${who}, ${id}:`;
  if (!HEADER.test(header)) throw new Error('chat header: name or id refused');
  return header;
}

// A command that gets its input by stdin. Same answer shape as realExec of src/sessions.mjs.
export function realExecIn(cmd, args, input) {
  return new Promise((resolve) => {
    let child; try { child = spawn(cmd, args, { shell: false, timeout: 10_000, stdio: ['pipe', 'ignore', 'ignore'] }); } catch { return resolve({ code: 127, stdout: '' }); }
    let written = false;
    child.on('error', () => resolve({ code: 127, stdout: '' }));
    child.on('close', (code) => resolve({ code: code === 0 && written ? 0 : code || 1, stdout: '' }));
    child.stdin.on('error', () => {});
    child.stdin.end(input, 'utf8', (e) => { written = !e; });
  });
}

// /proc/<pid>/stat: the fields behind the name, which may itself hold spaces and brackets.
export function procStat(pid) {
  try {
    const raw = readFileSync(`/proc/${pid}/stat`, 'utf8'); const f = raw.slice(raw.lastIndexOf(')') + 2).split(' ');
    return { state: f[0], ppid: Number(f[1]), pgrp: Number(f[2]), tpgid: Number(f[5]), start: f[19] };
  } catch { return null; }
}
// A tmux prompt asks this before typing (src/prompts.mjs): true only when the pane is alive and takes keys.
export async function paneTakesKeys(exec, target) {
  const r = await exec('tmux', ['display-message', '-p', '-t', target, '#{pane_dead}|#{pane_in_mode}|#{pane_input_off}']);
  return r?.code === 0 && String(r.stdout).trim() === '0|0|0';
}

// One sender per pane on this machine: more than one desk runs here.
function takeLock(dir, pane) {
  if (typeof dir !== 'string' || !dir) return null;
  const file = join(dir, `pane-${pane.slice(1)}.lock`); const token = `${process.pid} ${randomBytes(8).toString('hex')}\n`; const at = Date.now();
  const create = () => { try { writeFileSync(file, token, { flag: 'wx', mode: 0o600 }); return true; } catch { return false; } };
  const read = () => { try { return readFileSync(file, 'utf8'); } catch { return null; } };
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!create()) {
    let old; try { if (Date.now() - statSync(file).mtimeMs < LOCK_STALE_MS) return null; old = read(); } catch { return null; }
    // Moved aside, then looked at: when two desks see the same old lock, one of them may have moved the other's new one.
    const aside = `${file}.${token.slice(-9, -1)}`;
    try { renameSync(file, aside); } catch { return null; }
    let moved = null; try { moved = readFileSync(aside, 'utf8'); if (moved !== old) linkSync(aside, file); } catch { /* the other desk's own check stops it */ }
    try { unlinkSync(aside); } catch { /* nothing to remove */ }
    if (moved !== old || !create()) return null;
  }
  return { held: () => Date.now() - at < LOCK_USE_MS && read() === token, free: () => { if (read() === token) try { unlinkSync(file); } catch { /* gone */ } } };
}

// s = { pid, sessionId, pane } from the session finder. Its file and process are read again here on every look.
export function openChatPane({ exec, execIn = realExecIn, inputLine, inputFrame, lockDir, sessionsDir = null, settleMs = 400,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)), readStat = procStat,
  readSession = (pid) => { try { return JSON.parse(readFileSync(join(sessionsDir, `${Number(pid)}.json`), 'utf8')); } catch { return null; } } }) {
  const lineRe = new RegExp(inputLine, 'd'); const frameRe = new RegExp(inputFrame);
  const tmux = async (...args) => { try { return (await exec('tmux', args)) ?? { code: 1 }; } catch { return { code: 1 }; } };
  const no = (state) => ({ ok: false, state });
  const typed = new Map(); // pane -> { at, header } of the prompt this desk typed there last

  // The session's own file, read now: null unless it names this process, this session and this pane.
  const fileOf = (s) => {
    const f = Number.isInteger(s?.pid) ? readSession(s.pid) : null;
    return f && f.pid === s.pid && f.sessionId === s.sessionId && f.procStart && typeof f.tmux === 'string' && TMUX_KEY.exec(f.tmux)?.[1] === s.pane ? f : null;
  };
  const asks = (file) => Boolean(file.waitingFor) || file.status === 'waiting';

  // The pane still belongs to this running Claude, Claude holds the terminal, and the pane takes keys.
  async function guard(s) {
    if (!PANE.test(s?.pane ?? '')) return no('not_running');
    const r = await tmux('display-message', '-p', '-t', s.pane, INFO); const file = fileOf(s); if (!file) return no('not_running');
    const [dead, mode, off, panePid, command, where, more] = r.code === 0 ? String(r.stdout).trim().split('|') : [];
    if (more !== undefined || dead !== '0' || off !== '0' || where !== file.tmux || !['claude', 'node'].includes(command)) return no('not_running');
    if (mode !== '0') return no('copy_mode');
    const st = readStat(s.pid);
    if (!st || st.start !== String(file.procStart) || !['R', 'S', 'D'].includes(st.state) || !(st.pgrp > 0) || st.pgrp !== st.tpgid) return no('not_running');
    let pid = s.pid; for (let i = 0; i < 6 && pid > 1 && String(pid) !== panePid; i++) pid = readStat(pid)?.ppid ?? 0;
    return String(pid) === panePid ? { ok: true, file } : no('not_running');
  }

  // A pointer outside the box is a menu, with or without digits. An old prompt of the chat has the same sign, but Claude's
  // output follows it; a pointer with no output under it counts as a menu.
  function pointsAt(lines, busy) {
    let from = lines.length; while (from > 0 && !OUTPUT.test(lines[from - 1]) && !(busy && SPINNER.test(lines[from - 1]))) from--;
    return lines.slice(from).some((l) => POINTER.test(l));
  }

  // The last lines of the pane, and Claude's input box line by line: all = its text, solid = its text without the grey.
  // box null = the box is not exactly there.
  async function look(s) {
    const r = await tmux('capture-pane', '-p', '-e', '-t', s.pane); if (r.code !== 0) return null;
    const { text, grey, odd } = readScreen(String(r.stdout ?? '')); const all = text.split('\n'); const shown = all.filter((l) => l.trim());
    const last = shown.slice(-SCREEN_LINES); const seen = last.join('\n');
    const busy = last.some((l) => BUSY.test(l));
    let end = all.length - 1; while (end >= 0 && !frameRe.test(all[end])) end--;
    let top = end - 1; while (top >= 0 && !frameRe.test(all[top])) top--;
    const below = all.slice(end + 1).filter((l) => l.trim()).length;
    const first = top >= 0 && end - top > 1 && below <= INPUT_LINES - 2 ? lineRe.exec(all[top + 1]) : null;
    const starts = []; let n = 0; for (const l of all) { starts.push(n); n += l.length + 1; }
    const part = (row, from, to) => ({ all: all[row].slice(from, to).trim(), solid: [...Array(to - from).keys()].map((k) => (grey[starts[row] + from + k] ? ' ' : all[row][from + k])).join('').trim() });
    const box = first?.indices[1] ? [part(top + 1, ...first.indices[1]), ...all.slice(top + 2, end).map((l, k) => part(top + 2 + k, 0, l.length))] : null;
    const outside = box ? all.slice(0, top) : all; const near = outside.slice(-SCREEN_LINES);
    const menu = last.some((l) => ASKING.test(l) || MENU.test(l)); return { menu, asking: menu || pointsAt(near, busy), busy, box, odd, seen };
  }

  async function check(s) {
    const g = await guard(s); if (!g.ok) return { state: g.state };
    const v = await look(s); const file = fileOf(s); if (!v || !file) return { state: 'not_running' }; // the file after the screen: the newest word counts
    if (asks(file)) return { state: 'waiting' };
    if (file.status === 'busy') return { state: 'busy' };
    if (file.status !== 'idle' && file.status !== 'shell') return { state: 'unknown' };
    if (v.asking) return { state: 'waiting' };
    if (v.busy) return { state: 'busy' };
    if (!v.box) return { state: 'unknown' };
    if (v.odd || v.box.some((l) => l.solid)) return { state: 'draft' };
    if (v.box.slice(1).some((l) => !l.all)) return { state: 'unknown' }; // an empty second line is somebody's
    return { state: 'idle', same: JSON.stringify([file.statusUpdatedAt, v.seen]) };
  }

  // Header first, or the one placeholder Claude shows for a long paste: anything typed before it means a person is there.
  const flat = (t) => t.replace(/\s/g, '');
  const holds = ({ box, odd }, header) => {
    if (!box || odd) return false; const of = (k) => flat(box.map((l) => l[k]).join(''));
    return of('solid').startsWith(flat(header)) || /^\[Pastedtext[^\]]*\]$/.test(of('all'));
  };

  // -> { state: queued | sent | stopped | not_confirmed, why }. Queued = not one byte typed, try again later.
  async function deliver(s, { id, header, body, onSending = () => {} }) {
    if (!PROMPT_ID.test(id) || !HEADER.test(header) || !header.endsWith(` ${id}:`) || typeof body !== 'string' || !body.startsWith('\n') || CONTROL.test(body)) throw new Error('chat prompt refused');
    if (!PANE.test(s?.pane ?? '')) return { state: 'queued', why: 'not_running' };
    const lock = takeLock(lockDir, s.pane); if (!lock) return { state: 'queued', why: 'pane_locked' };
    const buffer = `desk-${id}`; const stop = (why) => ({ state: 'stopped', why });
    const ready = async () => { const g = await guard(s); return !lock.held() ? 'pane_locked' : !g.ok ? g.state : asks(g.file) ? 'waiting' : null; };
    try {
      const a = await check(s); if (a.state !== 'idle') return { state: 'queued', why: a.state };
      await sleep(settleMs);
      const b = await check(s); if (b.state !== 'idle' || b.same !== a.same) return { state: 'queued', why: b.state === 'idle' ? 'busy' : b.state };
      await onSending(); // written down before the first byte, so a restart never sends it twice
      let loaded; try { loaded = await execIn('tmux', ['load-buffer', '-b', buffer, '-'], header + body); } catch { loaded = null; }
      if (loaded?.code !== 0) { await tmux('delete-buffer', '-b', buffer); return stop('load_failed'); }
      const before = await ready(); if (before) { await tmux('delete-buffer', '-b', buffer); return stop(before); }
      if ((await tmux('paste-buffer', '-p', '-r', '-d', '-b', buffer, '-t', s.pane)).code !== 0) { await tmux('delete-buffer', '-b', buffer); return stop('paste_failed'); }
      let seen = false;
      for (let i = 0; i < PASTE_LOOKS && !seen; i++) {
        const v = await look(s); if (!v || v.asking) return stop(v ? 'waiting' : 'not_running');
        seen = holds(v, header); if (!seen) await sleep(PASTE_LOOK_MS);
      }
      if (!seen) return stop('paste_not_seen');
      const then = await ready(); if (then) return stop(then);
      // A failed or timed-out Enter may still have arrived: said as not confirmed, never sent again.
      typed.set(s.pane, { at: Date.now(), header });
      return (await tmux('send-keys', '-t', s.pane, 'Enter')).code === 0 ? { state: 'sent', why: null } : { state: 'not_confirmed', why: 'enter_unknown' };
    } finally { lock.free(); }
  }

  // Before its first output, Claude answers Escape by putting the prompt back into its box. The page is told; the desk
  // never clears a box.
  async function boxFilled(s) {
    for (let i = 0, empty = 0; i < STOP_LOOKS && empty < 3; i++) {
      await sleep(STOP_LOOK_MS); const v = await look(s);
      if (v?.box?.some((l) => l.solid)) return true;
      empty = v?.box && !v.busy ? empty + 1 : 0;
    }
    return false;
  }

  // One Escape, and only into a Claude that is working: at a permission menu Escape is an answer.
  // -> { stopped: true, box: true when the box now holds text } or { stopped: false, why }
  async function stop(s) {
    if (!PANE.test(s?.pane ?? '')) return { stopped: false, why: 'not_running' };
    await sending.get(s.pane)?.catch(() => {}); // this desk itself looks at the pane for a waiting prompt: a moment, then Stop
    const lock = takeLock(lockDir, s.pane); if (!lock) return { stopped: false, why: 'pane_locked' };
    // null = it works, and its box is empty. again = the work may only be starting: the file already says busy, or this desk
    // typed the prompt moments ago. A menu, other text in the box and any other idle session end the Stop at once.
    const now = async () => {
      const v = await look(s); const g = await guard(s); if (!g.ok) return { why: g.state };
      const { file } = g; const own = typed.get(s.pane); const fresh = Boolean(own) && Date.now() - own.at < TYPED_MS; const again = file.status === 'busy' || fresh;
      if (!v || v.menu || asks(file)) return { why: 'not_busy' };
      // Right after Enter the box shows our own prompt for a moment more: no Escape yet, but a reason to look again.
      if (v.odd || v.box?.some((l) => l.solid)) return { why: 'draft', again: fresh && holds(v, own.header) };
      return file.status === 'busy' && v.busy && v.box && !v.asking ? null : { why: 'not_busy', again };
    };
    try {
      for (let i = 0, good = 0; good < 2; i++) { // twice in a row, for 3 s at most
        if (i) await sleep(STOP_GAP_MS); const no = await now(); good = no ? 0 : good + 1;
        if (no && (!no.again || i >= STOP_TRIES - 1)) return { stopped: false, why: no.why };
      }
      if (!lock.held()) return { stopped: false, why: 'pane_locked' };
      if ((await tmux('send-keys', '-t', s.pane, 'Escape')).code !== 0) return { stopped: false, why: 'not_running' };
      return (await boxFilled(s)) ? { stopped: true, box: true } : { stopped: true };
    } finally { lock.free(); }
  }

  const sending = new Map(); // pane -> the send of this desk that is under way
  const send = (s, prompt) => {
    const work = deliver(s, prompt); if (sending.has(s?.pane)) return work;
    const all = work.finally(() => sending.delete(s?.pane)); sending.set(s?.pane, all); return all;
  };
  return { check, deliver: send, stop };
}
