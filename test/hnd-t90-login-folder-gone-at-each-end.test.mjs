// HND-T90 [sev:high] T-0258. Words (finding of the T-0204 brief, not owner words): "src/accounts.mjs:168 makes desk-login- folders; nothing
// removes them when the desk process ends while a sign-in waits. A kill between the pasted code and the clean-up could leave real sign-in data there (folder mode 700)."
// §0 no test of T90..T93 touches the real temp folder: this process, its child desks and the stand-in all work in a folder of their own.
// §1 each normal end of a sign-in leaves no folder. Guard: green before the change too.
// §2 a sign-in command that cannot even be started, or a mark that cannot be written: refused as no_link, no folder.
// §3 a refused sign-in that is kept for a second try is there, and gone when its time is over. Guard: green before the change too.
// §4 the mark: who made the folder, before the command runs; owner only; four keys and no secret.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs, { lstatSync, readFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SECRET, sleep, until } from './hnd-t60-signin-box.mjs';
import { TMP, box90, desk90, goneIn, loginNames, made, modeOf, ns, there } from './hnd-t90-login-box.mjs';
import { procStat } from '../src/proc-stat.mjs';

const LINUX = procStat(process.pid) !== null;

test('HND-T90 §0 no run touches the real temp folder: own folder first, and children work in it too', async (t) => {
  const first = readFileSync(new URL('./hnd-t90-login-box.mjs', import.meta.url), 'utf8').split('\n')[0]; assert.match(first, /^process\.env\.TMPDIR = mkdtempSync\(/, 'the first line of the helper');
  assert.equal(tmpdir(), TMP); assert.match(TMP, /\/hnd-t90-[A-Za-z0-9]{6}$/); assert.equal(modeOf(TMP), '700');
  const e = await box90(t); assert.ok(made.length >= 2, 'the box signed in twice'); for (const d of made) assert.ok(d.startsWith(TMP + '/'), 'a sign-in folder outside the box');
  const d = desk90(t, e); assert.equal((await d.ask('hello')).ok.tmp, TMP); const id = await d.start('c'); assert.ok(e.folder().startsWith(TMP + '/')); await d.ask('cancel', id); assert.ok(await goneIn(e.folder()));
});

const wrong = async (p, code) => { await assert.rejects(p, (x) => x.code === code || assert.fail(`${x.code} ${x.message}`)); };
const waits = async (e, acc, name = 'c') => { const { id } = await acc.startLogin(name); assert.ok(there(e.folder()), 'the folder is there while the sign-in waits'); return id; };
const ENDS = {
  'saved': async (e) => { const acc = e.open(); const id = await waits(e, acc); assert.equal((await acc.finishLogin(id, 'c/c')).signedIn, true); },
  'a code that is refused': async (e) => { const acc = e.open(); const id = await waits(e, acc); await wrong(acc.finishLogin(id, 'bad'), 'login_failed'); },
  'a guard that says no': async (e) => { const acc = e.open(); const id = await waits(e, acc); await wrong(acc.finishLogin(id, 'c/c', { guard: () => { throw Object.assign(new Error('no'), { code: 'made_up' }); } }), 'made_up'); },
  'no link in time': async (e) => { await wrong(e.open({ loginCommand: e.standin('nolink'), linkTimeoutMs: 700 }).startLogin('c'), 'no_link'); },
  'the command ends before a link': async (e) => { await wrong(e.open({ loginCommand: e.standin('early') }).startLogin('c'), 'no_link'); },
  'a link and never a code': async (e) => { await waits(e, e.open({ pendingTtlMs: 800 })); },
  'cancelled': async (e) => { const acc = e.open(); const id = await waits(e, acc); acc.cancelLogin(id); assert.equal(there(e.folder()), false, 'at once'); },
};
for (const [what, run] of Object.entries(ENDS)) test(`HND-T90 §1 no folder after: ${what}`, async (t) => {
  const e = await box90(t); await run(e); const dir = e.folder(); assert.ok(await goneIn(dir), 'the folder is still there');
  await sleep(600); assert.equal(there(dir), false, 'it came back'); assert.deepEqual([...loginNames(e.root), ...loginNames(TMP)], []);
});
test('HND-T90 §1 no folder after: a command that does not exist', async (t) => {
  const e = await box90(t); const n = made.length; await wrong(e.open({ loginCommand: [join(e.dir, 'no-such-command')] }).startLogin('c'), 'no_link');
  for (const d of made.slice(n)) assert.ok(await goneIn(d)); assert.deepEqual([...loginNames(e.root), ...loginNames(TMP)], []);
});

const cannotStart = (x) => { assert.equal(x.code, 'no_link'); assert.equal(x.constructor.name, 'DeskError'); assert.match(x.message, /cannot start the sign-in command/); assert.doesNotMatch(x.message, /desk-login-/, 'no path'); return true; };
test('HND-T90 §2 a command that throws at its start is refused with words, and leaves no folder', async (t) => {
  const e = await box90(t); const n = made.length;
  try { await assert.rejects(e.open({ loginCommand: [] }).startLogin('c'), cannotStart); for (const d of made.slice(n)) assert.equal(there(d), false, 'the folder is left'); }
  finally { for (const d of made.slice(n)) fs.rmSync(d, { recursive: true, force: true }); }
  assert.deepEqual([...loginNames(e.root), ...loginNames(TMP)], []);
});
test('HND-T90 §2 a folder that cannot be made is refused with words', async (t) => { const e = await box90(t); await assert.rejects(e.open({ loginRoot: join(e.dir, 'none') }).startLogin('c'), cannotStart); });
test('HND-T90 §2 a mark that cannot be written: the command never runs, no folder', async (t) => {
  const e = await box90(t); const acc = e.open(); const real = { openSync: fs.openSync, writeFileSync: fs.writeFileSync }; let hit = 0;
  for (const k of Object.keys(real)) fs[k] = (p, ...more) => { if (String(p).endsWith('.desk-mark')) { hit += 1; throw Object.assign(new Error('made-up ENOSPC'), { code: 'ENOSPC', syscall: 'open' }); } return real[k](p, ...more); };
  syncBuiltinESMExports(); t.after(() => { Object.assign(fs, real); syncBuiltinESMExports(); });
  await assert.rejects(acc.startLogin('c').then((x) => { acc.cancelLogin(x.id); return x; }), cannotStart); assert.ok(hit > 0); assert.equal(e.seen().length, 0, 'the command ran without a mark'); assert.deepEqual([...loginNames(e.root), ...loginNames(TMP)], []);
});

test('HND-T90 §3 a sign-in kept after wrong_account waits for the second try, and goes when its time is over', async (t) => {
  const e = await box90(t); const acc = e.open({ pendingTtlMs: 4000 }); const id = await waits(e, acc, 'b'); const dir = e.folder();
  await wrong(acc.finishLogin(id, 'z/z'), 'wrong_account'); assert.ok(there(join(dir, '.credentials.json')), 'kept, with its sign-in'); assert.ok(await goneIn(dir, 8000), 'its time is over');
});
test('HND-T90 §3 a kept sign-in is saved by the second try, and its folder goes', async (t) => {
  const e = await box90(t); e.putLive(JSON.stringify({ claudeAiOauth: { accessToken: 'tok-a-new', refreshToken: 'ref-a', expiresAt: 1900000000000 } })); const acc = e.open(); const id = await waits(e, acc, 'b'); const dir = e.folder();
  await wrong(acc.finishLogin(id, 'z/z'), 'wrong_account'); assert.equal((await acc.finishLogin(id, 'z/z', { replace: true })).name, 'b'); assert.ok(await goneIn(dir));
});

test('HND-T90 §4 the mark names the desk and nothing else, owner only, and is there before the command starts', { skip: !LINUX && 'no /proc here' }, async (t) => {
  const e = await box90(t); const acc = e.open(); const id = await waits(e, acc, 'b'); const dir = e.folder(); const file = join(dir, '.desk-mark'); assert.equal(e.seen().at(-1).mark, 'yes', 'no mark when the command started');
  const text = readFileSync(file, 'utf8'); assert.deepEqual(JSON.parse(text), { pid: process.pid, start: procStat(process.pid).start, ns: ns(), home: e.home });
  assert.ok(Buffer.byteLength(text) < 200); assert.ok(lstatSync(file).isFile()); assert.equal(modeOf(file), '600'); assert.equal(modeOf(dir), '700');
  await wrong(acc.finishLogin(id, 'z/z'), 'wrong_account'); assert.equal(readFileSync(file, 'utf8'), text, 'the same after a code'); assert.doesNotMatch(text, SECRET); assert.ok(!text.includes(e.dir) && !/slots|"b"/.test(text), 'a path or a name'); acc.cancelLogin(id);
});
test('HND-T90 §4 the folder is made under loginRoot', async (t) => { const e = await box90(t); const acc = e.open(); const id = await waits(e, acc); assert.ok(e.folder().startsWith(e.root + '/desk-login-')); acc.cancelLogin(id); await until('gone', () => loginNames(e.root).length === 0, 3000); });
