// MOD-T11 [sev:critical] Dev Desk T-0425: a choice of the page outlives a restart and a kill at any moment of its writing.
// Owner words (2027-01-01, verbatim): "connect and disconnect on the page".
// s1 on, off and the values are there after a restart; the file is 0600, holds no secret, and keeps fresh
// s2 the desk is killed before each step of the writing: the file is the old one or the new one, never half, and the next start reads it
// s3 a file that cannot be used: the desk starts as its config says, one line, and the next change sets it aside
// s4 no room on the disk: nothing is changed, and the page hears it
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openModules } from '../src/modules/registry.mjs';
import { openModuleStore } from '../src/modules/store.mjs';
import { ROOT } from './fixtures/connectors-desk.mjs';
import { mk } from './fixtures/modules-desk.mjs';

const folder = () => mkdtempSync(join(tmpdir(), 'mod-t11-')), FILE = 'modules.json', defs = () => [mk('docs', { legacy: () => ({ on: true }), fields: [{ key: 'root', label: 'Folder', type: 'text' }] }), mk('ci')];
test('MOD-T11 s1 a restart', async () => {
  const dir = folder(), open = async () => { const m = openModules({ defs: defs(), dataDir: dir }); await m.startAll(); return m; }; let m = await open(); assert.equal(m.state('docs'), 'on'); assert.deepEqual(readdirSync(dir), []);
  await m.disconnect('docs'); await m.connect('ci'); m = await open(); assert.deepEqual([m.state('docs'), m.state('ci')], ['off', 'on']); assert.equal(statSync(join(dir, FILE)).mode & 0o777, 0o600);
  await m.connect('docs', { values: { root: 'here' } }); m = await open(); assert.equal(m.state('docs'), 'on'); assert.deepEqual(JSON.parse(readFileSync(join(dir, FILE), 'utf8')), { version: 1, modules: { docs: { on: true, values: { root: 'here' } }, ci: { on: true } } });
  const f = folder(); writeFileSync(join(f, FILE), JSON.stringify({ version: 1, fresh: true, modules: {} })); const s = openModuleStore({ dataDir: f }); s.set({ ci: { on: true } }); assert.equal(openModuleStore({ dataDir: f }).fresh, true);
});
test('MOD-T11 s2 a kill before each step', () => {
  const at = (f) => JSON.stringify(pathToFileURL(join(ROOT, f)).href), old = JSON.stringify({ version: 1, modules: { docs: { on: true } } }), ends = new Set(); let n = 1;
  for (; n < 40; n++) {
    const dir = folder(); writeFileSync(join(dir, FILE), old, { mode: 0o600 });
    // every call of node:fs that the writing makes is counted; before the n-th one the process is killed
    const r = spawnSync(process.execPath, ['--no-warnings', '--input-type=module', '-e', `import { createRequire, syncBuiltinESMExports } from 'node:module'; const fs = createRequire(${at('package.json')})('node:fs');
      const { openModuleStore } = await import(${at('src/modules/store.mjs')}); const s = openModuleStore({ dataDir: ${JSON.stringify(dir)} }); let n = 0;
      for (const k of ['openSync', 'writeFileSync', 'fsyncSync', 'closeSync', 'renameSync', 'rmSync', 'mkdirSync', 'copyFileSync']) { const was = fs[k]; fs[k] = (...a) => { if (++n === ${n}) process.kill(process.pid, 'SIGKILL'); return was(...a); }; } syncBuiltinESMExports();
      s.set({ docs: { on: false } });`], { encoding: 'utf8' });
    const on = openModuleStore({ dataDir: dir, log: (x) => assert.fail(x) }).on('docs'); ends.add(on); if (r.signal !== 'SIGKILL') { assert.equal(r.status, 0, r.stderr); assert.equal(on, false); break; }
  }
  assert.ok(n > 5 && n < 40, `${n} steps`); assert.deepEqual([...ends].sort(), [false, true], 'killed early = the old choice, late = the new one');
});
test('MOD-T11 s3 a broken file', async () => {
  for (const text of ['{ "version": 1, "mod', '[]', '{"version":9,"modules":{}}', '{"version":1,"modules":[]}']) {
    const dir = folder(), lines = []; writeFileSync(join(dir, FILE), text); const m = openModules({ defs: defs(), dataDir: dir, base: { log: (x) => lines.push(x) } }); await m.startAll(); assert.equal(m.state('docs'), 'on', text); assert.equal(lines.length, 1); assert.match(lines[0], /modules\.json cannot be used/);
    assert.equal((await m.disconnect('docs')).ok, true); assert.equal(readdirSync(dir).filter((f) => f.startsWith(`${FILE}.bad-`)).length, 1); assert.equal(openModuleStore({ dataDir: dir }).on('docs'), false);
  }
  const dir = folder(); writeFileSync(join(dir, FILE), JSON.stringify({ version: 1, modules: { zz: { on: true }, docs: { on: 'yes' }, ci: 5 } })); const s = openModuleStore({ dataDir: dir }); assert.deepEqual([s.on('zz'), s.on('docs'), s.on('ci')], [undefined, undefined, undefined]);
});
test('MOD-T11 s4 what is not saved does not count', { skip: process.getuid?.() === 0 ? 'the user may write everywhere' : false }, async (t) => {
  const dir = folder(), m = openModules({ defs: defs(), dataDir: dir }); await m.startAll(); chmodSync(dir, 0o500); t.after(() => chmodSync(dir, 0o700)); await assert.rejects(m.disconnect('docs'), (e) => e.code === 'not_saved'); assert.equal(m.state('docs'), 'on'); assert.equal(existsSync(join(dir, FILE)), false);
  chmodSync(dir, 0o700); assert.equal((await m.disconnect('docs')).ok, true, 'the lock is free again');
});
test('MOD-T11 s5 a file that was broken does not say "not new" after the next change', async () => {
  const dir = folder(); writeFileSync(join(dir, FILE), '{"version":1,"fresh":true,"modules":{}'); let s = openModuleStore({ dataDir: dir, log: () => {} }); assert.equal(s.fresh, undefined); s.set({ docs: { on: false } }); s.set({ ci: { on: true } });
  s = openModuleStore({ dataDir: dir, log: (x) => assert.fail(x) }); assert.equal(s.fresh, undefined, 'the public address stays shut without a sign-in'); assert.equal(s.on('docs'), false); assert.equal(JSON.parse(readFileSync(join(dir, FILE), 'utf8')).unsure, true);
  const { default: pub } = await import('../src/modules/public/index.mjs'); await assert.rejects(pub.start({ config: { public: { port: 9 } }, fresh: undefined, values: {} }), (e) => /sign-in/.test(e.fix) && /modules\.json/.test(e.fix)); await assert.rejects(pub.start({ config: { public: { port: 9 } }, fresh: true, values: {} }), (e) => !/modules\.json/.test(e.fix));
});
