#!/usr/bin/env node
// T-0429 (My time): a tmux hook that logs when something is typed into a session with send-keys or paste-buffer, so that the desk
// does not count that line as the owner's own message. One log line: `<epoch seconds> <session name>`; never what was typed.
//   node scripts/time-relay-install.mjs                  print the change, change nothing
//   node scripts/time-relay-install.mjs --apply          make it: the hooks of the running server, and the same lines in the tmux conf for the next one
//   node scripts/time-relay-install.mjs --undo [--apply] the way back; the log stays, with a mark: from then on nothing in tmux counts
//   --log <file>   else myTime.relayLog of the desk's config (DESK_CONFIG, DESK_HOME)   --conf <file>   else ~/.tmux.conf   -L <socket name>   another tmux server
// Exit: 0 fine, 2 wrong use, 3 refused or failed.
import { execFileSync } from 'node:child_process';
import { appendFileSync, chmodSync, copyFileSync, existsSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { shq } from '../src/mac-reporter.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), HOME = process.env.HOME || homedir();
const BEGIN = '# >>> desk my-time relay log (scripts/time-relay-install.mjs)', END = '# <<< desk my-time relay log';
const print = (s) => process.stdout.write(`${s}\n`), stop = (code, s) => { process.stderr.write(`${s}\n`); process.exit(code); };

let o; try { o = parseArgs({ options: { apply: { type: 'boolean' }, undo: { type: 'boolean' }, log: { type: 'string' }, conf: { type: 'string' }, socket: { type: 'string', short: 'L' } } }).values; }
catch (e) { stop(2, `${e.message}\nusage: time-relay-install.mjs [--undo] [--apply] [--log <file>] [--conf <file>] [-L <socket name>]`); }

const home = (p) => (p.startsWith('~/') ? join(HOME, p.slice(2)) : p);
function logFile() {
  if (o.log) return home(o.log);
  const own = process.env.DESK_CONFIG || join(process.env.DESK_HOME || ROOT, 'config.json'); let v;
  try { v = JSON.parse(readFileSync(own, 'utf8')).myTime?.relayLog; } catch { stop(3, 'the config of the desk cannot be read: set DESK_CONFIG or DESK_HOME, or give --log <file>'); }
  return typeof v === 'string' && v ? home(v) : stop(3, 'myTime.relayLog is not set in the config of the desk: set it, or give --log <file>');
}
const log = logFile(); if (!/^\/[\w.@+/ -]+$/.test(log)) stop(3, 'the log needs a full path of plain signs');
if (!existsSync(dirname(log))) stop(3, 'the folder of the log is not there: make it first');
const given = home(o.conf ?? '~/.tmux.conf'), conf = existsSync(given) ? realpathSync(given) : given;

// tmux fills in #{q:session_name}, quoted for the shell. Inside double quotes tmux reads \ " and $.
const inTmux = (s) => `"${s.replace(/[\\"$]/g, '\\$&')}"`;
// The command must end with 0 and say nothing: tmux shows the word of a failed one in some window and puts that window into view mode, and what is typed there next is lost.
// The keys of copy mode are bound to send-keys as well, and nobody types a message there: they write no line. The key that leaves the mode (q, cancel)
// runs its hook when the mode is over, so the pane gets a mark at the start of copy mode, and the first send-keys outside the mode takes it away unwritten.
// A paste goes to the program in the pane in any mode, so it always writes.
const MARK = '@desk_copy_mode', write = (test = '') => `run-shell -b ${inTmux(`{ ${test}echo "$(date +%s) "#{q:session_name} >> ${shq(log)}; } 2>/dev/null || :`)}`;
const HOOK = { // [429], [430]: a place of our own in the list, so other hooks stay
  'after-copy-mode[429]': `set-option -p ${MARK} 1`,
  'after-send-keys[429]': write(`[ "#{pane_in_mode}#{${MARK}}" = 0 ] && `),
  'after-send-keys[430]': `if-shell -F ${inTmux('#{==:#{pane_in_mode},0}')} ${inTmux(`set-option -pqu ${MARK}`)}`,
  'after-paste-buffer[429]': write(),
};
const HOOKS = Object.keys(HOOK), block = [BEGIN, ...HOOKS.map((h) => `set-hook -g '${h}' ${inTmux(HOOK[h])}`), END].join('\n');

const tmux = (...a) => execFileSync('tmux', [...(o.socket ? ['-L', o.socket] : []), ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
function hooksNow() { // -> our lines, or null: no server runs
  try { return tmux('show-hooks', '-g').split('\n').filter((l) => HOOKS.some((h) => l.startsWith(`${h} `))).join('\n'); }
  catch (e) { return e.code === 'ENOENT' ? stop(3, 'tmux is not installed here') : null; }
}
const without = (text) => { // the text with our block taken out
  const a = text.indexOf(BEGIN), b = text.indexOf(END); if (a < 0 && b < 0) return text;
  if (a < 0 || b < a || text.indexOf(BEGIN, a + 1) >= 0) return stop(3, 'the block in the tmux conf is not whole: look at it first. Nothing was changed.');
  return text.slice(0, a) + text.slice(b + END.length).replace(/^\n/, '');
};
const before = existsSync(conf) ? readFileSync(conf, 'utf8') : '', bare = without(before), after = o.undo ? bare : `${bare}${bare && !bare.endsWith('\n') ? '\n' : ''}${block}\n`;
const had = hooksNow(), marks = () => (existsSync(log) ? readFileSync(log, 'utf8').match(/^\d+ #(?:installed|removed)$/gm) ?? [] : []);
const mark = (word) => { appendFileSync(log, `${Math.floor(Date.now() / 1000)} #${word}\n`, { mode: 0o600 }); chmodSync(log, 0o600); };

print(`log: ${log}\ntmux conf: ${conf}${before === after ? ' (nothing to change)' : ''}\nrunning server: ${had === null ? 'none' : had ? 'has the hooks' : 'has no such hooks'}`);
if (o.undo) print(`\n- the block between\n  ${BEGIN}\n  ${END}\n- the hooks ${HOOKS.join(' and ')}`); else print(`\n+ ${block.split('\n').join('\n+ ')}`);
if (!o.apply) { print('\nNothing was changed. Add --apply to make this change.'); process.exit(0); }

function writeConf() {
  if (before === after) return;
  if (existsSync(conf)) { copyFileSync(conf, `${conf}.before-my-time`); const part = `${conf}.part-my-time`; writeFileSync(part, after, { mode: statSync(conf).mode & 0o777 }); renameSync(part, conf); } else writeFileSync(conf, after);
}
try {
  if (o.undo) {
    if (marks().at(-1)?.endsWith('#installed')) mark('removed'); // first, so no relay is taken for the owner in between
    if (had) for (const h of HOOKS) tmux('set-hook', '-gu', h);
    writeConf(); print('\nDone: the hooks are out.');
  } else {
    if (had !== null) for (const h of HOOKS) tmux('set-hook', '-g', h, HOOK[h]);
    writeConf(); const now = hooksNow();
    if (had !== null && (now ?? '').split('\n').length !== HOOKS.length) stop(3, 'tmux did not keep the hooks.');
    if (now !== had || before !== after || !marks().at(-1)?.endsWith('#installed')) mark('installed');
    print(`\nDone: ${had === null ? 'no tmux server runs; the next one has the hooks from its conf' : 'the hooks are in'}.`);
  }
} catch { stop(3, 'the change failed: run it again, or --undo --apply.'); }
