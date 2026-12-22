// Stand-in for Claude in a real tmux pane (T-0210, CHT-T7, T13, T15 and the paste proof). Never a real session.
// It draws the look of the 2.1.329 input box, asks for bracketed paste, logs every byte it gets, and writes its own
// session file and transcript inside the scratch folder it is given. All words here are invented.
// Run: node fake-claude.mjs <folder>. The folder holds:
//   place.json  { id, tmux, name, cwd }  written by the test after the pane exists; the stand-in waits for it
//   ctl.json    { mode: "idle" | "busy" | "menu", draft, bracket, replyMs, reply, status, waitingFor, quietSubmit }  read every 25 ms
//   bytes.log   every byte that reached the pane, raw       events.log  one JSON line per thing it did
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = process.argv[2]; const at = (n) => join(DIR, n);
const read = (n, d) => { try { return JSON.parse(readFileSync(at(n), 'utf8')); } catch { return d; } };
const write = (file, v) => { writeFileSync(`${file}.tmp`, JSON.stringify(v)); renameSync(`${file}.tmp`, file); };
const event = (o) => appendFileSync(at('events.log'), JSON.stringify({ at: Date.now(), ...o }) + '\n');
while (!existsSync(at('place.json'))) await new Promise((r) => setTimeout(r, 20));
const place = read('place.json');
const stat = readFileSync(`/proc/${process.pid}/stat`, 'utf8'); const procStart = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19];
const sessions = join(DIR, '..', 'home', '.claude', 'sessions'); const projects = join(DIR, '..', 'home', '.claude', 'projects', 'made-up-project');
mkdirSync(sessions, { recursive: true }); mkdirSync(projects, { recursive: true });
const sessionFile = join(sessions, `${process.pid}.json`); const transcript = join(projects, `${place.id}.jsonl`);

let ctl = { mode: 'idle', draft: '', bracket: true, replyMs: 150, reply: 'The stand-in did it.', ...read('ctl.json', {}) };
let input = ctl.draft ?? ''; let working = false; let pasteOpen = false; let hold = Buffer.alloc(0); const said = ['Stand-in ready.']; let statusWas = ''; let statusAt = Date.now();
const mode = () => (working && ctl.mode === 'idle' ? 'busy' : ctl.mode);
function saveSession() {
  const status = ctl.status ?? { idle: 'idle', busy: 'busy', menu: 'waiting' }[mode()]; if (status !== statusWas) { statusWas = status; statusAt = Date.now(); }
  const waitingFor = ctl.waitingFor ?? (mode() === 'menu' ? 'permission prompt' : undefined);
  write(sessionFile, { pid: process.pid, sessionId: place.id, cwd: place.cwd, startedAt: 1, procStart, version: '2.1.329', kind: 'interactive', entrypoint: 'cli', tmux: place.tmux, messagingSocketPath: `${DIR}/peer.sock`, peerToken: 'made-up-peer-token', name: place.name, updatedAt: Date.now(), status, statusUpdatedAt: statusAt, bridgeSessionId: 'made-up-bridge', ...(waitingFor ? { waitingFor } : {}) });
}
const rowBase = () => ({ parentUuid: null, isSidechain: false, userType: 'external', cwd: place.cwd, sessionId: place.id, version: '2.1.329', timestamp: new Date().toISOString() });
const addRow = (o) => appendFileSync(transcript, JSON.stringify({ ...rowBase(), ...o }) + '\n');
if (!existsSync(transcript)) { addRow({ type: 'user', promptSource: 'typed', origin: { kind: 'human' }, message: { role: 'user', content: 'hello stand-in' } }); addRow({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'Stand-in ready.' }] } }); }

function draw() {
  const w = process.stdout.columns || 100; const rule = '\u2500'.repeat(w - 1); const out = [...said.slice(-12)];
  if (mode() === 'busy') out.push('', '\u273b Working\u2026 (3s \u00b7 esc to interrupt)');
  if (mode() === 'menu') out.push('', ' Do you want to proceed?', ' \u276f 1. Yes', "   2. Yes, and don't ask again", '   3. No', '', ' Esc to cancel');
  else {
    const lines = input.split('\n'); const shown = lines.length > 10 || input.length > 800 ? [`[Pasted text #1 +${lines.length - 1} lines]`] : lines;
    out.push('', rule, ...shown.map((l, i) => (i ? `  ${l}` : `\u276f\u00a0${l}`)), rule, '  ? for shortcuts');
  }
  process.stdout.write('\x1b[2J\x1b[H' + out.map((l) => l.replace(/[\x00-\x1f\x7f]/g, '?').slice(0, w - 1)).join('\r\n'));
}
function submit() {
  const text = input; input = ''; event({ did: 'submit', text }); if (ctl.quietSubmit) return draw(); // quietSubmit: Enter is lost, no transcript row
  said.push(`> ${text.split('\n')[0].slice(0, 60)}`); addRow({ type: 'user', promptSource: 'typed', origin: { kind: 'human' }, message: { role: 'user', content: text } });
  working = true; saveSession(); draw();
  setTimeout(() => { if (!working) return; addRow({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: ctl.reply }] } }); said.push(ctl.reply); working = false; saveSession(); draw(); }, ctl.replyMs);
}
function key(ch) {
  if (mode() === 'menu') { if (/[123]/.test(ch) || ch === '\r') event({ did: 'menu_answer', key: ch }); if (ch === '\x1b') event({ did: 'menu_denied' }); return; }
  if (ch === '\x1b') { event({ did: 'escape', mode: mode() }); if (mode() === 'busy') { working = false; ctl.mode = 'idle'; write(at('ctl.json'), { ...read('ctl.json', {}), mode: 'idle' }); } return; }
  if (ch === '\r') return submit(); // LF is a new line in the box, CR is the Enter key
  input += ch;
}
function take(buf) {
  appendFileSync(at('bytes.log'), buf); hold = Buffer.concat([hold, buf]); const START = '\x1b[200~'; const END = '\x1b[201~'; let s = hold.toString('latin1'); hold = Buffer.alloc(0);
  for (;;) {
    if (pasteOpen) { const e = s.indexOf(END); if (e < 0) { hold = Buffer.from(s, 'latin1'); return; } const body = Buffer.from(s.slice(0, e), 'latin1').toString('utf8'); pasteOpen = false; s = s.slice(e + END.length); if (mode() === 'menu') event({ did: 'paste_at_menu', chars: body.length }); else { event({ did: 'paste', text: body }); input += body; } continue; }
    const b = s.indexOf(START); const plain = Buffer.from(b < 0 ? s : s.slice(0, b), 'latin1').toString('utf8'); for (const ch of plain) key(ch); if (b < 0) break; pasteOpen = true; s = s.slice(b + START.length);
  }
  saveSession(); draw();
}
if (process.stdin.isTTY) process.stdin.setRawMode(true);
const brackets = () => process.stdout.write(ctl.bracket ? '\x1b[?2004h' : '\x1b[?2004l');
process.stdin.on('data', take); process.on('SIGCONT', () => { process.stdin.setRawMode(true); brackets(); draw(); }); process.stdout.on('resize', draw);
brackets(); saveSession(); draw(); event({ did: 'ready', pid: process.pid, sessionFile, transcript });
let last = JSON.stringify(read('ctl.json', {}));
setInterval(() => { const now = JSON.stringify(read('ctl.json', {})); if (now === last) return; last = now; const next = JSON.parse(now); if (next.draft !== undefined && next.draft !== ctl.draft) input = next.draft; ctl = { ...ctl, ...next }; if (next.mode === 'idle') working = false; brackets(); saveSession(); draw(); event({ did: 'ctl', n: next.n ?? null, mode: mode() }); }, 25);
