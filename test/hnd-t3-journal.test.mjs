// HND-T3 (T-0247) [sev:critical] the journal: intent before the deed, done after its proof, fail when it broke.
// Brief, acceptance 8: "continue picks up at that phase with no double start".
// §1 order · §2 a done step is not done again · §3 an open intent asks the world first · §4 unknown = stop, never blind · §5 a deed that threw · §6 append only, one line per session
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { PLANTED, store, tempDir } from './hnd-engine-box.mjs';

const RUN = 'H-20261224-120000-00b1';
async function open(t) {
  const m = await import('../src/handover-store.mjs'); const s = await store(join(tempDir(t), 'd.sqlite')); t.after(() => s.end());
  s.createRun({ id: RUN, kind: 'real', from: 'alpha', to: 'beta', flowBefore: null, flowAfter: 'advanced3', startedBy: 'owner', door: 'cli', state: 'DRAFT', dir: '/made/up', contract: 1, engineSha: null, backOf: null });
  const openJournal = m.openJournal ?? (await import('../src/handover.mjs')).openJournal; const at = { phase: 4, step: 'exit', session: 'one' };
  return { s, j: openJournal({ store: s, run: RUN }), at, what: () => s.steps(RUN).map((r) => r.what) };
}
const never = async () => { assert.fail('must not be called'); };

test('HND-T3 §1 the intent is on disk before the deed, done only after it', async (t) => {
  const { s, j, at, what } = await open(t); let seen = null;
  const r = await j.step({ ...at, probe: async () => 'not_done', act: async () => { seen = what(); return 42; } });
  assert.deepEqual(seen, ['intent']); assert.deepEqual(r, { did: true, value: 42 }); assert.deepEqual(what(), ['intent', 'done']);
  const last = s.last({ run: RUN, ...at }); assert.equal(last.what, 'done'); assert.equal(last.session, 'one'); assert.equal(last.step, 'exit'); assert.equal(last.phase, 4); assert.ok(Date.parse(last.at));
});
test('HND-T3 §2 a step that is done is not done again', async (t) => {
  const { j, at, what } = await open(t); await j.step({ ...at, probe: async () => 'not_done', act: async () => 1 });
  const r = await j.step({ ...at, probe: async () => 'done', act: never }); assert.equal(r.did, false); assert.equal(what().filter((w) => w === 'done').length, 1);
});
test('HND-T3 §3 an intent without done: the world says done = written down, not done = the deed once', async (t) => {
  for (const [answer, did] of [['done', false], ['not_done', true]]) {
    const { s, j, at, what } = await open(t); let acts = 0; s.note({ run: RUN, ...at, what: 'intent', code: null });
    const r = await j.step({ ...at, probe: async () => answer, act: async () => { acts++; } });
    assert.equal(r.did, did, answer); assert.equal(acts, did ? 1 : 0, answer); assert.equal(what().at(-1), 'done', answer);
  }
});
test('HND-T3 §4 the world cannot be read: stop with the code and a fix, nothing repeated, no done', async (t) => {
  for (const probe of [async () => 'unknown', async () => 'maybe', async () => undefined, async () => { throw new Error(PLANTED.token); }]) {
    const { s, j, at, what } = await open(t); s.note({ run: RUN, ...at, what: 'intent', code: null });
    await assert.rejects(j.step({ ...at, probe, act: never }), (e) => e.code === 'step_unknown' && Boolean(e.reason) && !`${e.message}${e.reason}`.includes(PLANTED.token));
    assert.ok(!what().includes('done')); await assert.rejects(j.step({ ...at, probe, act: never }), { code: 'step_unknown' }, 'the second try stops too');
  }
});
test('HND-T3 §5 a deed that threw leaves fail, its text stays out, and the next try asks the world', async (t) => {
  const { s, j, at, what } = await open(t);
  await assert.rejects(j.step({ ...at, probe: async () => 'not_done', act: async () => { throw Object.assign(new Error(`broke with ${PLANTED.token} ${PLANTED.email}`), { code: 'EMADEUP' }); } }));
  assert.deepEqual(what(), ['intent', 'fail']); assert.ok(s.last({ run: RUN, ...at }).code, 'a fail has a code'); const text = JSON.stringify(s.steps(RUN)); assert.ok(!text.includes(PLANTED.token) && !text.includes(PLANTED.email));
  await assert.rejects(j.step({ ...at, probe: async () => 'unknown', act: never }), { code: 'step_unknown' });
  let acts = 0; await j.step({ ...at, probe: async () => 'not_done', act: async () => { acts++; } }); assert.equal(acts, 1); assert.equal(what().at(-1), 'done');
});
test('HND-T3 §6 rows are only added, and each session, step and phase has its own line', async (t) => {
  const { s, j, at } = await open(t); const seen = []; let acts = 0; const go = (more) => j.step({ ...at, ...more, probe: async () => 'not_done', act: async () => { acts++; } });
  for (const more of [{}, { session: 'two' }, { session: null }, { step: 'start' }, { phase: 6 }]) { await go(more); const now = s.steps(RUN); assert.deepEqual(now.slice(0, seen.length), seen, 'earlier rows are as they were'); seen.splice(0, seen.length, ...now); }
  assert.equal(acts, 5); assert.equal(seen.length, 10); assert.ok(seen.every((r, i) => i === 0 || r.seq > seen[i - 1].seq));
  assert.equal(s.last({ run: RUN, ...at, session: 'three' }), null); assert.equal(s.last({ run: 'H-20200101-000000-0000', ...at }), null); assert.throws(() => s.note({ run: RUN, ...at, what: 'almost', code: null }), 'only intent, done, fail');
});
