// MYT-T12 [sev:high] Dev Desk T-0429: the tmux hook that tells a relay from the owner (scripts/time-relay-install.mjs), proved on a throwaway tmux server (tmux -L <name>).
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents."
// MYT-T12 s1 no flag: nothing changes (no conf, no log, no hook). s2 --apply: a send-keys to a session named "two words" writes one line "<epoch> two words"; paste-buffer too.
// MYT-T12 s3 --undo --apply removes the hooks and the marker block and leaves the log. s4 the tick trims the relay log to 31 days.
// MYT-T12 s5 a log that cannot be written: no window goes into view mode, and the next typed line arrives. s6 copy mode: its keys, q and cancel write no line; a relay after them does, and so does a paste into a pane in copy mode.
// Never the default tmux server and never a real conf file: every call names its own socket, conf and log. Skipped with a reason when tmux is not on this machine (as CHT-T7).
// Mutants: the name unquoted in the run-shell line; --undo leaves the marker block; no flag applies; the trim keeps 40 days.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { guardEnv } from './helpers/no-real-home.mjs';
import { line, rig } from './fixtures/my-time/rig.mjs';
import { at } from './fixtures/my-time/make.mjs';

const ROOT = new URL('..', import.meta.url).pathname; const has = spawnSync('tmux', ['-V'], { encoding: 'utf8' }).status === 0; const skip = has ? false : 'tmux is not on this machine';
const until = async (fn, ms = 6000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) { const v = fn(); if (v) return v; } return fn(); };
let n = 0; const ODD = "it's  $x"; // an apostrophe, two spaces and a dollar: each breaks a name that is not quoted for the shell
function box(t) {
  const top = mkdtempSync(join(tmpdir(), 'myt12-')); const sock = `myt12-${process.pid}-${++n}`; const f = { conf: join(top, 'tmux.conf'), log: join(top, 'relay.log') };
  const tmux = (...a) => spawnSync('tmux', ['-L', sock, '-f', '/dev/null', ...a], { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: top, TMUX_TMPDIR: top } });
  t.after(() => { tmux('kill-server'); rmSync(top, { recursive: true, force: true }); });
  const install = (...a) => spawnSync(process.execPath, ['--no-warnings', 'scripts/time-relay-install.mjs', '--log', f.log, '--conf', f.conf, '-L', sock, ...a], { cwd: ROOT, encoding: 'utf8', env: guardEnv({ PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, HOME: top, TMUX_TMPDIR: top, LANG: 'C.UTF-8' }), timeout: 60000 });
  return { top, sock, f, tmux, install };
}
const rows = (f) => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean) : []);

test('MYT-T12 s1 no flag changes nothing: no conf, no log, no hook', { skip }, (t) => {
  const b = box(t); assert.equal(b.tmux('new-session', '-d', '-s', 'two words').status, 0); const was = b.tmux('show-hooks', '-g').stdout;
  const r = b.install(); assert.equal(r.status, 0, r.stderr); assert.ok(r.stdout.length > 0, 'it says what it would do'); assert.ok(!existsSync(b.f.conf) && !existsSync(b.f.log), 'no file made'); assert.equal(b.tmux('show-hooks', '-g').stdout, was);
});
test('MYT-T12 s2 --apply: send-keys and paste-buffer to a session named "two words" each write one line "<epoch> two words"', { skip }, async (t) => {
  const b = box(t); assert.equal(b.tmux('new-session', '-d', '-s', 'two words').status, 0); const r = b.install('--apply'); assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(readFileSync(b.f.conf, 'utf8'), /after-send-keys[\s\S]*after-paste-buffer|after-paste-buffer[\s\S]*after-send-keys/); const hk = b.tmux('show-hooks', '-g').stdout; assert.ok(/after-send-keys.*run-shell/.test(hk) && /after-paste-buffer.*run-shell/.test(hk), hk); // tmux 3.0a lists bare hook names always: look for run-shell
  assert.ok(rows(b.f.log).some((l) => /^\d+ #installed$/.test(l)), 'the installed line'); const base = rows(b.f.log).length;
  b.tmux('send-keys', '-t', 'two words', 'x'); await until(() => rows(b.f.log).length > base); const a = rows(b.f.log); assert.equal(a.length, base + 1, 'one line for one send-keys'); assert.match(a.at(-1), /^\d{10} two words$/); assert.ok(Math.abs(Number(a.at(-1).split(' ')[0]) - Date.now() / 1000) < 30);
  b.tmux('set-buffer', 'hello'); b.tmux('paste-buffer', '-t', 'two words'); await until(() => rows(b.f.log).length > base + 1); assert.equal(rows(b.f.log).length, base + 2, 'one line for one paste-buffer'); assert.match(rows(b.f.log).at(-1), /^\d{10} two words$/);
  assert.ok(!rows(b.f.log).some((l) => l.includes('hello')), 'no text of the keys');
  assert.equal(b.tmux('new-session', '-d', '-s', ODD).status, 0); const k = rows(b.f.log).length; b.tmux('send-keys', '-t', ODD, 'x'); await until(() => rows(b.f.log).length > k); assert.match(rows(b.f.log).at(-1), new RegExp(`^\\d{10} ${ODD.replace(/[$]/g, '\\$&')}$`), 'two spaces in a name stay two spaces: the name is quoted for the shell');
});
test('MYT-T12 s3 --undo --apply removes the hooks and the marker block and leaves the log', { skip }, (t) => {
  const b = box(t); b.tmux('new-session', '-d', '-s', 'two words'); writeFileSync(b.f.conf, '# my own line\nset -g status off\n'); assert.equal(b.install('--apply').status, 0); const mid = readFileSync(b.f.conf, 'utf8'); assert.ok(mid.includes('# my own line') && mid.length > 40);
  const u0 = b.install('--undo'); assert.equal(u0.status, 0); assert.equal(readFileSync(b.f.conf, 'utf8'), mid, '--undo alone only says what it would do'); const u = b.install('--undo', '--apply'); assert.equal(u.status, 0, u.stderr);
  assert.equal(readFileSync(b.f.conf, 'utf8'), '# my own line\nset -g status off\n', 'the conf is as it was'); const hooks = b.tmux('show-hooks', '-g').stdout; assert.ok(!/run-shell/.test(hooks), hooks); assert.ok(existsSync(b.f.log), 'the log stays');
});
test('MYT-T12 s4 the tick trims the relay log to 31 days and keeps the recent lines', async (t) => {
  const r = await rig(t, { clock: at('12:00'), relay: true }); const sec = (ms) => Math.floor(ms / 1000); const D = 86400000;
  writeFileSync(r.files.relayLog, [`${sec(at('12:00') - 40 * D)} two words`, `${sec(at('12:00') - 32 * D)} two words`, `${sec(at('12:00') - 5 * D)} #installed`, `${sec(at('12:00') - 30 * D)} two words`, `${sec(at('12:00') - 60000)} two words`].join('\n') + '\n'); await r.ticks(2);
  const kept = rows(r.files.relayLog); assert.equal(kept.length, 3, kept.join('|')); assert.ok(kept.every((l) => Number(l.split(' ')[0]) >= sec(at('12:00') - 31 * D)));
});
// The person: a client in an outer tmux server of our own, attached to the inner one. A key sent to the outer one is a key pressed in the inner one.
async function person(t, b, session) {
  const sock = `${b.sock}-outer`; const o = (...a) => spawnSync('tmux', ['-L', sock, '-f', '/dev/null', ...a], { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: b.top, TMUX_TMPDIR: b.top, LANG: 'C.UTF-8' } }); t.after(() => o('kill-server'));
  assert.equal(o('new-session', '-d', '-s', 'seat', '-x', '100', '-y', '30', `TMUX= tmux -L ${b.sock} attach -t ${session}`).status, 0); assert.ok(await until(() => b.tmux('list-clients').stdout.trim()), 'the client is attached'); return { press: (...k) => o('send-keys', '-t', 'seat', ...k) };
}
const modeOf = (b, s) => b.tmux('display-message', '-p', '-t', s, '#{pane_in_mode}').stdout.trim();
test('MYT-T12 s5 a log that cannot be written: no window goes into view mode, and the next typed line arrives', { skip }, async (t) => {
  const b = box(t), got = join(b.top, 'got.txt'); assert.equal(b.tmux('new-session', '-d', '-s', 'plain', `cat > ${got}`).status, 0); const r = b.install('--apply'); assert.equal(r.status, 0, r.stderr + r.stdout);
  rmSync(b.f.log); mkdirSync(b.f.log); const me = await person(t, b, 'plain');
  b.tmux('send-keys', '-t', 'plain', 'one', 'Enter'); b.tmux('set-buffer', 'two\n'); b.tmux('paste-buffer', '-t', 'plain'); const modes = new Set(); for (const end = Date.now() + 2500; Date.now() < end; await new Promise((x) => setTimeout(x, 100))) modes.add(modeOf(b, 'plain'));
  assert.deepEqual([...modes], ['0'], 'never in a mode'); me.press('three', 'Enter'); await until(() => rows(got).length >= 3); assert.deepEqual(rows(got), ['one', 'two', 'three']);
});
test('MYT-T12 s6 copy mode: its keys, q and cancel write no line; the next relay does, and a paste into a pane in copy mode does', { skip }, async (t) => {
  const b = box(t); assert.equal(b.tmux('new-session', '-d', '-s', 'plain', 'cat').status, 0); assert.equal(b.tmux('new-session', '-d', '-s', 'other', 'cat').status, 0); const r = b.install('--apply'); assert.equal(r.status, 0, r.stderr + r.stdout); const me = await person(t, b, 'plain');
  const names = () => rows(b.f.log).filter((l) => !l.includes('#')).map((l) => l.replace(/^\d+ /, '')); const mark = async (s, n) => { b.tmux('send-keys', '-t', s, 'x'); await until(() => names().length >= n); }; // a relay that must write: after it, an earlier line would be there too
  b.tmux('copy-mode', '-t', 'plain'); me.press('Up'); me.press('Up'); me.press('q'); assert.ok(await until(() => modeOf(b, 'plain') === '0'), 'q leaves the mode'); await mark('other', 1); await new Promise((x) => setTimeout(x, 400)); assert.deepEqual(names(), ['other'], 'Up and q write nothing');
  me.press('C-b', '['); assert.ok(await until(() => modeOf(b, 'plain') === '1')); me.press('C-c'); assert.ok(await until(() => modeOf(b, 'plain') === '0')); b.tmux('copy-mode', '-t', 'plain'); b.tmux('send-keys', '-t', 'plain', '-X', 'cancel'); await mark('other', 2); await new Promise((x) => setTimeout(x, 400)); assert.deepEqual(names(), ['other', 'other'], 'cancel writes nothing');
  await mark('plain', 3); assert.deepEqual(names(), ['other', 'other', 'plain'], 'the relay after the mode is written');
  b.tmux('copy-mode', '-t', 'plain'); b.tmux('set-buffer', 'hello'); b.tmux('paste-buffer', '-t', 'plain'); await until(() => names().length >= 4); assert.deepEqual(names(), ['other', 'other', 'plain', 'plain'], 'a paste goes to the program also while the pane is in copy mode');
  assert.equal(b.install('--undo', '--apply').status, 0); assert.ok(!/run-shell|desk/.test(b.tmux('show-hooks', '-g').stdout), 'undo takes every hook of ours out');
});
