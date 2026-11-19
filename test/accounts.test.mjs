// Seam: the accounts functions behind the board's Accounts page. The real sign-in command is replaced
// by a stand-in script that behaves the same way: prints a link, waits for a code, writes the sign-in files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openAccounts } from '../src/accounts.mjs';

const STUB = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'fake-login.sh');
const code = (c) => (e) => e.code === c;
function fresh() {
  const dir = mkdtempSync(join(tmpdir(), 'desk-acc-'));
  const live = join(dir, 'live.credentials.json');
  return { live, slots: join(dir, 'slots'), acc: openAccounts({ slotsDir: join(dir, 'slots'), liveFile: live, loginCommand: ['sh', STUB] }) };
}
async function add(acc, name) {
  process.env.STUB_WHO = name;
  const { id, url } = await acc.startLogin(name);
  return { url, account: await acc.finishLogin(id, 'good-code') };
}
const token = (file) => JSON.parse(readFileSync(file, 'utf8')).claudeAiOauth.accessToken;

test('an account is added with a sign-in link and a pasted code, and its secrets never leave the box', async () => {
  const { acc, slots } = fresh();
  const { url, account } = await add(acc, 'work');
  assert.equal(url, 'https://claude.example/oauth?state=abc');
  assert.deepEqual([account.name, account.plan, account.email], ['work', 'Max 20x', 'w***@example.com']);
  assert.deepEqual(acc.list().map((a) => a.name), ['work']);
  assert.doesNotMatch(JSON.stringify(acc.list()), /tok-|ref-/);
  assert.equal(token(join(slots, 'work.json')), 'tok-work');
  assert.equal(statSync(join(slots, 'work.json')).mode & 0o777, 0o600);
});

test('a wrong code adds nothing', async () => {
  const { acc } = fresh(); process.env.STUB_WHO = 'work';
  const { id } = await acc.startLogin('work');
  await assert.rejects(acc.finishLogin(id, 'bad-code'), code('login_failed'));
  assert.deepEqual(acc.list(), []);
  await assert.rejects(acc.finishLogin(id, 'good-code'), code('no_login'));
});

test('switching swaps only the sign-in and keeps the newest tokens of the account left behind', async () => {
  const { acc, live, slots } = fresh();
  await add(acc, 'work'); await add(acc, 'personal');
  acc.use('work');
  assert.equal(token(live), 'tok-work');
  writeFileSync(live, JSON.stringify({ claudeAiOauth: { accessToken: 'tok-work-refreshed', subscriptionType: 'max' } }));
  acc.use('personal');
  assert.equal(token(live), 'tok-personal');
  assert.equal(token(join(slots, 'work.json')), 'tok-work-refreshed');
  assert.deepEqual(acc.list().map((a) => [a.name, a.active]), [['personal', true], ['work', false]]);
});

test('odd names and unknown accounts are refused', async () => {
  const { acc, live } = fresh();
  await assert.rejects(acc.startLogin('../etc'), code('bad_name'));
  assert.throws(() => acc.use('nobody'), code('no_account'));
  assert.equal(existsSync(live), false);
});

const creds = (tok) => JSON.stringify({ claudeAiOauth: { accessToken: `tok-${tok}`, refreshToken: `ref-${tok}`, subscriptionType: 'max' } });

test('the first switch keeps the sign-in that was live before the desk knew any account', async () => {
  const { acc, live, slots } = fresh();
  await add(acc, 'work');
  writeFileSync(live, creds('before'));                                           // signed in by hand, no .current yet
  acc.use('work');
  assert.equal(token(live), 'tok-work');
  const kept = readdirSync(slots).filter((f) => f.endsWith('.json')).map((f) => token(join(slots, f)));
  assert.ok(kept.includes('tok-before'), `old tokens lost; slots hold ${kept}`);
});

test('a switch never files the live sign-in under an account it does not belong to', async () => {
  const { acc, live, slots } = fresh();
  await add(acc, 'a'); await add(acc, 'b'); await add(acc, 'c');
  acc.use('a');
  writeFileSync(live, readFileSync(join(slots, 'b.json')));                       // someone signed in as B by hand
  acc.use('c');
  assert.equal(token(join(slots, 'a.json')), 'tok-a');
  assert.equal(token(live), 'tok-c');
});

test('a sign-in command that stops reading does not take the desk down', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-acc-'));
  const acc = openAccounts({ slotsDir: join(dir, 'slots'), liveFile: join(dir, 'live.json'), finishTimeoutMs: 300,
    loginCommand: ['sh', '-c', 'exec 0<&-; echo "visit https://claude.example/oauth?state=abc"; sleep 2'] });
  const { id } = await acc.startLogin('work');                                     // the link comes after input is closed
  await assert.rejects(acc.finishLogin(id, 'good-code'), code('login_failed'));     // the pipe error lands while it waits for tokens
});

test('a hand sign-in to an account the desk never saved is kept apart, not filed under the current one', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-acc-')); const live = join(dir, 'live.json'); const liveAccount = join(dir, 'claude.json'); const slots = join(dir, 'slots');
  const acc = openAccounts({ slotsDir: slots, liveFile: live, liveAccountFile: liveAccount, loginCommand: ['sh', STUB] });
  await add(acc, 'a'); await add(acc, 'c');
  acc.use('a');
  writeFileSync(liveAccount, JSON.stringify({ oauthAccount: { emailAddress: 'd@example.com', accountUuid: 'uuid-d' } }));
  writeFileSync(live, JSON.stringify({ claudeAiOauth: { accessToken: 'tok-d', refreshToken: 'ref-d' } }));  // `claude auth login` as D by hand
  acc.use('c');
  assert.equal(token(join(slots, 'a.json')), 'tok-a');
  const kept = readdirSync(slots).filter((f) => f.startsWith('before-desk-') && f.endsWith('.json')).map((f) => token(join(slots, f)));
  assert.deepEqual(kept, ['tok-d']);
  assert.equal(token(live), 'tok-c');
});

test('a refreshed sign-in of the current account still goes back to it when the account file has not changed', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-acc-')); const live = join(dir, 'live.json'); const liveAccount = join(dir, 'claude.json'); const slots = join(dir, 'slots');
  writeFileSync(liveAccount, JSON.stringify({ oauthAccount: { emailAddress: 'old@example.com', accountUuid: 'uuid-old' } })); // stale: not rewritten on a switch
  const acc = openAccounts({ slotsDir: slots, liveFile: live, liveAccountFile: liveAccount, loginCommand: ['sh', STUB] });
  await add(acc, 'a'); await add(acc, 'c');
  acc.use('a');
  writeFileSync(live, JSON.stringify({ claudeAiOauth: { accessToken: 'tok-a-refreshed', refreshToken: 'ref-a-rotated' } }));
  acc.use('c');
  assert.equal(token(join(slots, 'a.json')), 'tok-a-refreshed');
});

test('a hand sign-in to a saved account goes back to that account', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-acc-')); const live = join(dir, 'live.json'); const liveAccount = join(dir, 'claude.json'); const slots = join(dir, 'slots');
  const acc = openAccounts({ slotsDir: slots, liveFile: live, liveAccountFile: liveAccount, loginCommand: ['sh', STUB] });
  await add(acc, 'a'); await add(acc, 'b'); await add(acc, 'c');
  acc.use('a');
  writeFileSync(liveAccount, JSON.stringify({ oauthAccount: { emailAddress: 'b@example.com' } }));
  writeFileSync(live, JSON.stringify({ claudeAiOauth: { accessToken: 'tok-b-new', refreshToken: 'ref-b-new' } }));
  acc.use('c');
  assert.deepEqual([token(join(slots, 'a.json')), token(join(slots, 'b.json'))], ['tok-a', 'tok-b-new']);
});
