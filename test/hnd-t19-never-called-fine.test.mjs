// HND-T19 (T-0247): what could not be seen, or is only half safe, is never shown as fine. Seam: openSnapshot().take(), then
// checks() and snapshotPage(), on a made-up box.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { symlinkSync } from 'node:fs';
import { basename, join } from 'node:path';
import { calmBox, makeBox, accounts, leaks, PLANTED, U } from './fixtures/handover/box.mjs';
import { openSnapshot, snapshotPage } from '../src/handover-snapshot.mjs';

const look = async (b) => { const S = openSnapshot({ box: b.box, config: b.config, scan: b.scan }); const snap = await S.take(); return { snap, checks: S.checks({ snapshot: snap, accounts: accounts(), from: 'north', to: 'south' }), row: (n) => snap.sessions.find((r) => r.name === n) }; };
const fine = (checks, about) => checks.some((c) => c.about === about && c.level === 'PASS');

test('HND-T19 §1 a screen that could not be read: no "fine" for open questions', async () => {
  const b = await calmBox(); b.failCmd = (c, a) => c === 'tmux' && a[0] === 'capture-pane' && a.includes('%2'); const { checks, snap } = await look(b); b.end();
  assert.equal(snap.sessions.length, 2); assert.ok(checks.some((c) => c.code === 'not_looked' && /birch/.test(c.words))); assert.equal(fine(checks, 'dialogs'), false);
});
test('HND-T19 §2 a script of the list that is not there: no "fine" for the typers', async () => {
  const b = await calmBox(); b.config.typerFiles = [join(b.home, 'bin', 'gone')]; const { checks } = await look(b); b.end();
  assert.ok(checks.some((c) => c.code === 'not_looked' && /gone/.test(c.words))); assert.equal(fine(checks, 'typers'), false);
});
test('HND-T19 §3 a script called once with a guard and once without is not held', async () => {
  const b = await calmBox(); const wake = b.file(join(b.home, 'bin', 'wake.sh'), 'tmux send-keys -t alder Enter\n'); const hold = join(b.runsDir, 'HOLD');
  b.cron = `1 1 * * * [ -e ${hold} ] || ${wake}\n2 2 * * * ${wake}\n`; const { snap, checks } = await look(b); b.end();
  assert.ok(snap.typers.some((t) => t.held === false), JSON.stringify(snap.typers)); assert.ok(checks.some((c) => c.code === 'typer_unheld'));
});
test('HND-T19 §4 the guard must stand before the line that types', async () => {
  const b = await calmBox(); const f = b.file(join(b.home, 'bin', 'late'), `tmux send-keys -t alder Enter\n[ -e ${join(b.runsDir, 'HOLD')} ] && exit 0\necho done\n`);
  b.config.typerFiles = [f]; const { snap } = await look(b); b.end(); assert.deepEqual(snap.typers.map((t) => [basename(t.where), t.held]), [['late', false]]);
});
test('HND-T19 §5 a secret in the flags of a session that has another problem too: its page does not say "none"', async () => {
  const b = makeBox(); b.claude('quince', { id: U(3), root: true, args: ['--api-key', PLANTED.token] }); const { snap, row } = await look(b); b.end();
  assert.deepEqual(row('quince').args, []); assert.deepEqual(leaks(snap), []); assert.doesNotMatch(snapshotPage(row('quince'), snap), /start flags: none/);
});
test('HND-T19 §6 one conversation open in two panes is not fine', async () => {
  const b = await calmBox(); b.claude('quince', { id: U(1) }); const { row } = await look(b); b.end();
  assert.equal(row('quince').why, 'ambiguous_session'); assert.equal(row('alder').why, 'ambiguous_session'); assert.equal(row('birch').why, null);
});
for (const [i, args] of [['--settings', '{"env":{"DB_PASSWORD":"plumtree77"}}'], ['--settings={"env":{"DB_PASSWORD":"plumtree77"}}'], ['--mcp-config', ['https://me:plumtree77', 'example.invalid/x'].join('@')]].entries())
  test(`HND-T19 §7.${i + 1} a short password inside a flag value is a secret too`, async () => {
    const b = await calmBox(); b.claude('quince', { id: U(3), args }); const { snap } = await look(b); b.end(); assert.ok(!JSON.stringify(snap).includes('plumtree77'));
  });
test('HND-T19 §8 a link among the skills that leads to a sign-in is not followed', async () => {
  const b = makeBox(); const slot = b.file(join(b.claudeDir, 'accounts', 'north.json'), 'secret'); b.file(join(b.claudeDir, 'skills', 'jam', 'SKILL.md'), 'plum'); symlinkSync(slot, join(b.claudeDir, 'skills', 'jam', 'notes.md'));
  b.config.sumRoots = [join(b.claudeDir, 'skills')]; const { files } = await openSnapshot({ box: b.box, config: b.config, scan: b.scan }).manifest(); b.end(); assert.deepEqual(Object.keys(files).map((f) => basename(f)), ['SKILL.md']);
});
