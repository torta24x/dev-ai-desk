// Restart Claude sessions that live in tmux so they pick up the sign-in that is live now.
// README note: Restart sessions retypes each idle tmux Claude session as `claude --resume <id>`.
// It only types into tmux panes (send-keys) or respawns a root-claude pane in place; it never kills a pane,
// window, session or process, and never writes under the projects or sessions folders.
// Texts taken from the brief and not yet seen on a real screen: BG_EXIT (the "move to background" prompt after
// /exit) and BUSY (the busy hint). Known risks: C-u drops an unsent draft and a multi-line draft may not clear
// (the pane then ends exit_timeout, untouched); the fallback session lookup can call a good id stale_id; a session
// moved to the background keeps running on the old sign-in while the pane resumes the same id; the format of
// <sessionsDir>/<pid>.json is undocumented (the transcript fallback covers its absence).
import { execFile } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import { DeskError } from './store.mjs';
import { FIX } from './accounts.mjs';
import { readInput } from './pane-screen.mjs';

export const BUSY = /esc to interrupt/i;
export const ASKING = /Do you want to proceed\?|Esc to cancel/i;
export const BG_EXIT = /Move to background and exit/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const err = (code, message) => new DeskError(code, message, FIX[code]());

export function realExec(cmd, args, { env } = {}) { // env: the whole environment of the command; none = this process's own
  return new Promise((resolve) => {
    try {
      execFile(cmd, args, { timeout: 10_000, maxBuffer: 16 * 1024 * 1024, shell: false, ...(env ? { env } : {}) }, (e, stdout, stderr) => {
        if (!e) return resolve({ code: 0, stdout: String(stdout), stderr: String(stderr) });
        const code = typeof e.code === 'number' ? e.code : (e.code === 'ENOENT' ? 127 : 1);
        resolve({ code, stdout: String(stdout ?? ''), stderr: String(stderr || e.message) });
      });
    } catch (e) { resolve({ code: 127, stdout: '', stderr: e.message }); }
  });
}

// Δ 2026-12-13 (T-0128): what a pane shows right now, for the prompt nudge. Unknown counts as unsafe (draft).
export async function paneState(exec, target, inputLine) {
  let cap; try { cap = await exec('tmux', ['capture-pane', '-p', '-e', '-t', target]); } catch { return 'missing'; }
  if (!cap || cap.code !== 0) return 'missing';
  const { lines, state } = readInput(String(cap.stdout ?? ''), inputLine);
  if (lines.some((l) => BUSY.test(l) || ASKING.test(l))) return 'busy';
  return state;
}
// One fixed line of safe characters, typed literally, then Enter. Owner text never goes through here.
// Δ 2026-12-31 (T-0212): returns false, and sends nothing more, when the pane is in a mode, dead or unknown before the text or before Enter.
export async function typeLine(exec, target, line) {
  if (typeof line !== 'string' || !/^[A-Za-z0-9 :",.-]{1,200}$/.test(line)) throw new Error('typeLine: line refused');
  if (!(await paneTakesKeys(exec, target))) return false;
  await exec('tmux', ['send-keys', '-t', target, '-l', line]);
  if (!(await paneTakesKeys(exec, target))) return false; // the text stays in the draft; the prompt stays queued
  await exec('tmux', ['send-keys', '-t', target, 'Enter']);
  return true;
}

// Δ 2026-12-31 (T-0212): a key to a pane in a mode (scroll) or a dead pane ends the whole tmux server on tmux 3.0a when no client is attached.
// null = the pane takes keys; else the why: pane_dead, pane_copy_mode, pane_unknown (any failed or odd answer, or input off).
// Gap left: the look and the key are two tmux calls, some ms apart; a mode that starts inside that gap is not seen.
export async function paneLook(exec, target) {
  let r; try { r = await exec('tmux', ['display-message', '-p', '-t', target, '#{pane_dead}|#{pane_in_mode}|#{pane_input_off}']); } catch { return 'pane_unknown'; }
  if (r?.code !== 0) return 'pane_unknown';
  const a = String(r.stdout ?? '').trim();
  if (a === '0|0|0') return null;
  if (/^1\|[01]\|0$/.test(a)) return 'pane_dead';
  if (/^0\|[1-9]\d*\|0$/.test(a)) return 'pane_copy_mode';
  return 'pane_unknown';
}
export async function paneTakesKeys(exec, target) { return (await paneLook(exec, target)) === null; }

const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const quote = (a) => ` '${String(a).replaceAll("'", "'\\''")}'`;

// First arg's basename is claude (or node running .../claude), and it is not a background helper.
function claudeArgs(tokens) {
  if (!tokens.length) return null;
  const b = basename(tokens[0]);
  let rest;
  if (/^claude(\.exe)?$/.test(b)) rest = tokens.slice(1);
  else if (b === 'node' && tokens[1]?.endsWith('/claude')) rest = tokens.slice(2);
  else return null;
  if (rest[0]?.startsWith('bg-') || rest[0] === 'daemon') return null;
  return rest;
}

// Pull the session id out of argv and strip the flags we re-add ourselves.
function parseArgv(rest) {
  let id = null; const args = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--resume' || a === '-r' || a === '--session-id') { const v = rest[++i]; if (v && UUID.test(v)) id = v; continue; }
    const m = /^(--resume|--session-id)=(.*)$/.exec(a);
    if (m) { if (UUID.test(m[2])) id = m[2]; continue; }
    if (a === '--continue' || a === '-c' || a === '--fork-session') continue;
    args.push(a);
  }
  return { id, args };
}

// Δ 2026-12-25 (T-0247): held() -> the handover run that holds the sessions, or null: asked before the first key into a pane. After /exit it goes on to
// the start, so no session is left without its Claude.
export function openRestarter({ exec, projectsDir, sessionsDir = null, held = () => null, pollMs = 500, busyWaitMs = 10_000,
  exitWaitMs = 20_000, startWaitMs = 15_000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let running = false;
  // 2027-01-01 (T-0425): stop() = the module goes off. No pane gets a first key after it. A pane that was told /exit gets its Claude back first.
  let ended = false; const live = new Set();
  const open = () => { if (ended) throw new DeskError('no_tmux', 'Claude sessions are off on this desk', 'Connect Claude sessions, then try again.'); };
  const counted = (fn) => async (...a) => { open(); const p = fn(...a); live.add(p); try { return await p; } finally { live.delete(p); } };
  const tmux = (...a) => exec('tmux', a);
  const steps = (ms) => Math.max(1, Math.ceil(ms / Math.max(1, pollMs)));

  async function readPs() {
    const r = await exec('ps', ['-eo', 'pid=,ppid=,stat=,args=']);
    const procs = new Map();
    for (const line of (r.stdout ?? '').split('\n')) {
      const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line);
      if (!m) continue;
      procs.set(Number(m[1]), { pid: Number(m[1]), ppid: Number(m[2]), stat: m[3], tokens: m[4].trim().split(/\s+/), claude: null });
    }
    for (const p of procs.values()) { const rest = claudeArgs(p.tokens); if (rest) p.claude = rest; }
    return procs;
  }
  // The pane pid and its descendants, nearest first.
  function tree(procs, root) {
    const out = []; let level = [root]; const seen = new Set();
    while (level.length) {
      const next = [];
      for (const pid of level) {
        if (seen.has(pid)) continue; seen.add(pid);
        if (procs.has(pid)) out.push(procs.get(pid));
        for (const p of procs.values()) if (p.ppid === pid) next.push(p.pid);
      }
      level = next;
    }
    return out;
  }
  // A leftover file from a dead process with a reused pid must not count: procStart has to match field 22 of /proc/<pid>/stat.
  const sessionFile = async (pid) => {
    if (!sessionsDir) return null;
    const j = readJson(join(sessionsDir, `${pid}.json`));
    if (!j || j.pid !== pid) return null;
    if (j.procStart == null) return j; // older Claude files carry no start time; nothing to compare
    const st = (await exec('cat', [`/proc/${pid}/stat`])).stdout ?? '';
    const start = st.slice(st.lastIndexOf(')') + 1).trim().split(/\s+/)[19];
    return start && String(j.procStart) === start ? j : null;
  };
  const argvOf = async (pid) => {
    const r = await exec('cat', [`/proc/${pid}/cmdline`]);
    const parts = (r.stdout ?? '').split('\0'); while (parts.length && parts[parts.length - 1] === '') parts.pop();
    return parts;
  };
  const claudeRest = (argv) => claudeArgs(argv) ?? argv.slice(1);
  const paneBusy = async (pane, claudePid) => {
    const cap = await tmux('capture-pane', '-p', '-t', pane);
    const lines = (cap.stdout ?? '').split('\n').filter((l) => l.trim()).slice(-15);
    const st = (await sessionFile(claudePid))?.status;
    return lines.some((l) => BUSY.test(l) || ASKING.test(l)) || (typeof st === 'string' && st !== 'idle');
  };

  async function scan() {
    const lp = await tmux('list-panes', '-a', '-F', '#{pane_id}\t#{session_name}\t#{window_index}.#{pane_index}\t#{pane_pid}\t#{pane_current_command}');
    if (lp.code !== 0) throw err('no_tmux', 'tmux has no server or cannot be run');
    const procs = await readPs();
    const mains = [...procs.values()].filter((p) => p.claude);
    const mainInfo = new Map(); // pid -> {argv, id, sfId}
    for (const p of mains) {
      const argv = await argvOf(p.pid);
      const sf = await sessionFile(p.pid);
      mainInfo.set(p.pid, { argv, argvId: parseArgv(claudeRest(argv)).id, sfId: sf && UUID.test(sf.sessionId ?? '') ? sf.sessionId : null });
    }
    const panes = [];
    for (const line of (lp.stdout ?? '').split('\n')) {
      const [pane, session, window, pidS] = line.split('\t');
      const panePid = Number(pidS);
      if (!pane || !panePid) continue;
      const cands = tree(procs, panePid).filter((p) => p.claude && !p.stat.includes('T'));
      if (!cands.length) continue;
      const main = cands[0];
      const info = mainInfo.get(main.pid);
      const cwd = ((await exec('readlink', [`/proc/${main.pid}/cwd`])).stdout ?? '').trim();
      const { id: argvId, args } = parseArgv(claudeRest(info.argv));
      panes.push({ pane, session, window, pid: panePid, claudePid: main.pid, cwd, sessionId: null, args, busy: false,
        rootIsClaude: main.pid === panePid, why: cands.length > 1 ? 'two_claudes' : null, _argvId: argvId, _sf: info.sfId });
    }
    // Fallback lookup for panes the session file did not answer.
    const idless = new Map();
    for (const p of panes) {
      if (p.why || p._sf) continue;
      if (!p._argvId) idless.set(p.cwd, (idless.get(p.cwd) ?? 0) + 1);
    }
    for (const p of panes) {
      if (p._sf) { p.sessionId = p._sf; continue; }
      if (p.why) continue;
      const held = new Set();
      for (const [pid, inf] of mainInfo) {
        if (pid === p.claudePid) continue;
        if (inf.argvId) held.add(inf.argvId);
        if (inf.sfId) held.add(inf.sfId);
      }
      const folder = join(projectsDir, p.cwd.replace(/[^A-Za-z0-9]/g, '-'));
      let newest = null;
      try {
        let best = -1;
        for (const f of readdirSync(folder)) {
          if (!f.endsWith('.jsonl')) continue;
          const id = f.slice(0, -6);
          if (held.has(id)) continue;
          const t = statSync(join(folder, f)).mtimeMs;
          if (t > best) { best = t; newest = id; }
        }
      } catch { /* no folder */ }
      let exists = false;
      if (p._argvId) { try { statSync(join(folder, `${p._argvId}.jsonl`)); exists = true; } catch { /* none */ } }
      if (p._argvId) {
        p.sessionId = p._argvId;
        if (!exists) p.why = 'no_session';
        else if (newest !== p._argvId) p.why = 'stale_id';
      } else if (idless.get(p.cwd) > 1) { p.sessionId = null; p.why = 'ambiguous_session'; }
      else if (newest) p.sessionId = newest;
      else { p.sessionId = null; p.why = 'no_session'; }
    }
    for (const p of panes) {
      p.busy = await paneBusy(p.pane, p.claudePid);
      delete p._argvId; delete p._sf;
    }
    return { panes };
  }

  async function oneRestart(p, { force, dryRun }) {
    const row = (result, why = null) => ({ session: p.session, pane: p.pane, sessionId: p.sessionId, result, why });
    if (p.why) return row('failed', p.why);
    if (dryRun) return row(p.busy && !force ? 'skipped_busy' : 'restarted');
    // Δ 2026-12-31 (T-0212): look at the pane right before each key; a mode, a dead pane or an unknown look stops the row. The sender is the one place that does it.
    const SAID = Symbol('pane look');
    const key = async (...args) => { const why = await paneLook(exec, p.pane); if (why) throw Object.assign(new Error(why), { [SAID]: why }); return tmux(...args); };
    try {
      if (p.busy) {
        if (!force) return row('skipped_busy');
        if (held()) return row('failed', 'handover_open');
        if (ended) return row('failed', 'sessions_off');
        await key('send-keys', '-t', p.pane, 'Escape');
        let still = true;
        for (let i = 0; i < steps(busyWaitMs); i++) {
          if (ended) return row('failed', 'sessions_off');
          if (!(await paneBusy(p.pane, p.claudePid))) { still = false; break; }
          await sleep(pollMs);
        }
        if (still) return row('failed', 'still_busy');
      }
      if (held()) return row('failed', 'handover_open');
      if (ended) return row('failed', 'sessions_off');
      const typed = `claude --resume ${p.sessionId}` + p.args.map(quote).join('');
      if (!p.rootIsClaude) {
        await key('send-keys', '-t', p.pane, 'C-u');
        await key('send-keys', '-t', p.pane, '-l', '/exit');
        await key('send-keys', '-t', p.pane, 'Enter');
        let gone = false; let sent = false;
        for (let i = 0; i < steps(exitWaitMs); i++) {
          const procs = await readPs();
          if (!procs.has(p.claudePid) || !tree(procs, p.pid).some((x) => x.pid === p.claudePid)) { gone = true; break; }
          if (!sent) {
            const cap = ((await tmux('capture-pane', '-p', '-t', p.pane)).stdout ?? '').split('\n').find((l) => BG_EXIT.test(l));
            if (cap) {
              const d = /^\W*(\d)[.)]/.exec(cap)?.[1];
              if (!d) return row('failed', 'exit_prompt');
              await key('send-keys', '-t', p.pane, '-l', d);
              await key('send-keys', '-t', p.pane, 'Enter');
              sent = true;
            }
          }
          await sleep(pollMs);
        }
        if (!gone) return row('failed', 'exit_timeout');
        await key('send-keys', '-t', p.pane, '-l', typed);
        await key('send-keys', '-t', p.pane, 'Enter');
      } else {
        const rp = await key('respawn-pane', '-k', '-t', p.pane, ...(p.cwd ? ['-c', p.cwd] : []), `bash -lc '${typed.replaceAll("'", "'\\''")}; exec bash -l'`);
        if (rp.code !== 0) return row('failed', 'respawn_failed');
        // The respawned pane has a new pid; poll under that one.
        const lp = await tmux('list-panes', '-a', '-F', '#{pane_id}\t#{session_name}\t#{window_index}.#{pane_index}\t#{pane_pid}\t#{pane_current_command}');
        for (const l of (lp.stdout ?? '').split('\n')) { const f = l.split('\t'); const pid = f[3]; if (f[0] === p.pane && Number(pid)) p = { ...p, pid: Number(pid) }; }
      }
      for (let i = 0; i < steps(startWaitMs); i++) {
        const procs = await readPs();
        for (const x of tree(procs, p.pid)) {
          if (!x.claude || x.stat.includes('T') || x.pid === p.claudePid) continue;
          const argv = await argvOf(x.pid);
          const k = argv.indexOf('--resume');
          if (k >= 0 && argv[k + 1] === p.sessionId) return row('restarted');
        }
        if (ended) return row('failed', 'sessions_off'); // its line is typed; nobody waits to see it start
        await sleep(pollMs);
      }
      return row('failed', 'not_started');
    } catch (e) { return row('failed', e?.[SAID] ?? String(e?.message ?? e).slice(0, 80)); }
  }

  async function restart({ force = false, dryRun = false, panes = null } = {}) {
    if (running) throw err('restart_running', 'a restart is already running');
    running = true;
    try {
      let list = (await scan()).panes;
      if (Array.isArray(panes)) list = list.filter((p) => panes.includes(p.pane));
      const sessions = await Promise.all(list.map((p) => oneRestart(p, { force, dryRun })));
      const counts = { restarted: 0, skipped_busy: 0, failed: 0 };
      for (const s of sessions) counts[s.result]++;
      return { dryRun, counts, sessions };
    } finally { running = false; }
  }

  return { scan: counted(scan), restart: counted(restart), running: () => running, stop: async () => { ended = true; await Promise.allSettled([...live]); } };
}
