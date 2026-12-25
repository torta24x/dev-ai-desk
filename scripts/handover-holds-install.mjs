#!/usr/bin/env node
// Account handover (T-0247): puts the hold guard into the things that would wake a parked session: cc-watchdog, the crontab
// line that types into a session (07:00), and the my_llm start at boot. The guard ends them while the HOLD file is there.
//   node scripts/handover-holds-install.mjs                  print the change, change nothing
//   node scripts/handover-holds-install.mjs --apply          make it; what it changes is copied first
//   node scripts/handover-holds-install.mjs --undo [--apply] the way back: takes out only the guard, other later changes stay
//   --runs-dir <folder>   where HOLD lies; else handover.runsDir of the desk's config (DESK_CONFIG, DESK_HOME)
// The way back is refused while a real run is open (the board file of DESK_DB or DESK_HOME, as for bin/handover.mjs).
// Exit: 0 fine, 2 wrong use, 3 refused or failed.
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { quote } from '../src/handover-card.mjs';
import { RUN_ID } from '../src/handover-contract.mjs';
import { HOLD_FILE } from '../src/handover-holds.mjs';

const ME = fileURLToPath(import.meta.url), ROOT = join(dirname(ME), '..'), HOME = process.env.HOME || homedir();
const CRON_MAX = 998; // man 5 crontab: a longer command is not taken
const TYPES = /\b(?:send-keys|paste-buffer)\b/, BOOT = /\bstart-qserver-sessions\.sh\b/;
const me = `${quote(process.execPath)} ${quote(ME)}`;
const print = (s) => process.stdout.write(`${s}\n`);
const stop = (code, s) => { process.stderr.write(`${s}\n`); process.exit(code); };

let o; try { o = parseArgs({ options: { apply: { type: 'boolean' }, undo: { type: 'boolean' }, 'runs-dir': { type: 'string' } } }).values; }
catch (e) { stop(2, `${e.message}\nusage: handover-holds-install.mjs [--undo] [--apply] [--runs-dir <folder>]`); }

function runsFolder() {
  const read = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')).handover ?? {}; } catch { return stop(3, `cannot read ${f}: make it readable, valid JSON`); } };
  const own = process.env.DESK_CONFIG || join(process.env.DESK_HOME || ROOT, 'config.json');
  if (process.env.DESK_CONFIG && !existsSync(own)) stop(3, `cannot read ${own}: DESK_CONFIG names a file that is not there`);
  const dir = o['runs-dir'] ?? { ...read(join(ROOT, 'config.example.json')), ...(existsSync(own) ? read(own) : {}) }.runsDir;
  return dir.startsWith('~/') ? join(HOME, dir.slice(2)) : dir;
}
const runsDir = runsFolder(), hold = join(runsDir, HOLD_FILE);
if (!/^\/[\w.@+/ -]+$/.test(hold)) stop(3, `the folder ${runsDir} cannot be written into a crontab line: use a full path of plain signs`);

const cronGuard = `[ -e "${hold}" ] && exit 0; `; // "exit" also stops a line of several commands, with && or with ;
const fileGuard = `[ -e "${hold}" ] && exit 0 # account handover: nothing may type into a parked session (T-0247)`;

// One hold folder at a time: a second guard before the first would need two ways back.
function oneFolder(cmd) {
  const other = /^\[ -e "([^"]+)" \] && exit 0\b/.exec(cmd)?.[1];
  if (other && other !== hold) stop(3, `a guard with another folder stands: ${dirname(other)}\nTake it out first: ${me} --undo --apply --runs-dir ${quote(dirname(other))}\nNothing was changed.`);
}

// Pure: the text before -> the text after, and a word for each place.
function cronAfter(text) {
  const notes = [], lines = text.split('\n').map((l, i) => {
    const [, when, cmd] = /^(\s*(?:@\w+|(?:[^\s#=]+\s+){4}[^\s#=]+)\s+)(\S.*)$/.exec(l) ?? [];
    if (!cmd || /^\s*#/.test(l) || !(TYPES.test(cmd) || BOOT.test(cmd))) return l;
    oneFolder(cmd);
    const what = `crontab line ${i + 1} (${when.trim()}, ${BOOT.test(cmd) ? 'starts sessions at boot' : 'types into a session'})`, has = cmd.startsWith(cronGuard);
    if (o.undo) { notes.push(`${what}: ${has ? 'guard out' : 'no guard, nothing to do'}`); return has ? when + cmd.slice(cronGuard.length) : l; }
    if (has) { notes.push(`${what}: has the guard`); return l; }
    if ((cronGuard + cmd).length > CRON_MAX) stop(3, `${what}: too long for cron with the guard; put its command into a script first. Nothing was changed.`);
    notes.push(`${what}: guard in`); return when + cronGuard + cmd;
  });
  if (!notes.length) notes.push('crontab: no line types into a session or starts sessions at boot');
  return { text: lines.join('\n'), notes };
}
function fileAfter(text) {
  const lines = text.split('\n'), at = lines.indexOf(fileGuard); lines.forEach(oneFolder);
  if (o.undo) return at < 0 ? { text, note: 'no guard, nothing to do' } : { text: lines.filter((_, i) => i !== at).join('\n'), note: 'guard out' };
  if (at >= 0) return { text, note: 'has the guard' };
  if (!/^#!.*\b(?:ba|da|z)?sh\b/.test(lines[0])) return stop(3, 'cc-watchdog is not a shell script any more: look at it first. Nothing was changed.');
  return { text: [lines[0], fileGuard, ...lines.slice(1)].join('\n'), note: 'guard in, as its first line' };
}

function readCron() {
  try { return execFileSync('crontab', ['-l'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { return /no crontab for/i.test(String(e.stderr)) ? '' : stop(3, 'the crontab cannot be read. Nothing was changed.'); }
}
// Only the changed lines. A long line is cut in the middle: the change is at its beginning.
function diff(name, before, after) {
  const a = before.split('\n'), b = after.split('\n'), cut = (l) => (l.length > 240 ? `${l.slice(0, 200)} ... ${l.slice(-30)}` : l);
  print(`\n--- ${name}`);
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (a[i] === b[j]) { i++; j++; } else if (b[j] !== undefined && a[i] === b[j + 1]) print(`+ ${j + 1}: ${cut(b[j++])}`);
    else if (a[i] !== undefined && a[i + 1] === b[j]) print(`- ${i + 1}: ${cut(a[i++])}`);
    else { print(`- ${i + 1}: ${cut(a[i++] ?? '')}`); print(`+ ${j + 1}: ${cut(b[j++] ?? '')}`); }
  }
}

const cron = readCron(), nextCron = cronAfter(cron), link = join(HOME, '.local', 'bin', 'cc-watchdog');
const dog = existsSync(link) ? realpathSync(link) : null, script = dog && readFileSync(dog, 'utf8'), nextDog = dog && fileAfter(script);
print(`hold file: ${hold}`);
for (const n of nextCron.notes) print(n);
print(`cc-watchdog: ${dog ? nextDog.note : 'not there'}`);
const cronChanges = nextCron.text !== cron, dogChanges = Boolean(dog) && nextDog.text !== script;
if (cronChanges) diff('crontab', cron, nextCron.text);
if (dogChanges) diff(dog, script, nextDog.text);
if (!cronChanges && !dogChanges) { print('\nNothing to change.'); process.exit(0); }
if (!o.apply) { print('\nNothing was changed. Add --apply to make this change.'); process.exit(0); }
// A run looks at the typers before it holds, so the HOLD file alone does not say that none is open. Read only.
function openRun() {
  const data = process.env.DESK_HOME || join(ROOT, 'data'), file = process.env.DESK_DB || join(data, 'desk.sqlite');
  if (!existsSync(file)) {
    const runs = existsSync(runsDir) && readdirSync(runsDir).some((f) => RUN_ID.test(f)); if (!runs) return null;
    return stop(3, `\nRefused: there are runs in ${runsDir}, but no board file at ${file}. Set DESK_HOME to the data folder of the desk. Nothing was changed.`);
  }
  try {
    const db = new DatabaseSync(file, { readOnly: true, timeout: 5000 });
    try {
      if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'handover_runs'").get()) return null;
      return db.prepare("SELECT id FROM handover_runs WHERE kind = 'real' AND closed_at IS NULL").get()?.id ?? null;
    } finally { db.close(); }
  } catch { return stop(3, `\nRefused: ${file} cannot be read, so an open handover cannot be ruled out. Nothing was changed.`); }
}
if (o.undo) {
  const cli = `${quote(process.execPath)} ${quote(join(ROOT, 'bin', 'handover.mjs'))}`, id = openRun();
  if (id || existsSync(hold)) stop(3, `\nRefused: ${id ? `the handover ${id} is open` : 'a hold is set'}. Finish or stop that run first: ${cli} status, then ${cli} doctor. Nothing was changed.`);
}

// ---- from here on it writes: copies first, then the script, then the crontab, each read back
const d = new Date(), two = (n) => String(n).padStart(2, '0');
const stamp = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}-${process.pid}`;
const backup = join(runsDir, 'backup', stamp), keep = (name, text) => writeFileSync(join(backup, name), text, { flag: 'wx', mode: 0o600 });
mkdirSync(backup, { recursive: true, mode: 0o700 });
if (cronChanges) { keep('crontab.txt', cron); keep('crontab.new', nextCron.text); }
if (dogChanges) keep('cc-watchdog', script);
const back = [...(dogChanges ? [`cat "${backup}/cc-watchdog" > "${dog}"`] : []), ...(cronChanges ? [`crontab "${backup}/crontab.txt"`] : [])];
const broken = (what) => stop(3, `${what}\nThe way back:\n  ${back.join('\n  ')}`);
print(`\ncopies: ${backup}`);
if (cronChanges && readCron() !== cron) stop(3, 'Somebody changed the crontab just now. Nothing was changed: run this again.');
if (dogChanges) try { // a new file in its place: a watchdog that runs now goes on reading the old one
  const part = `${dog}.${process.pid}.part`; writeFileSync(part, nextDog.text, { flag: 'wx' }); chmodSync(part, statSync(dog).mode & 0o777); renameSync(part, dog);
} catch (e) { broken(`cc-watchdog was not written (${e.code}).`); }
if (cronChanges) {
  try { execFileSync('crontab', [join(backup, 'crontab.new')], { stdio: 'ignore' }); } catch { broken('crontab did not take the new text.'); }
  if (readCron() !== nextCron.text) broken('The crontab does not read back as it was written.');
}
print(`Done. The way back: ${me} --undo --apply --runs-dir ${quote(runsDir)}, or by hand:\n  ${back.join('\n  ')}`);
