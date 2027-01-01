// HND-T75 [sev:critical] Dev Desk T-0247: the review of part 3 (review3.md, points 1, 5 to 9; rulings in rework3.md), keys and park.
// Seams: processes(), windowShape() and openKeys() of handover-keys.mjs, openPark() of handover-park.mjs, on the made-up box of T40 to T44.
// HND-T75 s1 a shell or script that is about to become Claude: zero Claude is never "none" while it is there
// HND-T75 s2 the one list of processes: kind, ids, open, fork
// HND-T75 s3 Claude under other names: by its file, behind flags of node, behind bun
// HND-T75 s4 a window whose name hides Claude: named, no key
// HND-T75 s5 the shell in front below "sh -c ..." is taken, and only when it waits for a person
// HND-T75 s6 the exit menu: only helpers that were seen at rest are ended
// HND-T75 s7 the last question of the caller stands right before Enter
// HND-T75 s8 a message: the look at the screen comes before the last guard
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { faults, LINE, menuWith, MENU, open, parkBox, U } from './fixtures/handover/park-box.mjs';

const K = () => import('../src/handover-keys.mjs'), BIN = '/home/user/.local/bin/claude';
const exe = (w, p, to) => { const d = join(w.procDir, String(p.pid)); mkdirSync(d, { recursive: true }); symlinkSync(to, join(d, 'exe')); return p; };
const kinds = async (w) => new Map([...(await (await K()).processes(w.box)).values()].map((p) => [p.pid, p]));
const statOf = (w, p, pgrp, tpgid, comm = 'x') => writeFileSync(join(w.procDir, String(p.pid), 'stat'), `${p.pid} (${comm}) S ${p.ppid} ${pgrp} ${p.sid} 34816 ${tpgid} 0 0 0 0 0 1 1 0 0 20 0 1 0 ${p.start} 1 1\n`);

const SOON = { 'the start script with flags before the id': ['bash', BIN, '--remote-control', 'a', '--resume', U(1)], 'the start script alone': ['/usr/bin/bash', BIN],
  'sh -c with -r': ['sh', '-c', `claude -r ${U(1)}`], 'sh -c with --continue': ['sh', '-c', 'cd /x && claude --continue'], 'a login shell that starts it later': ['bash', '-lc', `sleep 5; '${BIN}' --model opus --resume ${U(1)}`],
  'resume without an id': ['bash', '-c', 'claude --resume'] };
for (const [name, argv] of Object.entries(SOON)) test(`HND-T75 s1 ${name}: not zero, and named`, async (t) => {
  const w = parkBox(t), p = w.proc(w.pane('spare').pid, argv), z = await (await open(w)).park.zeroClaude(); assert.equal(z.none, false); assert.deepEqual(z.left, [{ pid: p.pid, parent: 'bash' }]);
});
test('HND-T75 s1 a line that has done its part, and lines that only talk about Claude, do not hold the run', async (t) => {
  const w = parkBox(t), first = w.proc(1, ['sh', '-c', `bash -lc '${BIN} --resume ${U(1)}; exec bash'`], { own: true }); w.proc(first.pid, ['bash']); // Claude is gone, the shell after it is here
  for (const a of [['tmux', 'new-session', '-d', 'claude', '--resume', U(2)], ['bash', '-c', 'grep claude notes.md'], ['bash', '-c', 'source /home/user/.claude/shell-snapshots/x.sh && sleep 9'], ['bash', '/x/claude.sh']]) w.proc(1, a, { own: true });
  assert.deepEqual(await (await open(w)).park.zeroClaude(), { none: true, left: [], unknown: false });
});
test('HND-T75 s1 a shell line whose Claude runs: the Claude is named, once', async (t) => {
  const w = parkBox(t), sh = w.proc(1, ['sh', '-c', `claude --resume ${U(1)}`], { own: true }), c = w.proc(sh.pid, ['claude', '--resume', U(1)]); assert.deepEqual((await (await open(w)).park.zeroClaude()).left.map((x) => x.pid), [c.pid]);
});

test('HND-T75 s2 the list', async (t) => {
  const w = parkBox(t), add = (...a) => w.proc(1, a, { own: true }).pid;
  const id = add('claude', '--remote-control', 'a', '--resume', U(1)), same = add('claude', `--resume=${U(2)}`, '--fork-session'), cont = add('claude', '-c'), bare = add('claude', '--resume', '--model', 'opus'), said = add('claude', '-p', U(3));
  const soon = add('bash', BIN, '--model', 'opus', '--resume', U(4)), some = add('sh', '-c', 'claude --continue'), vim = add('vim', 'x'), stopped = w.proc(1, ['claude'], { stat: 'T' }).pid;
  const m = await kinds(w), is = (pid, kind, ids, op = false, fork = false) => { const p = m.get(pid); assert.deepEqual([p.kind, p.ids, p.open, p.fork], [kind, ids, op, fork], p.args); };
  is(id, 'claude', [U(1)]); is(same, 'claude', [U(2)], false, true); is(cont, 'claude', [], true); is(bare, 'claude', [], true); is(said, 'claude', []); is(soon, 'about', [U(4)]); is(some, 'about', [], true); is(vim, null, []);
  assert.equal(m.get(stopped).stopped, true); assert.equal(m.get(id).stopped, false); assert.equal(m.get(id).ppid, 1); const { folderOf, processes } = await K(); assert.equal(folderOf(w.procDir, id), w.home); assert.equal(folderOf(w.procDir, 1), null);
  assert.equal(await processes({ ...w.box, exec: async () => ({ code: 1 }) }), null);
});

test('HND-T75 s3 other names', async (t) => {
  const w = parkBox(t), add = (argv, to) => { const p = w.proc(1, argv, { own: true }); if (to) exe(w, p, to); return p.pid; }, V = '/home/user/.local/share/claude/versions/2.1.293', N = '/opt/node/bin/node', CLI = '/x/@anthropic-ai/claude-code/cli.js';
  const yes = [add([V, '--resume', U(1)], V), add(['agent-x'], `${V} (deleted)`), add(['other'], '/x/claude-code/bin/claude.exe'), add(['node', '--max-old-space-size=4096', CLI]), add(['node', '-r', './hook.js', '--no-warnings', CLI], N),
    add(['worker', '--inspect', CLI], N), add(['bun', CLI]), add(['/x/bun', 'run', CLI])];
  const no = [add(['ugrep', '-G', 'x'], '/x/claude-code/bin/claude.exe'), add(['node', '/x/server.js', CLI], N), add(['node', '/x/claude.mjs'], N), add(['vim', CLI], '/usr/bin/vim'), add(['node', '/x/other/cli.js'])];
  const m = await kinds(w); assert.deepEqual(yes.map((p) => m.get(p).kind), yes.map(() => 'claude')); assert.deepEqual(no.map((p) => m.get(p).kind), no.map(() => null));
});

// Δ 2027-01-01 (lead: "find claude as a child of the pane process, not only pane_current_command"): with only its own shells above it keys go in (HND-T80 s6); another program there = no key, as before.
test('HND-T75 s4 tmux calls the window by another name: its own shells are fine, anything else is window_shape and gets no key', async (t) => {
  const { windowShape } = await K(), w = parkBox(t), v = w.session('alder', 1); assert.equal(windowShape(w.procDir, v.main.pid), null); // a plain shell started it
  v.pane.cmd = 'sh'; for (const p of [v.shell, v.main]) statOf(w, p, v.shell.pid, v.shell.pid, p === v.shell ? 'sh' : 'claude'); assert.equal(windowShape(w.procDir, v.main.pid), null);
  v.pane.cmd = 'script'; statOf(w, v.shell, v.shell.pid, v.shell.pid, 'script'); assert.equal(windowShape(w.procDir, v.main.pid), 'window_shape');
  const { park, keys } = await open(w); assert.deepEqual(await keys.claude(v.row).exit(), { state: 'stuck', code: 'window_shape' });
  await assert.rejects(park.park(v.row).act({ resting: [] }), (e) => e.code === 'window_shape' && e.state === 'PARK_STUCK'); assert.deepEqual(w.keys(), []); assert.ok(w.alive(v)); assert.equal(windowShape(w.procDir, 99), null);
});

// A pane whose first program is argv; below it a shell of the made-up tmux that waits for a person.
async function under(t, argv, front = ['bash']) {
  const w = parkBox(t), v = w.session('alder', 1); w.leave(v); await w.sleep(5000); const root = v.shell; root.argv = argv; const f = w.proc(root.pid, front);
  statOf(w, root, root.pid, f.pid); statOf(w, f, f.pid, f.pid); return { w, v, sh: (await open(w)).keys.shell(v.row) };
}
test('HND-T75 s5 the shell below "sh -c" takes the line', async (t) => {
  const { w, sh } = await under(t, ['sh', '-c', `bash -lc '${BIN} --resume ${U(1)}; exec bash'`]); assert.equal((await sh.look()).code, null); assert.equal((await sh.type(LINE)).sent, true); assert.deepEqual(w.ran, [LINE]);
});
for (const [name, argv, front] of [['a shell that a person opened in his own shell', ['-bash'], ['bash']], ['a script', ['sh', '-c', 'x; exec bash'], ['bash', 'job.sh']], ['a shell behind ssh', ['ssh', 'far'], ['bash']]]) test(`HND-T75 s5 ${name}: no key`, async (t) => {
  const { w, sh } = await under(t, argv, front); assert.equal((await sh.type(LINE)).code, 'shell_not_front'); assert.deepEqual(w.keys(), []);
});
test('HND-T75 s5 a Claude that is about to start below the shell: no key', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1); w.leave(v); await w.sleep(5000); w.proc(v.shell.pid, ['bash', BIN, '--resume', U(1)]); assert.equal((await (await open(w)).keys.shell(v.row).type(LINE)).code, 'shell_has_claude'); assert.deepEqual(w.keys(), []);
});

const act = async (w, v, o) => { try { await (await open(w)).park.park(v.row).act(o); return 'parked'; } catch (e) { assert.equal(e.state, 'PARK_STUCK'); return e.code; } };
for (const [name, work, resting] of [['a shell', 'shell', ['a1']], ['a shell and a helper', 'both', ['a1', 'a2']], ['a helper, but none was at rest', 'helper', []], ['a helper, and nobody said what was at rest', 'helper', undefined]]) test(`HND-T75 s6 ${name}: stuck, nothing is picked`, async (t) => {
  const w = parkBox(t), v = w.session('alder', 1, { work }); assert.equal(await act(w, v, resting && { resting }), 'work_started'); assert.deepEqual(w.picks, []); assert.ok(v.menu && w.alive(v)); assert.deepEqual(w.keys(), ['/exit', 'Enter']);
});
test('HND-T75 s6 the helper that was at rest ends with it; one more than that is stuck, and so is other work', async (t) => {
  const go = async (change) => { const w = parkBox(t), v = w.session('alder', 1, { work: 'helper' }); const m = [...MENU.helper], at = m.findIndex((l) => /^\s*subagent ·/.test(l)); if (change) { m.splice(at + 1, 0, change); v.choices = m; } const r = await act(w, v, { resting: ['a1'] }); assert.deepEqual(faults(w), []); return [r, w.picks.length]; };
  assert.deepEqual(await go(), ['parked', 1]); assert.deepEqual(await go('  subagent · one more'), ['work_started', 0]); assert.deepEqual(await go('  workflow · a sweep'), ['work_started', 0]);
});
test('HND-T75 s6 the row of a resting helper counts on between two looks (seen on a real Claude): that is no new work', async (t) => {
  for (const work of ['helper', '']) { const w = parkBox(t), v = w.session('alder', 1, { work }); let n = 27; v.rows = () => ['', '', '  \u25cf main', `  \u25ef general-purpose  trial writer                ${n++}s \u00b7 \u2191 ${(60 + n / 10).toFixed(1)}k tokens`]; assert.equal(await act(w, v, { resting: ['a1'] }), 'parked'); assert.ok(n > 28, 'it did count on'); assert.deepEqual(faults(w), []); }
});
test('HND-T75 s6 what is said above the box between two looks is new work, with or without such a row', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1, { work: 'helper' }); let n = 0; v.rows = () => { v.talk = [`\u25cf one more thing ${++n}`, ...v.talk]; return ['  \u25ef general-purpose  trial writer  27s \u00b7 \u2191 63.9k tokens']; }; assert.equal(await act(w, v, { resting: ['a1'] }), 'pane_busy'); assert.deepEqual(w.keys(), []);
});
test('HND-T75 s6 a menu that names no work at all is no reason to end anything', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1, { work: 'shell' }); v.choices = menuWith(['Exit and stop tasks', 'Stay']).filter((l) => !/^\s*subagent ·/.test(l)); assert.equal(await act(w, v, { resting: ['a1'] }), 'work_started'); assert.deepEqual(w.picks, []);
});

async function bare(t, line = '') { const w = parkBox(t), v = w.session('alder', 1); w.leave(v); await w.sleep(5000); v.line = line; return { w, v, sh: (await open(w)).keys.shell(v.row) }; }
for (const how of ['type', 'enter']) test(`HND-T75 s7 ${how}(): the last question stands behind the last wait; a code or a fault = no Enter`, async (t) => {
  const run = async (answer) => { const { w, v, sh } = await bare(t, how === 'enter' ? LINE : ''); let whole = false, at = 0; const r = await sh[how](LINE, { last: async () => { whole = v.line === LINE; at = w.clock(); return answer(whole); } }); return { w, v, r, whole, waited: w.clock() - at }; };
  const good = await run(() => null); assert.equal(good.r.sent, true); assert.ok(good.whole); assert.equal(good.waited, 0); assert.deepEqual(good.w.ran, [LINE]);
  const no = await run((whole) => (whole ? 'opened_twice' : null)); assert.deepEqual(no.r, { sent: false, code: 'opened_twice' }); assert.deepEqual(no.w.ran, []); assert.equal(no.v.line, LINE);
  const bad = await run((whole) => { if (whole) throw new Error('x'); return null; }); assert.deepEqual(bad.r, { sent: false, code: 'start_unknown' }); assert.deepEqual(bad.w.ran, []);
});
test('HND-T75 s7 type(): a no before the first key leaves the line empty', async (t) => { const { w, sh } = await bare(t); assert.equal((await sh.type(LINE, { last: async () => 'opened_twice' })).code, 'opened_twice'); assert.deepEqual(w.keys(), []); });

test('HND-T75 s8 nothing is looked at between the last guard and Enter', async (t) => {
  const w = parkBox(t), v = w.session('alder', 1), text = 'HANDOVER x: cancelled'; v.box = text; assert.equal(await (await open(w)).keys.claude(v.row).message(text), 'entered');
  const tmux = w.calls.filter((c) => c[0] === 'tmux'), at = tmux.findIndex((c) => c[1] === 'send-keys'); assert.equal(tmux[at - 1][1], 'display-message'); assert.deepEqual(w.told, [text]);
});
