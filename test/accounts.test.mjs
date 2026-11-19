// Seam: the accounts functions behind the board's Accounts page. The real sign-in command is replaced
// by a stand-in script that behaves the same way: prints a link, waits for a code, writes the sign-in files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, statSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openAccounts } from '../src/accounts.mjs';

const STUB = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'fake-login.sh');
const code = (c) => (e) => e.code === c;
function fresh() {
  const dir = mkdtempSync(join(tmpdir(), 'desk-acc-'));
  const live = join(dir, 'live.credentials.json');
  return { live, slots: join(dir, 'slots'), liveAccount: join(dir, 'claude.json'),
    acc: openAccounts({ slotsDir: join(dir, 'slots'), liveFile: live, liveAccountFile: join(dir, 'claude.json'), loginCommand: ['sh', STUB] }) };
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
  const acc = openAccounts({ slotsDir: join(dir, 'slots'), liveFile: join(dir, 'live.json'), liveAccountFile: join(dir, 'claude.json'), finishTimeoutMs: 300,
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

const slotTokens = (slots) => readdirSync(slots).filter((f) => /\.json(\.prev-.*)?$/.test(f)).map((f) => token(join(slots, f)));
const handSignIn = (liveAccount, live, who, tok, uuid) => {
  writeFileSync(liveAccount, JSON.stringify({ oauthAccount: { emailAddress: `${who}@example.com`, ...(uuid ? { accountUuid: uuid } : {}) } }));
  writeFileSync(live, JSON.stringify({ claudeAiOauth: { accessToken: tok, refreshToken: `ref-${tok}` } }));
};

test('the first switch after an upgrade still gives a refreshed sign-in back to the current account', async () => {
  const { acc, live, slots, liveAccount } = fresh();
  await add(acc, 'a'); await add(acc, 'c'); acc.use('a');
  for (const n of ['a', 'c']) writeFileSync(join(slots, `${n}.meta`), JSON.stringify({ email: `${n[0]}***@example.com` })); // saved by the old version: no ids
  rmSync(join(slots, '.current-seen'), { force: true });
  writeFileSync(liveAccount, JSON.stringify({ oauthAccount: { emailAddress: 'a@example.com' } }));
  writeFileSync(live, JSON.stringify({ claudeAiOauth: { accessToken: 'tok-a-refreshed', refreshToken: 'ref-a-rotated' } }));
  acc.use('c');
  assert.equal(token(join(slots, 'a.json')), 'tok-a-refreshed');
});

test('a second hand sign-in to the same unsaved account loses no saved tokens', async () => {
  const { acc, live, slots, liveAccount } = fresh();
  await add(acc, 'a'); await add(acc, 'c'); acc.use('a');
  handSignIn(liveAccount, live, 'd', 'tok-d'); acc.use('c');
  handSignIn(liveAccount, live, 'd', 'tok-d2'); acc.use('a');
  const all = slotTokens(slots);
  for (const tok of ['tok-a', 'tok-c', 'tok-d', 'tok-d2']) assert.ok(all.includes(tok), `${tok} lost; slots hold ${all}`);
});

test('a hand sign-in is matched to its saved account by email even when only one side has an account id', async () => {
  const { acc, live, slots, liveAccount } = fresh();
  await add(acc, 'a'); await add(acc, 'b'); await add(acc, 'c'); acc.use('a');
  handSignIn(liveAccount, live, 'b', 'tok-b-new', 'uuid-b'); acc.use('c');
  assert.deepEqual([token(join(slots, 'a.json')), token(join(slots, 'b.json'))], ['tok-a', 'tok-b-new']);
});

test('a hand sign-in kept apart is labelled, and the next one to that account joins it', async () => {
  const { acc, live, slots, liveAccount } = fresh();
  await add(acc, 'a'); await add(acc, 'c'); acc.use('a');
  handSignIn(liveAccount, live, 'd', 'tok-d'); acc.use('c');
  const kept = acc.list().filter((x) => x.name.startsWith('before-desk-'));
  assert.deepEqual(kept.map((x) => x.email), ['d***@example.com']);
  writeFileSync(liveAccount, JSON.stringify({ oauthAccount: { emailAddress: 'c@example.com' } })); acc.use('a'); // Claude named c again
  handSignIn(liveAccount, live, 'd', 'tok-d3'); acc.use('c');
  assert.equal(acc.list().filter((x) => x.name.startsWith('before-desk-')).length, 1);
  assert.equal(token(join(slots, `${kept[0].name}.json`)), 'tok-d3');
});

test('a hand sign-in to a saved account while another is current never costs that other account its tokens', async () => {
  const { acc, live, slots, liveAccount } = fresh();
  await add(acc, 'a'); await add(acc, 'b');
  writeFileSync(liveAccount, JSON.stringify({ oauthAccount: { emailAddress: 'a@example.com' } }));   // .claude.json says a, and stays so
  acc.use('a'); acc.use('b');
  writeFileSync(live, JSON.stringify({ claudeAiOauth: { accessToken: 'tok-a-hand', refreshToken: 'ref-a-hand' } })); // signed in by hand as a
  acc.use('a'); // looks like a refresh of b (.claude.json unchanged), so it is filed under b and b's copy kept as history
  acc.use('b');
  writeFileSync(live, JSON.stringify({ claudeAiOauth: { accessToken: 'tok-b-refreshed', refreshToken: 'ref-b-rotated' } }));
  acc.use('a');
  const all = readdirSync(slots).filter((f) => f.includes('.json')).map((f) => token(join(slots, f)));
  for (const tok of ['tok-b', 'tok-a-hand', 'tok-b-refreshed']) assert.ok(all.includes(tok), `${tok} gone; slots hold ${all}`);
});

test('a live sign-in file the desk cannot read is kept, not overwritten', async () => {
  for (const content of ['{broken', JSON.stringify({ claudeAiOauth: { refreshToken: 'ref-only' } })]) {
    const { acc, live, slots } = fresh(); await add(acc, 'a');
    writeFileSync(live, content);
    acc.use('a');
    const kept = readdirSync(slots).filter((f) => f.startsWith('before-desk-') && f.endsWith('.json')).map((f) => readFileSync(join(slots, f), 'utf8'));
    assert.deepEqual(kept, [content]);
  }
});

test('a routine refresh of the current account stays with it even though .claude.json still names the one before', async () => {
  const { acc, live, slots, liveAccount } = fresh();
  await add(acc, 'a'); await add(acc, 'b');
  writeFileSync(liveAccount, JSON.stringify({ oauthAccount: { emailAddress: 'a@example.com' } }));   // not rewritten by a desk switch
  acc.use('a'); acc.use('b');
  writeFileSync(live, JSON.stringify({ claudeAiOauth: { accessToken: 'tok-b-refreshed', refreshToken: 'ref-b-rotated' } }));
  acc.use('a');
  assert.deepEqual([token(join(slots, 'a.json')), token(join(slots, 'b.json')), token(live)], ['tok-a', 'tok-b-refreshed', 'tok-a']);
});

test('history drops old copies beyond five only when their tokens are kept elsewhere', async () => {
  const { acc, live, slots } = fresh();
  await add(acc, 'a'); await add(acc, 'b'); acc.use('a');
  const same = readFileSync(join(slots, 'a.json'));
  for (let i = 0; i < 7; i++) writeFileSync(join(slots, `a.json.prev-2026010100000000${i}-dup`), same);       // seven old copies of what a.json holds
  writeFileSync(join(slots, 'a.json.prev-20250101000000000-only'), JSON.stringify({ claudeAiOauth: { accessToken: 'tok-a-ancient' } }));
  writeFileSync(live, JSON.stringify({ claudeAiOauth: { accessToken: 'tok-a-refreshed', refreshToken: 'ref-x' } }));
  acc.use('b');                                                                                              // a guess: keeps a's copy
  const prev = readdirSync(slots).filter((f) => f.startsWith('a.json.prev-'));
  assert.ok(prev.some((f) => f.endsWith('-only')), 'the only copy of tok-a-ancient was dropped');
  assert.equal(prev.length, 6); // five newest, plus the oldest because nothing else holds it
});

test('a kept sign-in with no usable tokens is not put live again, and a kept hand sign-in keeps its plan', async () => {
  const { acc, live, slots, liveAccount } = fresh(); await add(acc, 'a');
  writeFileSync(live, '{broken'); acc.use('a');
  const broken = acc.list().find((x) => x.name.startsWith('before-desk-'));
  assert.throws(() => acc.use(broken.name), code('no_account'));
  assert.equal(token(live), 'tok-a');
  acc.use('a');
  writeFileSync(liveAccount, JSON.stringify({ oauthAccount: { emailAddress: 'd@example.com', planDisplayName: 'Max 20x' } }));
  writeFileSync(live, JSON.stringify({ claudeAiOauth: { accessToken: 'tok-d', refreshToken: 'ref-d' } })); acc.use('a');
  assert.deepEqual(acc.list().filter((x) => x.email === 'd***@example.com').map((x) => x.plan), ['Max 20x']);
});

test('the history cap never drops the only copy of some tokens', async () => {
  const { acc, live, slots, liveAccount } = fresh();
  await add(acc, 'a'); await add(acc, 'b');
  writeFileSync(liveAccount, JSON.stringify({ oauthAccount: { emailAddress: 'a@example.com' } }));
  acc.use('a'); acc.use('b');
  writeFileSync(live, JSON.stringify({ claudeAiOauth: { accessToken: 'tok-a-hand', refreshToken: 'ref-a-hand' } })); acc.use('a');
  acc.use('b');
  for (let i = 0; i < 6; i++) { writeFileSync(live, JSON.stringify({ claudeAiOauth: { accessToken: `tok-ref${i}`, refreshToken: `ref-ref${i}` } })); acc.use('a'); acc.use('b'); }
  const files = readdirSync(slots).filter((f) => f.includes('.json')).map((f) => token(join(slots, f))).concat(token(live));
  for (const tok of ['tok-b', 'tok-a-hand', ...Array.from({ length: 6 }, (_, i) => `tok-ref${i}`)]) assert.ok(files.includes(tok), `${tok} in no file`);
});

test('a copy counts as kept only when another history copy holds the same tokens', async () => {
  const { acc, live, slots } = fresh();
  await add(acc, 'a'); await add(acc, 'b'); await add(acc, 'c'); acc.use('a');
  const cred = (t, exp) => JSON.stringify({ claudeAiOauth: { accessToken: t, refreshToken: `ref-${t}`, expiresAt: exp } });
  for (let i = 0; i < 5; i++) writeFileSync(join(slots, `a.json.prev-2099010100000000${i}-ahead`), cred(`tok-future${i}`, 1));   // clock behind these
  writeFileSync(join(slots, 'a.json.prev-20250101000000000-inc'), readFileSync(join(slots, 'c.json')));                          // same tokens as slot c only
  writeFileSync(join(slots, 'a.json.prev-20250101000000001-dup1'), cred('tok-twice', 1));
  writeFileSync(join(slots, 'a.json.prev-20250101000000002-dup2'), cred('tok-twice', 2));                                         // same tokens, other expiry
  writeFileSync(join(slots, 'a.json'), cred('tok-only', 1));
  writeFileSync(live, cred('tok-a-refreshed', 1));
  acc.use('b');
  const all = readdirSync(slots).filter((f) => f.includes('.json')).map((f) => token(join(slots, f)));
  for (const t of ['tok-only', 'tok-c', 'tok-twice', 'tok-future0']) assert.ok(all.includes(t), `${t} in no file`);
  assert.equal(all.filter((t) => t === 'tok-twice').length, 1);  // one of the two copies of the same tokens went
});
