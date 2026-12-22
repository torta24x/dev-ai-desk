// Seam: the accounts functions behind the board's Accounts page. The real sign-in command is replaced
// by a stand-in script that behaves the same way: prints a link, waits for a code, writes the sign-in files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, statSync, readdirSync, symlinkSync, lstatSync, rmSync, mkdirSync, chmodSync } from 'node:fs';
import { createHash } from 'node:crypto';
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
  if (tok.startsWith('tok-lag')) { setTimeout(() => { res.writeHead(200); res.end(JSON.stringify({ account: { uuid: 'uuid-lag', email: 'lag@example.com' } })); }, 250); return; }
  if (tok.startsWith('tok-redirect')) { res.writeHead(302, { location: `http://127.0.0.1:${elsewhere.address().port}/steal` }); return res.end(); }
  if (tok.startsWith('tok-weird')) { res.writeHead(200); return res.end(JSON.stringify({ account: { uuid: ['u'], email: { a: 1 } } })); }
  const uu = /-u([a-z0-9]+)$/.exec(tok)?.[1]; // tok-<name>-u<uuid>: same email, another account id
  if (tok.startsWith('tok-down')) { res.writeHead(500); return res.end('{}'); }
  const who = /^tok-([a-z0-9]+)/.exec(tok)?.[1]; if (!who) { res.writeHead(401); return res.end('{}'); }
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ account: { uuid: uu ? `uuid-${uu}` : `uuid-${who}`, email: `${who}@example.com` }, organization: { uuid: 'org-1' } }));
});
const stolen = []; // what a second host would see if a redirect were followed
const elsewhere = createServer((req, res) => { stolen.push(req.headers.authorization ?? 'none'); res.end(JSON.stringify({ account: { uuid: 'uuid-b', email: 'b@example.com' } })); });
await new Promise((r) => elsewhere.listen(0, '127.0.0.1', r)); elsewhere.unref();
await new Promise((r) => profile.listen(0, '127.0.0.1', r)); profile.unref();
const PROFILE_URL = `http://127.0.0.1:${profile.address().port}/api/oauth/profile`;
// Δ 2026-12-22 (CI run 50953153791, main red): 2 s, not 300 ms; a late first answer on a busy runner read as "not confirmed".
function fresh() {
  const dir = mkdtempSync(join(tmpdir(), 'desk-acc-'));
  const live = join(dir, 'live.credentials.json');
  return { live, slots: join(dir, 'slots'),
    acc: openAccounts({ slotsDir: join(dir, 'slots'), liveFile: live, loginCommand: ['sh', STUB], profileUrl: PROFILE_URL, profileTimeoutMs: 2000 }) };
}
const cred = (t, extra = {}) => JSON.stringify({ claudeAiOauth: { accessToken: t, refreshToken: `ref-${t}`, expiresAt: Date.now() + 3_600_000, ...extra } });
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

test('a slot saved without account ids is never guessed: refreshed tokens it does not hold go to a labelled kept slot', async () => {
  const { acc, live, slots } = fresh();
  await add(acc, 'work'); await add(acc, 'home');
  writeFileSync(join(slots, 'work.meta'), JSON.stringify({ email: 'w***@example.com' }));   // saved by the cc-account command: no ids
  await acc.use('work'); writeFileSync(live, cred('tok-work-refreshed'));
  await acc.use('home');
  assert.equal(token(join(slots, 'work.json')), 'tok-work');
  const kept = acc.list().filter((x) => x.name.startsWith('before-desk-'));
  assert.deepEqual(kept.map((x) => x.email), ['w***@example.com']);
  assert.equal(token(join(slots, `${kept[0].name}.json`)), 'tok-work-refreshed');
});

test('when a kept slot and a named one share an account, the named one gets the fresh tokens', async () => {
  const { acc, live, slots } = fresh();
  await add(acc, 'home');
  writeFileSync(live, cred('tok-zed-hand')); await acc.use('home');               // kept as before-desk-..., ids of zed
  await add(acc, 'zed'); await acc.use('zed');
  writeFileSync(live, cred('tok-zed-refreshed')); await acc.use('home');
  assert.equal(token(join(slots, 'zed.json')), 'tok-zed-refreshed');
});

test('round 7 B1: signing in again over a saved account keeps its old tokens', async () => {
  const { acc, slots, live } = fresh(); await add(acc, 'a'); await add(acc, 'b');
  process.env.STUB_WHO = 'b'; const { id } = await acc.startLogin('b');
  writeFileSync(join(slots, 'b.json'), cred('tok-b-only'));                         // the only copy of these tokens
  await acc.finishLogin(id, 'good-code');
  assert.equal(token(join(slots, 'b.json')), 'tok-b');
  assert.ok(everywhere(slots, live).includes('tok-b-only'), 'old tokens of b lost');
});

test('round 7 B2: a hand sign-in to an account with no slot is never filed into a slot saved without ids', async () => {
  const { acc, live, slots } = fresh(); await add(acc, 'a'); await add(acc, 'b');
  writeFileSync(join(slots, 'a.meta'), JSON.stringify({ email: 'a***@example.com' }));    // saved by cc-account: no ids
  await acc.use('a'); writeFileSync(live, cred('tok-c-hand'));
  await acc.use('b');
  assert.equal(token(join(slots, 'a.json')), 'tok-a');
  await acc.use('a'); assert.equal(token(live), 'tok-a');
  assert.ok(acc.list().some((x) => x.name.startsWith('before-desk-') && x.email === 'c***@example.com'));
});

test('round 7 B3: a redirect from the profile endpoint is refused and the token never reaches a second host', async () => {
  const { acc, live, slots } = fresh(); await add(acc, 'a'); await add(acc, 'b'); await acc.use('a');
  writeFileSync(live, cred('tok-redirect-1')); stolen.length = 0;
  await assert.rejects(acc.use('b'), code('profile_unavailable'));
  assert.deepEqual([stolen, token(live)], [[], 'tok-redirect-1']);
});

test('round 7: an expiry that is not a number, or an odd profile answer, refuses without sending or crashing', async () => {
  for (const [tok, extra] of [['tok-a-s', { expiresAt: String(Date.now() + 3_600_000) }], ['tok-a-n', { expiresAt: null }], ['tok-a-x', { expiresAt: undefined }], ['tok-weird-1', {}]]) {
    const { acc, live } = fresh(); await add(acc, 'a'); await add(acc, 'b'); await acc.use('a');
    writeFileSync(live, cred(tok, extra)); asked.length = 0;
    await assert.rejects(acc.use('b'), code('profile_unavailable'), tok);
    if (!tok.startsWith('tok-weird')) assert.deepEqual(asked, [], tok);
  }
});

test('round 7: the same email under another account id is another account', async () => {
  const { acc, live, slots } = fresh(); await add(acc, 'a'); await add(acc, 'b'); await acc.use('a');
  await acc.use('b'); await acc.use('a'); await acc.use('b');                      // b's slot has learnt b's account id
  writeFileSync(live, cred('tok-b-uzzz'));                                         // b's email, a different account id
  await acc.use('a');
  assert.equal(token(join(slots, 'b.json')), 'tok-b');
  assert.ok(acc.list().some((x) => x.name.startsWith('before-desk-')));
});

test('round 7: a sign-in and a switch never interleave', async () => {
  const { acc, live, slots } = fresh(); await add(acc, 'a'); await add(acc, 'b'); await acc.use('a');
  writeFileSync(live, cred('tok-a-r1'));
  process.env.STUB_WHO = 'b'; const { id } = await acc.startLogin('b');
  await Promise.all([acc.use('b'), acc.finishLogin(id, 'good-code')]);
  const ids = JSON.parse(readFileSync(join(slots, 'b.meta'), 'utf8')).ids; const aIds = JSON.parse(readFileSync(join(slots, 'a.meta'), 'utf8')).ids;
  assert.ok(!ids.some((i) => aIds.includes(i)), 'b picked up a\'s ids');
});

test('round 7: a live sign-in file that is a link stays a link, and the file it points to is updated', async () => {
  const { acc, live, slots } = fresh(); await add(acc, 'a'); await add(acc, 'b');
  const real = live + '.real'; writeFileSync(real, readFileSync(join(slots, 'a.json'))); symlinkSync(real, live);
  await acc.use('b');
  assert.equal(lstatSync(live).isSymbolicLink(), true);
  assert.deepEqual([token(real), token(join(slots, 'a.json'))], ['tok-b', 'tok-a']);
});

test('round 7: openAccounts needs a profile URL, so a test can never reach the real one by mistake', () => {
  assert.throws(() => openAccounts({ slotsDir: mkdtempSync(join(tmpdir(), 'desk-acc-')), liveFile: '/nonexistent/x', loginCommand: ['true'] }), /profileUrl/);
});

test('review: a live sign-in file linked into the accounts folder is refused before anything changes', async () => {
  const { acc, live, slots } = fresh(); await add(acc, 'a'); await add(acc, 'b'); await acc.use('a');
  rmSync(live); symlinkSync(join(slots, 'a.json'), live);
  await assert.rejects(acc.use('b'), code('bad_live'));
  assert.equal(token(join(slots, 'a.json')), 'tok-a');
});

test('review: ids saved before prefixes do not let a same-email account with another id take the slot', async () => {
  const { acc, live, slots } = fresh(); await add(acc, 'a'); await add(acc, 'b');
  const h = (x) => createHash('sha256').update(x).digest('hex');
  writeFileSync(join(slots, 'b.meta'), JSON.stringify({ ids: [h('uuid:uuid-b'), h('email:b@example.com')] }));   // old format
  await acc.use('a'); await acc.use('b'); writeFileSync(live, cred('tok-b-uzzz'));
  await acc.use('a');
  assert.equal(token(join(slots, 'b.json')), 'tok-b');
  writeFileSync(join(slots, 'b.json'), readFileSync(join(slots, 'b.json'))); await acc.use('b'); writeFileSync(live, cred('tok-b-r2'));
  await acc.use('a'); assert.equal(token(join(slots, 'b.json')), 'tok-b-r2');   // the same account still matches the old ids
});

test('review: wrong_account follows the same account rule as filing', async () => {
  const { acc, slots } = fresh(); await add(acc, 'x'); await add(acc, 'y');
  writeFileSync(join(slots, 'x.meta'), JSON.stringify({ ids: ['u:' + 'a'.repeat(64), 'e:' + 'c'.repeat(64)], token: JSON.parse(readFileSync(join(slots, 'x.meta'), 'utf8')).token }));
  writeFileSync(join(slots, 'y.meta'), JSON.stringify({ ids: ['u:' + 'b'.repeat(64), 'e:' + 'c'.repeat(64)] }));
  writeFileSync(join(slots, 'y.json'), readFileSync(join(slots, 'x.json')));          // y holds x's tokens; same email, other account
  await assert.rejects(acc.use('y'), code('wrong_account'));
});

test('review: a sign-in cancelled while it waits its turn fails plainly', async () => {
  const { acc, live } = fresh(); await add(acc, 'a'); await add(acc, 'b'); await acc.use('a');
  writeFileSync(live, cred('tok-slow-9'));
  process.env.STUB_WHO = 'b'; const { id } = await acc.startLogin('b');
  const slow = acc.use('b').catch(() => {});
  const finishing = acc.finishLogin(id, 'good-code');
  await new Promise((r) => setTimeout(r, 150)); acc.cancelLogin(id);
  await assert.rejects(finishing, code('login_failed')); await slow;
});

test('round 8: a live folder that is a link into the accounts folder is refused before anything changes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-acc-')); const slots = join(dir, 'acc'); mkdirSync(slots); symlinkSync(slots, join(dir, 'claude'));
  const live = join(dir, 'claude', '.credentials.json');
  const acc = openAccounts({ slotsDir: slots, liveFile: live, loginCommand: ['sh', STUB], profileUrl: PROFILE_URL });
  await add(acc, 'b'); writeFileSync(live, cred('tok-c-hand'));
  await assert.rejects(acc.use('b'), code('bad_live'));
  assert.equal(token(live), 'tok-c-hand');
});

test('round 8: a slot file that is a link is never trusted', async () => {
  const { acc, live, slots } = fresh(); await add(acc, 'a'); await add(acc, 'b'); await acc.use('a');
  rmSync(join(slots, 'b.json')); symlinkSync(live, join(slots, 'b.json'));
  await assert.rejects(acc.use('b'), code('bad_slot'));
  assert.equal(acc.list().find((x) => x.active).name, 'a');
});

test('round 8: a live file that links to a folder is refused plainly, leaves nothing behind, and rewritten metas are owner-only', async () => {
  const { acc, live, slots } = fresh(); await add(acc, 'a');
  mkdirSync(live + '.dir'); symlinkSync(live + '.dir', live);
  await assert.rejects(acc.use('a'), code('bad_live'));
  assert.deepEqual(files(slots).filter((f) => f.startsWith('before-desk-')), []);
  assert.deepEqual(readdirSync(slots).filter((f) => f.endsWith('.meta') && f.startsWith('before-desk-')), []);
  const fresh2 = fresh(); await add(fresh2.acc, 'a'); await add(fresh2.acc, 'b'); chmodSync(join(fresh2.slots, 'a.meta'), 0o644);
  await fresh2.acc.use('a'); writeFileSync(fresh2.live, cred('tok-a-r')); await fresh2.acc.use('b');
  assert.equal(statSync(join(fresh2.slots, 'a.meta')).mode & 0o777, 0o600);
});

test('round 8 review: the current slot is never used through a link', async () => {
  const { acc, live, slots } = fresh(); await add(acc, 'a'); await add(acc, 'b'); await acc.use('a');
  rmSync(join(slots, 'a.meta')); symlinkSync(join(slots, 'b.meta'), join(slots, 'a.meta'));
  const bMeta = readFileSync(join(slots, 'b.meta'), 'utf8');
  writeFileSync(live, cred('tok-b-hand')); await acc.use('b').catch(() => {});
  assert.equal(token(join(slots, 'a.json')), 'tok-a'); assert.equal(readFileSync(join(slots, 'b.meta'), 'utf8').length > 0, true);
  assert.ok(!acc.list().some((x) => x.name === 'a'), 'a linked slot is not listed');
  assert.equal(JSON.parse(readFileSync(join(slots, 'b.meta'), 'utf8')).email, JSON.parse(bMeta).email);
});

test('round 8 review: signing in again refuses a linked meta and leaves the meta owner-only', async () => {
  const { acc, slots } = fresh(); await add(acc, 'a'); chmodSync(join(slots, 'a.meta'), 0o644);
  await add(acc, 'a'); assert.equal(statSync(join(slots, 'a.meta')).mode & 0o777, 0o600);
  const other = join(slots, '..', 'elsewhere.json'); writeFileSync(other, '{"keep":1}'); rmSync(join(slots, 'a.meta')); symlinkSync(other, join(slots, 'a.meta'));
  process.env.STUB_WHO = 'a'; const { id } = await acc.startLogin('a');
  await assert.rejects(acc.finishLogin(id, 'good-code'), code('bad_slot'));
  assert.equal(readFileSync(other, 'utf8'), '{"keep":1}');
});

test('round 8 review: a live file that changes during the profile call stops the switch', async () => {
  const { acc, live, slots } = fresh(); await add(acc, 'a'); await add(acc, 'b'); await acc.use('a');
  const real = live + '.real'; writeFileSync(real, cred('tok-lag-1')); rmSync(live); symlinkSync(real, live);
  const switching = acc.use('b');
  await new Promise((r) => setTimeout(r, 80)); rmSync(live); writeFileSync(live, cred('tok-lag-2'));     // Claude replaced the link meanwhile
  await assert.rejects(switching, code('bad_live'));
  assert.deepEqual([token(live), token(real)], ['tok-lag-2', 'tok-lag-1']);
});

test('round 8 review: a live folder not made yet under a link into the accounts folder is refused', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-acc-')); const slots = join(dir, 'acc'); mkdirSync(slots); symlinkSync(slots, join(dir, 'x'));
  const acc = openAccounts({ slotsDir: slots, liveFile: join(dir, 'x', 'claude', '.credentials.json'), loginCommand: ['sh', STUB], profileUrl: PROFILE_URL });
  await add(acc, 'b');
  await assert.rejects(acc.use('b'), code('bad_live'));
  assert.equal(existsSync(join(slots, 'claude')), false);
});

test('round 8 review: a missing accounts folder and a linked .current give coded refusals, never a raw error or a write through', async () => {
  const { acc, live, slots } = fresh(); await add(acc, 'a'); await add(acc, 'b');
  const target = join(slots, 'b.json'); const bBefore = readFileSync(target, 'utf8');
  symlinkSync(target, join(slots, '.current'));
  await acc.use('a');
  assert.equal(readFileSync(target, 'utf8'), bBefore);
  const gone = fresh(); await add(gone.acc, 'a'); rmSync(gone.slots, { recursive: true });
  await assert.rejects(gone.acc.use('a'), (e) => e instanceof Error && typeof e.code === 'string' && !e.code.startsWith('E'));
});

test('round 9: a live sign-in rewritten to another account during the profile call is not filed under the first', async () => {
  const { acc, live, slots } = fresh(); await add(acc, 'a'); await add(acc, 'b'); await acc.use('a');
  writeFileSync(live, cred('tok-lag-1'));                                          // the stub answers for this token after 250 ms
  const switching = acc.use('b');
  await new Promise((r) => setTimeout(r, 80)); writeFileSync(live, cred('tok-c-swapped'));   // same file, another account's tokens
  await assert.rejects(switching, code('profile_unavailable'));
  assert.equal(token(live), 'tok-c-swapped');
  assert.ok(!everywhere(slots, live).filter((t, i, a) => a.indexOf(t) !== i).includes('tok-c-swapped'), 'swapped tokens filed somewhere');
  assert.equal(acc.list().find((x) => x.active).name, 'a');
});
