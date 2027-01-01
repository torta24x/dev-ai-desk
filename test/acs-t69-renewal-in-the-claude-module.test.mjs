// ACS-T69 [sev:critical] Dev Desk T-0431 part B with T-0425: the renewal of a saved sign-in lives in the Claude module.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 start and stop leave no timer and no wait, with the renewal on and with a mark there. §2 a Disconnect during a renewal is refused as busy; a stop of the desk leaves the program, and the next start files what it left. §3 Delete data never touches .renew.
// §4 the page may switch it on and set hours and days, never the program or a file; the file wins; the engine of a handover hears the page too. §5 a stop during the question files nothing as unverified. §6 a bad value fails the module in words.
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import claude from '../src/modules/claude/index.mjs';
import { renewConfig, renewOf } from '../src/accounts-renew.mjs';
import { json, tokenIn } from './helpers/accounts-two-box.mjs';
import { ANTHROPIC, FAKE, aliveOf, hanging, renewBox, until } from './helpers/renew-box.mjs';
import { leftAfter, nothingLeft, openModules } from './mod-kit.mjs';
import { command, sessions, system, world } from './fixtures/mod-claude-box.mjs';

// The made-up accounts of renewBox under the module. profile: Anthropic is the stand-in on this machine.
async function box(t, renew = {}) {
  const e = await renewBox(t), base = world(); for (const f of readdirSync(e.slots)) copyFileSync(join(e.slots, f), join(base.site.accountsDir, f)); copyFileSync(e.live, base.site.credentialsFile); const ago = new Date(Date.now() - 7_200_000); utimesSync(join(base.site.accountsDir, '.current'), ago, ago);
  base.config = { loginCommand: command(base.root), accounts: { only: ['a', 'b'], renew: { command: [process.execPath, FAKE, '--plan', e.planFile], ...renew } } }; const real = globalThis.fetch; globalThis.fetch = (u, o) => real(String(u).startsWith(ANTHROPIC) ? e.profile.url : u, o); t.after(() => { globalThis.fetch = real; });
  e.options.slotsDir = base.site.accountsDir; e.options.liveFile = base.site.credentialsFile; const dir = join(base.site.accountsDir, '.renew'); return { e, base, dir, slot: join(base.site.accountsDir, 'b.json'), mark: join(dir, 'b.mark'), open: (o = {}) => openModules({ defs: [sessions({}), system({}), claude], base, want: { sessions: true, system: true, claude: true }, ...o }) };
}

test('ACS-T69 §1 on, started and stopped: nothing is left, and the same with a renewal that runs', async (t) => {
  const b = await box(t, { enabled: true }); const m = b.open(); assert.equal(nothingLeft(await leftAfter(async () => { await m.startAll(); assert.equal(m.state('claude'), 'on', m.list().at(-1).reason); assert.equal(m.part('claude').accounts.list().find((r) => r.name === 'b').renew.state, 'ready'); await m.stopAll(); })), null);
  await hanging(b.e, b.e.renewer()); assert.ok(existsSync(b.mark)); assert.equal(nothingLeft(await leftAfter(async () => { await m.startAll(); const from = Date.now(); await m.stopAll(); assert.ok(Date.now() - from < 4000, 'the stop does not wait for the program'); })), null); assert.equal(b.e.programs().length, 1, 'the program lives'); assert.ok(existsSync(b.mark));
});
test('ACS-T69 §2 a Disconnect is refused while it runs; the next start files what was left, also when off', async (t) => {
  const b = await box(t); await hanging(b.e, b.e.renewer(), 'b', { renewFirst: true }); const m = b.open(); await m.startAll(); t.after(() => m.stopAll()); for (const kind of ['claude', 'sessions']) assert.deepEqual(await m.disconnect(kind), { ok: false, code: 'busy', reason: 'a saved sign-in is being renewed' }, kind);
  await m.stopAll(); const [pid] = b.e.programs(); assert.ok(aliveOf(pid)); process.kill(pid, 'SIGKILL'); await until('it is gone', () => !aliveOf(pid)); await m.startAll(); await until('filed', () => !existsSync(b.mark)); assert.equal(tokenIn(b.slot), 'tok-b-r1'); await until('said', () => b.base.lines.some((l) => /^claude: renew b renewed \d+s$/.test(l))); assert.equal((await m.disconnect('claude')).ok, true);
});
test('ACS-T69 §3 Delete data leaves a renewal alone', async (t) => {
  const b = await box(t); await hanging(b.e, b.e.renewer()); const m = b.open({ want: { claude: false } }); await m.startAll(); const before = readdirSync(b.dir, { recursive: true }).sort(); assert.deepEqual(await m.deleteData('claude'), { ok: true, removed: [] }); assert.deepEqual(readdirSync(b.dir, { recursive: true }).sort(), before); assert.equal(b.e.programs().length, 1);
});
test('ACS-T69 §4 what the page may say', async (t) => {
  const keys = claude.fields.filter((f) => f.configKey?.startsWith('accounts.')).map((f) => f.configKey).sort(); assert.deepEqual(keys, ['accounts.renew.enabled', 'accounts.renew.everyHours', 'accounts.renew.warnDays']); assert.deepEqual(claude.data, []);
  const b = await box(t), m = b.open({ values: { claude: { renew: true, renewHours: 6 } } }); await m.startAll(); t.after(() => m.stopAll()); assert.notEqual(m.part('claude').accounts.list().find((r) => r.name === 'b').renew.state, 'off'); await m.stopAll();
  const file = { accounts: { renew: { command: ['/x/claude'], everyHours: 3, noticeFile: null } } }, cfg = renewOf(renewConfig(file, { renew: true, renewHours: 6, renewWarnDays: 3, renewNotice: '/n', claudeDir: '/z', command: ['/evil'] })); assert.deepEqual([cfg.enabled, cfg.everyHours, cfg.warnDays, cfg.noticeFile, cfg.command], [true, 3, 3, null, ['/x/claude']]); assert.equal(renewConfig(file, {}), file);
});
test('ACS-T69 §5 a stop while Anthropic is asked whose the copy is: nothing is filed, and the next start does it', async (t) => {
  const b = await box(t); await hanging(b.e, b.e.renewer(), 'b', { renewFirst: true }); for (const p of b.e.programs()) process.kill(p, 'SIGKILL'); await b.e.noProgram(); b.e.profile.asked.length = 0; b.e.profile.hold(); const m = b.open(); await m.startAll(); await until('the question', () => b.e.profile.asked.length > 0); await m.stopAll(); assert.equal(m.state('claude'), 'off');
  assert.equal(tokenIn(b.slot), 'tok-b-slot'); assert.ok(existsSync(b.mark)); b.e.profile.letGo(); await m.startAll(); t.after(() => m.stopAll()); await until('filed', () => !existsSync(b.mark)); assert.equal(tokenIn(b.slot), 'tok-b-r1'); assert.equal(json(b.slot.replace(/json$/, 'meta')).unverified, undefined);
});
test('ACS-T69 §6 a bad value: the module fails in words, and another desk value goes on', async (t) => {
  const b = await box(t, { everyHours: -1 }), m = b.open(); await m.startAll(); t.after(() => m.stopAll()); assert.equal(m.state('claude'), 'failed'); assert.match(m.list().find((r) => r.kind === 'claude').reason, /accounts\.renew\.everyHours/); assert.equal(m.state('sessions'), 'on');
  const c = await box(t, { enabled: true, command: ['claude'] }), k = c.open(); await k.startAll(); t.after(() => k.stopAll()); assert.equal(k.state('claude'), 'on'); assert.equal(c.base.lines.filter((l) => /absolute path/.test(l)).length, 1); assert.equal(k.part('claude').accounts.list()[1].renew.state, 'off'); mkdirSync(c.dir, { recursive: true }); assert.ok(readFileSync(c.slot)); writeFileSync(join(c.base.dataDir, 'x'), '');
});
