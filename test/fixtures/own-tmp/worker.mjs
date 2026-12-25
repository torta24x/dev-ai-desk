// Used by TST-T3. A worker from a file: node loads --import in it (it does not for a worker from text). Tells which folders it sees.
import { readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { parentPort } from 'node:worker_threads';
parentPort?.postMessage({ tmp: tmpdir(), folders: readdirSync(process.env.T3_BASE).filter((f) => f.startsWith('ddt-')) });
