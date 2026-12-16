// T-0043 (item 1, BU-T2): the repo an agent's folder belongs to, and a repo name as a person wrote it on a ticket.
// Seam: repoOfCwd(cwd, { now }) and repoName(text) from src/repos.mjs, on real folders in a temp dir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { repoOfCwd, repoName } from '../src/repos.mjs';

const tree = () => {
  const root = mkdtempSync(join(tmpdir(), 'desk-repos-'));
  mkdirSync(join(root, 'code', 'erp', '.git', 'worktrees', 'fix-ci'), { recursive: true });
  mkdirSync(join(root, 'code', 'erp', 'src', 'deep'), { recursive: true });
  mkdirSync(join(root, 'code', 'personal-dev-desk', '.git'), { recursive: true });
  mkdirSync(join(root, 'code', 'worktrees', 'fix-ci', 'pkg'), { recursive: true });
  writeFileSync(join(root, 'code', 'worktrees', 'fix-ci', '.git'), `gitdir: ${join(root, 'code', 'erp', '.git', 'worktrees', 'fix-ci')}\n`);
  mkdirSync(join(root, 'code', 'worktrees', 'rel'), { recursive: true });
  writeFileSync(join(root, 'code', 'worktrees', 'rel', '.git'), 'gitdir: ../../erp/.git/worktrees/rel\n');
  mkdirSync(join(root, 'loose'), { recursive: true });
  return root;
};

test('BU-T2 a folder inside a checkout names that checkout; a worktree names the repo it was cut from', () => {
  const root = tree();
  assert.equal(repoOfCwd(join(root, 'code', 'erp')), 'erp');
  assert.equal(repoOfCwd(join(root, 'code', 'erp', 'src', 'deep')), 'erp');
  assert.equal(repoOfCwd(join(root, 'code', 'worktrees', 'fix-ci', 'pkg')), 'erp', 'absolute gitdir');
  assert.equal(repoOfCwd(join(root, 'code', 'worktrees', 'rel')), 'erp', 'relative gitdir is read from the worktree folder, never ".."');
  rmSync(root, { recursive: true, force: true });
});

test('BU-T2 "personal-" is dropped, so a folder and a ticket that say personal-dev-desk or a path give one name', () => {
  const root = tree();
  assert.equal(repoOfCwd(join(root, 'code', 'personal-dev-desk')), 'dev-desk');
  assert.equal(repoName('personal-dev-desk'), 'dev-desk');
  assert.equal(repoName('~/code/my-ops/dev-desk/'), 'dev-desk');
  assert.equal(repoName('/home/x/code/personal-dev-desk'), 'dev-desk');
  assert.equal(repoName('  '), null); assert.equal(repoName(null), null); assert.equal(repoName(42), null);
  rmSync(root, { recursive: true, force: true });
});

test('BU-T2 removed-worktree-bogus-repo: a gone folder in no checkout names no repo; a folder that is there names itself', () => {
  const root = tree();
  const gone = join(root, 'code', 'worktrees', 't-0007-x');
  assert.equal(repoOfCwd(gone, { now: 1000 }), null, 'never the bogus "t-0007-x"');
  assert.equal(repoOfCwd(join(root, 'loose')), 'loose');
  mkdirSync(gone, { recursive: true }); // made again, after the look-again time: read again
  assert.equal(repoOfCwd(gone, { now: 1000 + 11 * 60_000 }), 't-0007-x');
  rmSync(root, { recursive: true, force: true });
});

test('BU-T2 no folder, or a name that is not a path on this machine (another machine sends machine/project), names no repo here', () => {
  assert.equal(repoOfCwd(null), null);
  assert.equal(repoOfCwd(''), null);
  assert.equal(repoOfCwd('mac/ac_erp'), null);
});
