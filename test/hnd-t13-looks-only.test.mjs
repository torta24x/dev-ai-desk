// HND-T13 (T-0247; plan HND-T9 "dry run: zero send-keys, zero writes"): the look reads and nothing else, and says what it could
// not read. Seam: openSnapshot() take() and manifest() on a made-up box that records every call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, lstatSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fullBox, calmBox, leaks } from './fixtures/handover/box.mjs';
import { openSnapshot } from '../src/handover-snapshot.mjs';

const tree = (d, out = {}) => { for (const n of readdirSync(d)) { const p = join(d, n); const st = lstatSync(p); if (st.isDirectory()) tree(p, out); else out[p] = `${st.size} ${st.mtimeMs} ${st.mode}`; } return out; };
const open = (b) => openSnapshot({ box: b.box, config: b.config, scan: b.scan });

test('HND-T13 §1 no key, no start, no kill, no write: every call is a read and the box is the same after', async () => {
  const { b } = await fullBox(); b.config.sumRoots = [b.claudeDir]; const before = tree(b.top);
  const o = open(b); await o.take(); await o.manifest();
  assert.ok(b.calls.length > 5); assert.deepEqual(b.refused, []); assert.deepEqual(tree(b.top), before); b.end();
});
test('HND-T13 §2 no tmux server: a refusal with its fix', async () => {
  const b = await calmBox(); b.tmuxUp = false;
  await assert.rejects(open(b).take(), (e) => e.code === 'no_tmux' && /tmux/.test(e.message) && /start the sessions in tmux/.test(e.reason)); b.end();
});
test('HND-T13 §3 a part that cannot be read is named, the rest is still there, and no text of the error is kept', async () => {
  const b = await calmBox(); b.crontabFails = true; const snap = await open(b).take(); b.end();
  assert.equal(snap.notLooked.length, 1); assert.match(snap.notLooked[0], /cron/i); assert.equal(snap.sessions.length, 2); assert.deepEqual(leaks(snap), []);
});
test('HND-T13 §4 git does not answer: branch and sha are null, never a guess', async () => {
  const b = await calmBox(); b.failCmd = (c) => c === 'git'; const snap = await open(b).take(); b.end();
  for (const r of snap.sessions) { assert.equal(r.branch, null); assert.equal(r.sha, null); } assert.deepEqual(leaks(snap), []);
});
test('HND-T13 §5 no lock table: the proof is unknown (null) and named, not free', async () => {
  const b = await calmBox(); b.box.procDir = join(b.top, 'proc'); const { rmSync } = await import('node:fs'); rmSync(join(b.procDir, 'locks'));
  const snap = await open(b).take(); b.end(); assert.equal(snap.proof, null); assert.ok(snap.notLooked.some((n) => /proof|lock/i.test(n)), String(snap.notLooked));
});
test('HND-T13 §6 a broken session file or transcript line does not stop the look', async () => {
  const b = await calmBox(); const r = b.panes[0]; const pid = [...b.procs.values()].find((p) => p.ppid === r.pid).pid;
  writeFileSync(join(b.sessionsDir, `${pid}.json`), '{"pid":'); const snap = await open(b).take(); b.end();
  assert.equal(snap.sessions.length, 2); assert.equal(snap.sessions[0].name, 'alder'); assert.equal(snap.sessions[0].status, null);
});
test('HND-T13 §7 a script of the list that is not there is not a typer and does not stop the look', async () => {
  const b = await calmBox(); b.config.typerFiles = [join(b.home, 'bin', 'gone')]; const snap = await open(b).take(); b.end();
  assert.deepEqual(snap.typers, []); assert.equal(snap.sessions.length, 2);
});
