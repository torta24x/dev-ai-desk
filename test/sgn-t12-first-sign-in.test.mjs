// SGN-T12 (T-0269): can the owner be locked out here? From the first sign-in on, each way that could shut him out, at the
// local door. Owner, 25 Dec: "both need to have a login detail when logged in then only then the person is allowed".
// Seam: openSignIn(...).enter + gate and signInOn of src/signin.mjs; passcodes are set as desk-passcode sets them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openPasscodes } from '../src/auth.mjs';
import { signInDesk, signInConfig, quickPasscodes, load, fakeReq, cookiePair, ownPageHeaders, PASS } from './fixtures/signin-desk.mjs';

const loginPage = async (d) => { const { answer } = await d.enter({ url: '/login' }); assert.equal(answer.status, 200); assert.match(answer.html, /<form/); return answer.html; };
const shell = (d) => openPasscodes(d.files.passcodes); // desk-passcode in the server shell: another reader of the same file
const seen = async (d, cookie) => d.pass({ url: '/api/board', headers: { cookie } });
const NOTE = /in the folder of the running desk[^<]*node src\/passcode\.mjs/i; // words that work when typed (rework 3, 7)
// Nobody is let in, and what needs no passcode goes on.
async function shutButAlive(d) {
  for (const r of [{ url: '/api/board' }, { url: '/api/people' }, { method: 'POST', url: '/api/tickets', headers: ownPageHeaders() }])
    assert.deepEqual(await d.pass({ ...r, headers: { ...r.headers, 'x-desk-user': 'owner1' } }), { status: 401, code: 'not_signed_in' }, r.url);
  assert.equal((await d.enter({ url: '/' })).answer.redirect, '/login');
  assert.deepEqual((await d.enter({ url: '/api/health' })).answer, { status: 200, body: { ok: true } });
  assert.equal((await d.pass({ method: 'POST', url: '/api/tickets', headers: { authorization: `Bearer ${d.tokens.make('agent1')}` } })).who, 'agent1');
}

test('a: no passcode yet: the page says what to do and names nobody, nothing is open, agents and health go on', async (t) => {
  const d = await signInDesk(t, { people: [] }); const html = await loginPage(d);
  assert.match(html, NOTE); assert.match(html, /<title>Dev-orch - sign in<\/title>/); // T-0425 (plan 4b, public/login.html): the default name
  assert.doesNotMatch(html, /lock sign-in/, 'the page speaks of the lock of the public door');
  for (const name of [...d.config.users, 'owner1@example.test']) assert.ok(!html.includes(name), `${name} is on the page`);
  await shutButAlive(d);
  for (const passcode of ['', undefined, null, 'anything at all']) { const r = await d.login('owner1', passcode); assert.deepEqual([r.answer.status, r.cookie], [401, undefined], String(passcode)); }
});

test('b: the passcode set in the shell works at once in the same process, and the note is gone', async (t) => {
  const d = await signInDesk(t, { people: [] }); assert.match(await loginPage(d), NOTE);
  shell(d).set('owner1', PASS('owner1'));
  assert.doesNotMatch(await loginPage(d), NOTE);
  assert.deepEqual(await seen(d, await d.cookieOf('owner1')), { status: 200, code: null, who: 'owner1', kind: 'admin' });
  // And back: the file is asked each time, in both directions.
  rmSync(d.files.passcodes); assert.match(await loginPage(d), NOTE);
});

test('c: a view user with a passcode does not hide the note from the owner', async (t) => {
  const d = await signInDesk(t, { people: ['viewer1'] });
  assert.match(await loginPage(d), NOTE); assert.equal((await seen(d, await d.cookieOf('viewer1'))).kind, 'view');
});

test('d: a lost passcode: the new one of the shell signs in, the old one and its session are out, no restart', async (t) => {
  const d = await signInDesk(t); const old = await d.cookieOf('owner1');
  shell(d).set('owner1', 'other made up words');
  assert.equal((await seen(d, old)).status, 401); assert.equal((await d.login('owner1', PASS('owner1'))).answer.status, 401);
  // The browser still sends the dead cookie when he signs in again.
  const r = await d.login('owner1', 'other made up words', { headers: { cookie: old } }); assert.equal(r.answer.status, 200);
  assert.equal((await seen(d, cookiePair(r))).kind, 'admin');
});

test('e: twelve wrong tries by a helper on this machine, then the right passcode signs in', async (t) => {
  const d = await signInDesk(t);
  const wrong = await Promise.all(Array.from({ length: 12 }, () => d.login('owner1', 'wrong words, wrong'))); assert.ok(wrong.every((r) => r.answer.status === 401 && !r.cookie));
  assert.equal((await d.login('owner1', PASS('owner1'))).answer.status, 200);
});

// Not proved here: the cost of scrypt. It runs on the loop, so a real flood makes the owner wait for the tries before his.
test('f: while a helper floods the door, the held answers do not make the owner wait; a wrong answer is held about a second', async (t) => {
  const d = await signInDesk(t, { passcodes: quickPasscodes({ owner1: PASS('owner1') }) });
  let open = 60; const t0 = Date.now(); const flood = Array.from({ length: 60 }, () => d.login('owner1', 'wrong words').then((r) => { open--; return r.answer.status; }));
  const mine = await d.login('owner1', PASS('owner1')); const took = Date.now() - t0;
  assert.equal(mine.answer.status, 200); assert.ok(took < 700, `the owner waited ${took} ms`);
  await new Promise((r) => setTimeout(r, 50)); assert.ok(open > 0 && open <= 20, `${open} wrong answers are held, not 1 to 20`); // C11
  assert.ok((await Promise.all(flood)).every((s) => s === 401)); assert.ok(Date.now() - t0 >= 900, 'a wrong answer cost no time');
});

test('g: through an SSH forward on another port the owner signs in, sees and changes (C2)', async (t) => {
  const d = await signInDesk(t); const r = await d.login('owner1', PASS('owner1'), { port: 14780 }); // the socket stays 4780
  assert.equal(r.answer.status, 200); const cookie = cookiePair(r);
  assert.equal((await d.pass({ method: 'POST', url: '/api/tickets', headers: { ...ownPageHeaders(14780), cookie } })).status, 200);
});

test('h: the e-mail address signs in as its person, in any case and with spaces (C10)', async (t) => {
  const d = await signInDesk(t);
  for (const typed of ['owner1@example.test', '  Owner1@Example.TEST ']) { const r = await d.login(typed, PASS('owner1')); assert.deepEqual([r.answer.status, r.answer.body.user], [200, 'owner1'], typed); }
  const none = await signInDesk(t, { config: signInConfig({ emails: undefined }) }); assert.equal((await none.login('owner1', PASS('owner1'))).answer.status, 200);
  for (const body of [null, [], 'text', { user: { a: 1 }, passcode: ['x'] }]) assert.equal((await d.enter({ method: 'POST', url: '/login', headers: ownPageHeaders(), body })).answer.status, 401, JSON.stringify(body));
});

test('i: a broken token file or session file shuts out nobody who knows the passcode', async (t) => {
  const d = await signInDesk(t); const cookie = await d.cookieOf('owner1');
  writeFileSync(d.files.tokens, '{ "agent1": "cut'); assert.equal((await seen(d, cookie)).kind, 'admin');
  assert.equal((await d.pass({ url: '/api/board', headers: { authorization: `Bearer dsk_${'a'.repeat(43)}` } })).status, 401);
  writeFileSync(d.files.sessions, '{ "v": 1, "sess'); // cut by a server stop; the desk starts again on the same folder
  const again = await signInDesk(t, { dir: d.dir, people: [] }); assert.equal((await seen(again, await again.cookieOf('owner1'))).kind, 'admin');
});

test('j: a deploy signs nobody out', async (t) => {
  const d = await signInDesk(t); const cookie = await d.cookieOf('owner1');
  const next = await signInDesk(t, { dir: d.dir, people: [] }); assert.deepEqual(await seen(next, cookie), { status: 200, code: null, who: 'owner1', kind: 'admin' });
});

for (const [how, text] of [['half', '{ "owner1": "cut words'], ['empty', ''], ['a list', '["cut words"]']]) test(`k: a passcode file that is ${how}: the page comes with the note, nobody gets in, no file text gets out; what the note says repairs it`, async (t) => {
  const d = await signInDesk(t); const cookie = await d.cookieOf('owner1'); const whole = readFileSync(d.files.passcodes, 'utf8'); writeFileSync(d.files.passcodes, text);
  assert.match(await loginPage(d), NOTE); await shutButAlive(d);
  for (const url of ['/', '/index.html']) assert.equal((await d.enter({ url, headers: { cookie } })).answer?.redirect, '/login', `${url} with a session`);
  assert.deepEqual(await seen(d, cookie), { status: 401, code: 'not_signed_in' });
  const r = await d.login('owner1', PASS('owner1')); assert.deepEqual([r.answer.status, r.answer.body.error, r.cookie], [503, 'passcodes_unreadable', undefined]);
  assert.match(r.answer.body.message, NOTE); assert.ok(!(JSON.stringify(r) + d.lines.join('\n')).includes('cut words'));
  writeFileSync(d.files.passcodes, whole); assert.equal((await seen(d, cookie)).kind, 'admin', 'the session is good again with the file'); writeFileSync(d.files.passcodes, text);
  // The real command of the note, on the file as it is, beside the desk that goes on running.
  const configFile = join(d.dir, 'config.json'); writeFileSync(configFile, JSON.stringify(d.config)); const words = 'new made up words';
  const run = spawnSync(process.execPath, ['--no-warnings', fileURLToPath(new URL('../src/passcode.mjs', import.meta.url)), 'owner1'], { env: { PATH: process.env.PATH, DESK_HOME: d.dir, DESK_CONFIG: configFile }, input: `${words}\n${words}\n`, encoding: 'utf8' });
  assert.equal(run.status, 0, 'desk-passcode refused the broken file'); const kept = readdirSync(d.dir).filter((f) => f.startsWith('passcodes.json.bad-')); assert.equal(kept.length, 1, 'the broken file is kept'); assert.equal(readFileSync(join(d.dir, kept[0]), 'utf8'), text); assert.ok(!`${run.stdout}${run.stderr}`.includes('cut words'));
  assert.equal((await seen(d, cookiePair(await d.login('owner1', words)))).kind, 'admin'); assert.doesNotMatch(await loginPage(d), NOTE);
});

test('l: the last way out: only exactly true is on, and DESK_SIGNIN=off wins over the config', async () => {
  const { signInOn } = await load('signin.mjs', 'signInOn');
  assert.equal(signInOn({ signIn: { enabled: true } }, {}), true); assert.equal(signInOn({ signIn: { enabled: true } }, { DESK_SIGNIN: 'off' }), false);
  for (const c of [undefined, null, {}, { signIn: null }, { signIn: true }, ...[false, 'true', 1, null].map((enabled) => ({ signIn: { enabled } }))]) for (const env of [{}, { DESK_SIGNIN: 'on' }]) assert.equal(signInOn(c, env), false, JSON.stringify(c));
});

test('m: no passcode that was typed is in the log', async (t) => {
  const d = await signInDesk(t); await d.login('owner1', 'typed by mistake, secret'); await d.login('owner1', PASS('owner1'));
  assert.doesNotMatch(d.lines.join('\n'), /typed by mistake|made up words/);
});

test('n: a session file that cannot be written (a full disk) does not stop the sign-in', async (t) => {
  const d = await signInDesk(t); mkdirSync(d.files.sessions); // a folder in its place: every save fails
  assert.equal((await seen(d, await d.cookieOf('owner1'))).kind, 'admin');
});

test('o: the parts as the start of the desk makes them: off by the environment is off, said once and loud; on, the owner is in, also when agents names him, also after a restart', async (t) => {
  const { signInParts } = await load('signin.mjs', 'signInParts'); const dataDir = mkdtempSync(join(tmpdir(), 'desk-sgn-')); t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const config = signInConfig({ agents: ['agent1', 'owner1'] }); const lines = []; const log = (l) => lines.push(l); const passcodes = openPasscodes(join(dataDir, 'passcodes.json'));
  assert.equal(signInParts(config, { dataDir, passcodes, env: { DESK_SIGNIN: 'off' }, log }), null); assert.match(lines.join('\n'), /sign-in is OFF by DESK_SIGNIN/);
  const start = () => signInParts(config, { dataDir, passcodes, env: {}, log }).signIn(false); const door = start(); assert.deepEqual(readdirSync(dataDir), []);
  const ask = (s, method, path, headers, body) => s.enter(fakeReq({ method, url: path, headers }), { method, path, readBody: async () => body });
  passcodes.set('owner1', PASS('owner1'));
  const cookie = cookiePair(await ask(door, 'POST', '/login', ownPageHeaders(), { user: 'owner1', passcode: PASS('owner1') }));
  assert.deepEqual(await ask(start(), 'GET', '/api/board', { cookie }), { who: 'owner1', kind: 'admin' });
});

test('p: a passcode over 1,000 signs costs no scrypt and is answered like any wrong one; one of 1,000 signs works', async (t) => {
  const long = 'x'.repeat(1000); const quick = quickPasscodes({ owner1: long }); const asked = [];
  const d = await signInDesk(t, { passcodes: { ...quick, check: (who, p) => { asked.push(p.length); return quick.check(who, p); } } });
  assert.equal((await d.login('owner1', long)).answer.status, 200);
  const wrong = await d.login('owner1', 'y'); asked.length = 0;
  for (const n of [1001, 1_900_000]) {
    const t0 = Date.now(); const over = await d.login('owner1', 'x'.repeat(n)); const took = Date.now() - t0;
    assert.deepEqual(over, wrong); assert.deepEqual(asked, [], `${n} signs went to scrypt`); assert.ok(took >= 900 && took < 2000, `${n} signs took ${took} ms, not the second of a wrong answer`);
  }
});

test('q: the sign-in page sends small letters: a name with capitals still gets in, two names that differ by case only are not mixed', async (t) => {
  const d = await signInDesk(t, { config: signInConfig({ users: ['Owner3', 'viewer1', 'agent1'], owners: ['Owner3'] }), people: ['Owner3'] });
  const r = await d.login('owner3', PASS('Owner3')); assert.deepEqual([r.answer.status, r.answer.body.user], [200, 'Owner3']); assert.equal((await seen(d, cookiePair(r))).kind, 'admin');
  const two = await signInDesk(t, { config: signInConfig({ users: ['Owner3', 'owner3'], owners: ['Owner3'], agents: [] }), people: ['Owner3', 'owner3'] });
  assert.equal((await two.login('OWNER3', PASS('Owner3'))).answer.status, 401);
  for (const [name, kind] of [['Owner3', 'admin'], ['owner3', 'view']]) assert.equal((await seen(two, await two.cookieOf(name))).kind, kind, name);
});

test('s: the cookie of the local door carries the port that the start names, so two desks under one host name keep their own (rework 3, 8)', async (t) => {
  const { signInParts } = await load('signin.mjs', 'signInParts'); const dir = mkdtempSync(join(tmpdir(), 'sgn-t12s-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const codes = quickPasscodes({ owner1: PASS('owner1') }); const open = (port) => signInParts(signInConfig(), { dataDir: dir, passcodes: codes, env: {}, log() {}, port });
  const a = open(4780), b = open(4790), plain = open(undefined);
  const ta = a.sessions.local.start('owner1', '127.0.0.1'); const [, set] = a.sessions.local.cookies(ta);
  assert.match(set, /^desk_local_4780=[0-9a-f]{64}; /); assert.match(a.sessions.public.cookies(ta)[1], /^desk_session=/); assert.match(plain.sessions.local.cookies(ta)[1], /^desk_local=/);
  assert.equal(a.sessions.local.user(`desk_local_4780=${ta}`), 'owner1'); assert.equal(a.sessions.local.user(`desk_local=${ta}`), null); assert.equal(a.sessions.local.user(`desk_local_4790=${ta}`), null);
  const tb = b.sessions.local.start('owner1', '127.0.0.1'); const jar = `desk_local_4790=${tb}; desk_local_4780=${ta}`; // one browser, both desks
  assert.equal(a.sessions.local.user(jar), 'owner1'); assert.equal(b.sessions.local.user(jar), 'owner1'); b.sessions.local.end(jar); assert.equal(a.sessions.local.user(jar), 'owner1', 'a sign-out of one desk leaves the other');
});

test('k2: a whole passcode file whose entry of the owner is no hash: the fix words, not a wrong-passcode answer; the others sign in; a new passcode repairs it (rework 3, 6)', async (t) => {
  const d = await signInDesk(t); const cookie = await d.cookieOf('owner1'); const all = JSON.parse(readFileSync(d.files.passcodes, 'utf8'));
  writeFileSync(d.files.passcodes, JSON.stringify({ ...all, owner1: 'cut words' }));
  assert.match(await loginPage(d), NOTE, 'no owner has a passcode that counts'); assert.deepEqual(await seen(d, cookie), { status: 401, code: 'not_signed_in' });
  const r = await d.login('owner1', PASS('owner1')); assert.deepEqual([r.answer.status, r.answer.body.error, r.cookie], [503, 'passcodes_unreadable', undefined]);
  assert.match(r.answer.body.message, NOTE); assert.ok(!(JSON.stringify(r) + d.lines.join('\n')).includes('cut words'));
  assert.equal((await seen(d, await d.cookieOf('viewer1'))).kind, 'view', 'another person is not stopped by it');
  shell(d).set('owner1', 'new made up words'); assert.equal((await seen(d, await d.cookieOf('owner1', 'new made up words'))).kind, 'admin');
});
