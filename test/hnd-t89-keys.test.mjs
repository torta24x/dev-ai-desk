// HND-T89 [sev:critical] Dev Desk T-0247: the one place of the handover that presses a key (src/handover-keys.mjs), by itself.
// Lead's words (2026-12-25): "a rested box, a draft, a pasted text, a resting helper whose clock counts, the exit menu, a screen that is no Claude; type nothing without the look before it"
// It needs handover-keys.mjs (which reads the screen through chat-pane.mjs) and the screens of the spike only: no park, no engine, no real tmux.
// HND-T89 s1 a rested box: /exit, seen in the box, then Enter. s2 a draft is left as it is. s3 a pasted text is left as it is; our own text, whole, gets its Enter
// HND-T89 s4 a helper rests and its clock counts: the turn is over all the same; then the exit menu, where only "Exit and stop tasks" is picked, and only for helpers seen at rest
// HND-T89 s5 a screen that is no Claude: a question, a shell, a Claude that is gone. s6 the bare shell: a line goes in only at an empty prompt
// HND-T89 s7 somebody typed into the box meanwhile: no Enter. s8 no key without the look before it (held in every case above)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openKeys } from '../src/handover-keys.mjs';

const spike = (n) => readFileSync(new URL(`./fixtures/handover/spike-${n}.txt`, import.meta.url), 'utf8');
const ID = '00000000-0000-4000-8000-000000000001', PANE = '%7', WHERE = `elm:@1.${PANE}`, SHELL = 500, CLAUDE = 600, START = '4242';
// The screens. A rested box and a box with words in it are the spike's own screen with another line in the box.
const DRAFT = spike('draft-then-exit'), box = (words) => DRAFT.replace(/^(❯ ).*my draft\/exit$/m, `$1${words}`), RESTED = box('');
assert.notEqual(RESTED, DRAFT, 'the line of the box was found in the spike screen');
const HELPER = spike('helper-running'), MENU = spike('exit-menu-helper'), MENU_SHELL = spike('exit-menu-shell'), TRUST = spike('trust'), GONE = spike('exit-idle');

// A made-up pane: its processes as files, its session file, and a tmux that answers from this object. Every call is written down.
function world(t, { screen = RESTED, status = 'idle', claude = true, command = claude ? 'claude' : 'bash' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'hnd-t89-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const home = join(dir, 'home'), procDir = join(dir, 'proc'), claudeDir = join(home, '.claude'); mkdirSync(join(claudeDir, 'sessions'), { recursive: true }); mkdirSync(procDir);
  const w = { screen, command, mode: '0', clients: '/dev/pts/1\n', log: [], sent: [], procs: new Map(), onKey: null, slept: 0 };
  const proc = (pid, ppid, comm, args, { pgrp = pid, tpgid, state = 'S', start = '1000' } = {}) => {
    w.procs.set(pid, { pid, ppid, args, state }); mkdirSync(join(procDir, String(pid)), { recursive: true });
    writeFileSync(join(procDir, String(pid), 'stat'), `${pid} (${comm}) ${state} ${ppid} ${pgrp} ${SHELL} 34816 ${tpgid} ${'0 '.repeat(13)}${start} 0 0\n`);
  };
  proc(SHELL, 1, 'bash', '-bash', { tpgid: claude ? CLAUDE : SHELL });
  if (claude) proc(CLAUDE, SHELL, 'claude', `claude --resume ${ID}`, { tpgid: CLAUDE, start: START });
  w.file = (more) => writeFileSync(join(claudeDir, 'sessions', `${CLAUDE}.json`), JSON.stringify({ pid: CLAUDE, sessionId: ID, procStart: START, tmux: WHERE, status: 'idle', statusUpdatedAt: 1, ...more }));
  if (claude) w.file({ status });
  w.ends = () => { w.procs.delete(CLAUDE); rmSync(join(procDir, String(CLAUDE)), { recursive: true, force: true }); };
  const shown = () => (typeof w.screen === 'function' ? w.screen() : w.screen);
  const exec = async (cmd, a) => {
    if (cmd === 'ps') { w.log.push('ps'); return { code: 0, stdout: [...w.procs.values()].map((p) => `${p.pid} ${p.ppid} ${p.state} ${p.args}`).join('\n') }; }
    if (cmd !== 'tmux') return { code: 1, stdout: '' };
    if (a[0] === 'list-clients') { w.log.push('clients'); return { code: 0, stdout: w.clients }; }
    if (a[0] === 'display-message') { w.log.push('info'); return a[3] === PANE ? { code: 0, stdout: `0|${w.mode}|0|${SHELL}|${w.command}|${WHERE}\n` } : { code: 1, stdout: '' }; }
    if (a[0] === 'capture-pane') { w.log.push('screen'); return { code: 0, stdout: shown() }; }
    if (a[0] === 'send-keys') { const keys = a.slice(3); w.log.push('key'); w.sent.push(keys); w.onKey?.(keys); return { code: 0, stdout: '' }; }
    return { code: 1, stdout: '' };
  };
  const keys = openKeys({ box: { exec, home, procDir, claudeDir }, sleep: async (ms) => { w.slept += ms; } });
  return Object.assign(w, { keys, row: { pane: PANE, panePid: SHELL, claudePid: CLAUDE, procStart: START, sessionId: ID }, claude: () => keys.claude(w.row), shell: () => keys.shell({ pane: PANE, panePid: SHELL }) });
}
// s8: between two keys, and before the first one, the screen and the pane itself were looked at.
const lookedFirst = (w) => { let seen = new Set(); for (const x of w.log) { if (x !== 'key') { seen.add(x); continue; } assert.ok(seen.has('screen') && seen.has('info'), `a key without the look before it: ${w.log.join(' ')}`); seen = new Set(); } };
const typed = (w) => w.sent.map((k) => k.join(' '));
// What a Claude does with the keys: /exit shows in its box; Enter ends it, or opens the menu.
const answers = (w, { enter, typed: shows = () => box('/exit') }) => { w.onKey = (k) => { if (k[0] === '-l' && k[1] === '/exit') w.screen = shows; else if (k[0] === 'Enter') enter(); else if (k[0] === '-l' && /^\d$/.test(k[1])) w.ends(); }; };

test('HND-T89 s1 a rested box: /exit, seen in the box, then Enter, and it is gone', async (t) => {
  const w = world(t); answers(w, { enter: () => w.ends() }); const r = await w.claude().exit();
  assert.deepEqual(r, { state: 'gone', code: null }); assert.deepEqual(typed(w), ['-l /exit', 'Enter']); lookedFirst(w);
  assert.deepEqual(await w.claude().exit(), { state: 'gone', code: null }, 'asked again: it is gone, no key'); assert.equal(w.sent.length, 2);
});
test('HND-T89 s2 a draft is a named stop, and no key clears the box', async (t) => {
  const w = world(t, { screen: DRAFT }); assert.deepEqual(await w.claude().exit(), { state: 'stuck', code: 'pane_draft' }); assert.deepEqual(w.sent, []);
  assert.equal(await w.claude().exitTyped(), false, '"my draft/exit" is not /exit'); assert.equal(await w.claude().message('HANDOVER H-1: stop now'), 'other'); assert.deepEqual(w.sent, []);
});
test('HND-T89 s3 a pasted text is left as it is; our own text, whole and alone, gets its one Enter', async (t) => {
  const pasted = world(t, { screen: box('[Pasted text #1 +12 lines]') }); assert.deepEqual(await pasted.claude().exit(), { state: 'stuck', code: 'pane_draft' });
  assert.equal(await pasted.claude().message('HANDOVER H-1: stop now'), 'other', 'nobody can tell what the paste holds'); assert.deepEqual(pasted.sent, []);
  const ours = world(t, { screen: box('HANDOVER H-1: stop now') }); assert.equal(await ours.claude().message('HANDOVER H-1: stop now'), 'entered'); assert.deepEqual(typed(ours), ['Enter']); lookedFirst(ours);
  const more = world(t, { screen: box('HANDOVER H-1: stop now x') }); assert.equal(await more.claude().message('HANDOVER H-1: stop now'), 'other', 'one letter more is not ours'); assert.deepEqual(more.sent, []);
  const empty = world(t); assert.equal(await empty.claude().message('HANDOVER H-1: stop now'), 'empty'); assert.deepEqual(empty.sent, []);
});
test('HND-T89 s4 a helper rests while its clock counts: /exit goes in, the menu comes, and only the helpers seen at rest are ended', async (t) => {
  let n = 0; const ticking = () => HELPER.replace(/\b6s\b/, `${7 + n++}s`); assert.notEqual(ticking(), HELPER, 'the clock of the helper is on the spike screen');
  const inBox = () => ticking().replace(/^\u276f$/m, '\u276f\u00a0/exit'); assert.match(inBox(), /^\u276f\u00a0\/exit$/m, 'the box of the helper screen was found');
  const w = world(t, { screen: ticking, status: 'busy' }); answers(w, { enter: () => { w.screen = MENU; }, typed: inBox });
  assert.deepEqual(await w.claude().exit(), { state: 'menu', code: null }); assert.deepEqual(typed(w), ['-l /exit', 'Enter']); assert.ok(n > 3, 'it was looked at more than once while the clock went on'); lookedFirst(w);
  assert.deepEqual(await w.claude().pick({ resting: 0 }), { state: 'stuck', code: 'work_started' }, 'a helper that was not seen at rest is not ended'); assert.equal(w.sent.length, 2);
  assert.deepEqual(await w.claude().pick({ resting: 1 }), { state: 'gone', code: null }); assert.deepEqual(typed(w).slice(2), ['-l 1'], 'the digit of "Exit and stop tasks", once'); lookedFirst(w);
});
test('HND-T89 s4 busy with no helper line is busy; a menu that names a shell too is not picked; no menu, no digit', async (t) => {
  const busy = world(t, { status: 'busy' }); assert.deepEqual(await busy.claude().exit(), { state: 'stuck', code: 'pane_busy' }); assert.deepEqual(busy.sent, []);
  const shell = world(t, { screen: MENU_SHELL }); assert.deepEqual(await shell.claude().pick({ resting: 9 }), { state: 'stuck', code: 'work_started' }); assert.deepEqual(shell.sent, []);
  const none = world(t); assert.deepEqual(await none.claude().pick({ resting: 1 }), { state: 'stuck', code: 'exit_menu_other' }); assert.deepEqual(none.sent, []);
});
test('HND-T89 s5 a screen that is no Claude: nothing is typed', async (t) => {
  const asks = world(t, { screen: TRUST }); assert.deepEqual(await asks.claude().exit(), { state: 'stuck', code: 'pane_question' }); assert.deepEqual(asks.sent, []);
  const shell = world(t, { screen: GONE, command: 'bash' }); assert.deepEqual(await shell.claude().exit(), { state: 'stuck', code: 'pane_no_claude' }, 'its process lives, but a shell holds the pane'); assert.deepEqual(shell.sent, []);
  const other = world(t); other.file({ sessionId: '99999999-0000-4000-8000-000000000000' }); assert.deepEqual(await other.claude().exit(), { state: 'stuck', code: 'pane_no_claude' }, 'another conversation'); assert.deepEqual(other.sent, []);
  const copy = world(t); copy.mode = '1'; assert.deepEqual(await copy.claude().exit(), { state: 'stuck', code: 'pane_copy_mode' }); assert.deepEqual(copy.sent, []);
  const alone = world(t); alone.clients = ''; assert.deepEqual(await alone.claude().exit(), { state: 'stuck', code: 'no_client' }); assert.deepEqual(alone.sent, []);
  const wrong = world(t); assert.deepEqual(await wrong.keys.claude({ ...wrong.row, panePid: 501 }).exit(), { state: 'stuck', code: 'pane_other' }, 'the pane of another tmux server'); assert.deepEqual(wrong.sent, []);
});
test('HND-T89 s6 the bare shell: a line goes in only at an empty prompt, and never under a Claude', async (t) => {
  const LINE = `cd /made/up && claude --resume ${ID}`, w = world(t, { screen: GONE, claude: false }); assert.deepEqual(await w.shell().look(), { front: 'bash', empty: true, mode: false, code: null });
  w.onKey = (k) => { if (k[0] === '-l') w.screen = `${GONE.trimEnd()} ${k[1]}\n`; }; assert.deepEqual(await w.shell().type(LINE), { sent: true, code: null }); assert.deepEqual(typed(w), ['C-u', `-l ${LINE}`, 'Enter']); lookedFirst(w);
  const full = world(t, { screen: `${GONE.trimEnd()} rm -rf x\n`, claude: false }); assert.deepEqual(await full.shell().type(LINE), { sent: false, code: 'shell_not_empty' }); assert.deepEqual(full.sent, []);
  const claude = world(t); assert.equal((await claude.shell().type(LINE)).sent, false, 'a Claude runs in that pane'); assert.deepEqual(claude.sent, []);
  for (const bad of ['', '   ', '-x', 'echo a;', 'a\u0003b']) assert.deepEqual(await w.shell().type(bad), { sent: false, code: 'line_refused' }, JSON.stringify(bad)); assert.equal(w.sent.length, 3);
});
test('HND-T89 s7 somebody types into the box meanwhile: no Enter', async (t) => {
  const w = world(t); w.onKey = (k) => { if (k[0] === '-l') w.screen = box('x/exit'); }; const r = await w.claude().exit();
  assert.deepEqual(r, { state: 'stuck', code: 'pane_box_changed' }); assert.deepEqual(typed(w), ['-l /exit'], 'what stands there is not ours alone: it is not entered'); lookedFirst(w);
});
