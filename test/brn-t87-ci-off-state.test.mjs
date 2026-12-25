// BRN-T87 [sev:high] Dev Desk T-0276: the Branches page says "CI off" and why, not "no run", when the CI of a project cannot run (src/branch-ci-state.mjs, branch-stages.mjs, branches.mjs, branch-kept.mjs).
// Owner words (2026-12-25, verbatim): "pull request issue ... multiple feature branches ... PR has no CI run"
// BRN-T87 s1 A1 a workflow disabled by hand or for inactivity, no suite: word "CI off", the reason and the day of GitHub's updated_at; never "no run".
// BRN-T87 s2 A2 self-hosted with no runner: "CI off: no runner", with the remark of the config the exact string; offline says so, with no name of a runner; an online idle runner = the old "no run".
// BRN-T87 s3 A3 CI that is off is nothing a branch is stuck on: no stuck line, state not "stuck", not in counts.stuck.
// BRN-T87 s4 A4 an earlier cancelled run and CI off: the run stays, the reason follows it; red, running and queued say nothing of it (C6).
// BRN-T87 s5 A5 not read (gh fails, runners 403, workflows 404, name not listed): the old words, one line per reason, the last good answer for a day, then never "off".
// BRN-T87 s6 A6 CI active with 4 runners online: the row as before; no GitHub, no named workflow, after a merge: as before.
// BRN-T87 s7 A8 at most 2 new gh calls per project in two minutes: hosted 1, disabled 2, self-hosted 2, no open pull request 0; each ends in 10 s.
// BRN-T87 s8 F4 one of two workflows off: the live one decides.
// BRN-T87 s9 the local check of this very commit stands beside it: passed, failed; one of an older commit says nothing.
// BRN-T87 s10 F3 runs-on: a list, one word, an expression, hosted names.
// BRN-T87 s11 C3 a run that went on in the last day proves a runner the repository does not list: never "no runner".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeRun } from '../src/branch-read.mjs';
import { openBranches } from '../src/branches.mjs';
import * as S from '../src/branch-stages.mjs';
import { mergedRig } from './brn-every.mjs';

let C = null; let missing = '';
try { C = await import('../src/branch-ci-state.mjs'); } catch (e) { missing = e.message; }
const ready = () => assert.ok(C, `src/branch-ci-state.mjs loads: ${missing}`);

const MIN = 60_000; const H = 60 * MIN; const NOW = new Date(2026, 11, 25, 17, 0).getTime(); const TIP = 'a'.repeat(40);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; const dayOf = (iso) => { const d = new Date(iso); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const SINCE = '2026-12-24T18:48:28Z'; const REMARK = 'hosted disabled 12-25'; const OLD = { s: 'none', word: 'no run', tone: 'none', at: null, url: null, note: 'no CI run for this sha' };
const NO_RUN = /no run|no CI run for this sha/;

// ---- answers of GitHub, as `gh api` prints them ----
const flow = (name = 'test', state = 'active', more = {}) => ({ id: 11, name, path: `.github/workflows/${name}.yml`, state, created_at: '2026-11-02T08:00:00Z', updated_at: SINCE, ...more });
const runner = (name, status = 'online', labels = ['self-hosted', 'linux', 'x64']) => ({ id: 3, name, os: 'linux', status, busy: false, labels: labels.map((l, i) => ({ id: i, name: l, type: 'read-only' })) });
const YML = { hosted: 'jobs:\n  test:\n    runs-on: ubuntu-latest\n    steps: []\n', own: 'jobs:\n  test:\n    runs-on: [self-hosted, linux]\n    steps: []\n' };
// The state as readCiState hands it on, made with the parsers of the file itself.
const stateOf = ({ flows = [flow()], runners = null, yml = { test: YML.own }, alive } = {}) => ({ flows: C.parseFlows(JSON.stringify({ total_count: flows.length, workflows: flows })),
  runners: runners && C.parseRunners(JSON.stringify({ total_count: runners.length, runners })), runsOn: Object.fromEntries(Object.entries(yml).map(([k, v]) => [k, C.runsOnOf(v)])), ...(alive === undefined ? {} : { alive }) });
const DISABLED = () => stateOf({ flows: [flow('test', 'disabled_manually')], yml: { test: YML.hosted } });
const NO_RUNNER = () => stateOf({ runners: [] });

// ---- one branch for the rules (pure) ----
const good = { ok: true, at: NOW, why: null };
const ctxOf = (more = {}) => ({ now: NOW, stuckMs: 2 * H, windowDays: 7, mergedHours: 24, tickets: [], machine: 'q', seen: (b, stage, key, first) => first, read: { git: good, remote: good, gh: good, proof: good, base: { ...good, sha: '1f' }, deploy: { ...good, sha: '1f' } }, ...more });
const REPO = { name: 'loans', remote: 'gh', github: 'acme/loans', dev: 'gh/dev', main: 'gh/main', ci: ['test'], proof: true, deploy: { kind: 'none' } };
const suite = (status, conclusion, h = 4, wf = 'test') => ({ status, conclusion, createdAt: NOW - h * H, updatedAt: NOW - h * H, workflowRun: { runNumber: 7, url: 'https://github.com/acme/loans/actions/runs/7', workflow: { name: wf } } });
const CANCELLED = () => [suite('COMPLETED', 'CANCELLED')];
const pr = (suites = [], more = {}) => ({ number: 47, url: 'https://github.com/acme/loans/pull/47', state: 'open', draft: false, title: 'Loan terms', base: 'dev', head: TIP, createdAt: NOW - 5 * H, updatedAt: NOW - 5 * H, closedAt: null, mergedAt: null, review: null, suites, suiteTotal: suites.length, ...more });
const facts = (more = {}) => ({ branch: 'feature/loan-terms', local: true, trunk: false, tip: TIP, tipAt: NOW - 6 * H, by: 'Test Person', subject: 's', worktree: 'none', ahead: 3, onBaseLine: false, inBase: { dev: false, main: false }, remoteSha: TIP, remoteAhead: 0, pr: pr(), proof: null, live: false, ...more });
const rowWith = (off, f = {}, repo = REPO) => S.rowOf(facts(f), repo, ctxOf(off === undefined ? {} : { ci: off }));

test('BRN-T87 s1 A1 a workflow disabled by hand, no suite: "CI off", the reason and the day GitHub gives; never "no run"', () => {
  ready(); const off = C.offOf(DISABLED(), ['test'], null); const reason = `test disabled by hand since ${dayOf(SINCE)}`;
  assert.deepEqual(off, { why: 'workflow', reason, fix: 'turn CI on', since: SINCE, note: `CI off: ${reason}` });
  const c = S.ciOf([], ['test'], off); assert.deepEqual(c, { s: 'off', word: 'CI off', tone: 'none', at: Date.parse(SINCE), url: null, note: `CI off: ${reason}` }); // C1: grey, not reached
  const cell = rowWith(off).cells.ci; assert.deepEqual([cell.s, cell.word, cell.tone, cell.at], ['off', 'CI off', 'none', Date.parse(SINCE)]); assert.ok(cell.note.startsWith(`CI off: ${reason}`), cell.note); assert.doesNotMatch(`${cell.word} ${cell.note}`, NO_RUN);
});
test('BRN-T87 s1 A1 disabled for inactivity says so; a day that GitHub does not give is not made up', () => {
  ready(); const idle = C.offOf(stateOf({ flows: [flow('test', 'disabled_inactivity')], yml: { test: YML.hosted } }), ['test'], null);
  assert.deepEqual([idle.why, idle.reason, idle.fix, idle.since], ['workflow', `test disabled for inactivity since ${dayOf(SINCE)}`, 'turn CI on', SINCE]);
  const bare = C.offOf(stateOf({ flows: [flow('test', 'disabled_manually', { updated_at: null })], yml: { test: YML.hosted } }), ['test'], null); assert.equal(bare.reason, 'test disabled by hand'); assert.equal(bare.since, null); assert.equal(S.ciOf([], ['test'], bare).at, null);
  assert.equal(C.offOf(stateOf({ yml: { test: YML.hosted } }), ['test'], null), null, 'active and hosted: CI can run');
});
test('BRN-T87 s1 the answers of GitHub: only what is used is kept, a wrong shape is a SyntaxError', () => {
  ready(); assert.deepEqual(C.parseFlows(JSON.stringify({ total_count: 1, workflows: [flow('test', 'disabled_manually')] })), [{ name: 'test', state: 'disabled_manually', since: SINCE, path: '.github/workflows/test.yml' }]);
  assert.deepEqual(C.parseRunners(JSON.stringify({ total_count: 2, runners: [runner('box-1'), runner('box-2', 'offline', ['self-hosted'])] })), [{ name: 'box-1', online: true, labels: ['self-hosted', 'linux', 'x64'] }, { name: 'box-2', online: false, labels: ['self-hosted'] }]);
  for (const bad of ['not json', '{"workflows":7}', '{"message":"Not Found"}', '[]']) { assert.throws(() => C.parseFlows(bad), SyntaxError, bad); assert.throws(() => C.parseRunners(bad.replace('workflows', 'runners')), SyntaxError, bad); }
});

test('BRN-T87 s2 A2 self-hosted and no runner: "CI off: no runner"; with the remark of the config exactly the ruled string', () => {
  ready(); const off = C.offOf(NO_RUNNER(), ['test'], null); assert.deepEqual(off, { why: 'no-runner', reason: 'no runner', fix: 'connect a runner', since: null, note: 'CI off: no runner' });
  assert.equal(C.offOf(NO_RUNNER(), ['test'], REMARK).note, 'CI off: no runner (hosted disabled 12-25)');
  const cell = rowWith(C.offOf(NO_RUNNER(), ['test'], REMARK)).cells.ci; assert.deepEqual([cell.s, cell.word, cell.tone, cell.at], ['off', 'CI off', 'none', null]); assert.equal(cell.note, 'CI off: no runner (hosted disabled 12-25)');
});
test('BRN-T87 s2 C2 the ruling: a disabled workflow, the runners read and none there, a remark in the config: the missing runner is said', () => {
  ready(); const both = stateOf({ flows: [flow('test', 'disabled_manually')], yml: { test: YML.hosted }, runners: [] });
  assert.deepEqual(C.offOf(both, ['test'], REMARK), { why: 'no-runner', reason: 'no runner', fix: 'connect a runner', since: null, note: 'CI off: no runner (hosted disabled 12-25)' });
  assert.equal(C.offOf(both, ['test'], null).why, 'workflow', 'without a remark: the words of the workflow');
  assert.equal(C.offOf(DISABLED(), ['test'], REMARK).note, `CI off: test disabled by hand since ${dayOf(SINCE)} (hosted disabled 12-25)`, 'runners not read: nothing is said of them');
  assert.equal(C.offOf(stateOf({ flows: [flow('test', 'disabled_manually')], yml: { test: YML.hosted }, runners: [runner('box-1', 'offline')] }), ['test'], REMARK).why, 'workflow', 'a runner is registered');
});
test('BRN-T87 s2 A2 a registered runner that is offline: "runner offline", never its name (rework r1); an online idle one = the old "no run"', () => {
  ready(); const off = C.offOf(stateOf({ runners: [runner('box-1', 'offline')] }), ['test'], null); assert.deepEqual(off, { why: 'runner-offline', reason: 'runner offline', fix: 'start a runner', since: null, note: 'CI off: runner offline' });
  const some = C.offOf(stateOf({ runners: [runner('box-1', 'offline'), runner('mac-1', 'online', ['self-hosted', 'macos']), runner('mac-2', 'online', ['self-hosted', 'macos']), runner('mac-3', 'offline', ['self-hosted', 'macos'])] }), ['test'], null);
  assert.deepEqual([some.why, some.reason, some.note], ['runner-offline', '1 of 4 runners offline', 'CI off: 1 of 4 runners offline'], 'the one with the labels is off, others of the repository are on');
  assert.equal(C.offOf(stateOf({ runners: [runner('box-1', 'offline'), runner('box-2', 'offline'), runner('mac-3', 'offline', ['self-hosted', 'macos'])] }), ['test'], null).reason, 'runner offline', 'all of them are off');
  assert.equal(C.offOf(stateOf({ runners: [runner('box-1', 'offline'), runner('box-2', 'online')] }), ['test'], null), null, 'one of them is online');
  assert.equal(C.offOf(stateOf({ runners: [runner('box-1', 'online')] }), ['test'], REMARK), null); assert.deepEqual(S.ciOf([], ['test'], null), OLD);
  assert.equal(C.offOf(stateOf({ runners: [runner('gpu-1', 'online', ['self-hosted', 'gpu'])] }), ['test'], null).why, 'no-runner', 'online, but without the label the workflow asks for');
  assert.equal(C.offOf(stateOf({ runners: [runner('gpu-1', 'online', ['self-hosted', 'gpu'])], yml: { test: 'jobs:\n  a:\n    runs-on: ${{ matrix.os }}\n' } }), ['test'], null), null, 'F3: an expression = any online runner counts');
  assert.equal(C.offOf(stateOf({ runners: [], yml: { test: YML.hosted } }), ['test'], null), null, 'hosted: the runners of the repository say nothing');
});

test('BRN-T87 s3 A3 CI off is not a thing to be stuck on: no stuck line, the row is open', () => {
  ready(); const before = rowWith(undefined); assert.equal(before.state, 'stuck', 'the case: 5 h with no run was "stuck"'); assert.match(before.stuck.word, /^no CI 5 h$/);
  for (const off of [C.offOf(DISABLED(), ['test'], null), C.offOf(NO_RUNNER(), ['test'], REMARK)]) { const r = rowWith(off); assert.equal(r.stuck, null, off.why); assert.equal(r.state, 'open', off.why); }
  const cut = rowWith(C.offOf(DISABLED(), ['test'], null), { pr: pr(CANCELLED()) }); assert.equal(cut.stuck, null, 'a cancelled run of a project whose CI is off'); assert.equal(cut.state, 'open');
  assert.equal(rowWith(undefined, { pr: pr(CANCELLED()) }).stuck.word, 'CI cancelled 4 h', 'without the state it waits as before');
  const failed = rowWith(C.offOf(DISABLED(), ['test'], null), { proof: { kind: 'failed', at: NOW - 3 * H, step: 'A7a', steps: [] } }); assert.equal(failed.stuck?.word, 'local proof failed 3 h', 'a red local check stays a reason');
});

test('BRN-T87 s4 A4 an earlier cancelled run and CI off (the shape of pull request 47): the run stays, the reason follows it', () => {
  ready(); const off = C.offOf(DISABLED(), ['test'], null); const plain = S.ciOf(CANCELLED(), ['test']); const c = S.ciOf(CANCELLED(), ['test'], off);
  assert.deepEqual(c, { ...plain, note: `${plain.note}; ${off.note}` }); assert.equal(c.s, 'cancelled'); assert.equal(c.url, 'https://github.com/acme/loans/actions/runs/7');
  const skipped = [suite('COMPLETED', 'SKIPPED')]; assert.equal(S.ciOf(skipped, ['test'], off).note, `${S.ciOf(skipped, ['test']).note}; ${off.note}`);
  const r = rowWith(off, { pr: pr(CANCELLED()) }); assert.deepEqual([r.cells.ci.s, r.cells.ci.word, r.cells.ci.tone], ['cancelled', 'cancelled', 'info']); assert.ok(r.cells.ci.note.includes('test run 7 cancelled') && r.cells.ci.note.includes(off.note), r.cells.ci.note);
  assert.deepEqual(r.ciOff, { why: 'workflow', reason: off.reason, fix: 'turn CI on', note: off.note, local: null });
});
test('BRN-T87 s4 C6 a red, a running, a queued and a green run say what they said: the cell is the same, the row has no ciOff', () => {
  ready(); const off = C.offOf(DISABLED(), ['test'], REMARK);
  for (const [name, suites] of Object.entries({ red: [suite('COMPLETED', 'FAILURE')], running: [suite('IN_PROGRESS', null)], queued: [suite('QUEUED', null)], green: [suite('COMPLETED', 'SUCCESS')], odd: [suite('COMPLETED', 'A_NEW_WORD')] })) {
    assert.deepEqual(S.ciOf(suites, ['test'], off), S.ciOf(suites, ['test']), name); const r = rowWith(off, { pr: pr(suites) }); assert.deepEqual(r, rowWith(undefined, { pr: pr(suites) }), name); assert.equal('ciOff' in r, false, name);
  }
  assert.equal(rowWith(off, { pr: pr([suite('COMPLETED', 'FAILURE')]) }).state, 'red');
});

test('BRN-T87 s5 A5 not read is never "off": no state, a name GitHub does not list, runners not read', () => {
  ready(); for (const state of [null, undefined]) assert.equal(C.offOf(state, ['test'], REMARK), null);
  assert.equal(C.offOf(stateOf({ flows: [flow('other', 'disabled_manually')], yml: {} }), ['test'], REMARK), null, 'the named workflow is not in the list');
  assert.equal(C.offOf(stateOf({ flows: [flow('test', 'disabled_manually'), flow('other', 'disabled_manually')], yml: { test: YML.hosted } }), ['test', 'lint'], REMARK), null, 'one of the names is not in the list');
  assert.equal(C.offOf(stateOf({ runners: null }), ['test'], REMARK), null, 'self-hosted, runners not read (403): nothing is claimed');
  for (const off of [null, undefined]) { assert.deepEqual(S.ciOf([], ['test'], off), OLD); assert.deepEqual(rowWith(off), rowWith(undefined)); }
});

test('BRN-T87 s6 A6 CI active with 4 runners online: the row is the one of before, to the letter', () => {
  ready(); const fine = stateOf({ runners: [1, 2, 3, 4].map((i) => runner(`box-${i}`)) }); const off = C.offOf(fine, ['test'], REMARK); assert.equal(off, null);
  for (const f of [{}, { pr: pr(CANCELLED()) }, { pr: null }, { proof: { kind: 'passed', at: NOW - 3 * H, steps: [] } }]) { const r = rowWith(off, f); assert.deepEqual(r, rowWith(undefined, f)); assert.equal('ciOff' in r, false); }
  assert.deepEqual(S.ciOf([], ['test']), OLD, 'two arguments: as before'); assert.deepEqual(S.ciOf(CANCELLED(), ['test'], null), S.ciOf(CANCELLED(), ['test']));
});
test('BRN-T87 s6 A6 no GitHub, no named workflow, a merged pull request, over 30 suites: nothing changes, also with a state', () => {
  ready(); const off = C.offOf(DISABLED(), ['test'], REMARK);
  for (const [name, f, repo, note] of [['no github', { pr: null }, { ...REPO, github: null }, 'this project is not on GitHub'], ['no workflow named', {}, { ...REPO, ci: [] }, 'no CI workflow is named for this project'],
    ['after a merge', { pr: pr([], { state: 'merged', mergedAt: NOW - H, closedAt: NOW - H }) }, REPO, 'CI is not read after a merge'], ['over 30 suites', { pr: pr(CANCELLED(), { suiteTotal: 31 }) }, REPO, 'over 30 check suites']]) {
    const r = rowWith(off, f, repo); assert.equal(r.cells.ci.note, note, name); assert.deepEqual(r, rowWith(undefined, f, repo), name); assert.equal('ciOff' in r, false, name);
  }
  assert.equal(rowWith(off, { pr: null }).cells.ci.s, 'off', 'no pull request yet: the cell says it'); // the page shows it under the pull request only; the row is not stuck on it
});

test('BRN-T87 s8 F4 one of two workflows off: the live one decides', () => {
  ready(); const two = (a, b, more = {}) => stateOf({ flows: [flow('test', a), flow('lint', b)], yml: { test: YML.hosted, lint: YML.hosted }, ...more });
  assert.equal(C.offOf(two('disabled_manually', 'active'), ['test', 'lint'], REMARK), null, 'the other one runs on a hosted runner');
  assert.equal(C.offOf(two('active', 'disabled_inactivity'), ['test', 'lint'], null), null);
  const both = C.offOf(two('disabled_manually', 'disabled_manually'), ['test', 'lint'], null); assert.equal(both.why, 'workflow'); assert.match(both.reason, /^test disabled by hand/);
  const own = stateOf({ flows: [flow('test', 'disabled_manually'), flow('lint', 'active')], yml: { test: YML.hosted, lint: YML.own }, runners: [] }); assert.equal(C.offOf(own, ['test', 'lint'], null).why, 'no-runner', 'the live one is self-hosted and has no runner');
  assert.equal(C.offOf({ ...own, runners: C.parseRunners(JSON.stringify({ runners: [runner('box-1')] })) }, ['test', 'lint'], null), null);
});

test('BRN-T87 s9 the local check of this very commit stands beside it: passed and failed, in the note and in ciOff.local', () => {
  ready(); const off = C.offOf(NO_RUNNER(), ['test'], REMARK); const proof = (kind, more = {}) => ({ kind, at: NOW - 3 * H, step: 'A7a', steps: [], ...more });
  for (const kind of ['passed', 'green', 'tried']) { const r = rowWith(off, { proof: proof(kind) }); assert.equal(r.ciOff.local, 'passed', kind); assert.equal(r.cells.ci.note, `${off.note}; local check passed`, kind); }
  const bad = rowWith(off, { proof: proof('failed') }); assert.equal(bad.ciOff.local, 'failed'); assert.equal(bad.cells.ci.note, `${off.note}; local check failed`);
  for (const [name, p] of [['of an older commit', proof('passed', { older: true })], ['none', null]]) { const r = rowWith(off, { proof: p }); assert.equal(r.ciOff.local, null, name); assert.equal(r.cells.ci.note, off.note, name); }
  const cut = rowWith(off, { pr: pr(CANCELLED()), proof: proof('passed') }); assert.equal(cut.ciOff.local, 'passed'); assert.ok(cut.cells.ci.note.endsWith(`${off.note}; local check passed`), cut.cells.ci.note);
  assert.equal(rowWith(off, { proof: proof('passed') }, { ...REPO, proof: false }).ciOff.local, null, 'a project without a local check');
});

test('BRN-T87 s10 F3 runs-on: a list, one word, an expression, hosted names, no line', () => {
  ready(); const of = (line) => C.runsOnOf(`name: test\non: [push]\njobs:\n  a:\n    ${line}\n    steps: []\n`);
  assert.deepEqual(of('runs-on: [self-hosted, linux]'), { selfHosted: true, labels: ['self-hosted', 'linux'] }); assert.deepEqual(of('runs-on: self-hosted'), { selfHosted: true, labels: ['self-hosted'] });
  assert.deepEqual(of('runs-on: ${{ matrix.os }}'), { selfHosted: true, labels: null }); assert.deepEqual(of('timeout-minutes: 5'), { selfHosted: true, labels: null }, 'no line: any runner may do');
  for (const hosted of ['ubuntu-latest', 'ubuntu-24.04', 'macos-14', 'windows-latest']) assert.equal(of(`runs-on: ${hosted}`).selfHosted, false, hosted);
  assert.equal(C.runsOnOf('jobs:\n  a:\n    runs-on: ubuntu-latest\n  b:\n    runs-on: [self-hosted, linux]\n').selfHosted, true, 'one job of its own is enough to need a runner');
});

test('BRN-T87 s11 C3 a run that went on in the last day proves a runner the repository does not list', () => {
  ready(); assert.equal(C.offOf(stateOf({ runners: [], alive: true }), ['test'], REMARK), null, 'self-hosted, none listed, but a run went on');
  assert.equal(C.offOf(stateOf({ runners: [runner('box-1', 'offline')], alive: true }), ['test'], null)?.why, 'runner-offline', 'rework r1: a listed runner that is offline is said also after a run of the last day');
  assert.equal(C.offOf(stateOf({ runners: [runner('box-1', 'offline', ['self-hosted', 'macos'])], alive: true }), ['test'], null), null, 'none with the labels listed, a run went on: nothing is claimed');
  assert.equal(C.offOf(stateOf({ runners: [], alive: false }), ['test'], REMARK).why, 'no-runner');
  const both = stateOf({ flows: [flow('test', 'disabled_manually')], yml: { test: YML.hosted }, runners: [], alive: true }); assert.equal(C.offOf(both, ['test'], REMARK).why, 'workflow', 'a disabled workflow is still off, but not for a missing runner');
});

// ---- the desk itself, on a scratch project with real git; only gh and ls-remote are made up ----
const BRANCH = 'feature/2026-12-25-loan-terms'; const iso = (ms) => new Date(ms).toISOString();
const fail = (http, words) => Object.assign(new Error('made-up failure'), { code: 1, stderr: `gh: ${words} (HTTP ${http})` });
// hub: what GitHub answers. workflows, runners: a list or an Error; runs: the list of `gh run list`; calls: each gh call, in order.
function desk(t, { repo = {}, yml = YML.hosted, workflows = [flow('test', 'disabled_manually')], runners = [], open = true, suites = [] } = {}) {
  const g = mergedRig(t, { repo: { name: 'loans', github: 'acme/loans', ci: ['test'], deploy: undefined, ...repo } }); const tip = g.work(BRANCH, 5 * H);
  mkdirSync(join(g.top, 'repo', '.github', 'workflows'), { recursive: true }); writeFileSync(join(g.top, 'repo', '.github', 'workflows', 'test.yml'), yml);
  const hub = g.hub = { workflows, runners, runs: [], calls: [], opts: [], slugs: new Set() }; const said = g.said2 = []; const error = console.error; console.error = (...a) => { said.push(a.join(' ')); }; t.after(() => { console.error = error; });
  if (open) g.open.push({ number: 47, title: 'Loan terms', url: 'https://github.com/acme/loans/pull/47', state: 'OPEN', isDraft: false, createdAt: iso(g.T0 - 5 * H), updatedAt: iso(g.T0 - 5 * H), closedAt: null, mergedAt: null, headRefName: BRANCH, headRefOid: tip, baseRefName: 'dev', reviewDecision: null, isCrossRepository: false, mergeCommit: null,
    commits: { nodes: [{ commit: { oid: tip, checkSuites: { totalCount: suites.length, nodes: suites } } }] } });
  const real = makeRun();
  const run = async (file, args, o) => {
    if (/gh$/.test(file)) {
      const m = /repos\/([^/\s]+\/[^/\s?]+)\/actions\/(workflows|runners)\b/.exec(args.join(' '));
      if (m) { hub.calls.push(m[2]); hub.opts.push(o); hub.slugs.add(m[1]); const v = hub[m[2]]; if (v instanceof Error) throw v; return JSON.stringify({ total_count: v.length, [m[2]]: v }); }
      if (args[0] === 'run') { hub.calls.push('runs'); return JSON.stringify(hub.runs); }
      if (args.includes('rate_limit')) { hub.calls.push('rate'); return JSON.stringify({ resources: { core: { limit: 5000, remaining: 4990, reset: 1 } } }); }
      assert.equal(args[1], 'graphql', `a gh call the desk has: ${args.slice(0, 2).join(' ')}`); hub.calls.push('graphql');
      return JSON.stringify({ data: { rateLimit: { cost: 1, remaining: 4000, resetAt: iso(g.now + H) }, repository: { open: { totalCount: g.open.length, nodes: g.open }, done: { nodes: g.done } } } });
    }
    if (args[0] === 'ls-remote') return [...g.heads].map(([b, s]) => `${s}\trefs/heads/${b}\n`).join('');
    return real(file, args, o);
  };
  g.start = () => { g.b = openBranches({ config: { branches: { enabled: true, repos: [g.repo] } }, example: {}, dataDir: join(g.top, 'data'), home: join(g.top, 'home'), env: { PATH: process.env.PATH }, now: () => g.now, run }); };
  g.start(); g.ci = () => { const r = g.row(BRANCH); assert.ok(r, 'the row of the branch'); return r; }; g.asked = () => hub.calls.filter((c) => c === 'workflows' || c === 'runners');
  g.lines = () => said.filter((l) => /^branches: loans\b/.test(l) && /\bci\b|workflow|runner/i.test(l)); // what the desk wrote about this read
  return g;
}
const ROUND = 2 * MIN + 1000; // the state is asked for every two minutes
const isOld = (r) => { assert.deepEqual([r.cells.ci.s, r.cells.ci.word, r.cells.ci.tone, r.cells.ci.note], ['none', 'no run', 'none', 'no CI run for this sha']); assert.equal('ciOff' in r, false); };

test('BRN-T87 s1 A1 through the desk: the first round says "CI off" with the reason and the day, and the branch is not stuck', async (t) => {
  ready(); const g = desk(t, { runners: fail(403, 'Must have admin rights to Repository.') }); await g.read(); const r = g.ci(); const reason = `test disabled by hand since ${dayOf(SINCE)}`;
  assert.deepEqual([r.cells.ci.s, r.cells.ci.word, r.cells.ci.tone, r.cells.ci.note], ['off', 'CI off', 'none', `CI off: ${reason}`]); assert.deepEqual(r.ciOff, { why: 'workflow', reason, fix: 'turn CI on', note: `CI off: ${reason}`, local: null });
  assert.equal(r.state, 'open'); assert.equal(r.stuck, null); assert.equal(g.p().counts.stuck, 0);
});
test('BRN-T87 s2 through the desk: the remark of the config (ciOffNote) and no runner give the ruled words; it is cleaned and cut at 80', async (t) => {
  ready(); const g = desk(t, { repo: { ciOffNote: REMARK } }); await g.read(); assert.equal(g.ci().cells.ci.note, 'CI off: no runner (hosted disabled 12-25)'); assert.equal(g.ci().ciOff.fix, 'connect a runner');
  const long = desk(t, { repo: { ciOffNote: `a\u0007b ${'x'.repeat(200)}` } }); await long.read(); const note = long.ci().cells.ci.note; assert.doesNotMatch(note, /\u0007/); assert.ok(note.length <= 'CI off: no runner ()'.length + 80, `${note.length} characters`);
  const odd = desk(t, { repo: { ciOffNote: 7 } }); await odd.read(); assert.equal(odd.ci().cells.ci.note, `CI off: test disabled by hand since ${dayOf(SINCE)}`, 'a remark that is no text is none');
});
test('BRN-T87 s3 A3 through the desk: the same branch without the state was stuck and counted', async (t) => {
  ready(); const g = desk(t, { workflows: fail(502, 'Bad Gateway') }); await g.read(); const r = g.ci(); isOld(r); assert.equal(r.state, 'stuck'); assert.equal(g.p().counts.stuck, 1);
});
test('BRN-T87 s4 A4 through the desk: the cancelled run of the pull request keeps its link, and the reason stands behind it', async (t) => {
  ready(); const g = desk(t, { runners: fail(403, 'Must have admin rights to Repository.') }); g.open[0].commits.nodes[0].commit.checkSuites = { totalCount: 1, nodes: [{ status: 'COMPLETED', conclusion: 'CANCELLED', createdAt: iso(g.T0 - 4 * H), updatedAt: iso(g.T0 - 4 * H), workflowRun: { url: 'https://github.com/acme/loans/actions/runs/7', runNumber: 7, workflow: { name: 'test' } } }] };
  await g.read(); const r = g.ci(); assert.deepEqual([r.cells.ci.s, r.cells.ci.url], ['cancelled', 'https://github.com/acme/loans/actions/runs/7']); assert.match(r.cells.ci.note, /^test run 7 cancelled; CI off: test disabled by hand since /); assert.equal(r.ciOff.why, 'workflow'); assert.equal(r.state, 'open'); assert.equal(g.p().counts.stuck, 0);
});

for (const [name, set, reason] of [['gh fails on the workflows', { workflows: fail(502, 'Bad Gateway') }, /502|failed/], ['the workflows are not found (404)', { workflows: fail(404, 'Not Found') }, /404|failed/], ['the answer is no list', { workflows: 7 }, /bad answer/],
  ['the named workflow is not listed', { workflows: [flow('other', 'disabled_manually')] }, null], ['self-hosted and the runners may not be read (403)', { workflows: [flow()], yml: YML.own, runners: fail(403, 'Must have admin rights to Repository.') }, /403|failed/]]) {
  test(`BRN-T87 s5 A5 through the desk, ${name}: the old words in every round, one line for the reason`, async (t) => {
    ready(); const g = desk(t, set); await g.read(); isOld(g.ci()); await g.read(ROUND); isOld(g.ci()); await g.read(ROUND); isOld(g.ci());
    assert.ok(g.asked().length >= 3, 'it was asked again in every round'); const lines = g.lines(); if (reason) { assert.equal(lines.length, 1, lines.join(' | ')); assert.match(lines[0], reason); } else assert.ok(lines.length <= 1, lines.join(' | '));
    assert.doesNotMatch(g.said2.join('\n'), /person@|\/\/[^/\s]*@/, 'nothing raw');
  });
}
test('BRN-T87 s5 A5 a new reason is one more line, and a good answer in between lets the first be said again', async (t) => {
  ready(); const g = desk(t, { workflows: fail(502, 'Bad Gateway') }); await g.read(); g.hub.workflows = fail(404, 'Not Found'); await g.read(ROUND); assert.equal(g.lines().length, 2, g.lines().join(' | '));
  g.hub.workflows = [flow('test', 'disabled_manually')]; await g.read(ROUND); assert.equal(g.ci().cells.ci.s, 'off'); g.hub.workflows = fail(404, 'Not Found'); await g.read(ROUND); assert.equal(g.lines().length, 3, g.lines().join(' | '));
});
test('BRN-T87 s5 A5 the last good answer stands for a day when GitHub cannot be asked, with its time after four minutes; then never "off"', async (t) => {
  ready(); const g = desk(t, { repo: { ciOffNote: REMARK } }); await g.read(); const first = g.ci().cells.ci.note; assert.equal(first, 'CI off: no runner (hosted disabled 12-25)'); const readAt = g.now;
  g.hub.workflows = fail(502, 'Bad Gateway'); await g.read(ROUND); assert.equal(g.ci().cells.ci.note, first, 'two minutes later: the same words, no time yet');
  await g.read(ROUND); await g.read(ROUND); const d = new Date(readAt); const two = (n) => String(n).padStart(2, '0'); const at = `${d.getDate()} ${MONTHS[d.getMonth()]} ${two(d.getHours())}:${two(d.getMinutes())}`;
  assert.equal(g.ci().cells.ci.note, `${first}, read ${at}`, 'C9: older than two rounds, so it says from when it is'); assert.equal(g.ci().cells.ci.s, 'off');
  await g.read(23 * H); assert.equal(g.ci().cells.ci.s, 'off', 'within the day'); await g.read(H); isOld(g.ci()); assert.equal(g.lines().length, 1, 'one line for the one reason');
});
test('BRN-T87 s5 A5 the answer is kept over a restart (branches-state.json), and a kept answer of another repository is not used', async (t) => {
  ready(); const g = desk(t, { repo: { ciOffNote: REMARK } }); await g.read(); assert.equal(g.ci().cells.ci.s, 'off'); const kept = g.state().answers.loans.ci; assert.ok(kept && Number.isFinite(kept.at), 'the state file has it');
  assert.ok(JSON.stringify(kept).length < 10_000, 'under 10 KB'); g.hub.workflows = fail(502, 'Bad Gateway'); g.now += 10 * MIN; g.start(); await g.read(); assert.equal(g.ci().cells.ci.s, 'off', 'after the restart, GitHub not asked with success'); assert.match(g.ci().cells.ci.note, /^CI off: no runner \(hosted disabled 12-25\), read /);
  g.repo = { ...g.repo, github: 'acme/ledger' }; g.now += 10 * MIN; g.start(); await g.read(); isOld(g.ci()); // the answer was of acme/loans
});
test('BRN-T87 s5 a kept answer with a wrong shape is left out, the others stay', async (t) => {
  ready(); const g = desk(t, {}); await g.read(); const file = g.state(); for (const bad of [{ flows: 'x', runners: null, runsOn: {} }, { flows: [{ name: 7 }], runners: null, runsOn: {} }, { flows: [], runners: 'x', runsOn: {} }, { flows: Array(101).fill({ name: 'a', state: 'active', since: null, path: '' }), runners: null, runsOn: {} }]) {
    file.answers.loans.ci.v = bad; writeFileSync(g.file, JSON.stringify(file)); g.hub.workflows = fail(502, 'Bad Gateway'); g.now += 1000; g.start(); await g.read(); isOld(g.ci()); assert.ok(g.b.view().repos[0].rows.length > 0, 'the pull requests kept were read'); }
});

test('BRN-T87 s6 A6 through the desk: active, self-hosted, 4 runners online: "no run" as before, and waiting counts as before', async (t) => {
  ready(); const g = desk(t, { repo: { ciOffNote: REMARK }, workflows: [flow()], yml: YML.own, runners: [1, 2, 3, 4].map((i) => runner(`box-${i}`)) });
  for (const later of [0, ROUND, ROUND]) { await g.read(later); const r = g.ci(); isOld(r); assert.equal(r.state, 'stuck'); assert.match(r.stuck.word, /^no CI \d+ h$/); assert.equal(g.p().counts.stuck, 1); }
  assert.deepEqual(g.lines(), [], 'nothing to complain about');
});

test('BRN-T87 s7 A8 calls: a disabled workflow 2, live and hosted 1, live and self-hosted 2, no open pull request 0; none again within two minutes', async (t) => {
  ready(); for (const [name, set, want] of [['disabled', {}, ['workflows', 'runners']], ['live, hosted', { workflows: [flow()] }, ['workflows']], ['live, self-hosted', { workflows: [flow()], yml: YML.own }, ['workflows', 'runners']], ['no open pull request', { open: false }, []]]) {
    const g = desk(t, set); await g.read(); assert.deepEqual(g.asked(), want, name); for (const o of g.hub.opts) { assert.equal(o.timeoutMs, 10_000, `${name}: each call ends in 10 s`); assert.equal(o.cwd, join(g.top, 'repo')); } if (want.length) assert.deepEqual([...g.hub.slugs], ['acme/loans'], name);
    await g.read(MIN + 1000); assert.deepEqual(g.asked(), want, `${name}: a round one minute later asks nothing`); await g.read(MIN + 1000); assert.deepEqual(g.asked(), [...want, ...want], `${name}: two minutes later it is asked again`);
    assert.ok(g.hub.calls.filter((c) => c === 'graphql').length >= 3, 'the rounds did run');
  }
});
test('BRN-T87 s7 F9 a project without GitHub or without a named workflow is never asked', async (t) => {
  ready(); for (const repo of [{ ci: [] }, { github: null }]) { const g = desk(t, { repo }); await g.read(); await g.read(ROUND); assert.deepEqual(g.asked(), [], JSON.stringify(repo)); }
});

test('BRN-T87 s2 rework r1 through the desk: the name of a runner is in no field of what a viewer gets, owner or guest', async (t) => {
  ready(); const { forViewer } = await import('../src/branches-api.mjs'); const NAME = 'zz-made-up-box-77';
  const g = desk(t, { repo: { private: false }, workflows: [flow()], yml: YML.own, runners: [runner(NAME, 'offline')] }); await g.read(); const r = g.ci();
  assert.deepEqual([r.cells.ci.word, r.cells.ci.note, r.ciOff.reason, r.ciOff.fix], ['CI off', 'CI off: runner offline', 'runner offline', 'start a runner']);
  for (const viewer of [{ isOwner: true }, { publicMode: true, isOwner: false, ownersOnly: false }, { publicMode: true, isOwner: false, ownersOnly: true }]) assert.doesNotMatch(JSON.stringify(forViewer(g.b.view(), viewer)), new RegExp(NAME), JSON.stringify(viewer));
});
test('BRN-T87 s11 C3 through the desk: a run of the workflow ended an hour ago, the repository lists no runner: the old words, not "no runner"', async (t) => {
  ready(); const set = { workflows: [flow()], yml: YML.own, runners: [] }; const lone = desk(t, set); await lone.read(); await lone.read(ROUND); await lone.read(ROUND); assert.equal(lone.ci().cells.ci.note, 'CI off: no runner', 'the case: no run went on');
  const g = desk(t, set); g.hub.runs = [{ databaseId: 7001, workflowName: 'test', conclusion: 'success', status: 'completed', url: 'https://github.com/acme/loans/actions/runs/7001', createdAt: iso(g.T0 - 2 * H), startedAt: iso(g.T0 - 2 * H), updatedAt: iso(g.T0 - H), headSha: 'c'.repeat(40), event: 'push', attempt: 1, headBranch: 'work/other' }];
  await g.read(); await g.read(ROUND); await g.read(ROUND); isOld(g.ci());
  const old = desk(t, set); old.hub.runs = [{ ...g.hub.runs[0], createdAt: iso(old.T0 - 50 * H), startedAt: iso(old.T0 - 50 * H), updatedAt: iso(old.T0 - 49 * H) }]; await old.read(); await old.read(ROUND); await old.read(ROUND); assert.equal(old.ci().cells.ci.s, 'off', 'a run of two days ago proves nothing');
});
