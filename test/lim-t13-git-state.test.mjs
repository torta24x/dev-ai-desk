// LIM-T13 [sev:high] Dev Desk T-0248: the branch changes only the files of PLAN 10 (A9 "no change").
// Owner words (2026-12-24, verbatim): "there's no need to switch context as of now. We just want the process to be built, the
// entire process in a very structured way ... but no need for us dedicatedly right now changing the account for now."
// What it proves: against origin/main, committed, staged, unstaged and new files are all in the PLAN 10 list; no read-only file
// of PLAN 10 (accounts, sessions, store, usage, system, the shared page files, the fake DOM) has a diff.
// LIM-T13 s1 every changed file is on the list. s2 no read-only file changed. s3 the list itself: the files of this test exist.
// Runs only on a T-0248 branch (feature/t-0248-* or the renamed feature/2026-12-26-usage-limit-stop-is-detected-saved-and-resumed-in-the-same-sessions); anywhere else it is skipped with a message, so other branches stay green.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const tryGit = (...args) => { try { return git(...args); } catch { return null; } };

// PLAN 10 (desk claim list): new or flagged files of this ticket.
const ALLOWED = [
  'src/limit-detect.mjs', 'src/limit-process.mjs', 'src/limits.mjs', 'src/limits-api.mjs', 'src/server.mjs', 'config.example.json',
  'public/limits.js', 'public/limits.css', 'public/index.html', 'e2e/limits-page.mjs',
  'test/fixtures/limit-panes.json', 'test/fixtures/watchdog-stop-re.txt',
  'docs/config.md', // r2: OSS-T04d needs the limits rows; PLAN 10 missed this file
  'e2e/usage-page.mjs', // T-0248 r4 TW7: usage e2e step 07 skips an outside font miss (lead word R4DONE-1226)
];
const ALLOWED_RE = /^test\/lim-t\d+-[a-z0-9-]+\.test\.mjs$/;
// r4 TW6: the before/after image of each push (owner 12-24): docs/before-after/ prefix, PNG only.
const BEFORE_AFTER_RE = /^docs\/before-after\/[^\0]+\.png$/;
const allowed = (p) => ALLOWED.includes(p) || ALLOWED_RE.test(p) || BEFORE_AFTER_RE.test(p);
// PLAN 10 read-only list (desk files only).
const READ_ONLY = [
  'src/system.mjs', 'src/system-api.mjs', 'src/claude-usage.mjs', 'src/claude-usage-read.mjs', 'src/accounts.mjs', 'src/accounts-api.mjs',
  'src/sessions.mjs', 'src/store.mjs', 'public/accounts.js', 'public/sysusage.js', 'public/system.js', 'public/system.css', 'public/tabs.js',
  'test/fake-dom.mjs',
];

const branch = process.env.GITHUB_HEAD_REF || tryGit('rev-parse', '--abbrev-ref', 'HEAD') || '';
const base = tryGit('rev-parse', '--verify', '--quiet', 'origin/main');
const T0248_RENAMED = 'feature/2026-12-26-usage-limit-stop-is-detected-saved-and-resumed-in-the-same-sessions';
const why = !(/^feature\/t-0248(?:-|$)/.test(branch) || branch === T0248_RENAMED) ? `not a T-0248 branch (${branch || 'unknown'})` : !base ? 'no origin/main here' : null;

// Every path that differs from origin/main: commits since the merge base, staged, unstaged, and new files git does not ignore.
function changed() {
  const mb = git('merge-base', 'origin/main', 'HEAD');
  const lines = [git('diff', '--name-only', mb), git('diff', '--name-only', '--cached', mb), git('ls-files', '--others', '--exclude-standard')].join('\n');
  return [...new Set(lines.split('\n').map((s) => s.trim()).filter(Boolean))].sort();
}

test('LIM-T13 s1 every file the branch changes is on the PLAN 10 list', { skip: why ?? false }, () => {
  const off = changed().filter((p) => !allowed(p));
  assert.deepEqual(off, [], `files outside PLAN 10: ${off.join(', ')}`);
});

test('LIM-T13 s2 no read-only file of PLAN 10 has a diff', { skip: why ?? false }, () => {
  const all = changed(); const hit = READ_ONLY.filter((p) => all.includes(p));
  assert.deepEqual(hit, [], `read-only files changed: ${hit.join(', ')}`);
});

test('LIM-T13 s3 the desk API files of this ticket are there', { skip: why ?? false }, () => {
  for (const p of ['src/limits.mjs', 'src/limits-api.mjs', 'test/lim-t8-limits-read.test.mjs', 'test/lim-t9-switch-route.test.mjs', 'test/lim-t10-resume-route.test.mjs'])
    assert.ok(existsSync(join(ROOT, p)), `${p} exists`);
});

// Owner rule 12-24: every push carries docs/before-after/<branch>/<feature>.png; PNG only, only inside that folder.
test('LIM-T13 s4 a before/after PNG is allowed; other files there or outside it are not', () => {
  assert.equal(allowed('docs/before-after/feature/t-0248-usage-limit-process/x.png'), true, 'before/after PNG allowed');
  assert.equal(allowed('docs/before-after/feature/t-0248-usage-limit-process/x.mjs'), false, '.mjs in the folder refused');
  assert.equal(allowed('docs/other/feature/t-0248-usage-limit-process/x.png'), false, 'PNG outside the folder refused');
  assert.equal(allowed('xdocs/before-after/x.png'), false, 'prefix must start at the repo root');
});
