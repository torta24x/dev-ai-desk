// Account handover (T-0247): what runs on the box now. It only reads, and everything it reads is handed in (box, scan).
// - A screen is read in memory for one question, "is a question open"; its text never leaves screenAsks().
// - Transcripts are gigabytes: sizes by stat, and the tail of each live transcript only, for the model and the crons.
// - The page may run this inside the desk: every file is read without blocking, with a pause between the big pieces.
// - A part that cannot be read goes to notLooked and never shows as fine.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open, readFile, readdir, realpath, stat } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { ASKING } from './sessions.mjs';
import { maskText } from './chat-read.mjs';
import { refuse, say } from './handover-contract.mjs';
import { helperEnded } from './handover-idle.mjs';
import { isSignIn, processes as allProcesses } from './handover-keys.mjs';
import { FOLDER } from './modules/claude/folder.mjs';
import { parseStat } from './proc-stat.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MENU = /Enter to (?:confirm|select)|Esc to exit/i; // the same words as chat-pane.mjs
const MAIN_TAIL = 512 * 1024, HELPER_TAIL = 64 * 1024, DONE_SHOWN = 20, RUNNING_MS = 10 * 60_000, SCREEN_LINES = 15, SCRIPT_MAX = 256 * 1024, DEEP = 3;
const WORDS = ['idle', 'busy', 'shell', 'waiting'];
// Never opened and never hashed, wherever it lies.
const PRIVATE = /credential|^\.claude\.json|^\.env|\.(?:key|pem)$/i, SKIP_DIRS = new Set(['node_modules', '.git', '__pycache__']);
// Files under hooks that change by themselves: they would make every later compare fail. *.x = every file with that end.
export const STATE_FILES = ['chain-ledger.json', 'chain-ledger.json.lock', 'chain-namespaces.json', 'chain-no-fable', 'chain-flow', 'chain-flow-until',
  '*.log', '__pycache__'];
const SECRET_FLAG = /key|token|secret|passw|auth|credential/i, PROMPT_FLAG = /^(?:-p|--print|--(?:append-)?system-prompt)(?:=.|$)/;
const LIST_FLAG = /^--(?:allowed-?tools|disallowed-?tools|tools|add-dir|name)$/i;
// Flags that take several words, and flags that take none: a word behind one of these is a prompt.
const MANY = /^--(?:allowed-?tools|disallowed-?tools|tools|add-dir|betas|file|mcp-config)$/i;
const NONE = new RegExp(`^(?:--|--(?:(?:allow-)?dangerously-skip-permissions|ax-screen-reader|bare|bg|background|brief|(?:no-)?chrome|desktop|disable-slash-commands`
  + `|exclude-dynamic-system-prompt-sections|forward-subagent-text|ide|include-hook-events|include-partial-messages|no-session-persistence|replay-user-messages`
  + `|restricted|safe-mode|strict-mcp-config|tmux|verbose))$`);
const ENDING = /\.(?:sh|bash|m?js|cjs|py)$/;
const TYPES = /\b(?:send-keys|paste-buffer)\b/;
const STARTS = /(?:^|[;&|({`'"]|:-|\b(?:exec|nohup|env)\s|\btimeout\s+\S+\s|\w=\S*\s)\s*(?:[\w.${}~/-]*\/)?claude(?=\s+[-$"']|\s*(?:$|[;|&]))|(['"])claude\1\s*,/;
const PATHS = /(?:\$HOME|\$\{HOME\}|~)?\/[\w.@+/-]+|(?<![\w./$}])[\w.-]+(?:\/[\w.-]+)*\.(?:sh|mjs|js|py)\b/g;

const breath = () => new Promise((r) => setImmediate(r));
const text = async (file) => { try { return await readFile(file, 'utf8'); } catch { return null; } };
const json = async (file) => { try { return JSON.parse(await readFile(file, 'utf8')); } catch { return null; } };
const names = async (dir) => { try { return await readdir(dir); } catch { return []; } };
const info = async (file) => { try { return await stat(file); } catch { return null; } };
const words = (s, max) => maskText(String(s ?? '').slice(0, 400)).replace(/\S+@\S+/g, '[hidden]').replace(/\s+/g, ' ').trim().slice(0, max);
const program = (p) => p?.comm ?? (basename(p?.tokens[0] ?? '').slice(0, 40) || 'unknown');

// The flags of a command line without the resume flag, the way scan() cuts them. loose = a word that belongs to no flag (a
// prompt), or the word behind a --resume without an id, which scan() drops.
function readFlags(argv) {
  const rest = argv.slice(basename(argv[0] ?? '') === 'node' ? 2 : 1), args = []; let flag = null, loose = false, id = null;
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (/^(?:--resume|-r|--session-id)$/.test(a)) {
      i += 1; flag = null; if (UUID.test(rest[i] ?? '')) id = rest[i]; else loose ||= i < rest.length;
      continue;
    }
    if (/^(?:--resume=|--session-id=|--continue$|-c$|--fork-session$)/.test(a)) { const v = a.split('=')[1] ?? ''; if (UUID.test(v)) id = v; flag = null; continue; }
    args.push(a);
    if (a.startsWith('-')) flag = a.includes('=') || NONE.test(a) ? null : a;
    else { loose ||= !flag; if (!MANY.test(flag)) flag = null; }
  }
  return { args, loose, id };
}
// A start flag that may hold a secret or the text of a prompt is not written down. JSON may hold either.
function argsHidden(args) {
  return args.some((a, i) => {
    const flag = args.slice(0, i).findLast((x) => x.startsWith('-')) ?? ''; if (/^(?:-[\w-]+=)?\s*[{[]/.test(a)) return true;
    if (a.startsWith('-')) return SECRET_FLAG.test(a.split('=')[0]) || (a.includes('=') && PROMPT_FLAG.test(a)) || maskText(a) !== a;
    if ((a !== '' && PROMPT_FLAG.test(flag)) || a.length > 400) return true;
    return (/\s/.test(a) && !LIST_FLAG.test(flag)) || (!/^[~./]/.test(a) && maskText(a) !== a) || /\S@\S+\.\S/.test(a);
  });
}

async function tailOf(file, size, TAIL = MAIN_TAIL) {
  let fd; try {
    fd = await open(file, 'r'); const from = Math.max(0, size - TAIL), buf = Buffer.alloc(Math.min(size, TAIL));
    const { bytesRead } = await fd.read(buf, 0, buf.length, from); const lines = buf.toString('utf8', 0, bytesRead).split('\n');
    return from ? lines.slice(1) : lines;
  } catch { return null; } finally { await fd?.close(); }
}

// The folders that the last tool calls name, the newest first: where the work goes on, which is often not the folder the session was started in.
const WORKS_MAX = 12;
function placesIn(lines) {
  const out = []; for (const l of lines.toReversed()) {
    if (!l.includes('"tool_use"')) continue; let j; try { j = JSON.parse(l); } catch { continue; } if (j.isSidechain || !Array.isArray(j.message?.content)) continue;
    for (const c of j.message.content.toReversed()) { if (c?.type !== 'tool_use') continue; const i = c.input ?? {}, file = i.file_path ?? i.notebook_path, cmd = typeof i.command === 'string' ? i.command.slice(0, 4000) : '';
      for (const p of [...(typeof file === 'string' ? [dirname(file)] : []), ...[...cmd.matchAll(/(?:\bcd|\bgit\s+-C)\s+["']?((?:~|\$HOME)?\/[\w.@+/-]+)/g)].map((m) => m[1]).reverse()]) { if (!out.includes(p)) out.push(p); if (out.length >= WORKS_MAX) return out; } }
  } return out;
}

// The model of the last answer, and the crons this Claude made and did not delete. Prompts are not looked at.
function readTail(lines, since) {
  let model = null; const made = new Map(), gone = new Set();
  for (const l of lines) {
    if (!l.includes('"model"') && !/Cron(?:Create|Delete)/.test(l) && ![...made.keys()].some((k) => l.includes(k))) continue;
    let j; try { j = JSON.parse(l); } catch { continue; }
    if (j.type === 'assistant' && !j.isSidechain && /^[\w.[\]:-]{1,60}$/.test(j.message?.model ?? '')) model = j.message.model;
    if (!Array.isArray(j.message?.content) || (since && Date.parse(j.timestamp) < since)) continue;
    for (const c of j.message.content) {
      if (c?.type === 'tool_use' && c.name === 'CronCreate') {
        const when = /^[\d*,/ A-Za-z-]{5,60}$/.test(c.input?.cron ?? '') ? c.input.cron : 'unknown';
        made.set(c.id, { id: null, when, durable: c.input?.durable === true });
      }
      if (c?.type === 'tool_use' && c.name === 'CronDelete') gone.add(String(c.input?.id));
      const cron = c?.type === 'tool_result' ? made.get(c.tool_use_id) : null;
      if (cron && c.is_error) made.delete(c.tool_use_id); else if (cron) cron.id = /\b[0-9a-f]{8}\b/.exec(JSON.stringify(c.content ?? ''))?.[0] ?? null;
    }
  }
  return { model, crons: [...made.values()].filter((c) => !gone.has(c.id)).map((c) => ({ ...c, id: c.id ?? 'unknown' })) };
}

// statusDirs: folders that hold <session name>/STATUS*.md. stateFiles: what the manifest leaves out under hooks.
export function openSnapshot({ box, config, scan, statusDirs = [join(dirname(box.runsDir ?? ''), 'scratch')], stateFiles = STATE_FILES }) {
  const home = (p) => p.replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/, box.home);
  const run = async (cmd, ...args) => { try { const r = await box.exec(cmd, args); return r?.code === 0 ? String(r.stdout ?? '') : null; } catch { return null; } };

  // ---- processes: the same ps call as scan(); the rest from /proc, and only for the processes that matter
  async function processes() {
    const all = await allProcesses(box), procs = all ?? new Map(), kids = new Map(); // the one list, so that the look and the park see the same Claudes
    for (const p of procs.values()) kids.set(p.ppid, [...(kids.get(p.ppid) ?? []), p.pid]);
    return { ok: all !== null, procs, kids };
  }
  async function fill(p) {
    if (!p || p.start !== undefined) return p;
    const raw = await text(join(box.procDir, String(p.pid), 'stat')), st = raw && parseStat(raw);
    return Object.assign(p, { start: st?.start ?? null, sid: st?.sid || null, ticks: st?.ticks ?? 0, comm: st?.comm });
  }
  // Everything below a process. A Set grows while it is walked.
  const under = (kids, root) => { const all = new Set([root]); for (const pid of all) for (const k of kids.get(pid) ?? []) all.add(k); return [...all].slice(1); };
  const line = (procs, pid) => { const out = []; for (let p = procs.get(pid); p && !out.includes(p); p = procs.get(p.ppid)) out.push(p); return out; };
  // Which session a process belongs to. Claude gives each shell its own process session, so a job is detached only when it
  // left that one too, or has no Claude above it.
  async function owner(procs, sessions, pid) {
    const up = line(procs, pid), k = up.findIndex((p) => sessions.some((s) => s.claudePid === p.pid));
    if (k < 0) return { pid, session: null, detached: true };
    const [me, claude, shell] = await Promise.all([up[0], up[k], up[Math.max(0, k - 1)]].map(fill));
    const session = sessions.find((s) => s.claudePid === claude.pid).name;
    return { pid, session, detached: me.sid !== null && me.sid !== claude.sid && me.sid !== shell.sid };
  }

  // ---- one session
  async function screenAsks(pane) {
    const out = await run('tmux', 'capture-pane', '-p', '-t', pane);
    return out === null ? null : out.split('\n').filter((l) => l.trim()).slice(-SCREEN_LINES).some((l) => ASKING.test(l) || MENU.test(l));
  }
  // The agents this Claude started: every one that is not finished (a park would stop it), and the last finished ones.
  async function agentsOf(dir, since) {
    const files = await names(dir), out = [];
    for (const f of files.filter((x) => /^agent-.+\.jsonl$/.test(x))) {
      const file = join(dir, f), at = await info(file); if (!at || at.mtimeMs < since) continue;
      const about = await json(file.replace(/\.jsonl$/, '.meta.json')), done = about?.finished === true || helperEnded((await tailOf(file, at.size, HELPER_TAIL) ?? []).join('\n'));
      const running = done ? false : box.now() - at.mtimeMs < RUNNING_MS ? true : null;
      out.push({ at: at.mtimeMs, id: f.slice(6, -6), description: words(about?.description, 120) || 'no description', running });
    }
    out.sort((a, b) => b.at - a.at); const old = new Set(out.filter((a) => a.running === false).slice(DONE_SHOWN));
    return out.filter((a) => !old.has(a)).map(({ at: _at, ...a }) => a);
  }
  async function planned(dirs) {
    const out = []; for (const d of new Set(dirs)) {
      const j = await json(join(d, 'scheduled_tasks.json')), list = Array.isArray(j) ? j : Array.isArray(j?.tasks) ? j.tasks : [];
      out.push(...list.map((t) => ({ id: String(t?.id ?? 'unknown').slice(0, 40), when: String(t?.cron ?? 'unknown').slice(0, 60), durable: true })));
    }
    return out;
  }
  // The conversation of a Claude that has no row: from its session file, else from its command line. Never a guess.
  async function idOf(p) {
    const file = await json(join(box.claudeDir, 'sessions', `${p.pid}.json`)); if (file?.pid === p.pid && (file.procStart == null || String(file.procStart) === p.start) && UUID.test(file.sessionId ?? '')) return file.sessionId;
    const argv = (await text(join(box.procDir, String(p.pid), 'cmdline')))?.replace(/\0+$/, '').split('\0'); return argv ? readFlags(argv).id : null;
  }
  // The lines of a big conversation that made or deleted a cron, and the answers that give their ids. sed reads it, so this process does not hold hundreds of MB, and it ends with 0 when it read all, also with nothing found. null = it could not be read.
  async function cronLines(file) {
    const find = async (what) => { try { const r = await box.exec('sed', ['-nE', `/${what}/p`, '--', file]); return r.code === 0 ? r.stdout.split('\n') : null; } catch { return null; } };
    const made = (await find('"name":"Cron(Create|Delete)"'))?.filter(Boolean); if (!made?.length) return made ?? null; const ids = [...made.join('\n').matchAll(/"id":"([\w-]{4,80})","name":"CronCreate"/g)].map((m) => m[1]); if (!ids.length) return made;
    const told = await find(`"tool_use_id":"(${ids.join('|')})"`); return told && [...made, ...told];
  }
  // 2027-01-01 (T-0247): the newest of these folders that is a git checkout -> { dir, branch }; null = none, or the one it was started in.
  async function workPlace(places, cwd) {
    for (const p of places) { const dir = home(p); if (!(await info(dir))?.isDirectory()) continue; const top = (await run('git', '-C', dir, 'rev-parse', '--show-toplevel'))?.trim(); if (!top) continue;
      const own = (await run('git', '-C', cwd, 'rev-parse', '--show-toplevel'))?.trim(); if (top === own) continue; const branch = (await run('git', '-C', top, 'rev-parse', '--abbrev-ref', 'HEAD'))?.trim(); if (branch) return { dir: top, branch }; } return null;
  }

  async function sessionRow(p, name, { procs, kids }, git, missed) {
    const file = await json(join(box.claudeDir, 'sessions', `${p.claudePid}.json`)), main = await fill(procs.get(p.claudePid));
    const own = file?.pid === p.claudePid && (file.procStart == null || String(file.procStart) === main?.start) ? file : null;
    // The flags are read once more here: scan() does not say when its own reading failed.
    const argv = main ? (await text(join(box.procDir, String(main.pid), 'cmdline')))?.replace(/\0+$/, '').split('\0') : null;
    const flags = argv ? readFlags(argv) : null;
    // The id: from the session file, else from the command line. Without both, scan() takes the newest transcript of the
    // folder: that is a guess, and a guess is not written down. The command line keeps an old id after /clear, so without the
    // file it counts only when scan() has the same.
    const told = UUID.test(own?.sessionId ?? '') ? own.sessionId : null, sessionId = told ?? (flags?.id === p.sessionId ? p.sessionId : null);
    const doubt = told && p.why !== 'two_claudes' ? null : p.why ?? (sessionId ? null : 'ambiguous_session');
    const base = join(box.claudeDir, 'projects', p.cwd.replace(/[^A-Za-z0-9]/g, '-'), sessionId ?? 'none');
    const size = (await info(`${base}.jsonl`))?.size ?? null;
    const since = Number(own?.startedAt) || 0, lines = size === null ? null : await tailOf(`${base}.jsonl`, size); await breath();
    const seen = readTail(lines ?? [], since); if (size !== null && !lines) missed.add(`transcript of ${name}`);
    // 2027-01-01: the crons of the whole conversation, not of its end only
    if (size > MAIN_TAIL) { const all = await cronLines(`${base}.jsonl`); if (all) seen.crons = readTail(all, since).crons; else missed.add(`older session crons of ${name}`); }
    const worksIn = await workPlace(placesIn(lines ?? []), p.cwd);
    const agents = await agentsOf(join(base, 'subagents'), since), asks = await screenAsks(p.pane); if (asks === null) missed.add(`screen of ${name}`);
    if (!own) missed.add(`session file of ${name}`);
    if (!git.has(p.cwd)) git.set(p.cwd, Promise.all([run('git', '-C', p.cwd, 'rev-parse', '--abbrev-ref', 'HEAD'), run('git', '-C', p.cwd, 'rev-parse', 'HEAD')]));
    const [branch, sha] = (await git.get(p.cwd)).map((x) => x?.trim() || null), children = [];
    for (const pid of main ? under(kids, main.pid) : []) {
      const c = await fill(procs.get(pid)); const { detached } = await owner(procs, [{ claudePid: main.pid, name }], pid);
      children.push({ pid, comm: program(c), ticks: c.ticks, detached });
    }
    const unread = Boolean(main) && JSON.stringify(flags?.args) !== JSON.stringify(p.args);
    if (!main) missed.add(`process of ${name}`); else if (unread) missed.add(`start flags of ${name}`);
    const hidden = unread || Boolean(flags?.loose) || argsHidden(p.args); let statusFile = null;
    for (const d of statusDirs) statusFile ??= (await names(join(d, name))).filter((f) => /^STATUS.*\.md$/i.test(f)).sort().map((f) => join(d, name, f))[0] ?? null;
    const durable = await planned([join(p.cwd, FOLDER), box.claudeDir]);
    const flows = [...await names(join(base, 'workflows')), ...await names(join(base, 'subagents', 'workflows'))]
      .map((f) => /^(wf_[\w-]+?)(?:\.json)?$/.exec(f)?.[1]).filter(Boolean);
    return { name, pane: p.pane, panePid: p.pid, claudePid: p.claudePid, procStart: main?.start ?? null, sessionId,
      why: doubt ?? (p.rootIsClaude ? 'root_claude' : size === null ? 'no_session' : hidden ? 'args_hidden' : null), cwd: p.cwd,
      args: hidden ? [] : p.args, argsHidden: hidden,
      model: seen.model, branch, sha, worksIn, ticket: /\bT-\d{4,}\b/.exec([...agents.map((a) => a.description), branch?.toUpperCase()].join(' '))?.[0] ?? null,
      status: WORDS.includes(own?.status) ? own.status : null, dialog: Boolean(own?.waitingFor) || own?.status === 'waiting' || asks === true, children, agents,
      workflows: [...new Set(flows)].sort(), crons: [...seen.crons.filter((c) => !durable.some((d) => d.id === c.id)), ...durable],
      statusFile,
      transcript: size === null ? null : { path: `${base}.jsonl`, bytes: size } };
  }

  // ---- the rest of the box
  // /proc/locks: "12: -> FLOCK ADVISORY WRITE <pid> <major>:<minor>:<inode> 0 EOF"; the arrow is one that waits.
  async function proofLock(procs, sessions, missed) {
    if (!config.proofLock) { missed.add('proof lock'); return null; }
    const at = await info(home(config.proofLock)), locks = await text(join(box.procDir, 'locks'));
    if (locks === null || !at) { missed.add('proof lock'); return null; }
    const out = { held: false, holder: null, waiting: [] };
    const hex = (n) => n.toString(16).padStart(2, '0'), major = Math.floor(at.dev / 256) & 0xfff, minor = (at.dev & 0xff) | (Math.floor(at.dev / 4096) & 0xfff00);
    const id = `${hex(major)}:${hex(minor)}:${at.ino}`;
    for (const l of locks.split('\n')) {
      const m = /^\d+:\s+(->\s+)?\S+\s+\S+\s+\S+\s+(-?\d+)\s+(\S+)/.exec(l); if (!m || m[3] !== id) continue;
      const who = procs.has(Number(m[2])) ? await owner(procs, sessions, Number(m[2])) : null;
      if (m[1]) { if (who) out.waiting.push(who); } else { out.held = true; out.holder ??= who; }
    }
    return out;
  }
  function pushes(procs, sessions) {
    const out = []; for (const p of procs.values()) {
      if (basename(p.tokens[0] ?? '') !== 'git') continue;
      let i = 1; while (p.tokens[i]?.startsWith('-')) i += /^-[Cc]$/.test(p.tokens[i]) ? 2 : 1;
      if (p.tokens[i] === 'push') out.push(owner(procs, sessions, p.pid).then(({ pid, session }) => ({ pid, session })));
    }
    return Promise.all(out);
  }
  // Every crontab line, and the scripts it calls, that type into tmux or start Claude. held = it asks for the HOLD file.
  async function typers(missed) {
    const hold = (s) => s.includes(join(box.runsDir, 'HOLD')) || s.includes('/handover/HOLD'), seen = new Set(), out = [];
    const kindOf = (l) => (TYPES.test(l) ? 'types' : STARTS.test(l) ? 'starts' : null);
    const code = (l) => (/^\s*(?:#|\/\/)/.test(l) ? '' : l.replace(/\s#\s.*$/, ''));
    // A guard counts only when it stands before what it guards.
    const guarded = (l, kind) => hold(l.slice(0, l.search(kind === 'types' ? TYPES : STARTS)));
    const calls = (l) => [...l.matchAll(PATHS)].map((m) => ({ path: m[0], held: hold(l.slice(0, m.index)) }));
    // System folders are not read. A script there (a script ending, or "#!" in front) is named; a program such as sleep is not.
    async function system(file) {
      const at = await info(file); if (at?.isFile() && (ENDING.test(file) || (at.mode & 0o111 && (await tailOf(file, 2))?.[0] === '#!'))) missed.add(`script ${basename(file)}`);
    }
    async function script(file, held, deep, found, named = false) {
      const key = `${held} ${file}`; if (seen.has(key) || (named && seen.has(`${!held} ${file}`))) return;
      if (!file.startsWith('/') || /^\/(?:dev|proc)\//.test(file) || PRIVATE.test(basename(file))) return;
      if (/^\/(?:usr|bin|etc)\//.test(file)) { await system(file); return; }
      const at = await info(file), ext = extname(file); if (!at?.isFile()) return;
      if (!named && !(ext ? ENDING.test(ext) : at.mode & 0o111)) return;
      if (at.size > SCRIPT_MAX) { // too big to read: named, unless it is a program (no ending, and its first two bytes are not "#!")
        if (ext || (await tailOf(file, 2))?.[0] === '#!') missed.add(`script ${basename(file)}`); return;
      }
      seen.add(key); const body = await text(file); if (body === null) { missed.add(`script ${basename(file)}`); return; }
      let ok = held, safe = true, hit = null; const next = [];
      for (const [n, l] of body.split('\n').map(code).entries()) {
        const kind = kindOf(l); if (kind) safe &&= ok || guarded(l, kind);
        if (kind && (!hit || (kind === 'types' && hit.kind === 'starts'))) hit = { line: n + 1, kind };
        for (const c of calls(l)) if (/^[$~/]/.test(c.path)) next.push({ file: home(c.path), held: ok || c.held });
        ok ||= hold(l);
      }
      if (hit) found({ file, ...hit, held: safe });
      if (deep < DEEP) for (const c of next) await script(c.file, c.held, deep + 1, found);
    }
    let cron = null; try { cron = await box.crontab(); } catch { /* below */ } if (typeof cron !== 'string') missed.add('crontab');
    for (const [n, raw] of (cron ?? '').split('\n').entries()) {
      const l = code(raw).replace(/^\s*(?:@\w+|(?:\S+\s+){4}\S+)\s+/, ''); if (!l.trim() || /^\s*\w+=\S*$/.test(l)) continue;
      const kind = kindOf(l), add = (what, k, held) => out.push({ where: 'crontab', line: n + 1, what, kind: k, held });
      if (kind) add(kind === 'types' ? 'tmux' : 'claude', kind, guarded(l, kind));
      const dir = home(/\bcd\s+["']?([^\s"';&]+)/.exec(l)?.[1] ?? '/');
      for (const c of calls(l)) await script(resolve(dir, home(c.path)), c.held, 0, (x) => add(basename(x.file), x.kind, x.held));
    }
    for (const f of config.typerFiles ?? []) {
      await script(home(f), false, 0, ({ file, ...x }) => out.push({ where: file, what: basename(file), ...x }), true);
      if (![true, false].some((held) => seen.has(`${held} ${home(f)}`))) missed.add(`script ${basename(f)}`);
    }
    return out;
  }

  async function take() {
    const missed = new Set(); let panes = [];
    try { panes = (await scan()).panes; } catch (e) { if (e?.code === 'no_tmux') throw refuse('no_tmux'); missed.add('sessions'); }
    const all = await processes(), { procs } = all; if (!all.ok) missed.add('processes');
    const list = await run('tmux', 'list-panes', '-a', '-F', '#{pane_id}\t#{session_name}\t#{window_index}.#{pane_index}\t#{pane_pid}\t#{pane_current_command}');
    if (list === null) throw refuse('no_tmux');
    const shown = list.split('\n').filter(Boolean).map((l) => l.split('\t')), git = new Map(), sessions = [], used = new Set();
    for (const p of panes) {
      const name = used.has(p.session) ? `${p.session}:${p.window}` : p.session; used.add(name);
      sessions.push(await sessionRow(p, name, all, git, missed)); await breath();
    }
    // One conversation open twice: two writers on one transcript.
    for (const s of sessions) if (!s.why && sessions.some((o) => o !== s && s.sessionId && o.sessionId === s.sessionId)) s.why = 'ambiguous_session';
    const busy = new Set(panes.map((p) => p.session)), others = new Map(), strays = [];
    // Every Claude of ps must be a session or a stray. scan() passes over a stopped one (Ctrl-Z), and over all when its ps fails;
    // the second Claude of a pane is told by two_claudes already.
    const listed = new Set(sessions.map((x) => x.claudePid)), twos = new Set(panes.filter((p) => p.why === 'two_claudes').map((p) => p.pid));
    for (const p of procs.values()) {
      if (p.kind !== 'claude' || (listed.has(p.pid) && !p.stopped)) continue;
      const up = line(procs, p.pid), pane = shown.find((x) => up.some((u) => u.pid === Number(x[3])));
      if (pane && !p.stopped && twos.has(Number(pane[3]))) { // told by two_claudes; its conversation goes to the row of the pane
        const row = sessions.find((x) => x.pane === pane[0]); if (row) (row.extra ??= []).push({ pid: p.pid, sessionId: await idOf(await fill(p)) }); continue;
      }
      strays.push({ pid: p.pid, parent: program(await fill(procs.get(p.ppid))), session: pane?.[1] ?? null, stopped: Boolean(p.stopped), ...(pane && { window: pane[2].split('.')[0] }), ...(isSignIn(p.tokens) && { signIn: true }) }); if (pane) busy.add(pane[1]);
    }
    for (const x of shown) if (!busy.has(x[1]) && !others.has(x[1])) others.set(x[1], { name: x[1], command: x[4] });
    const clients = await run('tmux', 'list-clients', '-F', '#{client_tty}'); if (clients === null) missed.add('tmux clients');
    const version = (await Promise.all(sessions.map((s) => json(join(box.claudeDir, 'sessions', `${s.claudePid}.json`))))).map((f) => f?.version).filter(Boolean);
    const byName = (a, b) => a.name.localeCompare(b.name);
    return { at: new Date(box.now()).toISOString(), sessions: sessions.sort(byName), others: [...others.values()].sort(byName), strays,
      typers: await typers(missed), proof: await proofLock(procs, sessions, missed), pushes: await pushes(procs, sessions), load: box.load(),
      versions: { tmux: (await run('tmux', '-V'))?.trim() || null, claude: [...new Set(version)].sort().join(', ') || null,
        clients: (clients ?? '').split('\n').filter(Boolean).length }, notLooked: [...missed] };
  }

  // Pure. One row per subject that is fine; a subject that could not be read gets no such row.
  function checks({ snapshot: s, accounts, from, to }) {
    const unlisted = s.strays.some((x) => x.session); // a Claude in tmux that is not among the sessions
    const out = [], miss = (part) => (part === 'sessions' && unlisted) || s.notLooked.some((x) => x.startsWith(part));
    const row = (about, code, vars = {}) => out.push({ ...say(code, { from, to, ...vars }), about });
    const lost = (x) => (x.signIn ? `${x.pid}, an unfinished sign-in (claude auth login)` : x.session
      ? `${x.pid} in tmux session ${x.session}${x.window ? `, window ${x.window}` : ''}${x.stopped ? ', stopped with Ctrl-Z' : ', not in the list'}` : `${x.pid} under ${x.parent}`);
    const about = (name, part, fn) => { const n = out.length; fn(); if (out.length === n && !part.some(miss)) row(name, 'ok'); };
    const who = (h) => h?.session ?? (h ? `a job of its own (${h.pid})` : 'unknown');
    about('tmux', ['tmux clients'], () => { if (!s.versions.clients) row('tmux', 'no_client'); });
    about('sessions', ['sessions', 'process', 'start flags of'], () => {
      if (!s.sessions.length) row('sessions', 'no_sessions');
      for (const why of new Set(s.sessions.map((x) => x.why).filter(Boolean))) row('sessions', why, { names: s.sessions.filter((x) => x.why === why).map((x) => x.name) });
    });
    about('strays', ['processes'], () => { if (s.strays.length) row('strays', 'stray_claude', { names: s.strays.map(lost) }); });
    about('accounts', [], () => {
      if (from === to) row('accounts', 'same_account');
      const none = accounts ? [...new Set([from, to])].filter((n) => !accounts.slots.includes(n)) : []; if (none.length) row('accounts', 'no_account', { names: none });
      const live = accounts?.live; if (!live?.verified) row('accounts', 'live_unknown', { names: live?.code ?? 'no answer' });
      else if (live.slot !== from && !none.includes(from)) row('accounts', 'from_not_live', { names: live.slot ?? 'one that is not saved' });
    });
    row('the other account', accounts?.renewing?.includes(to) ? 'renewing' : 'to_not_proven'); // 2027-01-01 (T-0431): names whose saved sign-in is being renewed
    const open = s.sessions.filter((x) => x.dialog).map((x) => x.name), loose = s.typers.filter((t) => !t.held);
    about('dialogs', ['sessions', 'process', 'screen of', 'session file of'], () => { if (open.length) row('dialogs', 'dialog_open', { names: open }); });
    const typer = (t) => `${t.what} (${t.where === 'crontab' ? `crontab line ${t.line}` : 'file'})`;
    about('typers', ['crontab', 'script '], () => { if (loose.length) row('typers', 'typer_unheld', { names: [...new Set(loose.map(typer))] }); });
    about('proof', ['proof lock', 'processes'], () => {
      if (!s.proof) row('proof', 'not_looked', { names: 'the proof lock' });
      else if (s.proof.held || s.proof.waiting.length) row('proof', 'proof_running', { names: [...(s.proof.held ? [s.proof.holder] : []), ...s.proof.waiting].map(who) });
    });
    about('pushes', ['processes'], () => { if (s.pushes.length) row('pushes', 'push_running', { names: s.pushes.map(who) }); });
    about('load', [], () => { if (!(s.load < config.loadMax)) row('load', 'load_high', { n: s.load }); });
    const rest = s.notLooked.filter((x) => x !== 'proof lock'); if (rest.length) row('not looked', 'not_looked', { names: rest });
    return out;
  }

  // sha256 of skills, hooks and the CLAUDE.md files. A folder is walked once, also behind a link. Whatever the roots say,
  // of ~/.claude itself only those are read: the rest holds sign-ins and conversations.
  // leftOut = the state files (and folders) under hooks that were passed over; its length is the count.
  async function manifest() {
    const files = {}, seen = new Set(), own = await realpath(box.claudeDir).catch(() => box.claudeDir), hooks = join(own, 'hooks'), leftOut = [];
    const inside = (file, dir) => file.startsWith(`${dir}/`);
    const allowed = (file) => !inside(file, own) || /^(?:skills|hooks|CLAUDE\.md)(?:\/|$)/.test(file.slice(own.length + 1));
    const state = (file) => inside(file, hooks) && stateFiles.some((n) => (n.startsWith('*') ? file.endsWith(n.slice(1)) : basename(file) === n));
    async function sum(file) {
      try { const h = createHash('sha256'); for await (const part of createReadStream(file)) h.update(part); return h.digest('hex'); } catch { return 'unreadable'; }
    }
    async function walk(path) {
      const real = await realpath(path).catch(() => null), at = real && await info(real);
      if (!at || seen.has(real) || [path, real].some((f) => PRIVATE.test(basename(f))) || !allowed(real)) return;
      seen.add(real);
      if (state(real)) leftOut.push(path);
      else if (at.isFile()) files[path] = await sum(real);
      else if (at.isDirectory() && !SKIP_DIRS.has(basename(path))) for (const f of (await names(real)).sort()) await walk(join(path, f));
    }
    for (const root of config.sumRoots ?? []) await walk(home(root));
    return { files, leftOut };
  }
  return { take, checks, manifest, typers };
}

// snapshot/<name>.md: what a session needs to find its way back. Rows only, no text of a conversation.
export function snapshotPage(s, snapshot) {
  const list = (title, rows) => [`## ${title} (${rows.length})`, ...(rows.length ? rows.map((r) => `- ${r}`) : ['- none']), ''], or = (v) => v ?? 'unknown';
  const mine = (h) => h?.session === s.name, proof = snapshot.proof;
  const flags = s.argsHidden || s.why === 'args_hidden' ? 'not written down' : s.args.join(' ') || 'none';
  const talk = s.transcript ? `${s.transcript.path} (${s.transcript.bytes} bytes)` : 'not found';
  const jobs = [...(mine(proof?.holder) ? ['holds the proof lock'] : []), ...(proof?.waiting.some(mine) ? ['waits for the proof lock'] : []),
    ...snapshot.pushes.filter(mine).map((p) => `push ${p.pid}`)];
  return [`# ${s.name}`, `Looked at ${snapshot.at}`, '', '## Session',
    `- conversation: ${or(s.sessionId)}`, `- folder: ${s.cwd}`, `- start flags: ${flags}`,
    `- model: ${or(s.model)}`, `- branch: ${or(s.branch)}`, `- head: ${or(s.sha)}`, `- ticket: ${or(s.ticket)}`,
    `- state: ${or(s.status)}${s.dialog ? ', a question is open' : ''}`, `- status file: ${s.statusFile ?? 'none'}`, `- transcript: ${talk}`,
    ...(s.why ? [`- problem: ${say(s.why, { names: s.name }).words}`] : []), '',
    ...list('Agents', s.agents.map((a) => `${a.id} | ${a.description} | ${a.running ? 'running' : a.running === false ? 'finished' : 'not known if it still runs'}`)),
    ...list('Workflow runs', s.workflows), ...list('Crons', s.crons.map((c) => `${c.id} | ${c.when} | ${c.durable ? 'kept on disk' : 'ends with Claude'}`)),
    ...list('Background programs', s.children.map((c) => `${c.pid} | ${c.comm} | ${c.detached ? 'goes on alone' : 'ends with Claude'}`)),
    ...list('Proofs and pushes', jobs)].join('\n');
}
