// HND-T35 [sev:critical] Dev Desk T-0247: a session is parked only when it is idle. Each single reason alone says no.
// Owner words (verbatim): "takes the current system, saves all the information, let's say stops all the agents, pause all the agents rather, right?"
// HND-T35 s1 truly idle is idle, and a look only reads.
// HND-T35 s2 the word of the session file.
// HND-T35 s3 the screen: a dialog, a draft, work, copy mode, no box.
// HND-T35 s4 the transcript of the session or of a helper grew.
// HND-T35 s5 a git lock, a merge or a rebase, also in a worktree and from a folder below.
// HND-T35 s6 what cannot be read is never idle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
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

test('HND-T35 s1 truly idle', async (t) => {
  const x = await rig(t); const r = await x.two(); assert.equal(r.idle, true, `${r.code}: ${r.why}`);
  assert.deepEqual(x.b.refused, [], 'only reads'); const s = await x.look();
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s, 'a sample is plain data'); assert.deepEqual(leaks(s), [], 'and holds no text of a screen or a talk');
});
test('HND-T35 s2 the session file', async (t) => {
  await only(t, 'busy', { code: 'turn_running', between: (x) => x.word({ status: 'busy' }) });
  await only(t, 'busy at the first look only', { before: (x) => x.word({ status: 'busy' }), between: (x) => x.word({}) });
  await only(t, 'waiting', { code: 'dialog_open', between: (x) => x.word({ status: 'waiting' }) });
  await only(t, 'idle, but waiting for something', { code: 'dialog_open', between: (x) => x.word({ waitingFor: 'permission prompt' }) });
  await only(t, 'a shell in the background', { before: (x) => x.word({ status: 'shell' }), code: 'background_alive' });
  await only(t, 'a word nobody knows', { between: (x) => x.word({ status: 'compacting' }) });
  await only(t, 'no word', { between: (x) => x.word({ status: undefined }) });
  await only(t, 'another conversation', { code: 'session_changed', between: (x) => x.word({ sessionId: U(2) }) });
  await only(t, 'another process with that number', { between: (x) => x.word({ procStart: '5' }) });
});
test('HND-T35 s3 the screen', async (t) => {
  const screens = { asking: 'dialog_open', askingOverBox: 'dialog_open', menuBare: 'dialog_open', draft: 'draft_open', draftSecondLine: 'draft_open',
    busyHint: 'turn_running', noFrame: 'screen_unknown', nothing: 'screen_unknown', empty: 'screen_unknown' };
  for (const [name, code] of Object.entries(screens)) {
    await only(t, name, { code, between: (x) => { x.w.screen = SCREEN[name]; } });
  }
  await only(t, 'copy mode', { code: 'copy_mode', between: (x) => { x.w.mode = '1'; } });
  await only(t, 'a dialog that was answered in between', { before: (x) => { x.w.screen = SCREEN.asking; }, between: (x) => { x.w.screen = SCREEN.idle; } });
});
test('HND-T35 s4 the transcripts', async (t) => {
  const helper = (x, id = 'a1111111111111111') => join(x.folder, U(1), 'subagents', `agent-${id}.jsonl`);
  await only(t, 'the session', { code: 'session_moved', between: (x) => appendFileSync(join(x.folder, `${U(1)}.jsonl`), '{}\n') });
  await only(t, 'one byte', { code: 'session_moved', between: (x) => appendFileSync(join(x.folder, `${U(1)}.jsonl`), '\n') });
  await only(t, 'a helper', { code: 'helper_running', between: (x) => appendFileSync(helper(x), '{}\n') });
  await only(t, 'a new helper', { code: 'helper_running', between: (x) => writeFileSync(helper(x, 'a3333333333333333'), '{}\n') });
  await only(t, 'a helper of a workflow', { code: 'helper_running', before: (x) => x.b.file(join(x.folder, U(1), 'subagents', 'workflows', 'wf_1a2b3c4d-5e6', 'agent-a4.jsonl'), '{}\n'),
    between: (x) => appendFileSync(join(x.folder, U(1), 'subagents', 'workflows', 'wf_1a2b3c4d-5e6', 'agent-a4.jsonl'), '{}\n') });
  await t.test('the transcript of another session does not count', async (t) => {
    const x = await rig(t, { before: (x) => x.b.transcript(x.cwd, U(2)) });
    const r = await x.two(() => appendFileSync(join(x.folder, `${U(2)}.jsonl`), '{}\n')); assert.equal(r.idle, true, `${r.code}: ${r.why}`);
  });
});
test('HND-T35 s5 git', async (t) => {
  const mark = (name, dir) => ({ [dir ? 'dir' : 'file']: name });
  for (const m of [mark('index.lock'), mark('MERGE_HEAD'), mark('rebase-merge', true), mark('rebase-apply', true)]) {
    const put = (git) => (m.dir ? mkdirSync(join(git, m.dir)) : writeFileSync(join(git, m.file), 'x'));
    await only(t, m.file ?? m.dir, { code: 'git_open', between: (x) => put(join(x.cwd, '.git')) });
  }
  // In a worktree .git is a file that names the real folder.
  await only(t, 'the lock of a worktree', { code: 'git_open', between: (x) => {
    const real = join(x.b.home, 'elsewhere', 'worktrees', 'orchard'); mkdirSync(join(x.b.home, 'elsewhere', 'worktrees'), { recursive: true });
    renameSync(join(x.cwd, '.git'), real); writeFileSync(join(x.cwd, '.git'), `gitdir: ${real}\n`); writeFileSync(join(real, 'index.lock'), '');
  } });
  await only(t, 'a session in a folder below', { code: 'git_open', below: true, between: (x) => writeFileSync(join(x.top, '.git', 'index.lock'), '') });
  await t.test('a folder without git', async (t) => {
    const x = await rig(t, { before: (x) => rmSync(join(x.cwd, '.git'), { recursive: true }) }); const r = await x.two(); assert.equal(r.idle, true, `${r.code}: ${r.why}`);
  });
});
test('HND-T35 s6 what cannot be read', async (t) => {
  const pid = (x) => String(x.c.main.pid);
  await only(t, 'no session file', { between: (x) => rmSync(join(x.b.sessionsDir, `${pid(x)}.json`)) });
  await only(t, 'no session file at both looks', { code: 'idle_unknown', first: (x) => rmSync(join(x.b.sessionsDir, `${pid(x)}.json`)) });
  await only(t, 'an empty session file', { between: (x) => writeFileSync(join(x.b.sessionsDir, `${pid(x)}.json`), '') });
  await only(t, 'no transcript', { between: (x) => rmSync(join(x.folder, `${U(1)}.jsonl`)) });
  await only(t, 'no transcript at both looks', { first: (x) => rmSync(join(x.folder, `${U(1)}.jsonl`)) });
  await only(t, 'the folder of the helpers', { between: (x) => { const d = join(x.folder, U(1), 'subagents'); chmodSync(d, 0); x.last.push(() => chmodSync(d, 0o700)); } });
  await only(t, 'the folder of the helpers, at both looks', { code: 'idle_unknown', first: (x) => {
    const d = join(x.folder, U(1), 'subagents'); chmodSync(d, 0); x.last.push(() => chmodSync(d, 0o700)); } });
  await only(t, 'a child, at both looks', { code: 'idle_unknown', first: (x) => rmSync(join(x.b.procDir, String(x.child(['helper-tool']).pid), 'stat')) });
  await only(t, 'the process', { code: 'session_gone', between: (x) => rmSync(join(x.b.procDir, pid(x), 'stat')) });
  await only(t, 'a child', { before: (x) => { x.kid = x.child(['helper-tool']); }, between: (x) => rmSync(join(x.b.procDir, String(x.kid.pid), 'stat')) });
  await only(t, 'the list of locks', { between: (x) => rmSync(join(x.b.procDir, 'locks')) });
  await only(t, 'ps', { between: (x) => { x.b.failCmd = (cmd) => cmd === 'ps'; } });
  await only(t, 'tmux', { between: (x) => { x.b.tmuxUp = false; } });
});
