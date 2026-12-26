// LIM-T3 [sev:high] Dev Desk T-0248 step 2 (Tell): the one owner message and the ticket blocker.
// Owner words (2026-12-24, verbatim): "As soon as you hit the limit, let me know. I'll ... reset the account for this."
// Proves (PLAN 7 + check-r1 C2, C5): the message names the machine, the stopped session, the exact stop line, the
// reset time and the 5 h and 7 d figures; lead max 2 lines, every row line max 100; the owner icon and the stuck icon
// are in the row; option A (wait) carries the star; option /model only for a model limit; with the default
// POLICY (skillSwitch false) the word points to Dev Desk; the ticket blocker never holds the code or its hash.
// Seam: ownerMessage and ticketBlocker of src/limit-process.mjs. The record is a literal (no buildRecord).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ownerMessage, ticketBlocker, OWNER_SWITCH_FIX } from '../src/limit-process.mjs';

const P01 = "You've hit your Fable limit · resets Dec 25, 2:30pm (Asia/Kolkata). /model to switch models.";
const P02 = "You've hit your limit · resets 3:30am (Asia/Kolkata)";
const T0 = Date.parse('2026-12-24T18:00:00Z');
const CODE = 'K7PQ2M';
const HASH = createHash('sha256').update(`limit-code:${CODE}`).digest('hex');

function rec({ scope = 'model:Fable', line = P01, resetText = 'Dec 25, 2:30pm', resetsAt = Date.parse('2026-12-25T09:00:00Z'), codeHash = null } = {}) {
  return {
    v: 1, id: 'LS-20261224-1800-7f3a', machine: 'qserver', state: 'told', key: 'k'.repeat(64),
    kind: 'usage-limit', scope, detectedAt: T0, resetText, resetTz: 'Asia/Kolkata', resetsAt,
    usage: { fiveHourPct: 97, weekPct: 64, fiveHourResetsAt: Date.parse('2026-12-24T20:00:00Z'),
      weekResetsAt: Date.parse('2026-12-29T00:00:00Z'), at: T0 - 10_000, note: null },
    account: { slot: 'slot-a' },
    sessions: [{ session: 'desk1224', pane: '%12', dir: '~/code/my-ops/worktrees/desk1224-docs', branch: 'feature/t-0241-docs',
      head: '29641aa', dirty: 3, sessionId: null, paneCommand: 'claude', ticket: 'T-0241', line,
      agents: [{ id: 'a1b2', description: 'build T-0241: docs map' }], state: 'stopped', resume: null }],
    told: { at: T0 + 60_000, via: ['ticket'], passes: 1 },
    gate: { codeHash, issuedAt: codeHash ? T0 : null, expiresAt: codeHash ? T0 + 12 * 3600_000 : null, usedAt: null, door: null, relayedBy: null },
    switch: null, resume: null, log: [{ at: T0, step: 3, note: 'saved 1 session, 1 ticket' }],
  };
}
// Every string inside a value, at any depth.
const strings = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);
const text = (v) => strings(v).join('\n');

test('LIM-T3 message has the parts lead, row, steps, options, word', () => {
  const m = ownerMessage(rec());
  for (const k of ['lead', 'row', 'steps', 'options', 'word']) assert.ok(k in m, k);
  assert.equal(typeof m.lead, 'string');
});

test('LIM-T3 lead: max 2 lines of max 100, names the machine, the count and "Same account kept"', () => {
  const { lead } = ownerMessage(rec());
  const lines = lead.split('\n');
  assert.ok(lines.length <= 2, `lead lines ${lines.length}`);
  for (const l of lines) assert.ok(l.length <= 100, `lead line ${l.length}: ${l}`);
  assert.match(lead, /qserver/);
  assert.match(lead, /\b1 session/);
  assert.match(lead, /Same account kept/);
});

test('LIM-T3 message holds session, exact stop line, reset time, 5 h and 7 d figures', () => {
  const t = text(ownerMessage(rec()));
  assert.ok(t.includes('desk1224'), 'session');
  assert.ok(t.includes(P01), 'exact stop line');
  assert.ok(t.includes('2:30pm') || t.includes('14:30'), 'reset time');
  assert.match(t, /5 h[^\n]*97%/);
  assert.match(t, /7 d[^\n]*64%/);
});

test('LIM-T3 every line in the row is max 100 characters (owner Note rule)', () => {
  const long = `${P01} ${'more words '.repeat(20)}`;
  const { row } = ownerMessage(rec({ line: long }));
  for (const s of strings(row)) for (const l of s.split('\n')) assert.ok(l.length <= 100, `row line ${l.length}: ${l}`);
});

test('LIM-T3 row carries the owner icon and the stuck icon (owner chat format)', () => {
  const t = text(ownerMessage(rec()).row);
  assert.ok(t.includes('\u{1F477}'), 'owner icon');
  assert.ok(t.includes('\u{1F6AB}'), 'stuck icon');
  assert.match(t, /Fix:/);
});

test('LIM-T3 option A (wait for reset) carries the star; the owner said "use the same account"', () => {
  const { options } = ownerMessage(rec());
  const list = Array.isArray(options) ? options : Object.values(options);
  const starred = list.filter((o) => o?.star === true || text(o).includes('★'));
  assert.equal(starred.length, 1, 'one starred option');
  assert.match(text(starred[0]), /wait/i);
});

test('LIM-T3 /model option only for a model limit', () => {
  assert.ok(text(ownerMessage(rec({ scope: 'model:Fable' })).options).includes('/model'), 'model scope offers /model');
  const acct = ownerMessage(rec({ scope: 'account', line: P02, resetText: '3:30am' }));
  assert.ok(!text(acct.options).includes('/model'), 'account scope does not offer /model');
});

test('LIM-T3 default POLICY (skillSwitch false): the word points to Dev Desk, no typed switch word with a code', () => {
  const m = ownerMessage(rec({ codeHash: HASH }), null);
  assert.ok(text(m).includes(OWNER_SWITCH_FIX) || /Dev Desk/.test(text(m)), 'points to Dev Desk');
  assert.doesNotMatch(text(m), /switch account \S+ [A-HJ-NP-Z2-9]{6}\b/);
});

test('LIM-T3 the message never holds the code hash', () => {
  assert.ok(!text(ownerMessage(rec({ codeHash: HASH }), CODE)).includes(HASH));
});

test('LIM-T3 ticketBlocker: what, evidence, solution, word; each max 300; session and line named', () => {
  const r = rec();
  const b = ticketBlocker(r, r.sessions[0]);
  for (const k of ['what', 'evidence', 'solution', 'word']) {
    assert.equal(typeof b[k], 'string', k);
    assert.ok(b[k].length > 0 && b[k].length <= 300, `${k} length ${b[k].length}`);
  }
  assert.match(b.what, /desk1224/);
  assert.ok(b.evidence.includes(P01), 'evidence holds the stop line');
  assert.match(b.evidence, /97%/);
  assert.match(b.evidence, /64%/);
});

test('LIM-T3 ticketBlocker never holds the code or its hash, and stays max 300 on a long line', () => {
  const r = rec({ codeHash: HASH, line: `${P01} ${'y'.repeat(500)}` });
  const b = ticketBlocker(r, r.sessions[0]);
  const t = text(b);
  assert.ok(!t.includes(CODE), 'no code');
  assert.ok(!t.includes(HASH), 'no hash');
  for (const k of ['what', 'evidence', 'solution', 'word']) assert.ok(b[k].length <= 300, `${k} length ${b[k].length}`);
});
