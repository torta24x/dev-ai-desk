// A tmux server of its own (tmux -L hnd-td-...) with plain shells and a stand-in claude, for the keys and the start together (T-0247 part 3).
// The default server and the real Claude are never touched: every tmux call goes to the own socket, HOME and PATH are made up.
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const ID = () => `${randomBytes(4).toString('hex')}-0000-4000-8000-${randomBytes(6).toString('hex')}`; // new each time: the real ps is read
export async function tmuxBox(t, folder) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'hnd-td-'))), home = join(top, 'home'), bin = join(top, 'bin'), claudeDir = join(home, '.claude');
  const sock = `hnd-td-${randomBytes(4).toString('hex')}`;
  const cwd = join(home, folder); for (const d of [bin, cwd, join(claudeDir, 'sessions')]) mkdirSync(d, { recursive: true });
  const heard = join(top, 'heard.json'); writeFileSync(join(bin, 'package.json'), '{"type":"commonjs"}');
  writeFileSync(join(bin, 'claude'), `#!/usr/bin/env node\nrequire('node:fs').appendFileSync(${JSON.stringify(heard)}, JSON.stringify([process.cwd(), ...process.argv.slice(2)]) + '\\n');
  setInterval(() => {}, 1000);\n`);
  chmodSync(join(bin, 'claude'), 0o755);
  const env = { PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`, HOME: home, TMUX_TMPDIR: top, TERM: 'xterm', HISTFILE: '/dev/null', LANG: 'C.UTF-8', PS1: '$ ' };
  const exec = (cmd, args) => new Promise((ok) => execFile(cmd, cmd === 'tmux' ? ['-L', sock, ...args] : args,
  { env, maxBuffer: 1 << 26 }, (e, stdout, stderr) => ok({ code: e ? 1 : 0, stdout, stderr })));
  t.after(async () => { await exec('tmux', ['kill-server']); rmSync(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
  await exec('tmux', ['-f', '/dev/null', 'new-session', '-d', '-s', 'alder', '-x', '100', '-y', '30', '-c', home, 'bash --norc --noprofile -i']);
  // One client is attached, as the keeper does on the box: the keys refuse without it.
  const client = spawn('script', ['-qfc', `tmux -L ${sock} attach -t alder`, '/dev/null'], { env, stdio: ['pipe', 'ignore', 'ignore'] });
  client.on('error', () => {}); client.stdin.on('error', () => {});
  t.after(() => { client.stdin.destroy(); client.kill(); });
  for (let i = 0; i < 100 && !(await exec('tmux', ['list-clients'])).stdout.trim(); i++) await new Promise((ok) => setTimeout(ok, 100));
  const [pane, pid] = (await exec('tmux', ['list-panes', '-a', '-F', '#{pane_id} #{pane_pid}'])).stdout.trim().split(' ');
  const row = { name: 'alder', pane, panePid: Number(pid), claudePid: 1, procStart: '1', sessionId: ID(), why: null, cwd,
    args: ['--model', 'opus[1m]'], argsHidden: false, agents: [], transcript: null };
  const sleep = (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 300)));
  return { box: { exec, home, claudeDir, procDir: '/proc', now: Date.now, sleep }, row, heard, sleep, config: { lockDir: join(top, 'locks'), startWaitSec: 60, settleMs: 100 } };
}
