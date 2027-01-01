// MYT-T12 [sev:high] Dev Desk T-0429: the tmux hook that tells a relay from the owner (scripts/time-relay-install.mjs), proved on a throwaway tmux server (tmux -L <name>).
// Owner words (2027-01-01, verbatim): "this is my time, not the time of agents."
// MYT-T12 s1 no flag: nothing changes (no conf, no log, no hook). s2 --apply: a send-keys to a session named "two words" writes one line "<epoch> two words"; paste-buffer too.
// MYT-T12 s3 --undo --apply removes the hooks and the marker block and leaves the log. s4 the tick trims the relay log to 31 days.
// Never the default tmux server and never a real conf file: every call names its own socket, conf and log. Skipped with a reason when tmux is not on this machine (as CHT-T7).
// Mutants: the name unquoted in the run-shell line; --undo leaves the marker block; no flag applies; the trim keeps 40 days.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
