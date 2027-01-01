// MOD-T101 [sev:critical] Dev Desk T-0425: after Disconnect nothing of a module lives on: no timer, no worker, no program.
// Owner words (2027-01-01, verbatim): "as of now the dev desk is ... in hard way connected to our Q server, our Mac, our login IDs ... anyone can start using it"
// s1 the measure itself (leftAfter): a program that hangs is seen, however it was started: spawn, execFile, exec, fork, and the promise form
// s2 a program that ended is not counted, and after the measure the functions of Node are the real ones
// s3 the real desk, every module on, then each one disconnected on the page: its process holds what a desk that started with none of them holds
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as cp from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { leftAfter, nothingLeft } from './mod-kit.mjs';
import { LIVE, everyModuleOn, heldBy } from './mod-t102-desk.mjs';

const HANG = ['-e', 'setInterval(() => {}, 1000)'], NODE = process.execPath;
const sleeper = () => { const f = join(mkdtempSync(join(tmpdir(), 'mod-t101-')), 'hang.mjs'); writeFileSync(f, 'setInterval(() => {}, 1000);\n'); return f; };
const WAYS = { spawn: () => cp.spawn(NODE, HANG), execFile: () => cp.execFile(NODE, HANG, () => {}), exec: () => cp.exec(`exec "${NODE}" -e "setInterval(() => {}, 1000)"`, () => {}), fork: () => cp.fork(sleeper()),
  'execFile as a promise': () => { const p = promisify(cp.execFile)(NODE, HANG); p.catch(() => {}); return p.child; }, 'exec as a promise': () => { const p = promisify(cp.exec)(`exec "${NODE}" -e "setInterval(() => {}, 1000)"`); p.catch(() => {}); return p.child; } };

test('MOD-T101 s1 a program that hangs is seen, however it was started', async (t) => {
  const kids = []; t.after(() => kids.forEach((k) => k.kill('SIGKILL')));
  for (const [name, start] of Object.entries(WAYS)) {
    const left = await leftAfter(() => { kids.push(start()); }, { settleMs: 50 }); assert.equal(left.children.length, 1, name); assert.match(left.children[0], /mod-t101/, `${name}: the line says where`); assert.match(nothingLeft(left), /^children: /);
  }
});

test('MOD-T101 s2 a program that ended is not counted, and the real functions are back', async () => {
  const real = createRequire(import.meta.url)('node:child_process'), was = ['spawn', 'execFile', 'exec', 'fork'].map((n) => real[n]); let said = null;
  const left = await leftAfter(async () => { said = await promisify(cp.execFile)(NODE, ['-e', 'console.log("ok")']); const k = WAYS.execFile(); k.kill('SIGKILL'); }, { settleMs: 20_000 });
  assert.equal(nothingLeft(left), null); assert.equal(said.stdout, 'ok\n', 'the promise form still gives stdout and stderr'); assert.deepEqual(['spawn', 'execFile', 'exec', 'fork'].map((n) => real[n]), was); assert.equal(cp.execFile, was[1]);
});

test('MOD-T101 s3 the real desk: all on, all off, and nothing more than a desk that never had them', { timeout: 600_000 }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'mod-t101-')), env = (name) => ({ ZZ_LEFT: join(dir, name), NODE_OPTIONS: `--import ${new URL('./mod-t102-desk.mjs', import.meta.url).href}` }), sorted = (left) => Object.fromEntries(Object.entries(left).map(([k, v]) => [k, v.sort()]));
  const never = await everyModuleOn({ off: LIVE, env: env('never.json') }); t.after(() => never.stop()); const had = await everyModuleOn({ env: env('had.json') }); t.after(() => had.stop());
  for (const kind of LIVE) if ((await had.rows()).find((r) => r.kind === kind).state !== 'off') { const r = await had.disconnect(kind); assert.equal(r.ok, true, `${kind}: ${JSON.stringify(r)}`); }
  assert.deepEqual((await had.rows()).filter((r) => LIVE.includes(r.kind) && (r.state !== 'off' || r.reason)).map((r) => `${r.kind} ${r.state} ${r.reason}`), []);
  const [a, b] = await Promise.all([heldBy(never, join(dir, 'never.json')), heldBy(had, join(dir, 'had.json'))]); assert.deepEqual(sorted(b), sorted(a)); t.diagnostic(`held by the core: ${Object.entries(a).map(([k, v]) => `${v.length} ${k}`).join(', ')}`);
});
