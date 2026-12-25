// The engine process of the made-up world (T-0247, HND-T50 to T55): the real engine and its real modules over the box of
// world-box.mjs, which answers by IPC. Waits are made up: the world's clock moves, this process does not sleep.
// Each point where a run can be cut is a "tick" with a name: a journal line or a change of the run row after its commit, and each effect
// outside (a key, a paste, a file put in its place) before and after. dieAt = the tick at which this process ends itself with SIGKILL.
import fs from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The sign-in part is a pull request of its own that the owner merges. Until it is in this tree, its work folder is used.
export async function accountsModule() {
  const own = new URL('../../../src/accounts.mjs', import.meta.url), side = process.env.HND_ACCOUNTS ? new URL(`file://${process.env.HND_ACCOUNTS}`) : new URL('../../../../desk1224-signin/src/accounts.mjs', import.meta.url);
  for (const u of [own, side]) if (fs.existsSync(fileURLToPath(u)) && fs.readFileSync(fileURLToPath(u), 'utf8').includes('saveLive')) return import(u.href);
  return null;
}
export async function openWorldEngine({ shape: s, exec, now, load, sleep, onLine = () => {} }) {
  const [{ openHandover }, { openRestarter }, mod, flows] = await Promise.all([import('../../../src/handover.mjs'), import('../../../src/sessions.mjs'), accountsModule(), import('../../../src/chain-flow.mjs')]);
  if (!mod) throw new Error('the sign-in part (saveLive, liveIs, probeSlot) is not in this tree');
  const accounts = mod.openAccounts({ slotsDir: s.slots, liveFile: s.live, loginCommand: ['false'], profileUrl: s.profileUrl, profileTimeoutMs: 5000 });
  const box = { exec, execIn: exec, home: s.home, claudeDir: s.claudeDir, procDir: s.procDir, runsDir: s.runsDir, now, load, crontab: async () => '', ...(sleep ? { sleep } : {}) };
  const { scan } = openRestarter({ exec, projectsDir: s.projectsDir, sessionsDir: s.sessionsDir });
  const flowWord = () => { const f = flows.readFlowWord(s.flowFile); return f.found ? f.flow : null; };
  return openHandover({ file: s.file, config: s.config, box, accounts, scan, env: { HOME: s.home, PATH: process.env.PATH }, sha: 'abc1234def', onLine, flowWord,
    setFlow: (word) => { fs.writeFileSync(`${s.flowFile}.part`, `${word}\n`); fs.renameSync(`${s.flowFile}.part`, s.flowFile); }, ...(sleep ? { sleep } : {}) });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.once('message', async ({ start: s }) => {
  const real = { setTimeout, clearTimeout, setInterval, clearInterval, setImmediate, append: fs.appendFileSync, fetch: globalThis.fetch, kill: process.kill.bind(process) };
  let clock = s.now, load = s.load, n = 0, busy = 0; const open = new Map(), seen = new Map();
  const dead = () => { real.kill(process.pid, 'SIGKILL'); for (;;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000); };
  const tick = (name) => { const k = (seen.get(name) ?? 0) + 1; seen.set(name, k); const key = `${name} #${k}`; real.append(s.ticks, `${key}\n`); if (key === s.dieAt || (s.dieAt === 'any done' && /^line .* done(?: |$)/.test(name)) || (/^intent /.test(s.dieAt ?? '') && name.startsWith('line') && name.includes(` ${s.dieAt.slice(7)} intent`))) dead(); };
  const ask = (op, ...args) => new Promise((r) => { n++; busy++; open.set(n, r); process.send({ n, op, args }); });
  process.on('message', (m) => { clock = Math.max(clock, m.now); load = m.load; busy--; const r = open.get(m.n); open.delete(m.n); r(m.r); });
  process.on('disconnect', dead);
  process.kill = (pid, sig) => { if (sig === 0) return real.kill(pid, 0); void ask('bad', `a signal ${sig} to a process`); return true; };

  // ---- time: the next timer rings when nothing else is under way
  const timers = new Map(); let id = 0, pumping = false; Date.now = () => clock;
  async function pump() {
    if (pumping) return; pumping = true; let still = 0;
    while ([...timers.values()].some((x) => !x.every)) {
      await new Promise((r) => real.setImmediate(r)); if (busy) { still = 0; await new Promise((r) => real.setTimeout(r, 1)); continue; } if (++still < 4) continue; still = 0;
      const next = [...timers.values()].reduce((a, b) => (!a || b.at < a.at ? b : a), null); if (!next) break;
      if (next.at > clock) await ask('to', next.at); if (!timers.has(next.id)) continue;
      if (next.every) next.at = clock + next.every; else timers.delete(next.id); next.fn(...next.args);
    }
    pumping = false;
  }
  const add = (fn, ms, every, args) => { const x = { id: ++id, fn, args, at: clock + Math.max(1, Number(ms) || 0), every: every ? Math.max(1, ms) : 0 }; timers.set(x.id, x); if (!every) void pump();
    const h = { id: x.id, ref: () => h, unref: () => h, hasRef: () => true, refresh: () => { x.at = clock + ms; return h; }, close: () => timers.delete(x.id), [Symbol.toPrimitive]: () => x.id }; return h; };
  const cut = (h) => { if (h && typeof h === 'object' && !timers.has(h.id)) return real.clearTimeout(h); timers.delete(typeof h === 'object' ? h?.id : h); return undefined; };
  const wait = (ms) => new Promise((r) => add(r, ms, false, []));
  globalThis.fetch = async (...a) => { busy++; try { return await real.fetch(...a); } finally { busy--; } }; await real.fetch(s.profileUrl).catch(() => {}); // loads its own timers first
  globalThis.setTimeout = (fn, ms, ...a) => add(fn, ms, false, a); globalThis.setInterval = (fn, ms, ...a) => add(fn, ms, true, a); globalThis.clearTimeout = cut; globalThis.clearInterval = cut;
  const tp = createRequire(import.meta.url)('node:timers/promises'); tp.setTimeout = (ms, v) => wait(ms).then(() => v);

  // ---- files: a change counts when a file is put in its place or taken away. Chat locks and half files are no effects.
  const short = (p) => { const x = String(p); if (/chat-locks|log\.txt$|\.tmp-|\.part$|\.lock(?:$|\.)|\.old$/.test(x)) return null; return x.startsWith(s.home) ? x.slice(s.home.length + 1).replace(/H-\d{8}-\d{6}-[0-9a-f]{4}/g, 'RUN').replace(/prev-.*$/, 'prev').replace(/before-desk-[^.]*/, 'before-desk') : null; };
  // Δ 2026-12-26 (T-0247): what is written gets the time of this clock, as the world does with its own files; a rename keeps it. With the time of the machine a file
  // could be older than what the engine did before it (HND-T52 s1 on a fast disk: packet_old after a restart).
  const setTime = fs.utimesSync, dated = (f) => { if (typeof f === 'string' && f.startsWith(`${s.home}/`)) setTime(f, clock / 1000, clock / 1000); };
  for (const [name, which] of [['renameSync', 1], ['linkSync', 1], ['unlinkSync', 0], ['rmSync', 0], ['writeFileSync', 0]]) {
    const was = fs[name]; fs[name] = (...a) => { const p = short(a[which]); if (p) tick(`before ${name.slice(0, -4)} ${p}`); const v = was(...a); if (name === 'writeFileSync') dated(a[0]); if (p) tick(`after ${name.slice(0, -4)} ${p}`); return v; };
  }
  syncBuiltinESMExports();
  // ---- the store: a tick after the commit of each journal line and each change of state
  const { DatabaseSync, StatementSync } = await import('node:sqlite'); let inTx = false, noted = []; const run = StatementSync.prototype.run, dbExec = DatabaseSync.prototype.exec;
  StatementSync.prototype.run = function (...a) {
    const v = run.apply(this, a), sql = this.sourceSQL; let name = null;
    if (/^\s*INSERT INTO handover_steps/i.test(sql)) name = `line ${a.filter((x) => typeof x === 'string' && x && !/^H-\d|^\d{4}-/.test(x)).join(' ')}`;
    else if (/^\s*UPDATE handover_runs/i.test(sql) && /\bstate = \?/.test(sql)) name = `state ${a.find((x) => typeof x === 'string' && /^[A-Z_]{4,}$/.test(x))}`;
    if (name) { if (inTx) noted.push(name); else tick(name); } return v;
  };
  DatabaseSync.prototype.exec = function (sql) { const v = dbExec.call(this, sql); if (/^BEGIN/.test(sql)) { inTx = true; noted = []; } else if (/^(?:COMMIT|ROLLBACK)/.test(sql)) { inTx = false; const all = sql === 'COMMIT' ? noted : []; noted = []; for (const x of all) tick(x); } return v; };

  // ---- the box: what types is a tick before and after
  const WRITES = new Set(['send-keys', 'load-buffer', 'paste-buffer']);
  const exec = async (cmd, args = [], input = undefined) => {
    const w = cmd === 'tmux' && WRITES.has(args[0]) ? `${args[0]} ${args.slice(1).map((a) => (a.length > 24 ? `${a.slice(0, 6)}..` : a)).join(' ')}` : null;
    if (w) tick(`before ${w}`); const r = await ask('exec', cmd, args, input); if (w) tick(`after ${w}`); return r;
  };
  try {
    const engine = await openWorldEngine({ shape: s, exec, now: () => clock, load: () => load, sleep: wait, onLine: (l) => fs.writeSync(1, `${l}\n`) });
    for (;;) try { await engine.run(process.argv[2]); break; } catch (e) { if (e.code !== 'run_taken') throw e; await wait(5000); }
    engine.end(); process.removeAllListeners('disconnect'); process.exit(process.exitCode ?? 0);
  } catch (e) { fs.writeSync(2, `${e.code ?? ''} ${e.stack}\n`); process.exit(1); }
});
