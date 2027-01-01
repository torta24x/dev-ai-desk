// NH-T6 [sev:critical] Dev Desk T-0432 step NH: the flag file of a keeper (build prompt 4.3). The desk writes one file it is told of, never follows a link, makes no folder.
// s1 Pause writes one JSON line, mode 600, with the end time of the row · s2 O_EXCL: a flag that is there is not written again; a hand-made flag reads "hand"
// s3 Play removes a plain file with 1 link, also a hand-made one; a flag that is not there is "already" · s4 a link, a folder, a file with 2 links: 409 bad_flag, nothing removed
// s5 the folder is not there: 409 bad_flag, no folder made · s6 the request cannot name a path; no answer holds a path
// Each case is a real start of the desk on a scratch home. Mutant M3: O_NOFOLLOW taken out, or unlink of a link.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, linkSync, mkdirSync, readFileSync, readdirSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { keepersDesk, look, paused } from './fixtures/keepers-desk.mjs';

const HOUR = 3600_000;
const rowOf = async (d, id) => (await d.rowsOf('local')).find((r) => r.id === id);
const noPath = (d, ...answers) => answers.forEach((a) => assert.ok(!a.text.includes(d.flags) && !/\/stopped|no-such-folder/.test(a.text), 'an answer holds a path'));

test('NH-T6 s1 Pause writes one JSON line with the end time of the row, mode 600', async (t) => {
  const d = await keepersDesk(t); const before = Date.now();
  const a = await d.post('local', { id: 'alpha', action: 'pause' }); assert.equal(a.status, 200, a.text);
  const f = look(d.flag('alpha')); assert.equal(f.kind, 'file'); assert.equal(f.mode, 0o600, 'mode 600'); assert.equal(f.bytes.trim().split('\n').length, 1, 'one line');
  const j = JSON.parse(f.bytes); assert.deepEqual(Object.keys(j).sort(), ['at', 'by', 'until', 'v', 'via']); assert.equal(j.v, 1); assert.equal(j.via, 'desk'); assert.equal(j.by, 'owner1');
  const at = Date.parse(j.at); assert.ok(at >= before - 2000 && at <= Date.now() + 2000, 'at is now'); assert.ok(Math.abs(Date.parse(j.until) - (at + 24 * HOUR)) < 2000, 'until = at + resumeHours');
  const r = await rowOf(d, 'alpha'); assert.equal(paused(r), true); assert.equal(r.since, j.at);
  const b = await d.post('local', { id: 'bravo', action: 'pause' }); assert.equal(JSON.parse(look(d.flag('bravo')).bytes).until, null, 'no resume time = until null'); noPath(d, a, b);
});

test('NH-T6 s2 a flag that is there is not written again; a hand-made flag reads "hand"', async (t) => {
  const d = await keepersDesk(t);
  await d.post('local', { id: 'alpha', action: 'pause' }); const first = look(d.flag('alpha')).bytes;
  await new Promise((r) => setTimeout(r, 1100)); const again = await d.post('local', { id: 'alpha', action: 'pause' }); assert.equal(again.status, 200); assert.equal(look(d.flag('alpha')).bytes, first, 'the flag was not rewritten');
  writeFileSync(d.flag('bravo'), 'made by hand\n'); const when = new Date('2027-01-01T08:00:00Z'); utimesSync(d.flag('bravo'), when, when);
  const hand = await rowOf(d, 'bravo'); assert.equal(paused(hand), true); assert.equal(Date.parse(hand.since), when.getTime(), 'since = the time of the file');
  const p = await d.post('local', { id: 'bravo', action: 'pause' }); assert.equal(p.status, 200); assert.equal(look(d.flag('bravo')).bytes, 'made by hand\n', 'a hand-made flag is not touched by Pause');
  // An empty flag (a touch) is a hand flag too.
  const e = join(d.flags, 'alpha', 'stopped'); const { rmSync } = await import('node:fs'); rmSync(e); writeFileSync(e, ''); const empty = await rowOf(d, 'alpha'); assert.equal(paused(empty), true);
  // The flag is far bigger than the desk reads: still paused, still no content in the answer.
  rmSync(e); writeFileSync(e, 'x'.repeat(5000)); const big = await d.get('local'); assert.equal(big.status, 200); assert.ok(!big.text.includes('xxxxxxxx')); assert.equal(paused(big.json.rows[0]), true);
});

test('NH-T6 s3 Play removes a plain file, also a hand-made one; a flag that is not there is already', async (t) => {
  const d = await keepersDesk(t);
  await d.post('local', { id: 'alpha', action: 'pause' }); const p1 = await d.post('local', { id: 'alpha', action: 'play' }); assert.equal(p1.status, 200); assert.equal(look(d.flag('alpha')), null);
  writeFileSync(d.flag('bravo'), ''); const p2 = await d.post('local', { id: 'bravo', action: 'play' }); assert.equal(p2.status, 200); assert.equal(look(d.flag('bravo')), null, 'a hand flag is removed');
  const p3 = await d.post('local', { id: 'bravo', action: 'play' }); assert.equal(p3.status, 200, 'Play with no flag is no error'); assert.equal(paused(p3.json.rows.find((r) => r.id === 'bravo')), false);
  assert.deepEqual(readdirSync(join(d.flags, 'bravo')), [], 'nothing else is left in the folder');
});

test('NH-T6 s4 a link, a folder and a file with 2 links give 409 bad_flag and stay', async (t) => {
  const d = await keepersDesk(t);
  const target = join(d.flags, 'target.txt'); writeFileSync(target, 'the target\n');
  symlinkSync(target, d.flag('alpha')); const a = await d.post('local', { id: 'alpha', action: 'play' });
  assert.equal(a.status, 409, a.text); assert.equal(a.json?.error, 'bad_flag'); assert.equal(look(d.flag('alpha')).kind, 'link', 'the link stays'); assert.equal(readFileSync(target, 'utf8'), 'the target\n', 'the target stays');
  const pa = await d.post('local', { id: 'alpha', action: 'pause' }); assert.ok([200, 409].includes(pa.status)); assert.equal(readFileSync(target, 'utf8'), 'the target\n', 'Pause wrote nothing through the link'); assert.equal(look(d.flag('alpha')).kind, 'link');
  mkdirSync(d.flag('bravo')); const b = await d.post('local', { id: 'bravo', action: 'play' }); assert.equal(b.status, 409); assert.equal(b.json?.error, 'bad_flag'); assert.equal(look(d.flag('bravo')).kind, 'folder', 'the folder stays');
  const pb = await d.post('local', { id: 'bravo', action: 'pause' }); assert.ok([200, 409].includes(pb.status)); assert.equal(look(d.flag('bravo')).kind, 'folder');
  noPath(d, a, pa, b, pb);
  // Two links to one file: a second name can be a way to reach a file that is not ours.
  const d2 = await keepersDesk(t); const other = join(d2.flags, 'other-name'); writeFileSync(d2.flag('alpha'), 'kept\n'); linkSync(d2.flag('alpha'), other);
  const c = await d2.post('local', { id: 'alpha', action: 'play' }); assert.equal(c.status, 409); assert.equal(c.json?.error, 'bad_flag'); assert.equal(look(d2.flag('alpha')).bytes, 'kept\n', 'the file with 2 links stays'); assert.equal(look(other).bytes, 'kept\n');
});

test('NH-T6 s5 the folder of the flag is not there: 409 bad_flag, and the desk makes no folder', async (t) => {
  const d = await keepersDesk(t);
  for (const action of ['pause', 'play']) { const r = await d.post('local', { id: 'gone', action }); assert.ok([409, 200].includes(r.status), `${action} ${r.status}`); if (action === 'pause') { assert.equal(r.status, 409); assert.equal(r.json?.error, 'bad_flag'); } noPath(d, r); }
  assert.ok(!existsSync(join(d.flags, 'no-such-folder')), 'no folder was made'); assert.deepEqual(readdirSync(d.flags).sort(), ['alpha', 'bravo']);
  const row = await rowOf(d, 'gone'); assert.equal(paused(row), false, 'the row reads as not paused');
});

test('NH-T6 s6 the request cannot name a path, and no answer holds one', async (t) => {
  const d = await keepersDesk(t); const evil = join(d.flags, 'evil'); const evil2 = join(d.flags, 'alpha', 'other');
  const r = await d.post('local', { id: 'alpha', action: 'pause', flag: evil, path: evil2, file: evil, cmd: 'touch ' + evil }); assert.ok([200, 400].includes(r.status), `${r.status}`);
  assert.ok(!existsSync(evil) && !existsSync(evil2), 'the request named no file of ours'); if (r.status === 200) assert.equal(look(d.flag('alpha')).kind, 'file');
  const all = [r, await d.get('local'), await d.get('public'), await d.post('public', { id: 'gone', action: 'pause' }), await d.post('public', { id: '../../etc/passwd', action: 'pause' })]; noPath(d, ...all);
  assert.ok(!existsSync(join(d.flags, '..', 'etc')), 'no path of the request was opened');
});

// Final r1 item 3 (M3): the read of a flag opens it first (O_NOFOLLOW) and then looks at what it opened; a link is never read through.
// The target holds a desk line of 2020: a read through the link would give since 2020. Kills "O_NOFOLLOW taken out" on the open-first read.
test('NH-T6 s-link-read a flag that is a link is not read through', async (t) => {
  const d = await keepersDesk(t); const OLD = '2020-01-01T00:00:00.000Z';
  const target = join(d.flags, 'target.json'); writeFileSync(target, `${JSON.stringify({ v: 1, via: 'desk', by: 'owner1', at: OLD, until: null })}\n`);
  symlinkSync(target, d.flag('alpha'));
  const r = await rowOf(d, 'alpha'); assert.equal(paused(r), true, 'a link there is a flag there'); assert.notEqual(r.since, OLD, 'the since of the target was read through the link');
  assert.ok(Math.abs(Date.parse(r.since) - Date.now()) < 60_000, `since is the time of the link: ${r.since}`);
  assert.equal(readFileSync(target, 'utf8').includes(OLD), true, 'the target stays');
});
