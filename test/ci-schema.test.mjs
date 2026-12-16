// DCI-T0 (T-0112 plan 3.1, 3.5, 8). Seam: src/ci-schema.mjs, the one contract every CI source and the
// ci-run wrapper share: state sets, id and key rules, jobKey, shardOf, normaliseRecord, stagesOf and the
// three marker parsers. Written from the plan, not from the module. Fixtures: test/fixtures/ci (README.txt).
// Mutations tried on a scratch copy of the module, one per test (y = the test went red):
//   T0.1 sets      y  drop 'warned' from STEP_STATES
//   T0.2 ID_RE     y  {0,99} -> {0,100}
//   T0.3 jobKey    y  replace without the `+` (one dash per character)
//   T0.4 shardOf   y  shard regex without its `$` anchor
//   T0.5 good      y  no default "run" job for a record without jobs
//   T0.6 bad       y  bare-file rule stops refusing `/` and `\` (also reddens T0.7)
//   T0.7 files     y  skip the id === folder check (also reddens T0.6)
//   T0.8 stages    y  rank running above cancelled
//   T0.9 prepush   y  start a step only when its line ends
//   T0.10 preflight y SKIP mapped to passed
//   T0.11 generic  y  end() closes the last step as passed whatever the exit
//   T0.12 pure     y  add `import { readFileSync } from 'node:fs'`
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RUN_STATES, JOB_STATES, STEP_STATES, KINDS, ID_RE, KEY_RE,
  jobKey, shardOf, normaliseRecord, stagesOf, prepushParser, preflightParser, genericParser,
} from '../src/ci-schema.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIX = join(HERE, 'fixtures', 'ci');
const same = (a, b) => assert.deepEqual([...a].sort(), [...b].sort());

// A record exactly as plan 3.1 draws it; each bad-field case below changes one field of a fresh copy.
const good = () => ({
  schema: 1, id: 'prepush-20261208-091500-12345', source: 'qserver', kind: 'prepush', name: 'ci:prepush',
  repo: 'AC_ERP', cwd: '/home/ciuser/code/my-ops/worktrees/x', branch: 'feature/x', sha: '066220ca2a6a397dd9cbee17f796965e9b33a16d',
  command: 'pnpm ci:prepush', starter: { via: 'agent', user: 'ciuser', session: null, agent: null, ticket: 'T-0112' },
  host: 'qserver', pid: 12345, pidStart: 987654321, state: 'failed',
  startedAt: '2026-12-08T03:45:00.000Z', endedAt: '2026-12-08T03:47:41.000Z', exit: 1, note: null,
  jobs: [{
    key: 'run', name: 'ci:prepush', group: 'run', shard: null, state: 'failed',
    startedAt: '2026-12-08T03:45:00.000Z', endedAt: '2026-12-08T03:47:41.000Z', seconds: 161, approx: false, log: 'log.txt',
    steps: [
      { index: 0, name: 'gate:test-ids', state: 'passed', seconds: 1.2, exit: 0, why: null, logFrom: 0, logTo: 25 },
      { index: 1, name: 'links:check', state: 'failed', seconds: 1.1, exit: 1, why: null, logFrom: 25, logTo: 90 },
    ],
  }],
});
const FOLDER = 'prepush-20261208-091500-12345';
const norm = (raw, folder = FOLDER) => normaliseRecord(raw, { folder });
const refused = (raw, folder) => {
  const r = norm(raw, folder);
  assert.equal(r.ok, false, `expected refusal for ${JSON.stringify(raw)?.slice(0, 120)}`);
  assert.equal(typeof r.why, 'string'); assert.ok(r.why.length > 0, 'why names the broken rule');
};

test('DCI-T0.1 state sets and kinds are exactly the ones of plan 3.1', () => {
  same(RUN_STATES, ['queued', 'running', 'passed', 'failed', 'cancelled']);
  same(JOB_STATES, ['pending', 'queued', 'running', 'passed', 'failed', 'cancelled', 'skipped']);
  same(STEP_STATES, ['pending', 'running', 'passed', 'failed', 'warned', 'skipped']);
  same(KINDS, ['replay', 'nightly', 'prepush', 'preflight', 'gate', 'other']);
});

test('DCI-T0.2 ID_RE and KEY_RE accept and refuse the plan sample set', () => {
  for (const id of ['replay-20261207-232458', 'replay-20261207-232458-2', 'nightly-20261208-0100', 'prepush-20261208-091500-12345', 'a', '0', 'a._-b', 'x'.repeat(100)]) assert.ok(ID_RE.test(id), id);
  for (const id of ['', '-a', '.a', '_a', '..', 'A', 'Replay-1', 'a/b', 'a b', 'a\0', 'a%2e', 'x'.repeat(101), '../etc']) assert.ok(!ID_RE.test(id), JSON.stringify(id));
  for (const k of ['checks', 'test-shard-1-4', 'e2e-cad-dispatch', 'A.b_c-1', 'x'.repeat(120)]) assert.ok(KEY_RE.test(k), k);
  for (const k of ['', 'a/b', 'a b', 'a\0', '%2e%2e%2f', 'x'.repeat(121), 'test shard 1/4']) assert.ok(!KEY_RE.test(k), JSON.stringify(k));
});

test('DCI-T0.3 jobKey follows the replay rule: each run of other characters becomes one dash', () => {
  assert.equal(jobKey('checks'), 'checks');
  assert.equal(jobKey('test shard 1/4'), 'test-shard-1-4');
  assert.equal(jobKey('e2e shard 4/4'), 'e2e-shard-4-4');
  assert.equal(jobKey('e2e-cad-dispatch'), 'e2e-cad-dispatch');
  assert.equal(jobKey('a  b//c'), 'a-b-c');
  assert.equal(jobKey('ok.name_x-1'), 'ok.name_x-1');
  // the real red run: every job log in the fixture is named by this rule
  const report = JSON.parse(readFileSync(join(FIX, 'roots/a/testing/reports/ci/replay-20261207-232458.json'), 'utf8'));
  for (const j of report.jobs.filter((j) => j.result !== 'skipped')) {
    assert.ok(existsSync(join(FIX, 'roots/a/testing/reports/ci/replay-20261207-232458', `${jobKey(j.job)}.log`)), j.job);
  }
});

test('DCI-T0.4 shardOf reads "<group> shard <i>/<n>" and nothing else', () => {
  const s = shardOf('test shard 1/4');
  assert.equal(s.index, 1); assert.equal(s.total, 4);
  const e = shardOf('e2e shard 4/4');
  assert.equal(e.index, 4); assert.equal(e.total, 4);
  for (const n of ['checks', 'test', 'e2e-cad-dispatch', 'shard 1/4', 'test shard 1-4', 'test shard 1/4 extra', 'test shard x/4']) assert.equal(shardOf(n), null, n);
});

test('DCI-T0.5 a good record normalises; a record with no jobs gets one "run" job; shard jobs get group and shard', () => {
  const r = norm(good());
  assert.equal(r.ok, true, r.why);
  assert.equal(r.record.id, FOLDER);
  assert.equal(r.record.schema, 1);
  assert.equal(r.record.state, 'failed');
  assert.deepEqual(r.record.jobs[0].steps.map((s) => [s.name, s.state, s.logFrom, s.logTo]), [['gate:test-ids', 'passed', 0, 25], ['links:check', 'failed', 25, 90]]);

  const bare = good(); delete bare.jobs;
  const b = norm(bare);
  assert.equal(b.ok, true, b.why);
  assert.equal(b.record.jobs.length, 1);
  assert.equal(b.record.jobs[0].key, 'run');
  assert.equal(b.record.jobs[0].name, 'ci:prepush');
  assert.equal(b.record.jobs[0].log, 'log.txt');
  assert.deepEqual(b.record.jobs[0].steps ?? [], []);

  const sharded = good();
  sharded.jobs = [{ key: 'test-shard-2-4', name: 'test shard 2/4', state: 'passed', log: 'test-shard-2-4.log', steps: [] }];
  const s = norm(sharded);
  assert.equal(s.ok, true, s.why);
  assert.equal(s.record.jobs[0].group, 'test');
  assert.deepEqual(s.record.jobs[0].shard, { index: 2, total: 4 });

  const plain = good();
  plain.jobs = [{ key: 'checks', name: 'checks', state: 'passed', log: 'checks.log', steps: [] }];
  const p = norm(plain);
  assert.equal(p.ok, true, p.why);
  assert.equal(p.record.jobs[0].group, 'checks');
  assert.equal(p.record.jobs[0].shard, null);
});

test('DCI-T0.6 each bad field makes the record invalid with a reason', () => {
  const mut = (f) => { const r = good(); f(r); return r; };
  refused(null); refused('text'); refused([]); refused(42);
  refused(mut((r) => { r.schema = 2; }));
  refused(mut((r) => { delete r.schema; }));
  refused(mut((r) => { r.schema = '1'; }));
  refused(mut((r) => { r.id = 'Bad_Id'; }), 'Bad_Id');
  refused(mut((r) => { r.id = '../etc'; }), '../etc');
  refused(mut((r) => { r.id = 'prepush-other'; })); // id not equal to its folder
  refused(mut((r) => { r.kind = 'deploy'; }));
  refused(mut((r) => { r.state = 'exploded'; }));
  refused(mut((r) => { r.state = 'warned'; })); // a step state, not a run state
  refused(mut((r) => { r.jobs[0].state = 'warned'; }));
  refused(mut((r) => { r.jobs[0].steps[0].state = 'green'; }));
  refused(mut((r) => { r.jobs[0].key = 'a/b'; }));
  refused(mut((r) => { r.jobs[0].key = 'test shard 1/4'; }));
  refused(mut((r) => { r.jobs[0].key = ''; }));
  refused(mut((r) => { r.jobs = 'checks'; }));
  // `log` is a bare file name inside the run folder
  for (const log of ['sub/log.txt', '../log.txt', '..', '/etc/passwd', 'log\0.txt', 'a\\b']) refused(mut((r) => { r.jobs[0].log = log; }));
});

test('DCI-T0.7 the record-source fixture folders: valid ones normalise, each invalid one is refused', () => {
  const runs = join(FIX, 'runs');
  const folders = readdirSync(runs, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(runs, d.name, 'run.json'))).map((d) => d.name);
  const verdict = (name) => {
    let raw;
    try { raw = JSON.parse(readFileSync(join(runs, name, 'run.json'), 'utf8')); } catch { return { ok: false, why: 'bad JSON' }; }
    return normaliseRecord(raw, { folder: name });
  };
  const valid = ['prepush-20261208-091500-50100', 'preflight-20261208-093000-50200', 'gate-20261208-110000-50001', 'gate-20261208-110500-50002',
    'gate-20261208-111000-50003', 'replay-20261208-091458-50010', 'gate-20261208-120000-50020', 'gate-20261208-120500-50021'];
  const invalid = ['invalid-bad-json', 'invalid-schema-2', 'Invalid_Id', 'invalid-id-not-folder', 'invalid-log-slash', 'invalid-log-dotdot',
    'invalid-log-nul', 'invalid-state', 'invalid-kind', 'invalid-job-key'];
  same(folders, [...valid, ...invalid]);
  for (const f of valid) { const v = verdict(f); assert.equal(v.ok, true, `${f}: ${v.why}`); }
  for (const f of invalid) assert.equal(verdict(f).ok, false, f);
  // markup in a name or branch is data, kept as is (the page puts it in with textContent)
  const xss = verdict('gate-20261208-120500-50021').record;
  assert.equal(xss.name, '<img src=x onerror=1>');
  assert.equal(xss.branch, '"><img src=x onerror=window.__y=1>');
});

test('DCI-T0.8 stagesOf: groups in first-seen order, worst state wins, fold job is the verdict, warned does not fail', () => {
  const job = (name, state, steps = []) => ({ key: jobKey(name), name, group: name.replace(/ shard \d+\/\d+$/, ''), shard: shardOf(name), state, log: `${jobKey(name)}.log`, steps });
  const stageList = stagesOf([
    job('checks', 'passed'),
    job('test shard 1/4', 'passed'), job('test shard 2/4', 'passed'), job('test shard 3/4', 'passed'), job('test shard 4/4', 'failed'),
    job('test', 'failed'),
    job('image', 'passed', [{ index: 0, name: 'trivy', state: 'warned' }, { index: 1, name: 'untag', state: 'passed' }]),
    job('e2e shard 1/4', 'passed'), job('e2e shard 2/4', 'running'), job('e2e shard 3/4', 'queued'), job('e2e shard 4/4', 'pending'),
    job('nuke-proof', 'skipped'),
  ]);
  assert.deepEqual(stageList.map((s) => s.group), ['checks', 'test', 'image', 'e2e', 'nuke-proof']);
  assert.deepEqual(stageList.map((s) => s.state), ['passed', 'failed', 'passed', 'running', 'skipped']);
  const shards = (s) => (Array.isArray(s.shards) ? s.shards.length : s.shards);
  assert.equal(shards(stageList[1]), 4, 'the fold job `test` is not a fifth shard');
  assert.equal(shards(stageList[3]), 4);

  const roll = (...states) => stagesOf(states.map((st, i) => job(`g shard ${i + 1}/${states.length}`, st)))[0].state;
  assert.equal(roll('passed', 'failed', 'cancelled', 'running'), 'failed');
  assert.equal(roll('passed', 'cancelled', 'running'), 'cancelled');
  assert.equal(roll('passed', 'running', 'queued'), 'running');
  assert.equal(roll('passed', 'queued', 'pending'), 'queued');
  assert.equal(roll('passed', 'pending'), 'pending');
  assert.equal(roll('passed', 'skipped'), 'passed');
  assert.equal(roll('skipped', 'skipped'), 'skipped');
  // fold job says red although every shard passed: the stage is red
  assert.equal(stagesOf([job('t shard 1/2', 'passed'), job('t shard 2/2', 'passed'), job('t', 'failed')])[0].state, 'failed');
  assert.deepEqual(stagesOf([]), []);
});

// Feed a parser chunk by chunk; byte offsets advance by the UTF-8 length of each chunk.
function feed(parser, chunks, t0 = 1000) {
  const events = []; let offset = 0;
  chunks.forEach((c, i) => { events.push(...parser.push(c, t0 + i * 1000, offset)); offset += Buffer.byteLength(c); });
  return { events, offset, at: t0 + chunks.length * 1000 };
}
const brief = (events) => events.map((e) => [e.type, e.name, ...(e.type === 'end' ? [e.state] : [])]);

const PREPUSH = [
  '!! uncommitted tracked changes are in this tree; the checks below include them, and the push does not:\n',
  '      M apps/web/src/x.ts\n',
  '── gate:test-ids … ok\n',
  '── links:check … RED\n',
  'docs/01-built/x.md: link to ./missing.md does not resolve\n',
  '── lint … ok\n',
  'PRE-PUSH: RED — fix the above before pushing (details: .github/CI.md)\n',
].join('');

test('DCI-T0.9 prepush parser: whole output, then split chunks; a step starts before its verdict arrives', () => {
  const whole = feed(prepushParser(), [PREPUSH]);
  assert.deepEqual(brief(whole.events), [
    ['start', 'gate:test-ids'], ['end', 'gate:test-ids', 'passed'],
    ['start', 'links:check'], ['end', 'links:check', 'failed'],
    ['start', 'lint'], ['end', 'lint', 'passed'],
  ]);
  const first = whole.events[0];
  assert.equal(first.offset, Buffer.byteLength(PREPUSH.slice(0, PREPUSH.indexOf('── gate:test-ids'))), 'start offset = byte where its line begins');
  for (const e of whole.events) { assert.equal(e.at, 1000); assert.ok(e.offset >= 0 && e.offset <= whole.offset); }

  // prepush prints `── name … ` and only then runs the check: the step is running before `ok` arrives
  const p = prepushParser();
  assert.deepEqual(brief(p.push('── typecheck … ', 5000, 0)), [['start', 'typecheck']]);
  const later = p.push('ok\n', 9000, Buffer.byteLength('── typecheck … '));
  assert.deepEqual(brief(later), [['end', 'typecheck', 'passed']]);
  assert.equal(later[0].at, 9000);

  // one character at a time gives the same steps, including a split between the two `─` of a marker and before `…`
  const chars = feed(prepushParser(), [...PREPUSH]);
  assert.deepEqual(brief(chars.events), brief(whole.events));
  assert.equal(chars.events[0].offset, first.offset);
  // two parsers never share state
  const a = prepushParser(); const b = prepushParser();
  a.push('── lint … ', 1, 0);
  assert.deepEqual(b.push('ok\n', 2, 0), []);
});

test('DCI-T0.9b prepush parser: no steps from plain lines; end() with nothing open adds nothing', () => {
  const p = prepushParser();
  assert.deepEqual(p.push('PRE-PUSH: green\n', 1, 0), []);
  assert.deepEqual(p.push('just output ── not a step\n', 2, 16), []);
  assert.deepEqual(p.end(0, 3), []);
});

const PREFLIGHT = [
  '  sha     : 8af75d218d68e391388b3f4b3360f03355f0c128\n',
  '  mode    : full\n\n',
  '  → install              PASS  14.2s\n',
  '  → vitest               FAIL  1210.9s\n',
  '  → image                SKIP (no docker)  0.0s\n',
  '\n' + '═'.repeat(78) + '\n  PREFLIGHT REPORT\n',
  '  install               PASS\n',
  'PREFLIGHT: FAIL\n',
].join('');

test('DCI-T0.10 preflight parser: → lines start, PASS / FAIL / SKIP (why) end; the report table is not a step', () => {
  const whole = feed(preflightParser(), [PREFLIGHT]);
  assert.deepEqual(brief(whole.events), [
    ['start', 'install'], ['end', 'install', 'passed'],
    ['start', 'vitest'], ['end', 'vitest', 'failed'],
    ['start', 'image'], ['end', 'image', 'skipped'],
  ]);
  assert.equal(whole.events.find((e) => e.type === 'end' && e.name === 'image').why, 'no docker');
  assert.equal(whole.events[0].offset, Buffer.byteLength(PREFLIGHT.slice(0, PREFLIGHT.indexOf('  → install'))));

  // preflight writes `  → <id padded> ` and the verdict later, on the same line
  const p = preflightParser();
  assert.deepEqual(brief(p.push('  → lint                 ', 1000, 0)), [['start', 'lint']]);
  assert.deepEqual(brief(p.push('PASS  401.3s\n', 2000, 25)), [['end', 'lint', 'passed']]);

  const chars = feed(preflightParser(), [...PREFLIGHT]);
  assert.deepEqual(brief(chars.events), brief(whole.events));
});

const NIGHTLY = [
  '== 1. fetch GitHub dev (01:00:01)\n',
  'dev = 6f5fa18e6d99cc2b6e3d388d99885853741387b0  Merge pull request #306\n',
  '== 2. Windmill mirror (01:00:04)\n',
  '::group::Build\n',
  'building\n',
].join('');

test('DCI-T0.11 generic parser: `== ` and `::group::` lines start a step and pass the one before; the last open step takes the exit', () => {
  const { events, at } = feed(genericParser(), [NIGHTLY]);
  const p = brief(events);
  assert.equal(p.length, 5);
  assert.deepEqual(p.map((e) => e[0]), ['start', 'end', 'start', 'end', 'start']);
  assert.ok(p[0][1].startsWith('1. fetch GitHub dev'), p[0][1]);
  assert.equal(p[1][1], p[0][1]); assert.equal(p[1][2], 'passed');
  assert.ok(p[2][1].startsWith('2. Windmill mirror'), p[2][1]);
  assert.equal(p[3][2], 'passed');
  assert.equal(p[4][1], 'Build');
  assert.equal(events[2].offset, Buffer.byteLength(NIGHTLY.slice(0, NIGHTLY.indexOf('== 2.'))));

  const failedEnd = (() => { const g = genericParser(); g.push(NIGHTLY, 1, 0); return g.end(1, at); })();
  assert.deepEqual(brief(failedEnd), [['end', 'Build', 'failed']]);
  assert.equal(failedEnd[0].at, at);
  const passedEnd = (() => { const g = genericParser(); g.push(NIGHTLY, 1, 0); return g.end(0, at); })();
  assert.deepEqual(brief(passedEnd), [['end', 'Build', 'passed']]);

  // split mid-line and mid-character: same steps
  const chars = feed(genericParser(), [...NIGHTLY]);
  assert.deepEqual(brief(chars.events), p);
  // no marker at all: no steps, and end() has nothing to close
  const none = genericParser();
  assert.deepEqual(none.push('plain output\nmore = not a marker\n', 1, 0), []);
  assert.deepEqual(none.end(3, 2), []);
});

test('DCI-T0.12 the contract module is pure: no file system, process or clock access', () => {
  const src = readFileSync(join(HERE, '..', 'src', 'ci-schema.mjs'), 'utf8').replace(/\/\/.*$/gm, '');
  for (const bad of [/from\s+['"](node:)?(fs|child_process|os|process|net|http)/, /require\(/, /\bprocess\./, /Date\.now\(/, /new Date\(\s*\)/, /performance\.now/]) {
    assert.ok(!bad.test(src), `ci-schema.mjs must not use ${bad}`);
  }
});
