// Account handover (T-0247): is this session at rest? A false yes ends it in the middle of an edit, a commit or a push, so
// every doubt is a no with its reason named. look() reads the box once; judge() is pure and compares two looks.
// - A yes needs both looks quiet, idleQuietSec apart, and nothing moved in between.
// - The word of the session file is not enough: one long tool call may write nothing for minutes, and with a helper running
//   the file says busy also at rest (docs/handover-spike.md). That second case stays a no, except in a run from an account at
//   its limit: restingHelpersOk lets helpers pass that wrote nothing in both looks, and names them.
// - Transcripts are gigabytes: sizes by stat, and the end of the main one only. Waits between the reads let the desk go on.
// - A sample is plain data: sizes, times, words and program names; never text of a screen, a talk or a command line.
import { readFileSync } from 'node:fs';
import { open, readFile, readdir, readlink, realpath, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { openChatPane } from './chat-pane.mjs';
import { mask } from './handover-contract.mjs';
import { parseStat } from './proc-stat.mjs';
import { withoutHelperList } from './handover-talk.mjs';

const TAIL = 512 * 1024, HELPER_TAIL = 64 * 1024, LINES_AT_ONCE = 200, STATS_AT_ONCE = 32, FILE_TRIES = 4, FILE_WAIT_MS = 150;
const WORDS = ['idle', 'busy', 'shell', 'waiting'];
const ENDED = ['end_turn', 'stop_sequence', 'max_tokens', 'refusal']; // an answer that the usage limit cut off ends with stop_sequence
const GIT_OPEN = ['index.lock', 'HEAD.lock', 'MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply'];
const RUNNERS = /^(?:node|bun|deno|python[\d.]*|ruby|perl|(?:ba|da|z)?sh|env|npx|nice|timeout)$/;

// Starters of a program that is no command of the project: with these words it is only what they start that counts.
const LAUNCH = { npm: ['exec', 'x'], pnpm: ['dlx', 'exec'], yarn: ['dlx'], npx: null, bunx: null, uvx: null };
const TOOL_SERVER = /(?:^|[-_.])mcp(?:[-_.]|$)/i;

const breath = () => new Promise((r) => setImmediate(r));
const plain = (p) => basename(p ?? '').replace(/^-/, '').replace(/(.)@.*$/, '$1').replace(/\.(?:exe|[cm]?js|py|sh)$/, '').replace(/^(np[mx])-cli$/, '$1');
// The very words, alone in the line: a stopped helper gets no finished mark.
const stopped = ({ type, message: { content: c } = {} }) => type === 'user'
  && /^\[Request interrupted by user(?: for tool use)?\]$/.test((Array.isArray(c) ? (c.length === 1 && c[0]?.text) || '' : String(c ?? '')).trim());
const absent = (e) => e?.code === 'ENOENT' || e?.code === 'ENOTDIR';
// The end of the transcript of a helper: did it finish, or was it stopped? The look and the idle proof ask this one rule.
export function helperEnded(tail) {
  const lines = tail.split('\n').filter((l) => l.trim()).reverse().map((l) => { try { return JSON.parse(l); } catch { return null; } });
  const last = lines.find((j) => j?.type === 'assistant' || j?.type === 'user'), ended = last?.type === 'assistant' && last.message?.stop_reason === 'end_turn';
  return Boolean(lines[0]) && (ended || stopped(lines[0])); // whatever stands behind the end, also half a line, means that it was taken up again
}

// The names a command line goes by: the program and, behind a runner (node /x/bin/vitest), what it runs. A word in any other
// argument is no name. Each name comes with its first own word (git push, pnpm test). own = Claude started it as one of its own
// tool servers, not in a shell: then "npm exec x" is x alone, and an mcp server has no name that could be busy.
function calls(tokens, own = false) {
  const out = [];
  for (let i = 0; i < tokens.length && out.length < 4;) {
    const name = plain(tokens[i]); let k = i + 1;
    const flags = () => {
      while (tokens[k]?.startsWith('-') || (name === 'env' && /^\w+=/.test(tokens[k] ?? '')) || (name === 'timeout' && /^\d/.test(tokens[k] ?? ''))) {
        k += name === 'git' && /^-[Cc]$/.test(tokens[k]) ? 2 : 1;
      }
    };
    flags(); const word = plain(tokens[k]), launch = own && Object.hasOwn(LAUNCH, name) && (!LAUNCH[name] || LAUNCH[name].includes(word));
    if (launch) { if (LAUNCH[name]) { k++; flags(); } i = k; continue; }
    if (own && (TOOL_SERVER.test(name) || TOOL_SERVER.test(word)) && !RUNNERS.test(name)) return [];
    out.push([name, word]); if (!RUNNERS.test(name)) break;
    i = k;
  }
  return out;
}

export function openIdle({ box, config, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  for (const k of ['idleQuietSec', 'idleCpuTicks']) if (!(Number.isFinite(config[k]) && config[k] > 0)) throw new Error(`handover config: ${k} must be a number over 0`);
  if (!Array.isArray(config.busyCommands)) throw new Error('handover config: busyCommands must be a list');
  if (![config.inputLine, config.inputFrame].every((x) => typeof x === 'string' && x)) throw new Error('handover config: inputLine and inputFrame must be set');
  const sessionsDir = join(box.claudeDir, 'sessions'), proc = (pid, ...rest) => join(box.procDir, String(pid), ...rest);
  const busyWords = config.busyCommands.map((c) => String(c).trim().split(/\s+/));

  async function procStat(pid) {
    try { return parseStat(await readFile(proc(pid, 'stat'), 'utf8')); } catch { return null; }
  }
  // The screen judged by itself: with "busy" in the file, chat-pane would not look at the box, so it is told "shell" instead.
  // The word of the file is judged apart. Both files are asked for at once, not later; they are a line each.
  const now = (read) => { try { return read(); } catch { return null; } };
  const seen = async (cmd, args) => { const r = await box.exec(cmd, args); return args[0] === 'capture-pane' && r?.code === 0 ? { ...r, stdout: withoutHelperList(String(r.stdout), frame) } : r; };
  const frame = new RegExp(config.inputFrame);
  const screen = openChatPane({ exec: seen,
    inputLine: config.inputLine, inputFrame: config.inputFrame, readStat: (pid) => now(() => parseStat(readFileSync(proc(pid, 'stat'), 'utf8'))),
    readSession: (pid) => now(() => { const f = JSON.parse(readFileSync(join(sessionsDir, `${pid}.json`), 'utf8')); return f.status === 'busy' ? { ...f, status: 'shell' } : f; }) });
  // The file can be empty for a moment (seen at an exit and in the first second): read again before that counts.
  async function sessionFile(pid) {
    for (let i = 0; i < FILE_TRIES; i++) {
      if (i) await sleep(FILE_WAIT_MS);
      try { const f = JSON.parse(await readFile(join(sessionsDir, `${pid}.json`), 'utf8')); if (f && typeof f === 'object') return f; } catch { /* again */ }
    }
    return null;
  }

  // Size and time of the main transcript and of every file of its helpers, also those of a workflow.
  async function logsOf(main, unread) {
    const logs = {}, list = [], base = main.replace(/\.jsonl$/, '');
    async function walk(dir, name) {
      let all; try { all = await readdir(dir, { withFileTypes: true }); } catch (e) { if (!absent(e)) unread.push('the folder of its helpers'); return; }
      for (const f of all) if (f.isDirectory()) await walk(join(dir, f.name), `${name}/${f.name}`); else if (f.name.endsWith('.jsonl')) list.push([join(dir, f.name), `${name}/${f.name}`]);
    }
    await walk(join(base, 'subagents'), 'helper'); list.push([main, 'main']);
    for (let i = 0; i < list.length; i += STATS_AT_ONCE) {
      await Promise.all(list.slice(i, i + STATS_AT_ONCE).map(async ([file, name]) => {
        try { const s = await stat(file); logs[name] = [s.size, s.mtimeMs]; } catch { unread.push(name === 'main' ? 'its transcript' : 'the transcript of a helper'); }
      }));
    }
    return logs;
  }
  // waits = tools that were called and have not answered, by the end of the main transcript; an older turn that ended does not
  // count. over = the last word is Claude's own and ends its turn.
  async function endOf(main, unread) {
    let fd; try {
      fd = await open(main, 'r'); const { size } = await fd.stat(), from = Math.max(0, size - TAIL), buf = Buffer.alloc(Math.min(size, TAIL));
      const { bytesRead } = await fd.read(buf, 0, buf.length, from), lines = buf.toString('utf8', 0, bytesRead).split('\n'); if (from) lines.shift();
      const done = new Set(), waits = new Set(); let over = null;
      for (let i = lines.length - 1, n = 0; i >= 0; i--) {
        if (++n % LINES_AT_ONCE === 0) await breath();
        if (over !== null && !/"(?:tool_use|tool_result|stop_reason)"/.test(lines[i])) continue;
        let j; try { j = JSON.parse(lines[i]); } catch { continue; } if (j?.isSidechain) continue;
        const parts = Array.isArray(j?.message?.content) ? j.message.content : [];
        if (j?.type === 'assistant') over ??= ENDED.includes(j.message?.stop_reason);
        if (j?.type === 'user' && !/^<(?:local-command-|command-name>)/.test(j.message?.content)) over ??= false; // /usage is no turn
        if (j?.type === 'user') for (const c of parts) if (c?.type === 'tool_result') done.add(c.tool_use_id);
        if (j?.type !== 'assistant') continue;
        const uses = parts.filter((c) => c?.type === 'tool_use');
        if (!uses.length && j.message?.stop_reason && j.message.stop_reason !== 'tool_use') break;
        for (const c of uses) if (!done.has(c.id)) waits.add(/^[\w-]{1,60}$/.test(c.name ?? '') ? c.name : 'a tool');
      }
      return { tools: [...waits], over: over === true };
    } catch { unread.push('its transcript'); return { tools: [], over: false }; } finally { await fd?.close().catch(() => {}); }
  }

  // The helpers of this start of Claude that did not finish: by their mark, else by the end of their last answer, or by the line
  // that Claude writes when the session stops one. What was written last before this start died with the Claude before.
  async function openHelpers(base, logs, since, unread) {
    const out = [];
    for (const [name, [size, at]] of Object.entries(logs)) {
      const id = /^helper\/(?:.*\/)?agent-(.+)\.jsonl$/.exec(name)?.[1]; if (!id || at < since) continue;
      const file = join(base, 'subagents', name.slice('helper/'.length));
      try { if (JSON.parse(await readFile(file.replace(/\.jsonl$/, '.meta.json'), 'utf8'))?.finished === true) continue; } catch { /* older versions give no mark */ }
      let fd; try {
        fd = await open(file, 'r'); const buf = Buffer.alloc(Math.min(size, HELPER_TAIL)); await fd.read(buf, 0, buf.length, Math.max(0, size - buf.length));
        if (!helperEnded(buf.toString('utf8'))) out.push(id);
      } catch { unread.push('the transcript of a helper'); } finally { await fd?.close().catch(() => {}); }
    }
    return out;
  }

  // Everything below this Claude. shell = Claude gives each shell it starts a process session of its own; its other programs
  // (tool servers) share Claude's. detached = left that session too, so it outlives the exit.
  async function childrenOf(pid, sid, unread) {
    let r; try { r = await box.exec('ps', ['-eo', 'pid=,ppid=,stat=,args=']); } catch { r = null; }
    const all = new Map(), kids = new Map(); if (r?.code !== 0) { unread.push('the list of programs'); return { kids: [], all }; }
    for (const l of String(r.stdout).split('\n')) {
      const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(l); if (!m || m[3].startsWith('Z')) continue;
      const p = { pid: Number(m[1]), ppid: Number(m[2]), tokens: m[4].trim().split(/\s+/) };
      all.set(p.pid, p); kids.set(p.ppid, [...(kids.get(p.ppid) ?? []), p]);
    }
    if (!all.has(pid)) unread.push('its place in the list of programs');
    const found = [], seen = new Set([pid]); // [program, the direct child of Claude it stands under]
    const walk = (from, top) => { for (const p of kids.get(from) ?? []) if (!seen.has(p.pid)) { seen.add(p.pid); found.push([p, top ?? p]); walk(p.pid, top ?? p); } };
    walk(pid, null); const stats = new Map(await Promise.all(found.map(async ([p]) => [p.pid, await procStat(p.pid)])));
    const out = [];
    for (const [p, top] of found) {
      const s = stats.get(p.pid), up = stats.get(top.pid); if (!s || !up) { unread.push('a program it started'); continue; }
      const own = s.sid === sid, names = calls(p.tokens, own), server = own && names[0]?.[0] !== plain(p.tokens[0]); // its own name says nothing
      const hit = busyWords.some(([a, b]) => names.some(([n, w]) => (n === a && (!b || w === b))) || (!b && !server && s.comm === a));
      out.push({ pid: p.pid, start: s.start, name: mask(s.comm), ticks: s.ticks, shell: p === top && s.sid === p.pid, detached: s.sid !== sid && s.sid !== up.sid,
        busy: hit, git: names.some(([n]) => n === 'git'), push: names.some(([n, w]) => n === 'git' && w === 'push') });
    }
    return { kids: out, all };
  }

  // The proof lock, by /proc/locks. The program that took it may be gone while the shell that opened it holds on (flock 9):
  // then the open files of the children answer.
  async function proofOf(kids, all, unread) {
    if (!config.proofLock) return null; // none on this box
    let at, text; try { at = await stat(config.proofLock); text = await readFile(join(box.procDir, 'locks'), 'utf8'); } catch { unread.push('the proof lock'); return null; }
    const hex = (n) => n.toString(16).padStart(2, '0'), major = Math.floor(at.dev / 256) & 0xfff, minor = (at.dev & 0xff) | (Math.floor(at.dev / 4096) & 0xfff00);
    const id = `${hex(major)}:${hex(minor)}:${at.ino}`, mine = new Set(kids.map((k) => k.pid)); let word = null, gone = false;
    for (const l of text.split('\n')) {
      const m = /^\d+:\s+(->\s+)?\S+\s+\S+\s+\S+\s+(-?\d+)\s+(\S+)/.exec(l); if (!m || m[3] !== id) continue;
      if (mine.has(Number(m[2]))) word = m[1] && word !== 'holds' ? 'waits' : 'holds'; else if (!all.has(Number(m[2]))) gone = true;
    }
    if (word || !gone) return word;
    const file = await realpath(config.proofLock).catch(() => config.proofLock);
    for (const k of kids) {
      let fds; try { fds = await readdir(proc(k.pid, 'fd')); } catch { unread.push('who holds the proof lock'); return null; }
      for (const fd of fds) if (await readlink(proc(k.pid, 'fd', fd)).catch(() => null) === file) return 'holds';
    }
    return null;
  }

  // The nearest .git at or above the folder. In a worktree it is a file that names the real one.
  async function gitOf(cwd, unread) {
    for (let dir = cwd; ; dir = dirname(dir)) {
      let git = join(dir, '.git'), at; try { at = await stat(git); } catch (e) { if (!absent(e)) { unread.push('the git folder'); return []; } }
      if (!at) { if (dirname(dir) === dir) return []; continue; }
      if (at.isFile()) {
        const to = /^gitdir:\s*(.+?)\s*$/m.exec(await readFile(git, 'utf8').catch(() => ''))?.[1]; if (!to) { unread.push('the git folder'); return []; }
        git = resolve(dir, to);
      }
      try { const all = await readdir(git); return GIT_OPEN.filter((n) => all.includes(n)); } catch { unread.push('the git folder'); return []; }
    }
  }

  // session = a SessionRow of the snapshot.
  async function look(session) {
    const at = box.now(), unread = [], pid = session.claudePid, main = await procStat(pid);
    const s = { name: session.name, pid, start: main?.start ?? null, sessionId: null, at, end: at, quietSec: config.idleQuietSec, cpuTicks: config.idleCpuTicks,
      ticks: main?.ticks ?? 0, gone: !main || (session.procStart != null && main.start !== String(session.procStart)), file: null, screen: 'unknown',
      logs: {}, tools: [], turnOver: false, helpers: [], kids: [], git: [], proof: null, unread };
    if (s.gone) return s;
    const path = session.transcript?.path ?? join(box.claudeDir, 'projects', String(session.cwd).replace(/[^A-Za-z0-9]/g, '-'), `${session.sessionId}.jsonl`);
    s.logs = await logsOf(path, unread); await breath(); ({ tools: s.tools, over: s.turnOver } = await endOf(path, unread)); await breath();
    const { kids, all } = await childrenOf(pid, main.sid, unread); s.kids = kids; s.proof = await proofOf(kids, all, unread); s.git = await gitOf(session.cwd, unread);
    try { s.screen = (await screen.check({ pid, sessionId: session.sessionId, pane: session.pane })).state; } catch { s.screen = 'unknown'; }
    // The file last: the newest word counts.
    const f = await sessionFile(pid); if (!f) unread.push('its session file');
    else {
      const own = f.pid === pid && String(f.procStart) === main.start && f.sessionId === session.sessionId;
      s.sessionId = typeof f.sessionId === 'string' ? f.sessionId.slice(0, 60) : null;
      s.file = { own, status: WORDS.includes(f.status) ? f.status : null, asks: Boolean(f.waitingFor) || f.status === 'waiting', since: Number(f.statusUpdatedAt) || null };
    }
    if (f) s.helpers = await openHelpers(path.replace(/\.jsonl$/, ''), s.logs, Number(f.startedAt) || 0, unread);
    s.unread = [...new Set(unread)]; s.end = box.now(); return s;
  }
  return { look, judge };
}

// Why one look alone is no rest: [code, words, names], the first that is true. null = this look is quiet.
function notQuiet(s, restOk) {
  const who = (fn) => [...new Set(s.kids.filter(fn).map((k) => k.name))], word = s.file?.status, stay = (k) => !k.detached;
  if (s.gone) return ['session_gone', 'this Claude is not running any more'];
  if (s.file && !s.file.own) return ['session_changed', 'another conversation or another Claude is in this window now'];
  if (s.file?.asks || s.screen === 'waiting') return ['dialog_open', 'a question waits for the owner'];
  if (s.proof) return ['proof_running', s.proof === 'holds' ? 'its local proof is running' : 'its local proof waits for its turn'];
  if (s.kids.some((k) => k.push)) return ['push_running', 'its push is running'];
  if (s.git.length) return ['git_open', 'git is in the middle of something', s.git];
  if (s.kids.some((k) => k.git)) return ['git_open', 'a git command is running'];
  if (word === 'shell' || s.kids.some((k) => k.shell)) return ['background_alive', 'a shell it started is still running', who((k) => k.shell)];
  // Busy, but only by helpers that did not finish: its own turn is over, or a tool of that turn is named below.
  const rest = restOk && word === 'busy' && s.helpers.length > 0 && (s.turnOver || s.tools.length > 0);
  if ((word === 'busy' && !rest) || s.screen === 'busy') return ['turn_running', 'it is working, or one of its helpers is'];
  if (s.screen === 'draft') return ['draft_open', 'text stands in its input box'];
  if (s.screen === 'copy_mode') return ['copy_mode', 'its window is in copy mode'];
  if (s.kids.some((k) => k.busy && stay(k))) return ['program_busy', 'a program it started is at work', who((k) => k.busy && stay(k))];
  if (s.unread.length) return ['idle_unknown', 'could not read', s.unread];
  if (s.tools.length) return ['tool_running', 'a tool was called and has not answered', s.tools];
  if (s.helpers.length && !restOk) return ['helper_running', 'a helper has not finished', s.helpers]; // the file may say idle beside it
  if (word !== 'idle' && !rest) return ['idle_unknown', 'its session file has no word that is known'];
  return s.screen === 'idle' ? null : ['screen_unknown', 'its input box is not on the screen as expected'];
}
// What moved between two looks that are quiet by themselves.
function moved(a, b, restOk) {
  if (a.pid !== b.pid || a.start !== b.start || a.sessionId !== b.sessionId) return ['session_changed', 'the two looks are not at the same conversation'];
  const same = (x, y) => x?.[0] === y?.[0] && x?.[1] === y?.[1];
  if (!same(a.logs.main, b.logs.main)) return ['session_moved', 'its transcript changed between the two looks'];
  if (a.file.since !== b.file.since) return ['session_moved', 'it worked between the two looks'];
  if ([...new Set([...Object.keys(a.logs), ...Object.keys(b.logs)])].some((k) => !same(a.logs[k], b.logs[k]))) return ['helper_running', 'a helper wrote between the two looks'];
  const id = (k) => `${k.pid} ${k.start}`, stay = (s) => s.kids.filter((k) => !k.detached), old = new Map(stay(a).map((k) => [id(k), k])), now = new Set(stay(b).map(id));
  const other = [...stay(b).filter((k) => !old.has(id(k))), ...stay(a).filter((k) => !now.has(id(k)))];
  if (other.length) return ['program_busy', 'a program started or ended between the two looks', [...new Set(other.map((k) => k.name))]];
  const grew = stay(b).map((k) => [k.name, Math.max(0, k.ticks - old.get(id(k)).ticks)]).filter(([, n]) => n > 0);
  if (!(grew.reduce((n, [, x]) => n + x, 0) < Math.min(a.cpuTicks, b.cpuTicks))) return ['program_busy', 'a program it started used the processor', [...new Set(grew.map(([n]) => n))]];
  // Helpers that rest cost Claude nearly nothing; a turn that writes no line for minutes does. The limit is for one idleQuietSec.
  const limit = Math.min(a.cpuTicks, b.cpuTicks) * Math.max(1, Math.floor((b.at - a.at) / (Math.max(a.quietSec, b.quietSec) * 1000)));
  if (restOk && b.helpers.length && !(b.ticks - a.ticks < limit)) return ['turn_running', 'Claude itself used the processor, so it or a helper works'];
  return b.at - a.end >= Math.max(a.quietSec, b.quietSec) * 1000 ? null : ['idle_too_soon', 'the two looks are too close together'];
}
// before and after = two samples of look(). -> { idle, code, why, names, survives, resting }: names fill {names} of the code;
// survives = programs that outlive the exit: shown, not waited for; resting = ids of helpers that the exit will stop.
export function judge(before, after, { restingHelpersOk = false } = {}) {
  const no = !before || !after ? ['idle_too_soon', 'one look is not enough']
    : notQuiet(after, restingHelpersOk) ?? notQuiet(before, restingHelpersOk) ?? moved(before, after, restingHelpersOk);
  const names = no?.[2] ?? [], survives = [...new Set((after?.kids ?? []).filter((k) => k.detached).map((k) => k.name))];
  return no ? { idle: false, code: no[0], why: names.length ? `${no[1]}: ${names.join(', ')}` : no[1], names, survives, resting: [] }
    : { idle: true, code: 'ok', why: '', names, survives, resting: [...after.helpers] };
}
