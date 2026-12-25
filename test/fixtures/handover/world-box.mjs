// A made-up world for whole handover runs (T-0247, HND-T50 to T55). It lives in the test process and outlives the engine, which
// runs in a process of its own (world-engine.mjs) and may be killed at any point. Real modules run on top of it, no stand-ins.
// - Sessions: a small Claude in each pane answers keys, writes its transcript and its packet, exits, and starts again from the shell.
// - Accounts: a temp folder of sign-ins and a profile server on 127.0.0.1. A sign-in that was renewed leaves the old one dead.
// - Time is made up: a wait of the engine moves the clock of the world, so an hour costs nothing.
// - Never touched: the real tmux, HOME, crontab, a real Claude or sign-in. The programs in PATH only note that somebody got out.
import { execFileSync, fork } from 'node:child_process';
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeBox, U } from './box.mjs';

export { U };
const ENGINE = fileURLToPath(new URL('./world-engine.mjs', import.meta.url));
const RULE = '─'.repeat(120), PROMPT = 'user@host:~/work$ ', FOOT = '  ⏵⏵ auto mode on (shift+tab to cycle)';
const spike = readFileSync(new URL('./spike-exit-menu-helper.txt', import.meta.url), 'utf8').replace(/\n+$/, '').split('\n');
const MENU = spike.slice(spike.findIndex((l) => l.startsWith('───')));
const WRITES = new Set(['send-keys', 'load-buffer', 'paste-buffer', 'delete-buffer', 'set-buffer']);
export const HOUR = 3_600_000;
export const tokenOf = (account, n) => `tok-${account}-${n}`;
export const cred = (token, { expiresAt = Date.now() + 200 * HOUR } = {}) => JSON.stringify({ claudeAiOauth: { accessToken: token, refreshToken: `ref-${token}`, expiresAt, subscriptionType: 'max' } });

// sessions: [{ name, args, folder, helper: 'none' | 'resting' | 'working', kids }]
export const THREE = [
  { name: 'oak', args: ['--remote-control', 'box-oak', '--model', 'opus[1m]'], folder: 'code/plum press' },
  { name: 'ash', args: ['--permission-mode', 'auto'], folder: 'code/hive', kids: 1 },
  { name: 'elm', args: [], folder: 'code/hive' }];
export const TWO = [THREE[0], THREE[2]];

export async function makeWorld(t, { sessions = THREE, config = {}, limit = false, aheadMs = 0 } = {}) {
  const b = makeBox({ root: 'hnd-world-' }); let at = Date.now() + aheadMs, seq = 0; const due = [];
  const w = { b, home: b.home, runsDir: b.runsDir, file: join(b.top, 'desk.sqlite'), sessions: new Map(), units: [], pressed: [], ran: [], told: [], picks: [], bad: [], buffers: {}, opens: [], exits: [],
    dead: new Set(), down: false, asked: [], limit, dieAt: null, onStart: null, onEngine: null, onTold: null, noStart: new Set(), mute: new Set(), refuseExit: new Set(), log: [], extra: [], stops: 0, clock: () => at };
  const bin = join(b.top, 'bin'), slots = join(b.home, '.claude-accounts'), live = join(b.claudeDir, '.credentials.json'), flowFile = join(b.claudeDir, 'hooks', 'chain-flow');
  const escaped = join(b.top, 'escaped.log'); for (const d of [bin, slots, join(b.claudeDir, 'hooks'), join(b.claudeDir, 'skills')]) mkdirSync(d, { recursive: true, mode: 0o700 });
  for (const n of ['tmux', 'systemd-run', 'systemctl', 'crontab', 'ps', 'claude', 'pkill', 'kill']) { writeFileSync(join(bin, n), `#!/bin/bash\necho "${n} $*" >> '${escaped}'\nexit 1\n`); chmodSync(join(bin, n), 0o755); }
  Object.assign(w, { slots, live, flowFile }); writeFileSync(flowFile, 'advanced2\n'); writeFileSync(join(b.claudeDir, 'CLAUDE.md'), 'made-up rules\n'); writeFileSync(join(b.claudeDir, 'skills', 'one.md'), 'made-up skill\n');

  // ---------------------------------------------------------------- time
  const later = (ms, fn) => { due.push({ at: at + ms, n: seq++, fn }); due.sort((x, y) => x.at - y.at || x.n - y.n); };
  const advanceTo = (to) => { while (due.length && due[0].at <= to) { const d = due.shift(); at = Math.max(at, d.at); d.fn(); } at = Math.max(at, to); };
  w.later = later; w.pass = (sec) => advanceTo(at + sec * 1000);
  const stamp = (path) => { const s = at / 1000; try { utimesSync(path, s, s); } catch { /* gone */ } };
  const put = (path, text, how = writeFileSync) => { how(path, text); stamp(path); };

  // ---------------------------------------------------------------- accounts
  const server = createServer((req, res) => { res.setHeader('connection', 'close'); // a kept connection has timers of its own beside the made-up clock
    const tok = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? ''; w.asked.push(tok); const who = /^tok-([a-z]+)-\d+$/.exec(tok)?.[1];
    if (w.down) { res.writeHead(503); return res.end('{}'); }
    if (!who || w.dead.has(tok) || w.dead.has(who)) { res.writeHead(401); return res.end('{}'); }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ account: { uuid: `uuid-${who}`, email: `${who}@orchard.example` } }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); w.profileUrl = `http://127.0.0.1:${server.address().port}/profile`;
  const { createHash } = await import('node:crypto'); const sha = (s) => createHash('sha256').update(s).digest('hex');
  w.newest = {}; // account -> its one sign-in that still works
  w.putSlot = (account, n = 1, { ids = true, slot = account, ...more } = {}) => {
    writeFileSync(join(slots, `${slot}.json`), cred(tokenOf(account, n), more), { mode: 0o600 });
    writeFileSync(join(slots, `${slot}.meta`), JSON.stringify({ ids: ids ? [`u:${sha(`uuid:uuid-${account}`)}`, `e:${sha(`email:${account}@orchard.example`)}`] : [], token: sha(`token:${tokenOf(account, n)}`), email: null, plan: 'max', addedAt: '2026-12-20T10:00:00.000Z' }), { mode: 0o600 });
    w.newest[account] = tokenOf(account, n); };
  w.tokenIn = (path) => { try { return JSON.parse(readFileSync(path, 'utf8')).claudeAiOauth.accessToken; } catch { return null; } };
  w.slotToken = (name) => w.tokenIn(join(slots, `${name}.json`)); w.liveToken = () => w.tokenIn(live); w.liveAccount = () => /^tok-([a-z]+)-/.exec(w.liveToken() ?? '')?.[1] ?? null;
  // Claude renews its sign-in: a new one in the live file, and the old one stops to work. This is what no slot knows about.
  w.renew = () => { const m = /^tok-([a-z]+)-(\d+)$/.exec(w.liveToken() ?? ''); if (!m) return; w.dead.add(m[0]); w.newest[m[1]] = tokenOf(m[1], Number(m[2]) + 1); writeFileSync(live, cred(w.newest[m[1]]), { mode: 0o600 }); };
  // The owner signs in by hand: claude /login puts a new sign-in live and saves it nowhere.
  w.login = (account) => { const n = Number(/(\d+)$/.exec(w.newest[account] ?? '0')[1]) + 1; w.dead.delete(account); w.newest[account] = tokenOf(account, n); writeFileSync(live, cred(w.newest[account]), { mode: 0o600 }); };
  // The sign-ins that work and can be found nowhere on this machine any more. A new one may be under any name.
  w.lost = () => { const kept = new Set([w.liveToken(), ...readdirSync(slots).filter((f) => /\.json/.test(f)).map((f) => w.tokenIn(join(slots, f)))]); return Object.values(w.newest).filter((x) => !kept.has(x)); };
  w.putSlot('amber', 1); w.putSlot('beryl', 1); writeFileSync(join(slots, '.current'), 'amber\n', { mode: 0o600 }); writeFileSync(live, cred(tokenOf('amber', 1)), { mode: 0o600 }); w.renew();

  // ---------------------------------------------------------------- processes and transcripts
  const statOf = (p, tpgid) => { writeFileSync(join(b.procDir, String(p.pid), 'stat'), `${p.pid} (${p.comm}) ${p.stat[0]} ${p.ppid} ${p.pid} ${p.sid} 34816 ${tpgid} 4194304 0 0 0 0 ${p.utime} ${p.stime} 0 0 20 0 1 0 ${p.start} 1000000 100 ${'0 '.repeat(28)}\n`); };
  const front = (v, p, cmd) => { v.pane.cmd = cmd; for (const q of [v.shell, v.main]) if (q && b.procs.has(q.pid)) statOf(q, p.pid); };
  const drop = (pid) => { b.procs.delete(pid); rmSync(join(b.procDir, String(pid)), { recursive: true, force: true }); };
  const transcriptOf = (v) => join(b.folderOf(v.cwd), `${v.id}.jsonl`);
  const write = (v, o) => put(transcriptOf(v), `${JSON.stringify({ timestamp: new Date(at).toISOString(), sessionId: v.id, ...o })}\n`, appendFileSync);
  const says = (v, text) => { v.said.push(text); write(v, { type: 'assistant', message: { role: 'assistant', model: 'claude-opus-made-up', stop_reason: 'end_turn', content: [{ type: 'text', text }] } }); v.talk = [...v.talk, `● ${text.split('\n')[0]}`, '']; };
  const setFile = (v, more = {}) => { Object.assign(v.sf, { statusUpdatedAt: at, updatedAt: at, ...more }); put(join(b.sessionsDir, `${v.main.pid}.json`), JSON.stringify({ pid: v.main.pid, version: '2.1.329', kind: 'interactive', procStart: String(v.main.start), ...v.sf })); };
  const up = (v) => Boolean(v.main) && b.procs.has(v.main.pid) && !v.shut;
  w.up = (name) => up(w.sessions.get(name)); w.allUp = () => [...w.sessions.values()].every(up); w.noneUp = () => ![...w.sessions.values()].some(up);
  w.transcript = (name) => readFileSync(transcriptOf(w.sessions.get(name)), 'utf8');

  // A Claude comes up in a pane: it reads the live sign-in once, and its file says idle a moment later.
  function claudeUp(v, args, cwd, { first = false } = {}) {
    const argv = ['/opt/node/bin/claude', ...args], i = args.indexOf('--resume'), id = i < 0 ? null : args[i + 1]; const others = [...w.sessions.values(), ...w.extra].filter((x) => up(x) && x.idNow === id && x !== v);
    if (!first && others.length) w.bad.push(`conversation opened twice: ${v.name}`);
    v.main = b.proc(v.shell.pid, argv, { cwd, stat: 'Sl+' }); v.shut = false; v.old = null; v.box = ''; v.menu = null; v.busy = 0; v.idNow = id; v.account = w.liveToken(); v.kids = [];
    for (let k = 0; k < (v.spec.kids ?? 0); k++) v.kids.push(b.proc(v.main.pid, ['node', '/opt/tools/server.js'], { ticks: 30 }));
    front(v, v.main, 'claude'); v.sf = { sessionId: id, cwd, startedAt: first ? at - 60_000 : at, status: 'idle', tmux: v.key };
    if (first) setFile(v); else { w.opens.push({ name: v.name, id, args: args.filter((_, k) => k !== i && k !== i + 1), cwd, token: v.account, flow: w.flow(), at }); later(600, () => { if (up(v)) { setFile(v); w.onStart?.(v); } }); }
  }
  function claudeDown(v, ms = 700) {
    if (v.leaving) return; v.leaving = true; const main = v.main;
    later(Math.max(0, ms - 650), () => rmSync(join(b.sessionsDir, `${main.pid}.json`), { force: true }));
    later(ms, () => { v.old = [...v.talk, '', 'Resume this session with:', `claude --resume ${v.id}`]; for (const k of v.kids) drop(k.pid); drop(main.pid); Object.assign(v, { leaving: false, shut: true, menu: null, box: '', line: '', kids: [] }); front(v, v.shell, 'bash'); w.exits.push(v.name); w.onExit?.(v.name); });
  }
  let n = 0;
  for (const spec of sessions) {
    n++; const cwd = join(b.home, spec.folder), id = U(n); mkdirSync(cwd, { recursive: true }); const pane = b.pane(spec.name, { cwd });
    const v = { spec, name: spec.name, id, cwd, args: spec.args, pane, shell: b.procs.get(pane.pid), key: `${spec.name}:@${n}.${pane.id}`, line: '', box: '', kids: [], talk: ['❯ say ok', '', '● ok', ''], said: [], got: [], mode: 0, shells: [] };
    w.sessions.set(spec.name, v); mkdirSync(b.folderOf(cwd), { recursive: true }); write(v, { type: 'user', message: { role: 'user', content: `count the plums of ${spec.name}` } }); says(v, 'counted');
    v.talk = ['❯ say ok', '', '● ok', '']; v.said = []; claudeUp(v, ['--resume', id, ...spec.args], cwd, { first: true });
    if ((spec.helper ?? 'none') !== 'none') {
      const dir = join(b.folderOf(cwd), id, 'subagents'), log = join(dir, 'agent-a1111111111111111.jsonl'); mkdirSync(dir, { recursive: true });
      put(join(dir, 'agent-a1111111111111111.meta.json'), JSON.stringify({ agentType: 'general-purpose', description: 'count the pears' })); put(log, `${JSON.stringify({ type: 'user', message: { role: 'user', content: 'count' } })}\n`);
      v.helper = spec.helper; setFile(v, { status: 'busy' });
      const work = () => { if (up(v) && v.helper === 'working') { put(log, `${JSON.stringify({ type: 'user', message: { role: 'user', content: 'more' } })}\n`, appendFileSync); later(5000, work); } }; if (spec.helper === 'working') later(5000, work);
    }
  }

  // ---------------------------------------------------------------- what a Claude does with a message
  function hears(v, text) {
    const kind = /^HANDOVER \S+: cancelled/m.test(text) ? 'cancel' : /^HANDOVER \S+: resume/m.test(text) ? 'resume' : /PACKET WRITTEN/.test(text) ? 'pause' : 'other';
    const m = { name: v.name, kind, text, run: /HANDOVER (H-\d{8}-\d{6}-[0-9a-f]{4})/.exec(text)?.[1] ?? null, pid: v.main.pid, at, era: w.era ?? 0 }; v.got.push(m); w.told.push(m); w.onTold?.(m);
    if (w.told.filter((x) => x.name === v.name && x.kind === kind && x.run === m.run && x.pid === m.pid && x.era === m.era).length > 1) w.bad.push(`${kind} text twice: ${v.name}`);
    write(v, { type: 'user', message: { role: 'user', content: text } }); setFile(v, { status: 'busy' }); v.busy = 1;
    const done = (reply) => { if (!up(v)) return; v.busy = 0; if (reply) says(v, reply); setFile(v, { status: v.helper ? 'busy' : 'idle' }); };
    if (w.limit && v.account?.startsWith('tok-amber-')) return later(400, () => done('You have reached your usage limit.'));
    if (w.dead.has(v.account) && !w.dead.has(w.liveToken())) v.account = w.liveToken(); // refused: Claude reads the file again, where another one renewed it
    if (!v.account || w.dead.has(v.account) || w.dead.has(/^tok-([a-z]+)-/.exec(v.account ?? '')?.[1])) return later(400, () => done('API Error: 401. Please run /login.'));
    if (w.mute.has(`${v.name} ${kind}`)) return later(800, () => done('ok'));
    if (kind === 'pause') {
      const path = /^3\. Write (\/.+\.md)\. /m.exec(text)?.[1], head = /^# HANDOVER PACKET .+$/m.exec(text)?.[0], end = /^## END .+$/m.exec(text)?.[0], reply = /reply with one line only: (.+)$/m.exec(text)?.[1]; if (v.helper) v.helper = null;
      later(4000, () => { if (!up(v)) return; try { put(path, [head, '## STATUS', 'ticket: none', 'branch: none', 'sha: none', `done: the plums of ${v.name}`, 'doing: nothing', '## NEXT', `1. count the pears of ${v.name}`, '## AGENTS', 'none', '## WORKFLOWS', 'none', '## CRONS', 'none', '## BACKGROUND', 'none', '## OWNER QUESTIONS', 'none', '## LAST REPLIES', 'none', end, ''].join('\n')); } catch (e) { w.bad.push(`no place for the packet: ${v.name} ${e.code}`); } });
      return later(5000, () => done(reply));
    }
    if (kind === 'resume') {
      const path = /^1\. Read your packet (\/.+\.md)\. /m.exec(text)?.[1]; let packet = null; try { packet = readFileSync(path, 'utf8'); } catch { /* below */ } m.packet = path; m.read = packet;
      const line = /exactly:\n(.+)$/m.exec(text)?.[1]; return later(3000, () => done(packet ? `${line}\n1. ${/^## NEXT\n(?:1\. )?(.+)$/m.exec(packet)?.[1]}` : 'I cannot find my packet.'));
    }
    return later(1000, () => done('ok'));
  }

  // ---------------------------------------------------------------- the shell of a pane
  const heard = join(b.top, 'heard'), stub = join(b.top, 'stub'); mkdirSync(stub); symlinkSync('/bin/bash', join(stub, 'bash')); symlinkSync('/bin/true', join(stub, 'true'));
  writeFileSync(join(stub, 'claude'), `#!/bin/bash\n{ pwd -P; for a in "$@"; do printf '%s\\0' "$a"; done; } >> '${heard}'\n`); chmodSync(join(stub, 'claude'), 0o755);
  function shellRuns(v, line) {
    if (!line.trim()) return; w.ran.push({ name: v.name, line }); if (line.startsWith('#')) return;
    writeFileSync(heard, ''); try { execFileSync('bash', ['--norc', '--noprofile', '-c', line], { cwd: v.cwd, env: { PATH: `${stub}:/usr/bin:/bin`, HOME: b.home }, stdio: 'ignore', timeout: 60_000 }); } catch { w.bad.push(`the shell could not run a line: ${v.name}`); }
    const text = readFileSync(heard, 'utf8'), cut = text.indexOf('\n'); if (cut < 0) return w.bad.push(`the shell ran something else: ${v.name}`);
    if (w.noStart.has(v.name)) { v.old = [...(v.old ?? []), 'claude: it did not start']; return; }
    v.starting = true; later(300, () => { v.starting = false; claudeUp(v, text.slice(cut + 1).split('\0').slice(0, -1), text.slice(0, cut)); });
  }

  // ---------------------------------------------------------------- tmux: screens and keys
  const screenOf = (v) => {
    if (v.menu) return [...v.talk, ...v.menu]; if (!up(v)) return [...(v.old ?? []), ...v.shells, v.starting ? '' : PROMPT + v.line];
    const text = v.box.split('\n').length > 10 ? [`[Pasted text #1 +${v.box.split('\n').length} lines]`] : v.box.split('\n');
    return [...v.talk.slice(-12), ...(v.busy ? ['✻ Baking… (esc to interrupt)', ''] : v.helper ? ['✻ Waiting for 1 background agent to finish', ''] : []), RULE, ...text.map((l, i) => (i ? `  ${l}` : `❯ ${l}`)), RULE, ...(v.box === '/exit' ? ['  ❯ /exit    Exit the CLI'] : [FOOT])];
  };
  w.screen = (name) => screenOf(w.sessions.get(name)).join('\n');
  function enter(v) {
    if (!up(v)) { const line = v.line; v.line = ''; v.shells = [...v.shells, PROMPT + line]; return shellRuns(v, line); }
    const text = v.box; v.box = ''; if (v.busy) w.bad.push(`a key into a working session: ${v.name}`);
    if (text !== '/exit') return text.trim() ? hears(v, text) : undefined;
    if (w.refuseExit.has(v.name)) { v.menu = ['', RULE, '  Something new is asked here', '', '  ❯ 1. Leave it all', '    2. Stay', '', '  Enter to confirm · Esc to cancel']; return undefined; }
    if (v.helper) { v.menu = ['', ...MENU]; return undefined; } return claudeDown(v);
  }
  function type(v, text) {
    if (v.leaving || v.starting) { w.bad.push(`a key while nothing listens: ${v.name}`); return; }
    if (v.menu) { const line = v.menu.map((l) => /^\s*(?:❯\s*)?(\d)\.\s+(.*\S)\s*$/.exec(l)).find((m) => m?.[1] === text); if (!line) return void w.bad.push(`a wrong key in a menu: ${v.name}`); w.picks.push(line[2]); if (line[2] === 'Exit and stop tasks') { v.menu = null; v.helper = null; claudeDown(v); } return; }
    if (up(v)) v.box += text; else v.line += text;
  }
  const ok = (stdout = '') => ({ code: 0, stdout, stderr: '' }), no = (stderr) => ({ code: 1, stdout: '', stderr });
  const flag = (a, f) => { const i = a.indexOf(f); return i < 0 ? null : a[i + 1]; }; const shown = () => [...w.sessions.values(), ...w.extra].filter((v) => v.pane.id);
  const paneOf = (a) => { const x = flag(a, '-t') ?? '', name = x.replace(/^=/, '').replace(/:.*$/, ''); return shown().find((v) => (x.startsWith('%') ? v.pane.id === x : v.name === name)); };
  const isWrite = (cmd, a) => (cmd === 'tmux' ? WRITES.has(a[0]) || /^(?:kill|respawn|new|run|if|pipe|source|set)/.test(a[0]) : ['systemd-run', 'kill', 'pkill'].includes(cmd)); w.isWrite = isWrite;
  function writeTmux(a, input) {
    if (!WRITES.has(a[0])) { w.bad.push(`tmux ${a[0]}`); return no('refused'); }
    if (a[0] === 'load-buffer') { w.buffers[flag(a, '-b')] = String(input ?? ''); return ok(); } if (a[0] === 'delete-buffer') { delete w.buffers[flag(a, '-b')]; return ok(); }
    const v = paneOf(a); if (!v) return no("can't find pane"); if (v.mode) { w.bad.push('a key into copy mode'); return no('server exited unexpectedly'); }
    if (a[0] === 'paste-buffer') { const text = w.buffers[flag(a, '-b')]; if (text === undefined) return no('no buffer'); if (a.includes('-d')) delete w.buffers[flag(a, '-b')]; if (!up(v)) w.bad.push(`a message pasted into a shell: ${v.name}`); w.pressed.push({ name: v.name, keys: text, paste: true }); type(v, text); return ok(); }
    const keys = a.slice(1).filter((x, i, all) => x !== '-t' && all[i - 1] !== '-t' && x !== '-l'); w.pressed.push({ name: v.name, keys: keys.join(' '), paste: false });
    for (const k of keys) { if (a.includes('-l')) type(v, k); else if (k === 'Enter') enter(v); else if (k === 'C-u') { if (up(v)) w.bad.push(`C-u in Claude: ${v.name}`); v.line = ''; } else w.bad.push(`key ${k}`); } return ok();
  }
  w.exec = async (cmd, args = [], input) => {
    w.onExec?.(cmd, args);
    at += 5; advanceTo(at); if (cmd === 'systemd-run' || cmd.endsWith('/systemd-run')) return launchUnit(args);
    if (cmd === 'systemctl') return ok(args.includes('is-active') ? (w.unit ? 'active\n' : 'inactive\n') : 'running\n');
    if (cmd === 'tmux' && !b.tmuxUp && args[0] !== '-V' && !/^new/.test(args[0])) return no('no server running on /tmp/made-up');
    if (cmd === 'tmux' && /^(?:new-session|new|new-window|neww)$/.test(args[0])) return newWindow(args, false);
    if (cmd === 'tmux' && args[0] === 'set-option' && paneOf(args)) { (w.options ??= []).push(args.slice(1)); return ok(); }
    if (cmd === 'tmux' && args[0] === 'has-session') return paneOf(args) ? ok() : no("can't find session");
    if (cmd === 'tmux' && ['list-sessions', 'ls'].includes(args[0])) return ok(shown().map((v) => `${(flag(args, '-F') ?? '#{session_name}').replace(/#\{(\w+)\}/g, (_, k) => ({ session_name: v.name, session_attached: 0, session_windows: 1 })[k] ?? '')}\n`).join(''));
    if (isWrite(cmd, args)) { if (cmd !== 'tmux') { w.bad.push(`a signal: ${cmd}`); return no('refused'); } return writeTmux(args, input); }
    if (cmd === 'tmux' && args[0] === 'capture-pane') { const v = paneOf(args); return v ? ok(`${screenOf(v).map((l) => (args.includes('-J') ? l : l.replace(/ +$/, ''))).join('\n')}\n`) : no("can't find pane"); }
    if (cmd === 'tmux' && ['display-message', 'list-panes'].includes(args[0])) {
      const fmt = args[0] === 'list-panes' ? flag(args, '-F') : args.at(-1); const list = flag(args, '-t') ? [paneOf(args)] : shown(); if (!b.tmuxUp) return no('no server running on /tmp/made-up'); if (list.some((v) => !v)) return no("can't find pane");
      return ok(list.map((v, i) => { const vars = { pane_id: v.pane.id, session_name: v.name, window_id: `@${i + 1}`, window_index: 0, pane_index: 0, pane_pid: v.pane.pid, pane_current_command: v.pane.cmd, pane_current_path: v.cwd, pane_in_mode: v.mode, pane_dead: 0, pane_input_off: 0 };
        vars.window_id = v.key.split(':')[1].split('.')[0]; return `${fmt.replace(/#\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''))}\n`; }).join(''));
    }
    return b.box.exec(cmd, args);
  };

  // ---------------------------------------------------------------- the whole machine stops: no process, no tmux server; the files stay
  let panes = 0; // a new tmux server counts its panes from 0 again, so an old number can be the pane of somebody else
  w.machineStop = () => {
    try { w.child?.kill('SIGKILL'); } catch { /* gone */ } if (w.unit) w.unit.tries = 9; w.stops++; due.length = 0; for (const pid of [...b.procs.keys()]) drop(pid); b.proc(1, ['/sbin/init']);
    b.tmuxUp = false; b.clients = 0; panes = 0; w.extra.length = 0; w.buffers = {}; for (const f of existsSync(w.config.lockDir) ? readdirSync(w.config.lockDir) : []) stamp(join(w.config.lockDir, f));
    for (const v of w.sessions.values()) { Object.assign(v, { shut: true, leaving: false, starting: false, box: '', line: '', menu: null, kids: [], busy: 0, helper: null, old: [], shells: [], odd: false }); v.pane = { ...v.pane, id: null, pid: 0, cmd: '' }; } at += 180_000;
  };
  // tmux new-session and new-window. by hand = a person typed it; the engine may not begin a server: it would end with the engine's service.
  function newWindow(args, byHand) {
    if (!b.tmuxUp) { if (!byHand) { w.bad.push('the engine began a tmux server inside its own service'); return no('refused'); } if (!args[0].startsWith('new-s') && args[0] !== 'new') return no('no server running'); b.tmuxUp = true; }
    const opt = {}, rest = []; for (let i = 1; i < args.length; i++) { if (/^-[sctnxyFe]$/.test(args[i])) opt[args[i][1]] = args[++i]; else if (!/^-[dPAD]+$/.test(args[i])) rest.push(args[i]); }
    const inOld = /^neww|^new-w/.test(args[0]), name = inOld ? opt.t?.replace(/^=/, '').replace(/:.*$/, '') : opt.s ?? 'none'; if (!inOld && shown().some((v) => v.name === name)) return no(`duplicate session: ${name}`);
    const known = w.sessions.get(name), cwd = opt.c ?? b.home, k = panes++; let v = known && !known.pane.id ? known : null; if (!v) { v = { spec: {}, name, id: null, args: [], kids: [], talk: [], said: [], got: [], mode: 0, cwd }; w.extra.push(v); }
    v.shell = b.proc(1, ['-bash'], { cwd, stat: 'Ss' }); v.pane = { id: `%${k}`, session: name, window: '0.0', pid: v.shell.pid, cmd: 'bash', cwd, text: '' }; Object.assign(v, { key: `${name}:@${k}.%${k}`, at: cwd, line: '', box: '', old: [], shells: [], shut: true, main: null }); statOf(v.shell, v.shell.pid);
    if (!args.includes('-d') && byHand) b.clients = 1;
    if (rest.length && rest.join(' ') !== 'exec bash -l') { if (!byHand) w.bad.push('the engine started a program with the window, not a plain shell'); // the window hides what runs below its first program
      writeFileSync(heard, ''); try { execFileSync('/bin/bash', ['--norc', '-c', rest.join(' ').replace(/bash -lc/g, 'bash -c').replace(/exec bash( -l)?/g, 'true')], { cwd, env: { PATH: stub, HOME: b.home }, stdio: 'ignore' }); } catch { /* nothing was heard */ }
      const text = readFileSync(heard, 'utf8'), cut = text.indexOf('\n'); if (cut >= 0) { claudeUp(v, text.slice(cut + 1).split('\0').slice(0, -1), text.slice(0, cut)); v.odd = true; v.pane.cmd = 'bash'; writeFileSync(join(b.procDir, String(v.main.pid), 'stat'), readFileSync(join(b.procDir, String(v.main.pid), 'stat'), 'utf8').replace(/^(\d+ \(.*\) \S \d+) \d+/, `$1 ${v.shell.pid}`)); } }
    const vars = { pane_id: v.pane.id, session_name: name, pane_pid: v.pane.pid, window_id: `@${k}`, window_index: 0, pane_index: 0 }; return ok(args.some((a) => /^-[dAD]*P/.test(a)) ? `${(opt.F ?? '#{session_name}:0.').replace(/#\{(\w+)\}/g, (_, x) => String(vars[x] ?? ''))}\n` : '');
  }
  // A person types one line of the page or the papers in a shell of his own; a real bash cuts it into words, only tmux and systemd-run answer.
  const byHand = join(b.top, 'by-hand'); mkdirSync(byHand); const calls = join(b.top, 'by-hand.log');
  writeFileSync(join(byHand, 'tmux'), `#!/bin/bash\n{ for a in "$@"; do printf '%s\\0' "$a"; done; printf '\\n'; } >> '${calls}'\n`); writeFileSync(join(byHand, 'systemd-run'), '#!/bin/bash\nwhile [ $# -gt 0 ] && [ "$1" != tmux ]; do shift; done; [ $# -gt 0 ] && "$@"\n'); for (const n of ['tmux', 'systemd-run']) chmodSync(join(byHand, n), 0o755);
  // The two scripts of the start of the machine, as the config names them: one begins the server, the other attaches its keeper.
  w.typeInShell = (line) => {
    if (line === w.config.tmuxStart) { if (!b.tmuxUp) newWindow(['new-session', '-d', '-s', 'dev-desk'], true); w.pass(10); return true; }
    if (line === w.config.keeperStart) { if (b.tmuxUp) b.clients = 1; w.pass(10); return b.tmuxUp; }
    writeFileSync(calls, ''); try { execFileSync('/bin/bash', ['--norc', '-c', line], { cwd: b.home, env: { PATH: byHand, HOME: b.home, UID: String(process.getuid()) }, stdio: 'ignore' }); } catch { return false; }
    const out = readFileSync(calls, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\0').slice(0, -1)); let fine = out.length > 0;
    for (const a0 of out) { let a = a0; while (/^-[LSf]$/.test(a[0])) a = a.slice(2); let r = ok(); if (/^new/.test(a[0])) r = newWindow(a, true); else if (/^attach/.test(a[0] ?? '')) { if (b.tmuxUp && (!a.includes('-t') || paneOf(a))) b.clients = 1; else r = no('no'); } else if (!b.tmuxUp && a[0] !== 'start-server') r = no('no server'); if (r.code) fine = false; }
    w.pass(10); return fine;
  };
  w.typeInWindow = (name, line) => { const v = w.sessions.get(name); if (!v.pane.id || up(v)) return false; shellRuns(v, line); w.pass(10); return up(v); };
  w.keeperUp = () => { if (!b.tmuxUp) newWindow(['new-session', '-d', '-s', 'keeper'], true); b.clients = 1; }; // what the server does at its start, when nobody wrote down how

  // ---------------------------------------------------------------- the engine as a user service, in a process of its own
  w.config = { enabled: true, send: true, park: true, runsDir: b.runsDir, beatSec: 10, beatStaleSec: 60, loadMax: 18, loadWaitMin: 30, parkLast: ['elm'], pilot: null, proofLock: b.proofLock, typerFiles: [], sumRoots: ['~/.claude/skills', '~/.claude/hooks', '~/.claude/CLAUDE.md'], historyMax: 50,
    idleQuietSec: 120, idleCpuTicks: 100, busyCommands: ['vitest', 'pnpm', 'docker', 'git push'], pollSec: 5, idleWaitMin: 10, strayWaitMin: 2, sumIgnore: [], pauseDeliverMin: 8, packetMin: 5, exitWaitSec: 60, exitPollMs: 500, startWaitSec: 60, markerMin: 10, toProofMaxMin: 30, liveMinLeftMin: 30, batchSize: 3, zeroGapSec: 10, settleMs: 400,
    lockDir: join(b.home, '.cache/dev-desk/chat-locks'), inputLine: '^\\s*[\\u2502|]?\\s*[>\\u276f]\\s?(.*?)\\s*[\\u2502|]?\\s*$', inputFrame: '^\\s*[\\u256d\\u2570]?\\u2500{10,}[\\u256e\\u256f]?\\s*$', ...config };
  w.shape = () => ({ home: b.home, claudeDir: b.claudeDir, procDir: b.procDir, runsDir: b.runsDir, projectsDir: b.projectsDir, sessionsDir: b.sessionsDir, slots, live, flowFile, profileUrl: w.profileUrl, file: w.file, config: w.config, now: at, load: b.loadNow });
  function launchUnit(args) {
    const unit = args.find((a) => a.startsWith('--unit='))?.slice(7), id = args.at(-1); w.units.push({ unit, id, args });
    if (w.unit) return { code: 1, stdout: '', stderr: `Failed to start transient service unit: Unit ${unit}.service already exists.` };
    w.unit = { unit, id, tries: 0 }; w.unit.end = supervise(w.unit, id).finally(() => { w.unit = null; }); return ok();
  }
  // Restart=on-failure with a limit of 5: a killed engine is started again. Its beat must be old first, so the clock moves on.
  async function supervise(u, id) {
    for (;;) { const r = await engineProcess(id); w.log.push(...r.log); u.last = r; if (r.code === 0) return r; w.crashes = (w.crashes ?? 0) + 1; if (w.power) { w.power = false; w.machineStop(); return r; } if (++u.tries >= 5) return r; for (const f of existsSync(w.config.lockDir) ? readdirSync(w.config.lockDir) : []) stamp(join(w.config.lockDir, f)); w.pass(70); await w.onRestart?.(r); }
  }
  function engineProcess(id) {
    const ticks = join(b.top, 'ticks'); writeFileSync(ticks, ''); const dieAt = w.dieAt; w.dieAt = null;
    const env = { PATH: `${bin}:/usr/bin:/bin`, HOME: b.home, TMUX_TMPDIR: b.top, LANG: 'C.UTF-8', DESK_HOME: b.top, ...(process.env.HND_ACCOUNTS ? { HND_ACCOUNTS: process.env.HND_ACCOUNTS } : {}) };
    const p = fork(ENGINE, [id], { env, execArgv: ['--no-warnings'], stdio: ['ignore', 'pipe', 'pipe', 'ipc'], serialization: 'advanced' }); w.child = p; let err = '', out = ''; p.stderr.on('data', (d) => (err += d)); p.stdout.on('data', (d) => (out += d));
    const kill = setTimeout(() => { err += '\nthe world stopped an engine that ran for 120 s'; p.kill('SIGKILL'); }, 120_000);
    p.on('message', async (m) => { let r; try { if (m.op === 'exec') r = await w.exec(...m.args); else if (m.op === 'to') { advanceTo(m.args[0]); r = null; } else if (m.op === 'bad') w.bad.push(m.args[0]); } catch (e) { r = { code: 1, stdout: '', stderr: e.message }; w.bad.push(`world: ${e.stack}`); } if (p.connected) p.send({ n: m.n, r, now: at, load: b.loadNow }, () => {}); });
    p.send({ start: { ...w.shape(), dieAt, ticks, plan: w.plan ?? null } }); w.onEngine?.(p);
    return new Promise((r) => p.on('close', (code, signal) => { clearTimeout(kill); const seen = readFileSync(ticks, 'utf8').split('\n').filter(Boolean); w.ticks = seen; if (code !== 0 && signal !== 'SIGKILL') w.bad.push(`the engine broke: ${err.slice(-1500)}`); r({ code, signal, err, log: out.split('\n').filter(Boolean), ticks: seen, dieAt }); }));
  }
  w.settle = async () => { while (w.unit) await w.unit.end; };

  // ---------------------------------------------------------------- the owner: opens the same engine as the desk does
  const { openWorldEngine } = await import('./world-engine.mjs');
  w.engine = async () => openWorldEngine({ shape: w.shape(), exec: w.exec, now: () => at, load: () => b.loadNow });
  t.after(async () => { try { w.child?.kill('SIGKILL'); } catch { /* gone */ } if (w.unit) { w.unit.tries = 9; await w.unit.end.catch(() => {}); } server.closeAllConnections(); server.close(); b.end(); });

  // One order of the owner, given at the door; answers when the engine has stopped again.
  w.start = (o = {}) => w.order((e) => { const r = e.begin({ from: 'amber', to: 'beryl', flowAfter: 'advanced3', startedBy: 'owner', door: 'cli', dryRun: false, ...o }); return e.launch(r.id); });
  w.order = async (fn) => { const e = await w.engine(); try { const r = await fn(e, { by: 'owner', door: 'cli' }); await w.settle(); w.runId = r.id; return e.view(r.id); } finally { e.end(); } };
  for (const k of ['continue', 'abort', 'backOut', 'back', 'session']) w[k] = (more = {}, id = w.runId) => { if (more.asLive) w.era = (w.era ?? 0) + 1; return w.order((e, who) => e[k](k === 'back' ? null : id, { ...who, ...more })); };
  w.view = async (id = w.runId) => { const e = await w.engine(); try { return e.view(id); } finally { e.end(); } };
  w.history = async () => { const e = await w.engine(); try { return e.history(); } finally { e.end(); } };
  // What a person does at a pane himself, as the fix lines ask.
  w.hand = (name, what) => { const v = w.sessions.get(name); if (what === 'Enter') enter(v); else if (what === 'clear') { v.box = ''; v.line = ''; } else if (what === 'Esc') v.menu = null; w.pass(10); return v; };
  // One Claude ends at this moment, by itself: its process is gone, its window is there.
  w.die = (name) => { const v = w.sessions.get(name), main = v.main; rmSync(join(b.sessionsDir, `${main.pid}.json`), { force: true }); for (const k of v.kids) drop(k.pid); drop(main.pid); Object.assign(v, { leaving: false, shut: true, menu: null, box: '', line: '', kids: [], busy: 0, old: [...v.talk] }); front(v, v.shell, 'bash'); };
  // A Claude that belongs to no session. It works under the live sign-in, and it may renew it.
  w.stray = ({ renew = true } = {}) => { const top = b.proc(1, ['/usr/local/bin/nightjob'], { own: true }), p = b.proc(top.pid, ['/opt/node/bin/claude', '-p', 'sweep'], { cwd: b.home, stat: 'Sl' }); if (renew) w.renew(); return () => { drop(p.pid); drop(top.pid); }; };

  // ---------------------------------------------------------------- what must hold after any run, good or bad
  w.faults = () => {
    const bad = [...w.bad]; if (existsSync(escaped)) bad.push(`out of the world: ${readFileSync(escaped, 'utf8').trim()}`);
    if (w.lost().length) bad.push(`a sign-in is lost: ${w.lost().length}`); if (w.picks.some((x) => x !== 'Exit and stop tasks')) bad.push(`picked: ${w.picks}`);
    for (const v of w.sessions.values()) { if (v.box) bad.push(`text left in the box of ${v.name}`); if (v.line) bad.push(`text left on the shell line of ${v.name}`); }
    return bad;
  };
  // Text of the run in every place the engine writes to: no token, no address.
  w.leaks = () => { const out = []; const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (/(?:tok|ref-tok)-(?:amber|beryl)|@orchard\.example/.test(readFileSync(p, 'latin1'))) out.push(p); } }; walk(b.runsDir); for (const f of readdirSync(b.top).filter((x) => x.startsWith('desk.sqlite'))) if (/tok-(?:amber|beryl)|@orchard\.example/.test(readFileSync(join(b.top, f), 'latin1'))) out.push(f); return out; };
  w.hold = () => existsSync(join(b.runsDir, 'HOLD')); w.flow = () => readFileSync(flowFile, 'utf8').trim(); w.count = (kind, run = null) => w.told.filter((m) => m.kind === kind && (!run || m.run === run)).length;
  w.size = (name) => statSync(transcriptOf(w.sessions.get(name))).size;
  return w;
}
