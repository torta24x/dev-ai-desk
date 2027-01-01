// MOD-T53 [sev:high] Dev Desk T-0425: the handover module: its def and its life, and the places that its engine reads.
// Owner words (2026-12-24, verbatim): "starting everything back with a proper prompt and information"
// s1 defineModule takes the def · s2 legacy on three configs · s3 test() good and bad · s4 start, stop, start again, nothing left · s5 the part · s6 after stop an old part does no more
// s7 the engine reads the Claude folders of the config, of a Claude connector, of the page; the file wins · s8 on by the page: the engine gives its address
// s9 engine and installer name the same runs folder when the config names none, or nothing, or "~"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, readdirSync, readlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import def from '../src/modules/handover/index.mjs';
import { PARTS, defineModule } from '../src/modules/contract.mjs';
import { openFromEnv } from '../src/handover-run.mjs';
import { ROOT, cliBox } from './hnd-engine-box.mjs';
import { fakeCtx, fakeExec, leftAfter, nothingLeft, openModules } from './mod-kit.mjs';
import { sessions } from './fixtures/mod-claude-box.mjs';

const claude = { kind: 'claude', label: 'claude', byDefault: 'on', test: () => ({ ok: true }), start: () => ({ stop() {}, status: () => ({ ok: true }) }) };
// The engine is opened from the environment, as the server does it.
function env(t, set) { const was = { ...process.env }; Object.assign(process.env, set); t.after(() => { for (const k of Object.keys(set)) if (was[k] === undefined) delete process.env[k]; else process.env[k] = was[k]; }); }
const open = (b, exec = fakeExec()) => openModules({ defs: [sessions({}), claude, def], base: fakeCtx({ config: { handover: { enabled: true } }, dataDir: b.deskHome, home: b.home, exec }) });
const openFiles = (dir) => readdirSync('/proc/self/fd').filter((n) => { try { return readlinkSync(`/proc/self/fd/${n}`).startsWith(dir); } catch { return false; } });
const config = (b, change) => { const f = join(b.deskHome, 'config.json'), c = JSON.parse(readFileSync(f, 'utf8')); change(c); writeFileSync(f, JSON.stringify(c)); };
const engine = async (b, fn) => { const e = await openFromEnv({ env: b.env, exec: fakeExec([[/^systemctl/, { stdout: 'running' }]]) }); try { return await fn(e); } finally { e.end(); } };

test('MOD-T53 s1 the def is taken: it needs sessions and claude, each route passes when off', () => {
  const d = defineModule(def); assert.deepEqual([d.kind, [...d.needs].sort()], ['handover', ['claude', 'sessions']]); assert.ok(d.routes.length && d.routes.every((r) => r.off === 'pass')); assert.deepEqual(d.tabs.map((x) => x.id), ['hoTab']);
  const claims = (m, p) => d.routes.some((r) => r.method === m && r.path.test(p)); const id = 'H-20270101-101500-a1b2';
  for (const [m, p] of [['GET', '/api/handover'], ['GET', `/api/handover/${id}`], ['POST', '/api/handover/start'], ['POST', '/api/handover/dry-run'], ...['continue', 'abort', 'back-out', 'back', 'accept-all', 'close', 'session'].map((w) => ['POST', `/api/handover/${id}/${w}`])]) assert.ok(claims(m, p), `${m} ${p}`);
  assert.ok(!claims('GET', '/api/handovers'));
});
test('MOD-T53 s2 legacy: absent, off, on', () => assert.deepEqual([{}, { handover: { enabled: false } }, { handover: { enabled: true } }, { handover: { enabled: 'yes' } }].map((c) => def.legacy(c, {}).on), [false, false, true, false]));
test('MOD-T53 s3 test(): tmux and the user services', async () => {
  const ask = (...answers) => def.test({}, fakeCtx({ exec: fakeExec(answers) })), up = [/^systemctl/, { stdout: 'degraded\n', code: 1 }];
  assert.deepEqual(await ask(up), { ok: true }); for (const [re, r] of [[/tmux/, await ask([/^tmux/, { code: 127 }], up)], [/service/, await ask([/^systemctl/, { code: 1 }])]]) { assert.equal(r.ok, false); assert.match(r.why, re); assert.ok(r.fix); }
});
test('MOD-T53 s4 to s6 start, stop, start again; the part; an old part does no more', async (t) => {
  const b = cliBox(t); env(t, b.env); const m = open(b); let old;
  const left = await leftAfter(async () => {
    await m.startAll(); assert.equal(m.state('handover'), 'on', m.list().at(-1).reason); old = m.part('handover'); assert.deepEqual(Object.keys(old).sort(), [...PARTS.handover].sort()); assert.ok(old.triesFile.startsWith(b.deskHome));
    assert.deepEqual(old.handover.history(), []); assert.equal(typeof old.handover.real, 'boolean'); assert.equal((await m.disconnect('handover')).ok, true); assert.equal(m.state('handover'), 'off'); assert.throws(() => old.handover.history(), { code: 'module_off' });
    await m.connect('handover'); assert.deepEqual(m.part('handover').handover.history(), []); await m.stopAll();
  });
  assert.equal(nothingLeft(left), null);
  assert.deepEqual(openFiles(b.deskHome), [], 'the board file is let go');
});
test('MOD-T53 s7 the engine reads the Claude folders that the desk has', async (t) => {
  const b = cliBox(t), slots = async () => (await engine(b, (e) => e.choices())).slots; const mk = (name, slot) => { const d = join(b.top, name); mkdirSync(d, { mode: 0o700 }); chmodSync(d, 0o700); if (slot) writeFileSync(join(d, `${slot}.json`), '{}', { mode: 0o600 }); return d; };
  assert.deepEqual(await slots(), ['alpha', 'beta']);
  writeFileSync(join(b.deskHome, 'modules.json'), JSON.stringify({ version: 1, modules: { claude: { on: true, values: { accountsDir: mk('by-page', 'paged') } } } })); assert.deepEqual(await slots(), ['paged']);
  writeFileSync(join(b.deskHome, 'connectors.json'), JSON.stringify({ version: 1, desk: 'a'.repeat(32), connectors: [{ id: `c_${'1'.repeat(12)}`, kind: 'claude', name: 'main', configDir: mk('claude-set'), accountsDir: mk('by-connector', 'joined') }] })); assert.deepEqual(await slots(), ['joined']);
  const set = mk('by-file', 'filed'); config(b, (c) => { c.paths = { accountsDir: set }; }); assert.deepEqual(await slots(), ['filed']);
});
test('MOD-T53 s8 on by the page is on for the engine too', async (t) => {
  const b = cliBox(t); config(b, (c) => { c.handover.enabled = false; c.handover.send = c.handover.park = true; }); const page = async () => engine(b, async (e) => e.tab);
  assert.equal(await page(), null); writeFileSync(join(b.deskHome, 'modules.json'), JSON.stringify({ version: 1, modules: { handover: { on: true } } })); assert.match(await page(), /^http:/);
  config(b, (c) => { c.handover.enabled = true; }); writeFileSync(join(b.deskHome, 'modules.json'), JSON.stringify({ version: 1, modules: { handover: { on: false } } })); assert.equal(await page(), null, 'off on the page beats the file');
  writeFileSync(join(b.deskHome, 'modules.json'), 'not json'); assert.match(await page(), /^http:/, 'a broken file counts as none');
});
test('MOD-T53 s9 engine and installer: one runs folder', async (t) => {
  for (const [name, value] of [['no key', undefined], ['null', null], ['empty', ''], ['home', '~/runs-here'], ['full', null]]) {
    const b = cliBox(t); config(b, (c) => { delete c.handover.runsDir; if (value !== undefined) c.handover.runsDir = value; if (name === 'full') c.handover.runsDir = join(b.top, 'runs-there'); });
    const r = spawnSync(process.execPath, ['--no-warnings', join(ROOT, 'scripts', 'handover-holds-install.mjs')], { env: b.env, cwd: b.top, encoding: 'utf8', timeout: 60_000 }); const hold = /^hold file: (.*)\/HOLD$/m.exec(r.stdout)?.[1]; assert.ok(hold, `${name}: ${r.stderr}`);
    assert.equal(await engine(b, (e) => e.runsDir), hold, name); mkdirSync(hold, { recursive: true }); writeFileSync(join(hold, 'HOLD'), 'H-20270101-101500-a1b2\n'); assert.equal(await engine(b, (e) => e.held()), 'H-20270101-101500-a1b2', name);
  }
});
