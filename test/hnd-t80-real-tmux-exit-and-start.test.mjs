// HND-T80 [sev:critical] Dev Desk T-0247: the exit, the shell line and the message once on a real tmux of the test's own, with a stand-in claude.
// Owner words (verbatim): "goes on to starting everything back with a proper prompt and information"
// The made-up boxes of T40 to T55 answer as we think that tmux answers; here tmux itself does. The Claude is a stand-in (tty-claude.cjs), so this
// proves nothing about the screens of a real Claude.
// HND-T80 s1 start, message, exit, parked line, start again: one Claude at each moment · s2 what a killed run left is finished with one Enter, and one letter more is not touched
// HND-T80 s3 the exit question with a resting helper · s4 a message left in the box: short = entered once; long, shown as a placeholder = not touched
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { hasTmux, until } from './fixtures/chat/tmux-box.mjs';
import { tmuxBox } from './fixtures/handover/resume-tmux.mjs';
import { headerFor, realExecIn } from '../src/chat-pane.mjs';
import { openKeys, windowShape } from '../src/handover-keys.mjs';
import { resumeScript } from '../src/handover-card.mjs';
import { openWindows } from '../src/handover-window.mjs';
import { openPark } from '../src/handover-park.mjs';
import { openResume, startLine } from '../src/handover-resume.mjs';
import { openTalk, openTalkPane } from '../src/handover-talk.mjs';

const opts = { skip: hasTmux ? false : 'tmux is not on this machine', timeout: 240_000 }, NOTE = '# HANDOVER H-20261224-231500-a1b2 PARKED. Do not start claude here. See /made/up/CARD.txt';
async function rig(t) {
  const r = await tmuxBox(t, 'code/plum press'), here = join(import.meta.dirname, 'fixtures', 'handover'), bin = join(r.box.home, '..', 'bin');
  copyFileSync(join(here, 'tty-claude.cjs'), join(bin, 'claude')); chmodSync(join(bin, 'claude'), 0o755); copyFileSync(join(here, 'spike-exit-menu-helper.txt'), join(bin, 'exit-menu.txt')); mkdirSync(r.config.lockDir, { recursive: true });
  // Δ 2026-12-26 (T-0247): the window the engine makes has a login shell, and /etc/profile of Debian (the test box) sets PATH anew there: "claude" was not found, s5 red.
  // The first line does the same on each machine; the second one is what the profile of a person does, who has claude in a folder of his own.
  writeFileSync(join(r.box.home, '.bash_profile'), `PATH=/usr/local/bin:/usr/bin:/bin\nPATH='${bin}:${dirname(process.execPath)}':"$PATH"\n`);
  const config = { ...r.config, exitWaitSec: 20, inputLine: '^\\s*[\\u2502|]?\\s*[>\\u276f]\\s?(.*?)\\s*[\\u2502|]?\\s*$', inputFrame: '^\\s*[\\u256d\\u2570]?\\u2500{10,}[\\u256e\\u256f]?\\s*$' };
  const sock = (await r.box.exec('tmux', ['display-message', '-p', '#{socket_path}'])).stdout.trim(), box = { ...r.box, execIn: (cmd, a, input) => realExecIn('tmux', ['-S', sock, ...a], input) };
  const keys = openKeys({ box, config, sleep: r.sleep }), park = openPark({ box, keys, config, sleep: r.sleep, parkedLine: NOTE }), resume = openResume({ box, keys, config, sleep: r.sleep, parkedLine: NOTE });
  const heard = () => { try { return readFileSync(join(box.home, 'heard.log'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } }, did = (x) => heard().filter((e) => e.did === x);
  const send = (...a) => box.exec('tmux', ['send-keys', '-t', r.row.pane, ...a]), screen = async () => (await box.exec('tmux', ['capture-pane', '-p', '-J', '-t', r.row.pane])).stdout;
  // The row as the engine reads it from the session file of the Claude that runs now.
  const now = () => { const dir = join(box.claudeDir, 'sessions'), f = JSON.parse(readFileSync(join(dir, readdirSync(dir).find((x) => /^\d+\.json$/.test(x))), 'utf8')); return { ...r.row, claudePid: f.pid, procStart: String(f.procStart) }; };
  const start = (o) => resume.start(r.row).act(o), up = async () => { const x = await start({}); assert.equal(x.typed, true); await until('its file', () => did('ready').length); return now(); };
  return { ...r, box, sock, resume, config, keys, park, start, up, now, did, send, screen, talk: () => openTalk({ pane: openTalkPane({ box, config, sleep: r.sleep }), config: { startedBy: 'owner1' } }) };
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test('HND-T80 s1 there and back in one window', opts, async (t) => {
  const r = await rig(t), a = await r.up(); const text = 'HANDOVER H-20261224-231500-a1b2: pause.\n1. One.\n2. Two.'; const got = await r.talk().say({ session: a, text, n: 900001 }); assert.equal(got.state, 'sent', got.why); await until('heard', () => r.did('heard').length);
  assert.deepEqual(r.did('heard').map((e) => e.text), [`${headerFor('owner1', 'P-900001')}\n${text}`]);
  const door = r.park.park(a); assert.equal(await door.probe(), 'not_done'); assert.deepEqual(await door.act({ resting: [] }), { line: null }); assert.equal(await door.probe(), 'done'); assert.equal(alive(a.claudePid), false); assert.match(await r.screen(), /# HANDOVER H-20261224-231500-a1b2 PARKED/);
  assert.equal((await r.start({ left: true })).typed, true); const b = r.now(); assert.notEqual(b.claudePid, a.claudePid); assert.deepEqual(r.did('ready').map((e) => [e.id, e.cwd, e.args]), Array(2).fill([r.row.sessionId, r.row.cwd, ['--resume', r.row.sessionId, ...r.row.args]])); assert.equal((await r.start({})).typed, false, 'it lives: nothing is typed');
});
test('HND-T80 s2 what a killed run left', opts, async (t) => {
  const r = await rig(t), a = await r.up(), door = r.park.park(a);
  await r.send('-l', '/exit'); await until('it stands there', async () => /\/exit/.test(await r.screen())); assert.equal(await door.typed(), true); await door.act({ resting: [] }); assert.equal(alive(a.claudePid), false); assert.equal(r.did('heard').length, 0);
  const line = startLine(r.row); await r.send('-l', `${line} x`); await until('it stands there', async () => (await r.screen()).includes(r.row.sessionId)); await assert.rejects(r.start({ own: true, left: true }), (e) => e.code === 'start_unknown'); assert.equal(r.did('ready').length, 1); assert.ok((await r.screen()).trimEnd().endsWith(' x'));
  await r.send('C-u'); await r.send('-l', line); await until('the line', async () => (await r.screen()).trimEnd().endsWith("'opus[1m]'")); await r.start({ own: true, left: true }); assert.equal(r.did('ready').length, 2);
  const b = r.now(); await r.park.park(b).act({ resting: [] }); await r.send('-l', NOTE); await until('the note', async () => (await r.screen()).trimEnd().endsWith('CARD.txt')); await r.start({ own: false, left: true }); assert.equal(r.did('ready').length, 3); assert.equal(alive(r.now().claudePid), true);
});
test('HND-T80 s3 the exit question', opts, async (t) => {
  // The file "helper" is there before the start, so the stand-in draws the helper line and says busy, as the spike saw it.
  for (const [resting, picks] of [[[], []], [['a1'], ['Exit and stop tasks']]]) await t.test(`resting: ${resting.length}`, opts, async (s) => {
    const r = await rig(s); writeFileSync(join(r.box.home, 'helper'), ''); const a = await r.up(), door = r.park.park(a);
    if (resting.length) await door.act({ resting }); else await assert.rejects(door.act({ resting }), (e) => e.code === 'work_started'); assert.deepEqual(r.did('pick').map((e) => e.line), picks); assert.equal(alive(a.claudePid), !resting.length);
  });
});
test('HND-T80 s4 a message left in the box', opts, async (t) => {
  const r = await rig(t), a = await r.up(), hand = r.keys.claude(a), put = async (text) => { await r.box.execIn('tmux', ['load-buffer', '-b', 'left', '-'], text); await r.box.exec('tmux', ['paste-buffer', '-p', '-r', '-d', '-b', 'left', '-t', r.row.pane]); };
  assert.equal(await hand.message('From the desk, owner1, P-900001:\na short one'), 'empty'); await put('From the desk, owner1, P-900001:\na short one'); await until('pasted', async () => /a short one/.test(await r.screen()));
  assert.equal(await hand.message('From the desk, owner1, P-900001:\na short on'), 'other'); assert.equal(r.did('heard').length, 0); assert.equal(await hand.message('From the desk, owner1, P-900001:\na short one'), 'entered'); await until('heard', () => r.did('heard').length === 1);
  const long = `From the desk, owner1, P-900002:\n${Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n')}`; await put(long); await until('pasted', async () => /Pasted text/.test(await r.screen())); assert.equal(await hand.message(long), 'other'); assert.equal(r.did('heard').length, 1);
});
// HND-T80 s5 a window that is lost is made again by the engine, or by hand with lines C and B: Claude leads it, so the message and the exit go in. The
// default shell of the server is /bin/sh, as on the machine this was built for (a server that cron started).
test('HND-T80 s5 a lost window', opts, async (t) => {
  const r = await rig(t), kept = []; await r.box.exec('tmux', ['set-option', '-g', 'default-shell', '/bin/sh']); await r.box.exec('tmux', ['set-option', '-g', 'exit-empty', 'off']);
  const run = { facts: () => ({}), keep: (n, x) => kept.push([n, x]), note: () => {}, line: () => {}, row: () => ({}) }, windows = openWindows({ box: r.box, keys: r.keys, config: { ...r.config, windowOptions: { '@folder': '{cwd}' } }, sleep: r.sleep });
  const birch = { ...r.row, name: 'birch', pane: '%77', panePid: 1, sessionId: r.row.sessionId.replace(/^......../, 'abcdef01') }; assert.equal(await windows.server(), true);
  const w = await windows.windowFor(run, birch); assert.match(w.pane, /^%\d+$/); assert.notEqual(w.pane, '%77'); assert.deepEqual(kept.find(([n]) => n === 'birch')[1], { window: { pane: w.pane, panePid: w.panePid } });
  const ask = async (f) => (await r.box.exec('tmux', ['display-message', '-p', '-t', w.pane, f])).stdout.trim(); assert.equal(await ask('#{session_name}|#{pane_current_command}|#{pane_current_path}'), `birch|bash|${r.row.cwd}`); assert.equal((await r.box.exec('tmux', ['show-options', '-qv', '-t', '=birch:', '@folder'])).stdout.trim(), r.row.cwd);
  assert.equal((await windows.windowFor(run, birch)).pane, w.pane, 'a second time the same bare window is taken'); await r.resume.start(w).act({}); const a = { ...r.now(), name: 'birch', pane: w.pane, panePid: w.panePid, sessionId: birch.sessionId };
  assert.equal(windowShape('/proc', a.claudePid), null); assert.equal((await r.talk().say({ session: a, text: 'HANDOVER H-20261224-231500-a1b2: resume.', n: 900001 })).state, 'sent'); await r.park.park(a).act({ resting: [] }); assert.equal(alive(a.claudePid), false);
  // By hand, word for word from resume-by-hand.sh; only the systemd scope is left out, and the socket is the one of this test.
  const cedar = { ...birch, name: 'cedar', children: [], branch: 'b', args: [] }, text = resumeScript({ run: { id: 'H-20261224-231500-a1b2' }, snapshot: { at: Date.now(), sessions: [cedar], strays: [], notLooked: [] }, projects: '/x' }), lineAt = (x) => text.split(`\n# ${x}\n`)[1].split('\n')[0];
  const c = lineAt('C'); assert.match(c, /^systemd-run --user --scope tmux /); await r.box.exec('bash', ['-c', c.replace('systemd-run --user --scope tmux', `tmux -S '${r.sock}'`)]); const pane = (await r.box.exec('tmux', ['display-message', '-p', '-t', '=cedar:', '#{pane_id}'])).stdout.trim(), n = r.did('ready').length;
  await until('its shell', async () => /[$#] ?$/.test((await r.box.exec('tmux', ['capture-pane', '-p', '-t', pane])).stdout.trimEnd())); await r.box.exec('tmux', ['send-keys', '-t', pane, '-l', lineAt('B')]); await r.box.exec('tmux', ['send-keys', '-t', pane, 'Enter']); await until('up', () => r.did('ready').length > n); assert.equal(windowShape('/proc', r.now().claudePid), null);
});
// HND-T80 s6 Δ 2027-01-01 (lead, after the owner's dry run: "find claude as a child of the pane process, not only pane_current_command"): the window was started as
// sh -c 'bash -lc "claude ..."'. tmux calls it "sh"; message and exit go in all the same, the window closes with its Claude, and a plain one is made for the same conversation.
test('HND-T80 s6 a window that tmux calls sh', opts, async (t) => {
  const r = await rig(t), kept = []; await r.box.exec('tmux', ['set-option', '-g', 'default-shell', '/bin/sh']); await r.box.exec('tmux', ['set-option', '-g', 'exit-empty', 'off']); const id = r.row.sessionId.replace(/^......../, 'abcdef02');
  const w = await r.box.exec('tmux', ['new-session', '-d', '-P', '-F', '#{pane_id}|#{pane_pid}', '-s', 'hazel', '-c', r.row.cwd, `bash -lc "claude --resume ${id}"`]), [pane, panePid] = w.stdout.trim().split('|'); await until('up', () => r.did('ready').length === 1);
  const a = { ...r.now(), name: 'hazel', pane, panePid: Number(panePid), sessionId: id, args: [] }, ask = async (p, f) => (await r.box.exec('tmux', ['display-message', '-p', '-t', p, f])).stdout.trim();
  assert.equal(await ask(pane, '#{pane_current_command}'), 'sh', 'the shape of the real one'); assert.notEqual(a.claudePid, a.panePid); assert.equal(windowShape('/proc', a.claudePid), null);
  const text = 'HANDOVER H-20261224-231500-a1b2: pause.'; const got = await r.talk().say({ session: a, text, n: 900001 }); assert.equal(got.state, 'sent', got.why); await until('heard', () => r.did('heard').length === 1);
  const door = r.park.park(a); await door.act({ resting: [] }); assert.equal(await door.probe(), 'done'); assert.equal(alive(a.claudePid), false); await until('its window is gone', async () => (await r.box.exec('tmux', ['has-session', '-t', '=hazel'])).code !== 0);
  const run = { facts: () => ({}), keep: (n, x) => kept.push([n, x]), note: () => {}, line: () => {}, row: () => ({}) }, windows = openWindows({ box: r.box, keys: r.keys, config: r.config, sleep: r.sleep });
  const n = await windows.windowFor(run, a); assert.notEqual(n.pane, pane); assert.equal(await ask(n.pane, '#{session_name}|#{pane_current_command}|#{pane_current_path}'), `hazel|bash|${r.row.cwd}`); assert.equal((await r.resume.start(n).act({})).typed, true);
  await until('up again', () => r.did('ready').length === 2); assert.deepEqual(r.did('ready').map((e) => e.id), [id, id], 'the same conversation'); const b = r.now(); assert.notEqual(b.claudePid, a.claudePid); assert.equal(windowShape('/proc', b.claudePid), null); assert.match(await ask(n.pane, '#{pane_current_command}'), /^(claude|node)$/);
});
