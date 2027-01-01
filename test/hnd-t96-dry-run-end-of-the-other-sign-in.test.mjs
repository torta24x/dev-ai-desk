// HND-T96 [sev:high] Dev Desk T-0431: the dry run says whether the other account works now, and the day its sign-in ends.
// Owner words (2027-01-01, verbatim): signing the second account in again a few hours before every switch "will not be ideally a good idea. So I want a better fix for that."
// §1 each case: level, words and fix. §2 over the real accounts of a made-up box a dry run writes nothing in the accounts folder. §3 the old words are gone from every file of src and public.
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pair } from './helpers/accounts-two-box.mjs';
import { ASK, ROOT, engine, parts, tempDir } from './hnd-engine-box.mjs';

const DAY = 86_400_000, at = (days) => new Date(Date.now() + days * DAY).toISOString(), long = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const CHECKS = [{ code: 'ok', level: 'PASS', words: 'fine', fix: 'nothing to do', about: 'tmux' }, { code: 'to_not_proven', level: 'SKIP', words: 'not asked', fix: 'x', about: 'the other account' }];
async function dry(t, probeSlot) {
  const p = parts(tempDir(t), { checks: CHECKS }); p.opts.accounts = { list: () => [{ name: 'alpha' }, { name: 'beta' }], current: () => 'alpha', liveNow: async () => ({ verified: true, slot: 'alpha' }), probeSlot, use: () => assert.fail('switched'), saveLive: () => assert.fail('saved') };
  const e = await engine(p.opts); t.after(() => e.end()); const run = await e.begin(ASK), v = await e.run(run.id), c = v.checks.filter((x) => x.about === 'the other account'); assert.equal(c.length, 1); return { c: c[0], result: v.run.result };
}
const AGAIN = 'press Sign in again on the row of beta on the Accounts page', TODAY = 'sign in to beta again on the Accounts page, a few hours before the real run at most';
const far = at(27.5), near = at(6.5), past = at(-1);

test('HND-T96 §1 each case: level, words, fix', async (t) => {
  const ok = { verified: true, minutesLeft: 300, code: null }, no = { verified: false, minutesLeft: 0, code: 'token_expired' }, dead = (why) => `the saved sign-in of beta does not work now (${why}); alpha is still live`;
  for (const [answer, code, level, words, fix, result] of [
    [{ ...ok, signInEndsAt: far }, 'to_works', 'PASS', `beta works now; its sign-in ends ${long(far)}`, 'nothing to do', 'PASS'],
    [{ ...ok, signInEndsAt: null }, 'to_works', 'PASS', 'beta works now; the end of its sign-in is not known', 'nothing to do', 'PASS'],
    [ok, 'to_works', 'PASS', 'beta works now; the end of its sign-in is not known', 'nothing to do', 'PASS'],
    [{ ...ok, signInEndsAt: near }, 'to_ends_soon', 'WARN', `beta works now; its sign-in ends ${long(near)}, 7 days left`, `${AGAIN}, any day before then`, 'PASS'],
    [{ ...ok, signInEndsAt: past }, 'to_ends_soon', 'WARN', `beta works now; its sign-in ends ${long(past)}, 0 days left`, `${AGAIN}, any day before then`, 'PASS'],
    [{ ...no, signInEndsAt: far }, 'to_dead', 'FAIL', dead(`its access part ended; the sign-in itself ends ${long(far)}`), TODAY, 'FAIL'],
    [{ ...no, signInEndsAt: null }, 'to_dead', 'FAIL', dead('its access part ended'), TODAY, 'FAIL'],
    [{ ...no, signInEndsAt: past }, 'to_dead', 'FAIL', dead(`its sign-in ended ${long(past)}`), AGAIN, 'FAIL'],
    [{ ...no, code: 'profile_failed', signInEndsAt: far }, 'to_dead', 'FAIL', dead('profile_failed'), TODAY, 'FAIL'],
  ]) { const r = await dry(t, async () => answer); assert.deepEqual([r.c.code, r.c.level, r.c.words, r.c.fix, r.result], [code, level, words, fix, result]); }
});

test('HND-T96 §2 over real accounts of a made-up box: the date is said and no file of the accounts folder changes', async (t) => {
  const e = await pair(t); for (const [more, want] of [[{ refreshTokenExpiresAt: Date.parse(far) }, 'to_works'], [{ refreshTokenExpiresAt: Date.parse(near) }, 'to_ends_soon'], [{ expiresAt: Date.now() - 1000, refreshTokenExpiresAt: Date.parse(far) }, 'to_dead']]) {
    e.save('b', 'tok-b-slot', more); const before = e.picture(), { c } = await dry(t, (name) => { assert.equal(name, 'beta'); return e.acc.probeSlot('b'); }); assert.equal(c.code, want); assert.ok(c.words.includes(long(want === 'to_ends_soon' ? near : far)), c.words); assert.equal(e.picture(), before); assert.doesNotMatch(JSON.stringify(c), /tok-|ref-|@/);
  }
});

test('HND-T96 §3 "8 hours" and "Untick" stand in no file of src or public', () => {
  const files = ['src', 'public'].flatMap((d) => readdirSync(join(ROOT, d), { recursive: true }).filter((f) => /\.(mjs|js|html)$/.test(f)).map((f) => join(ROOT, d, f))); assert.ok(files.length > 50);
  assert.deepEqual(files.filter((f) => /\b8 hours\b|\buntick\b/i.test(readFileSync(f, 'utf8'))), []);
  for (const f of ['handover-orders.mjs', 'handover-card.mjs']) assert.match(readFileSync(join(ROOT, 'src', f), 'utf8'), /Leave Use now unticked: the run does the switch\./, f);
});
