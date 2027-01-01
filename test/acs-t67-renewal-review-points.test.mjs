// ACS-T67 [sev:critical] Dev Desk T-0431 part B: the points of the security review of the renewal of a saved sign-in.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 a program that is no absolute path is refused when the renewal is on, and the desk runs on without it. §2 a copy that may be used up is never called good: Use, probe and the page say sign in again; what clears it.
// §4 the last switch is the later one of leftLiveAt and .current. §5 a kept copy of before a renewal goes back only with a second word; old ones are listed and removed by hand. §6 a program under ccd-cli is a Claude.
// §7 the timer runs while a mark is there, also when off. §8 new tokens in a slot start its notes again. §9 no signal while the program holds its own refresh lock, 45 s at most. §10 only the program of the mark is signalled.
// §11 (D5) a session of a version that reads the live file again is not counted as old; every doubt counts. §12 another desk with the same home is seen, without its path.
// §13 a look (probe) files nothing, also when the program of the mark has ended.
import { guardEnv } from './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cred, json, tokenIn } from './helpers/accounts-two-box.mjs';
import { answers, configure, madeUpHome, start } from './helpers/desk-two.mjs';
import { HOUR, MIN, R, aliveOf, hanging, need, renewBox, sleep, started, until } from './helpers/renew-box.mjs';
import { realExec } from '../src/sessions.mjs';
import { isClaude } from '../src/handover-keys.mjs';

const codeOf = (f) => { try { f(); return null; } catch (x) { return x.code; } };
const rowOf = (acc, n = 'b') => acc.list().find((r) => r.name === n).renew;
const refused = async (acc, n = 'b') => { const p = await acc.probeSlot(n); const u = await acc.useVerified(n).then(() => null, (x) => x); return [p.verified, p.code, u?.code ?? null, /Sign in again/.test(u?.reason ?? '')]; };
const GONE = [false, 'used_up', 'used_up', true];
const go = async (acc, mode) => { const r = await acc.startRenewal('b'); assert.ok(started(r), `${mode}: ${r.code}`); return (await acc.settleRenewals({ wait: 30_000 }))[0]?.code; };
const notes = (e, renew) => writeFileSync(e.metaFile('b'), JSON.stringify({ ...e.meta('b'), renew }));

test('ACS-T67 §1 the program must be an absolute path when the renewal is on', () => {
  const of = (more) => () => need('renewOf')({ accounts: { renew: more } }); assert.equal(codeOf(of({ enabled: true })), 'renew_command'); assert.equal(codeOf(of({ enabled: true, command: ['bin/claude'] })), 'renew_command'); assert.equal(codeOf(of({ enabled: false })), null); assert.equal(codeOf(of({ enabled: true, command: ['/x/claude'] })), null);
});
test('ACS-T67 §1 the desk starts all the same, says it in one line, and the renewal is off', async (t) => {
  const h = madeUpHome(t, ['a', 'b']); await configure(h, { accounts: { renew: { enabled: true } } }); const d = start(t, h), url = `http://127.0.0.1:${h.port}/api/accounts`, headers = { 'x-desk-user': 'owner1' }; await answers(d, url, headers);
  assert.deepEqual((await (await fetch(url, { headers })).json()).map((r) => r.renew.state), ['off', 'off']); assert.equal(d.said.split('\n').filter((l) => /accounts\.renew\.command/.test(l)).length, 1, d.said);
});

test('ACS-T67 §2 a copy that was cut: the saved one may be used up, and every door says sign in again', async (t) => {
  const e = await renewBox(t), acc = e.renewer(); e.plan('cut'); assert.equal(await go(acc, 'cut'), 'copy_cut'); assert.equal(e.renewMeta('b').maybeUsed, true); e.profile.asked.length = 0;
  assert.deepEqual(await refused(acc), GONE); assert.deepEqual(await refused(e.acc), GONE, 'an opener without the renewal too'); assert.deepEqual(e.profile.asked, [], 'nobody is asked with it'); assert.equal(e.current(), 'a');
  e.step = () => { e.clock.t += 20 * MIN; }; e.step(); e.plan('ok'); assert.equal(await go(acc, 'ok'), 'renewed'); assert.equal(e.renewMeta('b').maybeUsed, undefined, 'a renewal that works clears it'); assert.equal((await acc.probeSlot('b')).verified, true);
});
test('ACS-T67 §2 a program that was ended by a signal: the same; no program answer without one: not', async (t) => {
  const e = await renewBox(t), acc = e.renewer(); await hanging(e, acc); e.clock.t += 121_000; assert.equal((await acc.settleRenewals())[0].code, 'timeout'); assert.equal(e.renewMeta('b').maybeUsed, true); assert.deepEqual(await refused(acc), GONE);
  await e.press('b', 'b/b/again'); assert.equal(e.renewMeta('b')?.maybeUsed, undefined, 'a sign in again clears it'); assert.equal((await acc.probeSlot('b')).verified, true);
  const f = await renewBox(t), g = f.renewer(); f.plan('refuse'); assert.equal(await go(g, 'refuse'), 'unchanged'); assert.equal(f.renewMeta('b').maybeUsed, undefined); assert.equal((await g.probeSlot('b')).verified, true);
});
test('ACS-T67 §2 a desk that was killed right after its signal still knows it', async (t) => {
  const e = await renewBox(t), acc = e.renewer(); await hanging(e, acc); const file = join(e.rdir, 'b.mark'); e.clock.t += 121_000; const over = acc.settleRenewals(); await until('the signal is written down first', () => json(file) === null || json(file).signalled === true); assert.equal((await over)[0].code, 'timeout');
  const f = await renewBox(t); await hanging(f, f.renewer()); writeFileSync(join(f.rdir, 'b.mark'), JSON.stringify({ ...f.rmark('b'), signalled: true })); for (const p of f.programs()) process.kill(p, 'SIGKILL'); await f.noProgram(); assert.equal((await f.renewer().settleRenewals())[0].code, 'timeout'); assert.equal(f.renewMeta('b').maybeUsed, true);
});
test('ACS-T67 §2 a program that empties its copy: stopped at once', async (t) => {
  for (const [what, edit] of [['empty', (o) => ({ claudeAiOauth: { ...o.claudeAiOauth, accessToken: '', refreshToken: '' } })], ['only the refresh part', (o) => ({ claudeAiOauth: { ...o.claudeAiOauth, refreshToken: '' } })], ['signed out', () => ({})]]) {
    const e = await renewBox(t); const acc = e.renewer({}, { starter: ({ workDir }) => { const f = join(workDir, '.credentials.json'); writeFileSync(f, JSON.stringify(edit(json(f)))); return { pid: null }; } });
    await acc.startRenewal('b'); await acc.settleRenewals(); const m = e.renewMeta('b'); assert.ok(m.stopped, what); assert.equal(m.maybeUsed, true, what); assert.equal(rowOf(acc).state, 'stopped'); assert.deepEqual(await refused(acc), GONE, what); assert.equal(tokenIn(e.slot('b')), 'tok-b-slot'); e.clock.t += 99 * HOUR; assert.equal((await acc.startRenewal('b')).code, 'stopped');
    const lines = []; await need('openRenewer')({ accounts: acc, cfg: e.cfg(), notice: (l) => lines.push(l), now: e.now, every: () => null }).tick(); assert.equal(lines.length, 1, lines.join('|'));
  }
});

test('ACS-T67 §4 the later one of leftLiveAt and .current: for the old sessions and for the rest', async (t) => {
  const e = await renewBox(t), acc = e.renewer(), at = (ms) => { const d = new Date(ms); utimesSync(join(e.slots, '.current'), d, d); }; const now = e.clock.t; notes(e, { leftLiveAt: new Date(now - 72 * HOUR).toISOString() }); at(now - 2 * HOUR); await acc.startRenewal('b'); assert.ok(Math.abs(e.oldCalls.at(-1)[0] - (now - 2 * HOUR)) < 1500, String(e.oldCalls.at(-1)[0])); await acc.settleRenewals({ wait: 30_000 });
  const f = await renewBox(t), g = f.renewer(); notes(f, { leftLiveAt: new Date(now - 72 * HOUR).toISOString() }); f.mark('a\n'); assert.equal((await g.startRenewal('b')).code, 'rest', 'another program has just switched'); assert.equal(rowOf(g).state, 'rest'); assert.equal(f.runs(), 0); f.clock.t += 31 * MIN; assert.ok(started(await g.startRenewal('b'))); await g.settleRenewals({ wait: 30_000 });
  const h = await renewBox(t), k = h.renewer(); notes(h, { leftLiveAt: new Date(now - HOUR).toISOString() }); await k.startRenewal('b'); assert.ok(Math.abs(h.oldCalls.at(-1)[0] - (now - HOUR)) < 1500); await k.settleRenewals({ wait: 30_000 });
});

test('ACS-T67 §5 a kept copy of before a renewal is refused, and goes back with the second word', async (t) => {
  const e = await renewBox(t), acc = e.renewer(), h = acc.byHand('b'), kept = await h.keep(); await h.restore(kept); e.clock.t += MIN; assert.equal(await go(acc, 'ok'), 'renewed'); const now = tokenIn(e.slot('b'));
  await assert.rejects(h.restore(kept), { code: 'used_up' }); assert.equal(tokenIn(e.slot('b')), now); assert.equal(await h.restore(kept, { usedUp: true }), true); assert.equal(tokenIn(e.slot('b')), 'tok-b-slot');
});
test('ACS-T67 §5 the kept folders are listed, and only old ones with the right name are removed', async (t) => {
  const e = await renewBox(t), acc = e.renewer(), young = await acc.byHand('b').keep(), dir = join(e.slots, '.renew-keep'), old = young.replace(/\d{17}/, '20260101000000000'); mkdirSync(join(dir, old)); writeFileSync(join(dir, old, 'slot.json'), 'x'); mkdirSync(join(dir, 'notes'));
  assert.deepEqual(acc.kept().map((k) => k.folder).sort(), [old, young].sort()); assert.deepEqual(await acc.removeKept(30), [old]); assert.deepEqual(readdirSync(dir).sort(), [young, 'notes'].sort()); for (const bad of [undefined, -1, NaN, '3']) await assert.rejects(acc.removeKept(bad), { code: 'bad_query' });
});

test('ACS-T67 §6 a program under ccd-cli is a Claude', () => {
  const V = '/made/up/claude-app/ccd-cli/2.1.300'; for (const [t, exe] of [[[V, '--resume'], null], [['x'], V], [['x'], `${V} (deleted)`], [['x'], `${V}/claude-bin`]]) assert.equal(isClaude(t, exe), true, String([t, exe]));
  for (const [t, exe] of [[['rg', 'x'], V], [['ls', V], '/usr/bin/ls'], [['x'], '/made/up/ccd-cli/readme']]) assert.equal(isClaude(t, exe), false, String([t, exe]));
});

test('ACS-T67 §7 off, with a mark: the timer files it, starts nothing and ends; with no mark there is none', async (t) => {
  const e = await renewBox(t), acc = e.renewer(), cfg = e.cfg({ enabled: false }), sets = [], off = e.renewer({ enabled: false }); await hanging(e, acc); const make = () => need('openRenewer')({ accounts: off, cfg, now: e.now, every: (fn, ms) => { const h = setInterval(() => {}, 1e6).unref(); sets.push({ fn, ms, h }); return h; } });
  const q = make(); q.start(); assert.deepEqual(sets.map((s) => s.ms), [5000]); await sets[0].fn(); assert.equal(sets[0].h._destroyed, false, 'it still runs'); for (const p of e.programs()) process.kill(p, 'SIGKILL'); await e.noProgram(); await sets[0].fn(); assert.equal(e.rmark('b'), null); assert.equal(sets[0].h._destroyed, true, 'the timer has ended'); assert.equal(sets.length, 1); assert.equal(e.runs(), 1); assert.equal(e.renewMeta('b').told, undefined); make().start(); assert.equal(sets.length, 1);
});

test('ACS-T67 §8 new tokens in the slot: only leftLiveAt and told stay', async (t) => {
  const OLD = { fails: 3, stopped: 'failed', reason: 'unchanged', maybeUsed: true, lastOkAt: '2026-12-01T00:00:00.000Z', nextAt: '2099-01-01T00:00:00.000Z', told: ['b ends x'] }, e = await renewBox(t); await e.acc.useVerified('b'); notes(e, OLD); e.putLive(cred('tok-b-fresh')); await e.acc.useVerified('a');
  assert.equal(tokenIn(e.slot('b')), 'tok-b-fresh'); assert.deepEqual(Object.keys(e.renewMeta('b')).sort(), ['leftLiveAt', 'told']); assert.deepEqual(e.renewMeta('b').told, OLD.told); assert.equal((await e.acc.probeSlot('b')).verified, true);
  const f = await renewBox(t); await f.acc.useVerified('b'); notes(f, OLD); f.putLive(cred('tok-b-fresh')); await f.acc.saveLive({ expect: 'b' }); assert.deepEqual(Object.keys(f.renewMeta('b')), ['told'], 'the save of a handover');
  const g = await renewBox(t); await g.acc.useVerified('b'); notes(g, OLD); await g.acc.useVerified('a'); assert.equal(g.renewMeta('b').stopped, 'failed', 'the same tokens: the notes stay'); assert.equal(g.renewMeta('b').maybeUsed, true); assert.ok(g.renewMeta('b').leftLiveAt);
});

test('ACS-T67 §9 no signal while the program holds its refresh lock, for 45 s at most', async (t) => {
  const e = await renewBox(t), acc = e.renewer(); await hanging(e, acc); const pid = e.programs()[0], lock = join(e.rdir, 'b', '.oauth_refresh.lock'); mkdirSync(lock); e.clock.t += 130_000; assert.deepEqual(await acc.settleRenewals(), []); assert.ok(aliveOf(pid)); assert.equal(e.rmark('b').signalled, undefined);
  e.clock.t += 40_000; assert.equal((await acc.settleRenewals())[0].code, 'timeout', 'over the 45 s'); assert.equal(aliveOf(pid), false);
  const f = await renewBox(t), g = f.renewer(); await hanging(f, g); const old = join(f.rdir, 'b', '.oauth_refresh.lock'), d = new Date(Date.now() - 11_000); writeFileSync(old, ''); utimesSync(old, d, d); f.clock.t += 130_000; assert.equal((await g.settleRenewals())[0].code, 'timeout', 'a lock that nobody touches');
});

test('ACS-T67 §10 a stranger that stands in the folder is waited for, never signalled', async (t) => {
  const e = await renewBox(t), acc = e.renewer(); await hanging(e, acc); const by = spawn('sleep', ['300'], { cwd: join(e.rdir, 'b', 'cwd'), stdio: 'ignore' }); t.after(() => by.kill('SIGKILL')); const pid = e.programs()[0]; e.clock.t += 200_000;
  assert.deepEqual(await acc.settleRenewals(), []); assert.equal(aliveOf(pid), false, 'the program was ended'); assert.ok(aliveOf(by.pid), 'the stranger lives'); assert.ok(e.rmark('b'), 'it still counts as running'); assert.ok(acc.renewals()[0].pids.includes(by.pid));
  by.kill('SIGKILL'); await until('it is gone', () => !aliveOf(by.pid)); assert.equal((await acc.settleRenewals())[0].code, 'timeout'); assert.equal(e.rmark('b'), null);
});

test('ACS-T67 §11 a long session of a listed version is not old; every doubt is', async (t) => {
  const top = mkdtempSync(join(tmpdir(), 'acs-t67-')); t.after(() => rmSync(top, { recursive: true, force: true })); const bin = (v) => { const d = join(top, 'claude', 'versions'); mkdirSync(d, { recursive: true }); copyFileSync('/bin/sleep', join(d, v)); return join(d, v); }, mine = bin('9.9.1'), other = bin('9.9.2'), live = join(top, 'live'); mkdirSync(live);
  const run = (file, env = {}) => { const c = spawn(file, ['60'], { env: { PATH: '/bin', ...env }, stdio: 'ignore' }); t.after(() => c.kill('SIGKILL')); return c; }; const far = Date.now() + 60_000;
  const count = async (c, { rereads = ['9.9.1'], program = mine, procDir = '/proc' } = {}) => { await until('its own program', () => aliveOf(c.pid)); await sleep(50); const exec = async (...a) => { const r = await realExec(...a); return { ...r, stdout: r.stdout.split('\n').filter((l) => Number(l.trim().split(/\s+/)[0]) === c.pid).join('\n') }; }; return need('oldClaudesOf')({ box: { exec, procDir }, cfg: { command: [program], rereads }, liveDir: live })(far); };
  assert.equal(await count(run(mine)), 0); assert.equal(await count(run(mine), { rereads: [] }), 1, 'nothing listed'); assert.equal(await count(run(mine), { rereads: ['9.9.2'] }), 1, 'another version is listed'); assert.equal(await count(run(other)), 1, 'another file'); assert.equal(await count(run(mine, { CLAUDE_CONFIG_DIR: live })), 0, 'the live folder by name');
  assert.equal(await count(run(mine, { CLAUDE_CONFIG_DIR: top })), 1, 'another folder'); for (const k of ['CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR']) assert.equal(await count(run(mine, { [k]: 'x' })), 1, k); const s = run(mine); process.kill(s.pid, 'SIGSTOP'); await sleep(100); assert.equal(await count(s), 1, 'stopped'); assert.equal(await count(run(mine), { program: join(top, 'none') }), 1, 'the installed one cannot be read');
  const pkg = join(top, 'n', '@anthropic-ai', 'claude-code'); mkdirSync(join(pkg, 'bin'), { recursive: true }); copyFileSync('/bin/sleep', join(pkg, 'bin', 'claude.exe')); writeFileSync(join(pkg, 'package.json'), '{"name":"@anthropic-ai/claude-code","version":"9.9.3"}'); assert.equal(await count(run(join(pkg, 'bin', 'claude.exe')), { program: join(pkg, 'bin', 'claude.exe'), rereads: ['9.9.3'] }), 0, 'the version of a package');
});

test('ACS-T67 §12 another desk with the same home: seen with pid and port; the page gets a plain flag, the log one line', async (t) => {
  const h = madeUpHome(t, ['a', 'b']), me = { 'x-desk-user': 'owner1' }; await configure(h, {}); const one = start(t, h); await answers(one, `http://127.0.0.1:${h.port}/api/accounts`, me); assert.deepEqual(need('otherDesks')({ home: h.home }), [{ pid: one.child.pid, ports: [h.port] }]); assert.deepEqual(need('otherDesks')({ home: h.home, self: one.child.pid }), []); assert.deepEqual(need('otherDesks')({ home: join(h.top, 'x') }), []);
  const two = madeUpHome(t, []); Object.assign(two.env, { HOME: h.home, MADE: '1' }); two.env = guardEnv({ ...two.env, DESK_HOME: join(h.top, 'desk2'), DESK_CONFIG: join(h.top, 'desk2', 'config.json'), DESK_DB: join(h.top, 'desk2', 'desk.sqlite') }); mkdirSync(join(h.top, 'desk2')); await configure(two, { accounts: { renew: { enabled: true, command: ['/made/up/claude'] } } }); const d = start(t, two), url = `http://127.0.0.1:${two.port}/api/accounts/live`; await answers(d, url, me);
  const live = await (await fetch(url, { headers: me })).json(); assert.equal(live.otherDesk, true); assert.equal(JSON.stringify(live).includes(String(one.child.pid)), false); assert.equal(d.said.split('\n').filter((l) => /another desk/.test(l)).length, 1, d.said); assert.equal(d.said.includes(h.top), false);
  assert.equal('otherDesk' in await (await fetch(`http://127.0.0.1:${h.port}/api/accounts/live`, { headers: me })).json(), false, 'off: the answer of today'); assert.equal(existsSync(join(h.slots, '.renew')), false); assert.ok(statSync(h.slots).isDirectory()); assert.ok(R.RENEW_DEFAULTS);
});

test('ACS-T67 §13 a look at a name whose renewal has ended files nothing: it still says renewing', async (t) => {
  const e = await renewBox(t), acc = e.renewer(); assert.ok(started(await acc.startRenewal('b'))); await e.noProgram(); const before = [e.picture(), JSON.stringify(e.rmark('b')), e.rfiles().sort()];
  for (const a of [acc, e.acc]) assert.equal((await a.probeSlot('b')).code, 'renewing'); assert.deepEqual([e.picture(), JSON.stringify(e.rmark('b')), e.rfiles().sort()], before); assert.equal((await acc.settleRenewals())[0].code, 'renewed');
});
