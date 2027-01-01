// Preload (`node --test --import ./test/helpers/own-tmp.mjs`): one temp folder per test process.
// TMPDIR points into it, it goes at exit, and folders of killed runs go at the next start.
// A child process that inherits DESK_TEST_TMP makes no folder and follows the TMPDIR it was given.
// A full run nested in another run has its folder inside the outer `t`, and goes with it when the outer run dies.
// No signal handler: it would change how a test process dies. Any failure: the run goes on without.
import './sign-in-wall.mjs'; // T-0334: before the first line of any test file: no test reads a real sign-in file; a fault here does stop the run
import { mkdirSync, mkdtempSync, realpathSync, rmdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread } from 'node:worker_threads';
import { readStart, removeOwned, selfId, sweep } from './own-tmp-core.mjs';

const attempt = (fn) => { try { return fn(); } catch { return null; } };
const debug = (text) => { if (process.env.DESK_TEST_TMP_DEBUG === '1') attempt(() => process.stderr.write(`own-tmp ${process.pid}: ${text}\n`)); };
const inner = () => Boolean(process.env.DESK_TEST_TMP && attempt(() => statSync(process.env.DESK_TEST_TMP).isDirectory()));

// The mark comes before `t`: a kill in between never leaves content without a mark.
function makeFolder(base, { pid, start, ns, boot }) {
  let dir = null;
  try {
    dir = mkdtempSync(join(base, `ddt-${pid}-`));
    writeFileSync(join(dir, 'owner'), JSON.stringify({ v: 1, pid, start, ns, boot }) + '\n', { flag: 'wx', mode: 0o600 });
    mkdirSync(join(dir, 't'));
    return dir;
  } catch {
    if (dir) for (const undo of [() => unlinkSync(join(dir, 'owner')), () => rmdirSync(dir)]) attempt(undo);
    return null;
  }
}

// fork() hands execArgv to the child, which can have another cwd: name this file by its full URL.
function absoluteImport() {
  const self = fileURLToPath(import.meta.url), args = process.execArgv;
  const isSelf = (x) => attempt(() => realpathSync(x.startsWith('file:') ? fileURLToPath(x) : resolve(x))) === self;
  args.forEach((arg, i) => {
    if (arg.startsWith('--import=') && isSelf(arg.slice(9))) args[i] = `--import=${import.meta.url}`;
    else if (args[i - 1] === '--import' && isSelf(arg)) args[i] = import.meta.url;
  });
}

function start() {
  const base = tmpdir();
  // A relative base would name another folder after a chdir.
  if (!isMainThread || process.platform === 'win32' || !isAbsolute(base) || inner()) return;
  const id = selfId();
  const dir = makeFolder(base, id);
  if (!dir) return debug(`no folder in ${base}`);
  process.env.TMPDIR = join(dir, 't');
  process.env.DESK_TEST_TMP = dir;
  // 2027-01-01 (T-0425): and a tmux folder: no test, and no desk that a test starts with this env, sees or types into a window of this machine.
  process.env.TMUX_TMPDIR = join(dir, 't'); delete process.env.TMUX; delete process.env.TMUX_PANE;
  process.on('exit', () => { if (process.pid === id.pid) debug(`${removeOwned(dir) ? 'removed' : 'left'} ${dir}`); });
  absoluteImport();
  const { removed, kept } = sweep(base, id);
  debug(`made ${dir}, swept ${removed}, kept ${kept}`);
}

// T-0334: the shell of an agent can hold the places of the live desk. The first process of a run takes every DESK_* name out of its env, before any
// test file; its children then get none. The mark says that this is done: a name that a test sets later, for itself or a child, stays.
// DESK_TEST_* and DESK_E2E_* belong to the tests. The names are said, never the values.
// `node --test` starts each file as a process of its own and never loads this one itself: the first file says the line for the run. The sign for the
// others is a folder with the runner as its owner, so the sweep of a later run takes it away.
function firstToSay() {
  if (!process.env.NODE_TEST_CONTEXT) return true;
  const runner = process.ppid, { ns, boot } = selfId(), { start } = readStart('/proc', runner); if (!start || !ns || !boot) return true;
  const dir = join(tmpdir(), `ddt-${runner}-dskenv`);
  try { mkdirSync(dir, { mode: 0o700 }); writeFileSync(join(dir, 'owner'), JSON.stringify({ v: 1, pid: runner, start, ns, boot }) + '\n', { flag: 'wx', mode: 0o600 }); return true; } catch (e) { return e?.code !== 'EEXIST'; }
}
function forgetTheDesk() {
  if (!isMainThread || process.env.DESK_TEST_ENV_DONE === '1') return;
  const names = Object.keys(process.env).filter((k) => k.startsWith('DESK_') && !/^DESK_(TEST|E2E)_/.test(k)); for (const k of names) delete process.env[k];
  process.env.DESK_TEST_ENV_DONE = '1'; if (names.length && attempt(firstToSay) !== false) attempt(() => process.stderr.write(`own-tmp: taken out of the env of this run: ${names.sort().join(', ')}\n`));
}

forgetTheDesk();
attempt(start);
