// ACS-T62 [sev:critical] Dev Desk T-0431 part B: no token and no address in any log line, answer, error, argument, environment, mark, meta or notice of a renewal.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 (acceptance 11) for each way a renewal can end (ok, cut copy, another account, no change, limit, no profile answer): the desk process says nothing outside its answers, and no answer, thrown error
// (message, reason, stack, all its keys), log line, notice, mark or meta holds a made-up token part, a made-up key of the environment or an address.
// §2 a slot that is cut in the middle of a token: every door answers with a code only. §3 the stand-in sees no ANTHROPIC_* and no CLAUDE_CODE_*, an empty cwd, HOME and CLAUDE_CONFIG_DIR of the work folder, and the argument list of C1 only.
// Mutants that turn it red: an env spread of process.env (§3); e.message of a parse in an answer (§2); the program output piped to the log (§1).
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cred } from './helpers/accounts-two-box.mjs';
import { desk, need, renewBox } from './helpers/renew-box.mjs';

const tail = () => randomBytes(8).toString('hex');
const ALLOWED = ['CLAUDE_CONFIG_DIR', 'DISABLE_AUTOUPDATER', 'HOME', 'LANG', 'PATH', 'TMPDIR'];
const TOOLS = `const errs = []; const wrap = async (f) => { try { return await f(); } catch (x) { errs.push({ code: x.code, message: x.message, reason: x.reason, stack: x.stack, all: JSON.stringify(x, Object.getOwnPropertyNames(x)) }); return null; } };
const renewer = R.openRenewer({ accounts: acc, cfg, log: (l) => tell({ log: l }), notice: (l) => tell({ notice: l }), now: () => T.t, every: () => ({ unref() {} }) });
const read = (f) => { try { return fs.readFileSync(SLOTS + '/' + f, 'utf8'); } catch { return null; } };`;
const RUN = `${TOOLS}
tell({ start: await wrap(() => acc.startRenewal('b')) }); tell({ mark: read('.renew/b.mark') }); tell({ use: await wrap(() => acc.use('b')) }); tell({ verified: await wrap(() => acc.useVerified('b')) });
for (let i = 0; i < 6; i++) { await new Promise((r) => setTimeout(r, 400)); tell({ tick: await wrap(() => renewer.tick()) }); }
tell({ settle: await wrap(() => acc.settleRenewals({ wait: 30000 })) }); tell({ probe: await wrap(() => acc.probeSlot('b')) }); tell({ list: acc.list(), renewals: acc.renewals() }); tell({ meta: read('b.meta'), metaA: read('a.meta'), errs });`;
const CUT = `${TOOLS}
tell({ start: await wrap(() => acc.startRenewal('b')) }); tell({ use: await wrap(() => acc.use('b')) }); tell({ verified: await wrap(() => acc.useVerified('b')) }); tell({ probe: await wrap(() => acc.probeSlot('b')) });
tell({ tick: await wrap(() => renewer.tick()) }); tell({ settle: await wrap(() => acc.settleRenewals({ wait: 0 })) }); tell({ list: acc.list(), errs });`;

test('ACS-T62 §1 no token and no address anywhere, for each way a renewal can end', async (t) => {
  for (const [mode, more] of [['ok', {}], ['cut', {}], ['other', {}], ['refuse', {}], ['limit', {}], ['ok', { access: 'tok-down-TAIL', refresh: 'ref-down-TAIL' }]]) {
    const e = await renewBox(t); const [up, low] = [tail(), tail()]; const K = { ANTHROPIC_API_KEY: `key-${tail()}`, CLAUDE_CODE_OAUTH_TOKEN: `key-${tail()}`, PRIVATE_NOTE: `key-${tail()}` };
    e.save('b', `tok-b-${up}`); e.plan(mode, { ...more, access: more.access?.replace('TAIL', low) ?? (mode === 'ok' ? `tok-b-${low}` : undefined), refresh: more.refresh?.replace('TAIL', low) ?? (mode === 'ok' ? `ref-b-${low}` : undefined) });
    const end = await desk(t, e, RUN, { env: K }).end; assert.equal(end.lines.at(-1)?.done, true, `${mode}: ${end.text}`);
    const all = end.text + (e.rmark('b') ? JSON.stringify(e.rmark('b')) : ''); const bad = [/tok-/, /ref-/, /(?<!\*\*\*@)example\.com/, /127\.0\.0\.1/, new RegExp(up), new RegExp(low), ...Object.values(K).map((v) => new RegExp(v))];
    for (const re of bad) assert.doesNotMatch(all, re, `${mode}: ${re}`); assert.ok(end.lines.some((l) => l.log), `${mode}: the log said something`); for (const l of end.lines.filter((x) => x.log)) assert.match(l.log, /^renew [A-Za-z0-9_-]+ [a-z_]+ \d+s$/, `${mode}: a log line is the name, the code and the seconds`);
    const mark = end.lines.find((l) => l.mark)?.mark; if (mark) assert.deepEqual(Object.keys(JSON.parse(mark)).sort(), ['at', 'home', 'id', 'name', 'ns', 'pid', 'slotHash', 'start', 'v'], `${mode}: the fields of a mark`);
    const seen = e.seen(); assert.ok(seen, `${mode}: the stand-in ran`); assert.equal(Object.values(seen.env).some((v) => Object.values(K).includes(v)), false, `${mode}: no made-up key reaches the program`);
  }
});

test('ACS-T62 §2 a slot cut in the middle of a token: every door answers with a code only', async (t) => {
  const e = await renewBox(t); const up = tail(); writeFileSync(e.slot('b'), cred(`tok-b-${up}`).slice(0, 40), { mode: 0o600 }); e.plan('ok'); const end = await desk(t, e, CUT, { env: {} }).end; assert.equal(end.lines.at(-1)?.done, true, end.text);
  for (const re of [/tok-/, /ref-/, new RegExp(up), /Unexpected|Unterminated|JSON|position/i]) assert.doesNotMatch(end.text, re, String(re)); assert.equal(e.runs(), 0, 'a cut sign-in is never renewed'); assert.deepEqual(e.rfiles(), []);
  assert.equal(end.lines.find((l) => l.start)?.start?.code, 'no_account');
});

test('ACS-T62 §3 the stand-in sees a clean environment, an empty cwd, its own HOME and the arguments of C1 only', async (t) => {
  const e = await renewBox(t); const K = { ANTHROPIC_API_KEY: `key-${tail()}`, ANTHROPIC_BASE_URL: `key-${tail()}`, CLAUDE_CODE_OAUTH_TOKEN: `key-${tail()}`, CLAUDE_CODE_X: `key-${tail()}`, PRIVATE_NOTE: `key-${tail()}` };
  const end = await desk(t, e, `tell({ start: await acc.startRenewal('b') }); tell({ settle: await acc.settleRenewals({ wait: 30000 }) });`, { env: K }).end; assert.equal(end.lines.at(-1)?.done, true, end.text); const seen = e.seen(); assert.ok(seen);
  assert.deepEqual(Object.keys(seen.env).filter((k) => !ALLOWED.includes(k)), [], 'nothing but the six names'); assert.equal(Object.keys(seen.env).filter((k) => /^(ANTHROPIC_|CLAUDE_CODE_)/.test(k)).length, 0);
  assert.equal(seen.env.HOME, seen.env.CLAUDE_CONFIG_DIR); assert.equal(seen.cwd, join(seen.env.HOME, 'cwd')); assert.deepEqual(seen.cwdEntries, []); assert.equal(seen.env.LANG, 'C.UTF-8'); assert.equal(seen.env.DISABLE_AUTOUPDATER, '1');
  const cfg = e.cfg(); assert.deepEqual(seen.argv, need('argvOf')(cfg).slice(cfg.command.length), 'the arguments'); assert.ok(seen.env.HOME.includes('/.renew/b'), seen.env.HOME); for (const v of Object.values(K)) assert.equal(JSON.stringify(seen).includes(v), false);
});
