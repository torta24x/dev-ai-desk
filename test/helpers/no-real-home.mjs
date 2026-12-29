// T-0334: the first import of each accounts test. A test that could reach the real home folder fails before it reads anything.
// It shuts all Claude folders of the real home (sign-in-wall.mjs throws REAL_HOME_TOUCHED before any system call), gives this process a made-up
// HOME, and lets fetch reach this machine only (OUTSIDE_TOUCHED).
// Each node child gets the same wall through NODE_OPTIONS (guardEnv for an env that is built by hand, whole); a made-up HOME it was given stays.
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { addNodeOption, alsoShut, blocked, handOn, REAL_HOME, textOf } from './sign-in-wall.mjs';

export { blocked, REAL_HOME };
alsoShut((path) => textOf(path).startsWith(join(REAL_HOME, '.claude')));
export const block = (dir) => { const root = resolve(dir); return alsoShut((path) => { const p = textOf(path); return p === root || p.startsWith(root + '/'); }); }; // the answer opens it again, for the clean-up

// No DESK_* name of the shell that starts a test may reach it: the shell of an agent can hold the DESK_HOME and DESK_CONFIG of the live desk.
// A test process has none at all (DESK_TEST_* and DESK_E2E_* belong to the tests). A desk or shell that a test starts gets its own through
// guardEnv, which marks the env; HOME and DESK_HOME then lie side by side in one made-up folder, and the config and the board in DESK_HOME.
const MARK = 'MADE_UP_DESK';
const leak = (names) => { throw Object.assign(new Error(`DESK_ENV_LEAKED: ${names.join(', ')}: a place of another desk reached a test; start it without them (env -u NAME ...)`), { code: 'DESK_ENV_LEAKED' }); };
export function checkDeskEnv(env) {
  const names = Object.keys(env).filter((k) => k.startsWith('DESK_') && !/^DESK_(TEST|E2E)_/.test(k)); if (!names.length) return env; if (env[MARK] !== '1') leak(names);
  const { HOME, DESK_HOME } = env; const beside = HOME && DESK_HOME && resolve(HOME) !== resolve(REAL_HOME) && dirname(resolve(HOME)) === dirname(resolve(DESK_HOME));
  if (!beside) leak(['DESK_HOME']); const out = ['DESK_CONFIG', 'DESK_DB'].filter((k) => env[k] && !resolve(env[k]).startsWith(resolve(DESK_HOME) + '/')); if (out.length) leak(out);
  return env;
}
checkDeskEnv(process.env); // before anything else of this process, and of each node child, runs

if (!process.env.HOME || resolve(process.env.HOME) === resolve(REAL_HOME)) {
  const home = fs.mkdtempSync(join(tmpdir(), 'made-up-home-')); process.env.HOME = home; const keeper = process.pid;
  process.on('exit', () => { if (process.pid === keeper) try { fs.rmSync(home, { recursive: true, force: true }); } catch { /* the temp folder goes at the end */ } });
}
export const NODE_GUARD = addNodeOption(import.meta.url);
export const guardEnv = (env) => checkDeskEnv({ ...handOn(), ...env, NODE_OPTIONS: NODE_GUARD, [MARK]: '1' });

const realFetch = globalThis.fetch;
globalThis.fetch = async (to, how) => {
  const { hostname } = new URL(typeof to === 'string' || to instanceof URL ? to : to.url);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(hostname)) throw Object.assign(new Error('OUTSIDE_TOUCHED: a test asks this machine only'), { code: 'OUTSIDE_TOUCHED' });
  return realFetch(to, how);
};
