// ACS-T53 [sev:critical] Dev Desk T-0219: a sign-in is saved only when it says whose it is; a late .claude.json is waited for, never filed with no ids.
// Owner words: none (ticket T-0219: "accounts test red at times ... refreshed tokens were filed under another name").
// §1 the account file comes late, new name: saved with its ids; after a refresh and a switch the refreshed token stays in its own slot.
// §2 late file, the browser is on an account saved as work, name "other": wrong_account, nothing written. §3 sign in again to a saved name, late file: saved.
// §4 the account file never comes or names nobody: login_failed after the limit, nothing changed. §5 the wait ends on the ids, not on the command exit.
import './helpers/no-real-home.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openAccounts } from '../src/accounts.mjs';
import { profileServer, cred, bytes, json, tokenIn } from './hnd-t60-signin-box.mjs';

const FAKE = new URL('./fixtures/fake-login-late.sh', import.meta.url).pathname;
async function make(t, more = {}) {
  const profile = await profileServer(t); const dir = mkdtempSync(join(tmpdir(), 'acs-t53-')); const slots = join(dir, 'slots'); const live = join(dir, 'live.json');
  const root = join(dir, 'logins'); const { mkdirSync } = await import('node:fs'); mkdirSync(root);
  const acc = openAccounts({ slotsDir: slots, liveFile: live, loginCommand: ['sh', FAKE], profileUrl: profile.url, profileTimeoutMs: 5000, loginRoot: root, finishTimeoutMs: 20_000, ...more });
  t.after(() => { acc.stopLogins(); rmSync(dir, { recursive: true, force: true }); });
  const e = { acc, slots, live, slot: (n) => join(slots, `${n}.json`), metaOf: (n) => json(join(slots, `${n}.meta`)),
    names: () => readdirSync(slots).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort(),
    all: () => JSON.stringify(readdirSync(slots).filter((f) => !f.includes('.lock')).sort().map((f) => [f, bytes(join(slots, f))])) + bytes(live) };
  e.sign = async (name, env, how = {}) => {
    const keep = {}; for (const k of Object.keys(env)) keep[k] = process.env[k]; Object.assign(process.env, env);
    try { const { id } = await acc.startLogin(name); return await acc.finishLogin(id, 'good-code', how); }
    finally { for (const [k, v] of Object.entries(keep)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
  };
  return e;
}
const code = async (w) => { try { await w(); return null; } catch (x) { if (!x?.code) throw x; return x.code; } };
const NO_GAP = { STUB_GAP: '', STUB_NO_WHO: '', STUB_EMPTY_WHO: '', STUB_STAY: '', STUB_TAG: '' };
const env = (o) => ({ ...NO_GAP, ...o });

test('ACS-T53 §1 a late account file: the sign-in is saved with its ids and a refreshed token stays in its own slot', async (t) => {
  const e = await make(t); await e.sign('home', env({ STUB_WHO: 'home' }));
  const r = await e.sign('work', env({ STUB_WHO: 'work', STUB_GAP: '1' })); assert.equal(r.name, 'work');
  assert.equal(e.metaOf('work').ids.length > 0, true);
  await e.acc.use('work'); writeFileSync(e.live, cred('tok-work-refreshed')); await e.acc.use('home'); await e.acc.use('work');
  assert.deepEqual([tokenIn(e.slot('work')), e.names().filter((n) => n.startsWith('before-desk-'))], ['tok-work-refreshed', []]);
});

test('ACS-T53 §2 late file, the browser is on the account saved as work, name other: wrong_account, nothing written', async (t) => {
  const e = await make(t); await e.sign('work', env({ STUB_WHO: 'work' })); const before = e.all();
  assert.equal(await code(() => e.sign('other', env({ STUB_WHO: 'work', STUB_GAP: '1' }))), 'wrong_account');
  assert.deepEqual([existsSync(e.slot('other')), existsSync(join(e.slots, 'other.meta')), e.all() === before], [false, false, true]);
});

test('ACS-T53 §3 sign in again to a saved name, late file: saved, not refused', async (t) => {
  const e = await make(t); await e.sign('work', env({ STUB_WHO: 'work' }));
  await e.sign('work', env({ STUB_WHO: 'work', STUB_GAP: '1', STUB_TAG: 'again' })); assert.equal(tokenIn(e.slot('work')), 'tok-work-again');
});

test('ACS-T53 §4 the account file never comes or names nobody: login_failed after the limit, nothing changed', async (t) => {
  for (const [what, k] of [['none', 'STUB_NO_WHO'], ['empty', 'STUB_EMPTY_WHO']]) for (const name of ['fresh', 'work']) {
    const e = await make(t, { whoTimeoutMs: 500 }); await e.sign('work', env({ STUB_WHO: 'work' })); writeFileSync(e.live, cred('tok-live')); const before = e.all(); const t0 = Date.now();
    assert.equal(await code(() => e.sign(name, env({ STUB_WHO: name, [k]: '1', STUB_STAY: '1' }))), 'login_failed', `${what} ${name}`);
    const ms = Date.now() - t0; assert.ok(ms >= 400 && ms < 4000, `${what} ${name}: ${ms} ms`); assert.equal(e.all(), before, `${what} ${name}`);
    assert.equal(name === 'fresh' ? existsSync(e.slot('fresh')) || existsSync(join(e.slots, 'fresh.meta')) : false, false);
  }
  const e = await make(t); const t0 = Date.now(); assert.equal(await code(() => e.sign('fresh', env({ STUB_WHO: 'fresh', STUB_NO_WHO: '1' }))), 'login_failed'); assert.ok(Date.now() - t0 < 3000); assert.equal(existsSync(e.slot('fresh')), false);
});

test('ACS-T53 §5 the wait ends on the ids, not on the command exit', async (t) => {
  const e = await make(t, { finishTimeoutMs: 20_000 }); const t0 = Date.now(); await e.sign('work', env({ STUB_WHO: 'work', STUB_STAY: '1' }));
  assert.ok(Date.now() - t0 < 4000); assert.equal(e.metaOf('work').ids.length > 0, true);
});
