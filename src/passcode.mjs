#!/usr/bin/env node
// desk-passcode <name>: set that person's passcode for the public board. Type it twice; it is never shown or logged.
import { createInterface } from 'node:readline';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPasscodes } from './auth.mjs';
const who = process.argv[2]; if (!who) { console.error('usage: desk-passcode <name>'); process.exit(2); }
const ask = (q) => new Promise((r) => { const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl._writeToOutput = (s) => { if (s.includes(q)) process.stdout.write(s); }; rl.question(q, (a) => { rl.close(); process.stdout.write('\n'); r(a); }); });
const a = await ask('Passcode (12+ characters): '); const b = await ask('Again: ');
if (a !== b) { console.error('they differ, nothing saved'); process.exit(1); }
openPasscodes(join(process.env.DESK_HOME ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'data'), 'passcodes.json')).set(who, a); console.log(`saved for ${who}`);
