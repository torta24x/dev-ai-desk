// HND-T1 (T-0247) [sev:high] one record per run, and the history of all runs.
// Owner: "this may happen multiple times on and off between accounts, so to be able to manage that well"
// §1 a dry run is kept with who, from, to, flow, door and result · §2 history newest first, all kept · §3 closed only with an end state
// §4 the result is the worst level found · §5 the view: phases, sessions, checks, and no run at all
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ASK, dryRun, engine, parts, sessionRow, snapshotOf, store, tempDir } from './hnd-engine-box.mjs';
import { CONTRACT, END_STATES, RUN_ID, say } from '../src/handover-contract.mjs';

const check = (code, about, vars) => ({ ...say(code, vars), about });

test('HND-T1 §1 a dry run leaves one full record that a second connection can read', async (t) => {
  const dir = tempDir(t); const { run, file } = await dryRun(t, dir);
  assert.match(run.id, RUN_ID);
  const s = await store(file); t.after(() => s.end()); const r = s.run(run.id);
  assert.deepEqual({ kind: r.kind, from: r.from, to: r.to, flowBefore: r.flowBefore, flowAfter: r.flowAfter, startedBy: r.startedBy, door: r.door, state: r.state, result: r.result, failed: r.failed, contract: r.contract, engineSha: r.engineSha, backOf: r.backOf },
    { kind: 'dry', from: 'alpha', to: 'beta', flowBefore: 'advanced2', flowAfter: 'advanced3', startedBy: 'owner', door: 'cli', state: 'CLOSED', result: 'PASS', failed: null, contract: CONTRACT, engineSha: 'abc1234def', backOf: null });
  assert.equal(r.counts.sessions, 1); assert.equal(r.counts.others, 1); assert.equal(r.counts.agents, 0);
  assert.ok(Date.parse(r.closedAt) >= Date.parse(r.createdAt), 'closedAt is a time after createdAt');
  assert.equal(s.run('H-20200101-000000-0000'), null, 'an unknown run is null');
});

test('HND-T1 §2 every run is kept, newest first, also when two start in the same second', async (t) => {
  const dir = tempDir(t); const p = parts(dir); p.opts.box.now = () => 1_798_000_000_000; const e = await engine(p.opts); t.after(() => e.end());
  assert.deepEqual(e.history(), []); assert.equal(e.view(), null, 'no run yet = null'); assert.equal(e.card(), null);
  const ids = []; for (let i = 0; i < 8; i++) { const r = await e.begin({ ...ASK, door: i % 2 ? 'page' : 'cli' }); await e.run(r.id); ids.push(r.id); }
  assert.equal(new Set(ids).size, 8, 'each run has its own id');
  assert.deepEqual(e.history().map((r) => r.id), [...ids].reverse());
  assert.deepEqual(e.history().map((r) => r.door), ['page', 'cli', 'page', 'cli', 'page', 'cli', 'page', 'cli']);
  assert.equal(e.view().run.id, ids[7], 'view() without an id is the newest'); assert.equal(e.view(ids[0]).run.id, ids[0]);
});

test('HND-T1 §3 closedAt comes with an end state and only with one', async (t) => {
  const dir = tempDir(t); const s = await store(`${dir}/d.sqlite`); t.after(() => s.end());
  const row = (n, kind = 'real') => ({ id: `H-20261224-10000${n}-000${n}`, kind, from: 'alpha', to: 'beta', flowBefore: null, flowAfter: 'advanced3', startedBy: 'owner', door: 'cli', state: 'DRAFT', dir: `/made/up/${n}`, contract: 1, engineSha: null, backOf: null });
  for (const [i, end] of END_STATES.entries()) { s.createRun(row(i)); assert.equal(s.run(row(i).id).closedAt, null); s.patch(row(i).id, { state: 'PREFLIGHT' }); assert.equal(s.run(row(i).id).state, 'PREFLIGHT'); assert.equal(s.run(row(i).id).closedAt, null); s.close(row(i).id, end); assert.equal(s.run(row(i).id).state, end); assert.ok(s.run(row(i).id).closedAt, end); }
  s.createRun(row(5)); assert.throws(() => s.close(row(5).id, 'READY'), 'READY is no end'); assert.equal(s.run(row(5).id).closedAt, null);
});

test('HND-T1 §4 the result is the worst level; a warning and a skip still pass', async (t) => {
  const cases = [[['ok'], 'PASS'], [['ok', 'dialog_open', 'to_not_proven'], 'PASS'], [['dialog_open', 'load_high', 'ok'], 'WAIT'], [['no_client', 'load_high', 'ok'], 'FAIL'], [['ok', 'load_high', 'two_claudes'], 'FAIL']];
  for (const [codes, want] of cases) {
    const { view } = await dryRun(t, tempDir(t), { checks: codes.map((c) => check(c, 'x', { names: ['one'], to: 'beta', n: 30 })) });
    assert.equal(view.run.result, want, codes.join()); assert.equal(view.run.state, 'CLOSED', 'a dry run closes itself, whatever it found'); assert.deepEqual(view.checks.map((c) => c.code).filter((c) => codes.includes(c)), codes);
  }
});

test('HND-T1 §5 the view carries the phases, each session once and the checks with a fix', async (t) => {
  const snap = snapshotOf([sessionRow('board', 2, { agents: [{ id: 'a1', description: 'count the rows', running: true }] }), sessionRow('one', 1)]);
  const { view, e, run } = await dryRun(t, tempDir(t), { snap, checks: [check('two_claudes', 'sessions', { names: ['one'] })] });
  assert.deepEqual(view.sessions.map((s) => [s.name, s.sessionId]), [['board', snap.sessions[0].sessionId], ['one', snap.sessions[1].sessionId]]);
  assert.deepEqual(view.phases.map((p) => p.n), [1, 2, 3, 4, 5, 6, 7]); assert.ok(view.phases.slice(1).every((p) => p.state === 'next'), 'a dry run did nothing of phase 2 to 7'); assert.notEqual(view.phases[0].state, 'now', 'the look is over');
  assert.equal(view.snapshot.sessions, undefined); assert.deepEqual(view.snapshot.others, snap.others); assert.equal(view.run.counts.agents, 1); assert.equal(view.run.counts.sessions, 2);
  assert.match(view.checks.find((c) => c.code === 'two_claudes').words, /one/); assert.ok(view.checks.every((c) => c.fix));
  assert.equal(view.alive, false, 'a closed run has no engine'); assert.deepEqual(e.view(run.id), view, 'read again from the store = the same');
});
