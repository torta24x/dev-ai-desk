#!/usr/bin/env node
// desk-passcode <name>: set that person's passcode for the public board. Type it twice; it is never shown or logged.
import { createInterface } from 'node:readline';
import { readFileSync } from 'node:fs';
import { join, dirname, relative, isAbsolute } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { openPasscodes } from './auth.mjs';
import { isPerson } from './store.mjs';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'); const H = process.env.DESK_HOME;
const who = process.argv[2]; if (!who) { console.error('usage: node src/passcode.mjs <name>   (with DESK_HOME and DESK_CONFIG of the start line of the desk, when it has them)'); process.exit(2); }
// Only a person on this board's user list signs in; agents act through the desk command.
const config = JSON.parse(readFileSync(process.env.DESK_CONFIG ?? (H ? join(H, 'config.json') : join(ROOT, 'config.json')), 'utf8'));
if (!isPerson(config, who) && !(config.users.includes(who) && (config.owners ?? []).includes(who))) { console.error(`${who} is not a person on this board's user list`); process.exit(2); }
// One reader, lines queued: piped input arrives all at once, before the second question is asked.
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
rl._writeToOutput = () => {}; // typed characters are never echoed
const lines = []; const waiting = []; let ended = false;
rl.on('line', (l) => (waiting.length ? waiting.shift()(l) : lines.push(l)));
rl.on('close', () => { ended = true; for (const w of waiting.splice(0)) w(null); });
const ask = (q) => { process.stdout.write(q); return new Promise((r) => (lines.length ? r(lines.shift()) : ended ? r(null) : waiting.push(r))).then((a) => { process.stdout.write('\n'); return a; }); };
const a = await ask('Passcode (12+ characters): '); const b = await ask('Again: '); rl.close();
if (a === null || b === null) { console.error('no passcode given, nothing saved'); process.exit(1); }
if (a.length > 1000) { console.error('a passcode has at most 1,000 signs, nothing saved'); process.exit(1); } // the sign-in takes no longer one
if (a !== b) { console.error('they differ, nothing saved'); process.exit(1); }
const file = join(H ?? join(ROOT, 'data'), 'passcodes.json');
let saved; try { saved = openPasscodes(file).set(who, a); }
catch (e) { console.error(e.unsure ? `not sure it is saved, run it again (${e.code ?? 'error'})` : `nothing saved: ${e.code ?? e.message}`); process.exit(1); }
if (saved.setAside) console.log(`the passcode file was broken: it is set aside as ${saved.setAside}, and every other person needs a new passcode`);
console.log(`saved for ${who}`);
// Delta 2026-12-25 (T-0269 r3): which file, so a run without the desk's DESK_HOME is seen at once. The home folder is written as ~.
const under = relative(homedir(), file); console.log(`written: ${under && !under.startsWith('..') && !isAbsolute(under) ? join('~', under) : file}`);
