// CHT-T7 [sev:critical] Dev Desk T-0210: the send and Stop against a real tmux, on its own socket, with a stand-in for Claude.
// Lead addendum 5: "if the tmux server cannot be asked, the pane is not exactly as expected, or any answer is not understood, nothing is typed"
// CHT-T7 s1 a hard text arrives as one turn, byte for byte; nothing in it acts as a key or a command.
// CHT-T7 s2 zero bytes: draft, busy, a menu, copy mode, a dead pane, a stopped Claude, a shell under its old box, a server that is gone.
// CHT-T7 s3 a menu that opens after the second look gets the paste at most: no key, no Enter, no choice made.
// CHT-T7 s4 why the guard is there: on this tmux a key into copy mode with no client ends the server.
// CHT-T7 s5 Stop: one Escape while it works; zero bytes at a menu.
// CHT-T7 s6 the proof script passes all its cases in stand-in mode, and that file does not open sending.
// CHT-T7 s7 every tmux call in the chat's tests, fixtures and scripts names its own socket.
// CHT-T7 s8 the whole way: the route, the sender, tmux, the chat, the history.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hasTmux, nap, tmuxBox, until } from './fixtures/chat/tmux-box.mjs';
import { PATTERNS, load } from './fixtures/chat/pane-sim.mjs';
import { PASS, chatDesk } from './fixtures/chat/chat-desk.mjs';

const skip = hasTmux ? false : 'tmux is not on this machine'; let n = 0;
async function rig(t, o = {}) {
  const box = tmuxBox(t); const c = await box.claude('one', o); const P = await load('src/chat-pane.mjs'); const pane = P.openChatPane({ exec: box.exec, execIn: box.execIn, ...PATTERNS, lockDir: join(box.dir, 'locks'), sessionsDir: join(box.home, '.claude/sessions'), settleMs: 200 }); const s = { pid: c.pid, sessionId: c.id, pane: c.pane };
  const send = async (text = 'hello', more = {}) => { const id = `P-${String(++n).padStart(4, '0')}`; const header = P.headerFor('owner1', id); const body = '\n' + P.cleanText(text); const r = await pane.deliver(s, { id, header, body, ...more }); return { ...r, whole: header + body }; };
  const silent = async (name, why, stopToo = true) => { const b = c.bytes().length; box.clear(); const r = await send('MUST-NOT-ARRIVE'); assert.equal(r.state, 'queued', name); if (why) assert.equal(r.why, why, name); if (stopToo) await pane.stop(s); assert.deepEqual(box.keys(), [], `${name}: zero send-keys and zero paste calls`); await nap(80); assert.equal(c.bytes().length, b, `${name}: zero bytes`); assert.equal(c.did('submit').length, 0, name); };
  return { box, c, pane, s, send, silent };
}

test('CHT-T7 s1 hard texts', { skip }, async (t) => {
  const { c, send, box } = await rig(t, { ctl: { replyMs: 60 } }); const texts = ['plain', '!touch made-up', '/clear', '# note', '; kill-server', '-x --help', 'a\x1b[201~\r!rm -rf made-up\x07\x03\x1a', '$(id) `id` #{pane_id} %7 \; "', '\u0928\u092e\u0938\u094d\u0924\u0947 \u{1f680} \u276f 1. Yes \uff01', 'one\n\ntwo\n  three\n', Array.from({ length: 200 }, (_, i) => `line ${i} `.padEnd(39, 'x')).join('\n')]; let turns = 0;
  for (const text of texts) { await until('idle', () => c.session().status === 'idle' && !c.screen().includes('esc to interrupt')); await nap(50); const r = await send(text); assert.deepEqual([r.state, r.why], ['sent', null], text.slice(0, 20)); turns++; await until('one turn', () => c.did('submit').length === turns, 10_000); assert.equal(c.did('submit').at(-1).text, r.whole, `byte for byte: ${text.slice(0, 20)}`); } await nap(100); assert.equal(c.did('submit').length, texts.length); const raw = c.bytes().toString('latin1'); assert.equal(raw.split('\x1b[201~').length - 1, texts.length, 'one end-of-paste mark for each'); assert.doesNotMatch(raw, /[\x00-\x09\x0b\x0c\x0e-\x1a\x1c-\x1f\x7f]/); assert.ok(box.alive()); assert.equal(box.raw('list-buffers'), '', 'no text stays in tmux');
});
test('CHT-T7 s2 zero bytes', { skip }, async (t) => {
  for (const [name, ctl, why] of [['draft', { draft: 'half a thought' }, 'draft'], ['busy', { mode: 'busy' }, 'busy'], ['a menu', { mode: 'menu' }, 'waiting'], ['a menu the file does not know', { mode: 'menu', status: 'idle', waitingFor: '' }, 'waiting'], ['busy on screen only', { mode: 'busy', status: 'idle' }, 'busy'], ['an unknown word', { status: 'thinking-hard' }]]) { const x = await rig(t, { ctl }); await x.silent(name, why, name !== 'busy'); }
  const m = await rig(t); m.box.raw('copy-mode', '-t', m.c.pane); await m.silent('copy mode', 'copy_mode'); assert.ok(m.box.alive(), 'the server is still there'); const sh = await rig(t, { viaShell: true }); process.kill(sh.c.pid, 'SIGSTOP'); await until('the shell is back', () => /made-up-shell\$\s*$/.test(sh.c.screen().trimEnd() + ' ')); assert.match(sh.c.screen(), /\u276f/, 'the old box is still on screen'); await sh.silent('a stopped Claude, a shell under its old box', 'not_running'); assert.doesNotMatch(sh.c.screen(), /MUST-NOT/); process.kill(sh.c.pid, 'SIGCONT'); await sh.silent('running again, but behind the shell', 'not_running'); process.kill(sh.c.pid, 'SIGKILL'); await nap(100); await sh.silent('Claude ended, its file stayed', 'not_running');
  const d = await rig(t); d.box.raw('set-option', '-t', 'one', 'remain-on-exit', 'on'); process.kill(d.c.pid, 'SIGKILL'); await until('a dead pane', () => d.box.raw('display-message', '-p', '-t', d.c.pane, '#{pane_dead}') === '1'); await d.silent('a dead pane', 'not_running'); const off = await rig(t); off.box.raw('select-pane', '-d', '-t', off.c.pane); await off.silent('input off', 'not_running'); const g = await rig(t); g.box.raw('kill-server'); g.box.clear(); assert.equal((await g.send()).state, 'queued'); await g.pane.stop(g.s); assert.deepEqual(g.box.keys(), [], 'the server is gone');
});
test('CHT-T7 s3 a menu opens between the look and the paste', { skip }, async (t) => {
  const { box, c, send } = await rig(t); let once = true; box.hooks.push(async (a) => { if (a[0] === 'load-buffer' && once) { once = false; await c.set({ mode: 'menu' }); } }); const r = await send('1\n2\n3\nyes'); assert.equal(r.state, 'stopped'); assert.deepEqual(box.keys().filter((k) => k.args[0] === 'send-keys'), [], 'zero send-keys'); await nap(100); assert.deepEqual([c.did('menu_answer'), c.did('menu_denied'), c.did('submit')], [[], [], []], 'no digit, no Enter, no Escape reached the menu as a key'); assert.ok(c.did('paste_at_menu').length <= 1);
  const y = await rig(t); let two = true; y.box.hooks.push(async (a) => { if (a[0] === 'paste-buffer' && two) { two = false; setTimeout(() => {}, 0); } else if (a[0] === 'capture-pane' && !two) await y.c.set({ mode: 'menu' }); }); const q = await y.send('x'); assert.equal(q.state, 'stopped', 'it opens after the paste'); assert.deepEqual([y.c.did('menu_answer'), y.c.did('submit')], [[], []]);
});
test('CHT-T7 s4 a key into copy mode with no client', { skip }, async (t) => {
  const box = tmuxBox(t); await box.claude('one'); const pane = box.raw('list-panes', '-F', '#{pane_id}'); assert.equal(box.raw('list-clients'), ''); box.raw('copy-mode', '-t', pane); try { box.raw('send-keys', '-t', pane, 'Escape'); } catch { /* the server ended under the call */ } await nap(200); if (hasTmux === 'tmux 3.0a') assert.equal(box.alive(), false, 'tmux 3.0a: every session of that server is gone'); else t.diagnostic(`${hasTmux}: server alive after it: ${box.alive()}`);
});
test('CHT-T7 s5 Stop', { skip }, async (t) => {
  const { box, c, pane, s } = await rig(t, { ctl: { mode: 'busy' } }); assert.equal((await pane.stop(s)).stopped, true); await until('the work stops', () => c.did('escape').length === 1); assert.deepEqual(box.keys().map((k) => k.args), [['send-keys', '-t', c.pane, 'Escape']]); assert.equal(c.bytes().toString('latin1'), '\x1b'); await c.set({ mode: 'menu' }); box.clear(); assert.equal((await pane.stop(s)).stopped, false); assert.deepEqual(box.keys(), []); assert.deepEqual(c.did('menu_denied'), [], 'Escape at a menu is an answer');
});
test('CHT-T7 s6 the proof script', { skip }, async (t) => {
  const { runProof } = await load('e2e/chat-paste-proof.mjs'); const dir = mkdtempSync(join(tmpdir(), 'cht-proof-')); t.after(() => rmSync(dir, { recursive: true, force: true })); const out = join(dir, 'chat-paste-proof.json'); const r = await runProof({ mode: 'stand-in', out, ...PATTERNS, log: () => {} }); assert.deepEqual(Object.entries(r.cases).filter(([, c]) => !c.ok).map(([k, c]) => `${k}: ${c.why}`), []); for (let i = 1; i <= 18; i++) assert.ok(r.cases[`P${i}`], `case P${i} ran`); const f = JSON.parse(readFileSync(out, 'utf8')); assert.deepEqual([f.ok, f.mode, f.tmux], [true, 'stand-in', hasTmux]); assert.ok(f.copyModeKey, 'the copy mode result is in the file');
  const { sendDesk } = await import('./fixtures/chat/send-desk.mjs'); const x = await sendDesk(t, { proof: f }); assert.equal(await x.refused(), 'not_proven', 'a stand-in proof opens nothing');
});
test('CHT-T7 s7 no call can reach the machine\'s own tmux', async () => {
  const at = (p) => new URL(`../${p}`, import.meta.url); const files = [...readdirSync(at('test')).filter((f) => f.startsWith('cht-')).map((f) => `test/${f}`), ...readdirSync(at('test/fixtures/chat')).map((f) => `test/fixtures/chat/${f}`), 'e2e/chat-paste-proof.mjs', 'e2e/chat-panel.mjs']; let seen = 0;
  for (const f of files) { const s = readFileSync(at(f), 'utf8'); const own = f === 'test/cht-t7-real-tmux.test.mjs'; for (const m of s.matchAll(/(?:execFileSync|execFile|spawnSync|spawn|realExecIn|realExec|execSync|exec)\(\s*(['"`])tmux\1?([^\n]{0,60})/g)) { if (own && (m[0].includes('(?:') || s.slice(0, m.index).endsWith('box.'))) continue; // the pattern itself, and the guarded exec below
    seen++; const rest = m[2]; assert.ok(/^\s*,\s*(?:\[\s*'-V'\]|\[\s*'-L'|onSocket\()/.test(rest), `${f}: a tmux call without its own socket: ${m[0].slice(0, 90)}`); } } assert.ok(seen >= 3, `the search finds the calls (${seen})`);
  const box = tmuxBox({ after: () => {} }); try { await assert.rejects(box.exec('tmux', ['-L', 'default', 'list-sessions']), /another socket/); await assert.rejects(box.exec('tmux', ['-S', '/tmp/x', 'list-sessions']), /socket path/); assert.equal(box.env.TMUX, undefined); assert.ok(box.env.TMUX_TMPDIR === box.tmp && box.tmp.startsWith(join(tmpdir(), 'cht-s-'))); assert.match(box.sock, new RegExp(`^desk-cht-${process.pid}-`)); } finally { box.close(); }
});
test('CHT-T7 s8 from the route to the history', { skip }, async (t) => {
  const box = tmuxBox(t); const c = await box.claude('one', { ctl: { reply: 'PR 41 is open.' } }); const x = await chatDesk(t, { real: { box, pane: c }, proof: { tmux: hasTmux } }); const r = await x.call('local', 'owner1', 'POST', '/api/chat/send', x.body({ text: '!open the PR\n; now' })); assert.equal(r.status, 202, r.text); const hist = async () => (await x.call('local', 'owner1', 'GET', `/api/chat/history?row=${x.row}`)).json.items[0]; await until('confirmed and answered', async () => { await x.tick(); await nap(300); const h = await hist(); return h.state === 'confirmed' && h.answer?.md; }, 20_000); const h = await hist(); assert.deepEqual([h.prompt, h.answer.md], ['!open the PR\n; now', 'PR 41 is open.']); assert.equal(c.did('submit').length, 1); assert.equal(c.did('submit')[0].text, 'From the desk, owner1, P-0001:\n!open the PR\n; now'); assert.deepEqual(box.keys().map((k) => k.args[0]), ['paste-buffer', 'send-keys']);
});
