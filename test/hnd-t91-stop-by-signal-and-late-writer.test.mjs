// HND-T91 [sev:high] T-0258. Words (finding of the T-0204 brief, not owner words): "src/accounts.mjs:168 makes desk-login- folders; nothing
// removes them when the desk process ends while a sign-in waits. A kill between the pasted code and the clean-up could leave real sign-in data there (folder mode 700)."
// §1 TERM, INT, HUP while a sign-in waits: folder gone, the desk ends by that very signal, under 2 s; also the desk as it is really started.
// §2 the same after a wrong_account that was kept, with its sign-in in the folder.
// §3 a child of the command that heeds no TERM and no HUP writes on and makes the folder again: after killWaitMs both are gone.
// §4 the same at a stop, also when a cancelled sign-in still has its wait to run.
// §5 a removal that meets a new file, or fails, never ends the desk.
// §6 a signal that is ignored at the start gets no handler. Node itself puts inherited signals back at its start, so a desk
//    under nohup ends by HUP, before the change too: only the folder is new.
// §7 the second removal never takes a folder with a mark (the name was used again) and never follows a link.
// §8 the handler always sends the signal on, also without accounts or when the clean-up throws; accounts opened late are cleaned too.
// §9 a second signal, equal or of another kind, during the clean-up does not cut it short: folder gone, no child left frozen.
// §10 the clean-up has one deadline for all sign-ins, whatever hangs, and one look at /proc for all; a sixth waiting sign-in is refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs, { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { SECRET, bytes, sleep, until } from './hnd-t60-signin-box.mjs';
import { ROOT_USER, TMP, box90, desk90, goneIn, home90, leftover, link, loginNames, markOf, picture, running, server90, signalled, there } from './hnd-t90-login-box.mjs';

const none = (e) => assert.deepEqual([...loginNames(e.root), ...loginNames(TMP)], [], 'a sign-in folder is left');
const endsBy = (end, sig) => { assert.equal(end.signal, sig, `ended by ${end.signal ?? end.status}`); assert.ok(end.ms < 2000, `took ${end.ms} ms`); };

for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) test(`HND-T91 §1 ${sig} while a sign-in waits: ends by it, no folder left`, async (t) => {
  const e = await box90(t); const d = desk90(t, e); await d.start('c'); await d.start('d'); const dirs = [e.folder(0), e.folder(1)]; for (const x of dirs) assert.ok(there(x));
  endsBy(await signalled(d, sig), sig); for (const x of dirs) assert.equal(there(x), false, 'the folder outlived its desk'); await sleep(300); none(e);
});
test('HND-T91 §1 the desk as it is started: TERM while a sign-in waits', async (t) => {
  const e = await box90(t); const h = home90(e); const d = await server90(t, e, h); assert.equal((await d.post('/api/accounts/login', { name: 'c' })).status, 200); const dir = e.folder(); assert.ok(there(dir));
  endsBy(await signalled(d, 'SIGTERM'), 'SIGTERM'); assert.equal(there(dir), false, 'the folder outlived its desk'); none(e);
});
test('HND-T91 §1 with no sign-in the stop takes no extra time', async (t) => {
  const e = await box90(t); const d = desk90(t, e); await d.ask('hello'); const end = await signalled(d, 'SIGTERM'); endsBy(end, 'SIGTERM'); assert.ok(end.ms < 450, `took ${end.ms} ms`);
});

for (const sig of ['SIGTERM', 'SIGHUP']) test(`HND-T91 §2 ${sig} after a wrong_account that was kept: the sign-in in the folder goes too`, async (t) => {
  const e = await box90(t); const d = desk90(t, e); const id = await d.start('b'); const dir = e.folder(); assert.equal((await d.ask('finish', id, 'z/z')).code, 'wrong_account'); assert.match(bytes(join(dir, '.credentials.json')), SECRET, 'kept, with its sign-in');
  const before = e.everything(); endsBy(await signalled(d, sig), sig); assert.equal(there(dir), false, 'the sign-in outlived its desk'); await sleep(300); none(e); assert.equal(e.everything(), before, 'the saved accounts are untouched');
});

test('HND-T91 §3 a child that writes on after the removal: ended after killWaitMs, and no folder comes back', async (t) => {
  const e = await box90(t, { mode: 'late' }); const acc = e.open({ killWaitMs: 1000 }); const { id } = await acc.startLogin('c'); const dir = e.folder(); const w = e.writer(); assert.ok(running(w));
  acc.cancelLogin(id); await until('the writer makes the folder again: the case this is for', () => there(join(dir, 'late')), 900);
  await until('the writer is ended', () => !running(w), 6000).catch(() => {}); assert.equal(running(w), false, 'the writer lives on'); assert.ok(await goneIn(dir), 'the folder it made is left'); await sleep(400); assert.equal(there(dir), false); none(e);
});
test('HND-T91 §4 the same at a stop by TERM', async (t) => {
  const e = await box90(t, { mode: 'late' }); const d = desk90(t, e, { options: { killWaitMs: 60_000 } }); await d.start('c'); const w = e.writer(); assert.ok(running(w));
  endsBy(await signalled(d, 'SIGTERM'), 'SIGTERM'); await sleep(300); assert.equal(running(w), false, 'the writer lives on'); assert.equal(there(e.folder()), false); none(e);
});
test('HND-T91 §4 a stop while a cancelled sign-in still waits for its second removal', async (t) => {
  const e = await box90(t, { mode: 'late' }); const d = desk90(t, e, { options: { killWaitMs: 60_000 } }); const id = await d.start('c'); const w = e.writer(); await d.ask('cancel', id); assert.ok(running(w), 'its wait is not over');
  endsBy(await signalled(d, 'SIGTERM'), 'SIGTERM'); await sleep(300); assert.equal(running(w), false, 'the writer lives on'); assert.equal(there(e.folder()), false); none(e);
});

test('HND-T91 §4 children that start new processes all the time: none slips through the stop and makes a folder again', async (t) => {
  for (let round = 0; round < 3; round += 1) {
    const e = await box90(t, { mode: 'fork' }); const d = desk90(t, e, { options: { killWaitMs: 60_000 } }); for (const n of ['c', 'd', 'e', 'f']) await d.start(n); const all = e.writers(); assert.equal(all.length, 4); for (const w of all) assert.ok(running(w));
    endsBy(await signalled(d, 'SIGTERM'), 'SIGTERM'); await sleep(400); assert.deepEqual(all.filter(running), [], `round ${round}: a writer lives on`); assert.deepEqual(loginNames(e.root), [], `round ${round}: a folder came back`);
  }
});

test('HND-T91 §5 a file made between the look and the removal: nothing is thrown, and the folder goes a little later', async (t) => {
  const e = await box90(t); const acc = e.open(); const { id } = await acc.startLogin('c'); const dir = e.folder(); const real = { rmdirSync: fs.rmdirSync, rmSync: fs.rmSync }; let fired = 0;
  // rmSync of the old code is given the answer it gives in that gap
  fs.rmdirSync = (p, ...more) => { if (String(p) === dir && !fired) { fired += 1; writeFileSync(join(dir, 'new'), 'tok-new'); } return real.rmdirSync(p, ...more); };
  fs.rmSync = (p, ...more) => { if (String(p) === dir && !fired) { fired += 1; throw Object.assign(new Error('ENOTEMPTY: directory not empty'), { code: 'ENOTEMPTY', syscall: 'rm' }); } return real.rmSync(p, ...more); };
  syncBuiltinESMExports(); t.after(() => { Object.assign(fs, real); syncBuiltinESMExports(); });
  assert.doesNotThrow(() => acc.cancelLogin(id)); assert.equal(fired, 1, 'the gap was met'); assert.ok(await goneIn(dir), 'the folder is left'); none(e);
});
test('HND-T91 §5 a removal that fails when the time is over does not end the desk', { skip: ROOT_USER && 'root removes everything' }, async (t) => {
  const e = await box90(t); const d = desk90(t, e, { options: { pendingTtlMs: 700 } }); await d.start('c'); const dir = e.folder(); const hard = join(dir, 'hard'); mkdirSync(hard); writeFileSync(join(hard, 'x'), ''); chmodSync(hard, 0o500); t.after(() => { try { chmodSync(hard, 0o700); } catch {} });
  await sleep(2000); assert.equal(d.over, undefined, `the desk ended: ${d.err.slice(-300)}`); assert.ok((await d.ask('hello')).ok, 'it answers'); const id = await d.start('d'); await d.ask('cancel', id); assert.ok(await goneIn(e.folder()));
  assert.ok(there(join(dir, '.desk-mark')), 'a folder that could not be removed keeps its mark, for the next start');
});

// ---------------------------------------------------------------- stopBySignal with a made-up process
const server = () => import('../src/server.mjs');
const proc = () => { const p = new EventEmitter(); p.pid = 4242; p.sent = []; p.kill = (pid, sig) => { p.sent.push([pid, sig, p.listenerCount(sig)]); return true; }; return p; };
const SIGS = ['SIGHUP', 'SIGINT', 'SIGTERM'];
test('HND-T91 §6 a signal that is ignored at the start gets no handler', async () => {
  const { stopBySignal } = await server(); assert.equal(typeof stopBySignal, 'function', 'no stopBySignal'); const p = proc(); stopBySignal(() => null, { proc: p, log: () => {}, ignored: (n) => n === 1 });
  assert.deepEqual(SIGS.map((s) => p.listenerCount(s)), [0, 1, 1]); const q = proc(); stopBySignal(() => null, { proc: q, log: () => {}, ignored: () => false }); assert.deepEqual(SIGS.map((s) => q.listenerCount(s)), [1, 1, 1]);
});
test('HND-T91 §6 a desk started with HUP ignored ends by HUP as before, and its folder goes', async (t) => {
  const e = await box90(t); const d = desk90(t, e, { via: ['sh', '-c', 'trap "" HUP; exec "$@"', 'sh'] }); await d.start('c'); const dir = e.folder(); endsBy(await signalled(d, 'SIGHUP'), 'SIGHUP'); assert.equal(there(dir), false); none(e);
});

test('HND-T91 §7 the name is used again by a marked folder before the second removal: it stays', async (t) => {
  const e = await box90(t); const acc = e.open({ killWaitMs: 500 }); const { id } = await acc.startLogin('c'); const dir = e.folder(); acc.cancelLogin(id); assert.equal(there(dir), false);
  leftover(e, { name: dir.split('/').at(-1), mark: markOf(e, { pid: process.pid, start: '1' }), root: dir.slice(0, dir.lastIndexOf('/')) }); const was = picture(dir); await sleep(1500); assert.ok(there(dir), 'the sign-in of another desk was removed'); assert.equal(picture(dir), was);
  fs.rmSync(dir, { recursive: true });
  // the control: the same name with no mark is what the second removal is for
  const { id: two } = await acc.startLogin('c'); const other = e.folder(); acc.cancelLogin(two); mkdirSync(other); writeFileSync(join(other, 'late'), 'x'); assert.ok(await goneIn(other), 'an unmarked folder of that name is left');
});
test('HND-T91 §7 a link of that name at the second removal: the link and its target stay', async (t) => {
  const e = await box90(t); const acc = e.open({ killWaitMs: 500 }); const target = join(e.dir, 'target'); mkdirSync(target); writeFileSync(join(target, 'keep'), 'kept'); const was = picture(target);
  const { id } = await acc.startLogin('c'); const dir = e.folder(); acc.cancelLogin(id); assert.equal(there(dir), false); link(target, dir); await sleep(1500); assert.equal(picture(target), was, 'the target was emptied'); assert.ok(there(dir), 'the link was taken');
});

test('HND-T91 §8 the signal is always sent on, once, with the handler off', async () => {
  const { stopBySignal } = await server(); assert.equal(typeof stopBySignal, 'function', 'no stopBySignal'); let stops = 0;
  for (const [what, opened, want] of [['cleaned', () => ({ stopLogins: () => { stops += 1; } }), 1], ['no accounts', () => null, 0], ['a clean-up that throws', () => ({ stopLogins: () => { stops += 1; throw new Error('tok-secret /tmp/desk-login-aaaaaa'); } }), 1]]) for (const sig of SIGS) {
    stops = 0; const said = []; const p = proc(); stopBySignal(opened, { proc: p, log: (...x) => said.push(x.join(' ')), ignored: () => false }); assert.equal(stops, 0); assert.doesNotThrow(() => p.emit(sig, sig, 1), what);
    assert.deepEqual(p.sent, [[4242, sig, 0]], `${what} ${sig}`); assert.equal(stops, want, `${what} ${sig}`); assert.doesNotMatch(said.join(' '), /tok-|desk-login-/, 'the log names a secret or a path');
  }
});
test('HND-T91 §8 an accounts folder that opens only after the start: starts, and a sign-in begun then is cleaned at the stop', { skip: ROOT_USER && 'root reads everything' }, async (t) => {
  const e = await box90(t); const h = home90(e); const old = leftover(e, { mark: markOf(e, { home: h.hash }) }); chmodSync(h.accounts, 0o000); t.after(() => { try { chmodSync(h.accounts, 0o700); } catch { /* the box is gone */ } });
  const d = await server90(t, e, h); assert.match(d.said, /runs without the accounts/); assert.ok(there(old), 'nothing is opened for the sweep'); chmodSync(h.accounts, 0o700);
  assert.equal((await d.post('/api/accounts/login', { name: 'c' })).status, 200); const dir = e.folder(); assert.ok(there(dir)); endsBy(await signalled(d, 'SIGTERM'), 'SIGTERM'); assert.equal(there(dir), false, 'the folder outlived its desk');
});

for (const sig of ['SIGHUP', 'SIGTERM']) for (const gap of [5, 30, 70]) test(`HND-T91 §9 ${sig} twice, ${gap} ms apart: the clean-up is finished, then it ends by it`, async (t) => {
  const e = await box90(t, { mode: 'fork' }); const d = desk90(t, e, { options: { killWaitMs: 60_000 } }); for (const n of ['c', 'd']) await d.start(n); const dirs = [e.folder(0), e.folder(1)]; const all = e.writers(); assert.equal(all.length, 2);
  setTimeout(() => d.child.kill(sig), gap); endsBy(await signalled(d, sig), sig); await sleep(300);
  assert.deepEqual(all.filter(running), [], 'a child is left, frozen or running'); for (const x of dirs) assert.equal(there(x), false, 'the folder outlived its desk'); none(e);
});
test('HND-T91 §9 TERM, TERM again, then INT and HUP during the clean-up: finished, ended by the first', async (t) => {
  const e = await box90(t, { mode: 'fork' }); const d = desk90(t, e, { options: { killWaitMs: 60_000 } }); await d.start('c'); await d.start('d'); const all = e.writers();
  for (const [sig, ms] of [['SIGTERM', 10], ['SIGINT', 20], ['SIGHUP', 30]]) setTimeout(() => d.child.kill(sig), ms); const end = await signalled(d, 'SIGTERM'); assert.ok(SIGS.includes(end.signal)); assert.ok(end.ms < 2000);
  await sleep(300); assert.deepEqual(all.filter(running), []); none(e);
});
test('HND-T91 §9 the handler is on during the clean-up and off when the signal is sent on', async () => {
  const { stopBySignal } = await server(); for (const sig of SIGS) { const p = proc(); let during = null; stopBySignal(() => ({ stopLogins: () => { during = SIGS.map((s) => p.listenerCount(s)); } }), { proc: p, log: () => {}, ignored: () => false });
    p.emit(sig, sig, 1); assert.deepEqual(during, [1, 1, 1], 'a second signal would end it half-way'); assert.deepEqual(p.sent, [[4242, sig, 0]]); }
});

test('HND-T91 §10 a child that no signal ends: the deadline ends the stop', async (t) => {
  const e = await box90(t, { mode: 'late' }); const d = desk90(t, e, { options: { killWaitMs: 60_000 }, prelude: "const kill = process.kill.bind(process); process.kill = (pid, s) => (pid === process.pid ? kill(pid, s) : true)" });
  await d.start('c'); setTimeout(() => d.child.kill('SIGTERM'), 30); const end = await signalled(d, 'SIGTERM'); assert.ok(running(e.writer()), 'the case this is for'); endsBy(end, 'SIGTERM');
});
test('HND-T91 §10 a removal that takes for ever: the deadline ends it, and the mark stays for the next start', async (t) => {
  const e = await box90(t); const d = desk90(t, e, { prelude: "const un = fs.unlinkSync; fs.unlinkSync = (...a) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25); return un(...a); }" });
  await d.start('c'); const dir = e.folder(); mkdirSync(join(dir, 'many')); for (let i = 0; i < 200; i += 1) writeFileSync(join(dir, 'many', `f${i}`), '');
  endsBy(await signalled(d, 'SIGTERM'), 'SIGTERM'); assert.ok(there(join(dir, '.desk-mark')), 'left with no mark'); assert.ok(await until('its desk is gone', () => d.over).then(() => true));
  assert.deepEqual(e.open().sweepLogins(), { removed: 1, failed: 0 }); none(e);
});
test('HND-T91 §10 five sign-ins at a stop: one look at /proc serves all, and all are gone', async (t) => {
  const e = await box90(t, { mode: 'fork' }); const acc = e.open({ killWaitMs: 60_000 }); for (const n of ['c', 'd', 'e', 'f', 'g']) await acc.startLogin(n); const all = e.writers(); assert.equal(all.length, 5);
  const real = fs.readdirSync; let looks = 0; fs.readdirSync = (p, ...more) => { if (p === '/proc') looks += 1; return real(p, ...more); }; syncBuiltinESMExports(); t.after(() => { fs.readdirSync = real; syncBuiltinESMExports(); });
  const from = Date.now(); acc.stopLogins(); const ms = Date.now() - from; t.diagnostic(`${ms} ms, ${looks} looks`); assert.ok(looks >= 1 && looks <= 8, `${looks} looks for five`); assert.ok(ms < 700, `took ${ms} ms`);
  await sleep(300); assert.deepEqual(all.filter(running), []); none(e);
});
test('HND-T91 §10 the sixth waiting sign-in is refused with words and makes nothing; when one ends there is room', async (t) => {
  const e = await box90(t); const acc = e.open(); const ids = []; for (const n of ['c', 'd', 'e', 'f', 'g']) ids.push((await acc.startLogin(n)).id);
  await assert.rejects(acc.startLogin('h').then((x) => { ids.push(x.id); }), (x) => { assert.equal(x.code, 'too_many_logins'); assert.match(x.message, /5 sign-ins/); assert.match(x.reason, /15 minutes/); return true; }).finally(() => { if (ids.length > 5) acc.cancelLogin(ids.pop()); });
  assert.equal(e.seen().length, 5); assert.equal(loginNames(e.root).length, 5); acc.cancelLogin(ids.pop()); ids.push((await acc.startLogin('h')).id); for (const id of ids) acc.cancelLogin(id); await sleep(600); none(e);
});
