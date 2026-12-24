// BRN-T68 [sev:high] Dev Desk T-0235: what GET /api/branches says of the runs of a branch, and which completed branches it sends.
// Owner words (2026-12-24, verbatim): "whatever iteration happened, we should show it in detail there." and "whatever has been done branches, right, for the past 48 hours or 28 hours, I should be able to toggle see and unsee them."
// BRN-T68 s1 row.runs: twelve of each kind, newest last, how many were left out and how many of those failed; no whole sha and no link. s2 a completed, deleted branch keeps its runs.
// BRN-T68 s3 view.doneHours, 48 by default: every branch completed inside it is sent; mergedHours stays 24 and still says what is recent. s4 the points of the old views do not change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { FED, H, LEDGER_NAME, MIN, ghRun, runsRig } from './brn-runs.mjs';

const HUB = 'https://github.com/acme/alpha'; const ID = 70_000_000_001; const KEYS = ['at', 'failed', 'head', 'id', 'key', 'kind', 'n', 'name', 'of', 'result', 'sha8', 'startedAt'];
const KEY = /^(ci:\d{1,15}:\d{1,2}|proof:[0-9a-f]{8}:\d{1,12})$/;
test('BRN-T68 s1 the exact fields of a run in the row; no whole sha, link, part or red', async (t) => {
  const g = runsRig(t); const sha = g.tip(); for (const s of FED.CASE1) g.feed(sha, s); g.runs = [ghRun({ sha, conclusion: 'failure', from: g.at('05:00'), to: g.at('06:00'), hub: HUB })]; await g.readAt('08:55'); const { runs } = g.row(LEDGER_NAME);
  assert.deepEqual(Object.keys(runs).sort(), ['ci', 'known', 'more', 'moreBad', 'proof']); assert.deepEqual([runs.proof.length, runs.ci.length], [2, 1]); for (const r of [...runs.proof, ...runs.ci]) { assert.deepEqual(Object.keys(r).sort(), KEYS); assert.match(r.key, KEY); assert.equal(r.head, true); }
  assert.deepEqual([runs.more, runs.moreBad, runs.known], [{ proof: 0, ci: 0 }, { proof: 0, ci: 0 }, { proof: 'files', ci: 'kept' }]); assert.doesNotMatch(JSON.stringify(runs), new RegExp(`${sha}|https?:`));
});
test('BRN-T68 s1 a row with no run has two empty lists, on every row of the answer, trunks too', async (t) => {
  const g = runsRig(t); g.tip(); await g.readAt('05:00'); const p = g.p(true); assert.ok(p.rows.length >= 2); for (const r of [...p.rows, ...p.done]) { assert.deepEqual([r.runs.proof, r.runs.ci, r.runs.more], [[], [], { proof: 0, ci: 0 }], r.branch); }
});
test('BRN-T68 s1 a project without proof or CI says "off"', async (t) => { const g = runsRig(t, { repo: { proof: false, ci: [] } }); const sha = g.tip(); g.feed(sha, FED.E(1, '06:00', '06:30')); await g.readAt('07:00'); const { runs } = g.row(LEDGER_NAME); assert.deepEqual(runs.known, { proof: 'off', ci: 'off' }); assert.deepEqual([runs.proof, runs.ci], [[], []]); });
test('BRN-T68 s1 fifteen CI runs: the twelve newest, newest last; three more, two of them failed; the events answer has all', async (t) => {
  const g = runsRig(t); const sha = g.tip(); const bad = new Set([0, 2, 14]); g.runs = Array.from({ length: 15 }, (_, i) => ghRun({ id: ID + i, sha, conclusion: bad.has(i) ? 'failure' : 'success', from: g.at(i * 10 * MIN), to: g.at((i * 10 + 5) * MIN), hub: HUB })).toReversed(); await g.readAt('05:00'); const { runs } = g.row(LEDGER_NAME);
  assert.deepEqual(runs.ci.map((r) => r.id - ID), Array.from({ length: 12 }, (_, i) => i + 3)); assert.deepEqual([runs.more.ci, runs.moreBad.ci], [3, 2]); const full = await g.full(); assert.equal(full.ci.length, 15); assert.deepEqual(full.ci.map((r) => r.id - ID), Array.from({ length: 15 }, (_, i) => i)); for (const r of full.ci) { assert.equal(r.sha, sha); assert.equal(r.url, `${HUB}/actions/runs/${r.id}`); assert.equal(r.ms, 5 * MIN); assert.equal(r.reds, null, 'not read yet'); }
});
test('BRN-T68 s2 merged, deployed and deleted: the row is complete and keeps its runs, after a restart too', async (t) => {
  const g = runsRig(t); const sha = g.tip(); for (const s of FED.CASE1) g.feed(sha, s); g.runs = [ghRun({ sha, from: g.at('05:00'), to: g.at('06:00'), hub: HUB })]; await g.readAt('08:55'); const was = g.row(LEDGER_NAME).runs; assert.equal(was.ci.length + was.proof.length, 3); const oid = g.land('ledger (#7)', H); g.pr(7, LEDGER_NAME, sha, H, oid); g.live = oid; g.drop(LEDGER_NAME); g.runs = []; await g.read(6 * MIN); await g.read(6 * MIN);
  let r = g.row(LEDGER_NAME); assert.deepEqual([r.state, r.complete], ['merged', true]); const said = (x) => [x.runs.proof, x.runs.ci].map((l) => l.map((y) => [y.key, y.result])); assert.deepEqual(said(r), said({ runs: was })); g.start(); await g.read(6 * MIN); r = g.row(LEDGER_NAME); assert.deepEqual(said(r), said({ runs: was }));
});
const ages = async (t, conf) => { const g = runsRig(t, { conf, repo: { deploy: { kind: 'none' } } }); for (const h of [2, 23, 25, 30, 35, 40, 45, 47]) g.squash(h, `feature/2026-12-20-done-${h}-hours-ago`, h * H); for (let i = 0; i < 12; i++) g.squash(100 + i, `feature/2026-12-01-old-${i}`, (60 + i) * H); await g.read(); const p = g.p(); return { g, p, names: p.done.map((r) => r.branch), hours: (list) => list.map((r) => Number(/done-(\d+)-/.exec(r.branch)?.[1] ?? 0)).filter(Boolean).sort((a, b) => a - b) }; };
test('BRN-T68 s3 48 hours by default: all inside it are sent, then the ten newest as before; "recent" still means 24 hours', async (t) => {
  const { g, p, names, hours } = await ages(t, {}); assert.equal(g.b.view().doneHours, 48); assert.deepEqual(hours(p.done), [2, 23, 25, 30, 35, 40, 45, 47]); assert.deepEqual(hours(p.done.filter((r) => r.recent)), [2, 23]); assert.deepEqual(hours(p.rows), [2, 23], 'the rows of Stages and 3D are those of the last day'); assert.equal(new Set(names).size, names.length); assert.ok(names.filter((n) => /old-/.test(n)).length >= 2, 'the old list of ten is still there'); assert.deepEqual(p.done.map((r) => r.completeAt), p.done.map((r) => r.completeAt).toSorted((a, b) => b - a));
});
test('BRN-T68 s3 more than ten inside the 48 hours are all sent; doneHours can be set; a bad value is 48', async (t) => {
  const g = runsRig(t, { conf: { doneHours: 72 }, repo: { deploy: { kind: 'none' } } }); for (let i = 0; i < 26; i++) g.squash(200 + i, `feature/2026-12-20-many-${i}`, (26 + i) * H); await g.read(); assert.equal(g.b.view().doneHours, 72); assert.equal(g.p().done.length, 26);
  for (const [v, want] of [['x', 48], [0, 48], [-3, 48], [null, 48], [96, 96]]) { const x = runsRig(t, { conf: { doneHours: v } }); assert.equal(x.b.view().doneHours, want, String(v)); }
});
test('BRN-T68 s3 at most 200 of a project by the hours, the newest first', { timeout: 120_000 }, async (t) => {
  const g = runsRig(t, { repo: { deploy: { kind: 'none' } } }); const state = { v: 1, seen: {}, merged: { alpha: {} } }; for (let i = 0; i < 230; i++) state.merged.alpha[`c${(i + 1).toString(16).padStart(39, '0')}`] = { number: 1000 + i, base: 'dev', mergedAt: g.T0 - (i + 1) * 10 * MIN, mergeOid: null, branch: `feature/2026-12-20-lot-${i}` };
  writeFileSync(g.file, JSON.stringify(state)); g.start(); await g.read(); const n = g.p().done.length; assert.ok(n >= 200 && n <= 210, `${n}`); assert.equal(g.p().done[0].branch, 'feature/2026-12-20-lot-0');
});
test('BRN-T68 s4 the points, cells and state of the row are the same with and without runs', async (t) => {
  const told = async (feed) => { const g = runsRig(t); const sha = g.tip(); g.runs = [ghRun({ sha, from: g.at('05:00'), to: g.at('06:00'), hub: HUB })]; if (feed) { for (const s of FED.CASE1) g.feed(sha, s); g.runs[0].attempt = 3; } await g.readAt('08:55'); const { runs, id, tip, movedAt, ...r } = g.row(LEDGER_NAME); assert.ok(runs && id && tip && movedAt); return { git: r.trail.git.map(([k, , x]) => [k, x]), state: r.state, at: r.at, cells: Object.fromEntries(Object.entries(r.cells).map(([k, c]) => [k, [c.s, c.word, c.tone]])) }; };
  const a = await told(false), b = await told(true); assert.deepEqual(b, a); assert.equal(a.git.filter((x) => x[0] === 'ci').length, 1);
});
