// DGM-T3 [sev:high] Dev Desk T-0252: when a loop starts and when it last ran, read from the cron table and from its log.
// Owner words (2026-12-25, verbatim): "and more such loop , harness , groag need to bvisble there , deploy more agent saperately for this aslw ell"
// DGM-T3 s1 the words of a schedule. s2 comments and setting lines do not count. s3 a mark is a whole path part. s4 at most 3, and the flag word.
// DGM-T3 s5 nothing of the command leaves. s6 the last run: a file, the newest file of a folder, starts and ends, plain files only. s7 no log, unread, too many.
// DGM-T3 s8 trouble: hit, no hit, only in an older file, only before the last 64 KB, and yes or no is all that leaves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const M = await import('../src/docs-graph-cron.mjs').catch((e) => ({ missing: e.message }));
const cron = (lines, read) => { assert.equal(M.missing, undefined, 'src/docs-graph-cron.mjs loads'); return M.cronOf(lines, read); };
const last = (path, read = {}, io = fs) => { assert.equal(M.missing, undefined, 'src/docs-graph-cron.mjs loads'); return M.lastOf(path, { last: 'log', ...read }, io); };
const JOB = '/opt/jobs/sweep/sweep.sh';
const words = (when) => cron([`${when} ${JOB} >> /opt/jobs/sweep/out.log 2>&1`], { cron: 'sweep/sweep.sh' });

test('DGM-T3 s1 the words of a schedule', () => {
  const said = { '* * * * *': 'each minute', '0 2 * * *': 'daily 02:00', '30 14 * * *': 'daily 14:30', '10 8 * * 0': 'Sunday 08:10', '10 8 * * 7': 'Sunday 08:10', '5 9 * * 1': 'Monday 09:05', '45 23 * * 6': 'Saturday 23:45', '@reboot': 'at start',
    '*/5 * * * *': 'each 5 minutes', '*/30 * * * *': 'each 30 minutes', '0,30 * * * *': 'each 30 minutes', '*/1 * * * *': 'each minute', '0 * * * *': 'each hour', '17 * * * *': 'each hour at :17', '@hourly': 'each hour',
    '0 */2 * * *': 'each 2 hours', '15 */6 * * *': 'each 6 hours at :15', '0 */1 * * *': 'each hour',
    '0 9,18 * * *': 'daily 09:00 and 18:00', '0 0,12 * * *': 'daily 00:00 and 12:00', '0 18,9 * * *': 'daily 09:00 and 18:00', '0,30 2 * * *': 'daily 02:00 and 02:30', '0 6,12,18 * * *': 'daily 06:00, 12:00 and 18:00', '0 2 * * 0-6': 'daily 02:00', '0 2 * * 1-7': 'daily 02:00',
    '0 7 * * 1,4': 'Monday, Thursday 07:00', '0 7 * * 4,1': 'Monday, Thursday 07:00', '0 7 * * mon,THU': 'Monday, Thursday 07:00', '0 7 * * 0,6': 'Saturday, Sunday 07:00', '0 9 * * 1-5': 'Monday to Friday 09:00', '0 9 * * 1,2,3,4,5': 'Monday to Friday 09:00', '0 9 * * Fri-Sun': '0 9 * * Fri-Sun', '0 9 * * 5-7': 'Friday to Sunday 09:00', '10 8,20 * * 0': 'Sunday 08:10 and 20:10',
    '0 2 1 * *': 'day 1 of each month 02:00', '@monthly': 'day 1 of each month 00:00', '0 0 1 1 *': 'each 1 Jan 00:00', '@yearly': 'each 1 Jan 00:00' };
  for (const [when, text] of Object.entries(said)) assert.deepEqual(words(when), { text, code: null }, when);
  // Not even, or longer than 28 characters: the 5 fields stay, a wrong word is worse than none.
  for (const when of ['*/7 * * * *', '5,35 * * * *', '*/40 * * * *', '0 */5 * * *', '*/5 9-17 * * *', '*/5 * * * 1', '0 */2 * * 1', '0 7 * * 1,2,4', '0 1,2,3,4 * * *', '10 8,12,20 * * 0', '17 3 1-7 * *', '0 2 1 * 1', '0 2 * 3 *', '0 25 * * *', '61 2 * * *', '0 7 * * 8', '0 7 * * abc', '0 2 32 * *', '0 2 1 13 *', '0 9-7 * * *', '*/0 * * * *']) assert.deepEqual(words(when), { text: when, code: null }, when);
  assert.deepEqual(cron([`0\t2  *  * *   ${JOB}`], { cron: 'sweep/sweep.sh' }), { text: 'daily 02:00', code: null }, 'tabs and more blanks');
});

test('DGM-T3 s2 a comment line and a setting line do not count', () => {
  for (const line of [`# 0 2 * * * ${JOB}`, `#0 2 * * * ${JOB}`, `   # 0 2 * * * ${JOB}`, `RUN=${JOB}`, '', '   ']) assert.deepEqual(cron([line], { cron: 'sweep/sweep.sh' }), { text: null, code: 'nocron' }, JSON.stringify(line));
  assert.deepEqual(cron([], { cron: 'sweep/sweep.sh' }), { text: null, code: 'nocron' }); assert.deepEqual(cron(null, { cron: 'sweep/sweep.sh' }), { text: null, code: 'unread' }, 'a table that could not be read is not an empty one');
  assert.deepEqual(cron([`# 0 1 * * * ${JOB}`, `0 2 * * * ${JOB}`], { cron: 'sweep/sweep.sh' }), { text: 'daily 02:00', code: null });
});

test('DGM-T3 s3 a mark is a whole path part', () => {
  const lines = ['30 6 * * * /opt/watch/watch.sh', '40 10 * * * /opt/watch/watch-deadman.sh', '50 11 * * * /opt/night-watch.sh', '55 12 * * * /opt/watch.sh.old'];
  assert.equal(cron(lines, { cron: 'watch.sh' }).text, 'daily 06:30'); assert.equal(cron(lines, { cron: 'watch-deadman.sh' }).text, 'daily 10:40'); assert.equal(cron(lines, { cron: 'watch/watch.sh' }).text, 'daily 06:30');
  assert.equal(cron(['0 4 * * * bash "/opt/watch/watch.sh"'], { cron: 'watch.sh' }).text, 'daily 04:00', 'in quotes'); assert.equal(cron(['0 4 * * * /opt/watchXsh'], { cron: 'watch.sh' }).code, 'nocron', 'the mark is text, not a pattern');
});

test('DGM-T3 s4 at most 3 schedules in the order of the table, and the flag word at its own line', () => {
  const lines = [`30 6 * * * ${JOB}`, `*/5 * * * * ${JOB} sample`, `10 8 * * 0 ${JOB} week`, `0 1 * * * ${JOB}`];
  assert.deepEqual(cron(lines, { cron: 'sweep/sweep.sh' }), { text: 'daily 06:30, each 5 minutes, Sunday 08:10', code: null });
  const read = { cron: 'sweep/sweep.sh', flag: '--dry-run', say: 'dry run' };
  assert.equal(cron([`0 2 * * * ${JOB} --dry-run`], read).text, 'daily 02:00, dry run'); assert.equal(cron([`0 2 * * * ${JOB}`], read).text, 'daily 02:00');
});

test('DGM-T3 s5 nothing of the command is in the result', () => {
  const out = JSON.stringify(cron([`0 2 * * * API_WORD=zz-hidden-91 ${JOB} --to zz-person >> /opt/zz-private.log`], { cron: 'sweep/sweep.sh' })); assert.equal(out, '{"text":"daily 02:00","code":null}');
  assert.deepEqual(cron([`run zz-hidden-91 for zz-person now ${JOB}`], { cron: 'sweep/sweep.sh' }), { text: null, code: 'nocron' }, 'the first words of a broken line are not a schedule');
});

const at = (d, h, m) => new Date(2026, 11, d, h, m).getTime(); // the local clock, as the page shows it
function folder(t, files) {
  const dir = fs.mkdtempSync(join(tmpdir(), 'dgm-t3-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, [ms, text = 'ok\n']] of Object.entries(files)) { fs.writeFileSync(join(dir, name), text); fs.utimesSync(join(dir, name), ms / 1000, ms / 1000); } return dir;
}

test('DGM-T3 s6 the last run: a file, or the newest plain file of a folder', async (t) => {
  const dir = folder(t, { 'a.log': [at(22, 1, 5)], 'z.log': [at(20, 9, 0)], 'b.log': [at(24, 23, 45)], 'c.txt': [at(25, 0, 1)] });
  assert.deepEqual(last(join(dir, 'a.log')), { text: 'last 22 Dec 01:05', t: at(22, 1, 5), code: null });
  assert.deepEqual(last(dir), { text: 'last 25 Dec 00:01', t: at(25, 0, 1), code: null }); assert.deepEqual(last(dir, { ends: '.log' }), { text: 'last 24 Dec 23:45', t: at(24, 23, 45), code: null });
  const two = folder(t, { 'night-1.log': [at(23, 1, 0)], 'night-2.log': [at(24, 1, 0)], 'week.log': [at(24, 8, 10)], 'night-3.err': [at(24, 9, 0)] });
  assert.equal(last(two, { starts: 'night-', ends: '.log' }).t, at(24, 1, 0), 'a log of another job in the same folder is not the newest one'); assert.equal(last(two, { starts: 'night-' }).t, at(24, 9, 0));
  const sub = join(two, 'night-dir.log'); fs.mkdirSync(sub); fs.symlinkSync(join(dir, 'c.txt'), join(two, 'night-link.log')); assert.equal(last(two, { starts: 'night-', ends: '.log' }).t, at(24, 1, 0), 'a subfolder and a link do not count');
});

test('DGM-T3 s7 no log, unread, too many files', (t) => {
  const none = { text: null, t: null, code: 'nolog' }; const unread = { text: null, t: null, code: 'unread' }; const dir = folder(t, { 'a.txt': [at(24, 1, 0)] });
  assert.deepEqual(last(folder(t, {})), none, 'an empty folder'); assert.deepEqual(last(dir, { ends: '.log' }), none, 'nothing fits'); assert.deepEqual(last(join(dir, 'gone')), none, 'no such file');
  const closed = Object.assign(Object.create(fs), Object.fromEntries(['statSync', 'lstatSync', 'readdirSync', 'opendirSync', 'openSync', 'readFileSync'].map((k) => [k, () => { throw Object.assign(new Error('zz-secret-path'), { code: 'EACCES' }); }])));
  assert.deepEqual(last(dir, {}, closed), unread, 'a closed folder is not an empty one');
  const full = folder(t, {}); for (let i = 0; i < 2000; i++) fs.writeFileSync(join(full, `${i}.log`), ''); assert.equal(last(full).code, null, '2,000 are read'); fs.writeFileSync(join(full, 'more.log'), ''); assert.deepEqual(last(full), unread, '2,001 are not');
});

test('DGM-T3 s8 trouble is looked for in the newest file only, and only yes or no leaves', (t) => {
  const trouble = ['command not found', 'No such file or directory']; const bad = 'step 1\nzz-tool-77: command not found\ndone\n'; const read = { starts: 'night-', ends: '.log', trouble }; const pad = 'x'.repeat(99) + '\n';
  const hit = last(folder(t, { 'night-1.log': [at(23, 1, 0)], 'night-2.log': [at(24, 1, 0), bad] }), read); assert.deepEqual(hit, { text: 'last 24 Dec 01:00', t: at(24, 1, 0), code: 'trouble' }, 'nothing of the line, no word of the list');
  assert.equal(last(folder(t, { 'night-1.log': [at(24, 1, 0), 'cat: a: No such file or directory\n'] }), read).code, 'trouble', 'the second text of the list');
  assert.equal(last(folder(t, { 'night-1.log': [at(23, 1, 0), bad], 'night-2.log': [at(24, 1, 0)] }), read).code, null, 'only in an older file'); assert.equal(last(folder(t, { 'night-1.log': [at(24, 1, 0)], 'week.log': [at(24, 2, 0), bad] }), read).code, null, 'in the log of another job');
  assert.equal(last(folder(t, { 'night-1.log': [at(24, 1, 0), bad] }), { ends: '.log' }).code, null, 'not asked for');
  assert.equal(last(folder(t, { 'night-1.log': [at(24, 1, 0), bad + pad.repeat(700)] }), read).code, null, 'before the last 64 KB'); assert.equal(last(folder(t, { 'night-1.log': [at(24, 1, 0), pad.repeat(700) + bad] }), read).code, 'trouble', 'at the end of a long one');
  assert.equal(last(folder(t, { 'night-1.log': [at(24, 1, 0), 'commandXnotXfound'] }), { ...read, trouble: ['command.not.found'] }).code, null, 'the texts are texts, no patterns');
  const one = folder(t, { 'one.log': [at(24, 1, 0), bad] }); assert.equal(last(join(one, 'one.log'), { trouble }).code, 'trouble', 'a single file too');
});
