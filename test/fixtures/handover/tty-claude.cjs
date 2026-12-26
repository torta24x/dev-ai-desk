#!/usr/bin/env node
// A stand-in Claude for a real tmux pane (T-0247, HND-T80): an input box in raw mode, bracketed paste, a session file, /exit with the
// exit question when a helper runs. It draws what docs/handover-spike.md saw. Everything it hears goes to $HOME/heard.log. Not a real Claude.
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
const { HOME, TMUX_PANE } = process.env, args = process.argv.slice(2), id = args[args.indexOf('--resume') + 1] ?? 'none';
const say = (o) => fs.appendFileSync(path.join(HOME, 'heard.log'), `${JSON.stringify({ pid: process.pid, id, ...o })}\n`);
const helper = () => fs.existsSync(path.join(HOME, 'helper'));
const stat = fs.readFileSync('/proc/self/stat', 'latin1'), start = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19];
const place = execFileSync('tmux', ['display-message', '-p', '-t', TMUX_PANE, '#{session_name}:#{window_id}.#{pane_id}'], { encoding: 'utf8' }).trim();
const file = path.join(HOME, '.claude', 'sessions', `${process.pid}.json`); let box = '', menu = false, talk = ['● ok', ''], at = Date.now();
const mark = () => { fs.writeFileSync(`${file}.part`, JSON.stringify({ pid: process.pid, procStart: start, sessionId: id, cwd: process.cwd(), status: helper() ? 'busy' : 'idle', statusUpdatedAt: at, tmux: place })); fs.renameSync(`${file}.part`, file); };
const MENU = fs.readFileSync(path.join(__dirname, 'exit-menu.txt'), 'utf8').replace(/\n+$/, '').split('\n').filter((l, i, all) => i >= all.findIndex((x) => x.startsWith('───')));
function draw() {
  const wide = process.stdout.columns, rule = '─'.repeat(wide), lines = box.split('\n'), text = lines.length > 10 ? [`[Pasted text #1 +${lines.length} lines]`] : lines.flatMap((l) => l.match(new RegExp(`.{1,${wide - 4}}`, 'gu')) ?? ['']);
  const out = menu ? [...talk, ...MENU] : [...talk, ...(helper() ? ['✻ Waiting for 1 background agent to finish', ''] : []), rule, ...text.map((l, i) => `${i ? ' ' : '❯'} ${l}`), rule, ...(box === '/exit' ? ['  ❯ /exit    Exit the CLI'] : ['  ⏵⏵ auto mode on (shift+tab to cycle)'])];
  process.stdout.write(`\x1b[2J\x1b[H${out.join('\r\n')}`);
}
function leave() { fs.rmSync(file, { force: true }); process.stdout.write(`\x1b[?2004l\x1b[2J\x1b[HResume this session with:\r\nclaude --resume ${id}\r\n`); process.stdin.setRawMode(false); say({ did: 'left' }); process.exit(0); }
function key(k) {
  if (menu) { const line = MENU.map((l) => /^\s*(?:❯\s*)?(\d)\.\s+(.*\S)\s*$/.exec(l)).find((m) => m?.[1] === k); if (line) { say({ did: 'pick', line: line[2] }); if (line[2] === 'Exit and stop tasks') leave(); menu = false; } return; }
  if (k !== '\r') { box += k; return; } const text = box; box = ''; if (text === '/exit') { if (helper()) menu = true; else leave(); } else if (text) { say({ did: 'heard', text }); talk = ['❯ (a message)', '', '● ok', '']; at = Date.now(); mark(); }
}
let paste = null, held = ''; process.stdin.setRawMode(true); process.stdin.setEncoding('utf8'); process.stdout.write('\x1b[?2004h');
process.stdin.on('data', (chunk) => { let s = held + chunk; held = '';
  while (s) { const mark_ = paste === null ? '\x1b[200~' : '\x1b[201~', i = s.indexOf(mark_), j = s.lastIndexOf('\x1b'); let part = i >= 0 ? s.slice(0, i) : s;
    if (i < 0 && j >= 0 && mark_.startsWith(s.slice(j))) { held = s.slice(j); part = s.slice(0, j); }
    if (paste === null) for (const c of part) key(c); else paste += part.replace(/\r/g, '\n');
    if (i < 0) break; s = s.slice(i + mark_.length); if (paste === null) paste = ''; else { box += paste; paste = null; } } draw(); });
process.stdout.on('resize', draw); mark(); draw(); say({ did: 'ready', args, cwd: process.cwd() });
