// DCI-T87 [sev:medium] Dev Desk T-0329: what a local run can say in the fields of GitHub: workflow, event, actor, title.
// Owner words (29 Dec, D4, verbatim): "more importantly local CI need to be in the fashion as the Git CI."
// s1 workflow, event and actor of a replay, a nightly and a run of the ci-run command (forks F5, F6): nothing is made up. s2 the title is the subject of the commit, from one `git log` for many commits, asked once; not known = the name of the run.
// s3 (R19) only a full commit id reaches the argument list; the answer does not wait; the title passes the filters. s4 a folder named like a GitHub run is skipped and counted. s5 a job with the reserved key gets another one.
// Mutant: an actor that is not known falls back to 'unknown' -> s1 red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { H, MIN, NOW, ciDesk, shaOf } from './ci-gh-rig.mjs';

const by = (l) => Object.fromEntries(l.runs.map((r) => [r.id, r])); const shell = { via: 'shell', user: 'keeper', session: null, agent: null, ticket: null };
test('DCI-T87 s1 workflow, event and actor', async (t) => {
  const d = ciDesk(t); const a = d.replay({ stamp: '20261228-080000' }); const b = d.replay({ stamp: '20261228-090000', workflow: '.github/workflows/nightly-e2e.yml', event: 'schedule' }); const c = d.replay({ stamp: '20261228-100000', event: undefined }); const e = d.record({ id: 'gate-20261228-101500-1', starter: { ...shell, via: 'agent', agent: 'builder', ticket: 'T-0007' } }); const f = d.record({ id: 'gate-20261228-101500-2', starter: { ...shell, ticket: 'T-0008' } }); const g = d.record({ id: 'gate-20261228-101500-3', kind: 'prepush', starter: { ...shell, via: 'cron' } }); const h = d.record({ id: 'gate-20261228-101500-4', kind: 'other', starter: shell });
  const file = join(d.top, 'nightly', 'dev-nightly-20261228-0100.log'); writeFileSync(file, 'made-up nightly\n'); utimesSync(file, new Date(NOW - 9 * H), new Date(NOW - 9 * H)); const x = by(await d.list()); const says = (id) => [x[id].workflow, x[id].event, x[id].actor];
  assert.deepEqual([a, b, c, e, f, g, h].map(says), [['ci', 'push', null], ['nightly-e2e', 'schedule', null], ['ci', null, null], ['gate', null, 'builder'], ['gate', null, 'T-0008'], ['prepush', null, 'cron'], ['other', null, null]]); const n = Object.keys(x).find((k) => k.startsWith('nightly-')); assert.ok(n, 'the nightly run is listed'); assert.deepEqual(says(n), ['dev-nightly', 'schedule', 'cron']); assert.equal((await d.run(a)).workflow, 'ci');
});
test('DCI-T87 s2 titles: one call for many commits, asked once', async (t) => {
  const d = ciDesk(t, { projects: [{ name: 'harbour' }, { name: 'lantern' }] }); for (let i = 0; i < 12; i++) d.replay({ stamp: `20261228-0800${10 + i}`, sha: shaOf(300 + i), from: NOW - H - i * MIN }); d.gh.titles[shaOf(300)] = 'Tide table reads the new gauge'; d.gh.titles[shaOf(301)] = 'Late fee: whole days'; for (let i = 0; i < 4; i++) { await d.watch(); d.clock.now += 10_000; }
  const x = by(await d.list()); assert.deepEqual(['20261228-080010', '20261228-080011', '20261228-080012'].map((s) => x[`replay-${s}`].title), ['Tide table reads the new gauge', 'Late fee: whole days', 'ci:replay']); const git = d.gh.of('git'); assert.equal(git.length, 1, 'one call, and a commit that is not known is not asked again'); assert.equal(git[0].args.filter((s) => /^[0-9a-f]{40}$/.test(s)).length, 12); assert.ok(git[0].args.includes('--no-walk') && git[0].args.includes('--ignore-missing')); assert.equal(git[0].opts.cwd, d.repos[0].dir);
  assert.deepEqual((await d.list('q=whole%20days')).runs.map((r) => r.id), ['replay-20261228-080011'], 'the search looks at the title'); d.replay({ stamp: '20261228-090000', sha: shaOf(400) }); d.gh.titles[shaOf(400)] = 'New one'; d.clock.now += 10_000; await d.watch(); assert.deepEqual(d.gh.of('git')[1].args.filter((s) => /^[0-9a-f]{40}$/.test(s)), [shaOf(400)]);
});
test('DCI-T87 s3 only a full commit id, no waiting, and the filters', async (t) => {
  const d = ciDesk(t); d.replay({ stamp: '20261228-080000', sha: '--output=/x' }); d.replay({ stamp: '20261228-080001', sha: 'abc123' }); const ok = d.replay({ stamp: '20261228-080002', sha: shaOf(5) }); d.gh.titles[shaOf(5)] = 'Key API_KEY=zz-planted-value-0001 of person@example.test in /home/zz-maker/x'; let free; d.gh.gate = (c) => (c.kind === 'git' ? new Promise((r) => { free = r; }) : null);
  const l = await d.list(); assert.equal(by(l)[ok].title, 'ci:replay', 'the answer does not wait for git'); for (let i = 0; i < 200 && !free; i++) await new Promise((r) => { setTimeout(r, 2); }); assert.ok(free, 'git was asked'); d.gh.gate = null; free(); await d.gh.quiet(); d.clock.now += 10_000; const title = by(await d.list())[ok].title; assert.match(title, /^Key /); assert.doesNotMatch(title, /zz-planted|person@|zz-maker/);
  for (const c of d.gh.of('git')) assert.ok(c.args.every((a) => !a.includes('output') && a !== 'abc123')); const bad = ciDesk(t); bad.replay({ stamp: '20261228-080002', sha: shaOf(5) }); bad.gh.fail = (c) => (c.kind === 'git' ? new Error('no git') : null); await bad.watch(); assert.equal((await bad.list()).runs[0].title, 'ci:replay');
});
test('DCI-T87 s4 s5 a folder named like a GitHub run, and the reserved key', async (t) => {
  const d = ciDesk(t); d.record({ id: 'gh-harbour-7-1' }); const own = d.record({ id: 'gate-20261228-101500-1', jobs: [{ key: '.summary', name: '.summary', state: 'passed', log: 'log.txt', steps: [] }, { key: 'b', name: 'b', state: 'passed', log: 'log.txt', steps: [] }] }); const l = await d.list(); assert.deepEqual(l.runs.map((r) => r.id), [own]); assert.equal(l.skipped, 1); assert.equal((await d.ask('/api/ci/runs/gh-harbour-7-1')).status, 404); const r = await d.run(own); assert.deepEqual(r.jobs.map((j) => j.key), ['.summary-2', 'b']); assert.equal((await d.ask(`/api/ci/runs/${own}/log?job=.summary-2&tail=1`)).status, 200);
});
