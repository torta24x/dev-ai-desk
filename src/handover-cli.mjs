// Account handover (T-0247): the command of the shell as every text gives it. With whole paths, so it works in any folder and in a shell
// whose node is an old one; with the places of this desk, when they were given by hand. Pure.
import { join } from 'node:path';

export const quote = (s) => (/^[A-Za-z0-9_@%+=:,./-]+$/.test(String(s)) ? String(s) : `'${String(s).replaceAll("'", "'\\''")}'`);
export const PLACES = ['DESK_HOME', 'DESK_CONFIG', 'DESK_DB'];
export const cliOf = (env = process.env) => [...PLACES.filter((k) => env[k]).map((k) => `${k}=${quote(env[k])}`), quote(process.execPath), quote(join(import.meta.dirname, '..', 'bin', 'handover.mjs'))].join(' ');
