// HND-T27 [sev:critical] Dev Desk T-0247: a run from an account at its limit. Helpers that rest do not hold it back, all else does.
// Owner words (verbatim): "stops all the agents, pause all the agents rather, right?"
// HND-T27 s1 resting helpers: idle with their ids, and only when asked for.
// HND-T27 s2 a helper that writes or has a program, and a session that works itself: not idle.
// HND-T27 s3 every other reason still blocks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { U, leaks, makeBox } from './fixtures/handover/box.mjs';
import { PATTERNS, SCREEN, load } from './fixtures/chat/pane-sim.mjs';
import { openSnapshot } from '../src/handover-snapshot.mjs';

const QUIET = 120, TICKS = 50;
// One quiet session. The tmux answers carry what the made-up tmux leaves out, and Claude holds its terminal as in life.
async function rig(t, { claude = {}, below = false, before = () => {}, first = () => {} } = {}) {
  const b = makeBox({ root: 'desk-hnd-idle-' }); const last = []; t.after(() => { last.forEach((fn) => fn()); b.end(); });
  const top = join(b.home, 'code', 'orchard'); await b.repo(top, 'calm'); const cwd = below ? join(top, 'deep', 'er') : top;
  const w = { mode: '0', skew: 0, screen: SCREEN.idle };
  const c = b.claude('alder', { id: U(1), cwd, sf: { tmux: 'alder:@1.%1' }, ...claude });
  Object.defineProperty(c.pane, 'text', { get: () => `${w.screen.join('\n')}\n` });
  const box = { ...b.box, now: () => b.box.now() + w.skew,
    exec: (cmd, args = []) => b.box.exec(cmd, cmd !== 'tmux' ? args : args.map((a) => String(a).replaceAll('#{window_id}', '@1')
      .replaceAll('#{pane_in_mode}', w.mode).replaceAll('#{pane_input_off}', '0'))) };
  const stat = (p, fn) => { const f = join(b.procDir, String(p.pid), 'stat'); const s = readFileSync(f, 'utf8'); const i = s.lastIndexOf(')') + 2;
    const v = s.slice(i).split(' '); fn(v); writeFileSync(f, s.slice(0, i) + v.join(' ')); };
  stat(c.main, (v) => { v[2] = v[5] = String(c.main.pid); });
  const x = { b, c, w, cwd, top, last, box, folder: b.folderOf(cwd),
    child: (argv, o) => b.proc(o?.under?.pid ?? c.main.pid, argv, o),
    works: (p, n) => { p.utime += n; stat(p, (v) => { v[11] = String(p.utime); }); },
    word: (o) => b.sessionFile(c.main.pid, { sessionId: U(1), cwd, status: 'idle', tmux: 'alder:@1.%1', ...o }) };
  const agent = b.agent(cwd, U(1), { agent: 'a1111111111111111', description: 'count the pears', running: false });
  appendFileSync(join(x.folder, `${U(1)}.jsonl`), agent);
  await before(x);
  const config = { ...b.config, idleQuietSec: QUIET, idleCpuTicks: TICKS, busyCommands: ['vitest', 'pnpm'], ...PATTERNS, lockDir: join(b.top, 'locks') };
  const M = await load('src/handover-idle.mjs'); const idle = M.openIdle({ box, config });
  const row = (await openSnapshot({ box, config: b.config, scan: b.scan }).take()).sessions.find((s) => s.name === 'alder');
  assert.equal(row?.claudePid, c.main.pid, 'the rig: the snapshot knows the session');
  x.look = () => idle.look(row); x.judge = idle.judge ?? M.judge;
  await first(x);
  // Two looks, `between` in the pause.
  x.two = async (between = () => {}, sec = QUIET + 1) => { const one = await x.look(); await between(x);
    w.skew += sec * 1000; const two = await x.look(); x.plain = x.judge(one, two); return x.judge(one, two, { restingHelpersOk: true }); };
  return x;
}
const not = (r, name, code) => { assert.equal(r?.idle, false, `${name}: must not be idle`); assert.ok(r.code && typeof r.code === 'string', `${name}: a code`);
  assert.ok(r.why && typeof r.why === 'string', `${name}: says why`); if (code) assert.equal(r.code, code, name); assert.deepEqual(leaks(r), [], name); };
// The same rig is idle without the reason, and not idle with it.
async function only(t, name, { code, between, ...o } = {}) {
  await t.test(name, async (t) => { const x = await rig(t, o); not(await x.two(between), name, code); assert.deepEqual(x.b.refused, [], 'only reads'); });
}
const A = 'a5555555555555555', B = 'a6666666666666666', log = (x, id) => join(x.folder, U(1), 'subagents', `agent-${id}.jsonl`);
const main = (x, text) => appendFileSync(join(x.folder, `${U(1)}.jsonl`), text);
// Started in the background: the call has its answer, the turn of the session is over, the file says busy.
const helpers = (...ids) => (x) => {
  for (const id of ids) main(x, x.b.agent(x.cwd, U(1), { agent: id, description: 'count the plums', running: true }) + x.b.result(`toolu_${id}`, 'started'));
  main(x, x.b.said('claude-opus-5-5')); x.word({ status: 'busy' });
};
const RULE = '\u2500'.repeat(99);
const list = (n, box = '\u276f\u00a0') => ['\u25cf ok', '', '\u273b Waiting for background agents to finish', '', RULE, box, RULE, 
  '  \u23f5\u23f5 auto mode on (shift+tab to cycle)', '', '  \u25cf main',
  ...Array.from({ length: n }, (_, i) => `  \u25ef general-purpose  count the plums ${i}      6s \u00b7 \u2191 61.2k tokens`)];
const plus = (fn) => (x) => { helpers(A)(x); fn(x); };

test('HND-T27 s1 helpers at rest', async (t) => {
  for (const [name, ids, n] of [['one', [A], 1], ['two', [A, B], 2], ['a long list under the box', [A, B], 9]]) await t.test(name, async (t) => {
    const x = await rig(t, { before: helpers(...ids) }); x.w.screen = list(n); const r = await x.two();
    assert.equal(r.idle, true, `${r.code}: ${r.why}`); assert.deepEqual([...r.resting].sort(), ids, 'the finished helper is not among them');
    not(x.plain, 'a normal run', 'turn_running'); assert.deepEqual(x.b.refused, []);
  });
  await t.test('no helper, nothing against it', async (t) => { const x = await rig(t); const r = await x.two(); assert.deepEqual([r.idle, r.resting], [true, []]); });
});
test('HND-T27 s2 work', async (t) => {
  await only(t, 'the helper wrote', { code: 'helper_running', before: helpers(A), between: (x) => appendFileSync(log(x, A), '{}\n') });
  await only(t, 'one of two wrote', { code: 'helper_running', before: helpers(A, B), between: (x) => appendFileSync(log(x, B), '{}\n') });
  await only(t, 'the helper has a shell', { code: 'background_alive', before: plus((x) => x.child(['/bin/bash', '-c', 'x'], { own: true })) });
  await only(t, 'a program uses the processor', { code: 'program_busy', before: plus((x) => { x.kid = x.child(['helper-tool']); }), between: (x) => x.works(x.kid, 900) });
  await only(t, 'busy without a helper', { code: 'turn_running', before: (x) => { main(x, x.b.said('claude-opus-5-5')); x.word({ status: 'busy' }); } });
  await only(t, 'it thinks about a new question', { code: 'turn_running', before: plus((x) => main(x, x.b.asked())) });
  await only(t, 'it waits for the helper inside its turn', { code: 'tool_running', before: plus((x) => main(x, x.b.used('Agent', { description: 'x' }, 'toolu_open'))) });
  await only(t, 'the screen says it works', { code: 'turn_running', before: plus((x) => { x.w.screen = SCREEN.busyHint; }) });
  await only(t, 'busy only since the second look', { before: plus((x) => x.word({})), between: (x) => x.word({ status: 'busy', statusUpdatedAt: 7 }) });
});
test('HND-T27 s3 all else', async (t) => {
  await only(t, 'a dialog on the screen only', { code: 'dialog_open', before: plus((x) => { x.w.screen = SCREEN.asking; }) });
  await only(t, 'a dialog', { code: 'dialog_open', before: plus((x) => x.word({ status: 'waiting' })) });
  await only(t, 'a draft', { code: 'draft_open', before: plus((x) => { x.w.screen = SCREEN.draft; }) });
  await only(t, 'a draft over the list of helpers', { code: 'draft_open', before: plus((x) => { x.w.screen = list(9, '\u276f\u00a0half a thought'); }) });
  await only(t, 'copy mode', { code: 'copy_mode', before: plus((x) => { x.w.mode = '1'; }) });
  await only(t, 'no box', { code: 'screen_unknown', before: plus((x) => { x.w.screen = SCREEN.nothing; }) });
  await only(t, 'git', { code: 'git_open', before: plus((x) => writeFileSync(join(x.top, '.git', 'index.lock'), '')) });
  await only(t, 'a push', { code: 'push_running', before: plus((x) => x.child(['git', 'push'])) });
  await only(t, 'the proof lock', { code: 'proof_running', before: plus((x) => x.b.lock(x.child(['helper-tool']).pid)) });
  await only(t, 'a shell by the file', { code: 'background_alive', before: plus((x) => x.word({ status: 'shell' })) });
});
