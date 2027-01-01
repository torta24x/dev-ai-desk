// A made-up box for the handover tests (T-0247): temp HOME, fake tmux, fake process table with a fake /proc, fake crontab.
// All names are invented. Real git runs only inside the temp home. Pids start above any real pid (pid_max is 4194304), so
// code that would read the real /proc finds nothing. The fake refuses and records every call that is not a read.
import { execFile } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, utimesSync, statSync, realpathSync, readFileSync, truncateSync, openSync, writeSync, closeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { openRestarter } from '../../../src/sessions.mjs';

export const U = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
// Built from pieces, so that no secret scanner takes this file for a leak.
export const PLANTED = {
  token: ['sk', 'ant', 'oat01', 'PLANTEDplantedPLANTEDplanted0123456789abcdefABCDEF'].join('-'),
  email: ['hazel.planted', 'example.org'].join('@'),
  talk: 'the violet heron counted seven lanterns', // a transcript sentence
  prompt: 'whisper to the copper owl at dawn', // the prompt of an agent or a cron
  screen: 'amber kettle sings on the pane', // pane text
};
const READ_TMUX = new Set(['list-panes', 'list-sessions', 'list-clients', 'list-windows', 'capture-pane', 'display-message', 'has-session', 'show-options', '-V', 'ls', 'lsp', 'lsc', 'info', 'show-environment']);
const READ_REAL = new Set(['git', 'ls', 'stat', 'head', 'tail', 'find', 'grep', 'sha256sum', 'readlink', 'cat', 'wc']);
const READ_GIT = new Set(['rev-parse', 'branch', 'status', 'log', 'symbolic-ref', 'show', 'describe', 'show-ref', 'for-each-ref', 'worktree']);
const GITENV = () => { const e = { ...process.env }; for (const k of Object.keys(e)) if (k.startsWith('GIT_') || k.startsWith('DESK_')) delete e[k];
  return { ...e, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_AUTHOR_NAME: 'x', GIT_AUTHOR_EMAIL: 'x', GIT_COMMITTER_NAME: 'x', GIT_COMMITTER_EMAIL: 'x' }; };
const run = (cmd, args, cwd) => new Promise((res) => execFile(cmd, args, { cwd, env: GITENV(), maxBuffer: 1 << 28 }, (e, stdout, stderr) =>
  res({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, stdout: String(stdout), stderr: String(stderr) })));

export function makeBox({ root = 'desk-hnd-' } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), root)));
  const home = join(top, 'home'); const claudeDir = join(home, '.claude'); const procDir = join(top, 'proc'); const runsDir = join(home, 'runs');
  const projectsDir = join(claudeDir, 'projects'); const sessionsDir = join(claudeDir, 'sessions');
  for (const d of [projectsDir, sessionsDir, procDir, runsDir]) mkdirSync(d, { recursive: true });
  const t0 = Date.now(); const procs = new Map(); const panes = []; const calls = []; const refused = []; const locks = []; let nextPid = 7100001;
  const b = { top, home, claudeDir, procDir, runsDir, projectsDir, sessionsDir, procs, panes, calls, refused, locks, clients: 1, tmuxUp: true, cron: '', loadNow: 2, crontabFails: false, failCmd: null };
  const file = (p, text, ageSec = 0) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); const t = t0 / 1000 - ageSec; utimesSync(p, t, t); return p; };
  b.file = file;

  // -------- processes. own = its own process session (setsid), as the shells that Claude starts really have.
  const statLine = (p) => `${p.pid} (${p.comm}) ${p.stat[0]} ${p.ppid} ${p.sid} ${p.sid} 0 -1 4194304 0 0 0 0 ${p.utime} ${p.stime} 0 0 20 0 1 0 ${p.start} 1000000 100 ${'0 '.repeat(28)}\n`;
  const writeProc = (p) => {
    const d = join(procDir, String(p.pid)); mkdirSync(d, { recursive: true });
    writeFileSync(join(d, 'stat'), statLine(p)); writeFileSync(join(d, 'cmdline'), p.argv.join('\0') + '\0'); writeFileSync(join(d, 'comm'), p.comm + '\n');
    writeFileSync(join(d, 'status'), `Name:\t${p.comm}\nState:\t${p.stat[0]}\nPid:\t${p.pid}\nPPid:\t${p.ppid}\nUid:\t${process.getuid()}\t${process.getuid()}\t${process.getuid()}\t${process.getuid()}\nNSsid:\t${p.sid}\n`);
    try { symlinkSync(p.cwd, join(d, 'cwd')); } catch { /* there */ }
  };
  b.proc = (ppid, argv, { cwd = home, own = false, stat = 'S', ticks = 0, comm = argv[0].replace(/^-/, '').split('/').pop().slice(0, 15) } = {}) => {
    const pid = nextPid; nextPid += 7;
    const p = { pid, ppid, argv, cwd, comm, stat, sid: own || !procs.has(ppid) ? pid : procs.get(ppid).sid, utime: ticks - Math.floor(ticks / 3), stime: Math.floor(ticks / 3), start: 900000 + pid % 100000 };
    procs.set(pid, p); writeProc(p); return p;
  };
  const writeLocks = () => writeFileSync(join(procDir, 'locks'), locks.map((l, i) => `${i + 1}: ${l.wait ? '-> ' : ''}${l.kind ?? 'FLOCK '} ADVISORY  WRITE ${l.pid} ${l.dev}:${l.ino} 0 EOF\n`).join(''));
  const devOf = (st) => { const hex = (n) => n.toString(16).padStart(2, '0'); const d = BigInt(st.dev); const maj = Number(((d >> 8n) & 0xfffn) | ((d >> 32n) & ~0xfffn)); const min = Number((d & 0xffn) | ((d >> 12n) & ~0xffn)); return `${hex(maj)}:${hex(min)}`; };
  b.proofLock = file(join(home, 'proof.lock'), '');
  b.lock = (pid, { wait = false, on = b.proofLock, kind } = {}) => { const st = statSync(on); locks.push({ pid, wait, kind, dev: devOf(st), ino: st.ino }); writeLocks(); };
  writeLocks(); writeFileSync(join(procDir, 'loadavg'), '2.00 2.00 2.00 1/100 7100001\n');

  // -------- conversations
  const folderOf = (cwd) => join(projectsDir, cwd.replace(/[^A-Za-z0-9]/g, '-'));
  b.folderOf = folderOf;
  b.said = (model, text = PLANTED.talk) => JSON.stringify({ type: 'assistant', timestamp: new Date(t0 - 60e3).toISOString(), message: { role: 'assistant', model, stop_reason: 'end_turn', content: [{ type: 'text', text }] } }) + '\n';
  b.asked = (text = PLANTED.talk) => JSON.stringify({ type: 'user', timestamp: new Date(t0 - 90e3).toISOString(), message: { role: 'user', content: text } }) + '\n';
  b.used = (name, input, id = 'toolu_x') => JSON.stringify({ type: 'assistant', timestamp: new Date(t0 - 70e3).toISOString(), message: { role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name, input }] } }) + '\n';
  b.result = (id, text) => JSON.stringify({ type: 'user', timestamp: new Date(t0 - 65e3).toISOString(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text }] } }) + '\n';
  b.transcript = (cwd, id, text = b.asked() + b.said('claude-opus-5-5'), age = 60) => file(join(folderOf(cwd), `${id}.jsonl`), text, age);
  // A file of `size` bytes that takes almost no disk: head, a hole, tail.
  b.sparse = (path, size, head, tail) => { file(path, head); truncateSync(path, size - Buffer.byteLength(tail)); const fd = openSync(path, 'a'); writeSync(fd, tail); closeSync(fd); return path; };
  b.agent = (cwd, id, { agent, description, running, age = running ? 1 : 7200 }) => {
    const d = join(folderOf(cwd), id, 'subagents');
    file(join(d, `agent-${agent}.meta.json`), JSON.stringify({ agentType: 'general-purpose', description, toolUseId: `toolu_${agent}`, spawnDepth: 1, model: 'opus' }), age);
    file(join(d, `agent-${agent}.jsonl`), b.asked(PLANTED.prompt) + (running ? b.used('Bash', { command: `echo ${PLANTED.token}` }) : b.said('claude-opus-5-5')), age);
    return b.used('Agent', { description, prompt: PLANTED.prompt }, `toolu_${agent}`) + (running ? '' : b.result(`toolu_${agent}`, PLANTED.talk));
  };
  b.workflow = (cwd, id, runId) => file(join(folderOf(cwd), id, 'workflows', `${runId}.json`), JSON.stringify({ runId, script: PLANTED.prompt, summary: PLANTED.talk, status: 'running', workflowName: 'sweep' }), 30);

  // -------- tmux
  b.repo = async (path, branch) => {
    mkdirSync(path, { recursive: true });
    for (const a of [['init', '-q'], ['checkout', '-q', '-b', branch], ['commit', '-q', '--allow-empty', '-m', 'first']]) { const r = await run('git', a, path); if (r.code) throw new Error(`fixture git ${a[0]}: ${r.stderr}`); }
    return (await run('git', ['rev-parse', 'HEAD'], path)).stdout.trim();
  };
  b.pane = (session, { window = '0.0', cwd = home, root = null, cmd = 'bash', text = '$ ' } = {}) => {
    mkdirSync(cwd, { recursive: true });
    const shell = root ?? b.proc(1, ['-bash'], { cwd, stat: 'Ss' });
    const p = { id: `%${panes.length + 1}`, session, window, pid: shell.pid, cmd, cwd, text }; panes.push(p); return p;
  };
  b.sessionFile = (pid, o) => file(join(sessionsDir, `${pid}.json`), JSON.stringify({ pid, version: '2.1.329', kind: 'interactive', procStart: String(procs.get(pid)?.start ?? 1), updatedAt: t0, statusUpdatedAt: t0, ...o }));
  // One Claude in a tmux pane. id = its conversation; resume false = no --resume on the command line.
  b.claude = (name, { id, cwd = join(home, 'code', 'orchard'), args = [], resume = true, status = 'idle', text = '> \n', window, root = false, sf = {}, noFile = false, talk = true, more = '' } = {}) => {
    mkdirSync(cwd, { recursive: true });
    const argv = [root ? 'claude' : '/opt/node/bin/claude', ...(resume ? ['--resume', id] : []), ...args];
    let main; let pane;
    if (root) { main = b.proc(1, argv, { cwd, stat: 'Ssl+', ticks: 900 }); pane = b.pane(name, { window, cwd, root: main, cmd: 'claude', text }); }
    else { pane = b.pane(name, { window, cwd, cmd: 'claude', text }); main = b.proc(pane.pid, argv, { cwd, stat: 'Sl+', ticks: 900 }); }
    if (talk) b.transcript(cwd, id, b.asked() + more + b.said('claude-opus-5-5'));
    if (!noFile) b.sessionFile(main.pid, { sessionId: id, cwd, status, tmux: `${name}:0.0`, ...sf });
    return { name, id, cwd, pane, main };
  };

  // -------- the outside, as handed to the engine
  const sub = (fmt, vars) => fmt.replace(/#\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
  const paneVars = (p) => ({ pane_id: p.id, session_name: p.session, window_index: p.window.split('.')[0], pane_index: p.window.split('.')[1], pane_pid: p.pid, pane_current_command: p.cmd,
    pane_current_path: p.cwd, pane_in_mode: 0, session_attached: 0, pane_title: PLANTED.screen, window_name: p.cmd, pane_dead: 0, pane_active: 1, window_active: 1 });
  const ok = (stdout) => ({ code: 0, stdout, stderr: '' }); const no = (code, stderr) => ({ code, stdout: '', stderr });
  const flag = (a, f) => { const i = a.indexOf(f); return i < 0 ? null : a[i + 1]; };
  const tmux = (a) => {
    if (a[0] === '-V') return ok('tmux 3.0a\n');
    if (!READ_TMUX.has(a[0])) { refused.push(['tmux', ...a]); return no(1, 'the made-up tmux only answers reads'); }
    if (!b.tmuxUp) return no(1, 'no server running');
    const t = flag(a, '-t'); const at = panes.filter((p) => t == null || p.id === t || p.session === t || `${p.session}:${p.window}` === t);
    const fmt = flag(a, '-F');
    switch (a[0]) {
      case 'lsp': case 'list-panes': return ok(at.map((p) => sub(fmt ?? '#{pane_id}', paneVars(p)) + '\n').join(''));
      case 'ls': case 'list-sessions': { const seen = new Set(); return ok(panes.filter((p) => !seen.has(p.session) && seen.add(p.session)).map((p) => sub(fmt ?? '#{session_name}: 1 windows', { ...paneVars(p), session_windows: 1 }) + '\n').join('')); }
      case 'lsc': case 'list-clients': return ok(Array.from({ length: b.clients }, (_, i) => sub(fmt ?? '/dev/pts/#{n}: keeper [80x24 xterm]', { n: i, client_name: `/dev/pts/${i}`, client_tty: `/dev/pts/${i}`, client_pid: 5, client_session: 'keeper', session_name: 'keeper' }) + '\n').join(''));
      case 'capture-pane': return at[0] ? ok(at[0].text) : no(1, "can't find pane");
      case 'display-message': return at[0] ? ok(sub(a[a.length - 1], paneVars(at[0])) + '\n') : no(1, "can't find pane");
      case 'has-session': return at[0] ? ok('') : no(1, "can't find session");
      default: return ok('');
    }
  };
  const ps = (a) => {
    const want = []; for (let i = 0; i < a.length; i++) { const m = /^-?e?o(.*)$/.exec(a[i]); if (m && /^(-e?o|o)/.test(a[i])) want.push(...(m[1] || a[++i]).split(',')); }
    const heads = want.every((f) => f.endsWith('=')) ? '' : want.map((f) => f.toUpperCase()).join(' ') + '\n';
    const val = (p, f) => ({ pid: p.pid, ppid: p.ppid, stat: p.stat, state: p.stat[0], s: p.stat[0], args: p.argv.join(' '), cmd: p.argv.join(' '), command: p.argv.join(' '), comm: p.comm, ucmd: p.comm, sid: p.sid, sess: p.sid, session: p.sid,
      pgid: p.sid, pgrp: p.sid, uid: process.getuid(), euid: process.getuid(), user: 'x', euser: 'x', etimes: 5000, cputimes: Math.floor((p.utime + p.stime) / 100), cputime: '00:00:01', time: '00:00:01', tty: '?' }[f] ?? '');
    const only = flag(a, '-p') ?? flag(a, '--pid'); const kids = flag(a, '--ppid');
    const list = [...procs.values()].filter((p) => (!only || only.split(',').includes(String(p.pid))) && (!kids || kids.split(',').includes(String(p.ppid))));
    return ok(heads + list.map((p) => want.map((f) => val(p, f.replace(/=.*$/, ''))).join(' ') + '\n').join(''));
  };
  const exec = async (cmd, args = []) => {
    calls.push([cmd, ...args]);
    if (b.failCmd?.(cmd, args)) return no(1, `it did not work for ${PLANTED.email} ${PLANTED.token}`);
    if (cmd === 'tmux') return tmux(args);
    if (cmd === 'ps') return ps(args);
    if (cmd === 'claude') return args[0] === '--version' || args[0] === '-v' ? ok('2.1.329 (Claude Code)\n') : (refused.push([cmd, ...args]), no(1, 'refused'));
    if (cmd === 'crontab') return args[0] === '-l' ? ok(b.cron) : (refused.push([cmd, ...args]), no(1, 'refused'));
    const a = args.map((x) => (typeof x === 'string' && x.startsWith('/proc/') ? procDir + x.slice(5) : x));
    // sed only prints lines here: no -i, no w
    if (!(READ_REAL.has(cmd) || (cmd === 'sed' && a.length === 4 && a[0] === '-nE' && /^\/[^/]+\/p$/.test(a[1]) && a[2] === '--'))) { refused.push([cmd, ...args]); return no(127, 'not found'); }
    if (cmd === 'git') { let i = 0; while (a[i]?.startsWith('-')) i += a[i] === '-C' || a[i] === '-c' ? 2 : 1; if (!READ_GIT.has(a[i])) { refused.push([cmd, ...args]); return no(1, 'refused'); } }
    if (cmd === 'cat') { try { return ok(a.filter((x) => !x.startsWith('-')).map((x) => readFileSync(x, 'utf8')).join('')); } catch { return no(1, 'no such file'); } }
    if (!a.some((x) => x.startsWith(top))) { refused.push([cmd, ...args]); return no(1, 'outside the made-up box'); }
    return run(cmd, a, top);
  };
  b.box = { exec, crontab: async () => { if (b.crontabFails) throw new Error(`crontab: ${PLANTED.email}`); return b.cron; }, home, claudeDir, procDir, runsDir, now: () => t0 + 1000, load: () => b.loadNow };
  b.config = { enabled: true, runsDir, beatSec: 10, beatStaleSec: 60, loadMax: 18, parkLast: [], proofLock: b.proofLock, typerFiles: [], sumRoots: [], historyMax: 50 };
  b.scan = () => openRestarter({ exec, projectsDir, sessionsDir }).scan();
  b.end = () => rmSync(top, { recursive: true, force: true });
  return b;
}

// The full box: every kind of session the ticket names, and all that is no session.
export async function fullBox() {
  const b = makeBox(); const s = {};
  const orchard = join(b.home, 'code', 'orchard'); const spaced = join(b.home, 'code', "Bee's hive \"two\" $x");
  s.sha = await b.repo(orchard, 'feature/2026-12-24-plum-press'); s.spacedSha = await b.repo(spaced, 'hive');
  s.flags = ['--remote-control', 'box-alder', '--permission-mode', 'auto', '--model', 'opus', '--effort', 'medium'];
  s.alder = b.claude('alder', { id: U(1), cwd: orchard, args: s.flags });
  s.birch = b.claude('birch', { id: U(2), cwd: orchard, resume: false, args: ['--remote-control', 'box-birch'] });
  s.cedar = b.claude('cedar', { id: U(3), cwd: orchard, status: 'waiting', sf: { waitingFor: 'permission prompt' }, text: `${PLANTED.screen}\nDo you want to proceed?\n 1. Yes\n 2. No\nEsc to cancel\n` });
  s.dogwood = b.claude('dogwood', { id: U(4), cwd: orchard, status: 'busy', text: `${PLANTED.screen}\nWorking (esc to interrupt)\n> \n` });
  s.elm = b.claude('elm', { id: U(5), cwd: spaced, status: 'shell', more: b.agent(spaced, U(5), { agent: 'a1111111111111111', description: 'count the pears', running: false })
    + b.agent(spaced, U(5), { agent: 'a2222222222222222', description: `ask ${PLANTED.email} with ${PLANTED.token}`, running: true })
    + b.used('CronCreate', { cron: '*/7 * * * *', prompt: PLANTED.prompt, recurring: true }, 'toolu_cron') + b.result('toolu_cron', 'Scheduled job c0ffee01') });
  b.workflow(spaced, U(5), 'wf_1a2b3c4d-5e6');
  s.fir = b.claude('fir', { id: U(6), cwd: orchard });
  s.fir2 = b.claude('fir', { id: U(7), cwd: orchard, window: '1.0', status: 'busy', text: `${PLANTED.screen}\nDo you want to proceed?\n 1. Yes\n` });
  // helpers and jobs: the shells Claude starts have their own process session and still end with it
  s.shell = b.proc(s.elm.main.pid, ['/bin/bash', '-c', `curl -H ${PLANTED.token}`], { own: true, ticks: 30 });
  s.sleep = b.proc(s.shell.pid, ['sleep', '600'], { ticks: 12 });
  s.loose = b.proc(s.shell.pid, ['nohup-job', PLANTED.email], { own: true, ticks: 5 });
  s.waiter = b.proc(s.shell.pid, ['flock', b.proofLock, 'pnpm', 'proof']);
  const far = b.proc(1, ['bash', 'proof.sh'], { own: true }); s.holder = b.proc(far.pid, ['flock', b.proofLock, 'bash', 'proof-run.sh']);
  const other = b.file(join(b.home, 'other.lock'), ''); s.otherLocker = b.proc(1, ['flock', other, 'x'], { own: true });
  b.lock(s.otherLocker.pid, { on: other }); b.lock(s.holder.pid); b.lock(s.waiter.pid, { wait: true });
  const pushShell = b.proc(s.dogwood.main.pid, ['/bin/bash', '-c', 'git push'], { own: true }); s.push = b.proc(pushShell.pid, ['git', 'push', 'gh', 'HEAD']);
  s.notPush = b.proc(1, ['git', 'log', '--grep', 'push'], { own: true });
  // no Claude in these
  for (const [n, cmd, argv] of [['tunnel', 'cloudflared', ['cloudflared', 'tunnel']], ['web', 'npm', ['npm', 'run', 'dev', '--', 'claude']], ['spare', 'bash', null]]) { const p = b.pane(n, { cmd }); if (argv) b.proc(p.pid, argv); }
  // outside tmux, and leftovers of dead ones
  const runner = b.proc(1, ['/usr/local/bin/nightjob', PLANTED.token], { own: true }); s.stray = b.proc(runner.pid, ['/opt/node/bin/claude', '-p', PLANTED.prompt], { cwd: orchard });
  b.file(join(b.sessionsDir, '7999999.json'), JSON.stringify({ pid: 7999999, sessionId: U(98), procStart: '5', cwd: orchard, status: 'idle', tmux: 'ghost:0.0' })); b.transcript(orchard, U(98), undefined, 5000);
  // typers
  s.typing = b.file(join(b.home, 'bin', 'wake-up'), `#!/bin/bash\n# looks after the panes\ntmux send-keys -t alder -l '${PLANTED.prompt}'\ntmux send-keys -t alder Enter\n`);
  s.heldTyper = b.file(join(b.home, 'bin', 'calm-up'), `#!/bin/bash\n[ -e ${join(b.runsDir, 'HOLD')} ] && exit 0\ntmux send-keys -t alder Enter\n`);
  s.starter = b.file(join(b.home, 'bin', 'open-up'), '#!/bin/bash\ntmux new-session -d -s gorse\nclaude --continue\n');
  s.harmless = b.file(join(b.home, 'bin', 'tidy-up'), '#!/bin/bash\n# never use tmux send-keys here\necho done\n');
  b.config.typerFiles = [s.typing, s.heldTyper, s.starter, s.harmless, join(b.home, 'bin', 'not-there')];
  b.cron = ['# 1 1 * * * tmux send-keys -t alder Enter', '17 * * * * /usr/sbin/logrotate x.conf', `0 7 * * * /usr/bin/tmux has-session -t alder && /usr/bin/tmux send-keys -t alder:0.0 -l '${PLANTED.prompt} ${PLANTED.email}'`,
    `5 5 * * * cd ${orchard} && claude -p '${PLANTED.prompt}'`, `9 9 * * * cp -r ${b.claudeDir}/skills /var/backup`, ''].join('\n');
  b.file(join(spaced, '.claude', 'scheduled_tasks.json'), JSON.stringify({ tasks: [{ id: 'beef0002', cron: '3 4 * * *', prompt: PLANTED.prompt, createdAt: Date.now(), recurring: true }] }));
  return { b, s };
}
// Two quiet sessions, nothing wrong.
export async function calmBox() {
  const b = makeBox(); const cwd = join(b.home, 'code', 'orchard'); await b.repo(cwd, 'calm');
  b.claude('alder', { id: U(1), cwd }); b.claude('birch', { id: U(2), cwd }); return b;
}
export const leaks = (o) => { const t = typeof o === 'string' ? o : JSON.stringify(o); return Object.entries(PLANTED).filter(([, v]) => t.includes(v)).map(([k]) => k); };
// The accounts part as the engine hands it over.
export const accounts = (o = {}) => ({ slots: ['north', 'south'], live: { slot: 'north', verified: true, code: null, checkedAt: '2026-12-24T18:00:00.000Z' }, ...o });
