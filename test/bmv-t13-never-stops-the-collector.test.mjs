// BMV-T13 [sev:critical] Dev Desk T-0214: auto-move never stops or slows the collector.
// Owner words (2026-12-22, verbatim): "major ambigity , there are 18 agnt running in activity but in barod there is only 1 task in review , are we failing to add task while wortking /retro"
// BMV-T13 s1 an error in one ticket leaves the others alone; an error in a list ends the round quietly. s2 the old status.
// BMV-T13 s3 the time budget and the count limit; tickets that stay refused do not block the ones behind them.
// BMV-T13 s4 the speed. s5 the look for merged pull requests: how often, and only when a ticket needs it. s6 the merged list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { rig, tempDir, MIN, H } from './fixtures/bmv/desk.mjs';
import { flowRefresher } from '../src/flowapi.mjs';
import * as server from '../src/server.mjs';
import { openBranches } from '../src/branches.mjs';

const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const override = (more) => (s) => new Proxy(s, { get: (x, k) => (k in more ? (...a) => more[k](x, ...a) : typeof x[k] === 'function' ? x[k].bind(x) : x[k]) });
test('BMV-T13 s1 a move that throws a plain error: the next tickets still move, one log line, the refresher sees no error', async (t) => {
  let bad = null; const g = await rig(t, { wrap: override({ move: (s, key, ...a) => { if (key === bad) throw new TypeError('broken here'); return s.move(key, ...a); } }) }); bad = g.ticket(); const ok = g.ticket();
  g.agent(`build ${bad}`, { branch: 'work/a', started: Date.now() - 30 * MIN }); g.agent(`build ${ok}`, { branch: 'work/b' }); const said = []; const f = flowRefresher({ run: async () => { g.round(); }, log: (m) => said.push(m), setTimer: () => 0, clearTimer: () => {} }); t.after(() => f.stop());
  await f.tick(); assert.equal(g.status(ok), 'building', 'in the same round'); await f.tick(); await f.tick(); assert.equal(g.status(bad), 'inbox'); assert.equal(f.status().lastError, null); assert.deepEqual(said, []); assert.equal(g.said.length, 1); assert.match(g.said[0], /broken here/);
});
test('BMV-T13 s1 a list that throws, or a merged reader that throws: round() returns', async (t) => {
  const boom = () => { throw new Error('no list'); }; const g = await rig(t); const key = g.ticket(); g.agent(`build ${key}`, { branch: 'work/a' });
  for (const over of [{ listActive: boom }, { merged: boom }]) { const a = g.open(over); assert.doesNotThrow(() => { const r = a.round(); assert.equal(typeof r.ms, 'number'); a.round(); a.status(); }); } assert.ok(g.said.length >= 1);
});
test('BMV-T13 s2 a ticket with the old status backlog is left alone and breaks nothing', async (t) => {
  const g = await rig(t, { merged: [] }); const old = g.ticket(); const ok = g.ticket(); const db = new DatabaseSync(join(g.dir, 'desk.sqlite')); db.prepare("UPDATE tickets SET status = 'backlog' WHERE id = ?").run(Number(old.slice(2))); db.close();
  g.agent(`build ${old}`, { branch: 'work/a' }); g.agent(`build ${ok}`, { branch: 'work/b' }); g.round(); assert.equal(g.status(old), 'backlog'); assert.equal(g.get(old).fields.autoMove, undefined); assert.equal(g.status(ok), 'building'); assert.deepEqual(g.said, []);
});
test('BMV-T13 s3 over the time budget the round stops, and the next ones do the rest', async (t) => {
  let clock = Date.now(); const g = await rig(t, { now: () => (clock += 700), auto: { since: '2020-01-01T00:00:00Z' } }); const keys = Array.from({ length: 6 }, () => g.ticket()); for (const k of keys) g.agent(`build ${k}`, { branch: `work/${k}` });
  g.round(); const n = keys.filter((k) => g.status(k) === 'building').length; assert.ok(n < 6, `${n} of 6 in the first round`); for (let i = 0; i < 12; i++) g.round(); assert.ok(keys.every((k) => g.status(k) === 'building'), 'all of them in the end');
});
test('BMV-T13 s3 at most maxPerRound tickets in a round', async (t) => {
  const g = await rig(t, { auto: { maxPerRound: 2 } }); const keys = Array.from({ length: 5 }, () => g.ticket()); for (const k of keys) g.agent(`build ${k}`, { branch: `work/${k}` }); const seen = []; for (let i = 0; i < 3; i++) { g.round(); seen.push(keys.filter((k) => g.status(k) === 'building').length); } assert.deepEqual(seen, [2, 4, 5]);
});
test('BMV-T13 s3 tickets that stay refused do not keep the ones behind them waiting for ever', async (t) => {
  const g = await rig(t, { auto: { maxPerRound: 2 } }); const stuck = [1, 2, 3].map(() => g.ticket({ prompt: null })); const ok = g.ticket(); for (const [i, k] of [...stuck, ok].entries()) g.agent(`build ${k}`, { branch: `work/${k}`, started: Date.now() - (9 - i) * MIN });
  for (let i = 0; i < 6; i++) g.round(); assert.equal(g.status(ok), 'building');
});
test('BMV-T13 s4 150 tickets and 40 agents: a round that writes nothing takes under 200 ms (the best of three)', async (t) => {
  const g = await rig(t, { config: { maxBuilding: 50 }, merged: [] }); const keys = Array.from({ length: 150 }, (_, i) => g.ticket({ ownerWords: `alpha${i} beta${i} gamma${i}`, name: `delta${i} omega${i}`, ...(i % 3 ? {} : { prompt: null }) }, {})); for (let i = 0; i < 40; i++) g.agent(`build ${keys[i * 3]}`, { branch: `work/${i}` });
  for (let i = 0; i < 3; i++) g.round(); let best = Infinity; for (let i = 0; i < 3; i++) { const t0 = performance.now(); const r = g.round(); best = Math.min(best, performance.now() - t0); assert.deepEqual([r.planned, r.moved, r.refused], [40, 0, 40]); } assert.ok(best < 200, `${Math.round(best)} ms`);
});
test('BMV-T13 s5 the look: at most one in ten minutes, none while no ticket has a branch of its own in Building or Review', async () => {
  let clock = 1e12, looks = 0, rounds = 0; let list = [{ status: 'inbox', branch: 'work/a' }, { status: 'building', branch: null }, { status: 'building', branch: 'dev' }, { status: 'done', branch: 'work/b' }];
  const step = server.autoMoveStep({ autoMove: { round: () => { rounds++; } }, branches: { look: () => { looks++; } }, tickets: () => list, lookMs: 600_000, now: () => clock, log: () => {} });
  for (let i = 0; i < 40; i++) { step(); clock += 30_000; } assert.equal(looks, 0); assert.equal(rounds, 40); list = [{ status: 'review', branch: 'work/c' }]; for (let i = 0; i < 40; i++) { step(); clock += 30_000; } assert.equal(looks, 2, '20 minutes');
});
test('BMV-T13 s5 no look while the mode is off', () => {
  let looks = 0, mode = 'off'; const step = server.autoMoveStep({ autoMove: { round() {}, status: () => ({ mode }) }, branches: { look() { looks++; } }, tickets: () => [{ status: 'review', branch: 'work/a' }], lookMs: 1, now: (() => { let n = 1e9; return () => (n += 10); })(), log() {} });
  step(); step(); assert.equal(looks, 0); mode = 'report'; step(); mode = 'on'; step(); assert.equal(looks, 2);
});
test('BMV-T13 s5 a look, a round or a list that fails is logged once and thrown nowhere', async () => {
  const said = []; const step = server.autoMoveStep({ autoMove: { round: () => { throw new Error('round broke'); } }, branches: { look: async () => { throw new Error('look broke'); } }, tickets: () => [{ status: 'building', branch: 'work/a' }], lookMs: 1, now: (() => { let n = 0; return () => (n += 10); })(), log: (m) => said.push(m) });
  for (let i = 0; i < 3; i++) { step(); await nap(1); } assert.equal(said.length, 2); const bare = server.autoMoveStep({ autoMove: { round: () => {} }, tickets: () => { throw new Error('list'); }, log: () => {} }); bare();
});
function reader(t, { enabled = true, wait = 0 } = {}) {
  const dir = tempDir(t); const clock = { now: Date.now() }; mkdirSync(join(dir, 'repo')); writeFileSync(join(dir, 'branches-state.json'), JSON.stringify({ v: 1, seen: {}, merged: { alpha: { ['a'.repeat(40)]: { number: 7, base: 'dev', mergedAt: 1000, mergeOid: 'c'.repeat(40), branch: 'work/a' }, ['b'.repeat(40)]: { number: 8, base: 'work/a', mergedAt: 2000, mergeOid: null, branch: 'work/b' } } } }));
  const run = async () => { if (wait) await nap(wait); throw Object.assign(new Error('no git here'), { code: 1 }); }; const b = openBranches({ config: { branches: { enabled, repos: [{ name: 'alpha', dir: join(dir, 'repo'), remote: 'gh', github: 'acme/alpha', dev: 'gh/dev', main: 'gh/main', ci: [] }] } }, dataDir: dir, home: dir, run, now: () => clock.now }); return { b, clock, dir };
}
test('BMV-T13 s5 look() of the Branches reader: one read, the reader\'s own limits, nothing when it is off', async (t) => {
  const { b, clock } = reader(t); assert.equal(b.look(), undefined); b.look(); await nap(40); const one = b.calls(); assert.ok(one > 0, 'it read'); b.look(); await nap(20); assert.equal(b.calls(), one, 'not due yet'); clock.now += 5 * MIN; b.look(); await nap(40); assert.ok(b.calls() > one);
  const off = reader(t, { enabled: false }).b; off.look(); await nap(20); assert.equal(off.calls(), 0);
});
test('BMV-T13 s5 a look does not use up the wait of the first viewer', async (t) => { const { b, clock } = reader(t, { wait: 60 }); b.look(); while (b.view().reading) await nap(5); clock.now += 5 * MIN; const v = await b.watch(); assert.equal(v.reading, false, 'the first viewer waited for the read'); });
test('BMV-T13 s6 merged() is a flat list with the base branch of each repo', async (t) => {
  const { b } = reader(t); const rows = b.merged().sort((x, y) => x.number - y.number); assert.deepEqual(rows.map((r) => [r.repo, r.branch, r.head, r.base, r.repoBase, r.number, r.mergedAt]), [['alpha', 'work/a', 'a'.repeat(40), 'dev', 'dev', 7, 1000], ['alpha', 'work/b', 'b'.repeat(40), 'work/a', 'dev', 8, 2000]]);
});
test('BMV-T13 s6 worktrees() reads git\'s own files: branch and folder, no child process; a folder that is gone is left out', async (t) => {
  const { b, dir } = reader(t); const git = join(dir, 'repo', '.git'); const tree = (id, head, there = true) => { mkdirSync(join(git, 'worktrees', id), { recursive: true }); if (there) mkdirSync(join(dir, id)); writeFileSync(join(git, 'worktrees', id, 'gitdir'), join(dir, id, '.git') + '\n'); writeFileSync(join(git, 'worktrees', id, 'HEAD'), head + '\n'); };
  assert.deepEqual(b.worktrees(), []); tree('one', 'ref: refs/heads/work/one'); tree('dev', 'ref: refs/heads/dev'); tree('loose', 'a'.repeat(40)); tree('gone', 'ref: refs/heads/work/gone', false);
  assert.deepEqual(b.worktrees().sort((x, y) => x.branch.localeCompare(y.branch)), [{ repo: 'alpha', path: join(dir, 'dev'), branch: 'dev', trunk: true }, { repo: 'alpha', path: join(dir, 'one'), branch: 'work/one', trunk: false }]); assert.equal(b.calls(), 0);
});
test('BMV-T13 s6 the small state file: kept over a restart, only for its owner to read; a broken one starts empty', async (t) => {
  const f = join(tempDir(t), 'auto-move.json'); server.fileState(f).set('onAt', 5); assert.equal(server.fileState(f).get('onAt'), 5); assert.equal(statSync(f).mode & 0o777, 0o600); assert.ok(!existsSync(f + '.tmp')); assert.deepEqual(JSON.parse(readFileSync(f, 'utf8')), { onAt: 5 }); writeFileSync(f, '{ no'); assert.equal(server.fileState(f).get('onAt'), undefined);
});
