// BRN-T28 [sev:medium] Dev Desk T-0208: what a guest and a hidden branch get of the points (review of round 6).
// Owner words (2026-12-22 12:40, verbatim): "it should ahva wider spectrum with multipoe point to showcase progress"
// BRN-T28 s1 a guest gets no agent steps and not how many there are, with ownersOnly on and off.
// BRN-T28 s2 the points of hidden rows are made only while somebody asks for them, and 10 minutes after.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openBranches } from '../src/branches.mjs';
import { forViewer } from '../src/branches-api.mjs';

test('BRN-T28 s1 guests: steps null and more.steps 0, in rows and in done; an owner sees both', () => {
  const row = () => ({ id: '1', trail: { git: [['cut', 1]], steps: [['plan', 1, 2, 'done']], more: { git: 3, steps: 9 } } }), view = { repos: [{ name: 'alpha', private: false, rows: [row()], done: [row()] }] };
  for (const ownersOnly of [true, false]) { const r = forViewer(view, { publicMode: true, isOwner: false, ownersOnly }).repos[0]; for (const x of [r.rows[0], r.done[0]]) assert.deepEqual(x.trail, { git: [['cut', 1]], steps: null, more: { git: 3, steps: 0 } }, `ownersOnly ${ownersOnly}`); }
  assert.deepEqual(forViewer(view, { publicMode: true, isOwner: true }).repos[0].rows[0].trail, row().trail);
});

test('BRN-T28 s2 hidden rows: points after an ask, none any more 10 minutes after the last one', async (t) => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'brn-t28-'))), repo = join(top, 'repo'), MIN = 60_000, T0 = Date.now(); t.after(() => rmSync(top, { recursive: true, force: true })); for (const d of ['repo', 'home']) mkdirSync(join(top, d));
  const git = (...a) => { const d = `${Math.floor(T0 / 1000) - 30 * 86400} +0000`; execFileSync('git', ['-c', 'user.name=A', '-c', 'user.email=a@example.com', ...a], { cwd: repo, stdio: 'ignore', env: { PATH: process.env.PATH, HOME: join(top, 'home'), GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d } }); };
  git('init', '-q'); git('symbolic-ref', 'HEAD', 'refs/heads/main'); git('commit', '-q', '--allow-empty', '-m', 'start'); git('checkout', '-q', '-b', 'work/old'); git('commit', '-q', '--allow-empty', '-m', 'one');
  let now = T0; const b = openBranches({ config: { branches: { enabled: true, repos: [{ name: 'alpha', dir: repo, main: 'main' }] } }, example: {}, home: join(top, 'home'), now: () => now });
  const read = async () => { await b.watch(); for (let i = 0; i < 2000 && b.view().reading; i++) await new Promise((r) => setTimeout(r, 2)); }, old = () => b.view({ repo: 'alpha', all: true }).repos[0].rows.find((r) => r.branch === 'work/old').trail;
  await read(); assert.equal(old(), null, 'nobody asked before'); now += 2 * MIN; await read(); assert.deepEqual(old().git.map((x) => x[0]), ['cut', 'commit']);
  now += 9 * MIN; await read(); assert.ok(old(), '9 minutes after the ask'); now += 11 * MIN; await read(); assert.equal(old(), null, '11 minutes after it');
});
