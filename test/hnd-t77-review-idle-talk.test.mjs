// HND-T77 [sev:critical] Dev Desk T-0247: review of idle and talk, findings 1, 2, 5 and 6.
// Owner words (verbatim): "stops all the agents, pause all the agents rather, right?"
// HND-T77 s1 the tool servers that Claude keeps running do not hold a run back; a real npm test does.
// HND-T77 s2 an open helper counts also when the file says idle: no in a normal run, resting at the limit.
// HND-T77 s3 at the limit the processor time of Claude itself counts.
// HND-T77 s4 the pause goes to a session whose turn is over while its helpers run, and never into a running turn.
// HND-T77 s5 a helper that its session stopped, or that died with an earlier Claude, is not open; one that was taken up again is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { U, leaks, makeBox } from './fixtures/handover/box.mjs';
import { PATTERNS, SCREEN, load, paneSim } from './fixtures/chat/pane-sim.mjs';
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
  const config = { ...b.config, idleQuietSec: QUIET, idleCpuTicks: TICKS, busyCommands: ['vitest', 'pnpm', 'npm', 'playwright', 'docker'], ...PATTERNS, lockDir: join(b.top, 'locks') };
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
const quiet = (t, name, o = {}) => t.test(name, async (t) => {
  const x = await rig(t, o); await x.two(o.between); assert.equal(x.plain.idle, true, `${x.plain.code}: ${x.plain.why}`); });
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

const under = (argv, o) => (x) => { x.kid = x.child(argv, o); };
test('HND-T77 s1 tool servers', async (t) => {
  // The shapes on the server: npm exec > sh -c > node, all in the process session of Claude.
  await quiet(t, 'npm exec, its shell and node', { before: (x) => {
    const top = x.child(['npm', 'exec', '@playwright/mcp@latest']), sh = x.child(['sh', '-c', 'playwright-mcp'], { under: top });
    x.kid = x.child(['node', '/x/_npx/1/node_modules/.bin/playwright-mcp'], { under: sh });
  }, between: (x) => x.works(x.kid, TICKS - 1) });
  await quiet(t, 'npx with a flag', { before: under(['npx', '-y', '@playwright/mcp@latest']) });
  await quiet(t, 'npx with a server of a known tool', { before: under(['npx', 'playwright', 'run-test-mcp-server']) });
  await quiet(t, 'pnpm dlx', { before: under(['pnpm', 'dlx', 'notes-mcp']) });
  await quiet(t, 'node and a server file', { before: under(['node', '/x/@playwright/mcp/cli.js']) });
  const no = (name, argv, o = {}) => only(t, name, { code: 'program_busy', before: under(argv), ...o });
  await no('a server that works', ['npm', 'exec', '@playwright/mcp@latest'], { between: (x) => x.works(x.kid, TICKS) });
  await no('npm test', ['npm', 'test']); await no('npm run', ['npm', 'run', 'mcp']); await no('npm exec of a busy program', ['npm', 'exec', '--', 'vitest', 'run']);
  await no('with its version', ['npm', 'exec', 'vitest@3']); await no('npx of a busy program', ['npx', 'playwright', 'test']); await no('behind node', ['node', '/x/bin/npm-cli.js', 'test']);
  await only(t, 'under a shell of Claude', { code: 'background_alive', before: (x) => x.child(['npm', 'exec', 'notes-mcp'], { under: x.child(['/bin/bash', '-c', 'x'], { own: true }) }) });
});
const open = (x) => { helpers(A)(x); x.word({}); };
test('HND-T77 s2 an open helper and the word idle', async (t) => {
  const x = await rig(t, { before: open }); const r = await x.two();
  not(x.plain, 'a normal run', 'helper_running'); assert.deepEqual(x.plain.names, [A], 'named');
  assert.equal(r.idle, true, `${r.code}: ${r.why}`); assert.deepEqual(r.resting, [A]);
});
test('HND-T77 s3 Claude itself works', async (t) => {
  await only(t, 'at the limit', { code: 'turn_running', before: helpers(A), between: (x) => x.works(x.c.main, TICKS) });
  await only(t, 'the file says idle', { code: 'turn_running', before: open, between: (x) => x.works(x.c.main, TICKS) });
  const x = await rig(t, { before: helpers(A) }); assert.equal((await x.two((x) => x.works(x.c.main, TICKS - 1))).idle, true, 'just under it');
  const y = await rig(t, { before: helpers(A) }); assert.equal((await y.two((y) => y.works(y.c.main, TICKS * 2), QUIET * 3)).idle, true,
    'the limit is for one pause of idleQuietSec, a longer gap gives more');
  await quiet(t, 'a normal run asks the file', { between: (x) => x.works(x.c.main, TICKS * 3) });
});

// The last line that Claude writes for a helper it stopped (seen on the server; it sets no finished mark).
const cut = (text = '[Request interrupted by user]', type = 'user') => JSON.stringify({ type, message: { role: type, content: [{ type: 'text', text }] } }) + '\n';
test('HND-T77 s5 stopped and dead helpers', async (t) => {
  const ends = (...lines) => (x) => { open(x); appendFileSync(log(x, A), lines.join('')); };
  await quiet(t, 'stopped', { before: ends(cut()) });
  await quiet(t, 'stopped in a tool', { before: ends(cut('[Request interrupted by user for tool use]')) });
  const still = async (name, before, code = 'helper_running') => t.test(name, async (t) => { const x = await rig(t, { before }); await x.two(); not(x.plain, name, code); });
  await still('taken up again', (x) => ends(cut(), x.b.asked())(x));
  await still('a request was sent after it', ends(cut(), '{"type":"api-request"}\n'));
  await still('a line begins after it', ends(cut(), '{"type":"assist'));
  await still('empty bytes after it', ends(cut(), '\0'.repeat(64)));
  await still('the words inside a longer question', ends(cut('[Request interrupted by user] is what I saw, look why')));
  await still('the words said by the helper', ends(cut('[Request interrupted by user]', 'assistant')));
  await still('one stopped, one open', (x) => { helpers(A, B)(x); x.word({}); appendFileSync(log(x, A), cut()); });
  await still('stopped, but a shell runs', (x) => { ends(cut())(x); x.child(['/bin/bash', '-c', 'x'], { own: true }); }, 'background_alive');
  // The server went down: a tool without an answer, half a line, empty bytes. Claude was started after that.
  for (const [name, tail] of [['a tool without an answer', ''], ['half a line', '{"type":"assist'], ['empty bytes', '\0'.repeat(64)]]) {
    await quiet(t, `died before this Claude: ${name}`, { before: (x) => { ends(tail)(x); x.word({ startedAt: Date.now() + 5000 }); } });
    await still(`the same after its start: ${name}`, (x) => { ends(tail)(x); x.word({ startedAt: Date.now() - 3600_000 }); });
  }
});

// ---- the message: a made-up pane whose session file and process table are real files
const WAITS = (n) => `\u273b Waiting for ${n} background agent${n > 1 ? 's' : ''} to finish`;
const shown = (n, box) => { const s = list(n, box); s[2] = WAITS(n); return s; };
async function talkRig(t, { status = 'busy', screen = shown(1) } = {}) {
  const sim = paneSim(t, { screen, showPaste: true }), top = mkdtempSync(join(tmpdir(), 'desk-hnd-talk-')); t.after(() => rmSync(top, { recursive: true, force: true }));
  const { openTalk, openTalkPane } = await load('src/handover-talk.mjs'); 
  const claudeDir = join(top, 'claude'), procDir = join(top, 'proc'); mkdirSync(join(claudeDir, 'sessions'), { recursive: true });
  for (const [pid, s] of Object.entries(sim.w.stat)) { mkdirSync(join(procDir, pid), { recursive: true });
    writeFileSync(join(procDir, pid, 'stat'), `${pid} (claude) ${[s.state, s.ppid, s.pgrp, s.pgrp, 0, s.tpgid, ...Array(13).fill(0), s.start, 0].join(' ')}`); }
  const word = (o) => writeFileSync(join(claudeDir, 'sessions', '4242.json'), JSON.stringify({ ...sim.w.file, ...o })); word({ status });
  // What the made-up pane does for its own idle screen, for a screen with helpers too.
  const paste = (n) => sim.on('paste-buffer', n, (w) => { w.screen = shown(1, `\u276f\u00a0From the desk, owner1, P-900001:`); });
  const box = { exec: sim.exec, execIn: sim.options.execIn, claudeDir, procDir };
  const pane = openTalkPane({ box, config: { ...PATTERNS, lockDir: sim.lockDir, settleMs: 1 }, sleep: sim.options.sleep });
  const talk = openTalk({ pane, config: { startedBy: 'owner1' } }), session = { pane: sim.w.pane, claudePid: 4242, sessionId: sim.w.sessionId };
  return { ...sim, word, paste, say: () => talk.say({ session, text: 'pause', n: 900001 }) };
}
test('HND-T77 s4 the pause and running helpers', async (t) => {
  for (const [name, n] of [['one helper', 1], ['a long list of helpers under the box', 9]]) await t.test(name, async (t) => {
    const x = await talkRig(t, { screen: shown(n) }); x.paste(1); assert.deepEqual(await x.say(), { state: 'sent', why: null });
    assert.deepEqual([x.pastes(), x.pressed()], [1, ['Enter']]);
  });
  const queued = async (name, why, o, plan = () => {}) => t.test(name, async (t) => {
    const x = await talkRig(t, o); plan(x); assert.deepEqual(await x.say(), { state: 'queued', why }); assert.deepEqual(x.keys(), [], 'zero bytes');
  });
  await queued('a turn that shows no sign', 'busy', { screen: SCREEN.idle });
  await queued('the line stands higher up, new work under it', 'busy', { screen: [WAITS(1), '\u25cf more', ...shown(1).slice(4)] });
  await queued('the turn star turns again', 'busy', { screen: ['\u273b Working\u2026 (12s \u00b7 esc to interrupt)', ...shown(1).slice(3)] });
  await queued('a draft', 'draft', { screen: shown(1, '\u276f\u00a0half a thought') });
  await queued('a turn begins between the two looks', 'busy', {}, (x) => x.on('capture-pane', 2, (w) => { w.screen = SCREEN.idle; }));
  await queued('a question by the file', 'waiting', { status: 'waiting' });
  await queued('a draft over a long list', 'draft', { status: 'idle', screen: shown(9, '\u276f\u00a0half') });
});
