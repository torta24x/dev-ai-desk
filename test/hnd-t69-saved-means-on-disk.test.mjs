// HND-T69 [sev:critical] T-0247 rework 4, point 7: "saved" is true only when the bytes are on the disk (this server stopped three times in one
// day and left empty files). §1 each file is forced to disk, renamed, and its folder forced to disk, before the next file is touched: the saved copy
// before the live file, .current before the meta; §2 a file that cannot be forced to disk is a failed save; §3 a folder that cannot be
// forced to disk is no failure on a file system without it, but a broken disk stops the switch before the live file; §4 owner-only from its first moment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { box, bytes, cred, tokenIn } from './hnd-t60-signin-box.mjs';

const broken = (code) => Object.assign(new Error(`made-up ${code}`), { code });
// Watches the module's own fs calls. fail(kind, name, n) -> an error for this fsync, or nothing; kind = file | folder, n = how many of the kind so far.
async function watched(e, work, fail = () => null) {
  const real = { openSync: fs.openSync, fsyncSync: fs.fsyncSync, renameSync: fs.renameSync }; const log = []; const paths = new Map(); const count = { file: 0, folder: 0 };
  const short = (p) => (p === e.live ? 'live' : p === e.slots ? 'slots' : p === e.dir ? 'live folder' : basename(p).replace(/prev-.*/, 'prev'));
  fs.openSync = (p, ...more) => { const fd = real.openSync(p, ...more); paths.set(fd, { path: String(p), born: fs.fstatSync(fd).mode & 0o777 }); return fd; };
  fs.fsyncSync = (fd) => {
    const { path, born } = paths.get(fd); const kind = fs.fstatSync(fd).isDirectory() ? 'folder' : 'file'; count[kind] += 1;
    const err = fail(kind, short(path), count[kind]); if (err) { log.push({ op: 'failed', path }); throw err; }
    log.push({ op: 'sync', path, kind, born, text: kind === 'file' ? bytes(path) : null }); return real.fsyncSync(fd);
  };
  fs.renameSync = (from, to) => { const text = bytes(from); real.renameSync(from, to); log.push({ op: 'rename', path: to, from, text }); };
  syncBuiltinESMExports();
  let error = null; try { await work(); } catch (err) { error = err; } finally { Object.assign(fs, real); syncBuiltinESMExports(); }
  return { log, error, files: log.filter((x) => x.op === 'rename').map((x) => short(x.path)) };
}
// Each rename has, right before it, the fsync of the same whole bytes, and right after it, the fsync of its folder. Nothing else is in the record.
function onDiskEachTime(log) {
  assert.equal(log.length % 3, 0, JSON.stringify(log.map((x) => [x.op, basename(x.path)])));
  for (let i = 0; i < log.length; i += 3) {
    const [file, rename, folder] = log.slice(i, i + 3); const what = basename(rename.path);
    assert.deepEqual([file.op, rename.op, folder.op], ['sync', 'rename', 'sync'], what);
    assert.deepEqual([file.path, folder.path], [rename.from, dirname(rename.path)], what);
    assert.ok(file.text.length > 0 && file.text === rename.text, `${what}: forced to disk with all its bytes`);
  }
}
const ORDER = ['a.json.prev', 'a.json', 'a.meta', 'live', '.current'];

test('HND-T69 §1 a switch: the saved copy is on disk before the live file changes, then .current', async (t) => {
  const e = await box(t); e.putLive(cred('tok-a-later')); const w = await watched(e, () => e.acc.use('b'));
  assert.equal(w.error, null); assert.deepEqual(w.files, ORDER); onDiskEachTime(w.log);
  assert.deepEqual([tokenIn(e.slot('a')), tokenIn(e.live), e.current(), e.litter()], ['tok-a-later', 'tok-b-new', 'b', []]);
});

test('HND-T69 §1 saveLive in doubt, an unreadable live file, and a replace are on disk file by file too', async (t) => {
  let e = await box(t); e.putLive(cred('tok-down-1', { expiresAt: 1_950_000_000_000 }));
  let w = await watched(e, () => e.acc.saveLive({ expect: 'a', unverifiedOk: true })); assert.equal(w.error, null);
  assert.deepEqual(w.files, ['a.meta', 'a.json.prev', 'a.json', 'a.meta']); onDiskEachTime(w.log);

  e = await box(t); e.putLive('{broken'); w = await watched(e, () => e.acc.use('b')); assert.equal(w.error, null); onDiskEachTime(w.log);
  assert.deepEqual(w.files.map((f) => f.replace(/^before-desk-.*(json|meta)$/, 'kept.$1')), ['kept.json', 'kept.meta', 'live', '.current']);

  e = await box(t); e.putLive(cred('tok-c-live')); const { id } = await e.acc.startLogin('b'); t.after(() => e.acc.cancelLogin(id));
  await assert.rejects(e.acc.finishLogin(id, 'c/c'), { code: 'wrong_account' });
  w = await watched(e, () => e.acc.finishLogin(id, '', { replace: true })); assert.equal(w.error, null); onDiskEachTime(w.log);
  assert.deepEqual(w.files, ['b.json.prev', 'b.json', '.current', 'b.meta']); // .current before the meta
});

test('HND-T69 §2 a file that cannot be forced to disk is a failed save: that file and all after it stay as they were', async (t) => {
  for (let n = 1; n <= ORDER.length; n += 1) {
    const e = await box(t); e.putLive(cred('tok-a-later')); const old = Object.fromEntries([e.slot('a'), join(e.slots, 'a.meta'), e.live, join(e.slots, '.current')].map((f) => [f, bytes(f)]));
    const w = await watched(e, () => e.acc.use('b'), (kind, name, i) => (kind === 'file' && i === n ? broken('EIO') : null));
    assert.equal(w.error?.code, 'EIO', ORDER[n - 1]); assert.deepEqual(w.files, ORDER.slice(0, n - 1));
    Object.keys(old).forEach((f, i) => { if (i + 1 >= n - 1) assert.equal(bytes(f), old[f], `${ORDER[n - 1]} failed: ${basename(f)}`); });
    assert.deepEqual(e.litter(), [], 'no copy of a sign-in is left behind');
    assert.equal((await e.acc.use('b')).active, true, 'the same switch works later');
  }
});

test('HND-T69 §3 a file system that cannot force a folder to disk does not stop a switch', async (t) => {
  for (const code of ['EINVAL', 'ENOTSUP', 'EPERM']) {
    const e = await box(t); const w = await watched(e, () => e.acc.use('b'), (kind) => (kind === 'folder' ? broken(code) : null));
    assert.equal(w.error, null, code); assert.ok(w.log.some((x) => x.op === 'failed'), 'it was tried'); assert.deepEqual([tokenIn(e.live), e.current()], ['tok-b-new', 'b'], code);
  }
});

test('HND-T69 §3 a broken disk under the folder of the saved copy: the live file is not touched', async (t) => {
  const e = await box(t); const live = bytes(e.live); const w = await watched(e, () => e.acc.use('b'), (kind) => (kind === 'folder' ? broken('EIO') : null));
  assert.deepEqual([w.error?.code, bytes(e.live) === live, e.current(), e.litter()], ['EIO', true, 'a', []]);
});

test('HND-T69 §4 each file is readable by its owner only from its first moment, whatever the umask and the mode of the source', async (t) => {
  const e = await box(t); fs.chmodSync(e.slot('b'), 0o644); fs.chmodSync(e.live, 0o644); const mask = process.umask(0);
  let w; try { w = await watched(e, () => e.acc.use('b')); } finally { process.umask(mask); }
  const born = w.log.filter((x) => x.kind === 'file').map((x) => x.born); assert.equal(w.error, null); assert.ok(born.length >= 4); assert.deepEqual([...new Set(born)], [0o600]);
  for (const f of [e.live, e.slot('a'), join(e.slots, 'a.meta'), join(e.slots, '.current')]) assert.equal(fs.statSync(f).mode & 0o777, 0o600, basename(f));
});
