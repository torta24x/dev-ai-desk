// HND-T10 (T-0247; plan HND-T7 "snapshot 18 + 6, board1222 id"): the snapshot names every Claude in tmux with what a
// resume needs, the tmux sessions that stay untouched, and any Claude outside tmux. Seam: openSnapshot().take() on a made-up box.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fullBox, U } from './fixtures/handover/box.mjs';
import { openSnapshot } from '../src/handover-snapshot.mjs';

const { b, s } = await fullBox(); test.after(() => b.end());
const snap = await openSnapshot({ box: b.box, config: b.config, scan: b.scan }).take().catch((e) => e); // an error fails each test below on its own
const row = (n) => snap.sessions.find((r) => r.name === n);

test('HND-T10 §1 one row per Claude, sorted by name, a second pane under its own name', () => {
  assert.deepEqual(snap.sessions.map((r) => r.name), ['alder', 'birch', 'cedar', 'dogwood', 'elm', 'fir', 'fir:1.0']);
  assert.equal(row('fir').sessionId, U(6)); assert.equal(row('fir:1.0').sessionId, U(7));
  for (const r of snap.sessions) assert.equal(r.why, null, `${r.name}: ${r.why}`);
});
test('HND-T10 §2 start flags are kept as found, without the resume flag', () => {
  assert.deepEqual(row('alder').args, ['--remote-control', 'box-alder', '--permission-mode', 'auto', '--model', 'opus', '--effort', 'medium']);
  assert.deepEqual(row('cedar').args, []);
});
test('HND-T10 §3 a session without --resume gets its id from its session file', () => {
  assert.equal(row('birch').sessionId, U(2)); assert.deepEqual(row('birch').args, ['--remote-control', 'box-birch']);
});
test('HND-T10 §4 pane, process, start time, folder, branch, sha, model and transcript of a row', () => {
  const r = row('alder');
  assert.equal(r.pane, s.alder.pane.id); assert.equal(r.panePid, s.alder.pane.pid); assert.equal(r.claudePid, s.alder.main.pid);
  assert.equal(r.procStart, String(s.alder.main.start)); assert.equal(r.cwd, s.alder.cwd);
  assert.equal(r.branch, 'feature/2026-12-24-plum-press'); assert.match(r.sha, /^[0-9a-f]{7,40}$/); assert.ok(s.sha.startsWith(r.sha));
  assert.equal(r.model, 'claude-opus-5-5');
  assert.ok(r.transcript.path.endsWith(`/${U(1)}.jsonl`)); assert.ok(r.transcript.bytes > 100);
  assert.ok(r.ticket === null || /^T-\d+$/.test(r.ticket)); // null = not known, never a guess
});
test('HND-T10 §5 the sessions without Claude are listed as others, with the program name', () => {
  assert.deepEqual([...snap.others].sort((x, y) => x.name.localeCompare(y.name)).map((o) => [o.name, o.command]), [['spare', 'bash'], ['tunnel', 'cloudflared'], ['web', 'npm']]);
});
test('HND-T10 §6 a Claude outside tmux is a stray, named with its parent program', () => {
  assert.deepEqual(snap.strays, [{ pid: s.stray.pid, parent: 'nightjob', session: null, stopped: false }]);
});
test('HND-T10 §7 the session file of a dead process is no session', () => {
  assert.equal(snap.sessions.length, 7);
  assert.ok(!JSON.stringify(snap).includes(U(98))); assert.ok(!JSON.stringify(snap).includes('ghost'));
});
test('HND-T10 §8 versions, clients, load and time', () => {
  assert.match(snap.versions.tmux, /3\.0a/); assert.match(snap.versions.claude, /2\.1\.329/); assert.equal(snap.versions.clients, 1);
  assert.equal(snap.load, 2); assert.equal(snap.at, new Date(b.box.now()).toISOString()); assert.deepEqual(snap.notLooked.filter((n) => !/not-there/.test(n)), []);
});
