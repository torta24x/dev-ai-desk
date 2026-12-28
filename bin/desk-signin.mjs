#!/usr/bin/env node
// desk-signin token <agent>   make that agent's token: the token goes to its token file, its hash to the board folder
// desk-signin check           is this board ready for sign-in? Counts, yes or no, names to put right; exit 1 = it would lock someone out
// Config and data as in src/passcode.mjs: DESK_CONFIG, DESK_HOME. Token files: DESK_TOKEN_DIR or ~/.config/dev-desk/tokens.
// Delta 2026-12-25 (T-0269): new command. It never prints a token, a hash or what a broken file holds.
import { readFileSync, writeFileSync, renameSync, mkdirSync, chmodSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPasscodes } from '../src/auth.mjs';
import { personKind } from '../src/signin-roles.mjs';
import { openTokens, tokenNameFault, checkTokenNames } from '../src/signin-tokens.mjs';
import { readSessions, sameButCase } from '../src/signin-sessions.mjs';
import { switchWords } from '../src/signin.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'); const H = process.env.DESK_HOME; const DATA = H ?? join(ROOT, 'data');
const stop = (message, status = 2) => { console.error(message); process.exit(status); };
const [cmd, agent, ...more] = process.argv.slice(2);
if (!((cmd === 'token' && agent && !more.length) || (cmd === 'check' && !agent))) stop('usage: desk-signin token <agent> | desk-signin check');

let config; try { config = JSON.parse(readFileSync(process.env.DESK_CONFIG ?? (H ? join(H, 'config.json') : join(ROOT, 'config.json')), 'utf8')); }
catch (e) { stop(`cannot read the board config: ${e.code ?? 'not JSON'}`); }
const dir = process.env.DESK_TOKEN_DIR || join(homedir(), '.config', 'dev-desk', 'tokens');
const tokens = openTokens(join(DATA, 'agent-tokens.json'), { log: console.error });

if (cmd === 'token') {
  const fault = tokenNameFault(config, agent);
  if (fault === 'owner') stop(`${agent} is an owner: an owner signs in with a passcode, never with a token`);
  if (fault) stop(`${agent} is not an agent on this board's user list`);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(agent)) stop('this agent name cannot be a file name: use letters, digits, dot, dash or underscore');
  const file = join(dir, agent); const aside = `${file}.${process.pid}.tmp`; let made = false;
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 }); chmodSync(dir, 0o700);
    writeFileSync(aside, '', { mode: 0o600 }); // the folder takes files: only now the old token may end
    const raw = tokens.make(agent); made = true; // from here the old token is void
    writeFileSync(aside, raw + '\n'); renameSync(aside, file);
  } catch (e) { rmSync(aside, { force: true }); stop(made || e.unsure ? `not sure it is saved, run it again (${e.code ?? 'error'})` : `no token saved, the old one stands: ${e.code ?? 'error'}`, 1); }
  console.log(`saved for ${agent}`);
} else {
  const list = (v) => [...new Set(Array.isArray(v) ? v : [])];
  const owners = list(config.owners); const agents = list(config.agents); const inBoth = agents.filter((a) => owners.includes(a));
  const passcodes = openPasscodes(join(DATA, 'passcodes.json')); const doubles = tokens.doubles(); const known = tokens.agents().filter((a) => !doubles.includes(a)); const alike = sameButCase(config);
  const hasPasscode = (u) => { try { return passcodes.has(u); } catch { return false; } };
  const matches = (a) => { try { return tokens.check('Bearer ' + readFileSync(join(dir, a), 'utf8').trim()) === a; } catch { return false; } };
  const ready = { owners: owners.filter((u) => personKind(config, u) === 'admin' && hasPasscode(u)).length, agents: agents.filter((a) => known.includes(a) && !tokenNameFault(config, a)).length, files: agents.filter(matches).length };
  const viewers = list(config.users).filter((u) => personKind(config, u) === 'view');
  const key = config.signIn?.enabled === true; const forcedOff = key && process.env.DESK_SIGNIN === 'off';
  console.log(`sign-in: ${key && !forcedOff ? 'on' : 'off'}`);
  for (const line of switchWords(config).slice(1)) console.log(line); // the warnings of the start, and the loud line of DESK_SIGNIN=off
  console.log(`owners with a passcode: ${ready.owners} of ${owners.length}`);
  console.log(`agents with a token: ${ready.agents} of ${agents.length}`);
  console.log(`token files that match: ${ready.files} of ${agents.length}`);
  console.log(`names in both agents and owners: ${inBoth.join(', ') || 'none'}`);
  console.log(`view users without a passcode: ${viewers.filter((u) => !hasPasscode(u)).join(', ') || 'none'}`);
  console.log(`view users: ${viewers.length}${viewers.length ? ` (${viewers.join(', ')})` : ''}; add no view user before T-0256 is live`);
  console.log(`void names in agent-tokens.json: ${checkTokenNames(config, tokens.agents()).length || 'none'}`);
  console.log(`names that share a token: ${doubles.join(', ') || 'none'}`);
  console.log(`people who differ by case only: ${alike.flat().join(', ') || 'none'}`);
  console.log(`session file readable: ${['ok', 'missing'].includes(readSessions(join(DATA, 'sessions.json')).state) ? 'yes' : 'no'}`);
  if (!owners.length || ready.owners < owners.length || ready.agents < agents.length || ready.files < agents.length || inBoth.length || doubles.length || alike.length) process.exitCode = 1;
}
