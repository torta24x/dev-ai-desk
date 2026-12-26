// HND-T93 [sev:high] T-0258. Words (finding of the T-0204 brief, not owner words): "src/accounts.mjs:168 makes desk-login- folders; nothing
// removes them when the desk process ends while a sign-in waits. A kill between the pasted code and the clean-up could leave real sign-in data there (folder mode 700)."
// What a sweep must leave alone. In each case a real leftover lies beside it and is removed, so "stays" is never the answer of a sweep that did nothing.
// Red before the change only because there is no sweep yet; the proof of each guard is its planted fault.
// §1 no mark, or one that is not whole, too long, a link, a folder, a pipe, a second name of a file, with no usable start or pid: stays, also when old.
// §2 the name is a link (its target stays too), a file, or a folder others may enter: stays. A folder of another user cannot be made without
//    root: the user test in the code is covered by reading only.
// §3 a link inside a leftover goes; its target and what is in it stay.
// §4 a name that is not exactly the one the desk gives: stays.
// §5 no /proc: nothing is known about any process, so all stays; a sign-in still works.
// §6 a removal that fails is counted, keeps its mark, stops neither the sweep nor the start, and is finished later.
// §7 the leftover of a desk with another accounts folder: stays. §8 the leftover of a desk in another pid namespace: stays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, linkSync, mkdirSync, realpathSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bytes, until } from './hnd-t60-signin-box.mjs';
import { ROOT_USER, box90, desk90, ended, home90, leftover, link, markOf, picture, server90, there } from './hnd-t90-login-box.mjs';

const sweep = (acc) => { assert.equal(typeof acc.sweepLogins, 'function', 'no sweepLogins'); return acc.sweepLogins(); };
// Everything in the temp folder of the box stays as it is, but the one real leftover beside it.
const stays = async (e, what, { more = {} } = {}) => { const was = picture(e.root); const real = leftover(e); assert.deepEqual(sweep(e.open(more)), { removed: 1, failed: 0 }, what); assert.equal(there(real), false, 'the control'); assert.equal(picture(e.root), was, what); };
const old = new Date(Date.now() - 40 * 86_400_000);

const MARKS = {
  'no mark': () => null, 'an empty mark': () => '', 'half a mark': (e) => JSON.stringify(markOf(e)).slice(0, 40), 'text that is no object': () => '7', 'null': () => 'null', 'a list': () => '[]',
  'over 200 bytes': (e) => JSON.stringify(markOf(e, { more: 'x'.repeat(200) })), 'start null': (e) => markOf(e, { start: null }), 'start missing': (e) => markOf(e, { start: undefined }), 'start not digits': (e) => markOf(e, { start: 'soon' }),
  'pid zero': (e) => markOf(e, { pid: 0 }), 'pid below zero': (e) => markOf(e, { pid: -1 }), 'pid as text': (e) => markOf(e, { pid: String(ended().pid) }), 'pid not whole': (e) => markOf(e, { pid: 1.5 }), 'pid missing': (e) => markOf(e, { pid: undefined }),
};
test('HND-T93 §1 no mark or a broken one: stays, also when old', async (t) => {
  for (const [what, mark] of Object.entries(MARKS)) await t.test(what, async (s) => { const e = await box90(s); const dir = leftover(e, { mark: mark(e) }); if (there(join(dir, '.desk-mark'))) utimesSync(join(dir, '.desk-mark'), old, old); utimesSync(dir, old, old); await stays(e, what); });
});
test('HND-T93 §1 a mark that is a link to a good mark, a folder, or a second name of a file: stays', async (t) => {
  for (const [what, put] of [['link', (good, at) => link(good, at)], ['folder', (_, at) => mkdirSync(at)], ['second name', (good, at) => linkSync(good, at)]]) await t.test(what, async (s) => {
    const e = await box90(s); const good = join(e.dir, 'good-mark'); writeFileSync(good, JSON.stringify(markOf(e)), { mode: 0o600 }); const dir = leftover(e, { mark: null }); put(good, join(dir, '.desk-mark')); const text = bytes(good); await stays(e, what); assert.equal(bytes(good), text);
  });
});
test('HND-T93 §1 a mark that is a pipe holds no desk up, and stays', async (t) => {
  const e = await box90(t); const dir = leftover(e, { mark: null }); execFileSync('mkfifo', [join(dir, '.desk-mark')]); const real = leftover(e); const d = desk90(t, e); await d.ask('hello'); let a = null; d.ask('sweep').then((x) => { a = x; });
  await until('the sweep comes back', () => a, 10_000); assert.deepEqual(a.ok, { removed: 1, failed: 0 }); assert.equal(there(real), false); assert.ok(there(join(dir, '.desk-mark')));
});

test('HND-T93 §2 the name is a link to a folder that would itself be a leftover: link and target stay', async (t) => {
  const e = await box90(t); const away = join(e.dir, 'away'); mkdirSync(away); const target = leftover(e, { root: away }); link(target, join(e.root, 'desk-login-linked')); const was = picture(target); await stays(e, 'a link'); assert.equal(picture(target), was, 'the target was emptied');
});
test('HND-T93 §2 a file of that name stays', async (t) => { const e = await box90(t); writeFileSync(join(e.root, 'desk-login-afile1'), 'x'); await stays(e, 'a file'); });
test('HND-T93 §2 a folder that others may enter or read stays: the desk makes none', async (t) => { const e = await box90(t); for (const mode of [0o755, 0o750, 0o710, 0o701, 0o704]) leftover(e, { mode }); await stays(e, 'a wide folder'); });

test('HND-T93 §3 a link inside a leftover goes, its target and what is in it stay', async (t) => {
  const e = await box90(t); const target = join(e.dir, 'target'); mkdirSync(join(target, 'deep'), { recursive: true }); writeFileSync(join(target, 'deep', 'keep'), 'kept'); writeFileSync(join(target, 'file'), 'kept'); const was = picture(target);
  const dir = leftover(e); link(target, join(dir, 'to-folder')); link(join(target, 'file'), join(dir, 'to-file')); link(target, join(dir, 'cache', 'deeper')); link('/nowhere/at/all', join(dir, 'to-nothing'));
  assert.deepEqual(sweep(e.open()), { removed: 1, failed: 0 }); assert.equal(there(dir), false); assert.equal(picture(target), was, 'the removal went through a link');
});

test('HND-T93 §4 a name that is not the one the desk gives stays', async (t) => {
  const e = await box90(t); for (const name of ['desk-login-x', 'desk-login-', 'desk-login-ABCDEF.bak', 'desk-login-ABCDEFG', 'desk-login-ABC-EF', 'desk-login-ABC_EF', 'x-desk-login-ABCDEF', 'desk-login-ABCDEF\n', 'Desk-login-ABCDEF']) leftover(e, { name }); await stays(e, 'another name');
});

test('HND-T93 §5 with no /proc nothing is swept, and a sign-in still works', async (t) => {
  const e = await box90(t); leftover(e); const was = picture(e.root); const acc = e.open({ procRoot: join(e.dir, 'no-proc') }); assert.deepEqual(sweep(acc), { removed: 0, failed: 0 }); assert.equal(picture(e.root), was);
  const { id } = await acc.startLogin('c'); assert.equal((await acc.finishLogin(id, 'c/c')).name, 'c'); await until('gone', () => !there(e.folder()), 3000); assert.deepEqual(sweep(e.open()), { removed: 1, failed: 0 }, 'the control');
});

const hard = (t, dir) => { const h = join(dir, 'hard'); mkdirSync(h); writeFileSync(join(h, 'x'), 'tok-hard'); chmodSync(h, 0o500); const free = () => { try { chmodSync(h, 0o700); } catch { /* gone */ } }; t.after(free); return free; };
test('HND-T93 §6 a removal that fails: counted once, the others go on, the mark stays, a later sweep finishes', { skip: ROOT_USER && 'root removes everything' }, async (t) => {
  const e = await box90(t); const bad = leftover(e, { name: 'desk-login-AAAAAA' }); const free = hard(t, bad); const good = [leftover(e), leftover(e)]; assert.deepEqual(sweep(e.open()), { removed: 2, failed: 1 }); for (const g of good) assert.equal(there(g), false);
  assert.ok(there(join(bad, 'hard', 'x'))); assert.ok(there(join(bad, '.desk-mark')), 'without its mark it would stay for ever'); free(); assert.deepEqual(sweep(e.open()), { removed: 1, failed: 0 }); assert.equal(there(bad), false);
});
test('HND-T93 §6 the desk starts all the same and says how many could not be removed', { skip: ROOT_USER && 'root removes everything' }, async (t) => {
  const e = await box90(t); const h = home90(e); hard(t, leftover(e, { mark: markOf(e, { home: h.hash }) })); leftover(e, { mark: markOf(e, { home: h.hash }) }); const d = await server90(t, e, h);
  assert.deepEqual(d.said.split('\n').filter((l) => /sign-in folder/.test(l)), ['Dev Desk removed 1 sign-in folders of an ended desk (1 could not be removed)']); assert.doesNotMatch(d.said, /tok-|desk-login-/); assert.equal((await d.get('/api/accounts')).status, 200);
});
test('HND-T93 §6 a temp folder that cannot be listed: the sweep returns', async (t) => { const e = await box90(t); assert.deepEqual(sweep(e.open({ loginRoot: join(e.dir, 'none') })), { removed: 0, failed: 0 }); });

test('HND-T93 §7 the leftover of a desk with another accounts folder stays', async (t) => {
  const e = await box90(t); leftover(e, { mark: markOf(e, { home: '0123456789abcdef' }) }); leftover(e, { mark: markOf(e, { home: undefined }) }); leftover(e, { mark: markOf(e, { home: null }) }); await stays(e, 'another home');
});
test('HND-T93 §7 the accounts folder reached through a link is the same accounts folder', async (t) => {
  const e = await box90(t); const real = join(e.dir, 'slots-real'); renameSync(e.slots, real); link(real, e.slots); leftover(e, { mark: markOf(e, { home: (await import('node:crypto')).createHash('sha256').update(realpathSync(real)).digest('hex').slice(0, 16) }) }); assert.deepEqual(sweep(e.open()), { removed: 1, failed: 0 }); rmSync(e.slots); renameSync(real, e.slots);
});
test('HND-T93 §8 the leftover of a desk in another pid namespace stays', async (t) => {
  const e = await box90(t); for (const ns of ['pid:[1]', undefined, null, '']) leftover(e, { mark: markOf(e, { ns }) }); await stays(e, 'another container');
});
