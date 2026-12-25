// LIM-T5 [sev:high] Dev Desk T-0248 step 3 (Save): the stop record v1 and the one-time code.
// Owner words (2026-12-24, verbatim): "We just want the process to be built, the entire process in a very structured way."
// Proves (PLAN 5.2, 6 + check-r1 C5): buildRecord makes the section 6 record (state saved, key = stopKey, the hit's
// kind, scope and reset, the sessions, slot name only, gate.codeHash null until tell); validateRecord passes it and
// its JSON round trip, and refuses an unknown key, a banned sign-in string and an email; issueCode gives 6 characters
// of the alphabet and keeps only sha256("limit-code:" + code).
// Seam: buildRecord, validateRecord, stopKey, issueCode of src/limit-process.mjs. Pure.
// Banned strings are built by joining parts, so this file does not hold them (PLAN 3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { buildRecord, validateRecord, stopKey, issueCode, POLICY, CODE_ALPHABET, WORD_RE } from '../src/limit-process.mjs';

const T0 = Date.parse('2026-12-24T18:00:00Z');
const P01 = "You've hit your Fable limit · resets Dec 25, 2:30pm (Asia/Kolkata). /model to switch models.";
const RESETS = Date.parse('2026-12-25T09:00:00Z');
const hit = {
  session: 'desk1224', pane: '%12', dir: '~/code/my-ops/worktrees/desk1224-docs', branch: 'feature/t-0241-docs',
  head: '29641aa', dirty: 3, sessionId: null, paneCommand: 'claude', ticket: 'T-0241',
  agents: [{ id: 'a1b2', description: 'build T-0241: docs map' }],
  kind: 'usage-limit', strong: true, scope: 'model:Fable', line: P01, busy: false, stopped: true,
  resetText: 'Dec 25, 2:30pm', resetTz: 'Asia/Kolkata', resetsAt: RESETS,
};
const usage = { fiveHourPct: 97, weekPct: 64, fiveHourResetsAt: T0 + 7_200_000, weekResetsAt: T0 + 400_000_000, at: T0 - 10_000, note: null };
const make = (extra = {}) => buildRecord({ machine: 'qserver', slot: 'slot-a', hits: [hit], usage, now: T0, codeHash: null, id: 'LS-20261224-1800-7f3a', ...extra });
const sha = (s) => createHash('sha256').update(s).digest('hex');
const clone = (o) => JSON.parse(JSON.stringify(o));

test('LIM-T5 buildRecord: v1 top fields from the hit', () => {
  const r = make();
  assert.equal(r.v, 1);
  assert.equal(r.id, 'LS-20261224-1800-7f3a');
  assert.equal(r.machine, 'qserver');
  assert.equal(r.state, 'saved');
  assert.equal(r.key, stopKey([hit]));
  assert.equal(r.kind, 'usage-limit');
  assert.equal(r.scope, 'model:Fable');
  assert.equal(r.detectedAt, T0);
  assert.equal(r.resetText, 'Dec 25, 2:30pm');
  assert.equal(r.resetTz, 'Asia/Kolkata');
  assert.equal(r.resetsAt, RESETS);
  assert.deepEqual(r.account, { slot: 'slot-a' });
  assert.deepEqual(r.usage, usage);
  assert.equal(r.switch, null);
  assert.equal(r.resume, null);
});

test('LIM-T5 buildRecord: one session entry per hit, state stopped, the session facts kept', () => {
  const [s] = make().sessions;
  assert.equal(make().sessions.length, 1);
  for (const k of ['session', 'pane', 'dir', 'branch', 'head', 'dirty', 'sessionId', 'paneCommand', 'ticket', 'line']) {
    assert.equal(s[k], hit[k], `session.${k}`);
  }
  assert.deepEqual(s.agents, hit.agents);
  assert.equal(s.state, 'stopped');
});

test('LIM-T5 buildRecord: gate.codeHash null until tell (C5); with a hash the code lives 12 h', () => {
  const r = make();
  assert.equal(r.gate.codeHash, null);
  assert.equal(r.gate.usedAt, null);
  const h = sha('limit-code:K7PQ2M');
  const g = make({ codeHash: h }).gate;
  assert.equal(g.codeHash, h);
  assert.equal(g.expiresAt - g.issuedAt, POLICY.codeTtlMs);
  assert.equal(g.usedAt, null);
});

test('LIM-T5 buildRecord: the log has a step 3 entry', () => {
  const { log } = make();
  assert.ok(Array.isArray(log) && log.length >= 1);
  assert.ok(log.some((e) => e.step === 3 && e.at === T0));
});

test('LIM-T5 buildRecord: with no id, id is LS-<yyyymmdd>-<hhmm>-<4 hex>', () => {
  const r = make({ id: null });
  assert.match(r.id, /^LS-\d{8}-\d{4}-[0-9a-f]{4}$/);
});

test('LIM-T5 validateRecord: the built record and its JSON round trip are valid', () => {
  const r = make();
  assert.deepEqual(validateRecord(r), []);
  const back = clone(r);
  assert.deepEqual(back, r);
  assert.deepEqual(validateRecord(back), []);
  assert.deepEqual(validateRecord(make({ codeHash: sha('limit-code:K7PQ2M') })), []);
});

test('LIM-T5 validateRecord refuses a key not in section 6 (top, account, session)', () => {
  const top = clone(make()); top.extra = 1;
  assert.ok(validateRecord(top).length > 0, 'top extra');
  const acct = clone(make()); acct.account.email = 'owner@example.com';
  assert.ok(validateRecord(acct).length > 0, 'account.email');
  const sess = clone(make()); sess.sessions[0].secret = 'x';
  assert.ok(validateRecord(sess).length > 0, 'session extra');
});

const BANNED = [['.creden', 'tials.json'], ['claude-acc', 'ounts'], ['access', 'Token'], ['refresh', 'Token'],
  ['claudeAi', 'Oauth'], ['Bear', 'er '], ['find-generic-', 'password'], ['account ', 'next']].map((p) => p.join(''));
for (const word of BANNED) {
  test(`LIM-T5 validateRecord refuses a banned sign-in string in a value (${word.length} chars)`, () => {
    const r = clone(make()); r.sessions[0].line = `see ${word} here`;
    assert.ok(validateRecord(r).length > 0);
  });
}

test('LIM-T5 validateRecord refuses an email in any value', () => {
  const r = clone(make()); r.log.push({ at: T0, step: 3, note: 'signed in as someone@example.com' });
  assert.ok(validateRecord(r).length > 0);
});

test('LIM-T5 validateRecord on junk returns errors, never throws', () => {
  for (const j of [null, undefined, 42, 'x', [], {}]) {
    const out = validateRecord(j);
    assert.ok(Array.isArray(out) && out.length > 0, JSON.stringify(j));
  }
});

test('LIM-T5 issueCode with a fixed random: code from the alphabet in order, hash = sha256("limit-code:" + code)', () => {
  let i = 0;
  const { code, hash } = issueCode(() => i++);
  assert.equal(code, 'ABCDEF');
  assert.equal(hash, sha('limit-code:ABCDEF'));
});

test('LIM-T5 issueCode with the real random: 6 alphabet characters, fits the owner word, not all the same', () => {
  const seen = new Set();
  for (let n = 0; n < 50; n++) {
    const { code, hash } = issueCode();
    assert.equal(code.length, 6);
    for (const c of code) assert.ok(CODE_ALPHABET.includes(c), `char ${c}`);
    assert.match(`switch account slot-b ${code}`, WORD_RE);
    assert.equal(hash, sha(`limit-code:${code}`));
    seen.add(code);
  }
  assert.ok(seen.size > 40, `distinct codes ${seen.size}`);
});

// r3 (T-0248 TW1): a session folder outside the run's home. The old tilde kept the full home path, so validateRecord
// refused the record and POST /api/limits/save gave 500. Fork F1 A: '~other/<rest>', no user name, rest kept.
const atDir = (dir, home) => make({ hits: [{ ...hit, dir }], home });
const HOME_U1 = ['', 'home', 'u1'].join('/'); // built at run time so the repo scan sees no home path
const USERS_U2 = ['', 'Users', 'u2'].join('/');

test('LIM-T5 r3 a: dir under another home -> ~other/<rest>, valid, no home path in the JSON', () => {
  const r = atDir(`${HOME_U1}/scratch/work`, `${HOME_U1}/scratch/home`);
  assert.equal(r.sessions[0].dir, '~other/scratch/work');
  assert.deepEqual(validateRecord(r), []);
  assert.ok(!JSON.stringify(r).includes('/home/'), 'no /home/ in the record');
});

test('LIM-T5 r3 b: empty home, a /Users dir -> ~other/<rest>, valid', () => {
  const r = atDir(`${USERS_U2}/code/x`, '');
  assert.equal(r.sessions[0].dir, '~other/code/x');
  assert.deepEqual(validateRecord(r), []);
  assert.ok(!JSON.stringify(r).includes('/Users/'), 'no /Users/ in the record');
});

test('LIM-T5 r3 guard: dir inside the home -> ~/<rest> (green at red)', () => {
  const r = atDir(`${HOME_U1}/code/a`, HOME_U1);
  assert.equal(r.sessions[0].dir, '~/code/a');
  assert.deepEqual(validateRecord(r), []);
});
