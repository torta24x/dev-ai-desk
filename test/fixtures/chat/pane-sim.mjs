// A made-up pane for unit tests (T-0210): a fake exec that answers tmux from plain data and records every call.
// Nothing here runs a program. `on(verb, nth, fn)` changes the world right before the nth call of that tmux verb is answered.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const EXAMPLE = JSON.parse(readFileSync(new URL('../../../config.example.json', import.meta.url), 'utf8'));
// The patterns as shipped; the words of plan section 6.3 stand in while the config file does not hold them.
export const PATTERNS = { inputLine: EXAMPLE.chat ? EXAMPLE.prompt.inputLine : '^\\s*[\\u2502|]?\\s*[>\\u276f]\\s?(.*?)\\s*[\\u2502|]?\\s*$', inputFrame: EXAMPLE.chat?.inputFrame ?? '^\\s*(?:\\u2500{10,}|\\u2570\\u2500{10,}\\u256f)\\s*$' };
export const RULE = '\u2500'.repeat(99); export const FOOT = ['  \u23f5\u23f5 auto mode on (shift+tab to cycle)'];
// Claude's own box: a sign, a no-break space and the text, between two rule lines.
export const box = (text = '', foot = FOOT) => ['', RULE, ...String(text).split('\n').map((l, i) => (i ? `  ${l}` : `\u276f\u00a0${l}`)), RULE, ...foot];
const tail = ['Some earlier answer', '  with two lines'];
export const SCREEN = {
  idle: [...tail, ...box()], bigFooter: [...tail, ...box('', ['  ? for shortcuts', '  1 shell still running'])],
  draft: [...tail, ...box('half a thought')], draftSecondLine: [...tail, ...box('\nsecond line only')],
  busyHint: [...tail, '\u273b Working\u2026 (12s \u00b7 esc to interrupt)', ...box()],
  asking: [...tail, ' Do you want to proceed?', ' \u276f 1. Yes', '   2. No', '', ' Esc to cancel'],
  askingOverBox: [...tail, ' Do you want to proceed?', ...box()],
  menuRow: [...tail, RULE, ' \u276f 1. Yes, always', RULE], menuBare: [...tail, ' Pick one', ' \u276f 1. First', '   2. Second'],
  noFrame: [...tail, '\u276f ', '  ? for shortcuts'], noFrameBelow: [...tail, RULE, '\u276f ', 'plain text under it'], noFrameAbove: [...tail, '\u276f ', RULE, '  ? for shortcuts'],
  frameNotNext: [...tail, RULE, 'a line between', '\u276f ', 'another', RULE], nothing: ['just', 'some', 'output'], empty: [''],
  // the box left on screen by a Claude that is no longer in front: a shell prompt sits under it
  leftOver: [...tail, ...box(), '[1]+  Stopped      made-up', 'made-up-shell$ ', 'one', 'two', 'three', 'four'],
  // a session that printed an empty box in its answer and has more text under it
  printed: ['Look at this box:', ...box(), 'line 1', 'line 2', 'line 3', 'line 4', 'line 5', 'line 6'],
};

export function paneSim(t, over = {}) {
  const lockDir = mkdtempSync(join(tmpdir(), 'cht-lock-')); t.after(() => rmSync(lockDir, { recursive: true, force: true }));
  const calls = []; const hooks = []; const counts = {}; const order = [];
  const w = { screen: SCREEN.idle, pid: 4242, sessionId: '00000001-1111-4222-8333-000000000001', pane: '%7',
    info: { dead: '0', mode: '0', off: '0', panePid: '4100', command: 'node', where: 'one:@3.%7' },
    stat: { 4242: { state: 'S', ppid: 4100, pgrp: 4242, tpgid: 4242, start: '777' }, 4100: { state: 'S', ppid: 1, pgrp: 4100, tpgid: 4242, start: '700' } },
    file: { pid: 4242, sessionId: '00000001-1111-4222-8333-000000000001', procStart: '777', tmux: 'one:@3.%7', status: 'idle', statusUpdatedAt: 5, cwd: '/x', version: '2.1.329' },
    display: null, capture: null, load: { code: 0 }, paste: { code: 0 }, enter: { code: 0 }, showPaste: true, ...over };
  let buffer = null;
  const tmux = async (args, input) => {
    const verb = args[0]; counts[verb] = (counts[verb] ?? 0) + 1; for (const h of hooks) if (h.verb === verb && h.n === counts[verb]) await h.fn(w);
    calls.push({ args: [...args], input: input ?? null }); order.push(verb === 'send-keys' ? args.at(-1) : verb); const ok = (stdout = '') => ({ code: 0, stdout, stderr: '' }); const give = (v, d) => { if (v instanceof Error) throw v; return v ?? d; };
    if (verb === '-V') return give(w.version, ok('tmux 3.0a\n'));
    if (verb === 'display-message') { // answered from the format the code asks for, so the order of its fields is its own affair
      const f = args.at(-1); const v = { pane_dead: w.info.dead, pane_in_mode: w.info.mode, pane_input_off: w.info.off, pane_pid: w.info.panePid, pane_current_command: w.info.command, session_name: w.info.where.split(':')[0], window_id: /:(@\d+)/.exec(w.info.where)?.[1] ?? '', pane_id: w.info.where.split('.').pop() };
      return give(typeof w.display === 'function' ? w.display(f) : w.display, ok(f.replace(/#\{(\w+)\}/g, (_, k) => v[k] ?? '') + '\n'));
    }
    if (verb === 'capture-pane') return give(w.capture, ok(w.screen.join('\n') + '\n'));
    if (verb === 'load-buffer') { buffer = input; return give(w.load); }
    if (verb === 'paste-buffer') { const r = give(w.paste); if (r.code === 0 && w.showPaste && w.screen === SCREEN.idle) w.screen = [...tail, ...box(buffer)]; return r; }
    if (verb === 'send-keys') { const r = give(w.enter); if (args.at(-1) === 'Enter') { w.onEnter?.(buffer); if (w.showPaste) w.screen = SCREEN.idle; } return r; }
    return ok();
  };
  const exec = async (cmd, args) => { if (cmd !== 'tmux') throw new Error(`unexpected program: ${cmd}`); return tmux(args); };
  const sim = { w, calls, order, lockDir, session: { pid: w.pid, sessionId: w.sessionId, pane: w.pane, ref: 'r' }, exec, on: (verb, n, fn) => hooks.push({ verb, n, fn }),
    options: { exec, execIn: async (cmd, args, input) => tmux(args, input), ...PATTERNS, lockDir, settleMs: 400, sleep: async (ms) => { order.push(`sleep ${ms}`); counts.sleep = (counts.sleep ?? 0) + 1; for (const h of hooks) if (h.verb === 'sleep' && h.n === counts.sleep) await h.fn(w); }, readStat: (pid) => w.stat[pid] ?? null, readSession: () => w.file },
    // everything that can put a byte into a pane
    keys: () => calls.filter((c) => ['send-keys', 'send', 'paste-buffer', 'pasteb', 'send-prefix', 'pipe-pane', 'respawn-pane', 'run-shell', 'if-shell'].includes(c.args[0])), pressed: () => calls.filter((c) => c.args[0] === 'send-keys').map((c) => c.args.at(-1)), pastes: () => calls.filter((c) => c.args[0] === 'paste-buffer').length };
  return sim;
}
export const load = async (file) => { try { return await import(new URL(`../../../${file}`, import.meta.url)); } catch (e) { throw new Error(`${file} must exist and load: ${e.message}`); } };
export async function simPane(t, over = {}) { const sim = paneSim(t, over); const P = await load('src/chat-pane.mjs'); const pane = P.openChatPane(sim.options); let sending = 0;
  const send = (body = '\nhello') => pane.deliver(sim.session, { id: 'P-0007', header: 'From the desk, owner1, P-0007:', body, onSending: () => { sending++; sim.order.push('SENDING'); } });
  return { ...sim, sim, P, pane, send, sending: () => sending }; }
