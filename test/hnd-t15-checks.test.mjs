// HND-T15 (T-0247; plan HND-T10..T13, HND-T42 "every FAIL code reached once, fix text present"): what the look concludes.
// Seam: openSnapshot().checks(), pure, on snapshots written out by hand. Level and fix below are written here, not taken from the code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accounts } from './fixtures/handover/box.mjs';
import { openSnapshot } from '../src/handover-snapshot.mjs';

const sess = (name, o = {}) => ({ name, pane: '%1', panePid: 11, claudePid: 12, procStart: '5', sessionId: '00000001-0000-4000-8000-000000000000', why: null, cwd: '/box/orchard', args: [], model: null, branch: null, sha: null,
  ticket: null, status: 'idle', dialog: false, children: [], agents: [], workflows: [], crons: [], statusFile: null, transcript: { path: '/x.jsonl', bytes: 9 }, ...o });
const good = (o = {}) => ({ at: '2026-12-24T18:00:00.000Z', sessions: [sess('alder'), sess('birch')], others: [], strays: [], typers: [], proof: { held: false, holder: null, waiting: [] }, pushes: [], load: 2,
  versions: { tmux: '3.0a', claude: '2.1.329', clients: 1 }, notLooked: [], ...o });
const S = openSnapshot({ box: {}, config: { loadMax: 18 }, scan: async () => ({ panes: [] }) });
const checks = (o = {}, a = {}, fromTo = {}) => S.checks({ snapshot: good(o), accounts: accounts(a), from: 'north', to: 'south', ...fromTo });
const why = (code) => ({ sessions: [sess('alder'), sess('quince', { why: code, args: [] })] });
const live = (o) => ({ live: o && { slot: 'north', verified: true, code: null, checkedAt: 'x', ...o } });
const typer = (o) => ({ where: '/box/bin/wake-up', line: 3, what: 'wake-up', kind: 'types', held: false, ...o });
const H = { pid: 77, session: 'quince', detached: false };

// code | level | what is wrong | a word that must be named | words of the fix
const CASES = [
  ['no_client', 'FAIL', [{ versions: { tmux: '3.0a', claude: null, clients: 0 } }], null, /tmux keeper/],
  ['no_sessions', 'FAIL', [{ sessions: [] }], null, /start the sessions/],
  ['two_claudes', 'FAIL', [why('two_claudes')], 'quince', /close the extra one/],
  ['ambiguous_session', 'FAIL', [why('ambiguous_session')], 'quince', /claude --resume <id>/],
  ['no_session', 'FAIL', [why('no_session')], 'quince', /send one message/],
  ['stale_id', 'FAIL', [why('stale_id')], 'quince', /claude --resume <id>/],
  ['root_claude', 'FAIL', [why('root_claude')], 'quince', /from a shell in tmux/],
  ['args_hidden', 'FAIL', [why('args_hidden')], 'quince', /without the secret/],
  ['stray_claude', 'FAIL', [{ strays: [{ pid: 9, parent: 'nightjob' }] }], 'nightjob', /close it yourself/],
  ['same_account', 'FAIL', [{}, {}, { to: 'north' }], null, /pick two accounts/],
  ['no_account', 'FAIL', [{}, {}, { to: 'quince' }], 'quince', /Add account/],
  ['no_account', 'FAIL', [{}, {}, { from: 'medlar' }], 'medlar', /Add account/],
  ['from_not_live', 'FAIL', [{}, live({ slot: 'south' }), { from: 'north', to: 'south' }], 'south', /choose the live account/],
  ['live_unknown', 'WARN', [{}, { live: null }], null, /look again/],
  ['live_unknown', 'WARN', [{}, live({ slot: null, verified: false, code: 'profile_failed' })], null, /look again/],
  ['live_unknown', 'WARN', [{}, live({ slot: 'south', verified: false, code: 'token_expired' })], null, /look again/],
  ['to_not_proven', 'SKIP', [{}], 'south', /sign in to south again/],
  ['typer_unheld', 'WARN', [{ typers: [typer()] }], 'wake-up', /on hold/],
  ['typer_unheld', 'WARN', [{ typers: [typer({ where: 'crontab', kind: 'starts', what: 'claude' })] }], 'claude', /on hold/],
  ['dialog_open', 'WARN', [{ sessions: [sess('alder'), sess('quince', { dialog: true })] }], 'quince', /never presses it/],
  ['proof_running', 'WAIT', [{ proof: { held: true, holder: H, waiting: [] } }], 'quince', /let it finish/],
  ['proof_running', 'WAIT', [{ proof: { held: true, holder: { pid: 5, session: null, detached: true }, waiting: [H] } }], 'quince', /let it finish/],
  // lead's ruling, owner question H3 star A: a proof is waited for, also one that would outlive its Claude
  ['proof_running', 'WAIT', [{ proof: { held: true, holder: { pid: 4321, session: null, detached: true }, waiting: [] } }], '4321', /let it finish/],
  ['proof_running', 'WAIT', [{ proof: { held: false, holder: null, waiting: [H] } }], 'quince', /let it finish/],
  ['push_running', 'WAIT', [{ pushes: [{ pid: 5, session: 'quince' }] }], 'quince', /let it finish/],
  ['load_high', 'WAIT', [{ load: 23.4 }], '23', /test runs finish/],
  ['load_high', 'WAIT', [{ load: 18 }], '18', /test runs finish/], // "under 18" is the rule
  ['not_looked', 'SKIP', [{ notLooked: ['crontab'] }], 'crontab', /log of the run/],
];
for (const [i, [code, level, args, named, fix]] of CASES.entries()) test(`HND-T15 §1.${i + 1} ${code} is ${level}, says who, and how to put it right`, () => {
  const all = checks(...args); const got = all.filter((c) => c.code === code);
  assert.equal(got.length, 1, all.map((c) => c.code).join()); const c = got[0];
  assert.equal(c.level, level); assert.match(c.fix, fix); assert.ok(c.about && typeof c.about === 'string'); assert.doesNotMatch(c.words + c.fix, /[{}]|undefined/);
  if (named) assert.ok(c.words.includes(named), c.words);
  // only this is wrong: no other row but the ones that are always there
  assert.deepEqual([...new Set(all.map((x) => x.code))].filter((x) => !['ok', 'to_not_proven', code].includes(x)), []);
});
test('HND-T15 §2 nothing wrong: a PASS row for each subject, each once, and only the open question about the other account', () => {
  const all = checks(); assert.deepEqual(all.filter((c) => c.code !== 'ok').map((c) => c.code), ['to_not_proven']);
  const about = all.filter((c) => c.level === 'PASS').map((c) => c.about); assert.equal(new Set(about).size, about.length);
  for (const a of ['tmux', 'sessions', 'accounts', 'typers', 'proof', 'load']) assert.ok(about.includes(a), `${a}: ${about}`);
});
test('HND-T15 §3 a subject with a red row has no PASS row beside it', () => {
  const all = checks({ versions: { tmux: '3.0a', claude: null, clients: 0 }, load: 30 });
  assert.ok(all.some((c) => c.about === 'tmux' && c.level === 'FAIL') && all.some((c) => c.about === 'load' && c.level === 'WAIT'));
  assert.ok(!all.some((c) => c.level === 'PASS' && (c.about === 'tmux' || c.about === 'load')));
});
test('HND-T15 §4 two sessions with one fault share a row; a held typer is no fault', () => {
  const all = checks({ sessions: [sess('alder', { why: 'no_session' }), sess('quince', { why: 'no_session' })], typers: [typer({ held: true })] });
  const r = all.filter((c) => c.code === 'no_session'); assert.equal(r.length, 1); assert.match(r[0].words, /alder, quince/); assert.ok(!all.some((c) => c.code === 'typer_unheld'));
});
test('HND-T15 §5 a proof that could not be read is not called fine', () => {
  const all = checks({ proof: null, notLooked: ['proof'] }); assert.ok(all.some((c) => c.code === 'not_looked')); assert.ok(!all.some((c) => c.about === 'proof' && c.level === 'PASS'));
});
test('HND-T15 §6 pure: the same answer twice, the snapshot untouched', () => {
  const snapshot = good({ load: 30, sessions: [sess('quince', { dialog: true }), sess('alder')] }); const before = JSON.stringify(snapshot);
  const go = () => S.checks({ snapshot, accounts: accounts(), from: 'north', to: 'south' }); assert.ok(go().length > 5); assert.deepEqual(go(), go()); assert.equal(JSON.stringify(snapshot), before);
});
for (const [i, [about, o, a]] of [['tmux', { notLooked: ['tmux clients'] }], ['typers', { notLooked: ['crontab'] }], ['typers', { notLooked: ['script wake-up'] }], ['accounts', {}, { live: null }]].entries())
  test(`HND-T15 §7.${i + 1} ${about} with a part that was not read has no PASS row`, () => {
    const all = checks(o, a); assert.ok(all.length > 5); assert.ok(!all.some((c) => c.about === about && c.level === 'PASS'));
  });
