// test/mod-kit.mjs (T-0425 r2, C0): what the test of a module needs. A helper, not a test: no file name with .test in it.
// fakeExec: the exec of the desk, counted. fakeCtx: the base that openModules of the stand-in takes. leftAfter: what still lives after fn.
// check r2: process.getActiveResourcesInfo shows no worker thread and no timer with unref, so leftAfter counts by itself:
// it stands in the place of the timers, the Worker and the child functions of Node while fn runs, and gives them back after.
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const require = createRequire(import.meta.url);
// The one door to the registry for every module test: the stand-in until W0 is merged; W9 turns this line to ../src/modules/registry.mjs and deletes the stand-in.
export { openModules } from '../src/modules/standin.mjs';

// exec(cmd, args, opts) -> { code, stdout, stderr }. answers: [[/words of the call/, { code, stdout } or a function], ...]; the first hit wins, none = code 0.
export function fakeExec(answers = []) {
  const calls = [];
  const exec = async (cmd, args = [], opts = {}) => {
    const line = [cmd, ...args].join(' '); calls.push({ cmd, args, line, at: Date.now() });
    const hit = answers.find(([re]) => re.test(line)), got = typeof hit?.[1] === 'function' ? await hit[1](cmd, args, opts) : hit?.[1];
    return { code: 0, stdout: '', stderr: '', ...(got ?? {}) };
  };
  exec.calls = calls; exec.count = (re = /./) => calls.filter((c) => re.test(c.line)).length; exec.since = (t) => calls.filter((c) => c.at >= t).length;
  return exec;
}

// The base of a module's ctx: made-up folders in the test's own temp folder, no store, no real home. more: what this test adds (config, store, flowDb, today ...).
export function fakeCtx(more = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'mod-')), lines = [];
  return { config: {}, example: {}, dataDir: join(dir, 'data'), home: join(dir, 'home'), root: dir, site: {}, store: null, dbFile: join(dir, 'data', 'desk.sqlite'), flowDb: null,
    inboxDir: join(dir, 'data', 'inbox'), chainFlow: null, connectors: null, passcodes: null, exec: fakeExec(), held: () => null, kindOf: null, today: {}, log: (t) => lines.push(t), lines, ...more };
}

// What is alive after fn that was not alive before it: { intervals, timeouts, workers, children }, each a list of short texts (where it was made).
// A chain of setTimeout shows as one timeout that waits. settleMs: the time that a stop may take to let go (waited for a condition, not slept blind).
export async function leftAfter(fn, { settleMs = 2000 } = {}) {
  const g = globalThis, real = { setInterval: g.setInterval, clearInterval: g.clearInterval, setTimeout: g.setTimeout, clearTimeout: g.clearTimeout };
  const wt = require('node:worker_threads'), cp = require('node:child_process'), RealWorker = wt.Worker;
  const intervals = new Map(), timeouts = new Map(), workers = new Map(), children = new Map();
  const where = () => (new Error().stack.split('\n').slice(3).find((l) => !l.includes('mod-kit') && !l.includes('node:internal')) ?? '?').trim().replace(/^at /, '');
  g.setInterval = (f, ms, ...a) => { const t = real.setInterval(f, ms, ...a); intervals.set(t, `${ms} ms, ${where()}`); return t; };
  g.clearInterval = (t) => { intervals.delete(t); timeouts.delete(t); return real.clearInterval(t); };
  g.setTimeout = (f, ms, ...a) => { const at = where(), t = real.setTimeout((...b) => { timeouts.delete(t); return f(...b); }, ms, ...a); timeouts.set(t, `${ms} ms, ${at}`); return t; };
  g.clearTimeout = (t) => { timeouts.delete(t); intervals.delete(t); return real.clearTimeout(t); };
  wt.Worker = class extends RealWorker { constructor(...a) { super(...a); const at = where(); workers.set(this, at); this.once('exit', () => workers.delete(this)); } };
  // 2027-01-01 (T-0425): execFile, exec and fork make their child inside Node, not through cp.spawn, so each one is stood in for, the promise form too.
  // A file that did promisify(execFile) at its import, before fn, keeps the real one and is not seen.
  const track = (c, at) => { children.set(c, at); c.once('exit', () => children.delete(c)); c.once('error', () => children.delete(c)); return c; };
  const realCp = Object.fromEntries(['spawn', 'execFile', 'exec', 'fork'].map((n) => [n, cp[n]]));
  for (const [name, fn0] of Object.entries(realCp)) {
    cp[name] = (...a) => { const at = `${a[0]}, ${where()}`; return track(fn0(...a), at); };
    const promised = fn0[promisify.custom]; if (promised) cp[name][promisify.custom] = (...a) => { const at = `${a[0]}, ${where()}`, p = promised(...a); track(p.child, at); return p; };
  }
  syncBuiltinESMExports();
  const made = () => intervals.size + timeouts.size + workers.size + children.size;
  try {
    await fn();
    const end = Date.now() + settleMs;
    while (made() > 0 && Date.now() < end) await new Promise((r) => real.setTimeout(r, 25));
    return { intervals: [...intervals.values()], timeouts: [...timeouts.values()], workers: [...workers.values()], children: [...children.values()] };
  } finally {
    Object.assign(g, real); wt.Worker = RealWorker; Object.assign(cp, realCp); syncBuiltinESMExports();
  }
}
// The one line of a module test: nothing is left. Gives the text of what is, so the red says where it was made.
export const nothingLeft = (left) => Object.entries(left).filter(([, v]) => v.length).map(([k, v]) => `${k}: ${v.join(' | ')}`).join('; ') || null;
