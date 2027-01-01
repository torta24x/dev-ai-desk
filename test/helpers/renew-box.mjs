// Made-up box for ACS-T57..T66 and HND-T97..T99 (T-0431 part B): the two made-up accounts of accounts-two-box, a stand-in for the Claude program
// (fake-claude.mjs), a clock that the test moves, and a child process that can be killed at each write of a renewal.
// Nothing here starts the real claude program or touches a real folder. A helper, never a test.
import './no-real-home.mjs';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { pair } from './accounts-two-box.mjs';
import { FAKE, aliveOf, pidsOf, seenOf, writePlan } from './fake-claude.mjs';
import { json, sleep, until } from '../hnd-t60-signin-box.mjs';

export { FAKE, aliveOf, pidsOf, seenOf, sleep, until };
export const R = await import('../../src/accounts-renew.mjs').catch(() => ({}));
export const need = (name) => { if (typeof R[name] !== 'function') throw new Error(`src/accounts-renew.mjs gives no function ${name}`); return R[name]; };
export const ANTHROPIC = ['https://api', 'anthropic', 'com/'].join('.'); // put together here, so that no test names the real host (SYS-T9): each one sends it to the stand-in on 127.0.0.1
export const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;
export const ms = (v) => (typeof v === 'number' ? v : Date.parse(v));
const MODULE = pathToFileURL(join(import.meta.dirname, '../../src/accounts.mjs')).href, RENEW_MODULE = pathToFileURL(join(import.meta.dirname, '../../src/accounts-renew.mjs')).href;
export const REFUSED = ['off', 'not_listed', 'busy', 'no_account', 'ended', 'held', 'no_proc', 'live', 'twin', 'old_sessions', 'not_due', 'stopped', 'rest', 'disk'];
export const started = (r) => r && typeof r.code === 'string' && !REFUSED.includes(r.code);

// Only a stand-in is ended, never another program that got its number.
const isOurs = (pid) => { try { return readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').includes(FAKE); } catch { return false; } };
const marked = (dir) => { try { return readdirSync(dir).filter((f) => f.endsWith('.mark')).map((f) => json(join(dir, f))?.pid).filter((p) => p > 1); } catch { return []; } };

// a and b saved (a live and current), plus c when names has it. Every program that a test starts is ended at its end.
export async function renewBox(t, { names = ['a', 'b'], config = {}, strayWaitMin = 5 } = {}) {
  // Its programs are ended first of all at the end of the test, before the folder with their list goes: those that this process started, those that wrote their
  // pid down, and those that a mark names. Twice, for one that was just starting.
  let box = null; t.after(async () => { for (let i = 0; i < 2 && box; i += 1) { const all = new Set([...box.kids, ...pidsOf(box.stand), ...marked(box.rdir), ...marked(join(box.options.slotsDir, '.renew'))]); for (const p of all) if (isOurs(p)) try { process.kill(p, 'SIGKILL'); } catch { /* it has ended */ } await sleep(all.size ? 60 : 0); } });
  const e = await pair(t, { only: names }); e.kids = []; if (names.includes('c')) await e.press('c', 'c/c');
  const ago = new Date(Date.now() - 2 * HOUR); utimesSync(join(e.slots, '.current'), ago, ago); // the last switch is long ago: an account rests after one
  box = e; e.stand = join(e.dir, 'stand-in'); mkdirSync(e.stand); e.planFile = join(e.stand, 'plan.json'); e.plan = (mode, more = {}) => writePlan(e.planFile, mode, more); e.plan('ok');
  e.clock = { t: Date.now() }; e.now = () => e.clock.t; e.held = null; e.old = 0; e.oldCalls = [];
  e.config = (over = {}) => ({ accounts: { renew: { enabled: true, command: [process.execPath, FAKE, '--plan', e.planFile], ...config, ...over } }, handover: { strayWaitMin } });
  e.cfg = (over = {}) => need('renewOf')(e.config(over));
  e.starter = (over = {}) => (a) => { const args = typeof a === 'string' ? { workDir: a } : a; e.starts = (e.starts ?? 0) + 1; const p = need('startProgram')({ ...args, cfg: args?.cfg ?? e.cfg(over), env: process.env, spawn }); if (p.pid) e.kids.push(p.pid); return p; };
  e.renewer = (over = {}, extra = {}) => e.open({ renew: e.cfg(over), starter: e.starter(over), held: () => e.held, oldClaudes: async (...a) => { e.oldCalls.push(a); return e.old; }, now: e.now, ...extra });
  e.rdir = join(e.slots, '.renew'); e.rmark = (n) => json(join(e.rdir, `${n}.mark`)); e.rfiles = () => (existsSync(e.rdir) ? readdirSync(e.rdir, { recursive: true }) : []);
  e.programs = () => pidsOf(e.stand).filter(aliveOf); e.seen = () => seenOf(e.stand); e.runs = () => pidsOf(e.stand).length;
  e.noProgram = () => (async () => { for (let i = 0; i < 150 && e.runs() < (e.starts ?? 0); i++) await sleep(20); await until('programs gone', () => e.programs().length === 0); })();
  e.renewMeta = (n) => e.meta(n)?.renew ?? null;
  return e;
}
// A renewal that is in the middle: the program hangs, and the mark and folder are on the disk.
export async function hanging(e, acc, name = 'b', more = {}) {
  e.plan('hang', more); const r = await acc.startRenewal(name); if (!started(r)) throw new Error(`the renewal did not start: ${r?.code}`);
  await until('the program ran', () => e.seen() !== null); return r;
}
export const endProgram = async (e) => { for (const p of e.programs()) process.kill(p, 'SIGKILL'); await e.noProgram(); };

// Another process that opens the same accounts folder with a renewal, and can be killed just before its n-th write of a renewal (die = n),
// or meet a full disk (space: the writes of 8000 bytes or more fail; failRename: a rename onto a file with this end fails).
// body = the text of an async function; it sees acc, tell, T (the clock: T.t), set (set.held, set.old), R (accounts-renew) and cfg.
export function desk(t, e, body, { die = 0, space = false, failRename = '', renew = true, starter = true, over = {}, env = {} } = {}) {
  const care = '\\/\\.renew(\\/|$)|\\/(?:a|b|c)\\.(?:json|meta)';
  const text = `import fs from 'node:fs'; import cp from 'node:child_process'; import { syncBuiltinESMExports } from 'node:module';
const SLOTS = ${JSON.stringify(e.slots)}; const DIE = ${die}; const SPACE = ${space}; const FAIL = ${JSON.stringify(failRename)}; const CARE = new RegExp(${JSON.stringify(care)});
let n = 0; const ev = []; const hit = (kind, p) => { if (!CARE.test(String(p))) return; n += 1; ev.push(kind); if (n === DIE) process.kill(process.pid, 'SIGKILL'); };
for (const k of ['renameSync', 'mkdirSync', 'rmSync', 'unlinkSync', 'rmdirSync']) { const real = fs[k]; fs[k] = (...a) => { hit(k, k === 'renameSync' ? a[1] : a[0]);
  if (k === 'renameSync' && FAIL && String(a[1]).endsWith(FAIL)) throw Object.assign(new Error('a made-up full disk'), { code: 'ENOSPC', syscall: 'rename' }); return real(...a); }; }
if (SPACE) for (const k of ['writeFileSync', 'writeSync', 'appendFileSync']) { const real = fs[k]; fs[k] = (...a) => { if (a[1]?.length >= 8000) throw Object.assign(new Error('a made-up full disk'), { code: 'ENOSPC', syscall: 'write' }); return real(...a); }; }
syncBuiltinESMExports();
const { openAccounts } = await import(${JSON.stringify(MODULE)}); const R = await import(${JSON.stringify(RENEW_MODULE)});
const T = { t: Date.now() }; const set = { held: null, old: 0 }; const cfg = R.renewOf(${JSON.stringify(e.config(over))});
const starter = (a) => { hit('spawn', SLOTS + '/.renew/x'); const args = typeof a === 'string' ? { workDir: a } : a; return R.startProgram({ ...args, cfg: args?.cfg ?? cfg, env: process.env, spawn: cp.spawn }); };
const acc = openAccounts({ ...${JSON.stringify(e.options)}, renew: ${renew} ? cfg : null, starter: ${starter} ? starter : null, held: () => set.held, oldClaudes: async () => set.old, now: () => T.t });
const tell = (x) => process.stdout.write(JSON.stringify(x) + '\\n');
try { await (async () => { ${body} })(); tell({ done: true, events: n, ev }); } catch (err) { tell({ failed: err.code ?? String(err), events: n, ev }); }`;
  const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DESK_')));
  const child = spawn(process.execPath, ['--no-warnings', '--input-type=module', '-e', text], { env: { ...base, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => { try { child.kill('SIGKILL'); } catch { /* it has ended */ } });
  const p = { child, out: '', err: '' }; child.stdout.on('data', (d) => { p.out += d; }); child.stderr.on('data', (d) => { p.err += d; });
  const lines = () => p.out.split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
  p.lines = lines; p.end = new Promise((r) => child.on('close', (status, signal) => r({ status, signal, lines: lines(), text: p.out + p.err, err: p.err, out: p.out })));
  p.saw = (what) => until(`the child said ${what}`, () => lines().some((l) => what in l));
  return p;
}
export const START_AND_FILE = `tell({ start: await acc.startRenewal('b') }); tell({ settle: await acc.settleRenewals({ wait: 30000 }) });`;
export const FILE_ONLY = `tell({ settle: await acc.settleRenewals({ wait: 30000 }) });`;
// What a run without a kill does: the list of the writes that a kill can come before, and where the program is started.
export async function clean(t, mode = 'slow:300') {
  const e = await renewBox(t); e.plan(mode); const end = await desk(t, e, START_AND_FILE).end; const last = end.lines.at(-1);
  if (last?.done !== true) throw new Error(`the clean run did not end: ${end.text}`); return { ev: last.ev, spawnAt: last.ev.indexOf('spawn') + 1, end };
}
