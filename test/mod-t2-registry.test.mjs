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
test('MOD-T2 s7 live false: the choice is kept, nothing changes now', async () => {
  const dir = folder(); let starts = 0; const defs = () => [mk('public', { live: false, legacy: () => ({ on: true }), start: () => { starts++; return { stop() {}, status: () => ({ ok: true }) }; } }), mk('ci', { legacy: () => ({ on: true }) })];
  const m = openModules({ defs: defs(), dataDir: dir}); await m.startAll(); assert.equal(row(m, 'ci').live, true); assert.equal(row(m, 'public').live, false);
  assert.equal((await m.disconnect('public')).ok, true); assert.equal((await m.disconnect('ci')).ok, true); assert.equal(m.state('public'), 'on'); assert.equal(m.state('ci'), 'off');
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

// Rework 2 (review of the joined head)
const slow = (kind, more = {}) => { const s = { live: 0, most: 0, hold: gate() }; s.def = mk(kind, { ...more, start: () => { s.live++; s.most = Math.max(s.most, s.live); return { stop: async () => { await s.hold.p; s.live--; }, status: () => ({ ok: true }) }; } }); return s; };
const turn = () => new Promise((r) => setImmediate(r)), past = async (t, p) => { let done = false; p.then(() => { done = true; }, () => { done = true; }); for (let i = 0; i < 400 && !done; i++) { await turn(); t.mock.timers.tick(LIMITS.stopMs + 1); } return p; };
test('MOD-T2 s9 a stop that hangs: never two copies, and the mark stays until the old run has ended', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const s = slow('sessions', { uses: ['repos'] }), m = openModules({ defs: [mk('repos'), s.def], want: { repos: true, sessions: true } }); await m.startAll();
  await past(t, m.disconnect('repos')); assert.equal(s.live, 1); assert.equal(s.most, 1, 'the user is not started beside its old run'); assert.equal(m.state('sessions'), 'failed'); assert.match(row(m, 'sessions').reason, /did not stop clean/);
  const no = await m.connect('sessions'); assert.deepEqual(no, { ok: false, code: 'not_off', reason: 'its old run still ends' }); assert.equal(s.live, 1);
  s.hold.go(); for (let i = 0; i < 20 && s.live; i++) await turn(); await turn(); assert.equal(m.state('sessions'), 'failed'); assert.equal(row(m, 'sessions').fix, 'connect it again'); assert.equal((await m.connect('sessions')).ok, true); assert.equal(s.live, 1);
});
test('MOD-T2 s9 disconnect, disconnect, connect', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const s = slow('chat'), m = openModules({ defs: [s.def] }); await m.connect('chat'); await past(t, m.disconnect('chat')); await past(t, m.disconnect('chat')); assert.match(row(m, 'chat').reason, /did not stop clean/, 'a second Disconnect does not wipe the mark');
  assert.equal((await m.connect('chat')).code, 'not_off'); assert.equal((await m.deleteData('chat')).code, 'not_off'); assert.equal(s.live, 1); s.hold.go(); for (let i = 0; i < 20 && m.state('chat') !== 'off'; i++) await turn(); assert.equal(m.state('chat'), 'off', 'its end makes it off'); assert.equal((await m.connect('chat')).ok, true); assert.equal(s.most, 1);
});
test('MOD-T2 s9 a start that still runs after its limit: no second one beside it', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); let starts = 0; const hold = gate(), m = openModules({ defs: [mk('docs', { start: async () => { starts++; await hold.p; return { stop() {}, status: () => ({ ok: true }) }; } })] });
  const p = m.connect('docs'); while (!starts) await turn(); t.mock.timers.tick(LIMITS.startMs + 1); await p; assert.equal((await m.connect('docs')).code, 'not_off'); assert.equal(starts, 1); hold.go(); for (let i = 0; i < 20; i++) await turn(); assert.equal((await m.connect('docs')).ok, true); assert.equal(starts, 2);
});
test('MOD-T2 s10 work that must not be cut: each act that would stop it is refused; renew waits', async (t) => {
  let word = null; const log = []; const claude = mk('claude', { uses: ['sessions'], secrets: [{ key: 'k', label: 'K' }], start: () => { log.push('+claude'); return { stop: () => { log.push('-claude'); }, status: () => ({ ok: true }), busy: () => word }; } });
  const m = openModules({ defs: [mk('repos'), mk('sessions', { uses: ['repos'] }), claude, mk('docs')], want: { repos: true, sessions: true, claude: true } }); await m.startAll(); t.after(() => m.stopAll()); word = 'a sign-in waits for its code'; const no = { ok: false, code: 'busy', reason: word }; log.length = 0;
  for (const act of [() => m.disconnect('claude'), () => m.disconnect('sessions'), () => m.disconnect('repos'), () => m.setSecret('claude', 'k', 'made up')]) assert.deepEqual(await act(), no); assert.equal((await m.connect('docs')).ok, true, 'one apart goes'); assert.deepEqual(m.list().map((r) => r.state), ['on', 'on', 'on', 'on']);
  assert.deepEqual(await m.renew('repos'), []); assert.deepEqual(log, []); word = null; await until(() => log.length === 2, 'the renew runs when it is over'); assert.deepEqual(log, ['-claude', '+claude']);
});
test('MOD-T2 s11 under a run the handover alone may be connected', async () => {
  let held = null, bad = true; const starts = []; const on = (kind, more) => mk(kind, { legacy: () => ({ on: true }), start: () => { starts.push(kind); if (kind === 'handover' && bad) throw new Error('database is locked'); return { stop() { starts.push(`-${kind}`); }, status: () => ({ ok: true }) }; }, ...more });
  const m = openModules({ defs: [on('sessions'), on('claude', { uses: ['sessions'] }), on('handover', { needs: ['sessions', 'claude'] })], base: { held: () => held } }); await m.startAll(); held = 'H-1'; bad = false; starts.length = 0;
  assert.equal((await m.connect('handover')).ok, true); assert.deepEqual(starts, ['handover'], 'nobody else is touched'); assert.equal((await m.disconnect('handover')).code, 'held'); assert.equal((await m.connect('handover')).code, 'held', 'it is on already');
  const off = openModules({ defs: [on('sessions', { legacy: () => ({ on: false }) }), on('claude'), on('handover', { needs: ['sessions', 'claude'] })], base: { held: () => 'H-1' } }); await off.startAll(); assert.equal((await off.connect('handover')).code, 'held', 'not while a need is off');
});
test('MOD-T2 s12 one Claude folder for all: a folder kept on the page reaches every module, and they start again', async () => {
  const seen = []; const look = (kind, more) => mk(kind, { ...more, start: (ctx) => { seen.push(`${kind} ${ctx.site.projectsDir}`); return { stop() {}, status: () => ({ ok: true }) }; } }), site = { claudeDir: '/h/one', accountsDir: '/h/acc', projectsDir: '/h/one/projects', sessionsDir: '/h/one/sessions', credentialsFile: '/h/one/.credentials.json', timeZone: 'UTC' };
  const fields = [{ key: 'claudeDir', label: 'Folder', type: 'path', configKey: 'paths.claudeDir' }, { key: 'accountsDir', label: 'Accounts', type: 'path', configKey: 'paths.accountsDir' }], dir = folder(), legacy = (c) => ({ on: true, values: { claudeDir: c.paths?.claudeDir } });
  const open = (config = {}) => openModules({ defs: [look('sessions'), look('claude', { fields, uses: ['sessions'], legacy }), look('chat', { needs: ['sessions'] }), look('docs')], dataDir: dir, base: { config, home: '/h', site }, want: {} });
  const m = open(); for (const k of ['sessions', 'claude', 'chat', 'docs']) await m.connect(k); seen.length = 0; const r = await m.connect('claude', { values: { claudeDir: '~/two' } }); assert.equal(r.ok, true); assert.deepEqual(seen.sort(), ['chat /h/two/projects', 'claude /h/two/projects', 'sessions /h/two/projects'], 'docs does not read it');
  seen.length = 0; await open().startAll(); assert.ok(seen.includes('sessions /h/two/projects'), 'after a start too'); seen.length = 0; await open({ paths: { claudeDir: '/h/one' } }).startAll(); assert.ok(seen.includes('sessions /h/one/projects'), 'the file wins');
});
