// HND-T97 [sev:high] Dev Desk T-0431 part B: a dry run that meets a renewal says WAIT with words, keeps every other Claude a stray, and changes no file.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 (acceptance 6) the words of the other account with renewal on: to_ready, to_ends_soon, renewing (WAIT), to_renew_failed (WAIT), to_dead as in part A; with renewal off the words of part A.
// §2 over a made-up box with a Claude that is not a session: a stray whose pid is a renewal's is no stray and gives WAIT renewing; another Claude is still a stray.
// §3 over real accounts of a made-up box with a program that hangs: WAIT renewing, and the files and bytes of the accounts folder and the box are equal before and after.
// Mutants that turn it red: settle inside probe (§3 files); a renewal pid taken for every Claude (§2 second case); to_ready words for renewal off (§1 off).
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { endProgram, hanging, renewBox } from './helpers/renew-box.mjs';
import { ASK, engine, parts, tempDir } from './hnd-engine-box.mjs';
import { openHandover } from '../src/handover.mjs';
import { fullBox } from './fixtures/handover/box.mjs';

const DAY = 86_400_000, at = (d) => new Date(Date.now() + d * DAY).toISOString(), long = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const CHECKS = [{ code: 'ok', level: 'PASS', words: 'fine', fix: 'nothing to do', about: 'tmux' }, { code: 'to_not_proven', level: 'SKIP', words: 'not asked', fix: 'x', about: 'the other account' }];
const renew = (state, more = {}) => ({ state, lastOkAt: at(-0.1), nextAt: null, reason: null, ...more });
async function dry(t, { answer, state = null, more = {} }) {
  const p = parts(tempDir(t), { checks: CHECKS }); p.opts.accounts = { list: () => [{ name: 'alpha' }, { name: 'beta', ...(state ? { renew: renew(state, more) } : {}) }], current: () => 'alpha', liveNow: async () => ({ verified: true, slot: 'alpha' }), renewals: () => [],
    settleRenewals: async () => assert.fail('a dry run settles nothing'), probeSlot: async () => answer, use: () => assert.fail('switched'), saveLive: () => assert.fail('saved') };
  const e = await engine(p.opts); t.after(() => e.end()); const run = await e.begin(ASK), v = await e.run(run.id), c = v.checks.filter((x) => x.about === 'the other account'); assert.equal(c.length, 1, JSON.stringify(c)); return { c: c[0], result: v.run.result };
}
const ok = { verified: true, minutesLeft: 300, code: null }, far = at(27.5), near = at(6.5), past = at(-1);

test('HND-T97 §1 the words of the other account with renewal on', async (t) => {
  for (const [what, args, code, level, words, result] of [
    ['ready', { answer: { ...ok, signInEndsAt: far }, state: 'ready' }, 'to_ready', 'PASS', `beta is ready until ${long(far)}`, 'PASS'],
    ['ready, end not known', { answer: { ...ok, signInEndsAt: null }, state: 'ready' }, 'to_ready', 'PASS', 'beta is ready; the end of its sign-in is not known', 'PASS'],
    ['ends soon', { answer: { ...ok, signInEndsAt: near }, state: 'ready' }, 'to_ends_soon', 'WARN', `beta is ready until ${long(near)}, 7 days left`, 'PASS'],
    ['renewing', { answer: { verified: false, minutesLeft: null, signInEndsAt: null, code: 'renewing' }, state: 'renewing' }, 'renewing', 'WAIT', 'the saved sign-in of beta is being renewed now', 'WAIT'],
    ['could not be renewed', { answer: { verified: false, minutesLeft: 0, signInEndsAt: far, code: 'token_expired' }, state: 'retry', more: { reason: 'unchanged', nextAt: at(0.05) } }, 'to_renew_failed', 'WAIT', 'the saved sign-in of beta could not be renewed yet (unchanged)', 'WAIT'],
    ['ended', { answer: { verified: false, minutesLeft: 0, signInEndsAt: past, code: 'token_expired' }, state: 'stopped', more: { reason: 'failed' } }, 'to_dead', 'FAIL', `the saved sign-in of beta does not work now (its sign-in ended ${long(past)}); alpha is still live`, 'FAIL'],
    ['off', { answer: { ...ok, signInEndsAt: far }, state: 'off' }, 'to_works', 'PASS', `beta works now; its sign-in ends ${long(far)}`, 'PASS'],
    ['no renew block', { answer: { ...ok, signInEndsAt: far } }, 'to_works', 'PASS', `beta works now; its sign-in ends ${long(far)}`, 'PASS'],
  ]) { const r = await dry(t, args); assert.deepEqual([r.c.code, r.c.level, r.c.words, r.result], [code, level, words, result], what); assert.ok(r.c.fix.length > 0, what); }
  assert.equal((await dry(t, { answer: { verified: false, code: 'renewing', minutesLeft: null, signInEndsAt: null }, state: 'renewing' })).c.fix, 'look again in a minute');
  assert.match((await dry(t, { answer: { verified: false, minutesLeft: 0, signInEndsAt: far, code: 'token_expired' }, state: 'retry', more: { reason: 'unchanged', nextAt: at(0.05) } })).c.fix, /^the desk tries again at \S/);
});

async function box(t, renewals) {
  const { b, s } = await fullBox(); t.after(() => b.end()); const accounts = { list: () => [{ name: 'alpha' }, { name: 'beta', renew: renew('renewing') }], current: () => 'alpha', liveNow: async () => ({ verified: true, slot: 'alpha', problem: null }), renewals: () => renewals(s),
    settleRenewals: async () => assert.fail('a dry run settles nothing'), probeSlot: async () => ({ verified: false, minutesLeft: null, signInEndsAt: null, code: 'renewing' }), use: () => assert.fail('switched'), saveLive: () => assert.fail('saved') };
  const e = openHandover({ file: join(b.top, 'desk.sqlite'), config: b.config, box: b.box, accounts, scan: b.scan, flowWord: () => 'advanced2', env: { HOME: b.home, PATH: '/made/up' }, launchExec: async () => ({ code: 0, stdout: '', stderr: '' }) }); t.after(() => e.end());
  const run = await e.begin(ASK); const v = await e.run(run.id); return { v, s, b };
}
const ring = (s) => [{ name: 'beta', pids: [s.stray.pid], since: new Date().toISOString() }];

test('HND-T97 §2 a stray that is a renewal is no stray; another Claude is still one', async (t) => {
  const none = await box(t, () => []); assert.ok(none.v.checks.some((c) => c.code === 'stray_claude'), 'the made-up box has a stray Claude'); assert.ok(!none.v.checks.some((c) => c.code === 'renewing' && c.about !== 'the other account'));
  const mine = await box(t, ring); assert.ok(!mine.v.checks.some((c) => c.code === 'stray_claude'), 'the renewal is no stray'); const w = mine.v.checks.filter((c) => c.code === 'renewing'); assert.ok(w.length >= 1 && w.every((c) => c.level === 'WAIT'), JSON.stringify(mine.v.checks.map((c) => [c.code, c.level]))); assert.ok(w.some((c) => /beta/.test(c.words)));
  const other = await box(t, (s) => [{ name: 'beta', pids: [s.sleep.pid], since: new Date().toISOString() }]); assert.ok(other.v.checks.some((c) => c.code === 'stray_claude'), 'a renewal with another pid hides nothing'); assert.equal(mine.v.run.result, 'WAIT');
});

test('HND-T97 §3 over real accounts with a program that hangs: WAIT renewing and no file changes', async (t) => {
  const e = await renewBox(t); const acc = e.renewer(); await hanging(e, acc); t.after(() => endProgram(e)); const before = e.picture(); const files = e.rfiles().sort(); const seen = e.runs();
  const p = parts(tempDir(t), { checks: CHECKS }); p.opts.accounts = { list: () => acc.list(), current: () => e.current(), liveNow: (o) => acc.liveNow(o), renewals: () => acc.renewals(), settleRenewals: async () => assert.fail('a dry run settles nothing'), probeSlot: (n) => acc.probeSlot(n), use: () => assert.fail('switched'), saveLive: () => assert.fail('saved') };
  const eng = await engine(p.opts); t.after(() => eng.end()); const run = await eng.begin({ ...ASK, from: 'a', to: 'b' }), v = await eng.run(run.id), c = v.checks.filter((x) => x.about === 'the other account');
  assert.deepEqual(c.map((x) => [x.code, x.level, x.words]), [['renewing', 'WAIT', 'the saved sign-in of b is being renewed now']]); assert.equal(v.run.result, 'WAIT'); assert.equal(e.picture(), before, 'the accounts folder: same files, same bytes'); assert.deepEqual(e.rfiles().sort(), files); assert.equal(e.runs(), seen, 'no program started');
});
