// DCI-T93 [sev:medium] Dev Desk T-0329: one way in and one way out for the address, and one clock when the page has one.
// Owner words (29 Dec, D3 and D8, verbatim): "the whole dashboard need to refresh at a specific rate" / "almost every tab every card need to have its own URL"
// s1 with `clock` the list has no timer of its own: one question for each tick, none while a run or another tab shows. s2 without it: the timer of today. s3 refresh() asks for what is on the screen. s4 with `navigate` every click goes there and nothing is written to the address; show() is the way in. s5 without it: the hash of today.
// Mutant: the list timer starts although `clock` is given -> s1 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { current, page, settle, until } from './ci-page-rig.mjs';
import { RUN_GITHUB, RUN_LOCAL } from './fixtures/ci-shape/shape.mjs';

const L = RUN_LOCAL.id; const clockOf = () => { const subs = new Set(); return { subs, subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }, async tick() { await Promise.all([...subs].map((f) => f())); await settle(); } }; };
test('DCI-T93 s1 the clock of the page', async () => {
  const clock = clockOf(); const s = await page({ clock }).list(); assert.deepEqual(s.live().map((x) => x.ms), [1000], 'only the second hand'); let n = s.lists().length; await clock.tick(); assert.equal(s.lists().length, n + 1); await clock.tick(); assert.equal(s.lists().length, n + 2); await s.fire(1000); assert.equal(s.lists().length, n + 2);
  await s.row(L).click(); await until(() => s.has('.cijobs')); n = s.lists().length; await clock.tick(); assert.equal(s.lists().length, n, 'a run is on the screen'); s.ci.show({}); await until(() => s.rows().length > 0); n = s.lists().length; await clock.tick(); assert.equal(s.lists().length, n + 1, 'one, not two'); s.ci.hide(); n = s.asked.length; await clock.tick(); assert.equal(s.asked.length, n, 'hidden'); assert.equal(clock.subs.size, 0, 'nothing is left behind'); s.done();
});
test('DCI-T93 s2 without a clock', async () => { const s = await page().list(); assert.equal(s.live(10000).length, 1); const n = s.lists().length; await s.fire(10000); assert.equal(s.lists().length, n + 1); s.ci.hide(); assert.equal(s.live().length, 0); s.done(); });
test('DCI-T93 s3 refresh()', async () => { const s = await page().list(); let n = s.lists().length; await s.ci.refresh(); assert.equal(s.lists().length, n + 1); await s.open(L); n = s.lists().length; const r = s.asked.filter((p) => p === `/api/ci/runs/${L}`).length; await s.ci.refresh(); assert.deepEqual([s.lists().length, s.asked.filter((p) => p === `/api/ci/runs/${L}`).length], [n, r + 1]); s.ci.hide(); n = s.asked.length; await s.ci.refresh(); assert.equal(s.asked.length, n); s.done(); });
test('DCI-T93 s4 the page owns the addresses', async () => {
  const went = []; const s = await page({ navigate: (x) => went.push({ ...x }), hash: '#before' }).list(); await s.row(L).click(); await until(() => s.has('.cijobs')); await s.button('Summary', s.one('.cijobs')).click(); await s.all('[data-job]').find((n) => n.dataset.job === 'checks').click(); await s.button('CI').click(); await settle(); const flat = went.map((x) => [x.id ?? null, x.job ?? null]); assert.deepEqual(flat, [[L, null], [L, '.summary'], [L, 'checks'], [null, null]]); assert.equal(s.location.hash, '#before', 'nothing is written');
  const n = went.length; s.ci.show({ id: RUN_GITHUB.id, job: '.summary' }); await until(() => current(s)[0] === '.summary'); s.ci.show({ id: RUN_GITHUB.id, job: 'j9001' }); await until(() => current(s)[0] === 'j9001'); s.ci.show({ id: RUN_GITHUB.id }); await until(() => current(s)[0] === 'j9003'); assert.equal(went.length, n, 'an address that comes in is not sent out again'); s.done();
});
test('DCI-T93 s5 the hash of today', async () => { const s = await page().list(); await s.row(L).click(); assert.equal(s.location.hash, `#ci/${L}`); s.ci.show(`#ci/${RUN_GITHUB.id}/j9001`); await until(() => current(s)[0] === 'j9001'); s.done(); });
