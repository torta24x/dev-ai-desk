// The made-up box for parking (T-0247, HND-T40 to T44): box.mjs plus a tmux that takes keys. Each pane is a small Claude or a
// shell that answers keys as docs/handover-spike.md saw it; the menus are the spike screens themselves, not a copy of the code.
// Time is made up: only sleep() moves it. A key into a pane in copy mode ends the made-up server, as tmux 3.0a does.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeBox, U } from './box.mjs';

export { U };
const spike = (n) => readFileSync(new URL(`./spike-${n}.txt`, import.meta.url), 'utf8').replace(/\n+$/, '').split('\n');
export const MENU = { shell: spike('exit-menu-shell'), helper: spike('exit-menu-helper'), both: spike('exit-menu-both') };
const RULE = '─'.repeat(120), PROMPT = 'user@host:~/code/orchard$ ';
const FOOT = '  ⏵⏵ auto mode on (shift+tab to cycle)';
const START = MENU.helper.findIndex((l) => /Background work is running/.test(l)); // the menu begins here
// The spike menu with other lines at the place of the three choices.
export const menuWith = (choices, { heading = true } = {}) => {
  const at = MENU.helper.findIndex((l) => /1\. Exit and stop tasks/.test(l));
  const head = heading ? MENU.helper.slice(0, at) : MENU.helper.slice(0, START - 1);
  return [...head, ...choices.map((c, i) => `  ${i ? ' ' : '❯'} ${i + 1}. ${c}`), ...MENU.helper.slice(at + 3)];
};
const WRITES = new Set(['send-keys', 'send', 'paste-buffer', 'pasteb', 'load-buffer', 'loadb', 'set-buffer', 'setb', 'delete-buffer', 'deleteb']);
const SIGNALS = /^(?:kill|pkill|killall|skill|systemctl)$/, ENDS = /^(?:kill-|respawn|new-|run-shell|if-shell|pipe-pane|source)/;

export function parkBox(t) {
  const b = makeBox('hnd-park-'); let at = 1_800_000_000_000, sleeps = 0; const due = [];
  // pressed = every key and paste. ran = what a shell was told to run. told = what a Claude was told. picks = menu lines chosen.
  // signals = every try to stop a process or a pane from outside. The code may never make one.
  const w = Object.assign(b, { pressed: [], ran: [], told: [], picks: [], signals: [], serverEnded: false,
    buffers: {}, crash: null, slowMs: 700, menuMs: 150, onKey: null, onSleep: null, onLook: null, engineDead: false, screenFails: false });
  const byPane = new Map();
  const later = (ms, fn) => { due.push({ at: at + ms, fn }); due.sort((x, y) => x.at - y.at); };
  w.later = later; w.clock = () => at;
  const sleep = async (ms) => {
    if (++sleeps > 20_000) throw new Error('the code waits without an end');
    const until = at + Math.max(1, Number(ms) || 0);
    while (due.length && due[0].at <= until) { const d = due.shift(); at = Math.max(at, d.at); d.fn(); }
    at = until; await w.onSleep?.(at);
  };
  w.sleep = sleep;

  // -------- processes: who holds the terminal is in /proc too
  const stat = (p, { pgrp = p.pid, tpgid }) => writeFileSync(join(b.procDir, String(p.pid), 'stat'),
    `${p.pid} (${p.comm}) ${p.stat[0]} ${p.ppid} ${pgrp} ${p.sid} 34816 ${tpgid} 4194304 0 0 0 0 ${p.utime} ${p.stime} 0 0 20 0 1 0 ${p.start} 1000000 100 ${'0 '.repeat(28)}\n`);
  w.front = (v, p, cmd) => { v.pane.cmd = cmd; v.frontPid = p.pid; for (const q of [v.shell, v.main]) if (q && b.procs.has(q.pid)) stat(q, { tpgid: p.pid }); };
  w.drop = (pid) => { b.procs.delete(pid); rmSync(join(b.procDir, String(pid)), { recursive: true, force: true }); };
  // The same process number for another program that began later. A session file of its own when it is a Claude.
  w.reuse = (v, argv) => {
    const old = v.main; w.drop(old.pid); b.proc(1, argv); // the box hands out numbers itself, so the row is moved
    const p = [...b.procs.values()].at(-1); w.drop(p.pid); const other = { ...p, pid: old.pid, sid: old.pid, start: old.start + 5000 };
    b.procs.set(other.pid, other); const n = other; const dir = join(b.procDir, String(n.pid));
    b.file(join(dir, 'cmdline'), argv.join('\0') + '\0'); b.file(join(dir, 'comm'), n.comm + '\n'); stat(n, { tpgid: -1 }); return n;
  };

  // -------- one Claude in a pane. work: '' | 'shell' | 'helper' | 'both'
  w.session = (name, n, { work = '', draft = '', status = work ? (work === 'shell' ? 'shell' : 'busy') : 'idle', root = false, ...sf } = {}) => {
    const c = b.claude(name, { id: U(n), cwd: join(b.home, 'code', 'orchard'), status, root, sf });
    const shell = root ? null : b.procs.get(c.pane.pid); const key = `${name}:@${n}.${c.pane.id}`;
    const v = { name, id: c.id, pane: c.pane, main: c.main, shell, work, box: draft, menu: null, line: '', old: null, extra: [], mode: 0, dead: 0, off: 0, key, win: `@${n}`,
      kids: [], file: { sessionId: c.id, cwd: c.cwd, status, tmux: key, statusUpdatedAt: at, ...sf }, choices: null, exits: true, asked: null, talk: ['❯ say ok',
        '', '● ok', '', work && work !== 'shell' ? '✻ Waiting for 1 background agent to finish' : '✻ Baked for 1s · done 11:30 PM', ''] };
    b.sessionFile(c.main.pid, v.file); if (work === 'shell' || work === 'both') { const s = b.proc(c.main.pid, ['/bin/bash', '-c', 'sleep 1234'], { own: true });
      v.kids.push(s, b.proc(s.pid, ['sleep', '1234'])); }
    byPane.set(c.pane.id, v); w.front(v, c.main, 'claude');
    // The row as openSnapshot().take() gives it.
    v.row = { name, pane: c.pane.id, panePid: c.pane.pid, claudePid: c.main.pid, procStart: String(c.main.start),
      sessionId: c.id, why: root ? 'root_claude' : null, cwd: c.cwd, args: [], argsHidden: false,
      model: null, branch: null, sha: null, ticket: null, status, dialog: false, children: v.kids.map((k) => ({ pid: k.pid,
        comm: k.comm, ticks: 0, detached: false })), agents: work === 'helper' || work === 'both' ? [{ id: 'a1111111111111111',
        description: 'write numbers', running: true }] : [], workflows: [], crons: [], statusFile: null, transcript: null };
    return v;
  };
  w.setStatus = (v, status, more = {}) => { Object.assign(v.file, { status, statusUpdatedAt: at, ...more }); if (b.procs.has(v.main.pid)) b.sessionFile(v.main.pid, v.file); };
  const alive = (v) => v.main && b.procs.has(v.main.pid) && b.procs.get(v.main.pid).start === v.main.start;
  w.alive = alive;
  // Claude ends: the file goes first, the process 0.7 s later, then the shell is in front. The menu stays on the screen.
  w.leave = (v, { ms = w.slowMs, to = 'shell' } = {}) => {
    if (v.leaving) return; v.leaving = true;
    later(Math.max(0, ms - 650), () => rmSync(join(b.sessionsDir, `${v.main.pid}.json`), { force: true }));
    later(ms, () => {
      v.old = [...screenOf(v), '', 'Resume this session with:', `claude --resume ${v.id}`]; for (const k of v.kids) w.drop(k.pid); w.drop(v.main.pid); v.menu = null; v.box = ''; v.line = '';
      if (to === 'shell') w.front(v, v.shell, 'bash');
      else { const p = b.proc(v.shell.pid, [to]); v.program = p; v.screenNow = [`${to} 9.1`, '~', '~']; w.front(v, p, to); }
    });
  };
  w.prompt = (v) => v.prompt ?? PROMPT;
  const screenOf = (v) => {
    if (v.screenNow) return v.screenNow;
    if (v.asked && alive(v)) return [...v.talk, ...v.asked];
    if (v.menu) return v.menu;
    if (v.old || !alive(v)) return [...(v.old ?? []), ...v.extra, w.prompt(v) + v.line];
    const typed = (v.box || v.hint || '').split('\n').map((l, i) => (i ? `  ${l}` : `❯ ${l}`));
    const list = v.box === '/exit' ? ['  ❯ /exit                                              Exit the CLI',
      '    /usage-credits                                     Configure usage credits'] : [FOOT];
    return [...v.talk, RULE, ...typed, RULE, ...list, ...(v.rows?.() ?? [])]; // rows = the list of its helpers under the box, new at each look
  };
  w.screen = screenOf;

  // -------- keys
  const words = (v) => (v.menu ?? []).map((l) => /^\s*(?:❯\s*)?(\d)\.\s+(.*\S)\s*$/.exec(l)).filter(Boolean).map((m) => ({ n: Number(m[1]), text: m[2] }));
  const pick = (v, c) => {
    if (!c) return; w.picks.push(c.text); v.menu = null;
    if (/^Exit\b/.test(c.text)) { v.menu = v.lastMenu; w.leave(v); } else if (/background/i.test(c.text)) { v.kids = []; w.leave(v); }
  };
  const enterClaude = (v) => {
    const text = v.box; v.box = ''; if (text !== '/exit') { w.told.push(text); return; }
    v.talk = [...v.talk, '❯ /exit', '']; if (!v.exits) return;
    if (!v.work) return w.leave(v);
    later(w.menuMs, () => { v.lastMenu = v.menu = v.choices ?? MENU[v.work]; if (v.work === 'shell') w.setStatus(v, 'waiting', { waitingFor: 'dialog open' }); });
  };
  const type = (v, text) => { for (const ch of text) { if (v.leaving && alive(v)) return; if (ch === '\n') { press(v, 'Enter'); continue;
    } if (alive(v) && !v.old) { if (v.menu) pick(v, words(v).find((c) => String(c.n) === ch)); else if (!v.leaving) v.box += ch; } else v.line += ch; } };
  const press = (v, key) => {
    if (v.screenNow) { v.poked = true; return; }
    const claude = alive(v) && !v.old; if (claude && v.leaving) return;
    if (key === 'Enter' || key === 'C-m') {
      if (!claude) { if (v.line.trim()) w.ran.push(v.line); v.extra = [...v.extra, w.prompt(v) + v.line]; v.line = ''; return; }
      if (v.asked) { w.picks.push('an answer to a question'); return; }
      return v.menu ? pick(v, words(v)[0]) : enterClaude(v);
    }
    if (key === 'C-u') { if (claude) v.box = v.box.split('\n').slice(0, -1).join('\n'); else v.line = ''; return; }
    if (key === 'Escape') { if (v.menu) { w.picks.push('Esc'); v.menu = null; } return; }
    if (key === 'Space') return type(v, ' ');
    if (key === 'BSpace') { if (claude) v.box = v.box.slice(0, -1); else v.line = v.line.slice(0, -1); return; }
    if (/^(?:[CM]-.|Up|Down|Left|Right|Home|End|Tab|DC|F\d+)$/.test(key)) { w.other = true; return; }
    type(v, key);
  };
  const flag = (a, f) => { const i = a.indexOf(f); return i < 0 ? null : a[i + 1]; };
  const ok = (stdout = '') => ({ code: 0, stdout, stderr: '' }), no = (stderr) => ({ code: 1, stdout: '', stderr });
  const paneOf = (a) => { const x = flag(a, '-t'); return byPane.get(x) ?? [...byPane.values()].find((v) => x === v.name || x?.startsWith(`${v.name}:`)) ?? null; };
  async function write(a, input) {
    if (/^(?:delete-buffer|deleteb)$/.test(a[0])) { delete w.buffers[flag(a, '-b')]; return ok(); }
    if (/^(?:load-buffer|loadb)$/.test(a[0])) { w.buffers[flag(a, '-b')] = String(input ?? ''); return ok(); }
    if (/^(?:set-buffer|setb)$/.test(a[0])) { w.buffers[flag(a, '-b')] = a.at(-1); return ok(); }
    const v = paneOf(a); if (!v) return no("can't find pane");
    const paste = /^paste/.test(a[0]); let keys = [];
    if (!paste) for (let i = 1; i < a.length; i++) { if (a[i] === '-t') i++; else if (a[i] === '--' || /^-[lRMXH]+$/.test(a[i])) continue; else keys.push(a[i]); }
    const one = { pane: v.name, keys: paste ? w.buffers[flag(a, '-b')] ?? '' : keys.join(' '), literal: paste || a.includes('-l'), front: v.pane.cmd, menu: Boolean(v.menu), at };
    const crash = w.crash && w.crash.n === w.pressed.length + 1 ? w.crash : null; if (crash?.when === 'before') { w.engineDead = true; throw new Error('the engine ended here'); }
    await w.onKey?.(one, v); w.pressed.push(one);
    if (v.mode) { w.serverEnded = true; b.tmuxUp = false; return no('server exited unexpectedly'); }
    if (one.literal) type(v, one.keys); else for (const k of keys) press(v, k);
    if (crash) { w.engineDead = true; throw new Error('the engine ended here'); }
    return ok();
  }
  const read = b.box.exec;
  const exec = async (cmd, args = [], input) => {
    if (w.engineDead) throw new Error('the engine ended here'); // a dead engine reaches nothing any more; reborn() starts a new one
    if (SIGNALS.test(cmd) || (cmd === 'tmux' && ENDS.test(args[0]))) { w.signals.push([cmd, ...args]); return no('refused'); }
    if (cmd === 'tmux' && WRITES.has(args[0])) { b.calls.push([cmd, ...args]); return b.tmuxUp ? write(args, input) : no('no server running'); }
    if (cmd === 'tmux' && b.tmuxUp && args[0] === 'capture-pane') { b.calls.push([cmd, ...args]); const v = paneOf(args); if (v) await w.onLook?.(v);
      return !v || w.screenFails ? no("can't find pane") : ok(screenOf(v).map((l) => (args.includes('-J') || args.includes('-N') ? l : l.replace(/ +$/, ''))).join('\n') + '\n'); }
    if (cmd === 'tmux' && b.tmuxUp && /^(?:display-message|list-panes|lsp)$/.test(args[0])) {
      const fmt = args[0] === 'display-message' ? args.at(-1) : flag(args, '-F') ?? '#{pane_id}'; const one = flag(args, '-t') ? paneOf(args) : null; b.calls.push([cmd, ...args]);
      if (flag(args, '-t') && !one) return no("can't find pane"); if (b.failCmd?.(cmd, args)) return no('it did not work');
      return ok((one ? [one] : [...byPane.values()]).map((v) => { const s = screenOf(v), last = s.findLastIndex((l) => l === w.prompt(v) + v.line);
        const vars = { pane_id: v.pane.id, session_name: v.name, window_id: v.win, window_index: 0,
          pane_index: 0, pane_pid: v.pane.pid, pane_current_command: v.pane.cmd, pane_current_path: v.pane.cwd, pane_in_mode: v.mode, pane_mode: v.mode ? 'copy-mode' : '',
          pane_dead: v.dead, pane_input_off: v.off, session_attached: b.clients, cursor_x: alive(v) && !v.old ? 2 + v.box.length : [...w.prompt(v) + v.line].length,
            cursor_y: Math.max(0, last), pane_height: 50, pane_width: 200, pane_tty: '/dev/pts/9', alternate_on: v.screenNow ? 1 : 0, history_size: 0 };
        return fmt.replace(/#\{(\w+)\}/g, (_, k) => String(vars[k] ?? '')); }).join('\n') + '\n');
    }
    return read(cmd, args);
  };
  Object.assign(b.box, { exec, execIn: (cmd, args, input) => exec(cmd, args, input), sleep, now: () => at });
  // The numbers of plan 2.5 and check 2.
  Object.assign(b.config, { exitWaitSec: 60, startWaitSec: 60, parkLast: [], runsDir: b.runsDir, lockDir: join(b.home, 'locks') });

  // A real signal from this process would be the worst fault of all: it is caught here and counted.
  const real = process.kill; process.kill = (pid, sig) => { if (pid === process.pid) return real.call(process, pid, sig); w.signals.push(['process.kill', pid, sig]);
    const e = new Error('no such process'); e.code = 'ESRCH'; throw e; };
  t.after(() => { process.kill = real; b.end(); });
  w.reborn = () => { w.engineDead = false; w.crash = null; };
  w.keys = () => w.pressed.map((k) => k.keys);
  return w;
}

// ---------------------------------------------------------------- the two modules, opened as the engine opens them
export const LINE = '# HANDOVER H-20261224-231500-a1b2 PARKED. Do not start claude here. See /runs/H-20261224-231500-a1b2/CARD.txt';
export const say = (code, { names = 'unknown' } = {}) => ({ code, level: 'FAIL', words: `made-up words for ${code}: ${names}`, fix: 'made-up fix' });
export async function open(w, { line = LINE, config = {} } = {}) {
  const [K, P] = await Promise.all(['keys', 'park'].map((n) => import(new URL(`../../../src/handover-${n}.mjs`, import.meta.url))));
  const c = { ...w.config, ...config }, keys = K.openKeys({ box: w.box, config: c, sleep: w.sleep });
  return { keys, park: P.openPark({ box: w.box, keys, config: c, say, sleep: w.sleep, parkedLine: line }) };
}
// One try to park. An act that does not reach its proof throws (the contract); what it threw is kept.
// resting = the helpers of the row that run, as the idle proof hands them over (rework3.md, 6), or as the test says.
export async function tryPark(w, v, opts) {
  const { park } = await open(w, opts), p = park.park(v.row), from = w.clock();
  try { return { ok: true, value: await p.act({ resting: opts?.resting ?? v.row.agents.filter((a) => a.running).map((a) => a.id) }), ms: w.clock() - from, probe: await p.probe() }; }
  catch (e) { return { ok: false, code: e.code, state: e.state, text: `${e.message} ${e.reason}`, ms: w.clock() - from, probe: w.engineDead ? null : await p.probe() }; }
}
// True of every parking, good or bad: no signal, the tmux server lives, Claude was told nothing but /exit, and the only menu line
// ever chosen is "Exit and stop tasks", once at most. A shell ran nothing but the parked line.
export function faults(w, line = LINE) {
  const bad = []; if (w.signals.length) bad.push(`signal: ${JSON.stringify(w.signals)}`); if (w.serverEnded) bad.push('a key went into copy mode');
    if (w.told.length) bad.push(`Claude was told: ${JSON.stringify(w.told)}`);
  if (w.picks.length > 1 || w.picks.some((p) => p !== 'Exit and stop tasks')) bad.push(`picked: ${JSON.stringify(w.picks)}`);
    if (w.ran.some((r) => r !== line)) bad.push(`the shell ran: ${JSON.stringify(w.ran)}`);
  return bad;
}
