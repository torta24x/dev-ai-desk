// The made-up box for starting sessions again (T-0247 part 3, hnd-t45 to t49). Built on box.mjs: temp HOME, invented names, no real tmux and no real claude.
// - keys = the shape writer C gives; typing runs the line in a real bash with a stand-in claude, so the folder and the words are what a shell would make of them.
// - A crash is a type() that never comes back: no code of the old engine runs after it, as with a killed process.
// - The clock is made up: sleep() moves it, so no test waits.
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeBox, U } from './box.mjs';

export { U, PLANTED, leaks } from './box.mjs';
export const RUN = 'H-20261224-231500-a1b2';
const CLAUDE = '/opt/node/bin/claude';
export const say = (code, vars = {}) => ({ code, level: 'FAIL', words: `${code}: ${JSON.stringify(vars)}`, fix: `fix of ${code}` });

export function row(b, name, n, o = {}) {
  const cwd = o.cwd ?? join(b.home, 'code', 'orchard'); mkdirSync(cwd, { recursive: true }); const id = o.sessionId === undefined ? U(n) : o.sessionId;
  const file = id && b.transcript(cwd, id); const pane = o.pane ?? b.pane(name, { cwd: o.shellAt ?? cwd, window: o.window });
  return { name, pane: pane.id, panePid: pane.pid, claudePid: 7000000 + n, procStart: String(5000 + n), sessionId: id, why: null, cwd, args: [], argsHidden: false,
    model: 'claude-opus-5-5', branch: 'main', sha: null, ticket: null, status: 'idle', dialog: false, children: [], agents: [], workflows: [], crons: [], statusFile: null,
    transcript: file ? { path: file, bytes: readFileSync(file).length } : null, ...o.row };
}

export function resumeBox(t) {
  const b = makeBox({ root: 'desk-hndr-' }); t.after(() => b.end()); let ahead = 0;
  const bin = join(b.top, 'bin'); mkdirSync(bin); const heard = join(b.top, 'heard');
  writeFileSync(join(bin, 'claude'), `#!/bin/bash\n{ pwd -P; printf 'end-of-folder\\0'; for w in "$@"; do printf '%s\\0' "$w"; done; } >> '${heard}'\n`); chmodSync(join(bin, 'claude'), 0o755);
  const w = { b, typed: [], line: new Map(), mode: new Set(), front: new Map(), coming: [], crashAt: null, startAfterSec: 0, never: false, swapId: null, refuse: null, looks: 0, asked: 0 };
  w.now = () => b.box.now(); const t0 = b.box.now();
  const box = { ...b.box, now: () => t0 + ahead, sleep: async (ms) => { ahead += ms; w.arrive(); await new Promise((r) => setImmediate(r)); } };
  w.box = box; w.clock = () => ahead; w.config = { ...b.config, startWaitSec: 60, batchSize: 3 };
  w.kill = (pid) => { b.procs.delete(pid); rmSync(join(b.procDir, String(pid)), { recursive: true, force: true }); };
  // What a shell makes of the line: null when it does not start claude exactly once.
  w.hear = (line, cwd) => {
    writeFileSync(heard, ''); let err = null;
    try { execFileSync('bash', ['--norc', '--noprofile', '-c', line], { cwd, env: { PATH: `${bin}:/usr/bin:/bin`, HOME: b.home }, stdio: 'pipe', timeout: 60_000 }); } catch (e) { err = e; }
    const parts = readFileSync(heard, 'utf8').split('\nend-of-folder\0'); if (parts.length !== 2) return { cwd: null, words: null, err };
    return { cwd: parts[0], words: parts[1].split('\0').slice(0, -1), err };
  };
  w.live = (id) => [...b.procs.values()].filter((p) => p.argv.includes(id) && p.argv[0] === CLAUDE);
  w.arrive = () => { for (const c of w.coming.filter((x) => x.at <= ahead)) { w.coming.splice(w.coming.indexOf(c), 1);
    const p = b.proc(c.pane.pid, [CLAUDE, ...c.words], { cwd: c.cwd, stat: 'Sl+' }); const i = c.words.indexOf('--resume');
    b.sessionFile(p.pid, { sessionId: c.words[i + 1], cwd: c.cwd, status: 'idle', tmux: `${c.pane.session}:${c.pane.window}` }); w.front.set(c.pane.id, 'claude'); c.pane.cmd = 'claude'; } };
  w.keys = () => ({
    shell: (which) => { const id = which?.pane ?? which; // an id, or a SessionRow
      const pane = b.panes.find((p) => p.id === id);
      const why = () => (!pane ? 'pane_other' : w.mode.has(id) ? 'pane_copy_mode' : w.front.get(id) ? 'shell_not_front' : w.line.get(id) ? 'shell_not_empty' : null);
      return {
        look: async () => { w.looks++; return { front: pane ? w.front.get(id) ?? 'bash' : null, empty: Boolean(pane) && !w.front.get(id) && !w.line.get(id), mode: w.mode.has(id), code: why() }; },
        type: async (line) => {
          w.asked++; // each call, also a refused one
          if (w.crashAt === 'before') return w.crash();
          if (/^-|;$|[\x00-\x1f\x7f]/.test(line) || !line || line.length > 2000) return { sent: false, code: 'line_refused' };
          if (why() ?? w.refuse) return { sent: false, code: why() ?? w.refuse }; // refuse = it comes between the look and the keys
          w.typed.push({ pane: id, line }); w.line.set(id, line); if (w.crashAt === 'text') return w.crash();
          w.line.delete(id); const h = w.hear(line, pane.cwd); const words = h.words?.map((x) => (w.swapId && x.length === 36 ? w.swapId : x));
          if (words && !w.never) { w.coming.push({ pane, words, cwd: h.cwd, at: ahead + w.startAfterSec * 1000 }); w.arrive(); }
          return w.crashAt === 'enter' ? w.crash() : { sent: true, code: null };
        },
      };
    },
    claude: () => { throw new Error('a start never types into claude'); },
  });
  w.crash = () => { w.crashed(); return new Promise(() => {}); };
  // Runs until the engine is killed at `where`; answers 'crashed', or what act() did when it came back before that.
  w.actUntil = async (where, act) => { w.crashAt = where; const dead = new Promise((r) => { w.crashed = () => r('crashed'); }); const got = await Promise.race([dead, tell(act)]);
  w.crashAt = null; return got; };
  w.leftover = (pid, id, o = {}) => b.file(join(b.sessionsDir, `${pid}.json`), JSON.stringify({ pid, sessionId: id, procStart: '5', cwd: b.home, status: 'idle', ...o }));
  w.exists = existsSync;
  return w;
}
// act() told as one word: 'fine', or the code it threw, with the words a person sees.
export async function tell(act) { try { const v = await act(); return { code: 'fine', text: '', v };
  } catch (e) { return { code: e?.code ?? 'no code', text: `${e?.message} ${e?.reason ?? ''}`, stack: e?.stack }; } }
