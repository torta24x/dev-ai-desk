// OSS-T01 [sev:high] Dev Desk T-0123: the config loader (src/config.mjs) and the generic no_tmux text.
// Owner words (2026-12-13, verbatim): "I would want this also to be open sourceable. So keep things structured, organized, documented, well crafted, and more importantly, an independent repo"
// OSS-T01j [sev:low] empty DESK_HOME / DESK_CONFIG count as unset.
// (a) defaults, (b) tilde and derived paths, (c) legacy key wins, (d) wrong types name their key, (e) file order,
// (f) missing file and bad JSON codes, (g) no mutation and unknown keys kept, (h) generic no_tmux text.
// All data is fake, in temp dirs. The loader is imported inside each test so a missing file is a red test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const load = () => import('../src/config.mjs');
const HOME = '/home/user';

test('OSS-T01a empty config gets every contract default', async () => {
  const { applyDefaults } = await load();
  const c = applyDefaults({}, { home: HOME });
  assert.equal(c.title, 'Dev Desk');
  assert.equal(c.tagline, 'Tickets, agents and activity.');
  assert.deepEqual(c.flow.localMachine, { id: 'local', label: 'This machine' });
  assert.deepEqual(c.flow.modelExceptions, []);
  assert.equal(c.paths.claudeDir, '/home/user/.claude');
  assert.equal(c.paths.accountsDir, '/home/user/.claude-accounts');
  assert.equal(c.paths.chainFlowFile, '/home/user/.claude/hooks/chain-flow');
});

test('OSS-T01b tilde expands and chainFlowFile derives from a custom claudeDir', async () => {
  const { applyDefaults } = await load();
  const c = applyDefaults({ paths: { claudeDir: '~/cl', accountsDir: '~/acc' } }, { home: HOME });
  assert.equal(c.paths.claudeDir, '/home/user/cl');
  assert.equal(c.paths.accountsDir, '/home/user/acc');
  assert.equal(c.paths.chainFlowFile, '/home/user/cl/hooks/chain-flow');
  assert.equal(applyDefaults({ paths: { chainFlowFile: '~/x/cf' } }, { home: HOME }).paths.chainFlowFile, '/home/user/x/cf');
});

test('OSS-T01c a set legacy chainFlowFile wins over paths.chainFlowFile', async () => {
  const { applyDefaults } = await load();
  const c = applyDefaults({ chainFlowFile: '/srv/legacy', paths: { chainFlowFile: '/srv/new' } }, { home: HOME });
  assert.equal(c.paths.chainFlowFile, '/srv/legacy');
  assert.equal(c.chainFlowFile, '/srv/legacy');
});

test('OSS-T01d each wrong type names its key', async () => {
  const { applyDefaults, validateConfig } = await load();
  const bad = {
    title: [{ title: 5 }, 'title'],
    tagline: [{ tagline: 5 }, 'tagline'],
    'flow.localMachine': [{ flow: { localMachine: 'x' } }, 'flow.localMachine'],
    'flow.localMachine.id': [{ flow: { localMachine: { id: 'Bad Id', label: 'L' } } }, 'flow.localMachine.id'],
    'flow.localMachine.label': [{ flow: { localMachine: { id: 'ok', label: 7 } } }, 'flow.localMachine.label'],
    'flow.modelExceptions': [{ flow: { modelExceptions: 'x' } }, 'flow.modelExceptions'],
    'flow.modelExceptions.flow': [{ flow: { modelExceptions: [{ flow: 'fast', role: 'build', tickets: [], models: [] }] } }, 'flow.modelExceptions'],
    'flow.modelExceptions.tickets': [{ flow: { modelExceptions: [{ flow: 'medium', role: 'build', tickets: 'T-1', models: [] }] } }, 'flow.modelExceptions'],
    'paths.claudeDir': [{ paths: { claudeDir: 5 } }, 'paths.claudeDir'],
    'paths.accountsDir': [{ paths: { accountsDir: 5 } }, 'paths.accountsDir'],
    'paths.chainFlowFile': [{ paths: { chainFlowFile: 5 } }, 'paths.chainFlowFile'],
    port: [{ port: 70000 }, 'port'],
    port2: [{ port: 'abc' }, 'port'],
  };
  for (const [name, [raw, key]] of Object.entries(bad)) {
    assert.throws(() => validateConfig(applyDefaults(raw, { home: HOME })), (e) => e.code === 'bad_config' && e.message.includes(`config key ${key}`), name);
  }
  assert.equal(validateConfig(applyDefaults({ port: 4780 }, { home: HOME })).port, 4780);
  assert.throws(() => validateConfig(applyDefaults({ flow: { localMachine: { id: 'Bad', label: 'x' } } }, { home: HOME })),
    /config key flow\.localMachine\.id must match a-z, 0-9, dash \(1-40\)/);
});

const folder = () => mkdtempSync(join(tmpdir(), 'oss-cfg-'));
const put = (dir, obj) => { mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'config.json'), JSON.stringify(obj)); return join(dir, 'config.json'); };

test('OSS-T01e file resolution: DESK_CONFIG, then DESK_HOME, then root', async () => {
  const { loadConfig } = await load();
  const root = folder(); const hm = folder(); const other = folder();
  const fRoot = put(root, { title: 'root' }); const fHome = put(hm, { title: 'home' });
  const fEnv = join(other, 'x.json'); writeFileSync(fEnv, JSON.stringify({ title: 'env' }));
  const a = await loadConfig({ env: { DESK_CONFIG: fEnv, DESK_HOME: hm }, root, home: HOME });
  assert.deepEqual([a.config.title, a.file], ['env', fEnv]);
  const b = await loadConfig({ env: { DESK_HOME: hm }, root, home: HOME });
  assert.deepEqual([b.config.title, b.file], ['home', fHome]);
  const c = await loadConfig({ env: {}, root, home: HOME });
  assert.deepEqual([c.config.title, c.file], ['root', fRoot]);
  assert.equal(c.config.paths.claudeDir, '/home/user/.claude');
});

test('OSS-T01f missing file and bad JSON have their own codes', async () => {
  const { loadConfig } = await load();
  const root = folder();
  await assert.rejects(loadConfig({ env: {}, root, home: HOME }),
    (e) => e.code === 'no_config' && e.message === `no config at ${join(root, 'config.json')}: copy config.example.json to config.json`);
  writeFileSync(join(root, 'config.json'), '{ nope');
  await assert.rejects(loadConfig({ env: {}, root, home: HOME }), (e) => e.code === 'bad_json' && e.message.includes(join(root, 'config.json')));
  put(root, { port: 0 });
  await assert.rejects(loadConfig({ env: {}, root, home: HOME }), (e) => e.code === 'bad_config');
});

test('OSS-T01g the raw object is not mutated and unknown keys are kept', async () => {
  const { applyDefaults } = await load();
  const raw = { custom: { a: 1 }, paths: { claudeDir: '~/c' }, flow: { refreshMs: 5 } };
  const snap = JSON.stringify(raw);
  const c = applyDefaults(raw, { home: HOME });
  assert.equal(JSON.stringify(raw), snap);
  assert.deepEqual(c.custom, { a: 1 });
  assert.equal(c.flow.refreshMs, 5);
  assert.notEqual(c, raw);
});

test('OSS-T01h the no_tmux fix text names no private wrapper', async () => {
  const ACC = await import('../src/accounts.mjs');
  assert.equal(ACC.FIX.no_tmux(), 'Start sessions inside tmux, then try again.');
});

test('OSS-T01i a non-object file and a missing root give clear errors', async () => {
  const { loadConfig } = await load();
  for (const body of ['5', '"x"', '[1]', 'null']) {
    const root = folder();
    writeFileSync(join(root, 'config.json'), body);
    await assert.rejects(loadConfig({ env: {}, root, home: HOME }), (e) => e.code === 'bad_config' && e.message.includes(join(root, 'config.json')), body);
  }
  const hm = folder();
  put(hm, { port: 4780 });
  const ok = await loadConfig({ env: { DESK_HOME: hm }, home: HOME });
  assert.equal(ok.config.port, 4780);
  const here = process.cwd();
  process.chdir(folder());
  try { await assert.rejects(loadConfig({ env: {}, home: HOME }), (e) => e.code === 'no_config' && !(e instanceof TypeError)); } finally { process.chdir(here); }
});

test('OSS-T01j empty DESK_HOME and DESK_CONFIG count as unset', async () => {
  const { loadConfig } = await load();
  const root = folder();
  put(root, { port: 4791 });
  const here = process.cwd();
  process.chdir(folder());
  try {
    const a = await loadConfig({ env: { DESK_HOME: '' }, root, home: HOME });
    assert.equal(a.config.port, 4791);
    const b = await loadConfig({ env: { DESK_HOME: '', DESK_CONFIG: '' }, root, home: HOME });
    assert.equal(b.config.port, 4791);
  } finally { process.chdir(here); }
});
