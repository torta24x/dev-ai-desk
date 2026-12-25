// HND-T12 (T-0247; plan HND-T13, HND-T20): who holds and who waits for the proof lock (by /proc/locks, never fuser), pushes
// that run, and everything that types into tmux or starts Claude. Seam: openSnapshot().take() on a made-up box.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { basename, join } from 'node:path';
import { fullBox, calmBox } from './fixtures/handover/box.mjs';
import { openSnapshot } from '../src/handover-snapshot.mjs';

const { b, s } = await fullBox(); test.after(() => b.end());
const take = (x) => openSnapshot({ box: x.box, config: x.config, scan: x.scan }).take();
const snap = await take(b).catch((e) => e); // an error fails each test below on its own

test('HND-T12 §1 the holder of the proof lock is found by the lock table; one that no Claude started is detached', () => {
  assert.equal(snap.proof.held, true);
  assert.deepEqual(snap.proof.holder, { pid: s.holder.pid, session: null, detached: true });
});
test('HND-T12 §2 the one that waits is named with the session it belongs to, and would end with it', () => {
  assert.deepEqual(snap.proof.waiting, [{ pid: s.waiter.pid, session: 'elm', detached: false }]);
});
test('HND-T12 §3 a lock on another file is not the proof, and a free lock reads as free', async () => {
  assert.ok(!JSON.stringify(snap.proof).includes(String(s.otherLocker.pid)));
  const c = await calmBox(); const p = (await take(c)).proof; c.end();
  assert.deepEqual(p, { held: false, holder: null, waiting: [] });
});
test('HND-T12 §4 a git push is found with its session; a git log about pushes is none', () => {
  assert.deepEqual(snap.pushes, [{ pid: s.push.pid, session: 'dogwood' }]);
});
test('HND-T12 §5 crontab lines that type or start Claude, by line number; comments and paths are none', () => {
  const t = snap.typers.filter((x) => x.where === 'crontab').map((x) => [x.line, x.kind, x.held]);
  assert.deepEqual(t, [[3, 'types', false], [4, 'starts', false]]);
});
test('HND-T12 §6 scripts that type or start Claude; a script with a hold guard is held; a comment is none', () => {
  const t = snap.typers.filter((x) => x.where !== 'crontab'); const of = (f) => t.filter((x) => basename(x.where) === basename(f));
  assert.ok(of(s.typing).length >= 1); assert.ok(of(s.typing).every((x) => x.kind === 'types' && x.held === false));
  assert.ok(of(s.heldTyper).length >= 1); assert.ok(of(s.heldTyper).every((x) => x.held === true));
  assert.ok(of(s.starter).some((x) => x.kind === 'starts' && x.held === false));
  assert.deepEqual(of(s.harmless), []);
});
test('HND-T12 §7 a typer that only a script called by a script reaches is found', async () => {
  const c = await calmBox(); const deep = c.file(join(c.home, 'bin', 'deep.sh'), 'tmux send-keys -t alder Enter\n'); const mid = c.file(join(c.home, 'bin', 'mid.sh'), `bash ${deep}\n`); const outer = c.file(join(c.home, 'bin', 'outer.sh'), `bash ${mid}\n`);
  c.cron = `* * * * * ${outer}\n`; const t = (await take(c)).typers; c.end();
  assert.ok(t.some((x) => /deep\.sh/.test(`${x.what} ${x.where}`) && x.kind === 'types' && x.held === false), JSON.stringify(t));
});
