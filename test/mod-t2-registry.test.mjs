// MOD-T2 [sev:critical] Dev Desk T-0425: the registry of the modules: its states, its locks, its limits, and what it writes.
// Owner words (2027-01-01, verbatim): "as of now the dev desk is ... in hard way connected to our Q server, our Mac, our login IDs. So I want dev desk
// in the future to be improved in such a way that anyone can start using it".
// s1 off, starting, on, failed; a start that fails or never ends is failed with a reason, and nothing of it is left
// s2 the order of a stop: closed first, timers, onStop (last first), stop, children; a late start that comes back after its limit is stopped
// s3 two people press at once: one start, and a disconnect in the middle of a start waits for it
// s4 the hold: with a run that holds the accounts nothing changes, and nothing is written
// s5 a def that names a core file as its data is refused; delete data works only while off and stays in the data folder
// s6 values: config.json wins over the page, the page over the fallback; a wrong value and a value like a secret are refused
// s8 what the core reads from config.json only (public, sign-in) takes no value of the page, and says so
// s7 a module that is live false keeps the choice and changes nothing now
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openModules } from '../src/modules/registry.mjs';
import { LIMITS } from '../src/modules/contract.mjs';
import { leftAfter, nothingLeft } from './mod-kit.mjs';

const mk = (kind, more = {}) => ({ kind, label: kind, test: async () => ({ ok: true }), start: () => ({ stop() {}, status: () => ({ ok: true }) }), ...more });
const row = (m, kind) => m.list().find((r) => r.kind === kind);
const gate = () => { let go; const p = new Promise((r) => { go = r; }); return { p, go }; };
const folder = () => mkdtempSync(join(tmpdir(), 'mod-t2-'));
const until = async (ok, what) => { for (const end = Date.now() + 15_000; !ok();) { assert.ok(Date.now() < end, what); await new Promise((r) => setTimeout(r, 10)); } };

test('MOD-T2 s1 the four states, and a start that fails leaves nothing', async () => {
  const hold = gate(); let m;
  const left = await leftAfter(async () => {
    m = openModules({ defs: [mk('docs', { start: async (ctx) => { ctx.every('scan', 1000, () => {}); await hold.p; return { stop() {}, status: () => ({ ok: true, note: 'fine' }) }; } }),
      mk('ci', { start: (ctx) => { ctx.every('read', 1000, () => {}); throw new Error('gh is not there\n at a stack'); } })] });
    assert.equal(m.state('docs'), 'off'); const p = m.connect('docs'); await until(() => m.state('docs') === 'starting', 'it starts'); assert.equal(m.part('docs'), null);
    hold.go(); assert.deepEqual(await p, { ok: true, state: 'on', again: [] }); assert.deepEqual(row(m, 'docs').status, { ok: true, note: 'fine' });
    assert.deepEqual(await m.connect('ci'), { ok: false, code: 'start_failed', reason: 'gh is not there' }); assert.equal(m.state('ci'), 'failed'); assert.equal(row(m, 'ci').reason, 'gh is not there');
    assert.deepEqual(await m.disconnect('docs'), { ok: true, stopped: ['docs'], again: [] }); assert.equal(m.state('docs'), 'off');
    assert.deepEqual(await m.connect('claude'), { ok: false, code: 'unknown_kind' });
  });
  assert.equal(nothingLeft(left), null);
});
test('MOD-T2 s1 a start and a stop have a limit, and a start that comes back late is stopped', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let stops = 0; const hold = gate(), m = openModules({ defs: [mk('docs', { start: async () => { await hold.p; return { stop: () => { stops++; }, status: () => ({ ok: true }) }; } }), mk('ci', { start: () => ({ stop: () => new Promise(() => {}), status: () => ({ ok: true }) }) })] });
  const turn = () => new Promise((r) => setImmediate(r));
  const p = m.connect('docs'); while (m.state('docs') !== 'starting') await turn(); await turn(); t.mock.timers.tick(LIMITS.startMs + 1);
  const r = await p; assert.equal(r.code, 'start_failed'); assert.match(r.reason, /too long/); assert.equal(m.state('docs'), 'failed');
  hold.go(); for (let i = 0; i < 20 && !stops; i++) await turn(); assert.equal(stops, 1, 'the late one is stopped'); assert.equal(m.state('docs'), 'failed');
  await m.connect('ci'); const q = m.disconnect('ci'); for (let i = 0; i < 20; i++) await turn(); assert.notEqual(m.state('ci'), 'on', 'closed to requests first'); t.mock.timers.tick(LIMITS.stopMs + 1); await q;
  assert.equal(m.state('ci'), 'failed'); assert.match(row(m, 'ci').reason, /did not stop clean/);
});
test('MOD-T2 s2 the order of a stop, and a child or a timer after the end', async () => {
  const log = []; let kept, m;
  const left = await leftAfter(async () => {
    m = openModules({ defs: [mk('chat', { start: (ctx) => { kept = ctx; ctx.every('deliver', 1000, () => {}); ctx.onStop(() => log.push('first')); ctx.onStop(() => { log.push(`second ${m.state('chat')}`); throw new Error('x'); }); ctx.child({ kill: () => log.push('kill') });
      return { stop: () => { log.push('stop'); }, status: () => ({ ok: true }) }; } })] });
    await m.connect('chat'); await m.disconnect('chat');
    kept.every('again', 1000, () => {}); kept.child({ kill: () => log.push('late kill') });
  });
  assert.deepEqual(log, ['second off', 'first', 'stop', 'kill', 'late kill']); assert.equal(nothingLeft(left), null); assert.match(row(m, 'chat').reason, /did not stop clean: x/);
});
test('MOD-T2 s3 two at once: one start; a disconnect waits for the start; kinds that do not touch do not wait', async () => {
  const hold = gate(); let starts = 0;
  const m = openModules({ defs: [mk('docs', { start: async () => { starts++; await hold.p; return { stop() {}, status: () => ({ ok: true }) }; } }), mk('ci')] });
  const a = m.connect('docs'); await until(() => starts === 1, 'started'); const b = m.connect('docs'), c = m.disconnect('docs');
  assert.deepEqual(await m.connect('ci'), { ok: true, state: 'on', again: [] }); assert.equal(m.state('docs'), 'starting', 'ci did not wait for docs');
  hold.go(); assert.equal((await a).ok, true); assert.equal((await b).ok, true); assert.equal((await c).ok, true); assert.equal(starts, 1); assert.equal(m.state('docs'), 'off');
  const two = await Promise.all([m.connect('docs'), m.connect('docs')]); assert.ok(two.every((r) => r.ok)); assert.equal(starts, 2);
});
test('MOD-T2 s4 a run that holds the accounts stops every change, and no file is made', async () => {
  const dir = folder(); let held = 'H-1'; const m = openModules({ defs: [mk('docs'), mk('public', { live: false })], base: { held: () => held }, dataDir: dir });
  for (const kind of ['docs', 'public']) { assert.deepEqual(await m.connect(kind), { ok: false, code: 'held' }); assert.deepEqual(await m.disconnect(kind), { ok: false, code: 'held' }); }
  assert.equal(existsSync(join(dir, 'modules.json')), false); held = null; assert.equal((await m.connect('docs')).ok, true); assert.ok(existsSync(join(dir, 'modules.json')));
  const broken = openModules({ defs: [mk('docs')], base: { held: () => { throw new Error('x'); } } }); assert.equal((await broken.connect('docs')).code, 'held', 'not known = held');
});
test('MOD-T2 s5 data names', async () => {
  for (const name of ['desk.sqlite', 'desk.sqlite-wal', './desk.sqlite', 'passcodes.json', 'config.json', 'modules.json', 'module-secrets.json', 'connectors.json', 'x/../modules.json', '.', 'DESK.sqlite', 'agent-tokens.json'])
    assert.throws(() => openModules({ defs: [mk('docs', { data: [name] })] }), /bad_path|core_file/, name);
  const dir = folder(), out = folder(); mkdirSync(join(dir, 'docs-cache')); writeFileSync(join(dir, 'docs-cache', 'a'), 'x'); writeFileSync(join(out, 'keep'), 'x'); symlinkSync(out, join(dir, 'link'));
  const m = openModules({ defs: [mk('docs', { data: ['docs-cache', 'not-there', 'link/keep'] })], dataDir: dir });
  await m.connect('docs'); assert.equal((await m.deleteData('docs')).code, 'not_off'); assert.ok(existsSync(join(dir, 'docs-cache')));
  await m.disconnect('docs'); assert.deepEqual(await m.deleteData('docs'), { ok: true, removed: ['docs-cache'] }); assert.equal(existsSync(join(dir, 'docs-cache')), false); assert.ok(existsSync(join(out, 'keep')), 'nothing outside goes');
});
test('MOD-T2 s6 values: the file, the page, the fallback; what is refused', async () => {
  let seen = null; const fields = [{ key: 'root', label: 'Folder', type: 'path', configKey: 'docs.root' }, { key: 'every', label: 'Every', type: 'number', fallback: 5 }, { key: 'mode', label: 'Mode', type: 'choice', options: ['a', 'b'] }];
  const def = mk('docs', { fields, legacy: (c) => ({ on: false, values: { root: c.docs?.root } }), start: (ctx) => { seen = ctx.values; return { stop() {}, status: () => ({ ok: true }) }; } });
  const dir = folder(), m = openModules({ defs: [def], base: { config: {} }, dataDir: dir });
  assert.equal((await m.connect('docs', { values: { root: 'not a path' } })).code, 'bad_request'); assert.equal((await m.connect('docs', { values: { nope: 1 } })).code, 'bad_request'); assert.equal((await m.connect('docs', { values: { mode: 'c' } })).code, 'bad_request');
  assert.equal((await m.connect('docs', { values: { root: `/x/${'gh'}${'p_'}${'A1b2'.repeat(8)}` } })).code, 'secret_here'); assert.equal(existsSync(join(dir, 'modules.json')), false);
  assert.equal((await m.connect('docs', { values: { root: '/page', mode: 'b' } })).ok, true); assert.deepEqual(seen, { every: 5, root: '/page', mode: 'b' });
  const was = Object.fromEntries(row(m, 'docs').fields.map((f) => [f.key, [f.value, f.from]])); assert.deepEqual(was, { root: ['/page', 'page'], every: [5, 'fallback'], mode: ['b', 'page'] });
  assert.equal((await m.connect('docs', { values: { root: '/other' } })).ok, true); assert.equal(seen.root, '/other', 'new values on a module that is on: it starts again');
  const n = openModules({ defs: [def], base: { config: { docs: { root: '/file' } } }, dataDir: dir }); await n.startAll(); assert.equal(seen.root, '/file'); assert.equal(row(n, 'docs').fields[0].from, 'config.json'); assert.equal(row(n, 'docs').fields[0].configKey, 'docs.root');
});
test('MOD-T2 s7 live false and the seed: the choice is kept, nothing changes now', async () => {
  const dir = folder(); let starts = 0; const defs = () => [mk('public', { live: false, legacy: () => ({ on: true }), start: () => { starts++; return { stop() {}, status: () => ({ ok: true }) }; } }), mk('ci', { legacy: () => ({ on: true }) })];
  const m = openModules({ defs: defs(), dataDir: dir, onSeed: ['ci'] }); await m.startAll(); assert.equal(row(m, 'ci').onSeed, true); assert.equal(row(m, 'ci').live, false); assert.equal(row(m, 'public').onSeed, false);
  assert.equal((await m.disconnect('public')).ok, true); assert.equal((await m.disconnect('ci')).ok, true); assert.equal(m.state('public'), 'on'); assert.equal(m.state('ci'), 'on');
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'modules.json'), 'utf8')).modules, { public: { on: false }, ci: { on: false } });
  const n = openModules({ defs: defs(), dataDir: dir }); await n.startAll(); assert.equal(n.state('public'), 'off'); assert.equal(n.state('ci'), 'off'); assert.equal(starts, 1);
  const fixed = openModules({ defs: [mk('signin', { fixed: true })] }); await fixed.startAll(); assert.deepEqual(await fixed.disconnect('signin'), { ok: false, code: 'fixed' });
});
test('MOD-T2 s8 a value that only config.json can give', async () => {
  const def = (kind, more) => mk(kind, { fields: [{ key: 'port', label: 'Port', type: 'port', fallback: 8, configKey: `${kind}.port` }], legacy: (c) => ({ on: false, values: { port: c[kind]?.port } }), ...more }); const dir = folder();
  writeFileSync(join(dir, 'modules.json'), JSON.stringify({ version: 1, modules: { public: { values: { port: 9 } } } })); const m = openModules({ defs: [def('public', { live: false }), def('signin', { fixed: true }), def('docs')], dataDir: dir, base: { config: { signin: { port: 7 } } } });
  for (const kind of ['public', 'signin']) { const r = await m.connect(kind, { values: { port: 99 } }); assert.deepEqual([r.ok, r.code], [false, 'bad_request']); assert.match(r.reason, new RegExp(`${kind}\\.port in config\\.json`)); } assert.equal((await m.connect('docs', { values: { port: 99 } })).ok, true);
  assert.deepEqual(m.list().map((r) => [r.kind, r.fields[0].value, r.fields[0].from]), [['public', 8, 'config.json'], ['signin', 7, 'config.json'], ['docs', 99, 'page']]);
});
