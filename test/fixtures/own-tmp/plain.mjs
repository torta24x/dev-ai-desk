// Used by TST-T3. A plain process: node plain.mjs <noop|exit3|wait|kids|threads>.
import { execFileSync, fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { make, note, ours } from './note.mjs';

const { T3_PRE: pre, T3_BASE: base, T3_OUT: out } = process.env, say = "console.log(require('node:os').tmpdir())";
const node = (args, env) => execFileSync(process.execPath, args, { env: { ...process.env, ...env }, encoding: 'utf8', timeout: 20_000 }).trim();
const ddt = (dir) => readdirSync(dir).filter((f) => f.startsWith('ddt-'));

const modes = {
  noop() {},
  exit3() { make(); note('exit3'); process.exit(3); },
  wait() { make(); note('wait'); setTimeout(() => {}, 40_000); }, // ends by itself when nobody kills it
  kids() {
    const mine = join(out, 'mine'); mkdirSync(mine);
    const shell = execFileSync('mktemp', ['-d'], { encoding: 'utf8' }).trim();
    const own = node(['--no-warnings', '--import', pre, '-e', `${say}; require('node:fs').mkdtempSync(require('node:os').tmpdir() + '/k-')`], { TMPDIR: mine });
    const inherits = node(['--no-warnings', '-e', say], { NODE_OPTIONS: `--import=${pre}` });
    note('kids', { shell, mine, own, inMine: readdirSync(mine), inherits, inT: ddt(tmpdir()), inBase: ddt(base) });
  },
  async threads() {
    const w = new Worker(new URL('./worker.mjs', import.meta.url), { env: { TMPDIR: base, T3_BASE: base } });
    const [seen] = await once(w, 'message'); await once(w, 'exit');
    const kid = fork(fileURLToPath(import.meta.url), ['noop'], { cwd: '/', silent: true, timeout: 20_000 }); let err = ''; kid.stderr.on('data', (d) => { err += d; });
    const [code] = await once(kid, 'close');
    note('threads', { seen, code, err, execArgv: process.execArgv, listeners: ['SIGINT', 'SIGTERM', 'SIGHUP'].map((s) => process.listenerCount(s)), after: ddt(base) });
  },
};
if (ours) await modes[process.argv[2]]();
