// The end of a made-up real run (T-0247, e2e/handover-page.mjs), written by the engine's own end: finish() of src/handover-return.mjs looks who is
// open, asks who is live, and closes the record. Made up are only the box (its programs answer from cliBox), the living Claudes and the answer of Anthropic.
import { execFile, spawn } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { say } from '../../src/handover-contract.mjs';
import { finish } from '../../src/handover-return.mjs';

// Claudes that live: a sleeping program for each, with the session file and the line of ps that a Claude has. ends = what to do at the end of the test.
export function openClaudes(box, ends) {
  const at = new Map(), dir = join(box.home, '.claude', 'sessions');
  return {
    open(name, sessionId, cwd) {
      const p = spawn('sleep', ['3600'], { stdio: 'ignore' }), start = readFileSync(`/proc/${p.pid}/stat`, 'latin1').split(') ').pop().split(' ')[19], line = `${p.pid} 1 Sl+ /opt/made-up/bin/claude --resume ${sessionId}\n`; ends.push(() => p.kill('SIGKILL'));
      writeFileSync(join(dir, `${p.pid}.json`), JSON.stringify({ pid: p.pid, sessionId, cwd, status: 'idle', procStart: start })); box.world.ps += line; box.save(); at.set(name, { p, line });
    },
    close(name) { const { p, line } = at.get(name); p.kill('SIGKILL'); rmSync(join(dir, `${p.pid}.json`)); box.world.ps = box.world.ps.replace(line, ''); box.save(); at.delete(name); },
  };
}

// store, mine = the record and the hand of its engine ; live = the account that Anthropic names.
export async function endRun({ box, store, mine, id, state, live }) {
  const there = (a) => a[0] !== 'has-session' || box.world.panes.some((p) => a.includes(`=${p.session_name}`)); // the stand-in tmux says yes to every name
  const exec = (cmd, args) => new Promise((r) => { if (cmd === 'tmux' && !there(args)) return r({ code: 1, stdout: '', stderr: '' }); return execFile(join(box.bin, cmd), args, (e, stdout, stderr) => r({ code: e ? 1 : 0, stdout, stderr })); });
  const row = () => store.run(id), facts = (s = null) => store.facts(id, s), sessions = store.look(id).snapshot.sessions;
  await finish({ id, box: { exec, home: box.home, claudeDir: join(box.home, '.claude'), procDir: '/proc' }, accounts: { liveNow: async () => ({ slot: live, verified: true, problem: null }) }, mine, sessions, sessionsKnown: () => true, row, facts, to: () => row().to, from: () => row().from,
    keep: (s, more) => mine.put(s, more), goOn: () => { mine.put(null, { waiting: null }); mine.patch({ wait: null }); }, tools: { holds: { heldBy: () => null } }, line() {}, papers() {},
    check: (code, names = [], about = 'run') => mine.putLook({ checks: [...(store.look(id).checks ?? []), { ...say(code, { names, from: row().from, to: row().to, run: id, dir: row().dir }), about }] }) }, state);
}
