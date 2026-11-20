// Seam: the accounts functions behind the board's Accounts page. The real sign-in command is replaced
// by a stand-in script that behaves the same way: prints a link, waits for a code, writes the sign-in files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openAccounts } from '../src/accounts.mjs';

const STUB = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'fake-login.sh');
const code = (c) => (e) => e.code === c;
// Stand-in for Anthropic's profile endpoint: a token 'tok-<name>[-anything]' belongs to account <name>.
// 'tok-down...' answers 500, 'tok-slow...' never answers, a token not starting with tok- is 401. Fake tokens only.
const asked = [];
const profile = createServer((req, res) => {
  const tok = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? ''; asked.push(tok);
  if (req.url !== '/api/oauth/profile') { res.writeHead(404); return res.end(); }
  if (tok.startsWith('tok-slow')) return;
  if (tok.startsWith('tok-down')) { res.writeHead(500); return res.end('{}'); }
  const who = /^tok-([a-z0-9]+)/.exec(tok)?.[1]; if (!who) { res.writeHead(401); return res.end('{}'); }
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ account: { uuid: `uuid-${who}`, email: `${who}@example.com` }, organization: { uuid: 'org-1' } }));
});
await new Promise((r) => profile.listen(0, '127.0.0.1', r)); profile.unref();
const PROFILE_URL = `http://127.0.0.1:${profile.address().port}/api/oauth/profile`;
function fresh() {
  const dir = mkdtempSync(join(tmpdir(), 'desk-acc-'));
  const live = join(dir, 'live.credentials.json');
  return { live, slots: join(dir, 'slots'),
    acc: openAccounts({ slotsDir: join(dir, 'slots'), liveFile: live, loginCommand: ['sh', STUB], profileUrl: PROFILE_URL, profileTimeoutMs: 300 }) };
}
const cred = (t, extra = {}) => JSON.stringify({ claudeAiOauth: { accessToken: t, refreshToken: `ref-${t}`, ...extra } });
const files = (slots) => readdirSync(slots).filter((f) => f.includes('.json'));
const everywhere = (slots, live) => files(slots).map((f) => readJson(join(slots, f))?.claudeAiOauth?.accessToken).concat(readJson(live)?.claudeAiOauth?.accessToken);
const readJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };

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

test('switching keeps the newest tokens of the account left behind, filed by who the profile says they belong to', async () => {
  const { acc, live, slots } = fresh();
  await add(acc, 'work'); await add(acc, 'personal');
  await acc.use('work');
  assert.equal(token(live), 'tok-work');
  writeFileSync(live, cred('tok-work-refreshed'));
  await acc.use('personal');
  assert.equal(token(live), 'tok-personal');
  assert.equal(token(join(slots, 'work.json')), 'tok-work-refreshed');
  assert.deepEqual(acc.list().map((a) => [a.name, a.active]), [['personal', true], ['work', false]]);
});

test('odd names and unknown accounts are refused', async () => {
  const { acc, live } = fresh();
  await assert.rejects(acc.startLogin('../etc'), code('bad_name'));
  await assert.rejects(acc.use('nobody'), code('no_account'));
  assert.equal(existsSync(live), false);
});

test('the profile is asked once per switch, with the live token only', async () => {
  const { acc, live } = fresh();
  await add(acc, 'a'); await add(acc, 'b'); await acc.use('a');
  writeFileSync(live, cred('tok-a-refreshed')); asked.length = 0;
  await acc.use('b');
  assert.deepEqual(asked, ['tok-a-refreshed']);
});

test('a sign-in the desk never saved is kept in its own slot, labelled with its account', async () => {
  const { acc, live, slots } = fresh();
  await add(acc, 'work');
  writeFileSync(live, cred('tok-before'));                                         // signed in by hand before the desk knew any account
  await acc.use('work');
  const kept = acc.list().filter((x) => x.name.startsWith('before-desk-'));
  assert.deepEqual(kept.map((x) => x.email), ['b***@example.com']);
  assert.equal(token(join(slots, `${kept[0].name}.json`)), 'tok-before');
  writeFileSync(live, cred('tok-before-again')); await acc.use('work');           // the same account again joins that slot
  assert.equal(acc.list().filter((x) => x.name.startsWith('before-desk-')).length, 1);
  assert.equal(token(join(slots, `${kept[0].name}.json`)), 'tok-before-again');
});

test('checker repro acc-misfile: a hand sign-in as A while B is current goes to A, and B keeps its tokens', async () => {
  const { acc, live, slots } = fresh();
  await add(acc, 'a'); await add(acc, 'b'); await acc.use('a'); await acc.use('b');
  writeFileSync(live, cred('tok-a-hand')); await acc.use('a');
  assert.deepEqual([token(join(slots, 'a.json')), token(join(slots, 'b.json')), token(live)], ['tok-a-hand', 'tok-b', 'tok-a-hand']);
  await acc.use('b'); assert.equal(token(live), 'tok-b');
});

test('checker repro acc2: six refresh-and-switch loops never put the wrong account live or lose a token', async () => {
  const { acc, live, slots } = fresh();
  await add(acc, 'a'); await add(acc, 'b'); await acc.use('a'); await acc.use('b');
  writeFileSync(live, cred('tok-a-hand')); await acc.use('a');
  await acc.use('b'); assert.equal(token(live), 'tok-b');
  for (let i = 0; i < 6; i++) { writeFileSync(live, cred(`tok-b-ref${i}`)); await acc.use('a'); assert.equal(token(live).startsWith('tok-a'), true); await acc.use('b'); }
  assert.equal(token(join(slots, 'b.json')), 'tok-b-ref5');
  assert.ok(everywhere(slots, live).includes('tok-b-ref5'));
});

test('no profile answer means no switch, and nothing changes', async () => {
  for (const [tok, extra] of [['tok-down-1', {}], ['tok-slow-1', {}], ['bad-token', {}], ['tok-a-old', { expiresAt: Date.now() - 1000 }]]) {
    const { acc, live, slots } = fresh(); await add(acc, 'a'); await add(acc, 'b'); await acc.use('a');
    writeFileSync(live, cred(tok, extra)); const before = files(slots).sort().join();
    asked.length = 0;
    await assert.rejects(acc.use('b'), code('profile_unavailable'), tok);
    assert.deepEqual([token(live), files(slots).sort().join(), acc.list().find((x) => x.active).name], [tok, before, 'a'], tok);
    if (extra.expiresAt) assert.deepEqual(asked, []); // an expired token is not sent, and never refreshed
  }
});

test('a slot holding another account\'s tokens is never put live', async () => {
  const { acc, live, slots } = fresh(); await add(acc, 'a'); await add(acc, 'b');
  writeFileSync(join(slots, 'b.json'), readFileSync(join(slots, 'a.json')));       // copied by hand, or by another tool
  await assert.rejects(acc.use('b'), code('wrong_account'));
  assert.equal(existsSync(live), false);
});

test('a sign-in command that stops reading does not take the desk down', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-acc-'));
  const acc = openAccounts({ slotsDir: join(dir, 'slots'), liveFile: join(dir, 'live.json'), finishTimeoutMs: 300, profileUrl: PROFILE_URL,
    loginCommand: ['sh', '-c', 'exec 0<&-; echo "visit https://claude.example/oauth?state=abc"; sleep 2'] });
  const { id } = await acc.startLogin('work');                                     // the link comes after input is closed
  await assert.rejects(acc.finishLogin(id, 'good-code'), code('login_failed'));     // the pipe error lands while it waits for tokens
});

test('a live sign-in file the desk cannot read is kept, not overwritten', async () => {
  for (const content of ['{broken', JSON.stringify({ claudeAiOauth: { refreshToken: 'ref-only' } })]) {
    const { acc, live, slots } = fresh(); await add(acc, 'a');
    writeFileSync(live, content);
    await acc.use('a');
    const kept = files(slots).filter((f) => f.startsWith('before-desk-') && f.endsWith('.json')).map((f) => readFileSync(join(slots, f), 'utf8'));
    assert.deepEqual(kept, [content]);
    const broken = acc.list().find((x) => x.name.startsWith('before-desk-'));
    await assert.rejects(acc.use(broken.name), code('no_account'));
  }
});

test('history drops old copies beyond five only when their tokens are kept elsewhere, never the only copy', async () => {
  const { acc, live, slots } = fresh();
  await add(acc, 'a'); await add(acc, 'b'); await acc.use('a');
  for (let i = 0; i < 7; i++) writeFileSync(join(slots, `a.json.prev-2026010100000000${i}-dup`), cred('tok-a-dup'));
  writeFileSync(join(slots, 'a.json.prev-20250101000000000-only'), cred('tok-a-ancient'));
  writeFileSync(join(slots, 'a.json'), cred('tok-a-mid'));
  writeFileSync(live, cred('tok-a-refreshed'));
  await acc.use('b');
  const prev = files(slots).filter((f) => f.startsWith('a.json.prev-'));
  assert.ok(prev.some((f) => f.endsWith('-only')), 'the only copy of tok-a-ancient was dropped');
  assert.ok(everywhere(slots, live).includes('tok-a-mid'));
  assert.ok(prev.length <= 6, `${prev.length} copies kept`);
});

test('two switches at once run one after the other, so no slot takes another account\'s tokens', async () => {
  const { acc, live, slots } = fresh();
  await add(acc, 'a'); await add(acc, 'b'); await add(acc, 'x'); await acc.use('x');
  writeFileSync(live, cred('tok-x-refreshed'));
  await Promise.all([acc.use('a'), acc.use('b')]);
  assert.deepEqual([token(join(slots, 'x.json')), token(join(slots, 'a.json')), token(join(slots, 'b.json')), token(live)], ['tok-x-refreshed', 'tok-a', 'tok-b', 'tok-b']);
});

test('a slot saved without account ids still gets its refreshed tokens back, and learns its ids', async () => {
  const { acc, live, slots } = fresh();
  await add(acc, 'work'); await add(acc, 'home');
  writeFileSync(join(slots, 'work.meta'), JSON.stringify({ email: 'w***@example.com' }));   // saved by the cc-account command: no ids
  await acc.use('work'); writeFileSync(live, cred('tok-work-refreshed'));
  await acc.use('home');
  assert.equal(token(join(slots, 'work.json')), 'tok-work-refreshed');
  assert.equal(files(slots).filter((f) => f.startsWith('before-desk-')).length, 0);
  assert.ok(JSON.parse(readFileSync(join(slots, 'work.meta'), 'utf8')).ids.length > 0);
});

test('when a kept slot and a named one share an account, the named one gets the fresh tokens', async () => {
  const { acc, live, slots } = fresh();
  await add(acc, 'home');
  writeFileSync(live, cred('tok-zed-hand')); await acc.use('home');               // kept as before-desk-..., ids of zed
  await add(acc, 'zed'); await acc.use('zed');
  writeFileSync(live, cred('tok-zed-refreshed')); await acc.use('home');
  assert.equal(token(join(slots, 'zed.json')), 'tok-zed-refreshed');
});
