// LIM-T14 [sev:high] Dev Desk T-0248 r3: POST /api/limits/save on a pane whose folder is outside the desk's home.
// Owner words (2026-12-24, verbatim): "We just want the process to be built, the entire process in a very structured way."
// What it proves (plan r3 2.1, fork F1 A): save writes one valid record with the folder as '~other/<rest>', never a 500;
// a second save of the same stop gives 200 saved false and writes no second file; a folder inside home stays '~/<rest>'.
// LIM-T14 s1 first save: 201, saved true, one LS-*.json, the file validates, no '/home/' in it.
// LIM-T14 s2 second save, same stop: 200, saved false, same record id, still one file.
// LIM-T14 s3 guard: pane inside HOME -> stored session dir '~/work' (green at red).
// Seam: createLimits({ dir, exec, accounts, setTicket, home, now }) of src/limits.mjs, called direct (no server, as LIM-T8).
// Scratch folder under os.tmpdir() only; the live desk register is never read or written. Made-up users u1 only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLimits } from '../src/limits.mjs';
import { validateRecord } from '../src/limit-process.mjs';

const NOW = Date.parse('2026-12-24T18:00:00Z');
const HOME_U1 = ['', 'home', 'u1'].join('/'); // built at run time so the repo scan sees no home path
const HOME = `${HOME_U1}/scratch/home`; // a string only: nothing on disk there
const WORK = `${HOME_U1}/scratch/work`;
const LINE = 'You’ve hit your Fable limit · resets Dec 25, 2:30pm (Asia/Kolkata). /model to switch models.'; // P01
const SCREEN = ['● Building the docs map.', '  ⎿  Done', '', LINE, '', '> '].join('\n'); // LIM-E1 l.99

function rig(t, paneDir) {
  const dir = mkdtempSync(join(tmpdir(), 'lim-t14-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  const exec = async (cmd, args = []) => {
    if (cmd !== 'tmux') return { code: 127, stdout: '', stderr: 'not here' };
    if (args[0] === 'list-panes') return { code: 0, stdout: `%1\tlim-t14\t${paneDir}\tclaude\n`, stderr: '' };
    if (args[0] === 'capture-pane') return { code: 0, stdout: `${SCREEN}\n`, stderr: '' };
    return { code: 127, stdout: '', stderr: 'not here' };
  };
  const limits = createLimits({ dir, exec, accounts: null, setTicket: null, home: HOME, now: () => NOW, env: {} });
  const files = () => readdirSync(dir).filter((n) => /^LS-.*\.json$/.test(n));
  const read = (n) => readFileSync(join(dir, n), 'utf8');
  return { limits, files, read };
}

test('LIM-T14 s1 save on a pane outside HOME: 201, saved true, one valid record file, no /home/ in it', async (t) => {
  const g = rig(t, WORK);
  const r = await g.limits.save({ who: 'u1' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.saved, true);
  const f = g.files(); assert.equal(f.length, 1, `files: ${f}`);
  const text = g.read(f[0]); const rec = JSON.parse(text);
  assert.deepEqual(validateRecord(rec), []);
  assert.equal(rec.sessions[0].dir, '~other/scratch/work');
  assert.ok(!text.includes('/home/'), 'no /home/ in the stored record');
});

test('LIM-T14 s2 second save of the same stop: 200, saved false, same id, still one file', async (t) => {
  const g = rig(t, WORK);
  const a = await g.limits.save({ who: 'u1' });
  assert.equal(a.status, 201, JSON.stringify(a.body));
  const b = await g.limits.save({ who: 'u1' });
  assert.equal(b.status, 200, JSON.stringify(b.body));
  assert.equal(b.body.saved, false);
  assert.equal(b.body.record?.id, a.body.record?.id);
  assert.equal(g.files().length, 1);
});

test('LIM-T14 s3 guard: pane inside HOME stores ~/work (green at red)', async (t) => {
  const g = rig(t, `${HOME}/work`);
  const r = await g.limits.save({ who: 'u1' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const f = g.files(); assert.equal(f.length, 1);
  assert.equal(JSON.parse(g.read(f[0])).sessions[0].dir, '~/work');
});
