// MOD-T75 [sev:high] Dev Desk T-0425: the built reporter is a fresh build and stands alone.
// Owner words (2027-01-01, verbatim): "anyone can start using it"
// s1 dist/ag-reporter.mjs equals a build of now · s2 copied into an empty folder it prints a snapshot with the name that is given
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle } from '../scripts/bundle-reporter.mjs';

const DIST = fileURLToPath(new URL('../dist/ag-reporter.mjs', import.meta.url));
test('MOD-T75 s1 fresh', async () => { assert.ok(await bundle() === readFileSync(DIST, 'utf8'), 'stale: run node scripts/bundle-reporter.mjs'); });
test('MOD-T75 s2 alone, with the name from the environment', () => {
  const top = mkdtempSync(join(tmpdir(), 'mod-t75-')), file = join(top, 'ag-reporter.mjs'); copyFileSync(DIST, file);
  const r = spawnSync(process.execPath, ['--no-warnings', file, '--print', '--project', 'zz-app', '--projects', top], { cwd: top, encoding: 'utf8', timeout: 60_000, env: { PATH: process.env.PATH, HOME: top, DESK_REPORT_MACHINE: 'box-a' } });
  assert.equal(r.status, 0, r.stderr); assert.deepEqual([JSON.parse(r.stdout).machine, JSON.parse(r.stdout).agents], ['box-a', []]);
});
