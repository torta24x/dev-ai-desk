// MYT-T9 [sev:critical] Dev Desk T-0429: the warning stages and the one line in the file (src/time-calc.mjs stagesOf(), src/time-api.mjs); E14, E15.
// Owner words (2027-01-01, verbatim): "Once I have reached the limit for the day, it should give me warning at each stage that I should not continue"
// MYT-T9 s1 E14: stagesOf at 191, 192, 240, 269, 270, 300 minutes of a limit of 240. s2 each stage speaks once: a bar and one line; the line is warnLine() of the contract.
// MYT-T9 s3 two stages in one tick = one line, the highest. s4 a restart fires nothing again. s5 E15: a raised limit: state ok at once, the bar goes, and the stages count again for the new limit (fix 8 after the review; E15 said: old stages stay fired).
// MYT-T9 s6 R10: stagePcts gets 90 after p100 fired = silent. s7 no warnFile = no write, the bar stays. s8 no group or limit 0 = no stage. s9 a recount of yesterday fires nothing (R17).
// Mutants: a stage fired again after a reopen; both stages of one tick written; p90 warns below p100; the line without LIMIT; a recount fires for a past day.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { stagesOf, stateOf, warnLine } from '../src/time-contract.mjs';
import { rig } from './fixtures/my-time/rig.mjs';
import { at, ms, settings } from './fixtures/my-time/make.mjs';

const GA = { name: 'Group A', limitMin: 240, members: [{ kind: 'repo', name: 'alpha' }] };
const lines = (r) => (existsSync(r.files.warnFile) ? readFileSync(r.files.warnFile, 'utf8').split('\n').filter(Boolean) : []);
const bars = async (r) => (await r.view()).bars;
const open = async (t, groups = [GA], o = {}) => { const r = await rig(t, { clock: at('10:00'), warn: true, ...o }); await r.setup(groups); return r; };

test('MYT-T9 s1 E14: the stages reached at 191, 192, 240, 269, 270 and 300 minutes of 240', () => {
  const s = settings(); const at_ = (min) => stagesOf({ usedMs: ms(min), limitMin: 240, settings: s });
  assert.deepEqual(at_(191), []); assert.deepEqual(at_(192), ['p80']); assert.deepEqual(at_(240), ['p80', 'p100']); assert.deepEqual(at_(269), ['p80', 'p100']); assert.deepEqual(at_(270), ['p80', 'p100', 'o30']); assert.deepEqual(at_(300), ['p80', 'p100', 'o30', 'o60']);
  assert.deepEqual(stagesOf({ usedMs: ms(500), limitMin: 0, settings: s }), []); assert.deepEqual([stateOf(ms(191), 240, s), stateOf(ms(192), 240, s), stateOf(ms(240), 240, s), stateOf(ms(5), 0, s)], ['ok', 'near', 'over', 'none']);
});
test('MYT-T9 s2 each stage speaks once: a bar and one line of warnLine(), starting MY-TIME and holding LIMIT', async (t) => {
  const r = await open(t); await r.addMin('Group A', 192); await r.tick(); let b = await bars(r); assert.equal(b.length, 1); assert.deepEqual([b[0].name, b[0].stage, b[0].usedMs, b[0].limitMin], ['Group A', 'p80', ms(192), 240]); assert.equal(b[0].group, r.ids['Group A']);
  assert.equal(lines(r).length, 1); assert.match(lines(r)[0], /^MY-TIME daily time LIMIT Group A 3:12 of 4:00 \d{4}-\d\d-\d\dT[\d:.]+Z$/); assert.equal(lines(r)[0] + '\n', warnLine({ name: 'Group A', usedMs: ms(192), limitMin: 240, at: Date.parse(lines(r)[0].split(' ').at(-1)) }));
  await r.tick(); await r.tick(); assert.equal(lines(r).length, 1, 'three ticks, one line'); await r.addMin('Group A', 48); await r.tick(); b = await bars(r); assert.deepEqual(b.map((x) => x.stage), ['p100']); assert.equal(lines(r).length, 2); assert.ok(/LIMIT Group A 4:00 of 4:00/.test(lines(r)[1]));
  await r.addMin('Group A', 30); await r.tick(); assert.deepEqual((await bars(r)).map((x) => x.stage), ['o30']); await r.addMin('Group A', 30); await r.tick(); assert.deepEqual((await bars(r)).map((x) => x.stage), ['o60']); assert.equal(lines(r).length, 4);
});
test('MYT-T9 s3 two stages in one tick: one line and one bar, the highest; the lower one is written as fired', async (t) => {
  const r = await open(t); await r.addMin('Group A', 250); await r.tick(); assert.equal(lines(r).length, 1); assert.match(lines(r)[0], /4:10 of 4:00/); assert.deepEqual((await bars(r)).map((x) => x.stage), ['p100']); await r.ticks(2); assert.equal(lines(r).length, 1, 'p80 does not come later');
});
test('MYT-T9 s4 a restart fires no stage again and the bar stays', async (t) => {
  const r = await open(t); await r.addMin('Group A', 200); await r.tick(); assert.equal(lines(r).length, 1); r.reopen(); await r.ticks(3); assert.equal(lines(r).length, 1); assert.deepEqual((await bars(r)).map((x) => x.stage), ['p80']);
  const d = await r.post('/api/my-time/dismiss', { group: r.ids['Group A'], stage: 'p80' }); assert.equal(d.status, 200); assert.deepEqual(d.body, { ok: true }); assert.deepEqual(await bars(r), []); r.reopen(); await r.ticks(2); assert.deepEqual(await bars(r), [], 'closed stays closed after a restart'); assert.equal(lines(r).length, 1);
  await r.addMin('Group A', 40); await r.tick(); assert.deepEqual((await bars(r)).map((x) => x.stage), ['p100'], 'the bar returns with another stage');
});
test('MYT-T9 s5 E15: a raised limit is ok at once and the bar goes; the stages count again for the new limit, each once', async (t) => {
  const r = await open(t, [{ ...GA, limitMin: 120 }]); await r.addMin('Group A', 100); await r.tick(); assert.equal((await bars(r)).length, 1); assert.equal(lines(r).length, 1);
  const v = await r.view(); const up = await r.post('/api/my-time/groups', { rev: v.rev, groups: [{ id: v.groups[0].id, ...GA, limitMin: 240 }] }); assert.equal(up.status, 200); assert.equal(up.body.groups[0].state, 'ok'); assert.deepEqual(up.body.bars, []);
  await r.addMin('Group A', 92); await r.tick(); await r.tick(); assert.equal(lines(r).length, 2, 'p80 of the new limit, once'); assert.deepEqual((await bars(r)).map((x) => [x.stage, x.limitMin]), [['p80', 240]]); await r.addMin('Group A', 48); await r.ticks(2); assert.equal(lines(r).length, 3); assert.deepEqual((await bars(r)).map((x) => x.stage), ['p100']);
});
test('MYT-T9 s6 R10: stagePcts gets 90 after p100 fired: p90 is written fired and closed, with no bar and no line', async (t) => {
  const r = await open(t); await r.addMin('Group A', 245); await r.tick(); assert.equal(lines(r).length, 1); const v = await r.view();
  const a = await r.post('/api/my-time/groups', { rev: v.rev, groups: [{ id: v.groups[0].id, ...GA }], settings: { zone: 'UTC', stagePcts: [80, 90, 100] } }); assert.equal(a.status, 200); await r.ticks(2); assert.equal(lines(r).length, 1); assert.deepEqual((await bars(r)).map((x) => x.stage), ['p100']);
});
test('MYT-T9 s7 no warnFile: nothing is written and the bar is there', async (t) => {
  const r = await rig(t, { clock: at('10:00'), warn: false }); await r.setup([GA]); await r.addMin('Group A', 200); await r.tick(); assert.equal(r.files.warnFile, null); assert.deepEqual((await bars(r)).map((x) => x.stage), ['p80']);
  assert.equal((await r.get('/api/my-time/bar')).body.bars.length, 1); assert.equal((await r.get('/api/my-time/bar')).body.usedMs, ms(200));
});
test('MYT-T9 s8 no group, or a limit of 0: no stage, no bar, no line', async (t) => {
  const r = await open(t, []); await r.post('/api/my-time/beat', { view: 'board', ticket: null }); await r.tick(); assert.deepEqual(await bars(r), []); assert.equal(lines(r).length, 0);
  const q = await open(t, [{ ...GA, limitMin: 0 }]); await q.addMin('Group A', 500); await q.tick(); assert.deepEqual(await bars(q), []); assert.equal(lines(q).length, 0); assert.equal((await q.view()).groups[0].state, 'none');
});
test('MYT-T9 s9 R17: a recount of yesterday fires nothing; a bar of today that is not reached any more goes', async (t) => {
  const r = await open(t); await r.addMin('Group A', 300); await r.tick(); assert.equal(lines(r).length, 1); r.clock.t = at('10:00', '2026-12-31'); await r.tick(); assert.deepEqual(await bars(r), [], 'a new day starts clean');
  const n = lines(r).length; const v = await r.view(); await r.post('/api/my-time/groups', { rev: v.rev, groups: [{ id: v.groups[0].id, ...GA, limitMin: 60 }], settings: { zone: 'UTC', gapMin: 20 } }); await r.ticks(3);
  assert.equal(lines(r).length, n, 'yesterday is over its new limit of 60 and fires nothing'); assert.deepEqual(await bars(r), []);
});
