// HND-T92 [sev:high] T-0258. Words (finding of the T-0204 brief, not owner words): "src/accounts.mjs:168 makes desk-login- folders; nothing
// removes them when the desk process ends while a sign-in waits. A kill between the pasted code and the clean-up could leave real sign-in data there (folder mode 700)."
// §1 a desk killed after the sign-in was written, before its clean-up: the next sweep removes the folder; the saved accounts stay byte for byte.
// §2 two desks, one temp folder: the sweep of one never touches the waiting sign-in of the other, whatever its age.
// §3 a mark whose pid now belongs to another process, or to one that is over but not yet collected: removed.
// §4 a removal killed at any point is finished by the next one.
// §5 two sweeps over the same leftovers at once: both end well, each folder is counted once.
// §6 the desk as it is started: one log line with counts, only when there was something, and nothing of what was in the folders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SECRET, bytes, other, sleep, until } from './hnd-t60-signin-box.mjs';
import { TMP, box90, desk90, home90, leftover, link, loginNames, markOf, picture, server90, there } from './hnd-t90-login-box.mjs';
import { procStat } from '../src/proc-stat.mjs';

const none = (e) => assert.deepEqual([...loginNames(e.root), ...loginNames(TMP)], [], 'a sign-in folder is left');
const swept = (acc, removed, failed = 0) => { assert.equal(typeof acc.sweepLogins, 'function', 'no sweepLogins'); assert.deepEqual(acc.sweepLogins(), { removed, failed }); };

test('HND-T92 §1 KILL after the sign-in is written, before the clean-up: the next desk removes it, the accounts are untouched', async (t) => {
  const e = await box90(t); const before = e.everything(); const d = desk90(t, e); const id = await d.start('a'); const dir = e.folder(); assert.equal((await d.ask('dieAtGuard', id, 'a/a')).ended?.signal, 'SIGKILL');
  assert.match(bytes(join(dir, '.credentials.json')), SECRET, 'the case this is for: a sign-in is left'); const acc = e.open(); assert.ok(there(dir), 'opening the accounts alone sweeps nothing');
  swept(acc, 1); assert.equal(there(dir), false); assert.equal(e.everything(), before, 'slots or live file changed'); swept(acc, 0); none(e);
});
test('HND-T92 §1 KILL of a desk with a sign-in that only waits, and one that was kept', async (t) => {
  const e = await box90(t); const before = e.everything(); const d = desk90(t, e); await d.start('c'); const id = await d.start('b'); assert.equal((await d.ask('finish', id, 'z/z')).code, 'wrong_account'); d.child.kill('SIGKILL'); await d.end; await sleep(200);
  assert.ok(there(e.folder(0)) && there(e.folder(1))); swept(e.open(), 2); none(e); assert.equal(e.everything(), before);
});

test('HND-T92 §2 another desk sweeps while a sign-in waits: it stays, whatever its age, and can be finished', async (t) => {
  const e = await box90(t); const d = desk90(t, e); const id = await d.start('b'); const dir = e.folder(); const old = new Date(Date.now() - 30 * 86_400_000);
  for (const n of ['.desk-mark', '.']) if (there(join(dir, n))) utimesSync(join(dir, n), old, old); const dead = leftover(e); const was = picture(dir);
  swept(e.open(), 1); assert.equal(there(dead), false); assert.equal(picture(dir), was, 'a running sign-in was touched');
  assert.equal((await d.ask('finish', id, 'z/z')).code, 'wrong_account'); swept(e.open(), 0); assert.ok(there(join(dir, '.credentials.json')), 'a kept sign-in was touched');
  assert.equal((await d.ask('finish', id, 'z/z', { replace: true })).ok?.name, 'b', 'the sign-in can be finished'); await until('its own desk removes it', () => !there(dir), 3000);
});
test('HND-T92 §2 a desk never sweeps its own waiting sign-in', async (t) => { const e = await box90(t); const acc = e.open(); const { id } = await acc.startLogin('c'); swept(acc, 0); assert.ok(there(e.folder())); assert.equal((await acc.finishLogin(id, 'c/c')).name, 'c'); });

test('HND-T92 §3 the pid lives but is another process now: removed', async (t) => { const e = await box90(t); const dir = leftover(e, { mark: markOf(e, { pid: process.pid, start: String(Number(procStat(process.pid).start) + 1) }) }); swept(e.open(), 1); assert.equal(there(dir), false); });
test('HND-T92 §3 the same pid and the same start: stays', async (t) => { const e = await box90(t); const dir = leftover(e, { mark: markOf(e, { pid: process.pid, start: procStat(process.pid).start }) }); const was = picture(dir); swept(e.open(), 0); assert.equal(picture(dir), was); });
test('HND-T92 §3 a desk that ended but was not collected by its parent: removed', async (t) => {
  const p = spawn('sh', ['-c', 'sleep 0.2 & echo $!; exec sleep 20'], { stdio: ['ignore', 'pipe', 'ignore'] }); t.after(() => p.kill('SIGKILL')); const pid = await new Promise((r) => p.stdout.once('data', (x) => r(Number(String(x)))));
  await until('a zombie', () => procStat(pid)?.state === 'Z', 5000); const e = await box90(t); const dir = leftover(e, { mark: markOf(e, { pid, start: procStat(pid).start }) }); swept(e.open(), 1); assert.equal(there(dir), false);
});

test('HND-T92 §4 mark and one file left by a removal that was killed: the next sweep finishes', async (t) => {
  const e = await box90(t); const dir = join(e.root, 'desk-login-halfwy'); mkdirSync(dir, { mode: 0o700 }); writeFileSync(join(dir, '.credentials.json'), 'tok-half'); writeFileSync(join(dir, '.desk-mark'), JSON.stringify(markOf(e)), { mode: 0o600 }); swept(e.open(), 1); assert.equal(there(dir), false);
});
test('HND-T92 §4 a sweep killed before each of its steps in turn: the next one always finishes, only an empty folder may stay', async (t) => {
  const e = await box90(t); let steps = 0; let kills = 0;
  for (let at = 1; at < 30; at += 1) {
    const dir = leftover(e); writeFileSync(join(dir, 'settings.json'), '{}'); link('/nowhere', join(dir, 'zz-link'));
    const d = desk90(t, e, { prelude: `let n = 0; for (const k of ['unlinkSync', 'rmdirSync', 'rmSync']) { const real = fs[k]; fs[k] = (p, ...m) => { if (String(p).startsWith(${JSON.stringify(dir)}) && (n += 1) === ${at}) process.kill(process.pid, 'SIGKILL'); return real(p, ...m); }; }` });
    const a = await d.ask('sweep'); if (!a.ended) { assert.deepEqual(a.ok, { removed: 1, failed: 0 }); d.child.kill('SIGKILL'); break; }
    kills += 1; assert.equal(a.ended.signal, 'SIGKILL'); assert.ok(there(dir), 'the kill was before the last step'); const left = readdirSync(dir).length;
    e.open().sweepLogins(); steps = at; if (there(dir)) { assert.equal(left, 0, `killed before step ${at}: sign-in files stay for ever`); assert.deepEqual(readdirSync(dir), []); (await import('node:fs')).rmdirSync(dir); }
  }
  assert.ok(kills >= 5, `only ${kills} steps seen`); assert.equal(steps, kills); none(e);
});

test('HND-T92 §5 two sweeps at once over the same leftovers: both return, each folder is counted once, none failed', async (t) => {
  const e = await box90(t); const roots = Array.from({ length: 25 }, (_, i) => { const r = join(e.root, `r${i}`); mkdirSync(r); return r; }); for (const root of roots) { const dir = leftover(e, { root }); for (let i = 0; i < 20; i += 1) writeFileSync(join(dir, `f${i}`), 'x'); }
  const at = Date.now() + 2500; const body = `const all = ${JSON.stringify(roots)}.map((loginRoot) => openAccounts({ ...${JSON.stringify(e.options)}, loginRoot })); const got = []; for (let i = 0; i < all.length; i += 1) { while (Date.now() < ${at} + i * 40); got.push(all[i].sweepLogins()); } tell({ got });`;
  const ends = await Promise.all([other(t, e, body).end, other(t, e, body).end]); const got = ends.map((x) => { assert.equal(x.lines.at(-1)?.done, true, x.text.slice(-300)); return x.lines[0].got; });
  roots.forEach((root, i) => { assert.deepEqual(readdirSync(root), []); assert.equal(got[0][i].removed + got[1][i].removed, 1, `folder ${i}`); assert.equal(got[0][i].failed + got[1][i].failed, 0, `folder ${i}`); });
});

const LINE = /sign-in folder/; const about = (d) => d.said.split('\n').filter((l) => LINE.test(l));
test('HND-T92 §6 the desk at its start: one line with counts and nothing else; the next start says nothing', async (t) => {
  const e = await box90(t); const h = home90(e); const dirs = [1, 2, 3].map(() => leftover(e, { mark: markOf(e, { home: h.hash }) }));
  const d = await server90(t, e, h); for (const dir of dirs) assert.equal(there(dir), false, 'left at the start'); assert.deepEqual(about(d), ['Dev Desk removed 3 sign-in folders of an ended desk (0 could not be removed)']);
  assert.doesNotMatch(d.said, SECRET); for (const word of ['desk-login-', e.root, '.credentials', 'cache']) assert.ok(!d.said.includes(word), `the log says ${word}`); d.child.kill('SIGTERM'); await d.end;
  const again = await server90(t, e, h); assert.deepEqual(about(again), []);
});
