// LIM-T7 [sev:high] Dev Desk T-0248 step 5 (Resume): resume the SAME sessions with fixed lines only.
// Owner words (2026-12-24, verbatim): "use the same account, continue using it ... As soon as you hit the limit, let me know."
// Proves (PLAN 5.2, 9): resumePlan gives one entry per session of the record; Claude still open in the pane = restart,
// a shell pane = type; the line is "claude --resume <uuid>" when the session id is known, "claude --continue" only when
// that folder holds exactly one session of the record, else manual; a session id that is not safe to type is never
// typed; every typed line fits /^[A-Za-z0-9 -]{1,80}$/. judgeResume reads the screen after a resume. nextStep gives
// the step number and its label from the record state.
// Seam: resumePlan, judgeResume, nextStep, STEPS of src/limit-process.mjs. Pure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumePlan, judgeResume, nextStep, STEPS } from '../src/limit-process.mjs';

const T0 = Date.parse('2026-12-24T18:00:00Z');
const UUID = '0f8e2a10-1c2d-4e5f-8a9b-0123456789ab';
const LINE_OK = /^[A-Za-z0-9 -]{1,80}$/;
const P01 = "You've hit your Fable limit · resets Dec 25, 2:30pm (Asia/Kolkata). /model to switch models.";
const sess = (o) => ({ session: 's', pane: '%1', dir: '~/code/a', branch: 'b', head: 'h', dirty: 0, sessionId: null,
  paneCommand: 'claude', ticket: null, line: P01, agents: [], state: 'stopped', resume: null, ...o });
const rec = (sessions, o = {}) => ({ v: 1, id: 'LS-20261224-1800-7f3a', machine: 'qserver', state: 'switched', key: 'k'.repeat(64),
  kind: 'usage-limit', scope: 'model:Fable', detectedAt: T0, resetText: 'Dec 25, 2:30pm', resetTz: 'Asia/Kolkata',
  resetsAt: T0 + 54_000_000, usage: null, account: { slot: 'slot-a' }, sessions, told: null,
  gate: { codeHash: null, issuedAt: null, expiresAt: null, usedAt: null, door: null, relayedBy: null },
  switch: null, resume: null, log: [], ...o });

test('LIM-T7 one entry per session, same session and pane, in order', () => {
  const plan = resumePlan(rec([sess({ session: 'a', pane: '%1', dir: '~/x' }), sess({ session: 'b', pane: '%2', dir: '~/y' })]));
  assert.equal(plan.length, 2);
  assert.deepEqual(plan.map((p) => [p.session, p.pane]), [['a', '%1'], ['b', '%2']]);
});

test('LIM-T7 Claude still open + session id known: restart with "claude --resume <uuid>"', () => {
  const [p] = resumePlan(rec([sess({ sessionId: UUID, paneCommand: 'claude' })]));
  assert.equal(p.how, 'restart');
  assert.equal(p.line, `claude --resume ${UUID}`);
});

test('LIM-T7 shell pane + session id known: type "claude --resume <uuid>"', () => {
  const [p] = resumePlan(rec([sess({ sessionId: UUID, paneCommand: 'bash' })]));
  assert.equal(p.how, 'type');
  assert.equal(p.line, `claude --resume ${UUID}`);
});

test('LIM-T7 no session id, only session of the record in its folder: "claude --continue"', () => {
  const [p] = resumePlan(rec([sess({ paneCommand: 'bash', dir: '~/code/only' })]));
  assert.equal(p.how, 'type');
  assert.equal(p.line, 'claude --continue');
});

test('LIM-T7 no session id, two sessions of the record in one folder: manual for both (never guess)', () => {
  const plan = resumePlan(rec([sess({ session: 'a', pane: '%1', paneCommand: 'bash', dir: '~/same' }),
    sess({ session: 'b', pane: '%2', paneCommand: 'bash', dir: '~/same' })]));
  assert.deepEqual(plan.map((p) => p.how), ['manual', 'manual']);
});

test('LIM-T7 a session id that is not safe to type is never typed', () => {
  for (const bad of [`${UUID}; rm -rf x`, '$(whoami)', 'a`b`', `x\n${UUID}`, 'z'.repeat(90)]) {
    const [p] = resumePlan(rec([sess({ sessionId: bad, paneCommand: 'bash' })]));
    if (p.how !== 'manual') {
      assert.match(p.line, LINE_OK, `typed line for ${JSON.stringify(bad)}`);
      assert.ok(!p.line.includes(bad), 'the unsafe id is not in the line');
    }
  }
});

test('LIM-T7 every non-manual line fits the typed-line rule', () => {
  const plan = resumePlan(rec([sess({ session: 'a', pane: '%1', sessionId: UUID, paneCommand: 'claude' }),
    sess({ session: 'b', pane: '%2', paneCommand: 'bash', dir: '~/b' }), sess({ session: 'c', pane: '%3', paneCommand: 'zsh', dir: '~/c' })]));
  for (const p of plan) if (p.how !== 'manual') assert.match(p.line, LINE_OK, p.session);
});

test('LIM-T7 a record with no sessions gives an empty plan', () => {
  assert.deepEqual(resumePlan(rec([])), []);
});

test('LIM-T7 judgeResume: limit line still last = still_stopped', () => {
  assert.equal(judgeResume(`some output\n${P01}`), 'still_stopped');
});

test('LIM-T7 judgeResume: working again (esc to interrupt) = running', () => {
  assert.equal(judgeResume('⏺ Bash(npm test)\n✻ Working… (esc to interrupt)'), 'running');
});

test('LIM-T7 judgeResume: an empty screen = unknown', () => {
  assert.equal(judgeResume(''), 'unknown');
});

test('LIM-T7 nextStep: label is STEPS[step - 1], steps are Detect, Tell, Save, Switch, Resume', () => {
  assert.deepEqual(STEPS, ['Detect', 'Tell', 'Save', 'Switch', 'Resume']);
  for (const state of ['open', 'saved', 'told', 'switch_asked', 'switched', 'resumed', 'closed']) {
    const n = nextStep(rec([sess({})], { state, resetsAt: T0 + 54_000_000 }), [], T0);
    assert.ok(Number.isInteger(n.step) && n.step >= 1 && n.step <= 5, `${state} step ${n.step}`);
    assert.equal(n.label, STEPS[n.step - 1], state);
  }
});

test('LIM-T7 nextStep: told (reset not yet) -> 4 Switch; switched -> 5 Resume; nothing stopped -> 1 Detect', () => {
  assert.deepEqual(nextStep(rec([sess({})], { state: 'told', resetsAt: Date.parse('2099-01-01T00:00:00Z') }), [], T0), { step: 4, label: 'Switch' });
  assert.deepEqual(nextStep(rec([sess({})], { state: 'switched' }), [], T0), { step: 5, label: 'Resume' });
  assert.deepEqual(nextStep(null, [], T0), { step: 1, label: 'Detect' });
});
