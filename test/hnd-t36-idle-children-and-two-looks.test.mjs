// HND-T36 [sev:critical] Dev Desk T-0247: what runs under a session, and why one look is never enough.
// Owner words (verbatim): "takes the current system, saves all the information, let's say stops all the agents, pause all the agents rather, right?"
// HND-T36 s1 processor time of a child: each process for itself, at the limit and just under it.
// HND-T36 s2 a program with a busy name, also behind node or bash.
// HND-T36 s3 a long tool call that writes nothing.
// HND-T36 s4 the proof lock, held or waited for by a child.
// HND-T36 s5 a push by a child.
// HND-T36 s6 a detached job and the work of others do not count.
// HND-T36 s7 two looks, far enough apart, of the same session, both quiet.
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
  x.two = async (between = () => {}, sec = QUIET + 1) => { const one = await x.look(); await between(x); w.skew += sec * 1000; return x.judge(one, await x.look()); };
  return x;
}
const not = (r, name, code) => { assert.equal(r?.idle, false, `${name}: must not be idle`); assert.ok(r.code && typeof r.code === 'string', `${name}: a code`);
  assert.ok(r.why && typeof r.why === 'string', `${name}: says why`); if (code) assert.equal(r.code, code, name); assert.deepEqual(leaks(r), [], name); };
// The same rig is idle without the reason, and not idle with it.
async function only(t, name, { code, between, ...o } = {}) {
  await t.test(name, async (t) => { const x = await rig(t, o); not(await x.two(between), name, code); assert.deepEqual(x.b.refused, [], 'only reads'); });
}
async function quiet(t, name, { between, ...o } = {}) {
  await t.test(name, async (t) => { const x = await rig(t, o); const r = await x.two(between); assert.equal(r.idle, true, `${name}: ${r.code} ${r.why}`); });
}
const kid = (argv, o) => (x) => { x.kid = x.child(argv, o); };

test('HND-T36 s1 processor time', async (t) => {
  await only(t, 'a child', { code: 'program_busy', before: kid(['helper-tool'], { ticks: 7000 }), between: (x) => x.works(x.kid, TICKS * 3) });
  await only(t, 'at the limit', { code: 'program_busy', before: kid(['helper-tool']), between: (x) => x.works(x.kid, TICKS) });
  await quiet(t, 'just under it', { before: kid(['helper-tool'], { ticks: 7000 }), between: (x) => x.works(x.kid, TICKS - 1) });
  await only(t, 'a child of a child', { code: 'program_busy', before: (x) => { x.kid = x.child(['helper-tool'], { under: x.child(['tool-server']) }); },
    between: (x) => x.works(x.kid, TICKS * 3) });
  await only(t, 'many that grew a little each', { code: 'program_busy', before: (x) => { x.kids = [1, 2, 3].map(() => x.child(['helper-tool'])); },
    between: (x) => x.kids.forEach((k) => x.works(k, TICKS - 1)) });
  await only(t, 'a new child', { code: 'program_busy', between: (x) => x.child(['helper-tool'], { ticks: TICKS * 3 }) });
  await only(t, 'one grew while a bigger one ended', { code: 'program_busy', before: (x) => { x.big = x.child(['old-tool'], { ticks: 90000 }); x.kid = x.child(['helper-tool']); },
    between: (x) => { x.b.procs.delete(x.big.pid); x.works(x.kid, TICKS * 3); } });
});
test('HND-T36 s2 a busy program', async (t) => {
  await only(t, 'by its name', { code: 'program_busy', before: kid(['/opt/node/bin/vitest', 'run']) });
  await only(t, 'behind node', { code: 'program_busy', before: kid(['node', '/opt/node/bin/pnpm', 'test']) });
  await only(t, 'behind node, with flags and an ending', { code: 'program_busy', before: kid(['node', '--no-warnings', '/x/node_modules/vitest/vitest.mjs', 'run']) });
  await only(t, 'only at the second look', { code: 'program_busy', between: (x) => x.child(['vitest']) });
  await quiet(t, 'the name in another word', { before: kid(['tail', '-f', 'vitest.log']) });
  await quiet(t, 'one of another session', { before: (x) => { const o = x.b.claude('birch', { id: U(2), cwd: x.cwd }); x.child(['vitest'], { under: o.main }); } });
});
test('HND-T36 s3 a long tool call that writes nothing', async (t) => {
  const call = (x) => { const sh = x.child(['/bin/bash', '-c', 'x'], { own: true }); x.kid = x.child(['sleep', '900'], { under: sh }); };
  await only(t, 'the file says busy, all else is still', { before: (x) => { call(x); x.word({ status: 'busy' }); } });
  await only(t, 'a helper that is not finished and writes nothing', { code: 'turn_running', before: (x) => {
    x.word({ status: 'busy' }); const start = x.b.agent(x.cwd, U(1), { agent: 'a5555555555555555', description: 'weigh the plums', running: true });
    appendFileSync(join(x.folder, `${U(1)}.jsonl`), start + x.b.result('toolu_a5555555555555555', 'started') + x.b.said('claude-opus-5-5')); } });
  await only(t, 'the file says shell', { before: (x) => { call(x); x.word({ status: 'shell' }); }, code: 'background_alive' });
  await only(t, 'the file says idle, the shell is still there', { before: call, code: 'background_alive' });
  await only(t, 'the file says idle, the call has no answer yet', { code: 'tool_running',
    before: (x) => appendFileSync(join(x.folder, `${U(1)}.jsonl`), x.b.used('mcp__box__wait', { for: 'long' }, 'toolu_long')) });
  await quiet(t, 'the call was answered and the turn is over', { before: (x) => appendFileSync(join(x.folder, `${U(1)}.jsonl`),
    x.b.used('mcp__box__wait', { for: 'long' }, 'toolu_long') + x.b.result('toolu_long', 'x') + x.b.said('claude-opus-5-5')) });
});
test('HND-T36 s4 the proof lock', async (t) => {
  const waits = (x) => x.child(['flock', x.b.proofLock, 'x'], { under: x.child(['tool-server']) });
  await only(t, 'held', { code: 'proof_running', before: (x) => x.b.lock(waits(x).pid) });
  await only(t, 'waited for', { code: 'proof_running', before: (x) => x.b.lock(waits(x).pid, { wait: true }) });
  await only(t, 'waited for behind a holder that is somebody else', { code: 'proof_running',
    before: (x) => { x.b.lock(x.b.proc(1, ['flock', 'x'], { own: true }).pid); x.b.lock(waits(x).pid, { wait: true }); } });
  await quiet(t, 'held by somebody else', { before: (x) => x.b.lock(x.b.proc(1, ['flock', 'x'], { own: true }).pid) });
  await quiet(t, 'another lock of a child', { before: (x) => x.b.lock(x.child(['helper-tool']).pid, { on: x.b.file(join(x.b.home, 'other.lock'), '') }) });
});
test('HND-T36 s5 a push', async (t) => {
  const sh = (x) => x.child(['tool-server']);
  await only(t, 'git push', { code: 'push_running', before: (x) => x.child(['git', 'push', 'gh', 'HEAD'], { under: sh(x) }) });
  await only(t, 'with a folder in front', { code: 'push_running', before: (x) => x.child(['/usr/bin/git', '-C', x.cwd, '-c', 'a.b=c', 'push'], { under: sh(x) }) });
  await quiet(t, 'the word in a search', { before: (x) => x.child(['grep', 'git', 'push'], { under: sh(x) }) });
  await quiet(t, 'by somebody else', { before: (x) => x.b.proc(1, ['git', 'push'], { own: true }) });
});
test('HND-T36 s6 a detached job outlives the session and is not waited for', async (t) => {
  await quiet(t, 'its parent is gone', { between: (x) => x.works(x.kid, 9000),
    before: (x) => { x.kid = x.b.proc(1, ['vitest', 'run'], { own: true }); x.b.lock(x.kid.pid); } });
  await quiet(t, 'it left the process session of Claude', { before: (x) => { x.kid = x.child(['vitest', 'run'], { own: true, under: x.child(['tool-server']) }); },
    between: (x) => x.works(x.kid, 9000) });
});
test('HND-T36 s7 two looks', async (t) => {
  const x = await rig(t); const one = await x.look(); const copy = structuredClone(one);
  for (const [name, a, b] of [['no first look', null, one], ['none at all', undefined, undefined], ['no second look', one, null], ['the same look twice', one, one]]) not(x.judge(a, b), name);
  x.w.skew = (QUIET - 1) * 1000; not(x.judge(one, await x.look()), 'one second too early');
  x.w.skew = QUIET * 1000; const two = await x.look(); assert.equal(x.judge(one, two).idle, true, 'far enough apart');
  not(x.judge(two, one), 'the wrong way round'); assert.deepEqual(one, copy, 'judge changes nothing');
  assert.equal(x.judge(one, two).idle, true, 'the same answer again');
  const y = await rig(t, { before: (y) => y.word({ sessionId: U(1), procStart: String(y.c.main.start) }) }); y.c.pane.id = '%1';
  y.word({ status: 'busy' }); const busy = await y.look(); y.w.skew = 500_000; not(y.judge(busy, busy), 'busy twice');
  const other = structuredClone(one); const z = await rig(t); z.b.procs.delete(z.c.main.pid); z.w.skew = 500_000; not(z.judge(other, await z.look()), 'the session is gone');
});
