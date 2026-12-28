// HND-T26 (T-0247, review 1: findings 3, 4b, 4c, 4d, 5, 9): what the look missed or called fine without having seen it.
// Seam: openSnapshot().take(), then checks() and snapshotPage(), on a made-up box.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { calmBox, makeBox, accounts, U } from './fixtures/handover/box.mjs';
import { openSnapshot, snapshotPage } from '../src/handover-snapshot.mjs';

const look = async (b) => {
  const S = openSnapshot({ box: b.box, config: b.config, scan: b.scan }), snap = await S.take(); b.end();
  const checks = S.checks({ snapshot: snap, accounts: accounts(), from: 'north', to: 'south' });
  return { snap, checks, row: (n) => snap.sessions.find((r) => r.name === n), fine: (about) => checks.some((c) => c.about === about && c.level === 'PASS'), fail: (re) => checks.some((c) => c.level === 'FAIL' && re.test(c.words)) };
};
const catFails = (b, cmd, re = /./) => { b.failCmd = (c, a) => c === cmd && re.test(a.join(' ')); };

test('HND-T26 §1 a Claude stopped with Ctrl-Z is a FAIL with its tmux name, and its tmux session is not "untouched"', async () => {
  const b = await calmBox(); const c = b.claude('susp', { id: U(3) }); c.main.stat = 'Tl'; const { snap, fine, fail } = await look(b);
  assert.ok(fail(/susp/)); assert.ok(fail(new RegExp(String(c.main.pid)))); assert.ok(!snap.others.some((o) => o.name === 'susp'));
  assert.equal(fine('strays'), false); assert.equal(fine('sessions'), false); assert.equal(fine('dialogs'), false);
});
test('HND-T26 §2 a stopped Claude beside a running one in the same pane is named too', async () => {
  const b = await calmBox(); const c = b.claude('quince', { id: U(3) }); const old = b.proc(c.pane.pid, ['/opt/node/bin/claude', '--resume', U(4)], { stat: 'T' });
  const { fail, row } = await look(b); assert.equal(row('quince').why, null); assert.ok(fail(new RegExp(`${old.pid}.*quince`)));
});
test('HND-T26 §3 the first ps fails and the second does not: the Claudes are named, nothing about them is fine', async () => {
  const b = await calmBox(); let n = 0; b.failCmd = (c) => c === 'ps' && ++n === 1; const { snap, fine, fail } = await look(b);
  assert.equal(snap.sessions.length, 0); assert.ok(fail(/alder/) && fail(/birch/)); for (const a of ['sessions', 'strays', 'dialogs']) assert.equal(fine(a), false, a);
});
test('HND-T26 §4 the second ps does not show a session of the first: not fine', async () => {
  const b = await calmBox(); const scan = b.scan; b.scan = async () => { const r = await scan(); b.procs.delete(b.procs.get(r.panes[1].claudePid).pid); return r; };
  const { fine, checks } = await look(b); assert.equal(fine('sessions'), false); assert.ok(checks.some((c) => /birch/.test(c.words)));
});
test('HND-T26 §5 the start flags could not be read: never PASS, named, and its page does not say "none"', async () => {
  const b = makeBox(); b.claude('quince', { id: U(3), args: ['--model', 'opus'] }); catFails(b, 'cat', /cmdline/); const { snap, row, fine, fail } = await look(b);
  assert.equal(fine('sessions'), false); assert.ok(fail(/quince/)); assert.ok(snap.notLooked.some((x) => /flags.*quince/.test(x))); assert.doesNotMatch(snapshotPage(row('quince'), snap), /start flags: none/);
});
// what stands behind "claude" | the word that must not come back as a flag
for (const [i, [argv, word]] of [
  [['--resume', '--permission-mode', 'auto'], 'auto'], [['--resume', 'plum', '--model', 'opus'], 'plum'], [['-r', '--verbose'], '--verbose'],
  [['--resume', U(3), 'press'], 'press'], [['press'], 'press'], [['--model', 'opus', 'press'], 'press'], [['--continue', 'press'], 'press'],
  [['--remote-control', '--resume', U(3), 'press'], 'press'], [['--dangerously-skip-permissions', 'press'], 'press'], [['--model=opus', 'press'], 'press'], [['--', 'press'], 'press'],
].entries()) test(`HND-T26 §6.${i + 1} claude ${argv.join(' ').replace(U(3), '<id>')}: hidden and named`, async () => {
  const b = await calmBox(); b.claude('quince', { id: U(3), resume: false, args: argv }); const { snap, row, fail } = await look(b);
  assert.deepEqual(row('quince').args, []); assert.equal(row('quince').why, 'args_hidden'); assert.ok(fail(/quince/)); assert.ok(!JSON.stringify(row('quince')).includes(`"${word}"`)); assert.match(snapshotPage(row('quince'), snap), /not written down/);
});
for (const [i, args] of [['--remote-control', 'box', '--permission-mode', 'auto', '--model', 'opus[1m]', '--effort', 'medium'], ['--verbose', '--model=opus'], ['--allowedTools', 'Read', 'Bash(git log *)', '--add-dir', '/a', '/b'], ['--remote-control']].entries())
  test(`HND-T26 §7.${i + 1} good flags stay whole: ${args.join(' ')}`, async () => {
    const b = await calmBox(); b.claude('quince', { id: U(3), args }); b.claude('rowan', { id: U(4), args: [...args, '--resume'], resume: false }); const { row, fine } = await look(b);
    assert.deepEqual(row('quince').args, args); assert.equal(row('quince').why, null); assert.deepEqual(row('rowan').args, args); assert.equal(fine('sessions'), true);
  });
for (const [i, args] of [['--settings', '{"env":{"PGPASS":"plumtree77"}}'], ['--settings', ' {"env":{"PW":"plumtree77"}}'], ['--settings={"env":{"PW":"plumtree77"}}'], ['--agents', '{"r":{"prompt":"plumtree77"}}'], ['--mcp-config', '[{"PW":"plumtree77"}]']].entries())
  test(`HND-T26 §8.${i + 1} a flag value that is JSON is not written down`, async () => {
    const b = await calmBox(); b.claude('quince', { id: U(3), args }); const { snap, row } = await look(b); assert.equal(row('quince').why, 'args_hidden'); assert.ok(!JSON.stringify(snap).includes('plumtree77'));
  });
test('HND-T26 §9 a proofLock path that does not exist is not looked at, not fine', async () => {
  const b = await calmBox(); b.config.proofLock = join(b.home, 'prooof.lock'); const { snap, fine, checks } = await look(b);
  assert.equal(snap.proof, null); assert.equal(fine('proof'), false); assert.ok(checks.some((c) => c.about === 'proof' && c.code === 'not_looked'));
});
test('HND-T26 §10 a named script that is not read (system folder, over 256 KB, a folder) is named, not fine', async () => {
  for (const make of [() => '/etc/hostname', () => '/usr/bin/env', (b) => b.file(join(b.home, 'bin', 'big.sh'), `tmux send-keys -t alder Enter\n${'# x\n'.repeat(75_000)}`), (b) => b.home]) {
    const b = await calmBox(); const f = make(b); b.config.typerFiles = [f]; const { snap, fine } = await look(b); assert.equal(fine('typers'), false, f); assert.ok(snap.notLooked.some((x) => x.startsWith('script ')), f);
  }
});
test('HND-T26 §11 a script of over 256 KB that the crontab calls is named, not fine; a big program is no script', async () => {
  for (const [name, head, told] of [['big.sh', '', true], ['big', '#!/bin/bash\n', true], ['prog', '\x7fELF', false]]) {
    const b = await calmBox(); const f = b.file(join(b.home, 'bin', name), `${head}tmux send-keys -t alder Enter\n${'# x\n'.repeat(75_000)}`); chmodSync(f, 0o755); b.cron = `1 1 * * * ${f}\n`;
    const { snap, fine } = await look(b); assert.equal(fine('typers'), !told, name); assert.equal(snap.notLooked.includes(`script ${name}`), told, name);
  }
});
test('HND-T26 §12 a session that is stopped just after the first look is named too', async () => {
  const b = await calmBox(); const scan = b.scan; b.scan = async () => { const r = await scan(); b.procs.get(r.panes[1].claudePid).stat = 'T'; return r; };
  const { fine, fail } = await look(b); assert.ok(fail(/birch(?:, window \d+)?, stopped/)); assert.equal(fine('sessions'), false); // since rework 4 the words also name the window
});
test('HND-T26 §13 a stopped Claude in a pane that already has two is named by its own row', async () => {
  const b = await calmBox(); const c = b.claude('quince', { id: U(3) }); b.proc(c.pane.pid, ['/opt/node/bin/claude'], { stat: 'Sl' }); const old = b.proc(c.pane.pid, ['/opt/node/bin/claude'], { stat: 'T' });
  const { snap, row, fail } = await look(b); assert.equal(row('quince').why, 'two_claudes'); assert.ok(fail(new RegExp(`${old.pid}.*stopped`))); assert.equal(snap.strays.length, 1);
});
// Final review, findings 1 and 5.
const newer = (b, c, id) => b.transcript(c.cwd, id, undefined, 1); // an ended session left a newer transcript in the same folder
test('HND-T26 §14 no id on the command line and no session file: the newest transcript is a guess, not an id', async () => {
  const b = await calmBox(); newer(b, b.claude('quince', { id: U(3), resume: false, noFile: true, cwd: join(b.home, 'q') }), U(77)); const { snap, row, fine, fail } = await look(b);
  assert.equal(row('quince').why, 'ambiguous_session'); assert.equal(row('quince').sessionId, null); assert.ok(!JSON.stringify(snap).includes(U(77))); assert.equal(fine('sessions'), false); assert.ok(fail(/quince/));
});
test('HND-T26 §15 the first look could not check the session file: the id in the file counts, not the newest transcript', async () => {
  const b = await calmBox(); const c = b.claude('quince', { id: U(3), resume: false, cwd: join(b.home, 'q') }); newer(b, c, U(77)); catFails(b, 'cat', new RegExp(`${c.main.pid}/stat`)); const { row, fine } = await look(b);
  assert.equal(row('quince').sessionId, U(3)); assert.equal(row('quince').why, null); assert.equal(row('quince').transcript.path.endsWith(`${U(3)}.jsonl`), true); assert.equal(fine('sessions'), true);
});
test('HND-T26 §16 the same with an older id on the command line: the file wins and the id is not called old', async () => {
  const b = await calmBox(); const c = b.claude('quince', { id: U(3), resume: false, args: ['--resume', U(4)], cwd: join(b.home, 'q') }); b.transcript(c.cwd, U(4), undefined, 900); catFails(b, 'cat', new RegExp(`${c.main.pid}/stat`));
  const { row } = await look(b); assert.equal(row('quince').sessionId, U(3)); assert.equal(row('quince').why, null);
});
test('HND-T26 §17 an id on the command line is enough when the session file is missing', async () => {
  for (const argv of [['--resume', U(3)], ['-r', U(3)], [`--session-id=${U(3)}`]]) {
    const b = await calmBox(); b.claude('quince', { id: U(3), resume: false, args: argv, noFile: true, cwd: join(b.home, 'q') }); const { row } = await look(b); assert.equal(row('quince').sessionId, U(3)); assert.equal(row('quince').why, null);
  }
});
test('HND-T26 §18 a script in a system folder that the crontab starts is named, not fine; a system program needs no row', async () => {
  for (const [cmd, told] of [['/usr/bin/ldd', 'script ldd'], ['cd /usr/bin && nohup /usr/bin/ldd x', 'script ldd'], ['/usr/bin/env sleep 5', null], ['/usr/bin/flock /tmp/x.lock /usr/bin/sleep 5', null], ['/usr/local/bin/not-there-at-all', null]]) {
    const b = await calmBox(); b.cron = `1 1 * * * ${cmd}\n`; const { snap, fine } = await look(b); assert.deepEqual(snap.notLooked, told ? [told] : [], cmd); assert.equal(fine('typers'), !told, cmd);
  }
});
test('HND-T26 §19 the first look read the session file, the second could not, and the command line has an older id: no id at all', async () => {
  const b = await calmBox(); const c = b.claude('quince', { id: U(3), resume: false, args: ['--resume', U(4)], cwd: join(b.home, 'q') }); b.transcript(c.cwd, U(4), undefined, 900);
  const scan = b.scan; b.scan = async () => { const r = await scan(); rmSync(join(b.sessionsDir, `${c.main.pid}.json`)); return r; };
  const { row, fine, fail } = await look(b); assert.equal(row('quince').why, 'ambiguous_session'); assert.equal(row('quince').sessionId, null); assert.equal(fine('sessions'), false); assert.ok(fail(/quince/));
});
