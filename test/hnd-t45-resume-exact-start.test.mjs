// HND-T45 (T-0247) [sev:critical] A parked session comes back as the same conversation, in its folder, with its flags, once. (plan T34)
// Owner: "goes on to starting everything back with a proper prompt and information"
// §1 same id, folder, flags, once · §2 odd folders and flags, from any place the shell stands in · §3 board: no --resume was recorded, the id is
// §4 hidden flags = not started, named; no known conversation = not started · §5 two conversations in one tmux session go to their own panes
// §6 no claude comes, or another one = not called started · §7 a slow start is waited for · §8 the keys refuse = nothing started
// §9 with the real keys, in a tmux server of its own with plain shells: the right folder, id and flags, once; a half-typed line stays as it is
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resumeBox, row, tell, U } from './fixtures/handover/resume-box.mjs';
import { tmuxBox } from './fixtures/handover/resume-tmux.mjs';
import { realStarter, starter } from './fixtures/handover/resume-names.mjs';

const FLAGS = ['--remote-control', 'box-alder', '--permission-mode', 'auto', '--model', 'opus[1m]', '--effort', 'medium'];
const claudes = (w) => [...w.b.procs.values()].filter((p) => p.argv[0].endsWith('/claude')); const at = (p) => ({ cwd: p.cwd, words: p.argv.slice(1) });

test('HND-T45 §1 the same id, folder and flags; asked again it types nothing', async (t) => {
  const w = resumeBox(t); const s = row(w.b, 'alder', 1, { row: { args: FLAGS } });
  assert.equal(await starter(w, s).probe(), 'not_done'); assert.equal(w.typed.length, 0, 'a probe only looks');
  assert.equal((await tell(() => starter(w, s).act())).code, 'fine'); assert.deepEqual(claudes(w).map(at), [{ cwd: s.cwd, words: ['--resume', U(1), ...FLAGS] }]);
  assert.equal(await starter(w, s).probe(), 'done'); assert.equal((await tell(() => starter(w, s).act())).code, 'fine');
  assert.equal(w.typed.length, 1, 'typed once'); assert.equal(claudes(w).length, 1); assert.deepEqual(w.b.refused, []);
});
const FOLDERS = { spaces: 'two  spaces ', 'one quote': "Bee's hive", 'two quotes': '"two"', dollar: '$HOME $(touch PWNED) `touch PWNED`',
  'new line': 'first\ntouch PWNED', 'tab and bang': 'a\tb!! \\n', dash: '-n;*' };
for (const [what, name] of Object.entries(FOLDERS)) {
  test(`HND-T45 §2 a folder with ${what}: one line, no control character, the exact folder from anywhere`, async (t) => {
    const w = resumeBox(t); const args = ['--add-dir', name, '--model', '']; const s = row(w.b, 'elm', 5, { cwd: join(w.b.home, 'code', name), shellAt: w.b.home, row: { args } });
    const r = await tell(() => starter(w, s).act()); assert.equal(r.code, 'fine', r.text); assert.doesNotMatch(w.typed[0].line, /[\x00-\x1f\x7f]/, 'a control character is a key');
    assert.deepEqual(claudes(w).map(at), [{ cwd: s.cwd, words: ['--resume', U(5), ...args] }]);
    for (const d of [s.cwd, w.b.home]) assert.ok(!w.exists(join(d, 'PWNED')), 'no part of a name ran');
  });
}
test('HND-T45 §2 the folder is gone: no claude in another folder', async (t) => {
  const w = resumeBox(t); const s = row(w.b, 'elm', 5, { shellAt: w.b.home }); s.cwd = join(w.b.home, 'code', 'moved away');
  const r = await tell(() => starter(w, s).act()); assert.notEqual(r.code, 'fine'); assert.deepEqual(claudes(w), []);
});
test('HND-T45 §3 a session that was begun without --resume comes back by the id of its session file', async (t) => {
  const w = resumeBox(t); const old = w.b.claude('birch', { id: U(2), resume: false, args: ['--remote-control', 'box-birch'] });
  const snap = (await w.b.scan()).panes.find((p) => p.session === 'birch'); w.kill(old.main.pid); old.pane.cmd = 'bash'; assert.ok(!old.main.argv.includes(U(2)));
  const s = row(w.b, 'birch', 2, { pane: old.pane, cwd: old.cwd, row: { sessionId: snap.sessionId, args: snap.args, claudePid: old.main.pid } });
  assert.equal(await starter(w, s).probe(), 'not_done', 'its old session file is a leftover'); assert.equal((await tell(() => starter(w, s).act())).code, 'fine');
  assert.deepEqual(claudes(w).map(at), [{ cwd: old.cwd, words: ['--resume', U(2), '--remote-control', 'box-birch'] }]);
});
test('HND-T45 §4 hidden flags: not started, the session is named', async (t) => {
  for (const o of [{ argsHidden: true, why: 'args_hidden' }, { argsHidden: true, why: 'stale_id' }, { argsHidden: true }]) {
    const w = resumeBox(t); const s = row(w.b, 'gorse', 8, { row: o }); assert.notEqual(await starter(w, s).probe(), 'done');
    const r = await tell(() => starter(w, s).act()); assert.equal(r.code, 'args_hidden'); assert.match(r.text, /gorse/); assert.equal(w.typed.length, 0);
  }
});
test('HND-T45 §4 no known conversation, or an id that is none: not started, named', async (t) => {
  for (const id of [null, '', 'x; touch PWNED', '--continue']) {
    const w = resumeBox(t); const s = row(w.b, 'hazel', 9, { row: { sessionId: id } }); const r = await tell(() => starter(w, s).act());
    assert.equal(r.code, 'no_session', String(id)); assert.match(r.text, /hazel/); assert.equal(w.typed.length, 0); assert.notEqual(await starter(w, s).probe(), 'done');
  }
});
test('HND-T45 §5 two conversations in one tmux session: each goes to its own pane', async (t) => {
  const w = resumeBox(t); const one = row(w.b, 'fir', 6); const two = row(w.b, 'fir', 7, { window: '1.0', row: { name: 'fir:1.0', args: ['--model', 'opus'] } });
  assert.notEqual(one.pane, two.pane);
  for (const s of [two, one]) assert.equal((await tell(() => starter(w, s).act())).code, 'fine');
  assert.deepEqual(w.typed.map((x) => x.pane), [two.pane, one.pane]);
  for (const [s, id] of [[one, U(6)], [two, U(7)]]) { const p = claudes(w).filter((x) => x.ppid === s.panePid); assert.equal(p.length, 1); assert.equal(p[0].argv[2], id); }
});
test('HND-T45 §6 nothing comes up, or another conversation does: not called started, named, typed once', async (t) => {
  for (const o of [{ never: true }, { swapId: U(77) }]) {
    const w = Object.assign(resumeBox(t), o); const s = row(w.b, 'alder', 1); const r = await tell(() => starter(w, s).act());
    assert.ok(o.never ? r.code === 'not_started' : /^(not_started|start_unknown)$/.test(r.code), `${JSON.stringify(o)} ${r.code}`); assert.match(r.text, /alder/); assert.equal(w.typed.length, 1);
    assert.ok(w.clock() >= 60_000 && w.clock() <= 180_000, `waited ${w.clock()} ms for startWaitSec 60`); assert.notEqual(await starter(w, s).probe(), 'done');
  }
});
test('HND-T45 §7 a start that takes 40 seconds is waited for', async (t) => {
  const w = Object.assign(resumeBox(t), { startAfterSec: 40 }); const s = row(w.b, 'alder', 1); assert.equal((await tell(() => starter(w, s).act())).code, 'fine');
  assert.equal(w.typed.length, 1); assert.equal(claudes(w).length, 1);
});
test('HND-T45 §8 the keys refuse, or the pane is gone: not called started', async (t) => {
  const w = Object.assign(resumeBox(t), { refuse: 'pane_locked' }); const s = row(w.b, 'alder', 1); const r = await tell(() => starter(w, s).act()); assert.notEqual(r.code, 'fine');
  assert.match(r.text, /alder/);
  assert.equal(w.asked, 1); assert.ok(w.clock() < 30_000, 'a refusal is said at once, not after the wait');
  const v = resumeBox(t); const g = row(v.b, 'alder', 1); v.b.panes.length = 0; assert.notEqual((await tell(() => starter(v, g).act())).code, 'fine'); assert.equal(v.typed.length, 0);
});
test('HND-T45 §9 the real keys in a tmux of its own: started once, right, and found again', { timeout: 240_000 }, async (t) => {
  const r = await tmuxBox(t, "Bee's  hive \"two\" $HOME #1\nnew"); await r.sleep(300); assert.equal(await realStarter(r).probe(), 'not_done');
  for (let i = 0; i < 2; i++) assert.equal((await tell(() => realStarter(r).act())).code, 'fine');
  assert.equal(await realStarter(r).probe(), 'done'); const want = [r.row.cwd, '--resume', r.row.sessionId, '--model', 'opus[1m]'];
  assert.deepEqual(readFileSync(r.heard, 'utf8').trim().split('\n').map((l) => JSON.parse(l)), [want]);
});
test('HND-T45 §9 the real keys, a line half typed by a dead engine: unknown, and the line stays', { timeout: 240_000 }, async (t) => {
  const r = await tmuxBox(t, 'orchard'); await r.sleep(300); const half = `claude --resume ${r.row.sessionId}`;
  await r.box.exec('tmux', ['send-keys', '-t', r.row.pane, '-l', half]); await r.sleep(300);
  assert.equal(await realStarter(r).probe(), 'unknown'); assert.equal((await tell(() => realStarter(r).act())).code, 'start_unknown'); assert.ok(!existsSync(r.heard));
  assert.ok((await r.box.exec('tmux', ['capture-pane', '-p', '-J', '-t', r.row.pane])).stdout.trimEnd().endsWith(half));
});
