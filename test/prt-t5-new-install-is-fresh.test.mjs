// PRT-T5 [sev:high] Dev Desk T-0425: a new install says that it is new, so the desk waits for a click and reads nothing before it.
// Owner words (lead's ruling 5, 1 Jan 2027, verbatim): "a new desk shows what it found (Claude Code, repos near it) and waits for a click, it reads nothing before"
// §1 a new install: <data folder>/modules.json is { version: 1, fresh: true, modules: {} }, mode 0600, beside the code (data/) and with a home of its own
// §2 a desk that has a config.json, or tickets, is no new one: no modules.json; so our desk is not touched
// §3 twice: the file of a person stays, byte for byte; an install that broke off before the config.json is still a new one
// §4 the installer reads no Claude folder and no repo: not one file call lands in the home of the person
// §5 the file cannot be written: STOP, and no config.json that would hide it from the next run
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs, { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DATA_FILE } from '../src/modules/contract.mjs';
import { install } from '../scripts/install.mjs';

const freePort = () => new Promise((ok, no) => { const s = createServer().once('error', no).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
// A made-up machine: a home with a Claude folder and a repo in it, a PATH with a git that only says its version, and a copy of the program's two marks.
function machine() {
  const dir = mkdtempSync(join(tmpdir(), 'prt-t5-')), home = join(dir, 'home'), bin = join(dir, 'bin'), root = join(dir, 'dev-ai-desk'), desk = join(dir, 'desk');
  for (const d of [join(home, '.claude', 'projects', '-zz-app'), join(home, 'zz-app', '.git'), bin, join(root, 'src')]) mkdirSync(d, { recursive: true });
  writeFileSync(join(home, '.claude', 'projects', '-zz-app', 'a.jsonl'), '{}\n'); writeFileSync(join(root, 'package.json'), '{"name":"dev-ai-desk"}'); writeFileSync(join(root, 'src', 'server.mjs'), '');
  for (const [tool, says] of [['git', 'git version 2.43.0'], ['claude', '']]) { writeFileSync(join(bin, tool), `#!/bin/sh\necho "${says}"\n`); chmodSync(join(bin, tool), 0o755); }
  return { dir, home, root, desk, env: { PATH: bin, HOME: home } };
}
async function run(m, { own = true } = {}) { const said = []; const code = await install({ argv: ['--port', String(await freePort()), ...(own ? ['--home', m.desk] : [])], env: m.env, root: m.root, say: (l) => said.push(l) }); return { code, out: said.join('\n') }; }
const FRESH = { version: 1, fresh: true, modules: {} };

test('PRT-T5 §1 a new install: the file says fresh, and only the owner can read it', async () => {
  for (const own of [true, false]) {
    const m = machine(), file = join(own ? m.desk : join(m.root, 'data'), DATA_FILE), r = await run(m, { own }); assert.equal(r.code, 0, r.out);
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), FRESH); assert.equal(statSync(file).mode & 0o777, 0o600); assert.match(r.out, /^OK wrote .*config\.json \(a new desk: nothing is connected until you press Connect\)$/m);
    assert.ok(existsSync(join(own ? m.desk : m.root, 'config.json')));
  }
});

test('PRT-T5 §2 over a desk that is there: no modules.json', async () => {
  for (const [name, text] of [['config.json', '{"users":["someone"],"owners":["someone"]}'], ['desk.sqlite', '']]) {
    const m = machine(); mkdirSync(m.desk); writeFileSync(join(m.desk, name), text); const r = await run(m); assert.equal(r.code, 0, r.out);
    assert.equal(existsSync(join(m.desk, DATA_FILE)), false, name); assert.doesNotMatch(r.out, /new desk/, name);
  }
});

test('PRT-T5 §3 twice, and after an install that broke off', async () => {
  const m = machine(); await run(m); const file = join(m.desk, DATA_FILE), mine = '{"version":1,"fresh":true,"modules":{"ci":{"on":true}}}'; writeFileSync(file, mine);
  const again = await run(m); assert.equal(again.code, 0); assert.equal(readFileSync(file, 'utf8'), mine); assert.doesNotMatch(again.out, /new desk/);
  const broke = machine(); mkdirSync(broke.desk); writeFileSync(join(broke.desk, DATA_FILE), mine); const r = await run(broke); assert.equal(r.code, 0, r.out); assert.equal(readFileSync(join(broke.desk, DATA_FILE), 'utf8'), mine); assert.ok(existsSync(join(broke.desk, 'config.json')));
});

test('PRT-T5 §4 no file call of the installer lands in the home of the person', async () => {
  const m = machine(), seen = [], real = {}; const names = ['readFileSync', 'readdirSync', 'existsSync', 'statSync', 'lstatSync', 'accessSync', 'realpathSync', 'opendirSync', 'openSync', 'writeFileSync', 'mkdirSync'];
  for (const n of names) { real[n] = fs[n]; fs[n] = (...a) => { seen.push(String(a[0])); return real[n](...a); }; } syncBuiltinESMExports();
  let r; try { r = await run(m); } finally { Object.assign(fs, real); syncBuiltinESMExports(); }
  assert.equal(r.code, 0, r.out); assert.ok(seen.some((f) => f.endsWith(DATA_FILE)), 'the calls are seen'); assert.deepEqual(seen.filter((f) => f.startsWith(m.home)), []);
});

test('PRT-T5 §5 the file cannot be written: STOP, and no config.json', async () => {
  const m = machine(); mkdirSync(m.desk); symlinkSync(join(m.dir, 'gone', 'x.json'), join(m.desk, DATA_FILE)); const r = await run(m); // a link that leads to nothing is not written through
  assert.equal(r.code, 1); assert.match(r.out, /^STOP .*modules\.json/m); assert.equal(existsSync(join(m.desk, 'config.json')), false); assert.equal(existsSync(join(m.dir, 'gone')), false); assert.doesNotMatch(r.out, /^NEXT/m);
});
