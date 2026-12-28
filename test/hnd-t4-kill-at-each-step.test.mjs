// HND-T4 (T-0247) [sev:critical] kill -9 at each step that exists now, then what continue would read.
// Brief, acceptance 8: "Crash at any phase, desk restart, or lost tmux server: continue picks up at that phase with no double start."
// §1 one journal step, killed before, in and after the deed · §2 a dry run killed in look, check and write · §3 a stopped engine is shown and a new dry run works
// §2 also: the same run started again, as systemd does after a kill, ends whole and looks at nothing twice · §4 a run of another engine version stops
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ASK, HERE, child, engine, modeOf, parts, store, tempDir, walk } from './hnd-engine-box.mjs';
import { FILES } from '../src/handover-contract.mjs';

const CHILD = join(HERE, 'hnd-engine-child.mjs'); const RUN = 'H-20261224-130000-00c1';
const acts = (file) => (existsSync(`${file}.acts`) ? readFileSync(`${file}.acts`, 'utf8').length : 0);

test('HND-T4 §1 killed before, in or after the deed: the journal holds an intent without done, and the deed happens once', async (t) => {
  const { openJournal } = await import('../src/handover-store.mjs').then(async (m) => (m.openJournal ? m : import('../src/handover.mjs')));
  for (const [where, happened] of [['before', 0], ['mid', 1], ['after', 1]]) {
    const file = join(tempDir(t), 'd.sqlite'); const s = await store(file); t.after(() => s.end());
    s.createRun({ id: RUN, kind: 'real', from: 'alpha', to: 'beta', flowBefore: null, flowAfter: 'advanced3', startedBy: 'owner', door: 'cli', state: 'DRAFT', dir: '/made/up', contract: 1, engineSha: null, backOf: null });
    const r = await child(CHILD, ['step', file, RUN, where]); assert.equal(r.signal, 'SIGKILL', r.err);
    assert.equal(acts(file), happened, where); assert.deepEqual(s.steps(RUN).map((x) => x.what), ['intent'], where); assert.equal(s.openRun().id, RUN, 'the run is still open');
    let again = 0; const out = await openJournal({ store: s, run: RUN }).step({ phase: 1, step: 'write', session: 'one', probe: async () => (acts(file) ? 'done' : 'not_done'), act: async () => { again++; } });
    assert.equal(happened + again, 1, `${where}: once in all`); assert.equal(out.did, !happened); assert.equal(s.last({ run: RUN, phase: 1, step: 'write', session: 'one' }).what, 'done');
  }
});

// where the kill lands -> steps with done, the step that is open
const KILLS = [['take', [], 'look'], ['saved', [], 'look'], ['checks', ['look'], 'check'], [FILES.sessions, ['look', 'check'], 'write'], [FILES.card, ['look', 'check'], 'write'], [FILES.resume, ['look', 'check'], 'write']];
for (const [where, done, open] of KILLS) {
  test(`HND-T4 §2 a dry run killed at ${where}: open step ${open}, no half file, not closed`, async (t) => {
    const dir = tempDir(t); const r = await child(CHILD, ['dry', dir, where]); assert.equal(r.signal, 'SIGKILL', r.err); const id = r.out.trim().split('\n')[0];
    const p = parts(dir); const s = await store(p.file); t.after(() => s.end()); const steps = s.steps(id); const row = s.run(id);
    assert.deepEqual(steps.filter((x) => x.what === 'done').map((x) => x.step), done); assert.equal(steps.at(-1).step, open); assert.equal(steps.at(-1).what, 'intent');
    assert.equal(row.closedAt, null); assert.notEqual(row.state, 'CLOSED'); assert.equal(row.kind, 'dry');
    for (const f of walk(row.dir)) { if (f.endsWith('.json')) JSON.parse(readFileSync(f, 'utf8')); assert.match(modeOf(f), /^(700|600)$/, f); }
    assert.ok(!existsSync(join(row.dir, where)), `${where} is not there half written`);
    // the desk now
    const e = await engine({ ...p.opts, box: { ...p.opts.box, now: () => Date.now() + 10 * 60_000 } }); t.after(() => e.end());
    assert.equal(e.view(id).alive, false, 'no beat for 10 minutes = the engine stopped'); assert.equal(s.openRun(), null);
    const next = await e.begin(ASK); const v = await e.run(next.id); assert.equal(v.run.state, 'CLOSED'); assert.equal(v.run.result, 'PASS'); assert.equal(e.history().length, 2, 'the stopped run stays in the history');
    assert.deepEqual(s.steps(id).slice(0, steps.length), steps, 'the journal of the stopped run was not rewritten');
    // the service starts the same run again: refused while the last beat is fresh, done once the beat is old
    const soon = await engine(p.opts); t.after(() => soon.end()); await assert.rejects(soon.run(id), { code: 'run_taken' }); assert.equal(s.steps(id).length, steps.length, 'and nothing was written');
    let takes = 0; const q = parts(dir); q.opts.box.now = () => Date.now() + 20 * 60_000; const was = q.opts.snapshot.take; q.opts.snapshot.take = async () => { takes++; return was(); }; const e2 = await engine(q.opts); t.after(() => e2.end()); const back = await e2.run(id);
    assert.equal(back.run.state, 'CLOSED'); assert.equal(back.run.result, 'PASS'); assert.equal(takes, where === 'take' ? 1 : 0, 'a finished look is not done again'); const all = s.steps(id); assert.deepEqual(all.slice(0, steps.length), steps);
    for (const step of ['look', 'check', 'write']) assert.equal(all.filter((x) => x.step === step && x.what === 'done').length, 1, step); assert.ok(existsSync(join(row.dir, FILES.card)) && !walk(row.dir).some((f) => f.endsWith('.part')), 'whole, with no left-over part');
    const count = all.length; await e2.run(id); assert.equal(s.steps(id).length, count, 'a closed run is only shown');
  });
}

test('HND-T4 §3 a look that throws ends the run with a code; the engine does not hang or leave it open', async (t) => {
  for (const bad of ['take', 'checks', 'manifest']) {
    const p = parts(tempDir(t)); p.opts.snapshot[bad] = async () => { throw new Error('made-up trouble'); }; const e = await engine(p.opts); t.after(() => e.end());
    const run = await e.begin(ASK); const v = await e.run(run.id).catch(() => e.view(run.id));
    assert.ok(v.run.closedAt, `${bad}: closed`); if (bad !== 'manifest') { assert.ok(v.run.failed, `${bad}: says why`); assert.notEqual(v.run.result, 'PASS', bad); assert.ok(v.phases.some((x) => x.state === 'fail'), bad); }
    assert.ok(!JSON.stringify(v).includes('made-up trouble'), 'the text of an error is not kept');
  }
});
test('HND-T4 §4 a run begun by another version of the engine is stopped, not guessed at', async (t) => {
  const p = parts(tempDir(t)); let takes = 0; p.opts.snapshot.take = async () => { takes++; }; const s = await store(p.file); t.after(() => s.end()); const dir = join(p.runsDir, RUN);
  s.createRun({ id: RUN, kind: 'dry', from: 'alpha', to: 'beta', flowBefore: null, flowAfter: 'advanced3', startedBy: 'owner', door: 'cli', state: 'DRAFT', dir, contract: 999, engineSha: null, backOf: null });
  const e = await engine(p.opts); t.after(() => e.end()); const v = await e.run(RUN).catch(() => e.view(RUN)); assert.equal(v.run.failed, 'engine_changed'); assert.equal(takes, 0); assert.ok(v.run.closedAt);
});
