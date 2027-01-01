// ACS-T63 [sev:high] Dev Desk T-0431 part B: the setting accounts.renew, its defaults, its bad values, and what "off" means.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 (acceptance 13) defaults are off and frozen; each bad value stops renewOf with bad_config; timeoutSec against strayWaitMin; argvOf, envOf, startProgram and backoffMin exact.
// §2 off = no timer, no folder, no program, the words of part A; a mark of an earlier run is filed at the start also when off.
// Mutants that turn it red: an env spread of process.env in envOf (§1); the limit timeoutSec against strayWaitMin dropped (§1); enabled defaults to true (§1); the pick-up skipped when off (§2).
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codeOf, tokenIn } from './helpers/accounts-two-box.mjs';
import { FILE_ONLY, R, desk, need, renewBox } from './helpers/renew-box.mjs';

const block = (more, strayWaitMin = 5) => ({ accounts: { renew: more }, handover: { strayWaitMin } });
const DEFAULTS = { enabled: false, command: ['claude'], model: 'haiku', everyHours: 4, timeoutSec: 120, afterSwitchMin: 30, warnDays: 10, noticeFile: null, rereads: [] };

test('ACS-T63 §1 the defaults: off, frozen, and what config with no block gives', () => {
  assert.deepEqual(R.RENEW_DEFAULTS, DEFAULTS); for (const c of [undefined, {}, { accounts: {} }, { accounts: { renew: {} }, handover: { strayWaitMin: 5 } }]) { const cfg = need('renewOf')(c); assert.deepEqual(cfg, DEFAULTS); assert.ok(Object.isFrozen(cfg)); }
  const cfg = need('renewOf')(block({ enabled: true, command: ['/x/claude'], everyHours: 6, model: 'sonnet' })); assert.deepEqual(cfg, { ...DEFAULTS, enabled: true, command: ['/x/claude'], everyHours: 6, model: 'sonnet' }); assert.throws(() => { cfg.enabled = false; }, TypeError);
});

test('ACS-T63 §1 each bad value stops renewOf with bad_config', async () => {
  const bad = { enabled: ['yes', 1], command: [[], 'claude', [''], ['claude', 3]], model: ['', 7], everyHours: [0, -1, 'x', NaN], timeoutSec: [0, -5, 'x'], afterSwitchMin: [-1, 'x'], warnDays: [-1, 'x'], noticeFile: [5, ''], rereads: ['1.2.3', [3], ['']] };
  for (const [key, values] of Object.entries(bad)) for (const v of values) assert.equal(await codeOf(() => need('renewOf')(block({ [key]: v }))), 'bad_config', `${key}: ${String(v)}`);
  for (const v of ['x', [], 5, null]) assert.equal(await codeOf(() => need('renewOf')({ accounts: { renew: v }, handover: { strayWaitMin: 5 } })), 'bad_config', `accounts.renew = ${JSON.stringify(v)}`);
  assert.equal(await codeOf(() => need('renewOf')(block({ timeoutSec: 120 }, 2))), 'bad_config', 'timeoutSec 120 is not less than strayWaitMin 2'); assert.equal(await codeOf(() => need('renewOf')(block({ timeoutSec: 121 }, 2))), 'bad_config');
  assert.equal(await codeOf(() => need('renewOf')(block({ timeoutSec: 119 }, 2))), null); assert.equal(await codeOf(() => need('renewOf')(block({ timeoutSec: 120 }, 3))), null);
});

test('ACS-T63 §1 argvOf, envOf, backoffMin and startProgram are exact', () => {
  const cfg = need('renewOf')(block({ enabled: true, command: ['/x/claude'] })); assert.deepEqual(need('argvOf')(cfg), ['/x/claude', '-p', '--safe-mode', '--tools', '', '--strict-mcp-config', '--no-session-persistence', '--model', 'haiku', 'Reply OK']);
  const two = need('renewOf')(block({ command: ['node', 'stand-in.mjs', '--plan', 'p.json'], model: 'sonnet' })); assert.deepEqual(need('argvOf')(two), ['node', 'stand-in.mjs', '--plan', 'p.json', '-p', '--safe-mode', '--tools', '', '--strict-mcp-config', '--no-session-persistence', '--model', 'sonnet', 'Reply OK']);
  const dirty = { PATH: '/p/bin', LANG: 'de_DE.UTF-8', TMPDIR: '/t', HOME: '/real', USER: 'u', ANTHROPIC_API_KEY: 'k1', CLAUDE_CODE_OAUTH_TOKEN: 'k2', CLAUDE_CONFIG_DIR: '/real/x', PRIVATE_NOTE: 'n' };
  assert.deepEqual(need('envOf')(dirty, '/w'), { PATH: '/p/bin', LANG: 'C.UTF-8', TMPDIR: '/t', HOME: '/w', CLAUDE_CONFIG_DIR: '/w', DISABLE_AUTOUPDATER: '1' });
  const bare = need('envOf')({ PATH: '/p/bin', ANTHROPIC_API_KEY: 'k1' }, '/w'); assert.equal('TMPDIR' in bare, false); assert.deepEqual(Object.keys(bare).sort(), ['CLAUDE_CONFIG_DIR', 'DISABLE_AUTOUPDATER', 'HOME', 'LANG', 'PATH']);
  assert.deepEqual([1, 2, 3, 4, 9].map(need('backoffMin')), [15, 30, 60, 60, 60]);
  const calls = []; let unref = 0; const spawn = (...a) => { calls.push(a); return { pid: 4242, unref: () => { unref += 1; } }; };
  assert.deepEqual(need('startProgram')({ cfg, workDir: '/w', env: dirty, spawn }), { pid: 4242 }); assert.equal(calls.length, 1); assert.equal(unref, 1);
  const [cmd, rest, how] = calls[0]; assert.equal(cmd, '/x/claude'); assert.deepEqual(rest, need('argvOf')(cfg).slice(1)); assert.equal(how.detached, true); assert.equal(how.stdio, 'ignore'); assert.equal(how.cwd, '/w/cwd'); assert.deepEqual(how.env, need('envOf')(dirty, '/w')); assert.ok(!how.shell);
});

test('ACS-T63 §2 off: no timer, no folder, no program, the words of part A', async (t) => {
  const e = await renewBox(t); const every = []; const acc = e.renewer({ enabled: false }); const make = (cfg) => need('openRenewer')({ accounts: acc, cfg, log: () => {}, notice: () => {}, now: e.now, every: (...a) => { every.push(a); return { unref() {} }; } });
  const off = make(e.cfg({ enabled: false })); off.start(); off.stop(); assert.deepEqual(every, [], 'no timer'); assert.equal((await acc.startRenewal('b')).code, 'off'); await off.tick(); assert.deepEqual(e.rfiles(), []); assert.equal(e.runs(), 0);
  const on = make(e.cfg({ enabled: true })); on.start(); assert.equal(every.length, 1); assert.equal(every[0][1], 60_000, 'a tick every 60 seconds'); on.stop();
  for (const renewOpen of [e.acc, acc]) assert.deepEqual(renewOpen.list().map((r) => r.renew?.state), ['off', 'off'], 'the rows say off');
  const plain = e.open({ renew: null, starter: null }); assert.deepEqual(plain.list().map((r) => r.renew?.state), ['off', 'off']); assert.deepEqual(plain.renewals(), []);
});

test('ACS-T63 §2 a mark of an earlier run is filed at the start also when renewal is off', async (t) => {
  const e = await renewBox(t); e.plan('slow:3000'); const run = desk(t, e, `tell({ start: await acc.startRenewal('b') }); await new Promise(() => {});`); await run.saw('start'); run.child.kill('SIGKILL'); await run.end; assert.ok(e.rmark('b'));
  const off = e.renewer({ enabled: false }); assert.deepEqual(off.renewals().map((r) => r.name), ['b']); const done = await off.settleRenewals({ wait: 30_000 }); assert.deepEqual(done.map((x) => [x.name, x.code]), [['b', 'renewed']]); assert.deepEqual(e.rfiles(), []); assert.equal(tokenIn(e.slot('b')), 'tok-b-r1');
  assert.equal((await off.startRenewal('b')).code, 'off'); assert.equal(e.runs(), 1, 'no second program');
  const late = await desk(t, e, FILE_ONLY, { over: { enabled: false } }).end; assert.deepEqual(late.lines.find((l) => l.settle)?.settle, []);
});
