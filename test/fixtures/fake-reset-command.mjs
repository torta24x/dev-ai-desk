#!/usr/bin/env node
// Fixture for T-0437 (FGT-T4): a made-up reset command. It writes what it reads on stdin to stdin.txt beside itself, then ends with 0.
// FGT-T4 copies it into a folder whose name holds a space and a semicolon, mode 700, and lets the desk start it for real.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

let text = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { text += d; });
process.stdin.on('end', () => { writeFileSync(join(dirname(fileURLToPath(import.meta.url)), 'stdin.txt'), text); process.exit(0); });
