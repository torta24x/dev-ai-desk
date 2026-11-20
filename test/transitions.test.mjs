// Seam: the store's moves with the Paused status, the refusal reasons the board shows, and the transition table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore, withTransitions } from '../src/store.mjs';

const TRANSITIONS = [
  { from: 'building', to: 'paused', label: 'Pause', shows: 'The agent saves its work to a pause file, then stops.', prompt: 'Pause {key}. Save your work to data/pause/{key}-<time>.md and stop.' },
  { from: 'paused', to: 'building', label: 'Resume', shows: 'The agent restarts with its pause file.', prompt: 'Resume {key} on {branch}. Read {pauseFile} first.\n{prompt}' },
  { from: 'inbox', to: 'ready', label: 'Ready', shows: 'Prompt checked.', prompt: '{prompt}' },
  { from: 'ready', to: 'building', label: 'In progress', shows: 'Agent starts.', prompt: 'You are {agent} on {key}.{pauseLine}\n{prompt}' },
];
const CONFIG = { users: ['owner', 'manager', 'builder-1'], owners: ['owner'], maxBuilding: 2, similarAt: 0.5, models: {}, transitions: TRANSITIONS };
const fresh = () => openStore(':memory:', CONFIG);
const ask = (o = {}) => ({ version: 'V', category: 'C', feature: 'F', name: 'Slabs', ...o });
const PROOF = { checks: 'gate green', review: 'none left', commits: ['abc'], snippet: 'x' };
const building = (s, n = 1) => {
  const t = s.createTicket(ask({ name: `T${n}` }), 'manager');
  s.update(t.key, { prompt: 'Build it test first.', agent: `builder-${n}`, model: 'opus', branch: `feature/t${n}`, fields: { repeatCheck: 'clear' } }, 'manager');
  s.move(t.key, 'ready', 'manager'); return s.move(t.key, 'building', 'manager');
};
const refusal = (code, reason) => (e) => e.code === code && e.reason === reason;

test('a building ticket pauses only once its pause file is linked, and resumes or goes back to Ready', () => {
  const s = fresh(); const t = building(s);
  assert.throws(() => s.move(t.key, 'paused', 'manager'), refusal('no_pause_file', 'Pause file not saved'));
  s.update(t.key, { fields: { pauseRequested: { by: 'owner' }, pauseFile: 'data/pause/T-0001-20261120.md' } }, 'manager');
  const p = s.move(t.key, 'paused', 'manager');
  assert.equal(p.status, 'paused'); assert.equal(p.fields.pauseRequested, undefined); assert.equal(p.fields.pauseFile, 'data/pause/T-0001-20261120.md');
  const resumed = s.move(t.key, 'building', 'manager');
  assert.deepEqual([resumed.status, resumed.fields.pauseFile, resumed.fields.lastPauseFile], ['building', undefined, 'data/pause/T-0001-20261120.md']);
  assert.throws(() => s.move(t.key, 'paused', 'manager'), refusal('no_pause_file', 'Pause file not saved')); // a second pause saves the work again
  s.update(t.key, { fields: { pauseFile: 'data/pause/T-0001-20261121.md' } }, 'manager'); s.move(t.key, 'paused', 'manager');
  assert.equal(s.move(t.key, 'ready', 'manager').status, 'ready');
});

test('a pause request ends with any move out of Building, and the next builder hears of the last pause file', () => {
  const s = fresh(); const t = building(s);
  s.update(t.key, { fields: { pauseRequested: { by: 'owner' } } }, 'manager');
  assert.equal(s.move(t.key, 'review', 'manager').fields.pauseRequested, undefined);
  s.move(t.key, 'building', 'manager');
  s.update(t.key, { fields: { pauseFile: 'data/pause/p1.md' } }, 'manager'); s.move(t.key, 'paused', 'manager'); s.move(t.key, 'ready', 'manager');
  const again = s.move(t.key, 'building', 'manager');
  assert.equal(again.action.prompt, 'You are builder-1 on T-0001. Read the pause file data/pause/p1.md first.\nBuild it test first.');
});

test('asking where a card may go never writes, even while another process holds the write lock', async () => {
  const { mkdtempSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path'); const { DatabaseSync } = await import('node:sqlite');
  const file = join(mkdtempSync(join(tmpdir(), 'desk-lock-')), 'desk.sqlite'); const s = openStore(file, CONFIG); const t = building(s);
  const other = new DatabaseSync(file); other.exec('PRAGMA busy_timeout = 0'); other.exec('BEGIN IMMEDIATE');
  try {
    const where = s.movesFor(t.key, 'manager');
    assert.deepEqual(JSON.parse(JSON.stringify(where.paused)), { ok: false, reason: 'Pause file not saved', code: 'no_pause_file' });
    assert.equal(where.review.ok, true);
  } finally { other.exec('ROLLBACK'); other.close(); }
});

test('paused keeps its file claims, never goes straight to done or review, and resuming still respects the cap', () => {
  const s = fresh(); const t = building(s); s.claim(t.key, ['src/a.js'], 'manager');
  s.update(t.key, { fields: { pauseFile: 'data/pause/x.md' } }, 'manager'); s.move(t.key, 'paused', 'manager');
  assert.deepEqual(s.get(t.key).claims, ['src/a.js']);
  const other = s.createTicket(ask({ name: 'Other' }), 'manager'); s.update(other.key, { prompt: 'p', fields: { repeatCheck: 'clear' } }, 'manager'); s.move(other.key, 'ready', 'manager');
  assert.throws(() => s.claim(other.key, ['src/a.js'], 'manager'), (e) => e.code === 'claimed');
  for (const to of ['done', 'review', 'waiting_owner', 'inbox']) assert.throws(() => s.move(t.key, to, 'owner'), refusal('bad_move', 'Not a next step'), to);
  building(s, 2); building(s, 3);
  assert.throws(() => s.move(t.key, 'building', 'manager'), refusal('at_capacity', 'Builders at capacity'));
});

test('every refusal carries a short reason the board can show', () => {
  const s = fresh(); const t = s.createTicket(ask(), 'manager');
  const reasons = [];
  const tryIt = (fn) => { try { fn(); } catch (e) { reasons.push([e.code, e.reason]); } };
  tryIt(() => s.move(t.key, 'ready', 'manager'));
  s.update(t.key, { fields: { repeatCheck: 'clear' } }, 'manager'); tryIt(() => s.move(t.key, 'ready', 'manager'));
  tryIt(() => s.move(t.key, 'done', 'manager'));
  const b = building(s, 2); s.move(b.key, 'review', 'manager'); tryIt(() => s.move(b.key, 'waiting_owner', 'manager'));
  s.update(b.key, { fields: PROOF }, 'manager'); s.move(b.key, 'waiting_owner', 'manager'); tryIt(() => s.move(b.key, 'done', 'manager'));
  tryIt(() => s.move(t.key, 'duplicate', 'manager'));
  assert.deepEqual(reasons, [['no_repeat_check', 'Needs repeat check'], ['no_prompt', 'Needs a prompt'], ['bad_move', 'Not a next step'],
    ['no_proof', 'Proof not recorded'], ['owner_only', 'Owner closes tickets'], ['no_original', 'Name the original']]);
  for (const [, r] of reasons) assert.ok(r.split(' ').length >= 2 && r.split(' ').length <= 4, r);
});

test('the board can ask where a card may go without moving it, with the same rules', () => {
  const s = fresh(); const t = building(s);
  const where = s.movesFor(t.key, 'manager');
  assert.deepEqual(JSON.parse(JSON.stringify(where)), {
    inbox: { ok: false, reason: 'Not a next step', code: 'bad_move' }, ready: { ok: true }, building: { ok: false, reason: 'Already here', code: 'same' },
    paused: { ok: false, reason: 'Pause file not saved', code: 'no_pause_file' }, review: { ok: true }, waiting_owner: { ok: false, reason: 'Not a next step', code: 'bad_move' },
    done: { ok: false, reason: 'Not a next step', code: 'bad_move' }, duplicate: { ok: false, reason: 'Not a next step', code: 'bad_move' } });
  assert.equal(s.get(t.key).status, 'building'); assert.equal(s.get(t.key).history.length, 4); // nothing written
});

test('each move records its action and the prompt from the transition table', () => {
  const s = fresh(); const t = building(s);
  s.update(t.key, { fields: { pauseFile: 'data/pause/T-0001-1.md' } }, 'manager');
  const paused = s.move(t.key, 'paused', 'manager');
  assert.equal(paused.action.label, 'Pause'); assert.match(paused.action.prompt, /Save your work to data\/pause\/T-0001-<time>\.md/);
  const resumed = s.move(t.key, 'building', 'manager');
  assert.equal(resumed.action.prompt, 'Resume T-0001 on feature/t1. Read data/pause/T-0001-1.md first.\nBuild it test first.');
  const h = s.get(t.key).history.at(-1).detail;
  assert.deepEqual([h.from, h.to, h.action, h.prompt], ['paused', 'building', 'Resume', resumed.action.prompt]);
  assert.equal(s.move(t.key, 'review', 'manager').action, null); // no row for this move: no action
});

test('the transition table: config rows override the defaults by from and to', () => {
  const defaults = [{ from: 'a', to: 'b', label: 'One' }, { from: 'b', to: 'c', label: 'Two' }];
  const out = withTransitions({ users: [], transitions: [{ from: 'b', to: 'c', label: 'Mine' }, { from: 'c', to: 'd', label: 'New' }] }, defaults);
  assert.deepEqual(out.transitions.map((r) => r.label), ['One', 'Mine', 'New']);
  assert.deepEqual(withTransitions({ users: [] }, defaults).transitions.map((r) => r.label), ['One', 'Two']);
  assert.throws(() => withTransitions({ transitions: 'x' }, defaults), /transitions/);
});

test('with Paused in place, owner-only fields and the close rule hold for a paused ticket', () => {
  const s = fresh(); const t = building(s); s.update(t.key, { fields: { pauseFile: 'data/pause/x.md' } }, 'manager'); s.move(t.key, 'paused', 'manager');
  assert.throws(() => s.update(t.key, { finalBranch: 'dev' }, 'manager'), (e) => e.code === 'owner_only');
  assert.throws(() => s.update(t.key, { fields: { pr: 'https://x/pull/1' } }, 'manager'), (e) => e.code === 'owner_only');
  assert.throws(() => s.move(t.key, 'done', 'owner'), refusal('bad_move', 'Not a next step'));
  assert.deepEqual(JSON.parse(JSON.stringify(s.movesFor(t.key, 'owner').done)), { ok: false, reason: 'Not a next step', code: 'bad_move' });
});
