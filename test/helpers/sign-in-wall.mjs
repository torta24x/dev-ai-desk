// T-0334: no test may read, list or write the real sign-in files of this machine: the accounts folder (.claude-accounts*), the sign-in file and
// the .claude.json of each Claude folder in the real home. own-tmp.mjs loads this before each test file of `npm test` and `npm run test:file`, so it
// holds also for a test file that imports nothing. The home comes from the user account of the system, not from $HOME, and only as a text.
// The calls of node:fs that take a path are wrapped: such a path throws REAL_HOME_TOUCHED before any system call. Node children get the same through
// NODE_OPTIONS. The rest of the real home stays open here (some tests look at the flow word); no-real-home.mjs shuts all Claude folders.
//
// What it does NOT stop. For these a test needs a made-up HOME (no-real-home.mjs, and an env built by hand for each child):
//   - a program that is no node: cat, cp, python3, git, tmux, sh, the real claude;
//   - a node child whose env has no NODE_OPTIONS of this run, or a test file started by `node --test` with no preload and no import of the helper;
//   - a link or a mount from another place into the real home (the path is read as a text, links are not followed), and /proc/<pid>/cwd or /root;
//   - a file handle that is open already, a native addon, process.binding, sqlite, fs.glob, and a function of node:fs taken before this file was loaded;
//   - the Claude folders of another user, and in the real home every file that is not named above (projects, hooks, settings).
// A user with no passwd entry (a container with a bare --user) has no home in the system: then the $HOME of the start counts, with a WARNING line.
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { userInfo } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// TEST_REAL_HOME hands that answer on to the children: their $HOME can be a made-up one by then.
function realHome() {
  try { const { homedir } = userInfo(); if (homedir) return homedir; } catch { /* no passwd entry */ }
  if (process.env.TEST_REAL_HOME !== undefined) return process.env.TEST_REAL_HOME;
  const home = process.env.HOME ?? ''; process.env.TEST_REAL_HOME = home;
  process.stderr.write(`WARNING sign-in-wall: this user has no passwd entry; ${home ? 'the $HOME of this start counts as the real home' : 'and no home in $HOME: only /.claude* is shut'}\n`); return home;
}
export const REAL_HOME = resolve(realHome() || '/');
// For an env that is built by hand: the answer above, when it had to be handed on. Without it a child would take its made-up HOME for the real one.
export const handOn = () => (process.env.TEST_REAL_HOME === undefined ? {} : { TEST_REAL_HOME: process.env.TEST_REAL_HOME });
export const textOf = (p) => { try { return resolve(p instanceof URL ? fileURLToPath(p) : Buffer.isBuffer(p) ? p.toString() : String(p)); } catch { return ''; } };
// Pure. The first part below the home, and the file in a Claude folder.
export function signInPath(path) {
  const p = textOf(path); const below = REAL_HOME === sep ? sep : REAL_HOME + sep; if (!p.startsWith(below)) return false; const [first] = p.slice(below.length).split(sep);
  return /^\.claude-accounts|^\.claude\.json/.test(first) || (/^\.claude/.test(first) && dirname(p) === join(REAL_HOME, first) && /^\.credentials|^\.claude\.json/.test(basename(p)));
}
const shut = [signInPath];
export const alsoShut = (test) => { shut.push(test); return () => { shut.splice(shut.indexOf(test), 1); }; };
export const blocked = (path) => shut.some((test) => test(path));
export const addNodeOption = (url) => { const o = `--import=${url}`; if (!process.env.NODE_OPTIONS?.includes(o)) process.env.NODE_OPTIONS = [process.env.NODE_OPTIONS, o].filter(Boolean).join(' '); return o; };
export const SIGN_IN_GUARD = addNodeOption(import.meta.url);

const ONE = ['access', 'appendFile', 'chmod', 'chown', 'createReadStream', 'createWriteStream', 'exists', 'lchown', 'lstat', 'lutimes', 'mkdir', 'mkdtemp', 'open', 'opendir', 'readFile', 'readdir',
  'readlink', 'realpath', 'rm', 'rmdir', 'stat', 'statfs', 'truncate', 'unlink', 'utimes', 'watch', 'watchFile', 'writeFile'];
const TWO = ['copyFile', 'cp', 'link', 'rename', 'symlink'];
const refuse = (call) => { throw Object.assign(new Error(`REAL_HOME_TOUCHED: ${call} on a blocked folder; the path is not said and nothing was read`), { code: 'REAL_HOME_TOUCHED' }); };
function wrap(on, name, paths, later) {
  const real = on[name]; if (typeof real !== 'function') return;
  const mine = function guarded(...a) {
    if (!a.slice(0, paths).some((p) => typeof p !== 'number' && p != null && typeof p !== 'function' && blocked(p))) return Reflect.apply(real, this, a);
    if (later) return Promise.reject(Object.assign(new Error(`REAL_HOME_TOUCHED: ${name}`), { code: 'REAL_HOME_TOUCHED' })); return refuse(name);
  };
  for (const k of Reflect.ownKeys(real)) if (!['length', 'name', 'prototype', 'arguments', 'caller'].includes(k)) Object.defineProperty(mine, k, Object.getOwnPropertyDescriptor(real, k));
  if (typeof real.native === 'function') mine.native = (...a) => (blocked(a[0]) ? refuse(name) : real.native(...a));
  on[name] = mine;
}
for (const [names, paths] of [[ONE, 1], [TWO, 2]]) for (const n of names) { wrap(fs, n, paths, false); wrap(fs, `${n}Sync`, paths, false); wrap(fs.promises, n, paths, true); }
syncBuiltinESMExports();
